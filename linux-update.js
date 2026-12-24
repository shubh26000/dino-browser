'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { pipeline } = require('node:stream/promises');
const { AbortSignal } = globalThis;

const repo = 'shubh26000/dino-browser';
const maxSize = 512 * 1024 * 1024;
const allowedOrigins = new Set(['https://github.com', 'https://release-assets.githubusercontent.com']);

function compare(a, b) {
  const [x, y, z] = a.split('.').map(Number);
  const [i, j, k] = b.split('.').map(Number);
  return x - i || y - j || z - k;
}

function selectUpdate(releases, current, format) {
  const suffix = format === 'deb' ? 'amd64-preview.deb' : 'x86_64-preview.AppImage';
  let best = null;
  for (const release of releases) {
    if (!release || !Array.isArray(release.assets)) continue;
    const version = /^linux-v(\d{1,6}\.\d{1,6}\.\d{1,6})-preview$/.exec(release.tag_name)?.[1];
    if (!version || release.draft || compare(version, best?.version || current) <= 0) continue;
    const name = 'Dino-Browser-' + version + '-linux-' + suffix;
    const asset = release.assets.find(a => a?.name === name && a.state === 'uploaded');
    const url = 'https://github.com/' + repo + '/releases/download/' + release.tag_name + '/' + name;
    if (!asset || asset.browser_download_url !== url || !/^sha256:[a-f0-9]{64}$/.test(asset.digest)
        || !Number.isSafeInteger(asset.size) || asset.size <= 0 || asset.size > maxSize) continue;
    best = { version, name, url, size: asset.size, digest: asset.digest.slice(7) };
  }
  return best;
}

async function latest(current, format, request = globalThis.fetch) {
  const signal = AbortSignal.timeout(30000);
  let best = null;
  for (let page = 1; page <= 20; page++) {
    const response = await request('https://api.github.com/repos/' + repo + '/releases?per_page=100&page=' + page, {
      signal, redirect: 'error',
      headers: { 'User-Agent': 'Dino-Linux-Preview', Accept: 'application/vnd.github+json' },
    });
    if (!response.ok) throw new Error('GitHub returned ' + response.status);
    const releases = await response.json();
    if (!Array.isArray(releases)) throw new Error('Invalid releases response');
    best = selectUpdate(releases, best?.version || current, format) || best;
    if (releases.length < 100) return best;
  }
  throw new Error('Release list truncated');
}

// Paths below are constructed from the private profile, exact release filenames
// and the AppImage runtime path. No renderer supplies files or commands.
/* eslint-disable security/detect-non-literal-fs-filename */
async function verify(file, update) {
  const stat = await fs.promises.lstat(file);
  if (!stat.isFile() || stat.size !== update.size) throw new Error('Unexpected installer size');
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  if (hash.digest('hex') !== update.digest) throw new Error('Installer checksum mismatch');
}

// Remove only packages whose versions are already installed or superseded.
// This leaves a pending Debian installer available after a canceled handoff.
async function prune(directory, current) {
  const files = await fs.promises.readdir(directory, { withFileTypes: true }).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  for (const file of files) {
    const version = /^Dino-Browser-(\d{1,6}\.\d{1,6}\.\d{1,6})-linux-(?:amd64-preview\.deb|x86_64-preview\.AppImage)$/.exec(file.name)?.[1];
    if (version && path.join(directory, file.name) !== process.env.APPIMAGE && file.isFile() && compare(version, current) <= 0) {
      await fs.promises.unlink(path.join(directory, file.name));
    }
  }
}

async function assetResponse(url, request) {
  const signal = AbortSignal.timeout(900000);
  for (let redirects = 0; redirects <= 4; redirects++) {
    const target = new URL(url);
    if (!allowedOrigins.has(target.origin) || target.username || target.password) throw new Error('Invalid download origin');
    const response = await request(url, { signal, redirect: 'manual' });
    if (response.status === 200 && response.body) return response;
    await response.body?.cancel();
    const location = response.headers.get('location');
    if (response.status < 300 || response.status > 399 || !location) throw new Error('Invalid GitHub download');
    url = new URL(location, url).href;
  }
  throw new Error('Too many redirects');
}

