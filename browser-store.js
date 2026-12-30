const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { isAllowedNavigation } = require('./navigation');
const {
  COOKIE_POLICIES,
  DNS_MODES,
  DNS_PROVIDERS,
  FINGERPRINT_MODES,
  PRIVACY_SCHEMA_VERSION,
  REFERRER_POLICIES,
  SHIELDS_MODES,
  WEBRTC_POLICIES,
  isValidHttpsDnsTemplate,
  sanitizeSiteOverrides,
} = require('./privacy/policy-store');
const { isValidHttpsListUrl, validateCustomFilterLines } = require('./privacy/lists-manager');
const { normalizeSound } = require('./audio/config');
const { readTabOrganization } = require('./tab-organization');
const { photos, colors, defaultId: DEFAULT_START_WALLPAPER } = require('./assets/wallpapers/catalog');

const HISTORY_LIMIT = 1000;
const HISTORY_FAVICON_LIMIT = 40;
const BOOKMARK_LIMIT = 500;
const ENTRY_TITLE_MAX_LENGTH = 500;
const DOWNLOAD_LIMIT = 200;
const ENCRYPTED_FILE_HEADER = 'ChromiumBrowserEncrypted:v1\n';
const SEARCH_ENGINES = new Set(['google', 'bing', 'duckduckgo']);
const THEMES = new Set(['system', 'light', 'dark', 'daylight', 'night', 'aurora', 'ember', 'green', 'high-contrast']);
const START_PAGE_WALLPAPERS = new Set([...photos, ...colors].map(({ id }) => id).concat('custom'));
const START_PAGE_WIDGETS = new Set(['quote', 'bookmarks', 'recent', 'todo', 'notes']);
const BOOKMARK_FOLDERS = new Set(['bar', 'other', 'reading', 'quick']);
const BOOKMARK_FAVICON_MAX_LEN = 65536;
const SAFE_DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|jpg|webp|gif|x-icon|vnd\.microsoft\.icon|svg\+xml);base64,[A-Za-z0-9+/=]+$/i;
const DOWNLOAD_STATES = new Set(['progressing', 'completed', 'cancelled', 'interrupted']);

function sanitizeBookmarkFolder(value) {
  return typeof value === 'string' && BOOKMARK_FOLDERS.has(value) ? value : 'bar';
}

function sanitizeBookmarkFavicon(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > BOOKMARK_FAVICON_MAX_LEN) {
    return null;
  }
  return SAFE_DATA_IMAGE_RE.test(value) ? value : null;
}

function getBookmarkSiteKey(value) {
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const port = parsed.port ? `:${parsed.port}` : '';
    return `${parsed.protocol}//${host}${port}`;
  } catch {
    return '';
  }
}

function getNormalizedBookmarkUrl(value) {
  try {
    return new URL(value).href;
  } catch {
    return typeof value === 'string' ? value.trim() : '';
  }
}

