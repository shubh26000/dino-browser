/* global window, document, location, MutationObserver, Navigator, HTMLCanvasElement, CanvasRenderingContext2D, WebGLRenderingContext, WebGL2RenderingContext, AudioBuffer, AnalyserNode, Screen, Response, CustomEvent */
'use strict';

function installFarblingInPage(opts) {
  if (!opts || opts.mode === 'off' || window.__dinoFarblingInstalled) return;
  window.__dinoFarblingInstalled = true;

  const seed = Number(opts.seed) >>> 0;
  const strict = opts.mode === 'strict';
  const magnitude = strict ? 2 : 1;

  function hashByte(index) {
    let x = (seed ^ (index * 2654435761)) >>> 0;
    x ^= x >>> 16;
    x = Math.imul(x, 0x85ebca6b) >>> 0;
    x ^= x >>> 13;
    return (x % (magnitude * 2 + 1)) - magnitude;
  }

  function perturbBuffer(data, stride = 4) {
    if (!data || !data.length) return data;
    const step = Math.max(4, Math.floor(data.length / 64));
    for (let i = 0; i < data.length; i += step) {
      if (stride === 4 && (i % 4) === 3) continue;
      const delta = hashByte(i + data.length);
      const next = data[i] + delta;
      data[i] = Math.max(0, Math.min(255, next));
    }
    return data;
  }

  try {
    if (typeof CanvasRenderingContext2D === 'function') {
      const origGetImageData = CanvasRenderingContext2D.prototype.getImageData;
      CanvasRenderingContext2D.prototype.getImageData = function dinoGetImageData(sx, sy, sw, sh, settings) {
        const imageData = origGetImageData.call(this, sx, sy, sw, sh, settings);
        if (imageData && imageData.data) {
          perturbBuffer(imageData.data, 4);
        }
        return imageData;
      };

      if (strict) {
        const origMeasureText = CanvasRenderingContext2D.prototype.measureText;
        const widthJitter = ((seed % 7) - 3) * 0.01;
        CanvasRenderingContext2D.prototype.measureText = function dinoMeasureText(text) {
          const metrics = origMeasureText.call(this, text);
          try {
            const baseWidth = metrics.width;
            return new Proxy(metrics, {
              get(target, prop) {
                if (prop === 'width') return baseWidth + widthJitter;
                const val = Reflect.get(target, prop, target);
                return typeof val === 'function' ? val.bind(target) : val;
              },
            });
          } catch {
            return metrics;
          }
        };
      }
    }

    if (typeof HTMLCanvasElement === 'function') {
      const origToDataURL = HTMLCanvasElement.prototype.toDataURL;
      const origToBlob = HTMLCanvasElement.prototype.toBlob;

      const cloneAndFarbleCanvas = (source) => {
        if (!source || !source.width || !source.height) return source;
        const clone = document.createElement('canvas');
        clone.width = source.width;
        clone.height = source.height;
        const ctx = clone.getContext('2d');
        if (!ctx) return source;
        ctx.drawImage(source, 0, 0);
        const origGet = CanvasRenderingContext2D.prototype.getImageData;
        const img = origGet.call(ctx, 0, 0, clone.width, clone.height);
        perturbBuffer(img.data, 4);
        ctx.putImageData(img, 0, 0);
        return clone;
      };

      HTMLCanvasElement.prototype.toDataURL = function dinoToDataURL(type, quality) {
        try {
          if (this.getContext('2d', { willReadFrequently: true })) {
            const copy = cloneAndFarbleCanvas(this);
            return origToDataURL.call(copy, type, quality);
          }
        } catch {
          // Fall back if canvas is WebGL/tainted.
        }
        return origToDataURL.call(this, type, quality);
      };

      HTMLCanvasElement.prototype.toBlob = function dinoToBlob(callback, type, quality) {
        try {
          if (this.getContext('2d', { willReadFrequently: true })) {
            const copy = cloneAndFarbleCanvas(this);
            return origToBlob.call(copy, callback, type, quality);
          }
        } catch {
          // Fall back if canvas is WebGL/tainted.
        }
        return origToBlob.call(this, callback, type, quality);
      };
    }

    for (const Ctor of [
      typeof WebGLRenderingContext === 'function' ? WebGLRenderingContext : null,
      typeof WebGL2RenderingContext === 'function' ? WebGL2RenderingContext : null,
    ]) {
      if (!Ctor) continue;
      const origGetParameter = Ctor.prototype.getParameter;
      Ctor.prototype.getParameter = function dinoWebGLGetParameter(pname) {
        if (strict) {
          if (pname === 0x9245) return 'Google Inc.';
          if (pname === 0x9246) return 'ANGLE (Generic WebGL Renderer)';
        }
        return origGetParameter.call(this, pname);
      };

      const origReadPixels = Ctor.prototype.readPixels;
      Ctor.prototype.readPixels = function dinoReadPixels(x, y, width, height, format, type, pixels, dstOffset) {
        const res = origReadPixels.call(this, x, y, width, height, format, type, pixels, dstOffset);
        if (pixels && typeof pixels.length === 'number' && pixels.length >= 4 && pixels instanceof Uint8Array) {
          perturbBuffer(pixels, 4);
        }
        return res;
      };
    }

    if (typeof AudioBuffer === 'function') {
      const origGetChannelData = AudioBuffer.prototype.getChannelData;
      AudioBuffer.prototype.getChannelData = function dinoGetChannelData(channel) {
        const arr = origGetChannelData.call(this, channel);
        if (arr && arr.length > 0) {
          const step = Math.max(1, Math.floor(arr.length / 32));
          for (let i = 0; i < arr.length; i += step) {
            arr[i] += hashByte(i + channel) * 1e-7;
          }
        }
        return arr;
      };
    }

    if (typeof AnalyserNode === 'function') {
      const origFloat = AnalyserNode.prototype.getFloatFrequencyData;
      AnalyserNode.prototype.getFloatFrequencyData = function dinoFloatFreq(array) {
        origFloat.call(this, array);
        if (array && array.length > 0) {
          const step = Math.max(1, Math.floor(array.length / 16));
          for (let i = 0; i < array.length; i += step) {
            if (Number.isFinite(array[i])) array[i] += hashByte(i) * 1e-4;
          }
        }
      };
      const origByte = AnalyserNode.prototype.getByteFrequencyData;
      AnalyserNode.prototype.getByteFrequencyData = function dinoByteFreq(array) {
        origByte.call(this, array);
        if (array && array.length > 0) perturbBuffer(array, 1);
      };
    }

    if (typeof Navigator === 'function') {
      const origHw = Object.getOwnPropertyDescriptor(Navigator.prototype, 'hardwareConcurrency')?.get;
      Object.defineProperty(Navigator.prototype, 'hardwareConcurrency', {
        configurable: true,
        get() {
          const real = origHw ? Number(origHw.call(this)) : 4;
          if (strict) return 4;
          return real <= 4 ? 4 : 8;
        },
      });
      if ('deviceMemory' in Navigator.prototype) {
        const origMem = Object.getOwnPropertyDescriptor(Navigator.prototype, 'deviceMemory')?.get;
        Object.defineProperty(Navigator.prototype, 'deviceMemory', {
          configurable: true,
          get() {
            const real = origMem ? Number(origMem.call(this)) : 4;
            return strict ? 4 : Math.min(8, Math.max(4, real || 4));
          },
        });
      }
      if (strict) {
        const emptyList = Object.freeze({
          length: 0,
          item: () => null,
          namedItem: () => null,
          [Symbol.iterator]: function* emptyIter() {},
        });
        Object.defineProperty(Navigator.prototype, 'plugins', {
          configurable: true,
          get: () => emptyList,
        });
        Object.defineProperty(Navigator.prototype, 'mimeTypes', {
          configurable: true,
          get: () => emptyList,
        });
      }
    }

    if (strict && typeof Screen === 'function') {
      for (const prop of ['width', 'height', 'availWidth', 'availHeight']) {
        const desc = Object.getOwnPropertyDescriptor(Screen.prototype, prop);
        if (desc && typeof desc.get === 'function') {
          const origGet = desc.get;
          Object.defineProperty(Screen.prototype, prop, {
            configurable: true,
            get() {
              const val = Number(origGet.call(this));
              return Number.isFinite(val) ? Math.floor(val / 16) * 16 : val;
            },
          });
        }
      }
    }
  } catch {
    // Non-fatal in locked-down sandboxes.
  }
}

