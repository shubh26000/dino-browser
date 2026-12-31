'use strict';

const { ipcMain, shell, powerMonitor, clipboard, Menu } = require('electron');
const { spatialControls } = require('./capabilities');
const { normalizeSound, soundSite, patchSound, setSoundSite } = require('./config');
const { normalizeSettings } = require('./dsp');
const { sendSoundMessage, sendSoundPanelState } = require('./sound-panel');

const REASONS = new Set(['direct', 'no-media', 'idle', 'protected', 'call', 'cross-origin', 'unsupported', 'activation', 'active', 'silent', 'comparing', 'output-changed']);

function capsuleVisibility(current, audible, now, keepOpen = false) {
  if (audible) {
    const since = current.since ?? now;
    return { since, silentAt: null, visible: current.visible || now - since >= 300 };
  }
  const silentAt = current.silentAt ?? now;
  return { since: null, silentAt, visible: current.visible && (keepOpen || now - silentAt < 8000) };
}

function cleanStatus(raw) {
  if (!raw || !REASONS.has(raw.reason)) return null;
  const count = (value) => Number.isInteger(value) && value >= 1 && value <= 32 ? value : null;
  return {
    reason: raw.reason,
    routed: raw.routed === true,
    rate: Number.isFinite(raw.rate) && raw.rate >= 8000 && raw.rate <= 384000 ? raw.rate : null,
    channels: count(raw.channels),
    sourceChannels: count(raw.sourceChannels),
    peak: Number.isInteger(raw.peak) && raw.peak >= 0 && raw.peak <= 100 ? raw.peak : null,
    context: ['running', 'suspended', 'interrupted', 'closed'].includes(raw.context) ? raw.context : 'none',
    codecSupport: raw.codecSupport ? Object.fromEntries(['aac', 'opus', 'ac3', 'eac3']
      // eslint-disable-next-line security/detect-object-injection -- Known audio profile or codec name.
      .map((name) => [name, raw.codecSupport[name] === true])) : null,
    spectrum: Array.isArray(raw.spectrum) && raw.spectrum.length === 24
      ? raw.spectrum.map((value) => Number.isInteger(value) && value >= 0 && value <= 15 ? value : 0) : null,
  };
}

