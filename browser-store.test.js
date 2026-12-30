const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { BrowserStore, migrateLegacyProfileData } = require('./browser-store');

function makeEncryption() {
  return {
    isEncryptionAvailable: () => true,
    encryptString: (value) => Buffer.from(`encrypted:${Buffer.from(value).toString('base64')}`),
    decryptString: (value) => Buffer.from(value.toString().slice('encrypted:'.length), 'base64').toString(),
  };
}

test('session filtering preserves the active tab, page and WebView history indices', async (context) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'dino-session-'));
  context.after(() => fs.rm(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'browser-data.enc');
  const store = new BrowserStore(file, makeEncryption());
  const entries = Array.from({ length: 66 }, (_, index) => ({
    kind: 'web', url: 'https://example.org/' + index, wcIndex: index,
  }));
  entries[41] = { kind: 'internal', page: 'settings' };
  entries[42] = { kind: 'internal', page: 'home' };
  store.setLastSession(['', { entries, cursor: 61 }, 'https://other.example/'], 1);
  await store.save();
  const { lastSession } = await new BrowserStore(file, makeEncryption()).load();
  assert.equal(lastSession.activeIndex, 0);
  const tab = lastSession.tabs[0];
  assert.equal(tab.entries.length, 50);
  assert.equal(tab.entries[tab.cursor].url, 'https://example.org/61');
  assert.equal(tab.url, 'https://example.org/61');
  assert.equal(tab.entries.at(-1).url, 'https://example.org/65');
  const pages = tab.entries.filter((entry) => entry.kind === 'web');
  assert.deepEqual(pages.map((entry) => entry.wcIndex), pages.map((_, index) => index));
});

test('changing a snapshot does not mutate the stored session or filter settings', () => {
  const store = new BrowserStore('unused', makeEncryption());
  store.setLastSession([{ entries: [{ kind: 'web', url: 'https://example.org/' }] }]);
  const snapshot = store.snapshot();
  snapshot.lastSession.tabs[0].entries[0].url = 'https://changed.example/';
  snapshot.settings.customFilterRules.push('example');
  snapshot.settings.enabledOptionalLists.push('extra');
  assert.equal(store.snapshot().lastSession.tabs[0].entries[0].url, 'https://example.org/');
  assert.deepEqual(store.snapshot().settings.customFilterRules, []);
  assert.deepEqual(store.snapshot().settings.enabledOptionalLists, []);
});

test('clearing finished downloads leaves live transfers alone during an interruption', () => {
  const store = new BrowserStore('unused', makeEncryption());
  store.recordDownload({ id: 'live', filename: 'test.txt', url: 'https://example.org/test.txt', state: 'interrupted' });
  store.recordDownload({ id: 'done', filename: 'old.txt', url: 'https://example.org/old.txt', state: 'interrupted' });
  assert.equal(store.clearCompletedDownloads(new Map([['live', {}]])), 1);
  assert.deepEqual(store.snapshot().downloads.map((entry) => entry.id), ['live']);
});

test('persists settings, history, and bookmarks across loads', async (context) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'chromium-browser-'));
  context.after(() => fs.rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, 'browser-data.enc');

  const encryption = makeEncryption();
  const store = new BrowserStore(filePath, encryption);
  await store.load();
  store.recordVisit('https://example.com/', 'Example', 100);
  store.toggleBookmark('https://example.com/', 'Example');
  store.updateSettings({ searchEngine: 'duckduckgo', ambient: false });
  await store.save();
  store.recordVisit('https://example.com/', 'Updated example', 200);
  await store.save();

  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  const savedText = await fs.readFile(filePath, 'utf8');
  assert.equal(savedText.includes('example.com'), false);

  const loaded = new BrowserStore(filePath, encryption);
  const state = await loaded.load();
  assert.equal(state.history[0].url, 'https://example.com/');
  assert.equal(state.history[0].title, 'Updated example');
  assert.equal(state.history[0].visits, 2);
  assert.equal(state.bookmarks[0].title, 'Example');
  assert.equal(state.settings.searchEngine, 'duckduckgo');
  assert.equal(state.settings.ambient, false);
});

