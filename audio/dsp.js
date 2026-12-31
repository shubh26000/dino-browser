/* global globalThis window document location navigator AudioContext AbortController performance */
'use strict';

(() => {
  const FREQUENCIES = Object.freeze([31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]);
  const FILTERS = new Set(['peaking', 'lowshelf', 'highshelf']);
  const PRESETS = Object.freeze({
    flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    bass: [4, 5, 3, 1, 0, 0, 0, 0, 0, 0],
    treble: [0, 0, 0, 0, 0, 0, 1, 3, 4, 4],
    podcast: [-6, -5, -3, -2, 0, 2, 3, 2, -1, -3],
    vocal: [-3, -2, -1, 0, 1, 3, 4, 3, 0, -1],
    cinema: [3, 4, 2, 0, -1, 0, 2, 3, 2, 1],
    night: [-5, -4, -3, -2, 0, 1, 2, 1, -1, -2],
    rock: [2, 3, 2, 0, -1, 0, 1, 2, 3, 2],
    pop: [-1, 0, 1, 2, 2, 1, 0, 2, 2, 0],
    jazz: [1, 2, 1, 0, 0, 0, 1, 1, 2, 1],
    classical: [1, 1, 0, 0, 0, 0, 1, 1, 2, 1],
    electronic: [3, 4, 2, 0, -1, 0, 1, 3, 3, 2],
    acoustic: [0, 1, 2, 2, 1, 0, 0, 1, 2, 1],
    laptop: [-2, -1, 1, 3, 2, 1, 2, 1, 0, -1],
    headphones: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0],
  });
  const PRESET_NAMES = Object.freeze(Object.keys(PRESETS));
  const timeConstant = 0.02;

  function clamp(value, min, max, fallback) {
    return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
  }

  function normalizeSettings(raw = {}) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) raw = {};
    const hasPreset = typeof raw.preset === 'string' && Object.hasOwn(PRESETS, raw.preset);
    const preset = hasPreset ? PRESETS[raw.preset] : PRESETS.flat;
    const advanced = raw.advanced === true;
    const bands = FREQUENCIES.map((frequency, index) => {
      const band = Array.isArray(raw.bands) && raw.bands.at(index) && typeof raw.bands.at(index) === 'object'
        ? raw.bands.at(index) : {};
      const type = index === 0 ? 'lowshelf' : index === 9 ? 'highshelf' : 'peaking';
      const maxGain = advanced ? 24 : 12;
      return {
        type: advanced && FILTERS.has(band.type) ? band.type : type,
        frequency: advanced ? clamp(band.frequency, 20, 20000, frequency) : frequency,
        q: advanced ? clamp(band.q, 0.1, 18, 1.4) : 1.4,
        gain: clamp(band.gain, -maxGain, maxGain, preset.at(index)),
      };
    });
    return {
      enabled: raw.enabled === true,
      advanced,
      autoPreamp: raw.autoPreamp !== false,
      volume: clamp(raw.volume, 1, 2, 1),
      preset: hasPreset || raw.preset === 'custom' ? raw.preset : 'flat',
      bands,
    };
  }

  const dbToLinear = (db) => 10 ** (db / 20);
  const headroomDb = (settings) => settings.autoPreamp
    ? -Math.max(0, ...settings.bands.map((band) => band.gain)) : 0;

  function makePeakCurve() {
    const table = new Float32Array(4097);
    const knee = 0.82;
    const ceiling = 0.98;
    for (let i = 0; i < table.length; i += 1) {
      const x = i * 2 / (table.length - 1) - 1;
      const magnitude = Math.abs(x);
      const limited = magnitude <= knee ? magnitude
        : knee + (ceiling - knee) * Math.tanh((magnitude - knee) / (ceiling - knee));
      // eslint-disable-next-line security/detect-object-injection -- Numeric array index, not a property name.
      table[i] = Math.sign(x) * limited;
    }
    return table;
  }
  const peakCurve = makePeakCurve();

  function createGraph(context, initial = {}) {
    const input = context.createGain();
    const preamp = context.createGain();
    const dry = context.createGain();
    const wet = context.createGain();
    const output = context.createGain();
    const boost = context.createGain();
    const filters = FREQUENCIES.map(() => context.createBiquadFilter());
    const spatialInput = context.createGain();
    const spatialDry = context.createGain();
    const spatialWet = context.createGain();
    spatialWet.gain.value = 0;
    spatialInput.connect(spatialDry).connect(boost);
    spatialWet.connect(boost);
    let spatialMode = 'off';
    let spatialNodes = [];
    let matrix = [];
    const ceiling = context.createWaveShaper();
    ceiling.curve = peakCurve;
    ceiling.oversample = 'none';
    let settings = normalizeSettings(initial);
    let limiterChannels = 0;
    let limiterNodes = [];
    let limiters = [];
    input.connect(dry).connect(output);
    input.connect(preamp);
    let tail = preamp;
    for (const filter of filters) {
      tail.connect(filter);
      tail = filter;
    }
    // Apply the boost before the final safety stage.
    tail.connect(spatialInput);
    ceiling.connect(wet).connect(output);

    function updateCompressors(set) {
      const night = settings.preset === 'night';
      const threshold = night ? -24 : -3;
      const ratio = night ? 2.5 : 18;
      for (const { compressor, trim } of limiters) {
        set(compressor.threshold, threshold);
        set(compressor.ratio, ratio);
        set(compressor.attack, night ? 0.028 : 0.004);
        set(compressor.release, night ? 0.22 : 0.15);
        // Compensate the zero-knee compressor's built-in makeup gain.
        set(trim.gain, dbToLinear(0.6 * threshold * (1 - 1 / ratio)));
      }
    }

    function setLimiterChannels(channels) {
      if (limiterChannels === channels) return;
      limiterChannels = channels;
      boost.disconnect();
      for (const node of limiterNodes) node.disconnect();
      limiterNodes = [];
      limiters = [];
      const surround = channels > 2;
      const splitter = surround ? context.createChannelSplitter(channels) : boost;
      const merger = surround ? context.createChannelMerger(channels) : ceiling;
      if (surround) {
        boost.connect(splitter);
        merger.connect(ceiling);
        limiterNodes.push(splitter, merger);
      }
      // A single DynamicsCompressorNode accepts at most two channels.
      for (let i = 0; i < (surround ? channels : 1); i += 1) {
        const compressor = context.createDynamicsCompressor();
        const trim = context.createGain();
        compressor.knee.value = 0;
        if (surround) compressor.channelCount = 1;
        splitter.connect(compressor, i).connect(trim).connect(merger, 0, i);
        limiters.push({ compressor, trim });
        limiterNodes.push(compressor, trim);
      }
      updateCompressors((param, value) => { param.value = value; });
    }

    function configure(raw, instant = false) {
      settings = normalizeSettings(raw);
      const at = context.currentTime;
      function set(param, value) {
        param.cancelScheduledValues(at);
        if (instant) param.value = value;
        else param.setTargetAtTime(value, at, timeConstant);
      }
      set(dry.gain, settings.enabled ? 0 : 1);
      set(wet.gain, settings.enabled ? 1 : 0);
      set(boost.gain, settings.volume);
      set(preamp.gain, dbToLinear(headroomDb(settings)));
      updateCompressors(set);
      filters.forEach((filter, index) => {
        const band = settings.bands.at(index);
        filter.type = band.type;
        set(filter.frequency, Math.min(band.frequency, context.sampleRate * 0.48));
        set(filter.Q, band.q);
        set(filter.gain, band.gain);
      });
      return settings;
    }

    function spatialize({ spatial, width, crossfeed, sourceChannels, outputChannels } = {}) {
      const mode = spatial === 'virtual' && [6, 8].includes(sourceChannels) ? `virtual-${sourceChannels}`
        : spatial === 'wide' || crossfeed ? `stereo-${Boolean(crossfeed)}` : 'off';
      const preserveChannels = mode === 'off' && [6, 8].includes(sourceChannels) && outputChannels >= sourceChannels;
      setLimiterChannels(preserveChannels ? sourceChannels : 2);
      if (mode !== spatialMode) {
        if (spatialNodes.length) {
          spatialInput.disconnect(spatialNodes[0]);
          for (const node of spatialNodes) node.disconnect();
        }
        spatialNodes = [];
        matrix = [];
        spatialMode = mode;
        if (mode.startsWith('virtual')) {
          const splitter = context.createChannelSplitter(sourceChannels);
          spatialInput.connect(splitter);
          spatialNodes.push(splitter);
          const angles = [-30, 30, 0, 0, -110, 110, -150, 150];
          for (let channel = 0; channel < sourceChannels; channel += 1) {
            const level = context.createGain();
            // Quiet down the summed bed before the shared limiter.
            level.gain.value = channel === 3 ? 0.18 : 0.45;
            splitter.connect(level, channel);
            spatialNodes.push(level);
            if (channel === 3) {
              const low = context.createBiquadFilter();
              low.type = 'lowpass';
              low.frequency.value = 120;
              level.connect(low).connect(spatialWet);
              spatialNodes.push(low);
            } else {
              const pan = context.createPanner();
              pan.panningModel = 'HRTF';
              const angle = angles.at(channel) * Math.PI / 180;
              pan.positionX.value = Math.sin(angle);
              pan.positionZ.value = -Math.cos(angle);
              level.connect(pan).connect(spatialWet);
              spatialNodes.push(pan);
            }
          }
        } else if (mode.startsWith('stereo')) {
          const splitter = context.createChannelSplitter(2);
          const merger = context.createChannelMerger(2);
          spatialInput.connect(splitter);
          merger.connect(spatialWet);
          spatialNodes.push(splitter, merger);
          for (let channel = 0; channel < 2; channel += 1) {
            const own = context.createGain();
            const other = context.createGain();
            splitter.connect(own, channel);
            splitter.connect(other, 1 - channel);
            own.connect(merger, 0, channel);
            other.connect(merger, 0, channel);
            matrix.push({ own, other });
            spatialNodes.push(own, other);
            if (crossfeed) {
              const low = context.createBiquadFilter();
              low.type = 'lowpass';
              low.frequency.value = 700;
              const delay = context.createDelay(0.03);
              delay.delayTime.value = 0.00035;
              const mix = context.createGain();
              mix.gain.value = 0.12;
              splitter.connect(low, 1 - channel);
              low.connect(delay).connect(mix).connect(merger, 0, channel);
              spatialNodes.push(low, delay, mix);
            }
          }
        }
        spatialDry.gain.setTargetAtTime(mode === 'off' ? 1 : 0, context.currentTime, timeConstant);
        spatialWet.gain.setTargetAtTime(mode === 'off' ? 0 : 1, context.currentTime, timeConstant);
      }
      const scale = spatial === 'wide' ? clamp(width, 0, 2, 1) : 1;
      for (const { own, other } of matrix) {
        own.gain.setTargetAtTime((1 + scale) / 2, context.currentTime, timeConstant);
        other.gain.setTargetAtTime((1 - scale) / 2, context.currentTime, timeConstant);
      }
    }

    setLimiterChannels(2);
    configure(initial, true);
    return { input, output, filters, configure, spatialize };
  }

  function portableCurves(text) {
    if (typeof text !== 'string' || text.length > 16384) throw new Error('Invalid preset file');
    const data = JSON.parse(text);
    if (data?.version !== 1 || !data.presets || typeof data.presets !== 'object' || Array.isArray(data.presets)) throw new Error('Invalid presets');
    const curves = Object.entries(data.presets);
    if (!curves.length || curves.length > 24) throw new Error('Invalid preset count');
    for (const [name, gains] of curves) {
      if (!name || name.trim() !== name || name.length > 40 || /[\p{Cc}\p{Cf}]/u.test(name)
        || !Array.isArray(gains) || gains.length !== 10
        || !gains.every(g => Number.isInteger(g) && Math.abs(g) <= 12)) throw new Error('Invalid curve');
    }
    return curves;
  }

  const dsp = { portableCurves, FREQUENCIES, PRESET_NAMES, normalizeSettings, headroomDb, createGraph };
  if (typeof window === 'object' && typeof process === 'object' && process.sandboxed && typeof require === 'function') {
    installSoundPreload();
  } else if (typeof module === 'object' && module.exports) module.exports = dsp;
  else globalThis.DinoAudioDsp = dsp;

  function installSoundPreload() {
    if (!process.isMainFrame || !/^https?:$/.test(location.protocol)) return;
    const { ipcRenderer } = require('electron');
    let policy = {};
    let context;
    let contextPending;
    let route;
    let checking = false;
    let scanTimer;
    let idleTimer;
    let deviceTimer;
    let deviceRevision = 0;
    let lastMessage;
    let selected = null;
    const protectedElements = new WeakSet();
    const unsupportedElements = new WeakMap();
    const frameListeners = new AbortController();
    const listen = { capture: true, signal: frameListeners.signal };

    function report(reason, spectrum, extra = {}) {
      const payload = {
        reason, routed: Boolean(route?.live),
        channels: context?.destination.maxChannelCount ?? null,
        rate: context?.sampleRate ?? null,
        sourceChannels: route?.channels ?? null,
        context: context?.state ?? 'none',
        codecSupport: context ? {
          aac: window.MediaSource?.isTypeSupported('audio/mp4; codecs="mp4a.40.2"') === true,
          opus: window.MediaSource?.isTypeSupported('audio/webm; codecs="opus"') === true,
          ac3: window.MediaSource?.isTypeSupported('audio/mp4; codecs="ac-3"') === true,
          eac3: window.MediaSource?.isTypeSupported('audio/mp4; codecs="ec-3"') === true,
        } : null,
        ...extra,
      };
      const key = JSON.stringify(payload);
      if (!spectrum && key === lastMessage) return;
      lastMessage = key;
      ipcRenderer.send('sound:status', spectrum ? { ...payload, spectrum } : payload);
    }

    function inspect(element) {
      if (!element) return 'no-media';
      if (element.mediaKeys || protectedElements.has(element)) return 'protected';
      if (element.srcObject) return 'call';
      if (element.paused || element.ended || element.muted || element.volume === 0) return 'idle';
      if (typeof element.captureStream !== 'function' || !element.currentSrc) return 'unsupported';
      try {
        const url = new URL(element.currentSrc);
        if (url.origin !== location.origin && !['anonymous', 'use-credentials'].includes(element.crossOrigin)) return 'cross-origin';
      } catch { return 'unsupported'; }
      if (unsupportedElements.get(element) === element.currentSrc) return 'unsupported';
      return '';
    }

    function stop(reason, blocked = false) {
      const active = route;
      route = null;
      if (active) {
        active.events.abort();
        clearTimeout(active.timer);
        active.gate.gain.value = 0;
        if (active.live && active.element.muted) active.element.muted = false;
        active.stream.getTracks().forEach((track) => track.stop());
        active.source.disconnect();
        active.graph.output.disconnect();
        active.gate.disconnect();
        if (blocked) unsupportedElements.set(active.element, active.url);
      }
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        if (!route && !checking && context?.state === 'running') void context.suspend().catch(() => {});
      }, 2200);
      report(reason, null, blocked ? { failed: true } : {});
    }

    function obtainContext() {
      if (context?.state === 'running') return context;
      if (!contextPending) {
        try {
          if (!context || context.state === 'closed') {
            context = new AudioContext({ latencyHint: 'interactive' });
            const created = context;
            created.addEventListener('statechange', () => {
              if (route && context === created && created.state !== 'running') stop('activation');
            });
          }
          const current = context;
          const pending = Promise.race([
            current.resume().then(() => current.state === 'running' ? current : null, () => null),
            new Promise((resolve) => setTimeout(() => resolve(null), 350)),
          ]).finally(() => { if (contextPending === pending) contextPending = null; });
          contextPending = pending;
        } catch { return null; }
      }
      return contextPending;
    }

    function levels(analyser, output) {
      analyser.getByteFrequencyData(output);
      return Array.from({ length: 24 }, (_, i) => {
        const lower = Math.floor((output.length / 2) ** (i / 24)) - 1;
        const upper = Math.max(lower + 1, Math.floor((output.length / 2) ** ((i + 1) / 24)));
        let max = 0;
        for (let x = lower; x < upper; x += 1) max = Math.max(max, output.at(x));
        return Math.round(max / 17);
      });
    }

    function sample(active) {
      if (route !== active) return;
      if (!policy.enabled || context.state !== 'running'
        || active.url !== active.element.currentSrc || active.track.readyState !== 'live' || active.track.muted
        || active.element.paused || active.element.ended || active.element.mediaKeys || active.element.srcObject
        || active.element.volume === 0 || (active.live && !active.element.muted)) {
        stop('direct');
        return;
      }
      active.analyser.getFloatTimeDomainData(active.buffer);
      const now = performance.now();
      let peak = 0;
      for (const value of active.buffer) peak = Math.max(peak, Math.abs(value));
      const signal = peak > 0.00015;
      if (active.element.currentTime !== active.mediaTime) {
        active.mediaTime = active.element.currentTime;
        active.lastAdvance = now;
      }
      if (signal) active.lastSignal = now;
      if (!active.live && signal && !active.element.muted) {
        // The direct player stays untouched until the parallel route proves it has samples.
        active.element.muted = true;
        active.live = true;
        active.gate.gain.setTargetAtTime(active.element.volume, context.currentTime, 0.008);
        report('active');
      } else if (now - active.lastSignal > (active.live ? 1500 : 1700)) {
        const failed = active.live && now - active.lastAdvance < 400;
        stop(failed ? 'silent' : 'unsupported', failed);
        return;
      }
      if (policy.visualizer && active.live) report(policy.compare ? 'comparing' : 'active', levels(active.analyser, active.bins), {
        peak: Math.min(100, Math.round(peak * active.element.volume * 100)),
      });
      const interval = policy.battery ? (policy.visualizer ? 95 : 180) : (policy.visualizer ? 40 : 120);
      active.timer = setTimeout(() => sample(active), interval);
    }

    function updateLayout(ctx, sourceChannels) {
      const steps = { stereo: 2, '5.1': 6, '7.1': 8 };
      const max = ctx.destination.maxChannelCount;
      const count = steps[policy.layout] || Math.min(max, sourceChannels || 2);
      if (count >= 1 && count <= max && ctx.destination.channelCount !== count) {
        try { ctx.destination.channelCount = count; } catch { /* Endpoint refused the layout change. */ }
      }
    }

    async function start(element) {
      if (!policy.enabled || route || checking || deviceTimer) return;
      const reason = inspect(element);
      if (reason) {
        report(reason);
        return;
      }
      const url = element.currentSrc;
      const revision = deviceRevision;
      clearTimeout(idleTimer);
      checking = true;
      let stream;
      try {
        const ctx = await obtainContext();
        if (!policy.enabled || route || revision !== deviceRevision || inspect(element) || url !== element.currentSrc) return;
        if (!ctx) { report('activation'); return; }
        stream = element.captureStream();
        stream.getVideoTracks().forEach((track) => track.stop());
        const track = stream.getAudioTracks()[0];
        if (!track || track.readyState !== 'live') { report('unsupported'); return; }
        const source = ctx.createMediaStreamSource(stream);
        const graph = createGraph(ctx, { ...policy.eq, enabled: true });
        const channels = track.getSettings().channelCount || null;
        updateLayout(ctx, policy.spatial === 'virtual' ? 2 : channels);
        graph.spatialize({ ...policy, sourceChannels: channels, outputChannels: ctx.destination.channelCount });
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        const gate = ctx.createGain();
        gate.gain.value = 0;
        source.connect(graph.input);
        graph.output.connect(analyser).connect(gate).connect(ctx.destination);
        const events = new AbortController();
        route = { element, url, stream, track, source, graph, channels, analyser, gate, live: false, events,
          buffer: new Float32Array(analyser.fftSize), bins: new Uint8Array(analyser.frequencyBinCount), lastSignal: performance.now(),
          lastAdvance: performance.now(), mediaTime: element.currentTime };
        for (const event of ['emptied', 'loadstart', 'pause', 'ended', 'abort', 'error', 'encrypted', 'seeking']) {
          element.addEventListener(event, () => stop(event === 'encrypted' ? 'protected' : 'direct'), { signal: events.signal });
        }
        element.addEventListener('volumechange', () => {
          if (!route?.live) return;
          if (!element.muted || element.volume === 0) stop('direct');
          else gate.gain.setTargetAtTime(element.volume, ctx.currentTime, 0.015);
        }, { signal: events.signal });
        track.addEventListener('mute', () => stop('direct'), { signal: events.signal });
        track.addEventListener('ended', () => stop('direct'), { signal: events.signal });
        stream = null;
        sample(route);
      } catch (error) {
        unsupportedElements.set(element, url);
        stop(error.name === 'SecurityError' ? 'cross-origin' : 'unsupported');
      } finally {
        stream?.getTracks().forEach((track) => track.stop());
        checking = false;
      }
    }

    function scan() {
      if (!policy.enabled || route || deviceTimer) return;
      const media = [];
      let roots = [document];
      while (roots.length && media.length < 64) {
        const root = roots.shift();
        media.push(...root.querySelectorAll('audio,video'));
        let count = 0;
        for (const element of root.querySelectorAll('*')) {
          if (element.shadowRoot) roots.push(element.shadowRoot);
          if (++count >= 512) break;
        }
        roots = roots.slice(0, 16);
      }
      const found = media.find((element) => !inspect(element)) || media.find((element) => !element.paused);
      const candidate = found || selected?.deref();
      selected = candidate?.isConnected ? new WeakRef(candidate) : null;
      void start(selected?.deref());
    }

    function setPolicy(_event, next) {
      policy = next || {};
      clearTimeout(scanTimer);
      if (!policy.enabled) { selected = null; stop('direct'); return; }
      if (route) {
        try {
          updateLayout(context, policy.spatial === 'virtual' ? 2 : route.channels);
          const eq = policy.compare ? { ...policy.eq, enabled: false, volume: 1 } : { ...policy.eq, enabled: true };
          const key = JSON.stringify(eq);
          if (key !== route.eqKey) {
            route.eqKey = key;
            route.graph.configure(eq);
          }
          route.graph.spatialize({
            spatial: policy.compare ? 'off' : policy.spatial,
            crossfeed: !policy.compare && policy.crossfeed,
            width: policy.width,
            sourceChannels: route.channels,
            outputChannels: context.destination.channelCount,
          });
          if (route.live) report(policy.compare ? 'comparing' : 'active');
        } catch {
          stop('unsupported', true);
        }
        return;
      }
      if (!policy.compare) scanTimer = setTimeout(scan, 30);
    }

    document.addEventListener('encrypted', (event) => {
      protectedElements.add(event.target);
      if (route?.element === event.target) stop('protected');
    }, listen);
    for (const event of ['playing', 'seeked', 'volumechange']) {
      document.addEventListener(event, ({ target }) => {
        if (!policy.enabled || policy.compare || route || !['AUDIO', 'VIDEO'].includes(target.tagName)) return;
        selected = new WeakRef(target);
        void start(target);
      }, listen);
    }
    window.addEventListener('pointerup', () => { if (policy.enabled && !route && !policy.compare) scan(); }, listen);
    window.addEventListener('pagehide', () => {
      selected = null;
      stop('direct');
      clearTimeout(scanTimer);
      clearTimeout(deviceTimer);
      deviceTimer = null;
    }, listen);
    window.addEventListener('pageshow', () => ipcRenderer.send('sound:ready'), listen);
    navigator.mediaDevices?.addEventListener('devicechange', () => {
      if (!route && !context && !deviceTimer) return;
      const previous = context;
      context = null;
      contextPending = null;
      deviceRevision += 1;
      clearTimeout(deviceTimer);
      deviceTimer = setTimeout(() => { deviceTimer = null; scan(); }, 350);
      stop('output-changed');
      if (previous && previous.state !== 'closed') void previous.close().catch(() => {});
    }, { signal: frameListeners.signal });
    ipcRenderer.on('sound:policy', setPolicy);
    ipcRenderer.send('sound:ready');
  }
})();
