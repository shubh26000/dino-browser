'use strict';

const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { BrowserWindow } = require('electron');

const panelFile = path.join(__dirname, 'sound-panel.html');
const panelUrl = pathToFileURL(panelFile).href;
const panels = new WeakMap();
const owners = new Map();

function sendSoundMessage(window, channel, payload) {
  if (!window || window.isDestroyed()) return;
  const contents = window.webContents;
  if (contents && !contents.isDestroyed()) contents.send(channel, payload);
}

function soundPanelOwner(event) {
  const owner = owners.get(event.sender);
  if (owner && !owner.isDestroyed() && event.senderFrame === event.sender.mainFrame
    && event.senderFrame?.url === panelUrl && panels.get(owner)?.window.isVisible()) return owner;
  return null;
}

function setSoundPanel(owner, open, anchor, onDismiss) {
  let panel = panels.get(owner);
  if (!open) {
    if (panel) panel.requested = false;
    if (panel?.window.isVisible()) panel.window.hide();
    return false;
  }
  if (!panel) {
    const window = new BrowserWindow({
      acceptFirstMouse: process.platform === 'darwin', fullscreenable: false,
      parent: owner, show: false, frame: false, transparent: true, resizable: false,
      movable: false, minimizable: false, maximizable: false, skipTaskbar: true,
      hiddenInMissionControl: process.platform === 'darwin',
      webPreferences: {
        preload: path.join(__dirname, 'sound-panel-preload.js'), contextIsolation: true,
        nodeIntegration: false, sandbox: true,
      },
    });
    panel = { window, requested: false };
    panels.set(owner, panel);
    const contents = window.webContents;
    owners.set(contents, owner);
    let ownerClosing = false;
    const onOwnerClose = () => {
      ownerClosing = true;
      panel.requested = false;
      if (!window.isDestroyed()) window.destroy();
    };
    owner.once('close', onOwnerClose);
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (event) => event.preventDefault());
    contents.on('render-process-gone', () => window.close());
    window.on('hide', () => {
      panel.requested = false;
      if (!ownerClosing && !owner.isDestroyed()) onDismiss();
    });
    window.on('blur', () => { if (!window.isDestroyed() && window.isVisible()) window.hide(); });
    const position = () => {
      if (window.isDestroyed() || owner.isDestroyed() || !panel.requested) return;
      const bounds = owner.getContentBounds();
      const width = Math.min(540, bounds.width - 16);
      const y = Math.max(8, Math.min(bounds.height - 120, panel.top));
      const x = Math.max(8, Math.min(bounds.width - width - 8, bounds.width - panel.right - width));
      window.setBounds({ x: bounds.x + x, y: bounds.y + y, width, height: Math.min(560, bounds.height - y - 8) });
    };
    panel.position = position;
    owner.on('move', position);
    owner.on('resize', position);
    window.on('closed', () => {
      owners.delete(contents);
      panels.delete(owner);
      owner.removeListener('move', position);
      owner.removeListener('resize', position);
      owner.removeListener('close', onOwnerClose);
      if (panel.requested && !ownerClosing && !owner.isDestroyed()) onDismiss();
    });
    panel.loaded = window.loadFile(panelFile).catch(() => {
      if (!window.isDestroyed()) window.close();
    });
  }
  panel.requested = true;
  panel.top = Math.round(anchor.y);
  panel.right = Math.max(8, owner.getContentBounds().width - Math.round(anchor.right) - 16);
  panel.position();
  void panel.loaded.then(() => {
    if (panel.requested && !panel.window.isDestroyed() && !owner.isDestroyed()) {
      // The page can lose focus while the panel document is loading.
      if (process.platform === 'darwin' && !owner.isFocused() && !panel.window.isFocused()) {
        panel.requested = false;
        onDismiss();
        return;
      }
      panel.window.show();
      sendSoundMessage(panel.window, 'sound-panel:shown');
    }
  });
  return true;
}

function sendSoundPanelState(owner, payload) {
  const window = panels.get(owner)?.window;
  if (window && !window.isDestroyed() && window.isVisible()) sendSoundMessage(window, 'browser:sound-state', payload);
}

module.exports = { sendSoundMessage, sendSoundPanelState, setSoundPanel, soundPanelOwner };