test('loads titles generated from a long URL by current and previous versions', async (context) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'dino-bookmark-title-'));
  context.after(() => fs.rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, 'browser-data.enc');
  const encryption = makeEncryption();
  const store = new BrowserStore(filePath, encryption);
  const url = 'https://example.com/?q=' + 'a'.repeat(700);
  store.recordVisit(url, '');
  assert.equal(store.importBookmarks([{ title: '', url }]), 1);
  await store.save();
  const current = await new BrowserStore(filePath, encryption).load();
  assert.equal(current.history[0].title, url.slice(0, 500));
  assert.equal(current.bookmarks[0].title, url.slice(0, 500));

  // Simulate the already saved form emitted by previous versions.
  current.bookmarks[0].title = url;
  current.history[0].title = url;
  const encrypted = encryption.encryptString(JSON.stringify(current));
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  await fs.writeFile(filePath, 'ChromiumBrowserEncrypted:v1\n' + encrypted.toString('base64'));
  const recovered = await new BrowserStore(filePath, encryption).load();
  assert.deepEqual(recovered.bookmarks.map(({ title, url }) => ({ title, url })), [{ title: url.slice(0, 500), url }]);
  assert.equal(recovered.history[0].title, url.slice(0, 500));
});

test('keeps a bounded set of shortcut favicons with encrypted history', async (context) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'dino-history-favicons-'));
  context.after(() => fs.rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, 'browser-data.enc');
  const encryption = makeEncryption();
  const store = new BrowserStore(filePath, encryption);
  const favicon = 'data:image/png;base64,aWNvbg==';

  for (let index = 0; index < 41; index += 1) {
    const url = `https://site-${index}.example/`;
    store.recordVisit(url, String(index), index + 1);
    assert.equal(store.updateHistoryFavicon(url, favicon), true);
  }
  assert.equal(store.updateHistoryFavicon('https://site-40.example/', 'https://example.com/icon.png'), false);
  await store.save();

  const reloaded = new BrowserStore(filePath, encryption);
  const { history } = await reloaded.load();
  assert.equal(history[0].favicon, favicon);
  assert.equal(history.at(-1).favicon, undefined);
  assert.equal(history.filter((entry) => entry.favicon).length, 40);
  reloaded.clearHistory();
  assert.deepEqual(reloaded.snapshot().history, []);
});

test('migrates plaintext browser data to encryption before removing the old file', async (context) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'chromium-browser-migration-'));
  context.after(() => fs.rm(directory, { recursive: true, force: true }));
  const encryptedPath = path.join(directory, 'browser-data.enc');
  const legacyPath = path.join(directory, 'browser-data.json');
  const oldStore = new BrowserStore(path.join(directory, 'unused.enc'), makeEncryption());
  oldStore.recordVisit('https://example.com/', 'Example', 100);
  oldStore.toggleBookmark('https://example.com/', 'Example');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  await fs.writeFile(legacyPath, JSON.stringify(oldStore.snapshot()), 'utf8');

  const migrated = new BrowserStore(encryptedPath, makeEncryption(), legacyPath);
  const state = await migrated.load();

  assert.equal(state.history[0].url, 'https://example.com/');
  assert.equal(state.bookmarks[0].url, 'https://example.com/');
  await assert.rejects(fs.access(legacyPath), { code: 'ENOENT' });
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  assert.equal((await fs.readFile(encryptedPath, 'utf8')).includes('example.com'), false);
});

test('preserves legacy data if encryption fails during migration', async (context) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'chromium-browser-migration-failure-'));
  context.after(() => fs.rm(directory, { recursive: true, force: true }));
  const legacyPath = path.join(directory, 'browser-data.json');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  await fs.writeFile(legacyPath, JSON.stringify({
    history: [],
    bookmarks: [],
    settings: { searchEngine: 'google', theme: 'system', ambient: true },
  }), 'utf8');
  const encryption = {
    isEncryptionAvailable: () => true,
    encryptString: () => {
      throw new Error('Encryption failed.');
    },
  };
  const store = new BrowserStore(path.join(directory, 'browser-data.enc'), encryption, legacyPath);

  await assert.rejects(store.load(), /Encryption failed/);
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  assert.equal(await fs.readFile(legacyPath, 'utf8').then(Boolean), true);
});

