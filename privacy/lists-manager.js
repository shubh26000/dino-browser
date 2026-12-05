'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const fsPromises = require('node:fs/promises');
const path = require('node:path');

const LIST_MAX_BYTES = 20 * 1024 * 1024;
const LISTS_DIR = path.join(__dirname, 'lists');

const BUNDLED_LISTS = [
  {
    id: 'starter',
    name: 'Dino Starter Ads & Trackers',
    license: 'MIT (In-house)',
    file: path.join(LISTS_DIR, 'starter-rules.txt'),
    bundled: true,
  },
  {
    id: 'social',
    name: 'Social Widgets & Login Embeds',
    license: 'MIT (In-house)',
    file: path.join(LISTS_DIR, 'social-widgets.txt'),
    bundled: true,
  },
  {
    id: 'cookies',
    name: 'Cookie Consent Notices',
    license: 'MIT (In-house)',
    file: path.join(LISTS_DIR, 'cookie-notices.txt'),
    bundled: true,
  },
  {
    id: 'urlhaus',
    name: 'Starter Malware Hosts (URLhaus pattern)',
    license: 'CC0-1.0',
    file: path.join(LISTS_DIR, 'urlhaus-hosts.txt'),
    bundled: true,
  },
];

const OPTIONAL_REMOTE_LISTS = [
  {
    id: 'easylist',
    name: 'EasyList (Ads)',
    url: 'https://easylist.to/easylist/easylist.txt',
    license: 'GPL-3.0 / CC BY-SA 3.0 (opt-in)',
  },
  {
    id: 'easyprivacy',
    name: 'EasyPrivacy (Trackers)',
    url: 'https://easylist.to/easylist/easyprivacy.txt',
    license: 'GPL-3.0 / CC BY-SA 3.0 (opt-in)',
  },
  {
    id: 'easylist_cookie',
    name: 'EasyList Cookie Notices',
    url: 'https://secure.fanboy.co.nz/fanboy-cookiemonster.txt',
    license: 'GPL-3.0 / CC BY-SA 3.0 (opt-in)',
  },
  {
    id: 'urlhaus_online',
    name: 'URLhaus Malware Hosts',
    url: 'https://urlhaus.abuse.ch/downloads/hostfile/',
    license: 'CC0-1.0 (Public Domain)',
  },
];

function isValidHttpsListUrl(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 512) return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

function validateCustomFilterLines(lines = []) {
  const input = Array.isArray(lines) ? lines : String(lines || '').split(/\r?\n/);
  const valid = [];
  const invalid = [];
  for (const raw of input.slice(0, 2000)) {
    const line = typeof raw === 'string' ? raw.trim() : '';
    if (!line) continue;
    if (line.length > 500 || /[<>]/.test(line) && !line.includes('##')) {
      invalid.push(line);
      continue;
    }
    valid.push(line);
  }
  return { valid, invalid };
}

class ListsManager {
  constructor({ userDataDir = null, fetchFn = null } = {}) {
    this.userDataDir = userDataDir;
    this.cacheDir = userDataDir ? path.join(userDataDir, 'filter-lists') : null;
    this.metaPath = this.cacheDir ? path.join(this.cacheDir, 'metadata.json') : null;
    this.fetchFn = fetchFn || (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null);
    this.metadata = this.loadMetadataSync();
  }

  loadMetadataSync() {
    if (!this.metaPath) return {};
    try {
      if (fs.existsSync(this.metaPath)) {
        const parsed = JSON.parse(fs.readFileSync(this.metaPath, 'utf8'));
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
      }
    } catch {
      // Ignore corrupt list metadata cache.
    }
    return {};
  }

  async saveMetadata() {
    if (!this.metaPath) return;
    await fsPromises.mkdir(this.cacheDir, { recursive: true });
    const tmp = `${this.metaPath}.tmp`;
    await fsPromises.writeFile(tmp, JSON.stringify(this.metadata, null, 2), 'utf8');
    await fsPromises.rename(tmp, this.metaPath);
  }

  readBundledList(id) {
    const entry = BUNDLED_LISTS.find((item) => item.id === id);
    if (!entry) return '';
    try {
      return fs.readFileSync(entry.file, 'utf8');
    } catch {
      return '';
    }
  }

  readCachedRemoteList(id) {
    if (!this.cacheDir) return '';
    const safeId = id.replace(/[^a-z0-9_-]/gi, '_');
    const file = path.join(this.cacheDir, `${safeId}.txt`);
    try {
      return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    } catch {
      return '';
    }
  }

  getActiveFilterSections(settings = {}) {
    const sections = {
      starter: this.readBundledList('starter'),
      social: this.readBundledList('social'),
      cookies: this.readBundledList('cookies'),
      urlhaus: this.readBundledList('urlhaus'),
      optional: [],
    };

    const enabledOptional = Array.isArray(settings.enabledOptionalLists) ? settings.enabledOptionalLists : [];
    for (const id of enabledOptional) {
      const text = this.readCachedRemoteList(id);
      if (text) sections.optional.push({ id, text });
    }
    const customLists = Array.isArray(settings.customFilterLists) ? settings.customFilterLists : [];
    for (const url of customLists) {
      const id = `custom_${crypto.createHash('sha256').update(url).digest('hex').slice(0, 12)}`;
      const text = this.readCachedRemoteList(id);
      if (text) sections.optional.push({ id, text });
    }
    return sections;
  }

