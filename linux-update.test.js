'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { latest, selectUpdate, verify, download, replaceImage, prune } = require('./linux-update');
const { Response } = globalThis;
const body = 'Dino package fixture';
const sha = createHash('sha256').update(body).digest('hex');

function release(version) {
  const tag = 'linux-v' + version + '-preview';
  const assets = ['amd64-preview.deb', 'x86_64-preview.AppImage'].map(suffix => {
    const name = 'Dino-Browser-' + version + '-linux-' + suffix;
    return {
      name, state: 'uploaded', size: body.length, digest: 'sha256:' + sha,
      browser_download_url: 'https://github.com/shubh26000/dino-browser/releases/download/' + tag + '/' + name,
    };
  });
  return { tag_name: tag, prerelease: true, draft: false, assets };
}

test('Linux updates select only a newer matching Linux package across GitHub release pages', async () => {
  const pages = [Array(99).fill({ tag_name: 'v5.0.0' }).concat(release('2.0.9')),
    [release('2.0.10'), { ...release('3.0.0'), draft: true }, { tag_name: 'macos-v4.0.0-preview' }]];
  const next = await latest('2.0.8', 'AppImage', url => {
    assert.equal(new URL(url).searchParams.get('page'), String(3 - pages.length));
    return Response.json(pages.shift());
  });
  assert.equal(next.name, 'Dino-Browser-2.0.10-linux-x86_64-preview.AppImage');
  assert.equal(selectUpdate([release('2.0.10')], next.version, 'deb'), null);
  assert.equal(selectUpdate([release('2.0.9')], next.version, 'deb'), null);
  assert.match(selectUpdate([release('2.0.10')], '2.0.9', 'deb').name, /amd64-preview\.deb$/);
  await assert.rejects(latest('2.0.9', 'deb', () => new Response('', { status: 403 })), /403/);
});

test('Linux feed rejects foreign URLs, incomplete uploads and invalid metadata', () => {
  for (const patch of [{ browser_download_url: 'https://example.com/installer' }, { state: 'open' },
    { name: '../installer' }, { digest: null }, { size: 0 }, { size: 1e10 }]) {
    const input = release('2.0.10');
    Object.assign(input.assets[0], patch);
    assert.equal(selectUpdate([input], '2.0.9', 'deb'), null);
  }
});

async function tempDir(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dino-updater-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

/* eslint-disable security/detect-non-literal-fs-filename -- All paths are isolated fixtures. */
test('Downloads reject untrusted redirects, truncation and tampering, reuse only a verified cache', async t => {
  const dir = await tempDir(t);
  const update = selectUpdate([release('2.0.10')], '2.0.9', 'deb');
  const fetchFile = fn => download(dir, update, () => {}, fn);
  let calls = 0;
  await assert.rejects(fetchFile(() => {
    calls++;
    return Response.redirect('https://github.com.example.com/package');
  }), /origin/);
  assert.equal(calls, 1);
  for (const text of [body.slice(1), body + '!', body.toUpperCase()]) {
    await assert.rejects(fetchFile(() => new Response(text)), /size|checksum/);
    assert.deepEqual(await fs.readdir(dir), []);
  }
  const file = await fetchFile(url => url === update.url
    ? Response.redirect('https://release-assets.githubusercontent.com/package') : new Response(body));
  assert.equal(await fetchFile(() => assert.fail('cache miss')), file);
  await fs.writeFile(file, body.toUpperCase());
  await assert.rejects(verify(file, update), /checksum/);
  await fetchFile(() => new Response(body));
  await verify(file, update);
});

test('Update cleanup keeps newer installers and unrelated files', async t => {
  const dir = await tempDir(t);
  const names = ['Dino-Browser-2.0.9-linux-amd64-preview.deb', 'Dino-Browser-2.0.10-linux-x86_64-preview.AppImage', 'other.deb'];
  for (const name of names) await fs.writeFile(path.join(dir, name), body);
  await prune(dir, '2.0.9');
  assert.deepEqual((await fs.readdir(dir)).sort(), names.slice(1));
});

test('AppImage replacement preserves the original on failure and rejects symlinks', { skip: process.platform !== 'linux' }, async t => {
  const dir = await tempDir(t);
  const target = path.join(dir, 'Dino on Linux.AppImage');
  const link = path.join(dir, 'link');
  await fs.writeFile(target, 'original', { mode: 0o700 });
  await fs.symlink(target, link);
  const update = selectUpdate([release('2.0.10')], '2.0.9', 'AppImage');
  const file = await download(dir, update, () => {}, () => new Response(body));
  await assert.rejects(replaceImage(link, file, update), /user-owned/);
  await assert.rejects(replaceImage(target, file, { ...update, digest: '0'.repeat(64) }), /checksum/);
  assert.equal(await fs.readFile(target, 'utf8'), 'original');
  await replaceImage(target, file, update);
  await verify(target, update);
  assert.equal((await fs.stat(target)).mode & 0o777, 0o700);
});
