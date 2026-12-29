/* global Response */
'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const { BrowserWindow, session, powerMonitor, systemPreferences } = require('electron');
const windows = new Map();
const installed = new Set();

function lockVault() {
  for (const win of windows.values()) if (!win.isDestroyed()) win.destroy();
}

async function openVault(review = false) {
  if (!review && process.platform === 'darwin' && systemPreferences.canPromptTouchID()) {
    await systemPreferences.promptTouchID('open Dino Vault');
  }
  const origin = review ? 'https://review.dino.invalid' : 'https://vault.dino.invalid';
  const vault = windows.get(origin);
  if (vault && !vault.isDestroyed()) {
    vault.focus();
    return true;
  }
  const isolated = session.fromPartition(review ? 'dino-link-review' : 'persist:dino-vault-v1', { cache: false });
  isolated.setPermissionRequestHandler((_wc, _p, done) => done(false));
  isolated.setPermissionCheckHandler(() => false);
  if (!installed.has(origin)) {
    isolated.protocol.handle('https', async request => {
      const url = new URL(request.url);
      const file = url.pathname.slice(1);
      const files = review ? ['review.html', 'review.js', 'jsqr.vendor', 'vault.css'] : ['vault.html', 'vault.js', 'vault.css'];
      if (url.origin !== origin || !files.includes(file)) return new Response(null, { status: 403 });
      const type = file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript';
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Exact packaged filename allowlist above.
      return new Response(await fs.readFile(path.join(__dirname, 'shared', file)), {
        headers: { 'Content-Type': type + ';charset=utf-8', 'Cache-Control': 'no-store' },
      });
    });
    installed.add(origin);
  }
  isolated.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, (details, done) => {
    done({ cancel: !details.url.startsWith(origin + '/') });
  });
  const win = new BrowserWindow({
    width: 620, height: 690, minWidth: 360, minHeight: 440, title: review ? 'Dino Link Review' : 'Dino Vault',
    autoHideMenuBar: true, show: false, backgroundColor: '#10211f',
    webPreferences: { session: isolated, sandbox: true, nodeIntegration: false, contextIsolation: true, devTools: false },
  });
  windows.set(origin, win);
  win.setContentProtection(true);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.webContents.on('will-attach-webview', event => event.preventDefault());
  const lock = () => { if (!win.isDestroyed()) win.destroy(); };
  powerMonitor.on('lock-screen', lock);
  win.once('closed', () => {
    powerMonitor.removeListener('lock-screen', lock);
    if (windows.get(origin) === win) windows.delete(origin);
  });
  try {
    await win.loadURL(origin + (review ? '/review.html' : '/vault.html'));
    if (!win.isDestroyed()) win.show();
    return true;
  } catch (error) {
    if (!win.isDestroyed()) win.destroy();
    throw error;
  }
}

module.exports = { openVault, lockVault };