test('fails closed when encryption is unavailable', async () => {
  const store = new BrowserStore(path.join(os.tmpdir(), 'unused-encrypted-data.enc'), {
    isEncryptionAvailable: () => false,
  });
  await assert.rejects(store.load(), /encryption is unavailable/);
  await assert.rejects(store.save(), /encryption is unavailable/);
});

test('supports async encryption availability checks without failing closed', async (context) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'chromium-browser-async-enc-'));
  context.after(() => fs.rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, 'browser-data.enc');

  const asyncEncryption = {
    isAsyncEncryptionAvailable: () => Promise.resolve(true),
    encryptStringAsync: (value) => Promise.resolve(Buffer.from(`encrypted:${Buffer.from(value).toString('base64')}`)),
    decryptStringAsync: (value) => Promise.resolve({
      result: Buffer.from(value.toString().slice('encrypted:'.length), 'base64').toString(),
      shouldReEncrypt: false,
    }),
  };
  const store = new BrowserStore(filePath, asyncEncryption);
  await store.load();
  store.recordVisit('https://example.com/', 'Async Example', 100);
  await store.save();

  const reloaded = new BrowserStore(filePath, asyncEncryption);
  const state = await reloaded.load();
  assert.equal(state.history[0].title, 'Async Example');

  const unavailableStore = new BrowserStore(path.join(os.tmpdir(), 'unused-async.enc'), {
    isAsyncEncryptionAvailable: () => Promise.resolve(false),
  });
  await assert.rejects(unavailableStore.load(), /encryption is unavailable/);
});

test('does not accept plaintext at the encrypted store path', async (context) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'chromium-browser-plaintext-'));
  context.after(() => fs.rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, 'browser-data.enc');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  await fs.writeFile(filePath, JSON.stringify({
    history: [],
    bookmarks: [],
    settings: { searchEngine: 'google', theme: 'system', ambient: true },
  }), 'utf8');

  await assert.rejects(new BrowserStore(filePath, makeEncryption()).load(), /not encrypted/);
});

test('updates duplicate visits and rejects unsafe bookmarks', () => {
  const store = new BrowserStore(path.join(os.tmpdir(), 'unused-browser-data.json'));
  store.recordVisit('https://example.com/', 'Old title', 100);
  store.recordVisit('https://example.com/', 'Updated title', 200);

  assert.equal(store.snapshot().history.length, 1);
  assert.equal(store.snapshot().history[0].title, 'Updated title');
  assert.equal(store.snapshot().history[0].visits, 2);
  assert.throws(() => store.toggleBookmark('javascript:alert(1)', 'Unsafe'), /HTTP and HTTPS/);
});

test('caps saved history to the most recent 1000 unique pages', () => {
  const store = new BrowserStore(path.join(os.tmpdir(), 'unused-history.json'));
  for (let index = 0; index < 1005; index += 1) {
    store.recordVisit(`https://example.com/${index}`, `Page ${index}`, index);
  }

  const history = store.snapshot().history;
  assert.equal(history.length, 1000);
  assert.equal(history[0].url, 'https://example.com/1004');
  assert.equal(history[history.length - 1].url, 'https://example.com/5');
});

test('rejects unsupported settings instead of persisting unsafe values', () => {
  const store = new BrowserStore(path.join(os.tmpdir(), 'unused-settings.json'));
  assert.throws(() => store.updateSettings({ theme: 'custom-url' }), /Invalid browser setting/);
  assert.equal(store.snapshot().settings.theme, 'night');
});

test('persists accent color and density while rejecting malformed values', async (context) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'chromium-browser-appearance-'));
  context.after(() => fs.rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, 'browser-data.enc');
  const encryption = makeEncryption();
  const store = new BrowserStore(filePath, encryption);
  await store.load();

  store.updateSettings({
    theme: 'aurora', accent: '#AABBCC', accentMode: 'custom', density: 'compact',
    roundness: 'round', reduceEffects: true,
  });
  await store.save();

  const loaded = await new BrowserStore(filePath, encryption).load();
  assert.equal(loaded.settings.accent, '#aabbcc');
  assert.equal(loaded.settings.theme, 'aurora');
  assert.equal(loaded.settings.accentMode, 'custom');
  assert.equal(loaded.settings.density, 'compact');
  assert.equal(loaded.settings.roundness, 'round');
  assert.equal(loaded.settings.reduceEffects, true);
  assert.throws(() => store.updateSettings({ accent: 'red' }), /Invalid browser setting/);
  assert.throws(() => store.updateSettings({ density: 'dense' }), /Invalid browser setting/);
  assert.throws(() => store.updateSettings({ theme: 'neon' }), /Invalid browser setting/);
  assert.throws(() => store.updateSettings({ roundness: 'wobbly' }), /Invalid browser setting/);
  store.updateSettings({ accentMode: 'wallpaper' });
  assert.equal(store.snapshot().settings.accentMode, 'wallpaper');
  assert.throws(() => store.updateSettings({ accentMode: 'remote-image' }), /Invalid browser setting/);
});

