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

test('Mac discovery continues past a full page of other platforms', async () => {
  const pages = [Array(100).fill({ tag_name: 'v3.0.0' }), [release('2.0.8')]];
  const found = await require('./mac-update').fromReleases('2.0.5', false, url => {
    const page = Number(new URL(url).searchParams.get('page'));
    return { ok: true, json: () => pages[page - 1] };
  });
  assert.equal(found.version, '2.0.8');
});

test('stale Mac list checks the feed and validates the release before offering it', async () => {
  const { latest } = require('./mac-update');
  const feed = { version: '2.0.15', size: 32, sha256: 'a'.repeat(64) };
  const listed = release('2.0.15');
  const replies = [[], feed, listed];
  const urls = [];
  const request = url => {
    urls.push(url);
    return { ok: true, json: () => replies.shift() };
  };
  const found = await latest('2.0.14', false, null, request);
  assert.equal(found.version, '2.0.15');
  assert.match(urls[2], /releases\/tags\/macos-v2\.0\.15-preview$/);
  replies.push([], listed);
  assert.deepEqual(await latest('2.0.14', false, found, request), found);
  replies.push([]);
  assert.equal(await latest('2.0.14', false, found, url => url.includes('/tags/')
    ? { ok: false, status: 404 } : request(url)), null);
  replies.push([], { ...feed, sha256: 'c'.repeat(64) }, listed);
  await assert.rejects(latest('2.0.14', false, null, request), /Conflicting/);
  replies.push([], feed, { ...listed, draft: true });
  assert.equal(await latest('2.0.14', false, null, request), null);
});

test('Mac fallback remains usable when rate limited and never replaces a signed feed', async () => {
  const { latest } = require('./mac-update');
  const request = url => url.includes('api.github.com') ? { ok: false, status: 403 }
    : { ok: true, json: () => ({ version: '2.0.15', size: 32, sha256: 'a'.repeat(64) }) };
  assert.equal((await latest('2.0.14', false, null, request)).version, '2.0.15');
  await assert.rejects(latest('2.0.14', true, null, request), /403/);
});