function installYouTubeShieldsInPage() {
  if (window.__dinoYtShieldsInstalled) return;
  window.__dinoYtShieldsInstalled = true;

  const stats = {
    prunedObjects: 0,
    skippedAds: 0,
    acceleratedAds: 0,
    hiddenOverlays: 0,
    lastAdDetectedAt: null,
  };
  window.__dinoYtShieldsStats = stats;

  const adKeys = ['adPlacements', 'playerAds', 'adSlots', 'adBreakHeartbeatParams'];

  function notifyStat(kind) {
    stats[kind] = (stats[kind] || 0) + 1;
    try {
      window.dispatchEvent(new CustomEvent('dino-yt-shields-stat', { detail: { kind, count: stats[kind] } }));
    } catch {
      // Ignore event dispatch failures.
    }
  }

  function pruneObject(target, depth = 0) {
    if (!target || typeof target !== 'object' || depth > 5) return false;
    let changed = false;

    if (Array.isArray(target)) {
      for (let i = target.length - 1; i >= 0; i -= 1) {
        const item = target[i];
        if (item && typeof item === 'object' && ('adSlotRenderer' in item || 'promotedSparklesWebRenderer' in item || 'displayAdRenderer' in item)) {
          target.splice(i, 1);
          changed = true;
        } else if (pruneObject(item, depth + 1)) {
          changed = true;
        }
      }
      return changed;
    }

    for (const key of adKeys) {
      if (Object.prototype.hasOwnProperty.call(target, key)) {
        const val = target[key];
        if ((Array.isArray(val) && val.length > 0) || (!Array.isArray(val) && val)) {
          changed = true;
        }
        if (Array.isArray(val)) target[key] = [];
        else delete target[key];
      }
    }

    for (const nestedKey of ['playerResponse', 'response', 'contents', 'twoColumnWatchNextResults', 'richGridRenderer']) {
      if (Object.prototype.hasOwnProperty.call(target, nestedKey) && target[nestedKey] && typeof target[nestedKey] === 'object') {
        if (pruneObject(target[nestedKey], depth + 1)) changed = true;
      }
    }
    return changed;
  }

  function trapGlobalProperty(propName) {
    try {
      let currentVal;
      const existing = Object.getOwnPropertyDescriptor(window, propName);
      if (existing && !existing.configurable) return;
      if (existing && 'value' in existing && existing.value) {
        currentVal = existing.value;
        if (pruneObject(currentVal)) notifyStat('prunedObjects');
      }
      Object.defineProperty(window, propName, {
        configurable: true,
        get() { return currentVal; },
        set(next) {
          if (next && typeof next === 'object' && pruneObject(next)) {
            notifyStat('prunedObjects');
          }
          currentVal = next;
        },
      });
    } catch {
      // Property trap fallback if locked down.
    }
  }

  trapGlobalProperty('ytInitialPlayerResponse');
  trapGlobalProperty('ytInitialData');

  const nativeJsonParse = JSON.parse;
  JSON.parse = function dinoPatchedJsonParse(text, reviver) {
    const parsed = nativeJsonParse.call(this, text, reviver);
    if (
      parsed
      && typeof parsed === 'object'
      && ('adPlacements' in parsed || 'playerAds' in parsed || 'adSlots' in parsed || 'playerResponse' in parsed)
    ) {
      if (pruneObject(parsed)) notifyStat('prunedObjects');
    }
    return parsed;
  };

  if (typeof Response === 'function' && Response.prototype && typeof Response.prototype.json === 'function') {
    const nativeResponseJson = Response.prototype.json;
    Response.prototype.json = async function dinoPatchedResponseJson() {
      const data = await nativeResponseJson.call(this);
      if (
        data
        && typeof data === 'object'
        && ('adPlacements' in data || 'playerAds' in data || 'adSlots' in data || 'playerResponse' in data)
      ) {
        if (pruneObject(data)) notifyStat('prunedObjects');
      }
      return data;
    };
  }

  let savedMutedState = null;
  let handlingAd = false;
  let lastSkipAt = 0;

  function checkAndSkipPlayerAds() {
    const player = document.querySelector('.html5-video-player');
    const video = player ? player.querySelector('video') : document.querySelector('video.html5-main-video');
    const adShowing = Boolean(player && (player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting')));

    const skipBtn = adShowing
      ? document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button-container button')
      : null;
    const now = Date.now();
    if (skipBtn && typeof skipBtn.click === 'function' && (now - lastSkipAt) > 250) {
      lastSkipAt = now;
      skipBtn.click();
      notifyStat('skippedAds');
    }

    const overlays = document.querySelectorAll('ytd-enforcement-message-view-model, .ytp-ad-overlay-container');
    for (const overlay of overlays) {
      if (overlay.style.display !== 'none') {
        overlay.style.setProperty('display', 'none', 'important');
        notifyStat('hiddenOverlays');
      }
    }

    if (adShowing && video) {
      stats.lastAdDetectedAt = Date.now();
      if (!handlingAd) {
        savedMutedState = video.muted;
        handlingAd = true;
      }
      video.muted = true;
      if (Number.isFinite(video.duration) && video.duration > 0.2 && video.currentTime < video.duration - 0.1) {
        video.currentTime = Math.max(0, video.duration - 0.05);
        notifyStat('acceleratedAds');
      } else if (video.playbackRate < 16) {
        try {
          video.playbackRate = 16;
          notifyStat('acceleratedAds');
        } catch {
          // Ignore unsupported playbackRate.
        }
      }
    } else if (handlingAd && video) {
      handlingAd = false;
      if (savedMutedState !== null) {
        video.muted = savedMutedState;
        savedMutedState = null;
      }
      if (video.playbackRate !== 1) {
        try {
          video.playbackRate = 1;
        } catch {
          // Ignore.
        }
      }
    }
  }

  function startObserver() {
    const root = document.documentElement || document.body;
    if (!root || typeof MutationObserver !== 'function') return;
    checkAndSkipPlayerAds();
    let observedPlayer = null;
    let playerObserver = null;
    let rootObserver = null;

    const attachPlayerObserver = () => {
      const player = document.querySelector('.html5-video-player');
      if (player && player !== observedPlayer) {
        observedPlayer = player;
        if (playerObserver) playerObserver.disconnect();
        checkAndSkipPlayerAds();
        playerObserver = new MutationObserver(checkAndSkipPlayerAds);
        playerObserver.observe(player, {
          childList: true,
          attributes: true,
          attributeFilter: ['class'],
        });
        if (rootObserver) {
          rootObserver.disconnect();
          rootObserver = null;
        }
        return true;
      }
      return Boolean(observedPlayer && document.contains(observedPlayer));
    };

    if (!attachPlayerObserver()) {
      rootObserver = new MutationObserver(() => {
        if (!attachPlayerObserver()) checkAndSkipPlayerAds();
      });
      rootObserver.observe(root, { childList: true, subtree: true });
    }
    window.addEventListener('yt-navigate-finish', () => {
      if (window.ytInitialPlayerResponse && pruneObject(window.ytInitialPlayerResponse)) notifyStat('prunedObjects');
      if (window.ytInitialData && pruneObject(window.ytInitialData)) notifyStat('prunedObjects');
      attachPlayerObserver();
      checkAndSkipPlayerAds();
    });
  }

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', startObserver, { once: true });
  } else {
    startObserver();
  }
}

function isHorizontalSwipeAllowedAtTarget(target, direction, doc = document, win = window) {
  if (!doc || !doc.documentElement || typeof win?.getComputedStyle !== 'function') return true;
  try {
    const docStyle = win.getComputedStyle(doc.documentElement);
    if (docStyle.overscrollBehaviorX === 'none' || docStyle.overscrollBehaviorX === 'contain') return false;
    if (doc.body) {
      const bodyStyle = win.getComputedStyle(doc.body);
      if (bodyStyle.overscrollBehaviorX === 'none' || bodyStyle.overscrollBehaviorX === 'contain') return false;
    }
  } catch {
    return true;
  }

  let el = target && target.nodeType === 1 ? target : target?.parentElement || null;
  const rootScroller = doc.scrollingElement || doc.documentElement;
  while (el) {
    let style;
    try {
      style = win.getComputedStyle(el);
    } catch {
      style = null;
    }
    const overflowX = style?.overflowX || '';
    const isScrollableContainer = el === rootScroller
      || el === doc.documentElement
      || overflowX === 'auto'
      || overflowX === 'scroll';
    if (isScrollableContainer && el.scrollWidth > el.clientWidth + 1) {
      if (style?.overscrollBehaviorX === 'none' || style?.overscrollBehaviorX === 'contain') {
        return false;
      }
      if (direction === 'back' && el.scrollLeft > 1) return false;
      if (direction === 'forward' && (el.scrollLeft + el.clientWidth) < (el.scrollWidth - 1)) return false;
    }
    el = el.parentElement;
  }
  return true;
}

function createSwipeGestureOverlay() {
  let host = null;
  let pill = null;
  let pathEl = null;

  function ensureMounted() {
    if (host && host.isConnected) return;
    if (!document.documentElement) return;
    host = document.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.style.position = 'fixed';
    host.style.inset = '0';
    host.style.pointerEvents = 'none';
    host.style.zIndex = '2147483647';
    const shadow = host.attachShadow({ mode: 'closed' });
    pill = document.createElement('div');
    pill.style.position = 'fixed';
    pill.style.top = '50%';
    pill.style.width = '44px';
    pill.style.height = '44px';
    pill.style.marginTop = '-22px';
    pill.style.borderRadius = '999px';
    pill.style.display = 'flex';
    pill.style.alignItems = 'center';
    pill.style.justifyContent = 'center';
    pill.style.boxShadow = '0 8px 24px rgba(0, 0, 0, 0.35)';
    pill.style.border = '1px solid rgba(255, 255, 255, 0.16)';
    pill.style.backdropFilter = 'blur(8px)';
    pill.style.transition = 'background-color 120ms ease, transform 40ms linear, opacity 120ms ease';
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '20');
    svg.setAttribute('height', '20');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', '#ffffff');
    svg.setAttribute('stroke-width', '2.5');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    pathEl = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    svg.append(pathEl);
    pill.append(svg);
    shadow.append(pill);
    document.documentElement.append(host);
  }

  return {
    update(direction, progress, ready) {
      ensureMounted();
      if (!pill || !pathEl) return;
      const clamped = Math.max(0, Math.min(1, progress));
      const scale = ready ? 1.08 : (0.82 + clamped * 0.18);
      pill.style.background = ready ? 'rgba(73, 111, 232, 0.96)' : 'rgba(20, 26, 40, 0.9)';
      pill.style.opacity = String(Math.min(1, 0.35 + clamped * 0.65));
      if (direction === 'back') {
        pill.style.left = '0px';
        pill.style.right = 'auto';
        pathEl.setAttribute('d', 'M15 18l-6-6 6-6');
        const offsetX = -46 + clamped * 68;
        pill.style.transform = `translate3d(${offsetX.toFixed(1)}px, 0, 0) scale(${scale.toFixed(3)})`;
      } else {
        pill.style.right = '0px';
        pill.style.left = 'auto';
        pathEl.setAttribute('d', 'M9 18l6-6-6-6');
        const offsetX = 46 - clamped * 68;
        pill.style.transform = `translate3d(${offsetX.toFixed(1)}px, 0, 0) scale(${scale.toFixed(3)})`;
      }
    },
    hide() {
      if (host && host.isConnected) host.remove();
      host = null;
      pill = null;
      pathEl = null;
    },
  };
}

