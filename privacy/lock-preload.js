'use strict';

const { ipcRenderer } = require('electron');
window.addEventListener('DOMContentLoaded', () => {
  const setup = new URL(window.location.href).searchParams.get('mode') === 'setup';
  const get = id => document.getElementById(id);
  get('confirmBox').hidden = !setup;
  get('action').textContent = setup ? 'Enable and lock' : 'Resume';
  get('title').textContent = setup ? 'Lock this window' : 'Private window locked';
  get('info').textContent = setup
    ? 'Set a passphrase of at least 12 characters. This window locks now and after one minute in the background. Your passphrase lasts only for this window.'
    : 'Closing this prompt ends the private session and discards the open private tabs.';
  get('form').onsubmit = async event => {
    event.preventDefault();
    const password = get('secret').value;
    if (setup && password !== get('confirm').value) {
      get('feedback').textContent = 'The passphrases do not match.';
      return;
    }
    get('form').reset();
    get('action').disabled = true;
    try {
      if (!await ipcRenderer.invoke('lock:verify', password)) get('feedback').textContent = 'Try your passphrase again.';
    } finally {
      get('action').disabled = false;
      get('secret').focus();
    }
  };
});