test('persists Shields controls and validates site exceptions', async (context) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'chromium-browser-shields-'));
  context.after(() => fs.rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, 'browser-data.enc');
  const encryption = makeEncryption();
  const store = new BrowserStore(filePath, encryption);
  await store.load();
  store.updateSettings({
    shieldsEnabled: false,
    shieldExceptions: ['Example.com', 'news.example.com', 'example.com'],
    httpsFirst: false,
    urlCleaning: false,
  });
  await store.save();

  const loaded = await new BrowserStore(filePath, encryption).load();
  assert.equal(loaded.settings.shieldsEnabled, false);
  assert.deepEqual(loaded.settings.shieldExceptions, ['example.com', 'news.example.com']);
  assert.equal(loaded.settings.httpsFirst, false);
  assert.equal(loaded.settings.urlCleaning, false);
  assert.throws(() => store.updateSettings({ shieldExceptions: ['https://example.com'] }), /valid host names/);
});

test('persists local Shields statistics and validates custom host rules', async (context) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'chromium-browser-shields-stats-'));
  context.after(() => fs.rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, 'browser-data.enc');
  const store = new BrowserStore(filePath, makeEncryption());
  await store.load();
  store.recordBlockedRequest('ads');
  store.recordBlockedRequest('trackers');
  store.updateSettings({ customBlockedHosts: ['Ads.Example.test', 'ads.example.test'] });
  await store.save();

  const loaded = new BrowserStore(filePath, makeEncryption());
  const snapshot = await loaded.load();
  const today = new Date().toISOString().slice(0, 10);
  assert.deepEqual(snapshot.shieldsStats, {
    ads: 1,
    trackers: 1,
    custom: 0,
    daily: [{ date: today, ads: 1, trackers: 1, custom: 0 }],
  });
  assert.deepEqual(snapshot.settings.customBlockedHosts, ['ads.example.test']);
  assert.throws(() => loaded.updateSettings({ customBlockedHosts: ['||ads.example.test^'] }), /valid host names/);
  assert.throws(() => loaded.updateSettings({ adsBlocking: 'false' }), /Invalid browser setting/);
});

test('photo rotation validates the selection and pins manual wallpaper changes', () => {
  const store = new BrowserStore('unused', makeEncryption());
  store.updateStartPage({ wallpaper: 'waterfall', rotateWallpapers: true });
  store.updateStartPage({ wallpaperDim: 12 });
  assert.equal(store.snapshot().startPage.rotateWallpapers, true);
  store.updateStartPage({ wallpaper: 'alpine-lake' });
  assert.equal(store.snapshot().startPage.rotateWallpapers, false);
  store.updateStartPage({ wallpaper: 'time' });
  assert.throws(() => store.updateStartPage({ rotateWallpapers: true }), TypeError);
  assert.throws(() => store.updateStartPage({ rotateWallpapers: 1 }), TypeError);
});

