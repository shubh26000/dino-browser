'use strict';

const path = require('node:path');
const { BrowserWindow } = require('electron');

function createGestureOverlayManager(deps = {}) {
  let overlayWin = null;
  let overlayReady = false;
  let pendingFrame = null;
  let pendingAppearanceKey = '';
  let loading = false;
  let lastBoundsKey = '';

  function buildAppearanceKey(app) {
    return `${app.themeClass || ''}|${app.accent || ''}|${Boolean(app.highContrast)}|${Boolean(app.reduceMotion)}`;
  }

  function syncAppearance(force = false) {
    if (!overlayWin || overlayWin.isDestroyed() || !overlayReady) return;
    const appearance = deps.getAppearance?.() || {};
    const key = buildAppearanceKey(appearance);
    if (!force && key === pendingAppearanceKey) return;
    pendingAppearanceKey = key;
    overlayWin.webContents.send('gesture-overlay:appearance', appearance);
  }

  function position() {
    const parent = deps.getParentWin?.();
    if (!parent || parent.isDestroyed() || !overlayWin || overlayWin.isDestroyed()) return;
    const bounds = parent.getContentBounds();
    const th = deps.getToolbarHeight?.() || 94;
    const next = {
      x: Math.round(bounds.x),
      y: Math.round(bounds.y + th),
      width: Math.max(120, Math.round(bounds.width)),
      height: Math.max(120, Math.round(bounds.height - th)),
    };
    const key = `${next.x},${next.y},${next.width},${next.height}`;
    if (key === lastBoundsKey) return;
    overlayWin.setBounds(next);
    lastBoundsKey = key;
  }

  function ensureCreated() {
    const parent = deps.getParentWin?.();
    if (!parent || parent.isDestroyed() || overlayWin || loading) return;
    loading = true;
    lastBoundsKey = '';
    overlayReady = false;
    pendingAppearanceKey = '';
    const win = new BrowserWindow({
      parent,
      width: 800,
      height: 600,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      // A hidden non-closable child can veto native application quit on macOS.
      closable: process.platform === 'darwin',
      focusable: false,
      fullscreenable: false,
      hasShadow: false,
      skipTaskbar: true,
      hiddenInMissionControl: process.platform === 'darwin',
      show: false,
      webPreferences: {
        preload: path.join(__dirname, '..', 'gesture-overlay-preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    win.setMenuBarVisibility(false);
    win.setIgnoreMouseEvents(true);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event) => event.preventDefault());
    win.on('closed', () => {
      if (overlayWin !== win) return;
      overlayWin = null;
      overlayReady = false;
      loading = false;
    });
    overlayWin = win;
    position();
    void win.loadFile(path.join(__dirname, '..', 'gesture-overlay.html')).catch((error) => {
      // Quit or Dock reopen may have retired this window during loadFile.
      if (overlayWin !== win || win.isDestroyed()) return;
      console.error('Could not load gesture overlay:', error);
      loading = false;
      win.destroy();
    });
  }

  function markReady(senderWebContents) {
    if (!overlayWin || overlayWin.isDestroyed() || senderWebContents !== overlayWin.webContents) return false;
    overlayReady = true;
    loading = false;
    syncAppearance(true);
    if (pendingFrame) {
      const f = pendingFrame;
      pendingFrame = null;
      sendFrame(f);
    }
    return true;
  }

  function sendFrame(frame) {
    const parent = deps.getParentWin?.();
    if (!parent || parent.isDestroyed()) return;
    if (!frame || frame.phase === 'clear') {
      pendingFrame = null;
      if (overlayWin && !overlayWin.isDestroyed()) {
        if (overlayReady) overlayWin.webContents.send('gesture-overlay:frame', { phase: 'clear' });
        if (overlayWin.isVisible()) overlayWin.hide();
      }
      return;
    }

    ensureCreated();
    if (!overlayWin || overlayWin.isDestroyed() || !overlayReady) {
      pendingFrame = frame.phase === 'update' && pendingFrame ? { ...pendingFrame, ...frame } : frame;
      return;
    }
    syncAppearance();
    position();
    overlayWin.webContents.send('gesture-overlay:frame', frame);
    if (!overlayWin.isVisible() && !parent.isMinimized()) {
      overlayWin.showInactive();
    }
  }

  function hide() {
    sendFrame({ phase: 'clear' });
  }

  function destroy() {
    pendingFrame = null;
    overlayReady = false;
    loading = false;
    if (overlayWin && !overlayWin.isDestroyed()) {
      overlayWin.destroy();
    }
    overlayWin = null;
  }

  return {
    warm: ensureCreated,
    position,
    syncAppearance,
    markReady,
    sendFrame,
    hide,
    destroy,
    getWindow: () => overlayWin,
  };
}

module.exports = { createGestureOverlayManager };