function createSoundManager({ getStore, save, getWindowForUi, isPrivateWindow, allWindows }) {
  const records = new Map();
  const windows = new WeakMap();
  let tick;
  let saveTimer;
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { void save(); }, 220);
    saveTimer.unref();
  }

  function windowState(win) {
    if (!windows.has(win)) windows.set(win, { visible: false, panel: false, held: false, compare: false, sent: '', target: null });
    return windows.get(win);
  }

  // A private window inherits the initial curve, never regular site rules.
  // Keep its edits in the existing weakly owned window state.
  function config(win) {
    const shared = getStore()?.state.sound || normalizeSound();
    if (!win || !isPrivateWindow(win)) return shared;
    const state = windowState(win);
    state.sound ??= normalizeSound({ ...shared, enabled: false, sites: {} });
    return state.sound;
  }

  function attached(win, base = [...records.values()]) {
    return base.filter((record) => record.win === win && !record.contents.isDestroyed() && record.isWeb());
  }

  function choose(matching) {
    return matching.find((record) => record.audible && !record.hidden && record.active())
      || matching.filter((record) => record.audible && !record.hidden).sort((a, b) => b.lastAudible - a.lastAudible)[0]
      || matching.find((record) => record.active());
  }

  function descriptor(record, win = record?.win) {
    const sound = config(win);
    const origin = record ? soundSite(record.contents.getURL()) : '';
    // eslint-disable-next-line security/detect-object-injection -- Normalized origins in a null-prototype site dictionary.
    const rule = origin && record ? sound.sites[origin] : null;
    const profile = rule?.profile || sound.profile;
    // eslint-disable-next-line security/detect-object-injection -- Known audio profile or codec name.
    const eq = rule?.eq || sound.profiles[profile];
    return { sound, origin, rule, profile, eq };
  }

  function applyPolicy(record) {
    if (!record.ready || record.win.isDestroyed() || record.contents.isDestroyed()) return;
    const { sound, origin, rule, profile, eq } = descriptor(record);
    const status = record.status || {};
    const winState = windowState(record.win);
    const caps = spatialControls({ destinationMaxChannels: status.channels, sampleRate: status.rate }, {
      sourceChannels: status.sourceChannels, profile,
    });
    const battery = powerMonitor.isOnBatteryPower();
    const spatialAllowed = (sound.spatial !== 'virtual' || (caps.virtualSurroundAllowed && !battery))
      && (sound.spatial !== 'wide' || caps.showStereoWidth);
    const policy = {
      enabled: sound.enabled && Boolean(origin) && rule?.allow === true && record.isWeb() && !record.bypass && !record.contents.isAudioMuted(),
      eq,
      width: sound.width,
      spatial: spatialAllowed ? sound.spatial : 'off',
      crossfeed: sound.crossfeed && caps.showCrossfeed,
      layout: caps.outputLayouts.includes(sound.layout) ? sound.layout : 'auto',
      visualizer: !record.win.isMinimized() && record.win.isVisible() && winState.target === record
        && (winState.panel || (!battery && (winState.visible || sound.capsule === 'always'))),
      compare: winState.compare && winState.target === record,
      battery,
    };
    const key = JSON.stringify(policy);
    if (record.sent === key) return;
    record.sent = key;
    try { record.contents.mainFrame.send('sound:policy', policy); } catch { record.sent = ''; }
  }

  function refresh(win) {
    if (!win || win.isDestroyed()) return;
    const state = windowState(win);
    const matching = attached(win);
    Object.assign(state, capsuleVisibility(state, matching.some((record) => record.audible && !record.hidden), Date.now(), state.panel || state.held));
    if (!matching.length) state.visible = false;
    clearTimeout(state.timer);
    const threshold = state.since !== null && !state.visible ? state.since + 300
      : state.silentAt !== null && state.visible && !state.panel && !state.held ? state.silentAt + 8000 : null;
    if (threshold !== null) {
      state.timer = setTimeout(() => refresh(win), Math.max(1, threshold - Date.now()));
      state.timer.unref();
    }
    const choice = choose(matching);
    state.target = state.panel && matching.includes(state.target) ? state.target : choice;
    const record = state.target;
    const { sound, origin, rule, profile, eq } = descriptor(record, win);
    const status = record?.status || {};
    const payload = {
      visible: sound.capsule === 'always' || (sound.capsule === 'audio' && state.visible),
      panel: state.panel,
      audible: Boolean(record?.audible),
      title: record ? record.contents.getTitle().slice(0, 150) : '',
      origin, enabled: sound.enabled, site: rule || null,
      profile: sound.profile, effectiveProfile: profile, eq: sound.profiles[sound.profile], effectiveEq: eq,
      capsule: sound.capsule, shortcut: sound.shortcut, spatial: sound.spatial, width: sound.width, crossfeed: sound.crossfeed, layout: sound.layout,
      spectrum: status.spectrum || null, peak: status.peak ?? null,
      reason: record?.failure || status.reason || 'direct', routed: status.routed || false,
      muted: Boolean(record?.contents.isAudioMuted()),
      private: isPrivateWindow(win),
      appearance: state.panel ? {
        theme: getStore()?.state.settings?.theme,
        highContrast: Boolean(getStore()?.state.settings?.highContrast),
        reduceMotion: Boolean(getStore()?.state.settings?.reduceMotion),
        reduceEffects: Boolean(getStore()?.state.settings?.reduceEffects),
      } : null,
      capability: spatialControls({ destinationMaxChannels: status.channels, sampleRate: status.rate }, { sourceChannels: status.sourceChannels, profile }),
      codecs: status.codecSupport || null,
      sites: isPrivateWindow(win) ? [] : Object.entries(sound.sites).map(([key, value]) => ({ origin: key, allowed: value.allow, profile: value.profile })),
    };
    const key = JSON.stringify(payload);
    if (key !== state.sent) {
      state.sent = key;
      sendSoundMessage(win, 'browser:sound-state', payload);
      sendSoundPanelState(win, payload);
    }
    for (const rec of matching) applyPolicy(rec);
  }

  function refreshAll() {
    for (const win of allWindows()) refresh(win);
  }

  function attach(contents, win, active, isWeb, privateWindow = false) {
    if (!win || win.isDestroyed()) return;
    const record = { contents, win, active, isWeb, private: privateWindow, audible: false, lastAudible: 0 };
    records.set(contents.id, record);
    function update() {
      const audible = !contents.isDestroyed() && contents.isCurrentlyAudible() && !contents.isAudioMuted();
      if (audible !== record.audible) {
        record.audible = audible;
        if (audible) record.lastAudible = Date.now();
        else record.hidden = false;
        refresh(win);
      }
    }
    record.update = update;
    contents.on('audio-state-changed', update);
    contents.on('input-event', (_event, input) => {
      if (input.type === 'mouseDown' && windowState(win).panel && !win.isDestroyed()) {
        sendSoundMessage(win, 'browser:sound-dismiss');
      }
    });
    contents.on('did-finish-load', () => { record.sent = ''; applyPolicy(record); });
    contents.on('did-start-navigation', (_event, _url, isInPlace, mainFrame) => {
      if (!mainFrame || isInPlace) return;
      record.ready = false;
      record.status = null;
      record.sent = '';
      record.failure = null;
    });
    contents.once('destroyed', () => {
      records.delete(contents.id);
      if (record.audible && !attached(win).some((other) => other.audible)) windowState(win).visible = false;
      if (!records.size) { clearInterval(tick); tick = null; }
      refresh(win);
    });
    contents.on('render-process-gone', () => {
      record.ready = false;
      record.status = null;
      record.audible = false;
      refresh(win);
    });
    if (!tick) {
      tick = setInterval(() => {
        for (const item of records.values()) item.update();
        refreshAll();
      }, 1000);
      tick.unref();
    }
  }

  function verifyFrame(event) {
    const { sender, senderFrame } = event;
    if (!sender || sender.isDestroyed()) return null;
    const record = records.get(sender.id);
    if (!record || record.win.isDestroyed() || !senderFrame || senderFrame.isDestroyed()
        || senderFrame !== sender.mainFrame || !soundSite(senderFrame.url)) return null;
    return record;
  }

  ipcMain.on('sound:ready', (event) => {
    const record = verifyFrame(event);
    if (!record) return;
    record.ready = true;
    record.sent = '';
    applyPolicy(record);
  });
  ipcMain.on('sound:status', (event, raw) => {
    const record = verifyFrame(event);
    const status = cleanStatus(raw);
    if (!record?.ready || !status) return;
    record.status = status;
    if (status.reason === 'silent' && raw.failed === true) {
      record.failure = 'silent';
      const { sound, origin, rule } = descriptor(record);
      if (origin && rule?.allow) {
        setSoundSite(sound, origin, 'block');
        if (!record.private) void save();
      }
    }
    refresh(record.win);
  });

  function panel(win, open, held = false) {
    const state = windowState(win);
    state.panel = open;
    state.held = held;
    if (!open) state.compare = false;
    refresh(win);
  }

  function ipc(name, fn) {
    ipcMain.handle(name, (event, value) => fn(getWindowForUi(event), value));
  }
  ipc('browser:sound-get', ({ win }) => { windowState(win).sent = ''; refresh(win); });
  ipc('browser:sound-update', ({ win, privateWindow }, value) => {
    const store = getStore();
    if (!store) return false;
    if (privateWindow) {
      windowState(win).sound = patchSound(config(win), value);
      refresh(win);
      return true;
    }
    store.state.sound = patchSound(store.state.sound, value);
    scheduleSave();
    refreshAll();
    refresh(win);
    return true;
  });
  ipc('browser:sound-site', async ({ win, privateWindow }, value) => {
    const record = windowState(win).target || choose(attached(win));
    const current = record ? soundSite(record.contents.getURL()) : '';
    const action = value?.action;
    if (action === 'curve' || action === 'profile') {
      if (privateWindow || !current || value.origin !== current) return false;
      // eslint-disable-next-line security/detect-object-injection -- Site dictionary keyed by URL origin.
      const site = config().sites[current];
      if (!site?.allow || !site.eq) return false;
      if (action === 'curve') {
        if (!value.eq || typeof value.eq !== 'object' || Array.isArray(value.eq)) return false;
        site.eq = normalizeSettings(value.eq);
      } else {
        if (!['speakers', 'headphones'].includes(value.profile)) return false;
        site.profile = value.profile;
      }
      scheduleSave();
      refreshAll();
      return true;
    }
    const origin = action === 'remove' && !privateWindow ? soundSite(value?.origin) : current;
    if (!origin || !['allow', 'block', 'remember', 'remove'].includes(action)) return false;
    if (action === 'allow' && value.origin && value.origin !== current) return false;
    if (record && action === 'allow') record.bypass = false;
    if (record && ['allow', 'remember', 'remove'].includes(action)) record.failure = null;
    if (privateWindow) {
      if (action === 'remember') return false;
      const sound = config(win);
      if (action === 'allow') sound.enabled = true;
      setSoundSite(sound, origin, action);
    } else {
      const sound = config();
      if (action === 'allow') sound.enabled = true;
      // eslint-disable-next-line security/detect-object-injection -- Site dictionary keyed by URL origin.
      if (action !== 'allow' || !sound.sites[origin]?.allow) setSoundSite(sound, origin, action);
      await save();
    }
    refreshAll();
    return true;
  });
  ipc('browser:sound-compare', ({ win }, value) => {
    if (typeof value !== 'boolean') throw new TypeError('Invalid comparison state.');
    windowState(win).compare = value;
    refresh(win);
  });
  ipc('browser:sound-mute', ({ win }) => {
    const record = windowState(win).target;
    if (!record || record.contents.isDestroyed()) return;
    record.contents.setAudioMuted(!record.contents.isAudioMuted());
    record.update();
    refresh(win);
  });
  ipc('browser:sound-reload', ({ win }) => {
    const contents = windowState(win).target?.contents;
    if (contents && !contents.isDestroyed()) contents.reload();
  });
  ipc('browser:sound-system', () => {
    if (process.platform === 'darwin') return shell.openExternal('x-apple.systempreferences:com.apple.Sound-Settings.extension');
    return process.platform === 'win32' && shell.openExternal('ms-settings:sound');
  });
  ipc('browser:sound-menu', ({ win }) => {
    const record = windowState(win).target;
    Menu.buildFromTemplate([
      {
        label: record?.bypass ? 'Resume EQ on this tab' : 'Bypass EQ on this tab',
        enabled: Boolean(record),
        click: () => { record.bypass = !record.bypass; refresh(win); },
      },
      {
        label: 'Hide Sound while this tab plays',
        enabled: Boolean(record?.audible && config(win).capsule === 'audio'),
        click: () => { record.hidden = true; windowState(win).visible = false; refresh(win); },
      },
      { label: 'Open Sound settings', click: () => sendSoundMessage(win, 'browser:sound-settings') },
    ]).popup({ window: win });
  });
  ipc('browser:sound-copy', ({ win }) => {
    const status = windowState(win).target?.status || {};
    clipboard.writeText([
      'Dino Sound diagnostics',
      `Electron ${process.versions.electron}; Chromium ${process.versions.chrome}`,
      `Output channels: ${status.channels ?? 'Unknown'}`,
      `Sample rate: ${status.rate ?? 'Unknown'}`,
      `Source channels: ${status.sourceChannels ?? 'Unknown'}`,
      `Reported codecs: ${Object.entries(status.codecSupport || {}).filter(([, supported]) => supported).map(([name]) => name).join(', ') || 'Unknown'}`,
      'System spatial audio: Unknown',
      `Routing: ${status.reason || 'direct'}`,
    ].join('\n'));
  });

  function clearSites(privateOwner) {
    if (privateOwner) {
      config(privateOwner).sites = Object.create(null);
      refresh(privateOwner);
      return;
    }
    if (getStore()) getStore().state.sound.sites = Object.create(null);
    for (const win of allWindows()) {
      if (isPrivateWindow(win) && windows.get(win)?.sound) windows.get(win).sound.sites = Object.create(null);
    }
    refreshAll();
  }
  return { attach, refresh, clearSites, shortcut: win => config(win).shortcut, panel, panelOpen: (win) => Boolean(win && windowState(win).panel) };
}

module.exports = { capsuleVisibility, cleanStatus, createSoundManager };
