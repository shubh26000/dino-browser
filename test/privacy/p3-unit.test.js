'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { BreakageReporter, MAX_BREAKAGE_REPORTS } = require('../../privacy/breakage-reporter');
const { BrowserStore } = require('../../browser-store');
const { isHorizontalSwipeAllowedAtTarget } = require('../../privacy/cosmetic-preload');

test('P3 BreakageReporter records host-only local reports, caps at 200, persists atomically, and clears', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dino-p3-breakage-'));
  const reporter = new BreakageReporter({ userDataDir: dir });

  await reporter.addReport({
    urlOrHost: 'https://shop.example/checkout?token=secret123',
    category: 'login',
    note: 'SSO popup disappeared',
    policy: { mode: 'aggressive', blockScripts: true, fingerprintProtection: 'strict' },
  });

  const saved = reporter.list();
  assert.equal(saved.length, 1);
  assert.equal(saved[0].host, 'shop.example');
  assert.equal(JSON.stringify(saved[0]).includes('secret123'), false, 'Sensitive URL path/query must never be stored');
  assert.equal(saved[0].category, 'login');
  assert.equal(saved[0].blockScripts, true);

  // Reload from disk cleanly
  const reloaded = new BreakageReporter({ userDataDir: dir });
  assert.equal(reloaded.list().length, 1);

  for (let i = 0; i < MAX_BREAKAGE_REPORTS + 5; i += 1) {
    await reloaded.addReport({ urlOrHost: `https://site${i}.example/`, category: 'layout' });
  }
  assert.equal(reloaded.list().length, MAX_BREAKAGE_REPORTS);

  await reloaded.clear();
  assert.equal(reloaded.list().length, 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('P3 BrowserStore persists clearOnExit toggles and adaptiveTheme safely', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dino-p3-store-'));
  const enc = {
    isEncryptionAvailable: () => true,
    encryptString: (x) => Buffer.from(x),
    decryptString: (x) => x.toString('utf8'),
  };
  const store = new BrowserStore(path.join(dir, 'data.enc'), enc);
  await store.load();
  store.updateSettings({
    clearHistoryOnExit: true,
    clearCookiesOnExit: true,
    clearCacheOnExit: true,
    adaptiveTheme: false,
  });
  await store.save();

  const reloaded = new BrowserStore(path.join(dir, 'data.enc'), enc);
  await reloaded.load();
  assert.equal(reloaded.state.settings.clearHistoryOnExit, true);
  assert.equal(reloaded.state.settings.clearCookiesOnExit, true);
  assert.equal(reloaded.state.settings.clearCacheOnExit, true);
  assert.equal(reloaded.state.settings.adaptiveTheme, false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('P3 BrowserStore.updateBookmarkFavicon backfills same-site bookmarks missing a favicon', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dino-p3-fav-'));
  const enc = {
    isEncryptionAvailable: () => true,
    encryptString: (x) => Buffer.from(x),
    decryptString: (x) => x.toString('utf8'),
  };
  const store = new BrowserStore(path.join(dir, 'data.enc'), enc);
  await store.load();
  const rootPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const customPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR42mNk+M9Qz8DAwMAEwgAAQwAB/wH2nQAAAABJRU5ErkJggg==';

  store.upsertBookmark('https://www.youtube.com/', { title: 'YouTube', folder: 'bar' });
  store.upsertBookmark('https://youtube.com/shorts', { title: 'Shorts', folder: 'other', favicon: customPng });
  store.upsertBookmark('https://music.youtube.com/', { title: 'Music', folder: 'bar' });

  const updated = store.updateBookmarkFavicon('https://www.youtube.com/watch?v=abc', rootPng);
  assert.equal(updated, true);

  const rootBm = store.state.bookmarks.find((b) => b.url === 'https://www.youtube.com/');
  const shortsBm = store.state.bookmarks.find((b) => b.url === 'https://youtube.com/shorts');
  const musicBm = store.state.bookmarks.find((b) => b.url === 'https://music.youtube.com/');
  assert.equal(rootBm?.favicon, rootPng, 'Pre-existing root bookmark with null favicon must be backfilled from same-site visit');
  assert.equal(shortsBm?.favicon, customPng, 'Bookmark that already has a favicon must not be overwritten by another path');
  assert.equal(musicBm?.favicon, null, 'Different subdomain bookmark must remain untouched');
  assert.equal(store.findBookmarkFavicon('https://www.youtube.com/feed/subscriptions'), rootPng);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('P3 isHorizontalSwipeAllowedAtTarget respects scroll boundaries and overscroll-behavior-x', () => {
  const docEl = { nodeType: 1, scrollWidth: 1000, clientWidth: 1000, scrollLeft: 0, parentElement: null };
  const body = { nodeType: 1, scrollWidth: 1000, clientWidth: 1000, scrollLeft: 0, parentElement: docEl };
  const hScroller = { nodeType: 1, scrollWidth: 800, clientWidth: 300, scrollLeft: 40, parentElement: body };
  const child = { nodeType: 1, scrollWidth: 100, clientWidth: 100, scrollLeft: 0, parentElement: hScroller };
  const styles = new Map([
    [docEl, { overflowX: 'visible', overscrollBehaviorX: 'auto' }],
    [body, { overflowX: 'visible', overscrollBehaviorX: 'auto' }],
    [hScroller, { overflowX: 'auto', overscrollBehaviorX: 'auto' }],
    [child, { overflowX: 'visible', overscrollBehaviorX: 'auto' }],
  ]);
  const mockDoc = { documentElement: docEl, body, scrollingElement: docEl };
  const mockWin = { getComputedStyle: (el) => styles.get(el) || {} };

  assert.equal(isHorizontalSwipeAllowedAtTarget(child, 'back', mockDoc, mockWin), false, 'Scrolled container must scroll left before back gesture');
  assert.equal(isHorizontalSwipeAllowedAtTarget(child, 'forward', mockDoc, mockWin), false, 'Container with remaining scrollRight must scroll before forward gesture');

  hScroller.scrollLeft = 0;
  assert.equal(isHorizontalSwipeAllowedAtTarget(child, 'back', mockDoc, mockWin), true, 'Left boundary allows back gesture');
  hScroller.scrollLeft = 500;
  assert.equal(isHorizontalSwipeAllowedAtTarget(child, 'forward', mockDoc, mockWin), true, 'Right boundary allows forward gesture');

  styles.set(docEl, { overflowX: 'visible', overscrollBehaviorX: 'none' });
  assert.equal(isHorizontalSwipeAllowedAtTarget(child, 'back', mockDoc, mockWin), false, 'overscroll-behavior-x: none must disable swipe navigation');
});