test('persists start page layout, custom shortcuts, widgets, tasks, and notes', async (context) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'chromium-browser-start-page-'));
  context.after(() => fs.rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, 'browser-data.enc');
  const store = new BrowserStore(filePath, makeEncryption());
  await store.load();
  store.updateStartPage({
    wallpaper: 'custom',
    wallpaperPath: 'C:\\Users\\SHUBHAM\\Pictures\\wallpaper.jpg',
    wallpaperDim: 34,
    wallpaperBlur: 3,
    cardOpacity: 24,
    layout: 'cards',
    greetingName: 'Shubham',
    showClock: false,
    widgets: ['quote', 'todo', 'notes'],
    widgetSizes: { quote: 's', todo: 'l' },
    shortcuts: [{ id: 'shortcut-1', title: 'Example', url: 'https://example.com/' }],
    todoItems: [{ id: 'todo-1', text: 'Review browser', done: true }],
    notes: 'Keep this note private.',
  });
  await store.save();

  const loaded = new BrowserStore(filePath, makeEncryption());
  const snapshot = await loaded.load();
  assert.equal(snapshot.startPage.layout, 'cards');
  assert.equal(snapshot.startPage.wallpaperPath, 'C:\\Users\\SHUBHAM\\Pictures\\wallpaper.jpg');
  assert.equal(snapshot.startPage.wallpaperDim, 34);
  assert.equal(snapshot.startPage.wallpaperBlur, 3);
  assert.equal(snapshot.startPage.cardOpacity, 24);
  assert.deepEqual(snapshot.startPage.widgets, ['quote', 'todo', 'notes']);
  assert.deepEqual(snapshot.startPage.widgetSizes, { quote: 's', todo: 'l' });
  assert.deepEqual(snapshot.startPage.shortcuts, [{ id: 'shortcut-1', title: 'Example', url: 'https://example.com/' }]);
  assert.deepEqual(snapshot.startPage.todoItems, [{ id: 'todo-1', text: 'Review browser', done: true }]);
  assert.equal(snapshot.startPage.notes, 'Keep this note private.');
  assert.throws(() => loaded.updateStartPage({ widgets: ['not-a-widget'] }), /invalid/);
  assert.throws(() => loaded.updateStartPage({ widgetSizes: { unknown: 'm' } }), /invalid/);
  assert.throws(() => loaded.updateStartPage({ widgetSizes: { quote: 'xl' } }), /invalid/);
  assert.throws(() => loaded.updateStartPage({ wallpaper: 'custom', wallpaperPath: null }), /invalid/);
  assert.throws(() => loaded.updateStartPage({ wallpaperDim: 66 }), /invalid/);
  assert.throws(() => loaded.updateStartPage({ wallpaperBlur: 9 }), /invalid/);
  assert.throws(() => loaded.updateStartPage({ cardOpacity: 7 }), /invalid/);
  assert.doesNotThrow(() => loaded.updateStartPage({ wallpaper: 'time' }));
  assert.throws(() => loaded.updateStartPage({ shortcuts: [{ id: 'bad', title: 'Bad', url: 'file:///etc/passwd' }] }), /invalid/);
  assert.throws(() => loaded.updateStartPage({ notes: 'x'.repeat(5001) }), /invalid/);
});

test('imports safe bookmark entries once and restores setting defaults', () => {
  const store = new BrowserStore(path.join(os.tmpdir(), 'unused-browser-data.json'));
  const imported = store.importBookmarks([
    { title: 'Example', url: 'https://example.com/' },
    { title: 'Duplicate', url: 'https://example.com/' },
    { title: 'Unsafe', url: 'javascript:alert(1)' },
  ]);
  assert.equal(imported, 1);
  assert.equal(store.state.bookmarks[0].title, 'Example');
  store.updateSettings({ profileName: 'Work', reduceMotion: true });
  store.resetSettings();
  assert.equal(store.state.settings.profileName, 'Personal');
  assert.equal(store.state.settings.reduceMotion, false);
  assert.equal(store.state.settings.shieldsEnabled, true);
});

test('clears history from a selected cutoff while preserving older visits', () => {
  const store = new BrowserStore(path.join(os.tmpdir(), 'unused-browser-data.json'));
  store.recordVisit('https://older.example/', 'Older', 100);
  store.recordVisit('https://newer.example/', 'Newer', 300);
  assert.equal(store.clearHistorySince(200), 1);
  assert.deepEqual(store.state.history.map((entry) => entry.url), ['https://older.example/']);
  assert.throws(() => store.clearHistorySince(Number.NaN), /timestamp/);
});

