'use strict';
const assert = require('node:assert/strict');
const { launchBrowser } = require('./harness');

async function run() {
  const browser = await launchBrowser({ installedExecutable: process.env.DINO_TEST_EXE, logName: 'mac-regressions' });
  const { electronApp: app, uiPage: regular } = browser;
  try {
    regular.setDefaultTimeout(8000);
    const key = async (page, value, shift = false, times = 1) => {
      const handle = await app.browserWindow(page);
      try {
        return await handle.evaluate((win, input) => {
          let blocked = 0;
          for (let i = 0; i < input.times; i++) {
            win.webContents.emit('before-input-event', { preventDefault() { blocked++; } },
              { type: 'keyDown', meta: true, key: input.value, shift: input.shift });
          }
          return blocked;
        }, { value, shift, times });
      } finally {
        await handle.dispose();
      }
    };
    await regular.waitForSelector('.tab.active');
    await key(regular, 't', true, 12);
    await key(regular, 't');
    await regular.waitForFunction(() => document.querySelectorAll('.tab').length === 2);
    console.log('PASS empty reopen attempts leave creation budget intact');
    const opened = app.waitForEvent('window', { predicate: async page => {
      await page.waitForLoadState();
      return page.url().endsWith('/index.html');
    }, timeout: 10000 });
    await regular.evaluate(() => window.browser.newPrivateWindow());
    const priv = await opened;
    priv.setDefaultTimeout(8000);
    await priv.waitForSelector('#private-badge');
    const dialog = priv.locator('#shortcut-dialog[open]');
    for (const name of ['Alpha', 'Beta']) {
      await priv.locator('.start-shortcut-add').evaluate(el => el.click());
      await dialog.locator('input[aria-label="Shortcut name"]').fill(name);
      await dialog.locator('input[type=url]').fill('https://example.org/' + name);
      await dialog.locator('button[type=submit]').click();
      await dialog.waitFor({ state: 'hidden' });
      for (const page of [priv, regular]) {
        await page.locator('.start-shortcut-label').filter({ hasText: name }).first().waitFor({ state: 'attached' });
      }
    }
    await Promise.all([priv, regular].map((page, index) => page.evaluate(i =>
      window.browser.editShortcut({ action: 'add', title: 'Parallel ' + i, url: 'https://example.org/' + i }), index)));
    for (const page of [regular, priv]) {
      await page.waitForFunction(() => document.querySelectorAll('.start-shortcut-actions').length === 4);
      assert.deepEqual(await page.evaluate(async () =>
        (await window.browser.getLibrary()).startPage.shortcuts.map(item => item.title).sort()),
      ['Alpha', 'Beta', 'Parallel 0', 'Parallel 1']);
    }
    await regular.evaluate(() => window.browser.updateStartPage({ showShortcuts: false }));
    await priv.waitForSelector('.start-shortcut-add', { state: 'detached' });
    console.log('PASS private edits, simultaneous additions and shared visibility');
    await key(priv, 't');
    await priv.waitForFunction(() => document.querySelectorAll('.tab').length === 2);
    for (const [command, index] of [['1', 0], ['9', 1]]) {
      assert.equal(await key(priv, command), 1);
      await priv.waitForFunction(i => document.querySelectorAll('.tab').item(i).classList.contains('active'), index);
    }
    for (const [command, label] of [[',', 'Settings'], ['a', 'Tab search'], ['j', 'Downloads']]) {
      assert.equal(await key(priv, command, command === 'a'), 1);
      if (command === 'a') await priv.waitForSelector('.tab-search-input');
      else await priv.locator('.tab.active').filter({ hasText: label }).waitFor();
    }
    assert.equal(await regular.locator('.tab').count(), 2);
    assert.deepEqual(browser.logs.rendererErrors, []);
    console.log('PASS private Command+1/9, Settings, Tab Search and Downloads stay in their window');
  } finally {
    await browser.close();
  }
}
async function legacySession() {
  const fs = require('node:fs/promises');
  const os = require('node:os');
  const path = require('node:path');
  const { BrowserStore } = require('../../browser-store');
  const { startFixtureServers } = require('./fixture-server');
  const fixture = await startFixtureServers();
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dino-legacy-'));
  let browser;
  try {
    const store = new BrowserStore('unused');
    const urls = Array.from({ length: 20 }, (_, i) => fixture.httpUrl + '/normal?tab=' + i);
    store.setLastSession(urls, 8);
    store.updateSettings({ startupBehavior: 'continue' });
    for (let i = 0; i < 499; i++) store.addBookmark('https://example.org/' + i, 'Bookmark ' + i);
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Private temporary fixture directory.
    await fs.writeFile(path.join(userDataDir, 'browser-data.json'), JSON.stringify(store.snapshot()));
    browser = await launchBrowser({ installedExecutable: process.env.DINO_TEST_EXE, userDataDir, logName: 'mac-legacy' });
    const { uiPage: ui, electronApp: app } = browser;
    ui.setDefaultTimeout(12000);
    await ui.waitForFunction(url => document.querySelectorAll('.tab').length === 20 &&
      document.querySelector('#address').value === url, urls[8]);
    const loaded = async () => (await browser.getWebViewUrls()).map(row => row.url).filter(url => url.startsWith(fixture.httpUrl));
    await ui.waitForFunction(() => document.querySelector('#reload').getAttribute('aria-label') === 'Reload page');
    assert.deepEqual(await loaded(), [urls[8]]);
    await ui.evaluate(() => window.browser.onError(text => { window.bookmarkError = text; }));
    const owner = await app.browserWindow(ui);
    await owner.evaluate(win => {
      win.webContents.emit('before-input-event', { preventDefault() {} }, { type: 'keyDown', meta: true, shift: true, key: 'd' });
    });
    await owner.dispose();
    await ui.waitForFunction(() => window.bookmarkError?.includes('limit of 500'));
    assert.equal(await ui.evaluate(async () => (await window.browser.getLibrary()).bookmarks.length), 499);
    await ui.locator('.tab').first().click();
    await ui.waitForFunction(url => document.querySelector('#address').value === url &&
      document.querySelector('#reload').getAttribute('aria-label') === 'Reload page', urls[0]);
    assert.deepEqual((await loaded()).sort(), [urls[0], urls[8]]);
    // Selecting a background tab to keep must not briefly activate every
    // intervening lazy tab as its neighbours close.
    await app.evaluate(({ Menu, app: application }) => {
      globalThis.discardedLoads = 0;
      application.on('web-contents-created', () => { globalThis.discardedLoads++; });
      Menu.prototype.popup = function() { this.items.find(item => item.label === 'Close other tabs').click(); };
    });
    const survivor = await ui.locator('.tab').nth(8).getAttribute('data-tab-id');
    await ui.evaluate(id => window.browser.showTabContextMenu(id), survivor);
    await ui.waitForFunction(() => document.querySelectorAll('.tab').length === 1);
    assert.equal(await app.evaluate(() => globalThis.discardedLoads), 0);
    console.log('PASS Close other tabs created no discarded page views');
    console.log('PASS 20 URL-only records load one page initially, two after selection. Bookmark All kept all 499 unchanged.');
  } finally {
    await browser?.close();
    await fixture.close();
    await fs.rm(userDataDir, { recursive: true, force: true });
  }
}
run().then(legacySession).catch(error => { console.error(error); process.exitCode = 1; });
