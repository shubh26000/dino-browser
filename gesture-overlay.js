'use strict';

const root = document.querySelector('#gesture-stage');
const stage = typeof window.createDinoGestureStage === 'function' ? window.createDinoGestureStage(root) : null;

window.gestureOverlayBridge?.onAppearance((payload) => {
  if (!payload || typeof payload !== 'object') return;
  const themeClass = /^[a-z-]+$/.test(payload.themeClass || '') ? payload.themeClass : 'palette-night';
  document.body.className = `gesture-overlay-body ${themeClass}`;
  if (/^#[0-9a-fA-F]{6}$/.test(payload.accent || '')) {
    document.body.style.setProperty('--accent', payload.accent);
  } else {
    document.body.style.removeProperty('--accent');
  }
  document.documentElement.setAttribute('data-high-contrast', payload.highContrast ? 'true' : 'false');
  document.documentElement.setAttribute('data-reduce-motion', payload.reduceMotion ? 'true' : 'false');
});

window.gestureOverlayBridge?.onFrame((frame) => {
  stage?.update(frame);
  if (frame?.phase === 'clear' && window.__dinoGestureStats) {
    window.gestureOverlayBridge?.sendStats(window.__dinoGestureStats);
  }
  if ((frame?.phase === 'commit' || frame?.phase === 'cancel') && window.__dinoGestureStats) {
    setTimeout(() => {
      if (window.__dinoGestureStats) {
        window.gestureOverlayBridge?.sendStats(window.__dinoGestureStats);
      }
    }, 260);
  }
});

window.gestureOverlayBridge?.sendReady();