test('persists unpacked extension metadata and the explicit persistent-session choice', async (context) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'chromium-browser-extension-state-'));
  context.after(() => fs.rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, 'browser-data.enc');
  const store = new BrowserStore(filePath, makeEncryption());
  await store.load();
  store.addExtension({
    path: path.join(directory, 'extension'),
    name: 'Local extension',
    version: '1.0.0',
    manifestVersion: 3,
    permissions: ['storage'],
    hostPermissions: ['https://example.com/*'],
  });
  store.updateSettings({ extensionSupportEnabled: true });
  await store.save();

  const loaded = new BrowserStore(filePath, makeEncryption());
  const snapshot = await loaded.load();
  assert.equal(snapshot.settings.extensionSupportEnabled, true);
  assert.equal(snapshot.extensions[0].name, 'Local extension');
  assert.equal(snapshot.extensions[0].enabled, true);
  assert.equal(snapshot.extensions[0].electronId, null);
  loaded.resetSettings();
  assert.equal(loaded.state.settings.extensionSupportEnabled, true);
});

test('persists accessible settings and restores only safe web tabs', async (context) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'chromium-browser-session-'));
  context.after(() => fs.rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, 'browser-data.enc');
  const store = new BrowserStore(filePath, makeEncryption());
  await store.load();
  store.updateSettings({
    showBookmarksBar: false, highContrast: true, startupBehavior: 'continue',
    swipeNavigationEnabled: false, swipeLegacyLineScroll: true, swipeMouseWheelNavigation: true, swipeSensitivity: 'low',
  });
  store.setLastSession(['https://one.example/', 'file:///private.txt', 'https://two.example/'], 1);
  store.addBookmark('https://one.example/', 'One');
  await store.save();

  const loaded = new BrowserStore(filePath, makeEncryption());
  const snapshot = await loaded.load();
  assert.equal(snapshot.settings.showBookmarksBar, false);
  assert.equal(snapshot.settings.highContrast, true);
  assert.equal(snapshot.settings.startupBehavior, 'continue');
  assert.equal(snapshot.settings.swipeNavigationEnabled, false);
  assert.equal(snapshot.settings.swipeLegacyLineScroll, true);
  assert.equal(snapshot.settings.swipeMouseWheelNavigation, true);
  assert.equal(snapshot.settings.swipeSensitivity, 'low');
  assert.deepEqual(snapshot.lastSession.tabs, [{ url: 'https://one.example/' }, { url: 'https://two.example/' }]);
  assert.equal(snapshot.lastSession.activeIndex, 1);
  assert.equal(loaded.addBookmark('https://one.example/', 'Duplicate'), false);
  assert.throws(() => loaded.updateSettings({ startupBehavior: 'restore-any-file' }), /Invalid browser setting/);
  assert.throws(() => loaded.updateSettings({ swipeMouseWheelNavigation: 'true' }), /Invalid browser setting/);
});

test('fills appearance defaults when loading settings saved by an older version', async (context) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'chromium-browser-old-settings-'));
  context.after(() => fs.rm(directory, { recursive: true, force: true }));
  const encryptedPath = path.join(directory, 'browser-data.enc');
  const legacyPath = path.join(directory, 'browser-data.json');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  await fs.writeFile(legacyPath, JSON.stringify({
    history: [],
    bookmarks: [],
    settings: { searchEngine: 'google', theme: 'dark', ambient: false },
  }), 'utf8');

  const loaded = await new BrowserStore(encryptedPath, makeEncryption(), legacyPath).load();
  assert.equal(loaded.settings.accent, '#496fe8');
  assert.equal(loaded.settings.accentMode, 'theme');
  assert.equal(loaded.settings.density, 'comfortable');
  assert.equal(loaded.settings.roundness, 'default');
  assert.equal(loaded.settings.reduceEffects, false);
  assert.equal(loaded.settings.swipeMouseWheelNavigation, false);
  assert.equal(loaded.settings.shieldsEnabled, true);
  assert.equal(loaded.settings.httpsFirst, true);
  assert.equal(loaded.settings.urlCleaning, true);
  assert.equal(loaded.startPage.layout, 'clean');
  assert.equal(loaded.startPage.wallpaper, 'waterfall');
  assert.deepEqual(loaded.shieldsStats.daily, []);
  assert.equal(loaded.startPage.wallpaperDim, 18);
  assert.equal(loaded.startPage.wallpaperBlur, 0);
  assert.equal(loaded.startPage.cardOpacity, 13);
  assert.deepEqual(loaded.startPage.widgetSizes, {});
  assert.equal(loaded.settings.downloadPath, null);
  assert.equal(loaded.settings.askDownloadLocation, false);
  assert.deepEqual(loaded.downloads, []);
});

