'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { waitForKeychain } = require('./mac-keychain');

test('Keychain preflight requires a positive result', async () => {
  await waitForKeychain({ isAsyncEncryptionAvailable: () => Promise.resolve(true) });
  for (const answer of [() => Promise.resolve(false), () => Promise.reject(new Error('locked')), () => { throw new Error('denied'); }]) {
    await assert.rejects(waitForKeychain({ isAsyncEncryptionAvailable: answer }), /Keychain/);
  }
});

test('a late Keychain reply cannot resume startup', async () => {
  let unlock;
  let opened = false;
  const pending = new Promise(resolve => { unlock = resolve; });
  const startup = waitForKeychain({ isAsyncEncryptionAvailable: () => pending }, 10)
    .then(() => { opened = true; });
  await assert.rejects(startup, /Keychain/);
  unlock(true);
  await pending;
  assert.equal(opened, false);
});
