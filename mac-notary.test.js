'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { signingOptions, notarize } = require('./build/mac-notary');

const env = {
  DINO_MAC_TEAM_ID: 'ABCDE12345',
  DINO_MAC_NOTARY_PROFILE: 'dino-test',
  DINO_MAC_DMG_IDENTITY: 'Developer ID Application: Example (ABCDE12345)',
};

test('ad hoc previews need no Apple credentials, partial signing configurations fail closed', () => {
  assert.equal(signingOptions({}), null);
  assert.throws(() => signingOptions({ DINO_MAC_TEAM_ID: env.DINO_MAC_TEAM_ID }), /NOTARY_PROFILE/);
  assert.throws(() => signingOptions({ DINO_MAC_NOTARY_PROFILE: 'test' }), /Team ID/);
  assert.throws(() => notarize('dmg', 'Dino.app', 'release.dmg', { ...env, DINO_MAC_DMG_IDENTITY: '-' }, () => {}), /matching/);
});

test('Developer ID packaging submits and staples the app and disk image separately', () => {
  const calls = [];
  const run = (tool, args) => {
    calls.push([tool, ...args]);
    return '{"status":"Accepted"}';
  };
  notarize('app', 'Dino Browser.app', 'submission.zip', env, run);
  notarize('dmg', 'Dino Browser.app', 'release.dmg', env, run);
  const submissions = calls.filter(args => args[1] === 'notarytool');
  assert.deepEqual(submissions.map(args => args[3]), ['submission.zip', 'release.dmg']);
  assert.ok(submissions.every(args => args.includes('--wait') && args.includes('dino-test')));
  assert.deepEqual(calls.filter(args => args[1] === 'stapler').map(args => args.slice(2)), [
    ['staple', 'Dino Browser.app'], ['validate', 'Dino Browser.app'],
    ['staple', 'release.dmg'], ['validate', 'release.dmg'],
  ]);
  assert.equal(calls.filter(args => args[0] === 'spctl').length, 2);
  assert.ok(calls.some(args => args[0] === 'codesign' && args.includes(env.DINO_MAC_DMG_IDENTITY)));
});

test('rejected notarization never reaches stapling or Gatekeeper assessment', () => {
  assert.throws(() => notarize('app', 'Dino.app', 'app.zip', env, (tool, args) => {
    assert.notEqual(tool, 'spctl');
    assert.notEqual(args[0], 'stapler');
    return '{"status":"Invalid","id":"submission-test"}';
  }), /submission-test/);
});
