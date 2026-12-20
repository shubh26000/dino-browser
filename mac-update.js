'use strict';
const { fetch, AbortSignal } = globalThis;
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { pipeline } = require('node:stream/promises');
const { promisify } = require('node:util');
const execFile = promisify(require('node:child_process').execFile);
const repo = 'shubh26000/dino-browser';
const maxSize = 512 * 1024 * 1024;

function compare(a, b) {
  const [x,y,z] = a.split('.').map(Number);
  const [i,j,k] = b.split('.').map(Number);
  return x-i || y-j || z-k;
}

function selectUpdate(releases, current, signed = false) {
  let best = null;
  for (const release of releases) {
    const version = /^macos-v(\d{1,6}\.\d{1,6}\.\d{1,6})-preview$/.exec(release.tag_name)?.[1];
    if (release.draft || !version || compare(version, best?.version || current) <= 0) continue;
    const name = signed ? 'mac-arm64.json' : 'Dino-Browser-' + version + '-macOS-arm64-preview.dmg';
    const asset = release.assets?.find(a => a.name === name && a.state === 'uploaded');
    if (!asset || !/^sha256:[a-f0-9]{64}$/.test(asset.digest) ||
        !Number.isSafeInteger(asset.size) || asset.size <= 0 || asset.size > maxSize) continue;
    const url = 'https://github.com/' + repo + '/releases/download/' + release.tag_name + '/' + name;
    if (asset.browser_download_url !== url) continue;
    best = { version, name, url, digest: asset.digest.slice(7), size: asset.size };
  }
  return best;
}

async function fromReleases(current, signed, request = fetch) {
  const signal = AbortSignal.timeout(20000);
  let best = null;
  for (let page = 1; ; page++) {
    const response = await request('https://api.github.com/repos/' + repo + '/releases?per_page=100&page=' + page, {
      signal, redirect: 'error',
      headers: { 'User-Agent': 'Dino-Mac-Preview', Accept: 'application/vnd.github+json' },
    });
    if (!response.ok) throw new Error('GitHub returned ' + response.status);
    const releases = await response.json();
    best = selectUpdate(releases, best?.version || current, signed) || best;
    if (releases.length < 100) return best;
  }
}

async function latest(current, signed) {
  try {
    return await fromReleases(current, signed);
  } catch (error) {
    if (signed) throw error;
    const response = await fetch('https://raw.githubusercontent.com/' + repo + '/main/updates/macos-arm64.json',
      { signal: AbortSignal.timeout(15000), redirect: 'error' });
    if (!response.ok) throw error;
    const { version, size, sha256 } = await response.json();
    if (!/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(version) || !/^[a-f0-9]{64}$/.test(sha256) ||
        !Number.isSafeInteger(size) || size <= 0 || size > maxSize) throw new Error('Invalid preview metadata');
    if (compare(version, current) <= 0) return null;
    const name = 'Dino-Browser-' + version + '-macOS-arm64-preview.dmg';
    const url = 'https://github.com/' + repo + '/releases/download/macos-v' + version + '-preview/' + name;
    return { version, name, url, size, digest: sha256 };
  }
}

async function verify(file, update) {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Private update cache with a version-derived installer name.
  const stat = await fs.promises.lstat(file);
  if (!stat.isFile() || stat.size !== update.size) throw new Error('Unexpected installer size');
  const hash = createHash('sha256');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Private update cache with a version-derived installer name.
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  if (hash.digest('hex') !== update.digest) throw new Error('Installer checksum mismatch');
}

async function download(directory, update, progress) {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Private update cache with a version-derived installer name.
  await fs.promises.mkdir(directory, { recursive: true, mode: 0o700 });
  const file = path.join(directory, update.name);
  try {
    await verify(file, update);
    return file;
  } catch (error) {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Private update cache with a version-derived installer name.
    if (error.code !== 'ENOENT') await fs.promises.unlink(file);
  }
  const response = await fetch(update.url, { signal: AbortSignal.timeout(600000) });
  if (!response.ok || !['https://release-assets.githubusercontent.com', 'https://github.com'].includes(new URL(response.url).origin)) {
    throw new Error('Invalid GitHub download');
  }
  const temp = await fs.promises.mkdtemp(path.join(directory, 'download-'));
  const part = path.join(temp, 'installer.dmg');
  try {
    let bytes = 0, last = -1;
    await pipeline(response.body, async function* (source) {
      for await (const chunk of source) {
        bytes += chunk.length;
        if (bytes > update.size) throw new Error('Oversized download');
        const percent = Math.floor(bytes * 100 / update.size);
        if (percent !== last) progress(last = percent);
        yield chunk;
      }
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Private update cache with a version-derived installer name.
    }, fs.createWriteStream(part, { flags: 'wx', mode: 0o600 }));
    await verify(part, update);
    // Node downloads must retain the usual macOS first-open safety check.
    await execFile('/usr/bin/xattr', ['-w', 'com.apple.quarantine',
      '0083;' + Math.floor(Date.now()/1000).toString(16) + ';Dino Browser;', part]);
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Private update cache with a version-derived installer name.
    await fs.promises.rename(part, file);
    return file;
  } finally {
    await fs.promises.rm(temp, { recursive: true, force: true });
  }
}
module.exports = { fromReleases, latest, selectUpdate, download, verify };
