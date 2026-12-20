'use strict';

// Check availability before creating a writable store. A late native reply
// must never resume profile loading after the caller has abandoned startup.
async function waitForKeychain(storage, timeoutMs = 45000) {
  let timer;
  try {
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Keychain timed out')), timeoutMs);
    });
    const available = await Promise.race([storage.isAsyncEncryptionAvailable(), timeout]);
    if (!available) throw new Error('Keychain unavailable');
  } catch (cause) {
    throw new Error('Dino could not unlock the macOS Keychain.', { cause });
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { waitForKeychain };
