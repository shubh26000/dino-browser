/* global Response */
'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const { BrowserWindow, session } = require('electron');
let vault;
const origin = 'https://vault.dino.invalid';
let installed = false;

function lockVault() {
  if (vault && !vault.isDestroyed()) vault.destroy();
}

async function openVault() {
  if (vault && !vault.isDestroyed()) {
    vault.focus();
    return true;
  }
  const isolated = session.fromPartition('persist:dino-vault-v1', { cache: false });
  isolated.setPermissionRequestHandler((_wc, _p, done) => done(false));
  isolated.setPermissionCheckHandler(() => false);
  if (!installed) {
    isolated.protocol.handle('https', async request => {
      const url = new URL(request.url);
      const file = url.pathname.slice(1);
      if (url.origin !== origin || !['vault.html', 'vault.js', 'vault.css'].includes(file)) return new Response(null, { status: 403 });
      const type = file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript';
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Exact packaged filename allowlist above.
      return new Response(await fs.readFile(path.join(__dirname, 'shared', file)), {
        headers: { 'Content-Type': type + ';charset=utf-8', 'Cache-Control': 'no-store' },
      });
    });
    installed = true;
  }
  isolated.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, (details, done) => {
    done({ cancel: !details.url.startsWith(origin + '/') });
  });
  const win = new BrowserWindow({
    width: 620, height: 690, minWidth: 360, minHeight: 440, title: 'Dino Vault',
    autoHideMenuBar: true, show: false, backgroundColor: '#10211f',
    webPreferences: { session: isolated, sandbox: true, nodeIntegration: false, contextIsolation: true, devTools: false },
  });
  vault = win;
  win.setContentProtection(true);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.webContents.on('will-attach-webview', event => event.preventDefault());
  win.once('closed', () => { if (vault === win) vault = null; });
  try {
    await win.loadURL(origin + '/vault.html');
    if (!win.isDestroyed()) win.show();
    return true;
  } catch (error) {
    if (!win.isDestroyed()) win.destroy();
    throw error;
  }
}

module.exports = { openVault, lockVault };
