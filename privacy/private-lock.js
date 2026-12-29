'use strict';

const path = require('node:path');
const { randomBytes, scrypt, timingSafeEqual } = require('node:crypto');
const derive = require('node:util').promisify(scrypt);
const { BrowserWindow, powerMonitor } = require('electron');

// A verifier is held only by the private window. Closing the window discards it.
function privateLock(owner) {
  const salt = randomBytes(16);
  let verifier = null;
  let prompt = null;
  let timer;
  let locked = false;

  function hide() {
    if (locked && !owner.isDestroyed()) owner.hide();
  }

  function open() {
    if (owner.isDestroyed()) return;
    if (prompt && !prompt.isDestroyed()) { prompt.focus(); return; }
    locked = Boolean(verifier);
    const setup = !locked;
    if (locked) hide();
    const gate = new BrowserWindow({
      show: false, width: 480, height: setup ? 650 : 510, minWidth: 350, minHeight: 380,
      autoHideMenuBar: true, backgroundColor: '#10211f',
      title: 'Dino private lock',
      webPreferences: {
        nodeIntegration: false, contextIsolation: true, sandbox: true, devTools: false,
        preload: path.join(__dirname, 'lock-preload.js'),
      },
    });
    prompt = gate;
    gate.setContentProtection(true);
    const contents = gate.webContents;
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', e => e.preventDefault());
    let checking = false;
    contents.ipc.handle('lock:verify', async (event, password) => {
      if (event.senderFrame !== contents.mainFrame || typeof password !== 'string' || password.length < 12 || password.length > 256 || checking) return false;
      checking = true;
      try {
        const key = await derive(password, salt, 32);
        if (owner.isDestroyed() || gate.isDestroyed()) { key.fill(0); return false; }
        if (setup) {
          verifier = key;
          powerMonitor.on('lock-screen', lockIfConfigured);
          locked = true;
          hide();
        } else {
          const valid = timingSafeEqual(key, verifier);
          key.fill(0);
          if (!valid) return false;
          locked = false;
        }
        setTimeout(() => {
          if (gate.isDestroyed() || owner.isDestroyed()) return;
          prompt = null;
          gate.destroy();
          if (setup) open();
          else { owner.show(); owner.focus(); }
        });
        return true;
      } finally { checking = false; }
    });
    gate.once('closed', () => {
      if (prompt !== gate) return;
      prompt = null;
      if (locked && !owner.isDestroyed()) owner.destroy();
    });
    gate.once('ready-to-show', () => { if (!gate.isDestroyed()) gate.show(); });
    void gate.loadFile(path.join(__dirname, 'lock.html'), { query: { mode: setup ? 'setup' : 'resume' } })
      .catch(() => { if (!gate.isDestroyed()) gate.destroy(); });
  }

  function lockIfConfigured() {
    if (verifier && !locked && !owner.isDestroyed()) open();
  }

  function cancel() { clearTimeout(timer); }
  owner.on('show', hide);
  owner.on('focus', cancel);
  owner.on('blur', () => {
    cancel();
    if (verifier && !locked) timer = setTimeout(lockIfConfigured, 60000);
  });
  owner.once('closed', () => {
    cancel();
    powerMonitor.removeListener('lock-screen', lockIfConfigured);
    verifier?.fill(0);
    verifier = null;
    if (prompt && !prompt.isDestroyed()) prompt.destroy();
  });
  return { open, configured: () => Boolean(verifier) };
}
module.exports = { privateLock };
