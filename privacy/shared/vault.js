/* global crypto, TextEncoder, TextDecoder, localStorage, atob, btoa */
(() => {
  'use strict';
  const field = id => document.getElementById(id);
  const encode = text => new TextEncoder().encode(text);
  const random = length => crypto.getRandomValues(new Uint8Array(length));
  const storageKey = 'dino.vault.v1';
  const aad = encode(storageKey);
  const message = text => { field('message').textContent = text; };
  const pack = bytes => btoa(Array.from(bytes, value => String.fromCharCode(value)).join(''));
  const unpack = text => Uint8Array.from(atob(text), ch => ch.charCodeAt(0));
  let unlocked, timeout, revision = 0;

  function resetTimer() {
    clearTimeout(timeout);
    if (unlocked) timeout = setTimeout(lock, 120000);
  }

  function lock() {
    revision++;
    unlocked = null;
    clearTimeout(timeout);
    field('desk').hidden = true;
    field('gate').hidden = false;
    field('gate').reset();
    field('notes').value = '';
    field('copy').value = '';
    field('export').open = false;
    const exists = Boolean(localStorage.getItem(storageKey));
    field('confirmBox').hidden = exists;
    field('unlock').textContent = exists ? 'Unlock' : 'Create vault';
    message(exists ? 'Your vault is locked.' : 'Keep notes and links encrypted on this device.');
  }

  async function save() {
    const session = unlocked;
    if (!session) return;
    const nonce = random(12);
    const text = field('notes').value;
    const payload = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: aad }, session.key, encode(text));
    if (session !== unlocked) return;
    if (session.saved !== localStorage.getItem(storageKey)) {
      lock();
      throw new Error('Conflict');
    }
    const next = ['DINO1', pack(session.salt), pack(nonce), pack(new Uint8Array(payload))].join('.');
    localStorage.setItem(storageKey, next);
    session.saved = next;
    field('copy').value = next;
    message(field('notes').value === text ? 'Saved on this device.' : 'Unsaved edits');
  }

  async function enter(restore) {
    const attempt = revision;
    const existing = localStorage.getItem(storageKey);
    const raw = restore ? field('backup').value.trim() : existing;
    const password = field('secret').value;
    if (password.length < 12 || (!existing && !restore && password !== field('confirm').value)) {
      message('Enter a matching passphrase of at least 12 characters.');
      return;
    }
    if (restore && !raw) { message('Paste the encrypted backup first.'); return; }
    field('unlock').disabled = field('restore').disabled = true;
    field('secret').value = field('confirm').value = '';
    try {
      const [version, saltText, iv, payload, extra] = raw ? raw.split('.') : [];
      if (raw && (version !== 'DINO1' || extra !== undefined || raw.length > 200000)) throw new Error('Invalid backup');
      const salt = raw ? unpack(saltText) : random(16);
      if (salt.length !== 16 || (raw && unpack(iv).length !== 12)) throw new Error('Invalid header');
      const material = await crypto.subtle.importKey('raw', encode(password), 'PBKDF2', false, ['deriveKey']);
      const key = await crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' }, material,
        { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      const text = raw ? new TextDecoder().decode(await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: unpack(iv), additionalData: aad }, key, unpack(payload))) : '';
      if (attempt !== revision || document.hidden) return;
      if (existing !== localStorage.getItem(storageKey)) throw new Error('Changed');
      field('notes').value = text;
      unlocked = { salt, key, saved: existing };
      if (!raw || restore) await save();
      if (attempt !== revision) return;
      field('copy').value = unlocked.saved;
      field('gate').reset();
      field('gate').hidden = true;
      field('desk').hidden = false;
      message('Unlocked on this device.');
      resetTimer();
    } catch {
      if (attempt === revision) { lock(); message('Could not open the vault. Check your passphrase, backup and storage.'); }
    } finally {
      field('unlock').disabled = field('restore').disabled = false;
    }
  }

  field('gate').onsubmit = event => { event.preventDefault(); void enter(false); };
  field('notes').oninput = () => message('Unsaved edits');
  field('restore').onclick = () => void enter(true);
  field('save').onclick = () => { void save().catch(() => message('Could not save. Check local storage.')); };
  field('lock').onclick = lock;
  for (const event of ['keydown', 'pointerdown', 'input']) window.addEventListener(event, resetTimer);
  window.addEventListener('pagehide', lock);
  document.addEventListener('visibilitychange', () => { if (document.hidden) lock(); });
  window.addEventListener('keydown', event => { if (event.key === 'Escape') lock(); });
  lock();
})();
