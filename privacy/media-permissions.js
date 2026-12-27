const DEVICE_NAMES = { audio: 'microphone', video: 'camera' };

function secureOrigin(input) {
  try {
    const url = new URL(input);
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    return url.protocol === 'https:' || (url.protocol === 'http:' && loopback) ? url.origin : null;
  } catch {
    return null;
  }
}

function createMediaPermissionPolicy({ getOwner, showPrompt, reportDenied, reportDecision }) {
  const documents = new WeakMap();
  const windowPrompts = new WeakMap();

  function requestOrigin(contents, details) {
    if (!contents || contents.isDestroyed() || contents.isLoadingMainFrame() || details?.isMainFrame !== true) return null;
    const origin = secureOrigin(details.requestingUrl);
    if (!origin || secureOrigin(contents.getURL()) !== origin) return null;
    if (details.securityOrigin && secureOrigin(details.securityOrigin) !== origin) return null;
    return origin;
  }

  function documentState(contents) {
    let state = documents.get(contents);
    if (state) return state;
    state = { decisions: new Map(), origin: null, prompt: null, epoch: 0 };
    const reset = () => {
      state.epoch += 1;
      state.decisions.clear();
      state.origin = null;
      state.prompt?.abort();
    };
    contents.on('did-start-navigation', (_event, _url, sameDocument, mainFrame) => {
      if (mainFrame && !sameDocument) reset();
    });
    contents.on('render-process-gone', reset);
    contents.once('destroyed', reset);
    documents.set(contents, state);
    return state;
  }

  function check(contents, requestingOrigin, details) {
    const origin = requestOrigin(contents, details);
    if (!origin || origin !== secureOrigin(requestingOrigin)) return false;
    const owner = getOwner(contents);
    if (!owner?.active) return false;
    const state = documents.get(contents);
    return state?.origin === origin && state.decisions.get(details.mediaType) === true;
  }

  async function request(contents, details) {
    const origin = requestOrigin(contents, details);
    const types = Array.isArray(details?.mediaTypes) ? [...new Set(details.mediaTypes)] : [];
    if (!origin || !types.length || types.some((type) => !Object.hasOwn(DEVICE_NAMES, type))) return false;
    const owner = getOwner(contents);
    if (!owner?.active || !owner.win.isFocused()) return false;
    const state = documentState(contents);
    if (state.origin !== origin) {
      state.origin = origin;
      state.decisions.clear();
    }
    if (types.some((type) => state.decisions.get(type) === false)) return false;
    const unresolved = types.filter((type) => !state.decisions.has(type));
    if (!unresolved.length) return true;
    if (windowPrompts.has(owner.win)) return false;

    const controller = new globalThis.AbortController();
    const epoch = state.epoch;
    const devices = unresolved.map((type) => Object.getOwnPropertyDescriptor(DEVICE_NAMES, type)?.value).join(' and ');
    windowPrompts.set(owner.win, controller);
    state.prompt = controller;
    const abort = () => controller.abort();
    owner.win.once('closed', abort);
    try {
      const { response } = await showPrompt(owner.win, {
        type: 'question',
        title: 'Dino Browser · Site permission',
        message: `Allow ${origin} to use your ${devices}?`,
        detail: 'Permission applies until you leave or reload this page.',
        buttons: ['Block', 'Allow once'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
        signal: controller.signal,
      });
      if (controller.signal.aborted || state.epoch !== epoch || requestOrigin(contents, details) !== origin
        || !getOwner(contents)?.active) return false;
      for (const type of unresolved) state.decisions.set(type, response === 1);
      return response === 1;
    } finally {
      owner.win.removeListener('closed', abort);
      windowPrompts.delete(owner.win);
      state.prompt = null;
    }
  }

  function configure(targetSession) {
    targetSession.setPermissionCheckHandler((contents, permission, origin, details) => {
      if (permission === 'media') return check(contents, origin, details);
      return permission === 'fullscreen' && Boolean(getOwner(contents));
    });
    targetSession.setPermissionRequestHandler((contents, permission, callback, details) => {
      if (permission !== 'media') {
        const allowed = permission === 'fullscreen' && Boolean(getOwner(contents));
        if (!allowed) reportDenied(contents, permission);
        if (contents && !contents.isDestroyed()) reportDecision?.(contents, permission, allowed);
        callback(allowed);
        return;
      }
      void request(contents, details).catch(() => false).then((allowed) => {
        if (!contents || contents.isDestroyed()) return;
        if (!allowed) reportDenied(contents, permission);
        reportDecision?.(contents, permission, allowed);
        callback(allowed);
      });
    });
  }

  return { configure };
}

module.exports = { createMediaPermissionPolicy };