function installTrackpadSwipeNavigation(ipcRenderer) {
  if (window.__dinoSwipeInstalled) return;
  window.__dinoSwipeInstalled = true;

  const ACTIVATION_PX = 18;
  const COMMIT_PX = 110;
  const COOLDOWN_MS = 700;
  const overlay = createSwipeGestureOverlay();

  let direction = null;
  let accumulated = 0;
  let idleTimer = null;
  let cooldownUntil = 0;
  let navCapabilities = { canGoBack: false, canGoForward: false };
  let capabilitiesPromise = null;

  function clearIdleTimer() {
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
  }

  function resetGesture() {
    clearIdleTimer();
    direction = null;
    accumulated = 0;
    capabilitiesPromise = null;
    overlay.hide();
  }

  function canSwipeDirection(caps, dir) {
    if (!caps) return false;
    return dir === 'back' ? Boolean(caps.canGoBack) : Boolean(caps.canGoForward);
  }

  async function finalizeGesture() {
    const activeDir = direction;
    const distance = accumulated;
    const pending = capabilitiesPromise;
    let caps = navCapabilities;
    if (pending) {
      try {
        caps = await pending;
      } catch {
        caps = navCapabilities;
      }
    }
    resetGesture();
    if (!activeDir || distance < COMMIT_PX || !canSwipeDirection(caps, activeDir)) return;
    cooldownUntil = Date.now() + COOLDOWN_MS;
    ipcRenderer.send('browser:swipe-navigate', activeDir);
  }

  function scheduleFinalize(delayMs) {
    clearIdleTimer();
    idleTimer = setTimeout(() => {
      idleTimer = null;
      void finalizeGesture();
    }, delayMs);
  }

  window.addEventListener('wheel', (event) => {
    if (!event.isTrusted) return;
    if (event.defaultPrevented || event.deltaMode !== 0) return;
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    if (Date.now() < cooldownUntil) return;

    const dx = event.deltaX;
    const dy = event.deltaY;
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || dx === 0) return;

    if (!direction) {
      if (Math.abs(dx) < 1.5 || Math.abs(dx) <= Math.abs(dy) * 1.25) return;
      const candidateDir = dx < 0 ? 'back' : 'forward';
      if (!isHorizontalSwipeAllowedAtTarget(event.target, candidateDir, document, window)) return;

      direction = candidateDir;
      accumulated = Math.abs(dx);
      navCapabilities = { canGoBack: false, canGoForward: false };
      capabilitiesPromise = ipcRenderer.invoke('browser:swipe-state')
        .then((res) => {
          if (res && typeof res === 'object') navCapabilities = res;
          if (direction && accumulated >= ACTIVATION_PX && canSwipeDirection(navCapabilities, direction)) {
            overlay.update(direction, accumulated / COMMIT_PX, accumulated >= COMMIT_PX);
          }
          return navCapabilities;
        })
        .catch(() => navCapabilities);
    } else {
      if (Math.abs(dy) > Math.abs(dx) * 1.5 && Math.abs(dy) > 12) {
        resetGesture();
        return;
      }
      if (!isHorizontalSwipeAllowedAtTarget(event.target, direction, document, window)) {
        resetGesture();
        return;
      }
      const matchesDirection = (direction === 'back' && dx < 0) || (direction === 'forward' && dx > 0);
      accumulated += matchesDirection ? Math.abs(dx) : -Math.abs(dx);
      if (accumulated <= 0) {
        resetGesture();
        return;
      }
    }

    if (accumulated >= ACTIVATION_PX && canSwipeDirection(navCapabilities, direction)) {
      overlay.update(direction, accumulated / COMMIT_PX, accumulated >= COMMIT_PX);
    } else if (accumulated < ACTIVATION_PX) {
      overlay.hide();
    }

    const settleMs = accumulated >= COMMIT_PX && Math.abs(dx) < 4 ? 65 : 115;
    scheduleFinalize(settleMs);
  }, { passive: true });

  window.addEventListener('blur', resetGesture);
  window.addEventListener('pagehide', resetGesture);
}

