/* global window, document, location, MutationObserver */
'use strict';

const INTERACTIVE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'CANVAS']);

function isInteractiveSwipeTarget(node) {
  if (!node || node.nodeType !== 1) return false;
  if (INTERACTIVE_TAGS.has(node.tagName)) return true;
  if ((node.tagName === 'VIDEO' || node.tagName === 'AUDIO') && node.controls) return true;
  if (node.isContentEditable) return true;
  const role = node.getAttribute?.('role');
  if (role === 'slider' || role === 'scrollbar' || role === 'textbox') return true;
  return false;
}

function hasVisiblePasswordField(doc = document) {
  try {
    const active = doc.activeElement;
    if (active && active.tagName === 'INPUT' && active.type === 'password') return true;
    const pwd = doc.querySelector?.('input[type="password"]');
    if (!pwd) return false;
    const rect = pwd.getBoundingClientRect?.();
    return Boolean(rect && rect.width > 0 && rect.height > 0);
  } catch {
    return false;
  }
}

function isHorizontalSwipeAllowedAtTarget(target, direction, doc = document, win = window, path = null) {
  if (!doc || !doc.documentElement || typeof win?.getComputedStyle !== 'function') return true;
  try {
    const docStyle = win.getComputedStyle(doc.documentElement);
    if (docStyle.overscrollBehaviorX === 'none') return false;
    if (doc.body) {
      const bodyStyle = win.getComputedStyle(doc.body);
      if (bodyStyle.overscrollBehaviorX === 'none') return false;
    }
  } catch {
    return true;
  }

  const rootScroller = doc.scrollingElement || doc.documentElement;
  const chain = Array.isArray(path) && path.length
    ? path
    : (() => {
      const list = [];
      let cur = target && target.nodeType === 1 ? target : target?.parentElement || null;
      while (cur) {
        list.push(cur);
        cur = cur.parentElement;
      }
      return list;
    })();

  for (const el of chain) {
    if (!el || el.nodeType !== 1) continue;
    if (isInteractiveSwipeTarget(el)) return false;
    let style;
    try {
      style = win.getComputedStyle(el);
    } catch {
      style = null;
    }
    const overflowX = style?.overflowX || '';
    if (overflowX === 'hidden' || overflowX === 'clip') continue;
    const isScrollableContainer = el === rootScroller
      || el === doc.documentElement
      || overflowX === 'auto'
      || overflowX === 'scroll';
    if (isScrollableContainer && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 2) {
      if (style?.overscrollBehaviorX === 'none' || style?.overscrollBehaviorX === 'contain') {
        return false;
      }
      if (direction === 'back' && el.scrollLeft > 1) return false;
      if (direction === 'forward' && (el.scrollLeft + el.clientWidth) < (el.scrollWidth - 2)) return false;
    }
  }
  return true;
}