function defaultState() {
  return {
    sound: normalizeSound(),
    history: [],
    bookmarks: [],
    settings: {
      searchEngine: 'google',
      profileName: 'Personal',
      theme: 'night',
      accent: '#496fe8',
      accentMode: 'theme',
      density: 'comfortable',
      roundness: 'default',
      reduceEffects: false,
      ambient: true,
      adaptiveTheme: true,
      shieldsEnabled: true,
      shieldsMode: 'standard',
      adsBlocking: true,
      trackersBlocking: true,
      cosmeticFiltering: true,
      blockPrefetch: true,
      webrtcPolicy: 'default_public_interface_only',
      dnsMode: 'automatic',
      dnsProvider: 'cloudflare',
      customDnsTemplate: null,
      alignLocaleHeaders: true,
      autoUpdateApp: true,
      macGlass: 'balanced',
      cookiePolicy: 'block_third_party',
      forgetSitesOnClose: false,
      httpsMode: 'standard',
      deAmpEnabled: true,
      bounceProtectionEnabled: true,
      gpcEnabled: true,
      dntEnabled: false,
      referrerPolicy: 'trim_cross_origin',
      blockScripts: false,
      blockCookieBanners: null,
      allowGoogleLogin: false,
      allowFacebookEmbeds: false,
      allowTwitterEmbeds: false,
      allowLinkedinEmbeds: false,
      youtubeAdBlocking: true,
      fingerprintProtection: 'standard',
      malwareProtection: true,
      blockAutoplay: true,
      clearHistoryOnExit: false,
      clearCookiesOnExit: false,
      clearCacheOnExit: false,
      persistentHttpCache: true,
      speculativePreconnect: true,
      listUpdatesEnabled: false,
      enabledOptionalLists: [],
      customFilterLists: [],
      customFilterRules: [],
      listMirrorUrl: null,
      shieldExceptions: [],
      siteOverrides: {},
      privacySchemaVersion: PRIVACY_SCHEMA_VERSION,
      httpsFirst: true,
      urlCleaning: true,
      customBlockedHosts: [],
      reduceMotion: false,
      extensionSupportEnabled: false,
      showBookmarksBar: true,
      highContrast: false,
      startupBehavior: 'home',
      downloadPath: null,
      askDownloadLocation: false,
      swipeNavigationEnabled: true,
      swipeLegacyLineScroll: false,
      swipeMouseWheelNavigation: false,
      swipeSensitivity: 'normal',
      swipeShowPreview: true,
      animateHistoryNavigation: true,
    },
    downloads: [],
    extensions: [],
    lastSession: { tabs: [], activeIndex: 0 },
    shieldsStats: { ads: 0, trackers: 0, custom: 0, daily: [] },
    startPage: {
      wallpaper: DEFAULT_START_WALLPAPER,
      rotateWallpapers: ['darwin', 'win32'].includes(process.platform),
      wallpaperPath: null,
      wallpaperDim: 18,
      wallpaperBlur: 0,
      cardOpacity: 13,
      layout: 'clean',
      greetingName: '',
      showGreeting: true,
      showClock: true,
      use24Hour: false,
      showPrivacyStats: true,
      showShortcuts: true,
      widgets: [],
      widgetSizes: {},
      shortcuts: [],
      todoItems: [],
      notes: '',
    },
  };
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function entryTitle(title, url) {
  return ((typeof title === 'string' && title) || url).slice(0, ENTRY_TITLE_MAX_LENGTH);
}

function validateEntries(entries, label) {
  if (!Array.isArray(entries)) {
    throw new TypeError(`Saved ${label} must be an array.`);
  }
  for (const entry of entries) {
    if (
      !isRecord(entry)
      || typeof entry.id !== 'string'
      || typeof entry.title !== 'string'
      || typeof entry.url !== 'string'
      // Older versions sometimes wrote the entire URL as the fallback title.
      || (entry.title.length > ENTRY_TITLE_MAX_LENGTH && entry.title !== entry.url)
      || entry.url.length > 4096
      || !isAllowedNavigation(entry.url)
      || (label === 'history' && (
        !Number.isFinite(entry.visitedAt)
        || !Number.isInteger(entry.visits)
        || entry.visits < 1
      ))
      || (label === 'bookmarks' && (
        !Number.isFinite(entry.createdAt)
        || (entry.folder !== undefined && typeof entry.folder !== 'string')
        || (entry.favicon !== undefined && entry.favicon !== null && (typeof entry.favicon !== 'string' || entry.favicon.length > BOOKMARK_FAVICON_MAX_LEN))
      ))
    ) {
      throw new TypeError(`Saved ${label} contains an invalid entry.`);
    }
  }
}

function isAllowedDownloadUrl(address) {
  if (isAllowedNavigation(address)) return true;
  try {
    const protocol = new URL(address).protocol;
    return protocol === 'blob:' || protocol === 'data:';
  } catch {
    return false;
  }
}

function normalizeDownloadUrl(address, mimeType = '') {
  if (typeof address !== 'string') return '';
  if (address.startsWith('data:')) {
    const safeMime = typeof mimeType === 'string' && mimeType.trim() ? mimeType.trim().slice(0, 120) : 'application/octet-stream';
    return `data:${safeMime}`;
  }
  return address.slice(0, 4096);
}

function validateDownloads(downloads) {
  if (!Array.isArray(downloads) || downloads.length > DOWNLOAD_LIMIT) {
    throw new TypeError('Saved downloads must be a list.');
  }
  return downloads.map((entry) => {
    if (
      !isRecord(entry)
      || typeof entry.id !== 'string' || entry.id.length < 1 || entry.id.length > 80
      || typeof entry.filename !== 'string' || entry.filename.length < 1 || entry.filename.length > 500
      || typeof entry.url !== 'string' || entry.url.length > 4096 || !isAllowedDownloadUrl(entry.url)
      || typeof entry.savePath !== 'string' || entry.savePath.length > 4096
      || (entry.mimeType !== undefined && (typeof entry.mimeType !== 'string' || entry.mimeType.length > 200))
      || !Number.isSafeInteger(entry.totalBytes) || entry.totalBytes < 0
      || !Number.isSafeInteger(entry.receivedBytes) || entry.receivedBytes < 0
      || !DOWNLOAD_STATES.has(entry.state)
      || !Number.isFinite(entry.startTime)
      || (entry.endTime !== null && !Number.isFinite(entry.endTime))
    ) {
      throw new TypeError('Saved downloads contain an invalid entry.');
    }
    return {
      id: entry.id,
      filename: entry.filename,
      url: entry.url,
      savePath: entry.savePath,
      mimeType: entry.mimeType || '',
      totalBytes: entry.totalBytes,
      receivedBytes: entry.receivedBytes,
      state: entry.state === 'progressing' ? 'interrupted' : entry.state,
      paused: false,
      startTime: entry.startTime,
      endTime: entry.endTime ?? null,
    };
  });
}

function isValidExceptionHost(value) {
  if (typeof value !== 'string' || value.length < 1 || value.length > 253 || value !== value.trim()) {
    return false;
  }
  const host = value.toLowerCase();
  if (host.split('.').length === 4 && host.split('.').every(part => /^\d{1,3}$/.test(part))) {
    return host.split('.').every((part) => Number(part) <= 255);
  }
  if (host.startsWith('.') || host.endsWith('.') || host.includes('..')) return false;
  return host.split('.').every((label) => (
    label.length <= 63
    && /^[a-z0-9-]+$/.test(label) && !label.startsWith('-') && !label.endsWith('-')
  ));
}

function normalizeShieldExceptions(value) {
  if (!Array.isArray(value) || value.length > 100 || value.some((host) => !isValidExceptionHost(host))) {
    throw new TypeError('Shield exceptions must be a list of valid host names.');
  }
  return [...new Set(value.map((host) => host.toLowerCase()))];
}

function normalizeCustomBlockedHosts(value) {
  if (!Array.isArray(value) || value.length > 200 || value.some((host) => !isValidExceptionHost(host))) {
    throw new TypeError('Custom Shields rules must be a list of valid host names.');
  }
  return [...new Set(value.map((host) => host.toLowerCase()))];
}

function parseStartPage(value) {
  const saved = value === undefined ? defaultState().startPage : value;
  if (!isRecord(saved)) throw new TypeError('Saved start page settings are invalid.');
  const defaults = defaultState().startPage;
  const startPage = { ...defaults, ...saved };
  // Upgrades keep the user's existing photo, gradient or local file pinned.
  if (saved.rotateWallpapers === undefined && startPage.wallpaper !== DEFAULT_START_WALLPAPER) {
    startPage.rotateWallpapers = false;
  }
  if (
    !START_PAGE_WALLPAPERS.has(startPage.wallpaper)
    || typeof startPage.rotateWallpapers !== 'boolean'
    || (startPage.rotateWallpapers && !photos.some(({ id }) => id === startPage.wallpaper))
    || (startPage.wallpaperPath !== null && (typeof startPage.wallpaperPath !== 'string' || startPage.wallpaperPath.length > 4096))
    || (startPage.wallpaper === 'custom' && !startPage.wallpaperPath)
    || !Number.isInteger(startPage.wallpaperDim) || startPage.wallpaperDim < 0 || startPage.wallpaperDim > 65
    || !Number.isInteger(startPage.wallpaperBlur) || startPage.wallpaperBlur < 0 || startPage.wallpaperBlur > 8
    || !Number.isInteger(startPage.cardOpacity) || startPage.cardOpacity < 8 || startPage.cardOpacity > 45
    || !['clean', 'cards'].includes(startPage.layout)
    || typeof startPage.greetingName !== 'string'
    || startPage.greetingName.length > 40
    // eslint-disable-next-line security/detect-object-injection -- Keys restricted to the supported settings or statistics fields.
    || ['showGreeting', 'showClock', 'use24Hour', 'showPrivacyStats', 'showShortcuts'].some((key) => typeof startPage[key] !== 'boolean')
    || !Array.isArray(startPage.widgets)
    || startPage.widgets.length > START_PAGE_WIDGETS.size
    || startPage.widgets.some((widget) => !START_PAGE_WIDGETS.has(widget))
    || new Set(startPage.widgets).size !== startPage.widgets.length
    || !isRecord(startPage.widgetSizes)
    || Object.entries(startPage.widgetSizes).some(([widget, size]) => !START_PAGE_WIDGETS.has(widget) || !['s', 'm', 'l'].includes(size))
    || !Array.isArray(startPage.shortcuts)
    || startPage.shortcuts.length > 20
    || startPage.shortcuts.some((shortcut) => (
      !isRecord(shortcut)
      || typeof shortcut.id !== 'string'
      || shortcut.id.length > 80
      || typeof shortcut.title !== 'string'
      || shortcut.title.trim().length < 1
      || shortcut.title.length > 50
      || typeof shortcut.url !== 'string'
      || shortcut.url.length > 4096
      || !isAllowedNavigation(shortcut.url)
    ))
    || new Set(startPage.shortcuts.map((shortcut) => shortcut.id)).size !== startPage.shortcuts.length
    || !Array.isArray(startPage.todoItems)
    || startPage.todoItems.length > 50
    || startPage.todoItems.some((item) => (
      !isRecord(item)
      || typeof item.id !== 'string'
      || item.id.length > 80
      || typeof item.text !== 'string'
      || item.text.trim().length < 1
      || item.text.length > 140
      || typeof item.done !== 'boolean'
    ))
    || new Set(startPage.todoItems.map((item) => item.id)).size !== startPage.todoItems.length
    || typeof startPage.notes !== 'string'
    || startPage.notes.length > 5000
  ) throw new TypeError('Saved start page settings are invalid.');

  return {
    wallpaper: startPage.wallpaper,
    rotateWallpapers: startPage.rotateWallpapers,
    wallpaperPath: startPage.wallpaperPath,
    wallpaperDim: startPage.wallpaperDim,
    wallpaperBlur: startPage.wallpaperBlur,
    cardOpacity: startPage.cardOpacity,
    layout: startPage.layout,
    greetingName: startPage.greetingName,
    showGreeting: startPage.showGreeting,
    showClock: startPage.showClock,
    use24Hour: startPage.use24Hour,
    showPrivacyStats: startPage.showPrivacyStats,
    showShortcuts: startPage.showShortcuts,
    widgets: [...startPage.widgets],
    widgetSizes: { ...startPage.widgetSizes },
    shortcuts: startPage.shortcuts.map((shortcut) => ({ ...shortcut })),
    todoItems: startPage.todoItems.map((item) => ({ ...item })),
    notes: startPage.notes,
  };
}

class BrowserStore {
  constructor(filePath, encryption, legacyFilePath) {
    this.filePath = filePath;
    this.encryption = encryption;
    this.legacyFilePath = legacyFilePath;
    this.state = defaultState();
    this.writeQueue = Promise.resolve();
  }

  async ensureEncryptionAvailable(message) {
    if (!this.encryption) {
      throw new Error(message);
    }
    let available = false;
    if (typeof this.encryption.isAsyncEncryptionAvailable === 'function') {
      available = await this.encryption.isAsyncEncryptionAvailable();
    } else if (typeof this.encryption.isEncryptionAvailable === 'function') {
      available = this.encryption.isEncryptionAvailable();
    }
    if (!available) {
      throw new Error(message);
    }
  }

  async load() {
    await this.ensureEncryptionAvailable('Browser data could not be opened because device encryption is unavailable.');

    let encryptedText;
    try {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Profile path supplied by the desktop process.
      encryptedText = await fs.readFile(this.filePath, 'utf8');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return this.loadLegacyData();
    }

    if (!encryptedText.startsWith(ENCRYPTED_FILE_HEADER)) {
      throw new Error('Browser data is not encrypted. The file was not changed.');
    }

    let plaintext;
    try {
      const encrypted = Buffer.from(encryptedText.slice(ENCRYPTED_FILE_HEADER.length), 'base64');
      if (encrypted.length === 0) throw new Error('Encrypted browser data is empty.');
      if (typeof this.encryption.decryptStringAsync === 'function') {
        const decrypted = await this.encryption.decryptStringAsync(encrypted);
        plaintext = typeof decrypted === 'string' ? decrypted : decrypted?.result;
      } else {
        plaintext = this.encryption.decryptString(encrypted);
      }
    } catch (error) {
      throw new Error('Browser data could not be decrypted for this account.', { cause: error });
    }

    this.state = parseState(plaintext);
    if (this.legacyFilePath) {
      await fs.rm(this.legacyFilePath, { force: true });
    }
    return this.snapshot();
  }

  async loadLegacyData() {
    if (!this.legacyFilePath) return this.snapshot();

    let text;
    try {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Profile path supplied by the desktop process.
      text = await fs.readFile(this.legacyFilePath, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return this.snapshot();
      throw error;
    }

    this.state = parseState(text);
    await this.save();
    await fs.rm(this.legacyFilePath, { force: true });
    return this.snapshot();
  }

  snapshot() {
    return {
      sound: normalizeSound(this.state.sound),
      history: globalThis.structuredClone(this.state.history),
      bookmarks: this.state.bookmarks.map((entry) => ({ ...entry })),
      downloads: this.state.downloads.map((entry) => ({ ...entry })),
      settings: globalThis.structuredClone(this.state.settings),
      extensions: this.state.extensions.map((extension) => ({
        ...extension,
        permissions: [...extension.permissions],
        hostPermissions: [...extension.hostPermissions],
      })),
      lastSession: {
        tabs: globalThis.structuredClone(this.state.lastSession.tabs),
        activeIndex: this.state.lastSession.activeIndex,
        resumeAfterUpdateFrom: this.state.lastSession.resumeAfterUpdateFrom,
      },
      shieldsStats: {
        ...this.state.shieldsStats,
        daily: this.state.shieldsStats.daily.map((day) => ({ ...day })),
      },
      startPage: {
        ...this.state.startPage,
        widgets: [...this.state.startPage.widgets],
        widgetSizes: { ...this.state.startPage.widgetSizes },
        shortcuts: this.state.startPage.shortcuts.map((shortcut) => ({ ...shortcut })),
        todoItems: this.state.startPage.todoItems.map((item) => ({ ...item })),
      },
    };
  }

  recordBlockedRequest(category) {
    if (category === 'ads' || category === 'trackers' || category === 'custom') {
      // eslint-disable-next-line security/detect-object-injection -- Keys restricted to the supported settings or statistics fields.
      this.state.shieldsStats[category] += 1;
      const today = new Date().toISOString().slice(0, 10);
      let day = this.state.shieldsStats.daily.find((entry) => entry.date === today);
      if (!day) {
        day = { date: today, ads: 0, trackers: 0, custom: 0 };
        this.state.shieldsStats.daily.push(day);
      }
      // eslint-disable-next-line security/detect-object-injection -- Keys restricted to the supported settings or statistics fields.
      day[category] += 1;
      this.state.shieldsStats.daily.sort((first, second) => first.date.localeCompare(second.date));
      this.state.shieldsStats.daily = this.state.shieldsStats.daily.slice(-7);
    }
  }

  recordVisit(url, title, visitedAt = Date.now()) {
    if (!isAllowedNavigation(url) || url.length > 4096) return;
    const safeTitle = entryTitle(title, url);

    const existing = this.state.history.find((entry) => entry.url === url);
    if (existing) {
      existing.title = safeTitle;
      // Keep one anchor before the longest selectable deletion range.
      const floor = visitedAt - 30 * 86400000;
      const previous = [...(existing.previousVisits || []), existing.visitedAt];
      const anchor = previous.findLastIndex(time => time < floor);
      existing.previousVisits = previous.slice(Math.max(0, anchor));
      existing.visitedAt = visitedAt;
      existing.visits += 1;
    } else {
      this.state.history.unshift({
        id: randomUUID(),
        title: safeTitle,
        url,
        visitedAt,
        visits: 1,
      });
    }
    this.state.history.sort((first, second) => second.visitedAt - first.visitedAt);
    this.state.history.length = Math.min(this.state.history.length, HISTORY_LIMIT);
  }

  updateHistoryTitle(url, title) {
    const entry = this.state.history.find((item) => item.url === url);
    if (!entry || typeof title !== 'string' || !title) return false;
    entry.title = entryTitle(title, url);
    return true;
  }

  updateHistoryFavicon(url, favicon) {
    const entry = this.state.history.find((item) => item.url === url);
    const safeFavicon = sanitizeBookmarkFavicon(favicon);
    if (!entry || !safeFavicon || entry.favicon === safeFavicon) return false;
    entry.favicon = safeFavicon;
    const withIcons = this.state.history.filter((item) => item.favicon);
    for (const old of withIcons.slice(HISTORY_FAVICON_LIMIT)) delete old.favicon;
    return true;
  }

  toggleBookmark(url, title, options = {}) {
    url = getNormalizedBookmarkUrl(url);
    if (!isAllowedNavigation(url) || url.length > 4096) {
      throw new TypeError('Only HTTP and HTTPS pages can be bookmarked.');
    }

    const index = this.state.bookmarks.findIndex((entry) => entry.url === url);
    if (index >= 0) {
      this.state.bookmarks.splice(index, 1);
      return false;
    }
    if (this.state.bookmarks.length >= BOOKMARK_LIMIT) {
      throw new Error(`The bookmark limit of ${BOOKMARK_LIMIT} has been reached.`);
    }
    this.state.bookmarks.unshift({
      id: randomUUID(),
      title: entryTitle(title, url),
      url,
      folder: sanitizeBookmarkFolder(options?.folder),
      favicon: sanitizeBookmarkFavicon(options?.favicon),
      createdAt: Date.now(),
    });
    return true;
  }

  upsertBookmark(url, { title, folder, favicon } = {}) {
    url = getNormalizedBookmarkUrl(url);
    if (!isAllowedNavigation(url) || url.length > 4096) {
      throw new TypeError('Only HTTP and HTTPS pages can be bookmarked.');
    }
    const existing = this.state.bookmarks.find((entry) => entry.url === url);
    if (existing) {
      if (typeof title === 'string') {
        existing.title = entryTitle(title.trim() || existing.title, url);
      }
      if (folder !== undefined) {
        existing.folder = sanitizeBookmarkFolder(folder);
      }
      const nextFavicon = sanitizeBookmarkFavicon(favicon);
      if (nextFavicon) {
        existing.favicon = nextFavicon;
      }
      return { bookmark: { ...existing }, created: false };
    }
    if (this.state.bookmarks.length >= BOOKMARK_LIMIT) {
      throw new Error(`The bookmark limit of ${BOOKMARK_LIMIT} has been reached.`);
    }
    const entry = {
      id: randomUUID(),
      title: entryTitle(typeof title === 'string' ? title.trim() : '', url),
      url,
      folder: sanitizeBookmarkFolder(folder),
      favicon: sanitizeBookmarkFavicon(favicon),
      createdAt: Date.now(),
    };
    this.state.bookmarks.unshift(entry);
    return { bookmark: { ...entry }, created: true };
  }

  updateBookmark(id, { title, folder, favicon } = {}) {
    const entry = this.state.bookmarks.find((item) => item.id === id);
    if (!entry) return null;
    if (typeof title === 'string') {
      entry.title = entryTitle(title.trim(), entry.url);
    }
    if (folder !== undefined) {
      entry.folder = sanitizeBookmarkFolder(folder);
    }
    const nextFavicon = sanitizeBookmarkFavicon(favicon);
    if (nextFavicon) {
      entry.favicon = nextFavicon;
    }
    return { ...entry };
  }

  updateBookmarkFavicon(url, favicon) {
    const safeFavicon = sanitizeBookmarkFavicon(favicon);
    if (!safeFavicon) return false;
    const normalizedTarget = getNormalizedBookmarkUrl(url);
    const siteKey = getBookmarkSiteKey(url);
    let changed = false;
    for (const entry of this.state.bookmarks) {
      const exactMatch = entry.url === url
        || (normalizedTarget && getNormalizedBookmarkUrl(entry.url) === normalizedTarget);
      if (exactMatch) {
        if (entry.favicon !== safeFavicon) {
          entry.favicon = safeFavicon;
          changed = true;
        }
      } else if (!entry.favicon && siteKey && getBookmarkSiteKey(entry.url) === siteKey) {
        entry.favicon = safeFavicon;
        changed = true;
      }
    }
    return changed;
  }

  findBookmarkFavicon(url) {
    const normalizedTarget = getNormalizedBookmarkUrl(url);
    const exact = this.state.bookmarks.find((entry) => entry.favicon && (
      entry.url === url || (normalizedTarget && getNormalizedBookmarkUrl(entry.url) === normalizedTarget)
    ));
    if (exact?.favicon) return exact.favicon;
    let targetOrigin = '';
    try { targetOrigin = new URL(url).origin; } catch { /* Exact matches only. */ }
    if (targetOrigin) {
      const originMatch = this.state.bookmarks.find((entry) => {
        if (!entry.favicon) return false;
        try { return new URL(entry.url).origin === targetOrigin; } catch { return false; }
      });
      if (originMatch?.favicon) return originMatch.favicon;
    }
    const siteKey = getBookmarkSiteKey(url);
    if (!siteKey) return null;
    const siteMatch = this.state.bookmarks.find((entry) => entry.favicon && getBookmarkSiteKey(entry.url) === siteKey);
    return siteMatch?.favicon || null;
  }

  removeBookmark(id) {
    const oldLength = this.state.bookmarks.length;
    this.state.bookmarks = this.state.bookmarks.filter((entry) => entry.id !== id);
    return this.state.bookmarks.length !== oldLength;
  }

  importBookmarks(entries) {
    if (!Array.isArray(entries) || entries.length > 2000) {
      throw new TypeError('Bookmark import must be a list of at most 2000 entries.');
    }
    const existingUrls = new Set(this.state.bookmarks.map((entry) => entry.url));
    let imported = 0;
    for (const raw of entries) {
      if (!isRecord(raw) || typeof raw.url !== 'string') continue;
      const entry = { ...raw, url: getNormalizedBookmarkUrl(raw.url) };
      if (
        typeof entry.title !== 'string'
        || typeof entry.url !== 'string'
        || entry.url.length > 4096
        || !isAllowedNavigation(entry.url)
        || existingUrls.has(entry.url)
        || this.state.bookmarks.length >= BOOKMARK_LIMIT
      ) continue;
      const title = entryTitle(entry.title.trim(), entry.url);
      this.state.bookmarks.push({ id: randomUUID(), title, url: entry.url, createdAt: Date.now() });
      existingUrls.add(entry.url);
      imported += 1;
    }
    return imported;
  }

  resetSettings() {
    const defaults = defaultState().settings;
    this.state.settings = {
      ...defaults,
      extensionSupportEnabled: this.state.settings.extensionSupportEnabled,
      shieldExceptions: [],
      customBlockedHosts: [],
    };
  }

  updateSettings(patch) {
    if (!isRecord(patch)) {
      throw new TypeError('Settings update must be an object.');
    }
    const next = { ...this.state.settings };
    for (const [key, value] of Object.entries(patch)) {
      if (key === 'searchEngine' && SEARCH_ENGINES.has(value)) {
        next.searchEngine = value;
      } else if (key === 'profileName' && typeof value === 'string' && value.trim().length <= 40) {
        next.profileName = value.trim() || 'Personal';
      } else if (key === 'theme' && THEMES.has(value)) {
        next.theme = value;
      } else if (key === 'accent' && typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value)) {
        next.accent = value.toLowerCase();
      } else if (key === 'accentMode' && ['theme', 'custom', 'wallpaper'].includes(value)) {
        next.accentMode = value;
      } else if (key === 'density' && ['comfortable', 'compact'].includes(value)) {
        next.density = value;
      } else if (key === 'roundness' && ['sharp', 'default', 'round'].includes(value)) {
        next.roundness = value;
      } else if (key === 'reduceEffects' && typeof value === 'boolean') {
        next.reduceEffects = value;
      } else if (key === 'shieldsEnabled' && typeof value === 'boolean') {
        next.shieldsEnabled = value;
        if (!('shieldsMode' in patch)) {
          next.shieldsMode = value ? (next.shieldsMode === 'aggressive' ? 'aggressive' : 'standard') : 'off';
        }
      } else if (key === 'shieldsMode' && SHIELDS_MODES.has(value)) {
        next.shieldsMode = value;
        next.shieldsEnabled = value !== 'off';
      } else if (key === 'macGlass' && ['clear', 'balanced', 'solid'].includes(value)) {
        next.macGlass = value;
      } else if ((key === 'adsBlocking' || key === 'trackersBlocking' || key === 'cosmeticFiltering' || key === 'blockPrefetch' || key === 'alignLocaleHeaders' || key === 'autoUpdateApp') && typeof value === 'boolean') {
        // eslint-disable-next-line security/detect-object-injection -- Keys restricted to the supported settings or statistics fields.
        next[key] = value;
      } else if (key === 'webrtcPolicy' && WEBRTC_POLICIES.has(value)) {
        next.webrtcPolicy = value;
      } else if (key === 'dnsMode' && DNS_MODES.has(value)) {
        next.dnsMode = value;
      } else if (key === 'dnsProvider' && Object.hasOwn(DNS_PROVIDERS, value)) {
        next.dnsProvider = value;
      } else if (key === 'customDnsTemplate' && isValidHttpsDnsTemplate(value)) {
        next.customDnsTemplate = value ? value.trim() : null;
      } else if (key === 'siteOverrides') {
        next.siteOverrides = sanitizeSiteOverrides(value);
      } else if (key === 'cookiePolicy' && COOKIE_POLICIES.has(value)) {
        next.cookiePolicy = value;
      } else if (key === 'httpsMode' && ['standard', 'strict'].includes(value)) {
        next.httpsMode = value;
      } else if (key === 'referrerPolicy' && REFERRER_POLICIES.has(value)) {
        next.referrerPolicy = value;
      } else if (key === 'fingerprintProtection' && FINGERPRINT_MODES.has(value)) {
        next.fingerprintProtection = value;
      } else if (key === 'blockCookieBanners' && (value === null || typeof value === 'boolean')) {
        next.blockCookieBanners = value;
      } else if ([
        'forgetSitesOnClose',
        'deAmpEnabled',
        'bounceProtectionEnabled',
        'gpcEnabled',
        'dntEnabled',
        'blockScripts',
        'allowGoogleLogin',
        'allowFacebookEmbeds',
        'allowTwitterEmbeds',
        'allowLinkedinEmbeds',
        'youtubeAdBlocking',
        'malwareProtection',
        'blockAutoplay',
        'clearHistoryOnExit',
        'clearCookiesOnExit',
        'clearCacheOnExit',
        'persistentHttpCache',
        'speculativePreconnect',
        'listUpdatesEnabled',
      ].includes(key) && typeof value === 'boolean') {
        // eslint-disable-next-line security/detect-object-injection -- Keys restricted to the supported settings or statistics fields.
        next[key] = value;
      } else if (key === 'enabledOptionalLists' && Array.isArray(value)) {
        next.enabledOptionalLists = [...new Set(value.filter((v) => typeof v === 'string' && v.length <= 64).slice(0, 20))];
      } else if (key === 'customFilterLists' && Array.isArray(value)) {
        next.customFilterLists = [...new Set(value.filter((v) => isValidHttpsListUrl(v)).slice(0, 20))];
      } else if (key === 'customFilterRules') {
        next.customFilterRules = validateCustomFilterLines(value).valid;
      } else if (key === 'listMirrorUrl' && (value === null || value === '' || isValidHttpsListUrl(value))) {
        next.listMirrorUrl = value ? value.trim() : null;
      } else if (key === 'shieldExceptions') {
        next.shieldExceptions = normalizeShieldExceptions(value);
      } else if (key === 'customBlockedHosts') {
        next.customBlockedHosts = normalizeCustomBlockedHosts(value);
      } else if (key === 'httpsFirst' && typeof value === 'boolean') {
        next.httpsFirst = value;
      } else if (key === 'urlCleaning' && typeof value === 'boolean') {
        next.urlCleaning = value;
      } else if (key === 'ambient' && typeof value === 'boolean') {
        next.ambient = value;
      } else if (key === 'adaptiveTheme' && typeof value === 'boolean') {
        next.adaptiveTheme = value;
      } else if (key === 'reduceMotion' && typeof value === 'boolean') {
        next.reduceMotion = value;
      } else if (key === 'extensionSupportEnabled' && typeof value === 'boolean') {
        next.extensionSupportEnabled = value;
      } else if (key === 'showBookmarksBar' && typeof value === 'boolean') {
        next.showBookmarksBar = value;
      } else if (key === 'highContrast' && typeof value === 'boolean') {
        next.highContrast = value;
      } else if (key === 'startupBehavior' && ['home', 'continue'].includes(value)) {
        next.startupBehavior = value;
      } else if (['swipeNavigationEnabled', 'swipeLegacyLineScroll', 'swipeMouseWheelNavigation', 'swipeShowPreview', 'animateHistoryNavigation'].includes(key) && typeof value === 'boolean') {
        // eslint-disable-next-line security/detect-object-injection -- Keys restricted to the supported settings or statistics fields.
        next[key] = value;
      } else if (key === 'swipeSensitivity' && ['low', 'normal', 'high'].includes(value)) {
        next.swipeSensitivity = value;
      } else if (key === 'downloadPath' && (value === null || (typeof value === 'string' && value.length > 0 && value.length <= 4096 && path.isAbsolute(value)))) {
        next.downloadPath = value;
      } else if (key === 'askDownloadLocation' && typeof value === 'boolean') {
        next.askDownloadLocation = value;
      } else {
        throw new TypeError(`Invalid browser setting: ${key}.`);
      }
    }
    this.state.settings = next;
  }

  // Apply one edit to the current list, even when another window changed it
  // while a dialog was open. Validate the complete new list before committing.
  editShortcut({ action, id, title, url, targetId }) {
    const shortcuts = [...this.state.startPage.shortcuts];
    if (action === 'add') {
      if (shortcuts.length >= 20) throw new Error('You can save up to 20 custom shortcuts.');
      shortcuts.push({ id: randomUUID(), title, url });
    } else {
      const index = shortcuts.findIndex(item => item.id === id);
      if (index < 0) throw new Error('That shortcut is no longer available.');
      if (action === 'edit') shortcuts.splice(index, 1, { id, title, url });
      else if (action === 'remove') shortcuts.splice(index, 1);
      else if (action === 'move') {
        const target = shortcuts.findIndex(item => item.id === targetId);
        if (target < 0) throw new Error('The destination shortcut is no longer available.');
        shortcuts.splice(target, 0, ...shortcuts.splice(index, 1));
      } else throw new Error('Unknown shortcut action.');
    }
    this.updateStartPage({ shortcuts });
  }

  updateStartPage(patch) {
    if (!isRecord(patch)) throw new TypeError('Start page update must be an object.');
    const next = { ...this.state.startPage, ...patch };
    if (Object.hasOwn(patch, 'wallpaper') && !Object.hasOwn(patch, 'rotateWallpapers')) next.rotateWallpapers = false;
    this.state.startPage = parseStartPage(next);
  }

  recordDownload(entry) {
    if (
      !isRecord(entry)
      || typeof entry.url !== 'string'
      || !isAllowedDownloadUrl(entry.url)
      || typeof entry.filename !== 'string'
      || !entry.filename.trim()
    ) {
      return null;
    }
    const mimeType = typeof entry.mimeType === 'string' ? entry.mimeType.slice(0, 200) : '';
    const record = {
      id: typeof entry.id === 'string' && entry.id ? entry.id.slice(0, 80) : randomUUID(),
      filename: entry.filename.trim().slice(0, 500),
      url: normalizeDownloadUrl(entry.url, mimeType),
      savePath: typeof entry.savePath === 'string' ? entry.savePath.slice(0, 4096) : '',
      mimeType,
      totalBytes: Number.isSafeInteger(entry.totalBytes) && entry.totalBytes >= 0 ? entry.totalBytes : 0,
      receivedBytes: Number.isSafeInteger(entry.receivedBytes) && entry.receivedBytes >= 0 ? entry.receivedBytes : 0,
      state: DOWNLOAD_STATES.has(entry.state) ? entry.state : 'progressing',
      paused: Boolean(entry.paused),
      startTime: Number.isFinite(entry.startTime) ? entry.startTime : Date.now(),
      endTime: Number.isFinite(entry.endTime) ? entry.endTime : null,
    };
    this.state.downloads.unshift(record);
    this.state.downloads.length = Math.min(this.state.downloads.length, DOWNLOAD_LIMIT);
    return { ...record };
  }

  updateDownload(id, patch) {
    const entry = this.state.downloads.find((item) => item.id === id);
    if (!entry || !isRecord(patch)) return null;
    if (typeof patch.filename === 'string' && patch.filename.trim()) entry.filename = patch.filename.trim().slice(0, 500);
    if (typeof patch.savePath === 'string') entry.savePath = patch.savePath.slice(0, 4096);
    if (typeof patch.mimeType === 'string') entry.mimeType = patch.mimeType.slice(0, 200);
    if (Number.isSafeInteger(patch.totalBytes) && patch.totalBytes >= 0) entry.totalBytes = patch.totalBytes;
    if (Number.isSafeInteger(patch.receivedBytes) && patch.receivedBytes >= 0) entry.receivedBytes = patch.receivedBytes;
    if (DOWNLOAD_STATES.has(patch.state)) entry.state = patch.state;
    if (typeof patch.paused === 'boolean') entry.paused = patch.paused;
    if (patch.endTime === null || Number.isFinite(patch.endTime)) entry.endTime = patch.endTime;
    return { ...entry };
  }

  removeDownload(id) {
    const previousLength = this.state.downloads.length;
    this.state.downloads = this.state.downloads.filter((entry) => entry.id !== id);
    return this.state.downloads.length !== previousLength;
  }

  clearCompletedDownloads(activeDownloads) {
    const previousLength = this.state.downloads.length;
    this.state.downloads = this.state.downloads.filter((entry) =>
      entry.state === 'progressing' || activeDownloads?.has(entry.id));
    return previousLength - this.state.downloads.length;
  }

  clearHistory() {
    this.state.history = [];
  }

  clearHistorySince(cutoff) {
    if (!Number.isFinite(cutoff)) throw new TypeError('History cutoff must be a timestamp.');
    const previousLength = this.state.history.length;
    this.state.history = this.state.history.filter((entry) => {
      if (entry.visitedAt < cutoff) return true;
      const kept = (entry.previousVisits || []).filter(time => time < cutoff);
      if (!kept.length) return false;
      entry.visits -= entry.previousVisits.length + 1 - kept.length;
      entry.visitedAt = kept.pop();
      entry.previousVisits = kept;
      entry.title = entry.url.slice(0, ENTRY_TITLE_MAX_LENGTH);
      delete entry.favicon;
      return true;
    }).sort((a, b) => b.visitedAt - a.visitedAt);
    return previousLength - this.state.history.length;
  }

  addExtension(extension) {
    if (
      !isRecord(extension)
      || typeof extension.path !== 'string'
      || !path.isAbsolute(extension.path)
      || typeof extension.name !== 'string'
      || extension.name.trim().length < 1
      || extension.name.length > 120
      || typeof extension.version !== 'string'
      || extension.version.length > 80
      || ![2, 3].includes(extension.manifestVersion)
      || !Array.isArray(extension.permissions)
      || !Array.isArray(extension.hostPermissions)
      || [...extension.permissions, ...extension.hostPermissions].some((permission) => typeof permission !== 'string' || permission.length > 300)
    ) {
      throw new TypeError('An extension must have an absolute folder path.');
    }
    if (this.state.extensions.some((entry) => entry.path.toLowerCase() === extension.path.toLowerCase())) {
      throw new Error('That extension folder is already installed.');
    }
    const entry = {
      key: randomUUID(),
      path: extension.path,
      name: extension.name,
      version: extension.version,
      manifestVersion: extension.manifestVersion,
      permissions: [...extension.permissions],
      hostPermissions: [...extension.hostPermissions],
      enabled: true,
      electronId: typeof extension.electronId === 'string' ? extension.electronId : null,
    };
    this.state.extensions.push(entry);
    return { ...entry, permissions: [...entry.permissions], hostPermissions: [...entry.hostPermissions] };
  }

  updateExtension(key, patch) {
    const extension = this.state.extensions.find((entry) => entry.key === key);
    if (!extension || !isRecord(patch)) return false;
    if (typeof patch.enabled === 'boolean') extension.enabled = patch.enabled;
    if (patch.electronId === null || typeof patch.electronId === 'string') extension.electronId = patch.electronId;
    return true;
  }

  removeExtension(key) {
    const previousLength = this.state.extensions.length;
    this.state.extensions = this.state.extensions.filter((entry) => entry.key !== key);
    return this.state.extensions.length !== previousLength;
  }

  bookmarkTabs(entries) {
    const original = this.state.bookmarks;
    this.state.bookmarks = [...original];
    try {
      for (const { url, title } of entries) this.addBookmark(url, title);
    } catch (error) {
      this.state.bookmarks = original;
      throw error;
    }
  }

  addBookmark(url, title, options = {}) {
    url = getNormalizedBookmarkUrl(url);
    if (!isAllowedNavigation(url) || url.length > 4096) return false;
    if (this.state.bookmarks.some((entry) => entry.url === url)) return false;
    if (this.state.bookmarks.length >= BOOKMARK_LIMIT) throw new Error(`The bookmark limit of ${BOOKMARK_LIMIT} has been reached.`);
    this.state.bookmarks.unshift({
      id: randomUUID(),
      title: entryTitle(title, url),
      url,
      folder: sanitizeBookmarkFolder(options?.folder),
      favicon: sanitizeBookmarkFavicon(options?.favicon),
      createdAt: Date.now(),
    });
    return true;
  }

  setLastSession(items, activeIndex = 0, resumeAfterUpdateFrom) {
    if (!Array.isArray(items) || items.length > 20 || !Number.isInteger(activeIndex)) {
      throw new TypeError('Saved session information is invalid.');
    }
    const tabs = [];
    let retainedIndex = activeIndex;
    for (const [index, item] of items.entries()) {
      if (index === activeIndex) retainedIndex = tabs.length;
      if (typeof item === 'string') {
        if (isAllowedNavigation(item) && item.length <= 4096) {
          tabs.push({ url: item });
        }
        continue;
      }
      if (!isRecord(item)) continue;
      if (Array.isArray(item.entries) && item.entries.length > 0) {
        const validEntries = [];
        const originalCursor = Number.isInteger(item.cursor) ? item.cursor : item.entries.length - 1;
        let retainedCursor = 0;
        for (const [position, e] of item.entries.entries()) {
          if (!isRecord(e)) continue;
          if (e.kind === 'internal' && e.page === 'home') {
            validEntries.push({
              kind: 'internal',
              page: 'home',
              url: '',
              title: typeof e.title === 'string' ? e.title.slice(0, 500) : 'New tab',
            });
          } else if (e.kind === 'web' && typeof e.url === 'string' && e.url.length <= 4096 && isAllowedNavigation(e.url)) {
            validEntries.push({
              kind: 'web',
              url: e.url,
              title: typeof e.title === 'string' ? e.title.slice(0, 500) : e.url,
            });
          }
          if (position <= originalCursor) retainedCursor = Math.max(0, validEntries.length - 1);
        }
        if (validEntries.length > 0) {
          // Keep the current page inside the saved window, including when the user went Back.
          const start = Math.max(0, Math.min(validEntries.length - 50, retainedCursor - 25));
          const cleanEntries = validEntries.slice(start, start + 50);
          const cursor = retainedCursor - start;
          let webIndex = 0;
          for (const entry of cleanEntries) {
            if (entry.kind === 'web') entry.wcIndex = webIndex++;
          }
          const active = cleanEntries.at(cursor);
          tabs.push({
            ...readTabOrganization(item),
            url: active.kind === 'web' ? active.url : '',
            title: typeof item.title === 'string' ? item.title.slice(0, 500) : active.title,
            cursor,
            entries: cleanEntries,
          });
        }
        continue;
      }
      if (typeof item.url === 'string' && item.url.length <= 4096 && isAllowedNavigation(item.url)) {
        tabs.push({ url: item.url, ...readTabOrganization(item) });
      }
    }
    this.state.lastSession = {
      tabs,
      activeIndex: tabs.length ? Math.min(Math.max(0, retainedIndex), tabs.length - 1) : 0,
      resumeAfterUpdateFrom,
    };
  }

  async save() {
    await this.ensureEncryptionAvailable('Browser data could not be saved because device encryption is unavailable.');

    const snapshot = this.snapshot();
    const tempPath = `${this.filePath}.${randomUUID()}.tmp`;
    const nextWrite = this.writeQueue.catch(() => {}).then(async () => {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Profile path supplied by the desktop process.
      await fs.mkdir(path.dirname(this.filePath), { recursive: true });
      const json = JSON.stringify(snapshot);
      const encrypted = typeof this.encryption.encryptStringAsync === 'function'
        ? await this.encryption.encryptStringAsync(json)
        : this.encryption.encryptString(json);
      const contents = `${ENCRYPTED_FILE_HEADER}${encrypted.toString('base64')}`;
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Profile path supplied by the desktop process.
      await fs.writeFile(tempPath, contents, { encoding: 'utf8', mode: 0o600 });
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Profile path supplied by the desktop process.
      await fs.rename(tempPath, this.filePath);
    });
    this.writeQueue = nextWrite;
    try {
      await nextWrite;
    } catch (error) {
      await fs.rm(tempPath, { force: true }).catch((cleanupError) => {
        console.error('Unable to clean up temporary browser data:', cleanupError);
      });
      throw error;
    }
  }
}

function parseState(text) {
  let saved;
  try {
    saved = JSON.parse(text);
  } catch (error) {
    throw new Error('Browser data could not be parsed.', { cause: error });
  }
  if (!isRecord(saved)) {
    throw new TypeError('Browser data must be an object.');
  }
  if (!isRecord(saved.settings)) {
    throw new TypeError('Saved browser settings are invalid.');
  }
  const accent = saved.settings.accent ?? '#496fe8';
  const accentMode = saved.settings.accentMode ?? (accent.toLowerCase() === '#496fe8' ? 'theme' : 'custom');
  const density = saved.settings.density ?? 'comfortable';
  const roundness = saved.settings.roundness ?? 'default';
  const reduceEffects = saved.settings.reduceEffects ?? false;
  const ambient = saved.settings.ambient ?? true;
  const adaptiveTheme = saved.settings.adaptiveTheme ?? true;
  const shieldsEnabled = saved.settings.shieldsEnabled ?? true;
  const shieldsMode = SHIELDS_MODES.has(saved.settings.shieldsMode)
    ? saved.settings.shieldsMode
    : (shieldsEnabled ? 'standard' : 'off');
  const adsBlocking = saved.settings.adsBlocking ?? true;
  const trackersBlocking = saved.settings.trackersBlocking ?? true;
  const cosmeticFiltering = saved.settings.cosmeticFiltering ?? true;
  const blockPrefetch = saved.settings.blockPrefetch ?? true;
  const webrtcPolicy = WEBRTC_POLICIES.has(saved.settings.webrtcPolicy)
    ? saved.settings.webrtcPolicy
    : 'default_public_interface_only';
  const dnsMode = DNS_MODES.has(saved.settings.dnsMode) ? saved.settings.dnsMode : 'automatic';
  const dnsProvider = Object.hasOwn(DNS_PROVIDERS, saved.settings.dnsProvider) ? saved.settings.dnsProvider : 'cloudflare';
  const customDnsTemplate = saved.settings.customDnsTemplate ?? null;
  const alignLocaleHeaders = saved.settings.alignLocaleHeaders ?? true;
  const autoUpdateApp = saved.settings.autoUpdateApp ?? true;
  const siteOverrides = sanitizeSiteOverrides(saved.settings.siteOverrides ?? {});
  const cookiePolicy = COOKIE_POLICIES.has(saved.settings.cookiePolicy) ? saved.settings.cookiePolicy : 'block_third_party';
  const forgetSitesOnClose = saved.settings.forgetSitesOnClose ?? false;
  const httpsMode = ['standard', 'strict'].includes(saved.settings.httpsMode) ? saved.settings.httpsMode : 'standard';
  const deAmpEnabled = saved.settings.deAmpEnabled ?? true;
  const bounceProtectionEnabled = saved.settings.bounceProtectionEnabled ?? true;
  const gpcEnabled = saved.settings.gpcEnabled ?? true;
  const dntEnabled = saved.settings.dntEnabled ?? false;
  const referrerPolicy = REFERRER_POLICIES.has(saved.settings.referrerPolicy) ? saved.settings.referrerPolicy : 'trim_cross_origin';
  const blockScripts = saved.settings.blockScripts ?? false;
  const blockCookieBanners = saved.settings.blockCookieBanners ?? null;
  const allowGoogleLogin = saved.settings.allowGoogleLogin ?? false;
  const allowFacebookEmbeds = saved.settings.allowFacebookEmbeds ?? false;
  const allowTwitterEmbeds = saved.settings.allowTwitterEmbeds ?? false;
  const allowLinkedinEmbeds = saved.settings.allowLinkedinEmbeds ?? false;
  const youtubeAdBlocking = saved.settings.youtubeAdBlocking ?? true;
  const fingerprintProtection = FINGERPRINT_MODES.has(saved.settings.fingerprintProtection)
    ? saved.settings.fingerprintProtection
    : 'standard';
  const malwareProtection = saved.settings.malwareProtection ?? true;
  const blockAutoplay = saved.settings.blockAutoplay ?? true;
  const clearHistoryOnExit = saved.settings.clearHistoryOnExit ?? false;
  const clearCookiesOnExit = saved.settings.clearCookiesOnExit ?? false;
  const clearCacheOnExit = saved.settings.clearCacheOnExit ?? false;
  const persistentHttpCache = saved.settings.persistentHttpCache ?? true;
  const speculativePreconnect = saved.settings.speculativePreconnect ?? true;
  const listUpdatesEnabled = saved.settings.listUpdatesEnabled ?? false;
  const enabledOptionalLists = Array.isArray(saved.settings.enabledOptionalLists)
    ? [...new Set(saved.settings.enabledOptionalLists.filter((v) => typeof v === 'string'))]
    : [];
  const customFilterLists = Array.isArray(saved.settings.customFilterLists)
    ? [...new Set(saved.settings.customFilterLists.filter((v) => isValidHttpsListUrl(v)))]
    : [];
  const customFilterRules = validateCustomFilterLines(saved.settings.customFilterRules ?? []).valid;
  const listMirrorUrl = saved.settings.listMirrorUrl && isValidHttpsListUrl(saved.settings.listMirrorUrl)
    ? saved.settings.listMirrorUrl.trim()
    : null;
  const privacySchemaVersion = Number.isInteger(saved.settings.privacySchemaVersion)
    ? saved.settings.privacySchemaVersion
    : PRIVACY_SCHEMA_VERSION;
  const shieldExceptions = normalizeShieldExceptions(saved.settings.shieldExceptions ?? []);
  const httpsFirst = saved.settings.httpsFirst ?? true;
  const urlCleaning = saved.settings.urlCleaning ?? true;
  const customBlockedHosts = normalizeCustomBlockedHosts(saved.settings.customBlockedHosts ?? []);
  const shieldsStats = { ...defaultState().shieldsStats, ...(saved.shieldsStats ?? {}) };
  const startPage = parseStartPage(saved.startPage);
  const profileName = saved.settings.profileName ?? 'Personal';
  const reduceMotion = saved.settings.reduceMotion ?? false;
  const extensionSupportEnabled = saved.settings.extensionSupportEnabled ?? false;
  const extensions = saved.extensions ?? [];
  const showBookmarksBar = saved.settings.showBookmarksBar ?? true;
  const highContrast = saved.settings.highContrast ?? false;
  const startupBehavior = saved.settings.startupBehavior ?? 'home';
  const downloadPath = saved.settings.downloadPath ?? null;
  const askDownloadLocation = saved.settings.askDownloadLocation ?? false;
  const swipeNavigationEnabled = saved.settings.swipeNavigationEnabled ?? true;
  const swipeLegacyLineScroll = saved.settings.swipeLegacyLineScroll ?? false;
  const swipeMouseWheelNavigation = saved.settings.swipeMouseWheelNavigation ?? false;
  const swipeSensitivity = saved.settings.swipeSensitivity ?? 'normal';
  const swipeShowPreview = saved.settings.swipeShowPreview ?? true;
  const animateHistoryNavigation = saved.settings.animateHistoryNavigation ?? true;
  const downloads = validateDownloads(saved.downloads ?? []);
  const lastSession = saved.lastSession ?? { tabs: [], activeIndex: 0 };
  validateEntries(saved.history, 'history');
  validateEntries(saved.bookmarks, 'bookmarks');
  if (
    !SEARCH_ENGINES.has(saved.settings.searchEngine)
    || !THEMES.has(saved.settings.theme)
    || typeof accent !== 'string'
    || !/^#[0-9a-fA-F]{6}$/.test(accent)
    || !['theme', 'custom', 'wallpaper'].includes(accentMode)
    || !['comfortable', 'compact'].includes(density)
    || !['sharp', 'default', 'round'].includes(roundness)
    || typeof reduceEffects !== 'boolean'
    || typeof shieldsEnabled !== 'boolean'
    || typeof adsBlocking !== 'boolean'
    || typeof trackersBlocking !== 'boolean'
    || typeof cosmeticFiltering !== 'boolean'
    || typeof blockPrefetch !== 'boolean'
    || typeof alignLocaleHeaders !== 'boolean'
    || typeof autoUpdateApp !== 'boolean'
    || typeof forgetSitesOnClose !== 'boolean'
    || typeof deAmpEnabled !== 'boolean'
    || typeof bounceProtectionEnabled !== 'boolean'
    || typeof gpcEnabled !== 'boolean'
    || typeof dntEnabled !== 'boolean'
    || typeof blockScripts !== 'boolean'
    || (blockCookieBanners !== null && typeof blockCookieBanners !== 'boolean')
    || typeof allowGoogleLogin !== 'boolean'
    || typeof allowFacebookEmbeds !== 'boolean'
    || typeof allowTwitterEmbeds !== 'boolean'
    || typeof allowLinkedinEmbeds !== 'boolean'
    || typeof swipeNavigationEnabled !== 'boolean'
    || typeof swipeLegacyLineScroll !== 'boolean'
    || typeof swipeMouseWheelNavigation !== 'boolean'
    || !['low', 'normal', 'high'].includes(swipeSensitivity)
    || typeof swipeShowPreview !== 'boolean'
    || typeof animateHistoryNavigation !== 'boolean'
    || typeof youtubeAdBlocking !== 'boolean'
    || typeof malwareProtection !== 'boolean'
    || typeof blockAutoplay !== 'boolean'
    || typeof clearHistoryOnExit !== 'boolean'
    || typeof clearCookiesOnExit !== 'boolean'
    || typeof clearCacheOnExit !== 'boolean'
    || typeof persistentHttpCache !== 'boolean'
    || typeof speculativePreconnect !== 'boolean'
    || typeof listUpdatesEnabled !== 'boolean'
    || !isValidHttpsDnsTemplate(customDnsTemplate)
    || typeof httpsFirst !== 'boolean'
    || typeof urlCleaning !== 'boolean'
    || typeof ambient !== 'boolean'
    || typeof adaptiveTheme !== 'boolean'
    || typeof profileName !== 'string'
    || profileName.length > 40
    || typeof reduceMotion !== 'boolean'
    || typeof extensionSupportEnabled !== 'boolean'
    || typeof showBookmarksBar !== 'boolean'
    || typeof highContrast !== 'boolean'
    || !['home', 'continue'].includes(startupBehavior)
    || (downloadPath !== null && (typeof downloadPath !== 'string' || downloadPath.length < 1 || downloadPath.length > 4096 || !path.isAbsolute(downloadPath)))
    || typeof askDownloadLocation !== 'boolean'
    || !Array.isArray(extensions)
    || extensions.length > 100
    || extensions.some((extension) => (
      !isRecord(extension)
      || typeof extension.key !== 'string'
      || extension.key.length > 80
      || typeof extension.path !== 'string'
      || extension.path.length > 4096
      || !path.isAbsolute(extension.path)
      || typeof extension.name !== 'string'
      || extension.name.length < 1
      || extension.name.length > 120
      || typeof extension.version !== 'string'
      || extension.version.length > 80
      || ![2, 3].includes(extension.manifestVersion)
      || !Array.isArray(extension.permissions)
      || extension.permissions.length > 100
      || extension.permissions.some((permission) => typeof permission !== 'string' || permission.length > 300)
      || !Array.isArray(extension.hostPermissions)
      || extension.hostPermissions.length > 100
      || extension.hostPermissions.some((permission) => typeof permission !== 'string' || permission.length > 300)
      || typeof extension.enabled !== 'boolean'
      || (extension.electronId !== null && typeof extension.electronId !== 'string')
    ))
    || !isRecord(lastSession)
    || !Array.isArray(lastSession.tabs)
    || lastSession.tabs.length > 20
    || !Number.isInteger(lastSession.activeIndex)
    || lastSession.activeIndex < 0
    || (lastSession.tabs.length > 0 && lastSession.activeIndex >= lastSession.tabs.length)
    || lastSession.tabs.some((tab) => {
      if (!isRecord(tab) || typeof tab.url !== 'string' || tab.url.length > 4096) return true;
      if (Array.isArray(tab.entries)) {
        if (tab.entries.length < 1 || tab.entries.length > 50) return true;
        if (!Number.isInteger(tab.cursor) || tab.cursor < 0 || tab.cursor >= tab.entries.length) return true;
        const badEntry = tab.entries.some((e) => (
          !isRecord(e)
          || !['internal', 'web'].includes(e.kind)
          || (e.kind === 'internal' && e.page !== 'home')
          || (e.kind === 'web' && (typeof e.url !== 'string' || e.url.length > 4096 || !isAllowedNavigation(e.url)))
        ));
        if (badEntry) return true;
        return tab.url !== '' && !isAllowedNavigation(tab.url);
      }
      return !isAllowedNavigation(tab.url);
    })
    || !isRecord(shieldsStats)
    // eslint-disable-next-line security/detect-object-injection -- Keys restricted to the supported settings or statistics fields.
    || ['ads', 'trackers', 'custom'].some((key) => !Number.isSafeInteger(shieldsStats[key]) || shieldsStats[key] < 0)
    || !Array.isArray(shieldsStats.daily)
    || shieldsStats.daily.length > 7
    || shieldsStats.daily.some((day) => (
      !isRecord(day)
      || typeof day.date !== 'string'
      || !/^\d{4}-\d{2}-\d{2}$/.test(day.date)
      || !Number.isFinite(Date.parse(`${day.date}T00:00:00.000Z`))
      || new Date(`${day.date}T00:00:00.000Z`).toISOString().slice(0, 10) !== day.date
      // eslint-disable-next-line security/detect-object-injection -- Keys restricted to the supported settings or statistics fields.
      || ['ads', 'trackers', 'custom'].some((key) => !Number.isSafeInteger(day[key]) || day[key] < 0)
    ))
    || new Set(shieldsStats.daily.map((day) => day.date)).size !== shieldsStats.daily.length
  ) {
    throw new TypeError('Saved browser settings are invalid.');
  }

  let historyIcons = 0;
  const history = saved.history.slice(0, HISTORY_LIMIT).map(({ favicon, ...entry }) => {
    if (entry.visits > 1 && Array.isArray(entry.previousVisits)) {
      entry.previousVisits = entry.previousVisits.filter(Number.isFinite).slice(1 - entry.visits);
    } else {
      delete entry.previousVisits;
    }
    entry.title = entry.title.slice(0, ENTRY_TITLE_MAX_LENGTH);
    const safeFavicon = sanitizeBookmarkFavicon(favicon);
    if (safeFavicon && historyIcons < HISTORY_FAVICON_LIMIT) {
      entry.favicon = safeFavicon;
      historyIcons += 1;
    }
    return entry;
  });

  return {
    history,
    sound: normalizeSound(saved.sound),
    bookmarks: saved.bookmarks.slice(0, BOOKMARK_LIMIT).map((entry) => ({
      ...entry,
      url: getNormalizedBookmarkUrl(entry.url).length <= 4096 ? getNormalizedBookmarkUrl(entry.url) : entry.url,
      title: entry.title.slice(0, ENTRY_TITLE_MAX_LENGTH),
      folder: sanitizeBookmarkFolder(entry.folder),
      favicon: sanitizeBookmarkFavicon(entry.favicon),
    })),
    downloads,
    settings: {
      searchEngine: saved.settings.searchEngine,
      profileName,
      theme: saved.settings.theme,
      accent: accent.toLowerCase(),
      accentMode,
      density,
      roundness,
      reduceEffects,
      ambient,
      adaptiveTheme,
      shieldsEnabled,
      shieldsMode,
      adsBlocking,
      trackersBlocking,
      cosmeticFiltering,
      blockPrefetch,
      webrtcPolicy,
      dnsMode,
      dnsProvider,
      customDnsTemplate: customDnsTemplate ? customDnsTemplate.trim() : null,
      alignLocaleHeaders,
      autoUpdateApp,
      macGlass: ['clear', 'solid'].includes(saved.settings.macGlass) ? saved.settings.macGlass : 'balanced',
      cookiePolicy,
      forgetSitesOnClose,
      httpsMode,
      deAmpEnabled,
      bounceProtectionEnabled,
      gpcEnabled,
      dntEnabled,
      referrerPolicy,
      blockScripts,
      blockCookieBanners,
      allowGoogleLogin,
      allowFacebookEmbeds,
      allowTwitterEmbeds,
      allowLinkedinEmbeds,
      youtubeAdBlocking,
      fingerprintProtection,
      malwareProtection,
      blockAutoplay,
      clearHistoryOnExit,
      clearCookiesOnExit,
      clearCacheOnExit,
      persistentHttpCache,
      speculativePreconnect,
      listUpdatesEnabled,
      enabledOptionalLists,
      customFilterLists,
      customFilterRules,
      listMirrorUrl,
      shieldExceptions,
      siteOverrides,
      privacySchemaVersion,
      httpsFirst,
      urlCleaning,
      customBlockedHosts,
      reduceMotion,
      extensionSupportEnabled,
      showBookmarksBar,
      highContrast,
      startupBehavior,
      downloadPath,
      askDownloadLocation,
      swipeNavigationEnabled,
      swipeLegacyLineScroll,
      swipeMouseWheelNavigation,
      swipeSensitivity,
      swipeShowPreview,
      animateHistoryNavigation,
    },
    extensions: extensions.map((extension) => ({
      ...extension,
      permissions: [...extension.permissions],
      hostPermissions: [...extension.hostPermissions],
    })),
    lastSession: {
      tabs: lastSession.tabs.map(({ pinned, group, ...tab }) => ({ ...tab, ...readTabOrganization({ pinned, group }) })),
      activeIndex: lastSession.activeIndex,
      resumeAfterUpdateFrom: typeof lastSession.resumeAfterUpdateFrom === 'string'
        && /^\d+\.\d+\.\d+$|^\d+\.\d+\.\d+-[0-9A-Za-z.+-]+$/.test(lastSession.resumeAfterUpdateFrom)
        ? lastSession.resumeAfterUpdateFrom : undefined,
    },
    shieldsStats: {
      ads: shieldsStats.ads,
      trackers: shieldsStats.trackers,
      custom: shieldsStats.custom,
      daily: shieldsStats.daily.map((day) => ({ ...day })),
    },
    startPage,
  };
}

function migrateLegacyProfileData(userDataPath, legacyDir) {
  if (!userDataPath || !legacyDir) return false;
  if (path.resolve(legacyDir) === path.resolve(userDataPath)) return false;

  const legacyEnc = path.join(legacyDir, 'browser-data.enc');
  const legacyLocalState = path.join(legacyDir, 'Local State');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Profile path supplied by the desktop process.
  if (!fsSync.existsSync(legacyEnc)) return false;

  const targetEnc = path.join(userDataPath, 'browser-data.enc');
  const targetJson = path.join(userDataPath, 'browser-data.json');
  const targetLocalState = path.join(userDataPath, 'Local State');

  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Profile path supplied by the desktop process.
  if (!fsSync.existsSync(targetEnc) && !fsSync.existsSync(targetJson)) {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Profile path supplied by the desktop process.
    fsSync.mkdirSync(userDataPath, { recursive: true });
    fsSync.copyFileSync(legacyEnc, targetEnc);
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Profile path supplied by the desktop process.
    if (fsSync.existsSync(legacyLocalState)) {
      fsSync.copyFileSync(legacyLocalState, targetLocalState);
    }
    return true;
  }

  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Profile path supplied by the desktop process.
  if (fsSync.existsSync(targetEnc) && fsSync.existsSync(legacyLocalState)) {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Profile path supplied by the desktop process.
    const legacyEncBytes = fsSync.readFileSync(legacyEnc);
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Profile path supplied by the desktop process.
    const targetEncBytes = fsSync.readFileSync(targetEnc);
    if (legacyEncBytes.equals(targetEncBytes)) {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Profile path supplied by the desktop process.
      const legacyStateBytes = fsSync.readFileSync(legacyLocalState);
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Profile path supplied by the desktop process.
      const targetStateExists = fsSync.existsSync(targetLocalState);
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Profile path supplied by the desktop process.
      if (!targetStateExists || !fsSync.readFileSync(targetLocalState).equals(legacyStateBytes)) {
        fsSync.copyFileSync(legacyLocalState, targetLocalState);
        return true;
      }
    }
  }

  return false;
}

module.exports = { BrowserStore, migrateLegacyProfileData, BOOKMARK_LIMIT };