  getStatus(settings = {}) {
    const bundled = BUNDLED_LISTS.map((item) => ({
      id: item.id,
      name: item.name,
      license: item.license,
      bundled: true,
      enabled: item.id === 'cookies'
        ? (settings.blockCookieBanners ?? settings.shieldsMode === 'aggressive')
        : true,
      status: 'bundled',
      lastUpdated: null,
    }));
    const enabledSet = new Set(Array.isArray(settings.enabledOptionalLists) ? settings.enabledOptionalLists : []);
    const optional = OPTIONAL_REMOTE_LISTS.map((item) => {
      const meta = Object.hasOwn(this.metadata, item.id) ? this.metadata[item.id] : {};
      return {
        id: item.id,
        name: item.name,
        url: item.url,
        license: item.license,
        bundled: false,
        enabled: enabledSet.has(item.id),
        status: meta.status || (enabledSet.has(item.id) ? 'pending' : 'disabled'),
        lastUpdated: meta.lastUpdated || null,
        error: meta.error || null,
      };
    });
    return {
      autoUpdatesEnabled: Boolean(settings.listUpdatesEnabled),
      mirrorUrl: settings.listMirrorUrl || null,
      bundled,
      optional,
    };
  }

  resolveFetchUrl(rawUrl, mirrorUrl) {
    if (!mirrorUrl || !isValidHttpsListUrl(mirrorUrl)) return rawUrl;
    return `${mirrorUrl.replace(/\/+$/, '')}/${encodeURIComponent(rawUrl)}`;
  }

  async updateRemoteList(id, targetUrl, { mirrorUrl = null, expectedSha256 = null } = {}) {
    if (!this.cacheDir || !this.fetchFn || !isValidHttpsListUrl(targetUrl)) {
      return { id, status: 'error', error: 'Invalid list URL or offline.' };
    }
    const safeId = id.replace(/[^a-z0-9_-]/gi, '_');
    const prevMeta = Object.hasOwn(this.metadata, id) ? this.metadata[id] : {};
    const headers = {};
    if (prevMeta.etag) headers['If-None-Match'] = prevMeta.etag;
    if (prevMeta.lastModified) headers['If-Modified-Since'] = prevMeta.lastModified;

    try {
      const resolvedUrl = this.resolveFetchUrl(targetUrl, mirrorUrl);
      const response = await this.fetchFn(resolvedUrl, { headers, redirect: 'error' });
      if (response.status === 304) {
        this.metadata[id] = { ...prevMeta, status: 'up-to-date', lastUpdated: Date.now(), error: null };
        await this.saveMetadata();
        return this.metadata[id];
      }
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const contentLength = Number(response.headers?.get?.('content-length') || 0);
      if (contentLength > LIST_MAX_BYTES) throw new Error('List exceeds 20 MB size limit.');
      const text = await response.text();
      if (Buffer.byteLength(text, 'utf8') > LIST_MAX_BYTES) {
        throw new Error('Downloaded list exceeds 20 MB limit.');
      }
      const sha256 = crypto.createHash('sha256').update(text, 'utf8').digest('hex');
      if (expectedSha256 && sha256.toLowerCase() !== expectedSha256.toLowerCase()) {
        throw new Error('SHA-256 verification failed.');
      }
      await fsPromises.mkdir(this.cacheDir, { recursive: true });
      const targetPath = path.join(this.cacheDir, `${safeId}.txt`);
      const tmpPath = `${targetPath}.tmp`;
      await fsPromises.writeFile(tmpPath, text, 'utf8');
      await fsPromises.rename(tmpPath, targetPath);

      this.metadata[id] = {
        status: 'updated',
        lastUpdated: Date.now(),
        etag: response.headers?.get?.('etag') || null,
        lastModified: response.headers?.get?.('last-modified') || null,
        sha256,
        lineCount: text.split(/\r?\n/).length,
        error: null,
      };
      await this.saveMetadata();
      return this.metadata[id];
    } catch (error) {
      // Preserve last-known-good cached file on disk.
      this.metadata[id] = {
        ...prevMeta,
        status: 'error',
        error: error.message || 'Update failed.',
      };
      await this.saveMetadata().catch(() => {});
      return this.metadata[id];
    }
  }

  async updateEnabledLists(settings = {}) {
    const enabledOptional = new Set(Array.isArray(settings.enabledOptionalLists) ? settings.enabledOptionalLists : []);
    const results = {};
    for (const item of OPTIONAL_REMOTE_LISTS) {
      if (!enabledOptional.has(item.id)) continue;
      results[item.id] = await this.updateRemoteList(item.id, item.url, { mirrorUrl: settings.listMirrorUrl });
    }
    for (const url of (Array.isArray(settings.customFilterLists) ? settings.customFilterLists : [])) {
      const id = `custom_${crypto.createHash('sha256').update(url).digest('hex').slice(0, 12)}`;
      results[id] = await this.updateRemoteList(id, url, { mirrorUrl: settings.listMirrorUrl });
    }
    return results;
  }
}

module.exports = {
  BUNDLED_LISTS,
  LIST_MAX_BYTES,
  OPTIONAL_REMOTE_LISTS,
  ListsManager,
  isValidHttpsListUrl,
  validateCustomFilterLines,
};