(function bootstrapGesturePreload() {
  if (typeof window !== 'object' || typeof location !== 'object') return;
  if (!/^https?:/i.test(location?.protocol || '')) return;

  let ipcRenderer;
  try {
    ({ ipcRenderer } = require('electron'));
  } catch {
    return;
  }
  if (!ipcRenderer) return;
  if (window.__dinoGesturePreloadInstalled) return;
  window.__dinoGesturePreloadInstalled = true;

  let lastKeyAt = 0;
  let composing = false;
  let mouseDown = false;
  let pendingBatch = null;
  let rafScheduled = false;
  const captured = [];

  const docEl = () => document.scrollingElement || document.documentElement;

  window.addEventListener('keydown', (event) => {
    if (!event.isTrusted) return;
    if (!['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(event.key)) {
      lastKeyAt = Date.now();
    }
  }, { capture: true, passive: true });

  window.addEventListener('compositionstart', () => { composing = true; }, { capture: true, passive: true });
  window.addEventListener('compositionend', () => { composing = false; lastKeyAt = Date.now(); }, { capture: true, passive: true });
  window.addEventListener('mousedown', (event) => { if (event.isTrusted && event.button === 0) mouseDown = true; }, { capture: true, passive: true });
  window.addEventListener('mouseup', () => { mouseDown = false; }, { capture: true, passive: true });
  window.addEventListener('pointerup', () => { mouseDown = false; }, { capture: true, passive: true });
  window.addEventListener('pointercancel', () => { mouseDown = false; }, { capture: true, passive: true });
  window.addEventListener('dragstart', () => { mouseDown = false; }, { capture: true, passive: true });
  window.addEventListener('dragend', () => { mouseDown = false; }, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { mouseDown = false; composing = false; } }, { passive: true });
  window.addEventListener('blur', () => { mouseDown = false; composing = false; }, { passive: true });
  function flushBatch() {
    if (!pendingBatch) return;
    const payload = pendingBatch;
    pendingBatch = null;
    try {
      ipcRenderer.send('gesture:wheel-event', payload);
    } catch {
      // Ignore send failure during frame teardown.
    }
  }

  window.addEventListener('wheel', (event) => {
    const { deltaMode } = event;
    if (!event.isTrusted || deltaMode > 1) return;
    const dx = event.deltaX;
    const dy = event.deltaY;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    if (dx === 0 && dy === 0) return;

    const direction = dx < 0 ? 'back' : dx > 0 ? 'forward' : null;
    const edgeAllowed = !direction
      || isHorizontalSwipeAllowedAtTarget(event.target, direction, document, window, event.composedPath());

    const sample = {
      t: Date.now(),
      dx,
      dy,
      deltaMode,
      sampleCount: 1,
      pointerY: Number.isFinite(event.clientY) ? event.clientY : 300,
      viewWidth: window.innerWidth || 1280,
      ctrl: Boolean(event.ctrlKey),
      shift: Boolean(event.shiftKey),
      alt: Boolean(event.altKey),
      meta: Boolean(event.metaKey),
      isTrusted: true,
      defaultPrevented: false,
      pageConsumed: !edgeAllowed,
      composing,
      lastKeyAt,
      // A button may still be held when the web view regains focus.
      mouseDown: mouseDown || (event.buttons & 1) !== 0,
      fullscreen: Boolean(document.fullscreenElement || document.pointerLockElement),
      hasSensitiveInput: hasVisiblePasswordField(document),
      isSubframe: window !== window.top,
    };

    if (captured.length < 32) captured.push({ event, sample, scrollLeft: docEl()?.scrollLeft || 0 });
    if (!rafScheduled) {
      rafScheduled = true;
      requestAnimationFrame(() => {
        rafScheduled = false;
        // Read cancellation after site handlers run, even when propagation was stopped.
        for (const item of captured.splice(0)) {
          item.sample.defaultPrevented = item.event.defaultPrevented;
          item.sample.pageConsumed ||= item.event.defaultPrevented
            || Math.abs((docEl()?.scrollLeft || 0) - item.scrollLeft) > 0.5;
          accumulate(item.sample);
        }
        flushBatch();
      });
    }
  }, { capture: true, passive: true });

  function accumulate(sample) {
    const { dx, deltaMode } = sample;
    const sign = Math.sign(dx);
    // Only coalesce small pure-pixel deltas in same frame when neither axis switches nor pageConsumed changed
    if (deltaMode === 0 && pendingBatch?.deltaMode === 0 && sign === Math.sign(pendingBatch.dx)
      && ['ctrl', 'shift', 'alt', 'meta', 'pageConsumed', 'composing', 'mouseDown', 'fullscreen']
        // eslint-disable-next-line security/detect-object-injection -- Fields enumerated by the gesture sampler.
        .every((key) => pendingBatch[key] === sample[key])) {
      pendingBatch.dx += sample.dx;
      pendingBatch.dy += sample.dy;
      pendingBatch.t = sample.t;
      pendingBatch.pointerY = sample.pointerY;
      pendingBatch.sampleCount = Math.min(8, pendingBatch.sampleCount + 1);
      pendingBatch.lastKeyAt = Math.max(pendingBatch.lastKeyAt, sample.lastKeyAt);
    } else if (pendingBatch) {
      flushBatch();
      pendingBatch = sample;
    } else {
      pendingBatch = sample;
    }

  }

  void MutationObserver;
})();

if (typeof module === 'object' && module.exports) {
  module.exports = {
    isInteractiveSwipeTarget,
    hasVisiblePasswordField,
    isHorizontalSwipeAllowedAtTarget,
  };
}
