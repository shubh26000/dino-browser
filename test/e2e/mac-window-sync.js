'use strict';
const assert = require('node:assert/strict');
const { launchBrowser } = require('./harness');
const { startFixtureServers } = require('./fixture-server');

async function check() {
  const server = await startFixtureServers();
  let browser;
  try {
    browser = await launchBrowser({ installedExecutable: process.env.DINO_TEST_EXE, logName: 'mac-window-sync' });
    const { electronApp, uiPage: regular } = browser;
    const ready = electronApp.waitForEvent('window', {
      predicate: async page => {
        await page.waitForLoadState();
        return page.url().endsWith('/index.html');
      },
      timeout: 10000,
    });
    await regular.evaluate(() => window.browser.newPrivateWindow());
    const priv = await ready;
    const navigate = async (page, url) => {
      page.setDefaultTimeout(7000);
      await page.evaluate(address => window.browser.navigate(address), url);
      await page.waitForFunction(address => document.querySelector('#address').value === address &&
        document.querySelector('#reload').getAttribute('aria-label') === 'Reload page', url);
    };
    await priv.locator('#private-badge').waitFor({ timeout: 8000 });
    const first = server.httpUrl + '/normal';
    const second = server.httpUrl + '/page2';
    await navigate(regular, first);
    await navigate(priv, second);
    const native = await electronApp.browserWindow(priv);
    const press = key => native.evaluate((win, value) => {
      let handled = false;
      win.webContents.emit('before-input-event', { preventDefault() { handled = true; } },
        { type: 'keyDown', meta: true, key: value });
      return handled;
    }, key);
    const urls = () => regular.evaluate(async () => (await window.browser.getLibrary()).bookmarks.map(item => item.url));
    const handled = await press('d');
    await priv.waitForSelector('.bookmark-link', { state: 'attached' });
    const afterKey = await urls();
    await priv.evaluate(() => window.browser.toggleBookmark());
    const afterToggle = await urls();
    console.log({ handled, afterKey, afterToggle });
    assert.equal(handled, true);
    assert.deepEqual(afterKey, [second]);
    assert.deepEqual(afterToggle, []);
    await regular.evaluate(() => window.browser.toggleBookmark());
    for (const page of [regular, priv]) await page.waitForSelector('.bookmark-link', { state: 'attached' });
    await regular.evaluate(() => window.browser.updateSettings({ showBookmarksBar: false }));
    await priv.waitForFunction(() => document.body.classList.contains('bookmarks-hidden'));
    await priv.evaluate(() => window.browser.updateSettings({ showBookmarksBar: true }));
    for (const page of [regular, priv]) await page.waitForFunction(() => !document.body.classList.contains('bookmarks-hidden'));
    await regular.evaluate(async () => window.browser.removeBookmark((await window.browser.getLibrary()).bookmarks[0].id));
    await priv.waitForSelector('.bookmark-link', { state: 'detached' });
    assert.ok(!(await regular.evaluate(() => window.browser.getLibrary())).history.some(item => item.url === second));
    assert.deepEqual(browser.logs.rendererErrors, []);
    await native.dispose();
    console.log('PASS private bookmark command and bar updates, shared visibility, isolated history');
  } finally {
    await browser?.close();
    await server.close();
  }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