test('persists downloads, normalizes stale progressing items, and validates download settings', async (context) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'chromium-browser-downloads-'));
  context.after(() => fs.rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, 'browser-data.enc');
  const downloadDir = path.join(directory, 'Downloads');

  const store = new BrowserStore(filePath, makeEncryption());
  await store.load();
  store.updateSettings({ downloadPath: downloadDir, askDownloadLocation: true });
  assert.throws(() => store.updateSettings({ downloadPath: 'relative/path' }), /Invalid browser setting/);

  assert.equal(store.recordDownload({
    filename: 'secret.txt',
    url: 'file:///C:/secret.txt',
    savePath: path.join(downloadDir, 'secret.txt'),
  }), null);

  const completed = store.recordDownload({
    id: 'dl-1',
    filename: 'archive.zip',
    url: 'https://example.com/archive.zip',
    savePath: path.join(downloadDir, 'archive.zip'),
    totalBytes: 1024,
    receivedBytes: 512,
    state: 'progressing',
    startTime: 1000,
  });
  store.updateDownload(completed.id, {
    receivedBytes: 1024,
    state: 'completed',
    endTime: 2000,
  });
  store.recordDownload({
    id: 'dl-2',
    filename: 'installer.exe',
    url: 'https://example.com/installer.exe',
    savePath: path.join(downloadDir, 'installer.exe'),
    totalBytes: 4096,
    receivedBytes: 1000,
    state: 'progressing',
    startTime: 3000,
  });
  await store.save();

  const reloaded = new BrowserStore(filePath, makeEncryption());
  const snapshot = await reloaded.load();
  assert.equal(snapshot.settings.downloadPath, downloadDir);
  assert.equal(snapshot.settings.askDownloadLocation, true);
  assert.equal(snapshot.downloads.length, 2);
  assert.equal(snapshot.downloads[0].id, 'dl-2');
  assert.equal(snapshot.downloads[0].state, 'interrupted');
  assert.equal(snapshot.downloads[1].state, 'completed');

  assert.equal(reloaded.clearCompletedDownloads(), 2);
  assert.equal(reloaded.snapshot().downloads.length, 0);
});

test('migrates legacy browser-data.enc together with Local State and repairs mismatched Local State', async (context) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dino-legacy-migrate-'));
  context.after(() => fs.rm(root, { recursive: true, force: true }));
  const legacyDir = path.join(root, 'chromium-desktop-browser');
  const targetDir = path.join(root, 'dino-browser');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  await fs.mkdir(legacyDir, { recursive: true });
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  await fs.writeFile(path.join(legacyDir, 'browser-data.enc'), 'ChromiumBrowserEncrypted:v1\nLEGACY_DATA', 'utf8');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  await fs.writeFile(path.join(legacyDir, 'Local State'), '{"os_crypt":{"encrypted_key":"LEGACY_KEY"}}', 'utf8');

  // Fresh upgrade copies both browser-data.enc and Local State.
  assert.equal(migrateLegacyProfileData(targetDir, legacyDir), true);
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  assert.equal(await fs.readFile(path.join(targetDir, 'browser-data.enc'), 'utf8'), 'ChromiumBrowserEncrypted:v1\nLEGACY_DATA');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  assert.equal(await fs.readFile(path.join(targetDir, 'Local State'), 'utf8'), '{"os_crypt":{"encrypted_key":"LEGACY_KEY"}}');

  // Self-heal repairs Local State if an earlier launch replaced it while browser-data.enc still matches legacy.
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  await fs.writeFile(path.join(targetDir, 'Local State'), '{"os_crypt":{"encrypted_key":"WRONG_KEY"}}', 'utf8');
  assert.equal(migrateLegacyProfileData(targetDir, legacyDir), true);
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  assert.equal(await fs.readFile(path.join(targetDir, 'Local State'), 'utf8'), '{"os_crypt":{"encrypted_key":"LEGACY_KEY"}}');

  // Once the user saves new Dino Browser data, legacy Local State is never overwritten again.
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  await fs.writeFile(path.join(targetDir, 'browser-data.enc'), 'ChromiumBrowserEncrypted:v1\nNEWER_DATA', 'utf8');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  await fs.writeFile(path.join(targetDir, 'Local State'), '{"os_crypt":{"encrypted_key":"CURRENT_KEY"}}', 'utf8');
  assert.equal(migrateLegacyProfileData(targetDir, legacyDir), false);
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  assert.equal(await fs.readFile(path.join(targetDir, 'Local State'), 'utf8'), '{"os_crypt":{"encrypted_key":"CURRENT_KEY"}}');
});

