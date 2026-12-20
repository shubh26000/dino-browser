'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normalizeSound, patchSound, setSoundSite, soundSite } = require('../../audio/config');

test('sound is off by default and exact origin rules are isolated', () => {
  const sound = normalizeSound();
  assert.equal(sound.enabled, false);
  assert.equal(sound.capsule, 'audio');
  const origin = soundSite('https://media.example/listen?a=1');
  setSoundSite(sound, origin, 'remember');
  assert.deepEqual(Object.keys(sound.sites), ['https://media.example']);
  assert.equal(sound.sites['https://other.media.example'], undefined);
  assert.equal(soundSite('file:///my/secret.html'), '');
  assert.throws(() => setSoundSite(sound, 'https://media.example/path', 'allow'), /Invalid/);
  setSoundSite(sound, origin, 'block');
  // eslint-disable-next-line security/detect-object-injection -- Site dictionary keyed by URL origin.
  assert.equal(sound.sites[origin].allow, false);
  setSoundSite(sound, origin, 'remove');
  assert.equal(Object.keys(sound.sites).length, 0);
});

test('sound profiles update independently and stored data cannot extend settings or ranges', () => {
  const first = normalizeSound();
  const next = patchSound(first, { profile: 'headphones', width: -10, profileEq: { volume: 120, preset: 'bass' } });
  assert.equal(next.profiles.headphones.volume, 2);
  assert.equal(next.profiles.speakers.volume, 1);
  assert.equal(next.width, 0);
  assert.throws(() => patchSound(next, { sites: {} }), /Unknown/);
  assert.throws(() => patchSound(next, ['enabled']), /Invalid/);
});
