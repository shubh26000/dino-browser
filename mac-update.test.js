'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { selectUpdate, verify } = require('./mac-update');

function release(version) {
  const tag = 'macos-v' + version + '-preview';
  const name = 'Dino-Browser-' + version + '-macOS-arm64-preview.dmg';
  return { tag_name: tag, assets: [{ name, state: 'uploaded', size: 32, digest: 'sha256:' + 'a'.repeat(64),
    browser_download_url: 'https://github.com/shubh26000/dino-browser/releases/download/' + tag + '/' + name }] };
}

test('Mac feed chooses the newest compatible preview without downgrading', () => {
  const feed = [release('2.0.9'), release('2.0.10'), { ...release('3.0.0'), draft: true },
    { tag_name: 'android-v9.0.0' }, { tag_name: 'v8.0.0' }];
  assert.equal(selectUpdate(feed, '2.0.5').version, '2.0.10');
  assert.equal(selectUpdate(feed, '2.0.10'), null);
  assert.equal(selectUpdate(feed, '2.0.5', true), null);
});

test('Mac feed rejects mismatched assets and corrupted downloads', async () => {
  for (const patch of [{ digest: null }, { name: 'intel.dmg' }, { size: -1 }, { browser_download_url: 'https://example.com' }]) {
    const item = release('2.0.6');
    Object.assign(item.assets[0], patch);
    assert.equal(selectUpdate([item], '2.0.5'), null);
  }
  await assert.rejects(verify(__filename, { size: require('node:fs').statSync(__filename).size, digest: 'bad' }), /checksum/);
});
