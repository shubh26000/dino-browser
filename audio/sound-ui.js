/* global OfflineAudioContext getComputedStyle */
'use strict';

(() => {
  const api = window.browser;
  const dsp = window.DinoAudioDsp;
  const capsule = document.querySelector('#sound-capsule');
  const dock = document.querySelector('#sound-dock');
  if (!dsp || !api) return;
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
  const mini = capsule?.querySelector('.sound-mini');
  const bars = mini ? Array.from({ length: 4 }, () => {
    const bar = document.createElement('i');
    mini.append(bar);
    return bar;
  }) : [];
  let state;
  let settingsMount;
  let dockEditor;
  let openingPopover = false;
  let settingsEditor;
  let drawQueued = false;
  let comparing = false;
  let announce = '';
  let noticeTimer;
  const FREQ = dsp.FREQUENCIES;
  const reasons = {
    direct: 'Original playback is active.',
    'no-media': 'No supported audio element is playing in this tab.',
    idle: 'Start playback to use the equalizer.',
    protected: 'Protected audio plays directly.',
    call: 'Calls and live streams attached by the page play directly.',
    'cross-origin': 'This source plays directly because of how it is served.',
    unsupported: 'The browser could not verify this audio source. Direct playback is active.',
    activation: 'Click Play on the page to allow an audio context to start.',
    active: 'Equalizer is processing this tab.',
    comparing: 'Comparing the unprocessed audio.',
    'output-changed': 'Audio output changed. Playing directly while Dino checks the new output.',
    silent: 'Dino restored direct playback and excluded this site after detecting silence.',
  };

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }
  function run(promise) {
    void promise.catch(() => notice('The sound change could not be saved.'));
  }
  function notice(message) {
    announce = message;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { announce = ''; repaint(); }, 2300);
    repaint();
  }
  function button(label, action) {
    const node = el('button', 'secondary-button', label);
    node.type = 'button';
    node.addEventListener('click', action);
    return node;
  }
  function select(options, action) {
    const node = el('select');
    for (const [key, label] of options) {
      const item = el('option', null, label);
      item.value = key;
      node.append(item);
    }
    node.addEventListener('change', () => action(node.value));
    return node;
  }
  function labeled(text, field) {
    const caption = el('label', 'sound-label');
    caption.append(el('span', null, text), field);
    return caption;
  }
  function check(text, action) {
    const input = el('input');
    input.type = 'checkbox';
    input.addEventListener('change', () => action(input.checked));
    return { input, node: labeled(text, input) };
  }
  function range(min, max, step, action) {
    const input = el('input');
    Object.assign(input, { type: 'range', min, max, step });
    input.addEventListener('input', () => action(Number(input.value)));
    return input;
  }
  function update(patch) { run(api.soundUpdate(patch)); }
  function openSettings() {
    if (dock) { run(api.openSoundSettings()); return; }
    run(api.openInternal('settings').then(() => setTimeout(() => {
      document.querySelector('#settings-section-sound')?.scrollIntoView();
    }, 80)));
  }

  let responseFilters;
  function curve(canvas, eq, spectrum) {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(width * dpr)) canvas.width = Math.round(width * dpr);
    if (canvas.height !== Math.round(height * dpr)) canvas.height = Math.round(height * dpr);
    const paint = canvas.getContext('2d');
    const color = getComputedStyle(canvas);
    const accent = color.getPropertyValue('--accent').trim() || '#777cff';
    paint.setTransform(dpr, 0, 0, dpr, 0, 0);
    paint.clearRect(0, 0, width, height);
    paint.strokeStyle = color.getPropertyValue('--border').trim() || '#777';
    for (const percent of [0.25, 0.5, 0.75]) {
      paint.beginPath(); paint.moveTo(0, height * percent); paint.lineTo(width, height * percent); paint.stroke();
    }
    if (spectrum?.length) {
      paint.globalAlpha = 0.25;
      paint.fillStyle = accent;
      spectrum.forEach((level, i) => {
        const barHeight = level / 15 * height;
        paint.fillRect(i * width / spectrum.length, height - barHeight, Math.max(1, width / spectrum.length - 2), barHeight);
      });
      paint.globalAlpha = 1;
    }
    if (!responseFilters) {
      const context = new OfflineAudioContext(1, 128, 48000);
      responseFilters = eq.bands.map(() => context.createBiquadFilter());
    }
    const points = 96;
    const hz = Float32Array.from({ length: points }, (_, i) => 20 * 1000 ** (i / (points - 1)));
    const response = new Float32Array(points);
    const phase = new Float32Array(points);
    const sum = new Float32Array(points);
    responseFilters.forEach((filter, i) => {
      const band = eq.bands.at(i);
      filter.type = band.type;
      filter.frequency.value = band.frequency;
      filter.gain.value = band.gain;
      filter.Q.value = band.q;
      filter.getFrequencyResponse(hz, response, phase);
      // eslint-disable-next-line security/detect-object-injection -- Numeric array index, not a property name.
      response.forEach((value, p) => { sum[p] += 20 * Math.log10(Math.max(0.001, value)); });
    });
    const scale = eq.advanced ? 24 : 12;
    const yFor = (gain) => height * Math.min(0.98, Math.max(0.02, 0.5 - gain / (2 * scale)));
    paint.lineWidth = 2;
    paint.strokeStyle = accent;
    paint.beginPath();
    sum.forEach((gain, i) => {
      const x = width * i / (points - 1), y = yFor(gain);
      if (i) paint.lineTo(x, y);
      else paint.moveTo(x, y);
    });
    paint.stroke();
    paint.fillStyle = accent;
    eq.bands.forEach((band) => {
      const x = width * Math.log(band.frequency / 20) / Math.log(1000);
      paint.beginPath(); paint.arc(x, yFor(band.gain), 3.5, 0, Math.PI * 2); paint.fill();
    });
  }

  function buildEditor(root, full) {
    let pending = null;
    let timer;
    const siteOrigin = () => !full && state?.site?.eq ? state.origin : '';
    function eqValue() {
      const origin = siteOrigin();
      return (pending?.origin === origin && pending.eq) || (origin ? state.effectiveEq : state?.eq) || dsp.normalizeSettings();
    }
    async function flushEq() {
      clearTimeout(timer);
      if (!pending) return;
      const draft = pending;
      try {
        const saved = draft.origin
          ? await api.soundSite({ action: 'curve', origin: draft.origin, eq: draft.eq })
          : await api.soundUpdate({ profileEq: draft.eq });
        if (!saved) throw new Error('Sound target changed');
      } finally {
        if (pending === draft) pending = null;
        repaint();
      }
    }
    function edit(patch, immediate = false) {
      pending = { origin: siteOrigin(), eq: dsp.normalizeSettings({ ...eqValue(), ...patch }) };
      clearTimeout(timer);
      if (immediate) run(flushEq());
      else timer = setTimeout(() => run(flushEq()), 35);
      repaint();
    }
    function editBand(index, values) {
      const bands = eqValue().bands.map((band, i) => i === index ? { ...band, ...values } : band);
      edit({ preset: 'custom', bands });
    }
    function applyPreset(preset) {
      if (preset === 'custom') return;
      edit({ ...dsp.normalizeSettings({ preset }), volume: eqValue().volume, autoPreamp: eqValue().autoPreamp }, true);
      notice(`Preset: ${preset}`);
    }

    const wrapper = el('div', 'sound-card');
    let highlightFrame;
    wrapper.addEventListener('pointermove', (event) => {
      if (highlightFrame || document.body.classList.contains('reduce-effects') || document.body.classList.contains('reduce-motion')) return;
      const x = event.clientX, y = event.clientY;
      highlightFrame = requestAnimationFrame(() => {
        highlightFrame = null;
        const rect = wrapper.getBoundingClientRect();
        wrapper.style.setProperty('--sound-light-x', `${x - rect.left}px`);
        wrapper.style.setProperty('--sound-light-y', `${y - rect.top}px`);
      });
    }, { passive: true });
    const title = el('div', 'sound-heading');
    const status = el('p', 'sound-description');
    status.setAttribute('role', 'status');
    const enableHere = () => api.soundSite({ action: 'allow', origin: state?.origin });
    const toggle = check('Enable EQ', (enabled) => {
      if (!full && enabled && state?.origin) run(enableHere());
      else update({ enabled });
    });
    const profile = select([['speakers', 'Speakers'], ['headphones', 'Headphones']], (value) => {
      const origin = siteOrigin();
      run(flushEq().then(() => origin ? api.soundSite({ action: 'profile', origin, profile: value }) : api.soundUpdate({ profile: value })));
    });
    title.append(el(full ? 'h3' : 'h2', null, full ? 'Equalizer' : 'Sound'), toggle.node, labeled('Profile', profile));
    if (!full) title.append(button('Close', () => run(api.closeSound())));
    const controls = el('div', 'sound-actions');
    const preset = select([...dsp.PRESET_NAMES.map((value) => [value, value[0].toUpperCase() + value.slice(1)]), ['custom', 'Custom']], applyPreset);
    const compare = button('Hold to compare', () => {});
    const releaseCompare = () => {
      if (comparing) {
        comparing = false;
        run(api.soundCompare(false));
      }
    };
    function startCompare() {
      if (!comparing) {
        comparing = true;
        run(api.soundCompare(true));
      }
    }
    compare.addEventListener('pointerdown', (event) => {
      compare.setPointerCapture(event.pointerId);
      startCompare();
    });
    ['pointerup', 'pointercancel', 'lostpointercapture', 'blur', 'keyup'].forEach((event) => compare.addEventListener(event, releaseCompare));
    compare.addEventListener('keydown', (event) => {
      if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); startCompare(); }
    });
    const allow = button('Use EQ on this site', () => run(enableHere()));
    const block = button('Use original audio', () => run(api.soundSite({ action: 'block' })));
    const remember = button('Remember curve for this site', () => run(flushEq().then(() => api.soundSite({ action: 'remember' }))));
    const reload = button('Reload without EQ', () => run(api.soundSite({ action: 'block' }).then(() => dock ? api.soundReload() : api.reload())));
    const mute = button('Mute tab', () => run(api.soundMute()));
    controls.append(labeled('Preset', preset), compare, allow, block, remember, reload, mute,
      button('Reset curve', () => applyPreset('flat')));

    const canvas = el('canvas', 'sound-curve');
    canvas.setAttribute('aria-hidden', 'true');
    let dragging = null;
    function move(event) {
      if (dragging === null) return;
      const rect = canvas.getBoundingClientRect();
      const eq = eqValue();
      const scale = eq.advanced ? 24 : 12;
      const gain = Math.round((0.5 - (event.clientY - rect.top) / rect.height) * 2 * scale * 10) / 10;
      const along = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      editBand(dragging, { gain: Math.abs(gain) < 0.35 ? 0 : gain,
        ...(eq.advanced ? { frequency: Math.round(20 * 1000 ** along) } : {}) });
    }
    canvas.addEventListener('pointerdown', (event) => {
      const rect = canvas.getBoundingClientRect();
      const fraction = (event.clientX - rect.left) / rect.width;
      dragging = eqValue().bands.reduce((best, band, i, bins) => (Math.abs(Math.log(band.frequency / 20) / Math.log(1000) - fraction)
        < Math.abs(Math.log(bins.at(best).frequency / 20) / Math.log(1000) - fraction) ? i : best), 0);
      canvas.setPointerCapture(event.pointerId);
      if (event.detail === 2) editBand(dragging, { gain: 0 });
      else move(event);
    });
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('wheel', (event) => {
      const eq = eqValue();
      if (!eq.advanced || event.ctrlKey) return;
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const fraction = (event.clientX - rect.left) / rect.width;
      const index = eq.bands.reduce((best, band, i, bands) => Math.abs(Math.log(band.frequency / 20) / Math.log(1000) - fraction)
        < Math.abs(Math.log(bands.at(best).frequency / 20) / Math.log(1000) - fraction) ? i : best, 0);
      editBand(index, { q: Math.round((eq.bands.at(index).q + (event.deltaY < 0 ? 0.1 : -0.1)) * 10) / 10 });
    }, { passive: false });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(event, () => { dragging = null; run(flushEq()); });
    const bandRow = el('div', 'sound-bands');
    const sliders = FREQ.map((frequency, index) => {
      const name = frequency >= 1000 ? `${frequency / 1000} kHz` : `${frequency} Hz`;
      const input = range(-12, 12, 0.1, (gain) => editBand(index, { gain }));
      input.addEventListener('keydown', (event) => {
        const keys = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -6, PageUp: 6 };
        if (!Object.hasOwn(keys, event.key)) return;
        event.preventDefault();
        editBand(index, { gain: Math.round((Number(input.value) + keys[event.key] * (event.shiftKey ? 0.1 : 0.5)) * 10) / 10 });
      });
      bandRow.append(labeled(name, input));
      return input;
    });

    const macros = el('div', 'sound-actions');
    const bass = range(-12, 12, 0.5, (gain) => editBand(0, { gain }));
    const treble = range(-12, 12, 0.5, (gain) => editBand(9, { gain }));
    const boost = range(100, 200, 1, (volume) => edit({ volume: volume / 100 }));
    const headroom = check('Auto headroom', (autoPreamp) => edit({ autoPreamp }));
    const warning = el('p', 'sound-warning', 'Volume over 100% can damage hearing. Keep the device volume low.');
    const meter = el('meter');
    Object.assign(meter, { min: 0, max: 100, low: 65, high: 90, optimum: 34 });
    const level = labeled('Output peak', meter);
    macros.append(labeled('Bass', bass), labeled('Treble', treble), labeled('Volume boost', boost),
      headroom.node, button('Night mode', () => applyPreset('night')));

    const output = el('details', 'sound-details');
    output.append(el('summary', null, 'Spatial and output'));
    const mode = select([['off', 'Off'], ['wide', 'Stereo width'], ['virtual', 'Virtual surround']], (spatial) => update({ spatial }));
    const width = range(0, 200, 1, (value) => update({ width: value / 100 }));
    const layout = select([['auto', 'Auto'], ['stereo', 'Stereo'], ['5.1', '5.1'], ['7.1', '7.1']], (value) => update({ layout: value }));
    const crossfeed = check('Headphone crossfeed', (value) => update({ crossfeed: value }));
    const layoutRow = labeled('Output layout', layout);
    const capability = el('p', 'sound-description');
    output.append(el('p', 'sound-description', 'Check spatial audio in your system sound settings. Use one spatial effect at a time.'),
      labeled('Software spatial audio', mode), labeled('Stereo width', width), crossfeed.node, layoutRow, capability,
      button(api.platform === 'darwin' ? 'Open Mac Sound settings' : 'Open Windows Sound settings', () => run(api.soundSystem())),
      button('Copy diagnostics', () => run(api.soundCopy().then(() => notice('Sound diagnostics copied.')))));

    wrapper.append(title, status, controls, canvas, bandRow, macros, warning, level, output);
    let appearance, shortcut, siteList, advanced, frequencyControl, qControl, typeControl, editIndex;
    if (full) {
      appearance = select([['audio', 'While audio plays'], ['always', 'Always'], ['never', 'Never']], (value) => update({ capsule: value }));
      const modifiers = api.platform === 'darwin' ? '⌥⇧' : 'Alt+Shift+';
      shortcut = select([['KeyS', modifiers + 'S'], ['KeyZ', modifiers + 'Z'], ['off', 'Off']], (value) => update({ shortcut: value }));
      const gate = el('p', 'sound-description', 'Calls, protected streams and page-owned Web Audio stay on their original playback path.');
      const details = el('details', 'sound-details');
      details.append(el('summary', null, 'Advanced filters and import'));
      advanced = check('Advanced parametric mode', (value) => edit({ advanced: value }, true));
      editIndex = select(FREQ.map((frequency, i) => [String(i), `Band ${i + 1} · ${frequency} Hz`]), repaint);
      frequencyControl = el('input');
      Object.assign(frequencyControl, { type: 'number', min: 20, max: 20000, step: 1 });
      frequencyControl.addEventListener('change', () => editBand(Number(editIndex.value), { frequency: Number(frequencyControl.value) }));
      qControl = el('input');
      Object.assign(qControl, { type: 'number', min: 0.1, max: 18, step: 0.1 });
      qControl.addEventListener('change', () => editBand(Number(editIndex.value), { q: Number(qControl.value) }));
      typeControl = select([['peaking', 'Peaking'], ['lowshelf', 'Low shelf'], ['highshelf', 'High shelf']],
        (type) => editBand(Number(editIndex.value), { type }));
      const text = el('textarea');
      text.rows = 4;
      text.maxLength = 2500;
      const filterTypes = { PK: 'peaking', LS: 'lowshelf', HS: 'highshelf' };
      const inverse = { peaking: 'PK', lowshelf: 'LS', highshelf: 'HS' };
      details.append(advanced.node, labeled('Band', editIndex), labeled('Frequency (Hz)', frequencyControl),
        labeled('Q', qControl), labeled('Type', typeControl), labeled('Filter text', text),
        button('Import filters', () => {
          const rows = text.value.trim().split(/\r?\n/).filter(Boolean);
          const parsed = rows.map((row) => /^ON\s+(PK|LS|HS)\s+Fc\s+([\d.]+)\s+Hz\s+Gain\s+([+-]?[\d.]+)\s+dB\s+Q\s+([\d.]+)$/i.exec(row.trim().replace(/^Filter\s*:\s*/i, '')));
          if (!rows.length || rows.length > 10 || parsed.some((match) => !match || match.slice(2).some((value) => !Number.isFinite(Number(value))))) {
            notice('Enter up to ten valid Filter: ON PK Fc 100 Hz Gain 3 dB Q 1 lines.');
            return;
          }
          const flat = dsp.normalizeSettings({ advanced: true });
          const bands = flat.bands.map((band, i) => parsed.at(i) ? {
            type: filterTypes[parsed.at(i)[1].toUpperCase()], frequency: +parsed.at(i)[2], gain: +parsed.at(i)[3], q: +parsed.at(i)[4],
          } : band);
          edit({ advanced: true, preset: 'custom', bands }, true);
          notice('Filters imported.');
        }),
        button('Export filters', () => {
          text.value = eqValue().bands.map((band) => `Filter: ON ${inverse[band.type]} Fc ${band.frequency} Hz Gain ${band.gain} dB Q ${band.q}`).join('\n');
          text.focus();
          text.select();
        }));
      const transfer = el('details', 'sound-details');
      const file = el('input');
      file.type = 'file';
      file.accept = '.json,application/json';
      file.setAttribute('aria-label', 'Open Dino preset file');
      const choices = el('div', 'sound-controls');
      file.addEventListener('change', async () => {
        const selected = file.files[0];
        choices.replaceChildren();
        if (!selected) return;
        try {
          if (selected.size > 16384) throw new Error('Too large');
          const curves = dsp.portableCurves(await selected.text());
          if (selected !== file.files[0]) return;
          for (const [name, gains] of curves) {
            choices.append(button('Apply ' + name, () => {
              const bands = dsp.normalizeSettings().bands.map((band, i) => ({ ...band, gain: gains.at(i) }));
              edit({ advanced: false, preset: 'custom', bands }, true);
              notice('Applied ' + name);
            }));
          }
        } catch { notice('Choose a Dino preset JSON file with ten whole numbers per curve.'); }
      });
      const curveName = el('input');
      curveName.type = 'text';
      curveName.maxLength = 40;
      curveName.value = 'Desktop mix';
      transfer.append(el('summary', null, 'Transfer sound between devices'),
        el('p', 'sound-description', 'Share ten band gains only. Values round to whole dB. Open a Dino JSON file to choose a curve.'),
        labeled('Curve name', curveName),
        button('Save curve for another device', () => {
          const gains = eqValue().bands.map(band => Math.round(band.gain));
          if (gains.some(gain => Math.abs(gain) > 12)) return notice('Keep each band within 12 dB for portable curves.');
          const text = JSON.stringify({ version: 1, presets: { [curveName.value.trim()]: gains } });
          try { dsp.portableCurves(text); } catch { return notice('Enter a valid curve name up to 40 characters.'); }
          const link = el('a');
          link.download = 'Dino-sound-presets.json';
          link.href = 'data:application/json;charset=utf-8,' + encodeURIComponent(text);
          link.click();
        }), file, choices);
      wrapper.append(transfer);
      siteList = el('div', 'sound-sites');
      wrapper.append(labeled('Sound button', appearance), labeled('Sound shortcut', shortcut), gate, details, siteList);
    } else {
      wrapper.append(button('Open Sound settings', openSettings));
    }
    root.append(wrapper);
    return {
      root: wrapper, canvas, status, toggle: toggle.input, profile, preset, allow, block, remember, reload, mute, sliders, eqValue,
      bass, treble, boost, headroom: headroom.input, warning, mode, width, layout, layoutRow, crossfeed, capability, level, meter,
      appearance, shortcut, siteList, advanced, frequencyControl, qControl, typeControl, editIndex, sitesKey: '',
    };
  }

  function setUi(editor) {
    if (!editor || !editor.root.isConnected || !state) return;
    const eq = editor.eqValue();
    function value(control, next) {
      if (control && control !== document.activeElement) control.value = String(next);
    }
    editor.toggle.checked = state.enabled && (editor === settingsEditor || Boolean(state.site?.allow));
    value(editor.profile, editor.appearance ? state.profile : state.effectiveProfile);
    value(editor.preset, eq.preset);
    const status = state.reason === 'silent' ? reasons.silent : announce || (state.reason === 'comparing' ? reasons.comparing : state.routed ? reasons.active : state.enabled && state.site?.allow === false
      ? 'This site is excluded. Original playback is active.' : state.enabled && state.origin && !state.site?.allow
        ? 'Choose Use EQ on this site to hear your changes.' : reasons[state.reason] || reasons.direct);
    if (editor.status.textContent !== status) editor.status.textContent = status;
    editor.allow.disabled = !state.origin;
    editor.allow.hidden = state.enabled && state.site?.allow === true;
    editor.block.disabled = !state.origin || state.site?.allow === false;
    editor.block.hidden = !state.enabled || !state.site?.allow;
    editor.remember.disabled = !state.origin || state.private || Boolean(state.site?.eq);
    const rememberLabel = state.site?.eq ? 'Curve remembered for this site' : 'Remember curve for this site';
    if (editor.remember.textContent !== rememberLabel) editor.remember.textContent = rememberLabel;
    editor.reload.hidden = state.reason !== 'silent';
    editor.mute.disabled = !state.origin;
    editor.mute.textContent = state.muted ? 'Unmute tab' : 'Mute tab';
    editor.sliders.forEach((slider, i) => {
      slider.min = eq.advanced ? -24 : -12;
      slider.max = eq.advanced ? 24 : 12;
      value(slider, eq.bands.at(i).gain);
      slider.setAttribute('aria-valuetext', `${eq.bands.at(i).gain} decibels`);
    });
    value(editor.bass, eq.bands[0].gain);
    value(editor.treble, eq.bands[9].gain);
    value(editor.boost, Math.round(eq.volume * 100));
    editor.boost.setAttribute('aria-valuetext', `${Math.round(eq.volume * 100)} percent`);
    editor.headroom.checked = eq.autoPreamp;
    editor.warning.hidden = eq.volume <= 1;
    editor.level.hidden = !Number.isFinite(state.peak) || !state.routed;
    editor.meter.value = state.peak ?? 0;
    value(editor.mode, state.spatial);
    editor.mode.options[1].disabled = !state.capability.showStereoWidth;
    editor.mode.options[2].disabled = !state.capability.virtualSurroundAllowed;
    editor.width.disabled = !state.capability.showStereoWidth;
    value(editor.width, Math.round(state.width * 100));
    value(editor.layout, state.layout);
    editor.layoutRow.hidden = !state.capability.outputLayouts.includes('5.1');
    for (const option of editor.layout.options) option.disabled = !state.capability.outputLayouts.includes(option.value);
    editor.crossfeed.input.checked = state.crossfeed;
    editor.crossfeed.input.disabled = !state.capability.showCrossfeed;
    editor.capability.textContent = state.capability.channels
      // eslint-disable-next-line security/detect-object-injection -- Known audio profile or codec name.
      ? `Output: ${state.capability.channels} channels at ${state.capability.sampleRate ?? 'unknown'} Hz. Virtual surround needs headphones and a verified multichannel source.${state.codecs ? ' Reported codecs: ' + (Object.keys(state.codecs).filter((name) => state.codecs[name]).join(', ') || 'none') + '.' : ''}`
      : 'Output capability is unknown until supported audio starts. Surround controls are disabled.';
    if (editor.appearance) {
      value(editor.appearance, state.capsule);
      value(editor.shortcut, state.shortcut);
      editor.advanced.input.checked = eq.advanced;
      const band = eq.bands[Number(editor.editIndex.value)];
      value(editor.frequencyControl, band.frequency);
      value(editor.qControl, band.q);
      value(editor.typeControl, band.type);
      for (const control of [editor.frequencyControl, editor.qControl, editor.typeControl]) control.disabled = !eq.advanced;
      const next = JSON.stringify(state.sites);
      if (next !== editor.sitesKey) {
        editor.sitesKey = next;
        editor.siteList.replaceChildren(el('h4', null, 'Site audio preferences'));
        for (const site of state.sites) {
          const row = el('div', 'sound-site-row');
          row.append(el('span', null, `${site.origin} · ${site.allowed ? 'Allowed' : 'Excluded'}`),
            button('Remove', () => run(api.soundSite({ action: 'remove', origin: site.origin }))));
          editor.siteList.append(row);
        }
        if (!state.sites.length) editor.siteList.append(el('p', 'sound-description', 'No saved sites.'));
      }
    }
    curve(editor.canvas, eq, state.spectrum);
  }

  function repaint() {
    if (drawQueued) return;
    drawQueued = true;
    requestAnimationFrame(() => {
      drawQueued = false;
      if (!state) return;
      if (capsule) {
        capsule.disabled = !(state.visible || state.panel);
        capsule.classList.toggle('sound-visible', state.visible || state.panel);
        capsule.classList.toggle('sound-playing', state.audible && !state.spectrum);
        capsule.setAttribute('aria-expanded', String(state.panel));
        const shortcutLabel = state.shortcut === 'off' ? '' : ` (Alt+Shift+${state.shortcut.at(-1)})`;
        capsule.title = state.title ? `Sound · ${state.title}` : `Sound${shortcutLabel}`;
        bars.forEach((bar, index) => {
          const group = state.spectrum?.slice(index * 6, (index + 1) * 6);
          bar.style.setProperty('--sound-level', (3 + (group ? Math.max(...group) * .75 : 0)) / 15);
        });
      }
      if (dock) {
        const appearance = state.appearance || {};
        const theme = !appearance.theme || ['system', 'high-contrast'].includes(appearance.theme)
          ? (systemDark.matches ? 'night' : 'daylight') : appearance.theme;
        document.body.className = [
          'sound-popover',
          `palette-${theme}`,
          theme !== 'daylight' && 'theme-dark',
          (appearance.highContrast || appearance.theme === 'high-contrast') && 'high-contrast',
          appearance.reduceMotion && 'reduce-motion',
          appearance.reduceEffects && 'reduce-effects',
        ].filter(Boolean).join(' ');
        setUi(dockEditor);
        const reduced = appearance.reduceMotion || appearance.reduceEffects;
        if (openingPopover || reduced) {
          window.animateDinoPopover(dockEditor.root, reduced);
          openingPopover = false;
        }
      }
      if (settingsMount?.isConnected) setUi(settingsEditor);
    });
  }

  if (capsule) {
    function togglePanel() {
      const anchor = capsule.getBoundingClientRect();
      run(api.soundPanel({ open: !state?.panel, y: anchor.bottom + 6, right: anchor.right }));
    }
    capsule.addEventListener('click', togglePanel);
    capsule.addEventListener('contextmenu', (event) => { event.preventDefault(); run(api.soundMenu()); });
    api.onSoundOpen(togglePanel);
    api.onSoundDismiss(() => { if (state?.panel) run(api.soundPanel({ open: false })); });
    api.onSoundSettings(openSettings);
  }
  if (dock) {
    dockEditor = buildEditor(dock, false);
    systemDark.addEventListener('change', repaint);
    api.onSoundShown(() => {
      openingPopover = true;
      dock.querySelector('input,button')?.focus({ preventScroll: true });
      run(api.soundGet());
    });
    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') run(api.closeSound());
    });
  }
  window.addEventListener('blur', () => { if (comparing) { comparing = false; run(api.soundCompare(false)); } });
  api.onSoundState((next) => { state = next; repaint(); });
  window.DinoSoundUi = {
    unmountSettings() {
      settingsMount = settingsEditor = undefined;
    },
    mountSettings(root) {
      settingsMount = root;
      settingsEditor = buildEditor(root, true);
      repaint();
      run(api.soundGet());
    },
  };
  if (capsule) run(api.soundGet());
})();