async function download(directory, update, progress, request = globalThis.fetch) {
  await fs.promises.mkdir(directory, { recursive: true, mode: 0o700 });
  const file = path.join(directory, update.name);
  try {
    await verify(file, update);
    progress(100);
    return file;
  } catch (error) {
    if (error.code !== 'ENOENT') await fs.promises.unlink(file);
  }
  const temp = await fs.promises.mkdtemp(path.join(directory, 'transfer-'));
  const part = path.join(temp, 'package');
  try {
    const response = await assetResponse(update.url, request);
    let bytes = 0, last = -1;
    await pipeline(response.body, async function* (source) {
      for await (const chunk of source) {
        bytes += chunk.length;
        if (bytes > update.size) throw new Error('Oversized download');
        const percent = Math.min(99, Math.floor(bytes * 100 / update.size));
        if (percent !== last) progress(last = percent);
        yield chunk;
      }
    }, fs.createWriteStream(part, { flags: 'wx', mode: 0o600 }));
    await verify(part, update);
    await fs.promises.rename(part, file);
    progress(100);
    return file;
  } finally {
    await fs.promises.rm(temp, { recursive: true, force: true });
  }
}

// A transient GitHub outage must not strand a verified Debian installer.
// A successful feed response is authoritative, including a withdrawn release.
async function prepareUpdate({ current, format, directory, previous, onProgress, request }) {
  let update;
  try {
    update = await latest(current, format, request);
  } catch (error) {
    if (format !== 'deb' || !previous || compare(previous.update.version, current) <= 0) throw error;
    await verify(previous.file, previous.update);
    return { ...previous, offline: true };
  }
  if (!update) return null;
  onProgress(update.version, 0);
  const file = await download(directory, update, percent => onProgress(update.version, percent), request);
  return { file, update };
}

async function openDebianInstaller(candidate, shell) {
  await verify(candidate.file, candidate.update);
  // Desktops without a registered package manager can return an error
  // string or reject the open request. Offer the same file in either case.
  try {
    if (!await shell.openPath(candidate.file)) return 'opened';
  } catch {
    // Continue to the file manager below.
  }
  shell.showItemInFolder(candidate.file);
  return 'revealed';
}

// Copy to the destination filesystem before the atomic rename. Never remove
// the running image first, even when the profile is on another filesystem.
async function replaceImage(destination, file, update) {
  const current = await fs.promises.lstat(destination);
  if (!path.isAbsolute(destination) || !current.isFile() || current.uid !== process.getuid()
      || !(current.mode & 0o100)) throw new Error('Expected a user-owned AppImage');
  const temp = await fs.promises.mkdtemp(path.join(path.dirname(destination), '.dino-update-'));
  const next = path.join(temp, 'new.AppImage');
  try {
    await fs.promises.copyFile(file, next, fs.constants.COPYFILE_EXCL);
    await verify(next, update);
    await fs.promises.chmod(next, current.mode & 0o755);
    await fs.promises.rename(next, destination);
  } finally {
    await fs.promises.rm(temp, { recursive: true, force: true });
  }
}

// The executable inside a FUSE mount may vanish as soon as Electron exits.
// Start an independent system helper before quitting, then exec the outer
// AppImage after the old process has released the profile lock. All paths
// and flags are positional arguments, never shell source.
async function restartImage(image, args) {
  if (!path.isAbsolute(image)) throw new Error('An absolute AppImage path is required');
  const { spawn } = require('node:child_process');
  const env = { ...process.env };
  delete env.APPIMAGE;
  delete env.APPDIR;
  delete env.ARGV0;
  delete env.OWD;
  const mount = process.env.APPDIR;
  if (mount) {
    const clean = value => value.split(':').filter(p => p && p !== mount && !p.startsWith(mount + '/')).join(':');
    if (env.LD_LIBRARY_PATH) env.LD_LIBRARY_PATH = clean(env.LD_LIBRARY_PATH);
    if (env.PATH) env.PATH = clean(env.PATH);
    if (env.XDG_DATA_DIRS) env.XDG_DATA_DIRS = clean(env.XDG_DATA_DIRS);
  }
  const waitForExit = [
    'pid=$1; shift',
    'count=0',
    'while kill -0 "$pid" 2>/dev/null; do',
    '  count=$((count + 1)); [ "$count" -le 300 ] || exit 1',
    '  /bin/sleep 0.1',
    'done',
    'exec "$@"',
  ].join('\n');
  await new Promise((resolve, reject) => {
    const helper = spawn('/bin/sh', ['-c', waitForExit, 'dino-restart', String(process.pid), image, ...args], {
      detached: true, stdio: 'ignore', cwd: '/', env,
    });
    helper.once('error', reject);
    helper.once('spawn', () => { helper.unref(); resolve(); });
  });
}

module.exports = { restartImage, prepareUpdate, openDebianInstaller, selectUpdate, latest, verify, download, replaceImage, prune };