test('persists bookmark folders and safe data-URI favicons while rejecting unsafe icons', async (context) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'dino-bm-folders-'));
  context.after(() => fs.rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, 'browser-data.enc');
  const store = new BrowserStore(filePath, makeEncryption());
  const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const res = store.upsertBookmark('https://example.org/docs', {
    title: 'Docs',
    folder: 'reading',
    favicon: tinyPng,
  });
  assert.equal(res.created, true);
  assert.equal(res.bookmark.folder, 'reading');
  assert.equal(res.bookmark.favicon, tinyPng);

  store.upsertBookmark('https://example.org/bad', {
    title: 'Bad',
    folder: 'invalid-folder',
    favicon: 'https://evil.example/tracker.png',
  });
  const bad = store.state.bookmarks.find((b) => b.url === 'https://example.org/bad');
  assert.equal(bad.folder, 'bar');
  assert.equal(bad.favicon, null);

  store.updateBookmark(res.bookmark.id, { title: 'Updated Docs', folder: 'other' });
  await store.save();

  const reloaded = new BrowserStore(filePath, makeEncryption());
  const snapshot = await reloaded.load();
  const docs = snapshot.bookmarks.find((b) => b.url === 'https://example.org/docs');
  assert.equal(docs.title, 'Updated Docs');
  assert.equal(docs.folder, 'other');
  assert.equal(docs.favicon, tinyPng);
});

test('history ranges retain prior visits after restart', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dino-range-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const store = new BrowserStore(path.join(dir, 'profile'), makeEncryption());
  for (const time of [1, 100, 101]) store.recordVisit('https://example.org/', 'Page', time);
  await store.save();
  await store.load();
  store.clearHistorySince(100);
  assert.equal(store.state.history[0].visitedAt, 1);
  assert.equal(store.state.history[0].visits, 1);
});

test('bookmark variants resolve to one entry', () => {
  const store = new BrowserStore('unused', makeEncryption());
  assert.equal(store.importBookmarks(['https://example.org', 'https://example.org/'].map(url => ({ url, title: 'Test' }))), 1);
  assert.equal(store.addBookmark('https://example.org', 'Test'), false);
  assert.equal(store.toggleBookmark('https://example.org/'), false);
});

test('shortcut changes target stable IDs and keep intervening additions', () => {
  const store = new BrowserStore('unused');
  const add = title => store.editShortcut({ action: 'add', title, url: 'https://example.org/' + title });
  add('Alpha');
  const first = store.state.startPage.shortcuts[0];
  add('Beta');
  const second = store.state.startPage.shortcuts[1];
  store.editShortcut({ action: 'edit', id: first.id, title: 'New', url: first.url });
  store.editShortcut({ action: 'move', id: first.id, targetId: second.id });
  assert.deepEqual(store.state.startPage.shortcuts.map(item => item.title), ['Beta', 'New']);
  store.editShortcut({ action: 'remove', id: first.id });
  assert.throws(() => store.editShortcut({ ...first, action: 'edit' }), /no longer available/);
  assert.deepEqual(store.state.startPage.shortcuts, [second]);
});

test('bookmark batch rolls back overflow and counts distinct additions', () => {
  const store = new BrowserStore('unused');
  for (let i = 0; i < 499; i++) store.addBookmark('https://example.org/' + i, 'Saved');
  const items = [{ url: 'https://example.org/a' }, { url: 'https://example.org/b' }];
  const before = store.snapshot().bookmarks;
  assert.throws(() => store.bookmarkTabs(items), /limit of 500/);
  assert.deepEqual(store.state.bookmarks, before);
  store.bookmarkTabs([items[0], items[0], before[0]]);
  assert.equal(store.state.bookmarks.length, 500);
});