(function bootstrapPrivacyFrame() {
  if (typeof window !== 'object' || typeof location !== 'object') return;
  const url = location.href || '';
  if (!/^https?:/i.test(url)) return;

  const { contextBridge, ipcRenderer, webFrame } = require('electron');
  if (window === window.top) {
    installTrackpadSwipeNavigation(ipcRenderer);
  }

  let config = null;
  try {
    config = ipcRenderer.sendSync('privacy:frame-bootstrap', url);
  } catch {
    config = null;
  }
  if (!config || typeof config !== 'object') return;

  if (config.alignLocale || config.gpcEnabled || config.dntEnabled) {
    try {
      contextBridge.executeInMainWorld({
        func: (opts) => {
          try {
            if (opts.alignLocale && typeof opts.locale === 'string') {
              const frozen = Object.freeze([opts.locale]);
              Object.defineProperty(Navigator.prototype, 'languages', {
                configurable: true,
                get: () => frozen,
              });
              Object.defineProperty(Navigator.prototype, 'language', {
                configurable: true,
                get: () => opts.locale,
              });
            }
            if (opts.gpcEnabled) {
              Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', {
                configurable: true,
                enumerable: true,
                get: () => true,
              });
            }
            if (opts.dntEnabled) {
              Object.defineProperty(Navigator.prototype, 'doNotTrack', {
                configurable: true,
                enumerable: true,
                get: () => '1',
              });
            }
          } catch {
            // Keep existing prototype intact.
          }
        },
        args: [{
          alignLocale: Boolean(config.alignLocale),
          locale: config.locale,
          gpcEnabled: Boolean(config.gpcEnabled),
          dntEnabled: Boolean(config.dntEnabled),
        }],
      });
    } catch {
      // Ignore main-world execution failures in restricted contexts.
    }
  }

  if (config.fingerprintProtection && config.fingerprintProtection !== 'off') {
    try {
      contextBridge.executeInMainWorld({
        func: installFarblingInPage,
        args: [{
          mode: config.fingerprintProtection,
          seed: config.fingerprintSeed >>> 0,
        }],
      });
    } catch {
      // Ignore farbling injection failure in restricted frames.
    }
  }

  if (config.youtubeAdBlocking) {
    try {
      contextBridge.executeInMainWorld({
        func: installYouTubeShieldsInPage,
        args: [],
      });
      window.addEventListener('dino-yt-shields-stat', (event) => {
        try {
          ipcRenderer.send('privacy:youtube-stat', event?.detail || {});
        } catch {
          // Ignore non-critical telemetry relay errors.
        }
      });
    } catch {
      // Ignore YouTube scriptlet failure in restricted frames.
    }
  }

  if (!config.cosmeticFiltering) return;

  const appliedStyles = new Set();
  if (typeof config.baseStyles === 'string' && config.baseStyles) {
    try {
      webFrame.insertCSS(config.baseStyles);
      appliedStyles.add(config.baseStyles);
    } catch {
      // Ignore CSS insertion errors before document creation.
    }
  }
  const seenClasses = new Set();
  const seenIds = new Set();
  const appliedShadowStyles = new WeakMap();
  let scanTimer = null;

  function applyCssChunkToShadowRoots(cssText) {
    if (!cssText || !document.documentElement) return;
    const roots = [];
    const stack = [document.documentElement];
    let visited = 0;
    while (stack.length && visited < 400) {
      const node = stack.pop();
      visited += 1;
      if (node.shadowRoot) roots.push(node.shadowRoot);
      for (const child of node.children || []) stack.push(child);
    }
    for (const root of roots) {
      let applied = appliedShadowStyles.get(root);
      if (!applied) {
        applied = new Set();
        appliedShadowStyles.set(root, applied);
      }
      if (applied.has(cssText)) continue;
      applied.add(cssText);
      let styleEl = root.querySelector('style[data-dino-cosmetic="1"]');
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.setAttribute('data-dino-cosmetic', '1');
        root.append(styleEl);
      }
      styleEl.textContent += `\n${cssText}`;
    }
  }

  function collectNewSelectors() {
    const newClasses = [];
    const newIds = [];
    const walk = (root) => {
      if (!root || !root.querySelectorAll) return;
      const nodes = root.querySelectorAll('[class],[id]');
      let count = 0;
      for (const el of nodes) {
        if (count >= 400) break;
        count += 1;
        if (el.id && !seenIds.has(el.id) && seenIds.size < 300) {
          seenIds.add(el.id);
          newIds.push(el.id);
        }
        if (el.classList && seenClasses.size < 800) {
          for (const cls of el.classList) {
            if (!seenClasses.has(cls)) {
              seenClasses.add(cls);
              newClasses.push(cls);
              if (seenClasses.size >= 800) break;
            }
          }
        }
        if (el.shadowRoot) walk(el.shadowRoot);
      }
    };
    walk(document);
    return { classes: newClasses, ids: newIds };
  }

  async function applyCosmetics({ includeEmpty = false } = {}) {
    if (!document.documentElement && !includeEmpty) return;
    try {
      const { classes, ids } = includeEmpty ? { classes: [], ids: [] } : collectNewSelectors();
      if (!includeEmpty && classes.length === 0 && ids.length === 0) return;
      const result = await ipcRenderer.invoke('privacy:get-cosmetics', {
        url: location.href,
        classes,
        ids,
      });
      if (result && typeof result.styles === 'string' && result.styles && !appliedStyles.has(result.styles)) {
        appliedStyles.add(result.styles);
        webFrame.insertCSS(result.styles);
        applyCssChunkToShadowRoots(result.styles);
      }
    } catch {
      // Non-fatal cosmetic lookup error.
    }
  }

  function scheduleScan() {
    if (scanTimer) return;
    scanTimer = setTimeout(() => {
      scanTimer = null;
      void applyCosmetics();
    }, 300);
  }

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', () => {
      if (config.baseStyles) applyCssChunkToShadowRoots(config.baseStyles);
      void applyCosmetics();
      if (document.documentElement && typeof MutationObserver === 'function') {
        const observer = new MutationObserver(scheduleScan);
        observer.observe(document.documentElement, {
          childList: true,
          subtree: true,
        });
      }
    }, { once: true });
  } else {
    if (config.baseStyles) applyCssChunkToShadowRoots(config.baseStyles);
    void applyCosmetics();
  }
})();

if (typeof module === 'object' && module.exports) {
  module.exports = {
    installFarblingInPage,
    installYouTubeShieldsInPage,
    isHorizontalSwipeAllowedAtTarget,
  };
}
