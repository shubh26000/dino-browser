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

async function readPreviewFeed(current, request) {
  const response = await request('https://raw.githubusercontent.com/' + repo + '/main/updates/macos-arm64.json',
    { signal: AbortSignal.timeout(15000), redirect: 'error' });
  if (!response.ok) throw new Error('Preview feed returned ' + response.status);
  const { version, size, sha256 } = await response.json();
  if (typeof version !== 'string' || !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(version) || !/^[a-f0-9]{64}$/.test(sha256) ||
      !Number.isSafeInteger(size) || size <= 0 || size > maxSize) throw new Error('Invalid preview metadata');
  if (compare(version, current) <= 0) return null;
  const name = 'Dino-Browser-' + version + '-macOS-arm64-preview.dmg';
  const url = 'https://github.com/' + repo + '/releases/download/macos-v' + version + '-preview/' + name;
  return { version, name, url, size, digest: sha256 };
}

async function latest(current, signed, cached = null, request = fetch) {
  if (signed) return fromReleases(current, true, request);
  let listed;
  try {
    listed = await fromReleases(current, false, request);
  } catch (error) {
    // Keep the existing fallback for rate-limited GitHub API clients.
    const feed = await readPreviewFeed(current, request);
    if (cached && (!feed || compare(feed.version, cached.version) < 0)) throw error;
    return feed;
  }
  // A successful list can lag the feed. Confirm newer hints against their
  // release, and check cached installers independently of the listing.
  let feed;
  try { feed = await readPreviewFeed(current, request); }
  catch (error) { if (!listed && !cached) throw error; }
  const candidates = [feed, cached].filter(Boolean).sort((a, b) => compare(b.version, a.version));
  for (const candidate of candidates) {
    if (listed && compare(listed.version, candidate.version) >= 0) return listed;
    const confirmed = await confirmCandidate(candidate, current, request);
    if (confirmed) return confirmed;
  }
  return listed;
}

async function confirmCandidate(candidate, current, request) {
  const response = await request('https://api.github.com/repos/' + repo + '/releases/tags/macos-v' + candidate.version + '-preview',
    { signal: AbortSignal.timeout(15000), redirect: 'error' });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Release lookup returned ' + response.status);
  const match = selectUpdate([await response.json()], current);
  if (!match || match.version !== candidate.version) return null;
  if (match.digest !== candidate.digest || match.size !== candidate.size) {
    throw new Error('Conflicting Mac installer metadata');
  }
  return match;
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
// Only prune completed, older Dino downloads after starting the upgraded
// app. Leave the newest rollback image, current and future installers alone.
async function pruneInstallers(directory, current) {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Fixed profile cache.
  const stat = await fs.promises.lstat(directory).catch(() => null);
  if (!stat?.isDirectory()) return;
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Fixed profile cache.
  const files = await fs.promises.readdir(directory, { withFileTypes: true });
  const older = files.filter(item => item.isFile()).map(item =>
    /^Dino-Browser-(\d{1,6}\.\d{1,6}\.\d{1,6})-macOS-arm64-preview\.dmg$/.exec(item.name))
    .filter(match => match && compare(match[1], current) < 0)
    .sort((a, b) => compare(b[1], a[1]));
  for (const [name] of older.slice(1)) {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Strict filename allowlist above.
    await fs.promises.unlink(path.join(directory, name));
  }
}
module.exports = { pruneInstallers, fromReleases, latest, selectUpdate, download, verify };
