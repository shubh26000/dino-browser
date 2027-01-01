'use strict';
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { launchBrowser } = require('./harness');
const { startFixtureServers } = require('./fixture-server');

const active = page => page.locator('.tab.active').getAttribute('data-tab-id');
const tabIds = page => page.locator('.tab').evaluateAll(nodes => nodes.map(node => node.dataset.tabId));
const waitCount = (page, count) => page.waitForFunction(n => document.querySelectorAll('.tab').length === n, count);
const settings = '.tab-title[aria-label="Settings"]';

async function check() {
  const server = await startFixtureServers();
  let browser;
  try {
    browser = await launchBrowser({ installedExecutable: process.env.DINO_TEST_EXE, logName: 'windows-tab-windows' });
    const { electronApp: app, uiPage: regular } = browser;
    await app.evaluate(({ app }) => {
      globalThis.newOwners = [];
      globalThis.relaunches = 0;
      app.on('second-instance', () => globalThis.relaunches++);
      app.on('browser-window-created', (_, win) => {
        if (!win.getParentWindow()) globalThis.newOwners.push(win.id);
      });
    });
    async function audit(expected, created) {
      const snapshot = await app.evaluate(({ BrowserWindow }) => ({
        count: BrowserWindow.getAllWindows().filter(win => !win.getParentWindow()).length,
        created: globalThis.newOwners.length, relaunches: globalThis.relaunches,
      }));
      assert.deepEqual(snapshot, { count: expected, created, relaunches: 0 });
    }
    async function exercise(page, num) {
      page.setDefaultTimeout(8000);
      const native = await app.browserWindow(page);
      await native.evaluate(win => win.focus());
      const first = await active(page);
      for (let i = 1; i <= 4; i++) {
        const plus = page.locator('#new-tab');
        const bounds = await plus.boundingBox();
        await plus.click({ position: { x: i % 2 ? 4 : bounds.width - 4, y: i <= 2 ? 4 : bounds.height - 4 } });
        await waitCount(page, i + 1);
        assert.equal(await active(page), (await tabIds(page)).at(-1));
      }
      const ids = await tabIds(page);
      await page.locator('.tab').nth(1).locator('.tab-title').click({ position: { x: 12, y: 4 } });
      await page.waitForSelector('.tab:nth-child(2).active');
      await page.locator('.tab.active .tab-close').click();
      await waitCount(page, 4);
      assert.equal(await active(page), ids[2], 'Closing a middle tab should select its neighbour');
      await page.locator('.tab').last().locator('.tab-close').click();
      await waitCount(page, 3);
      assert.equal(await active(page), ids[2], 'Closing a background tab changed focus');
      await page.evaluate(id => window.browser.closeTab(id), ids[4]);
      await native.evaluate(win => {
        for (let i = 0; i < 10; i++) win.webContents.emit('before-input-event', { preventDefault() {} },
          { type: 'keyDown', key: 'w', control: true, isAutoRepeat: i > 0 });
      });
      await waitCount(page, 2);
      await page.locator('.tab.active .tab-close').click();
      await waitCount(page, 1);
      assert.deepEqual(await tabIds(page), [first]);
      await audit(num, num - 1);
      console.log('PASS plus, middle and background close, stale close and held Ctrl+W', num);
      await native.evaluate(win => {
        for (let i = 0; i < 5; i++) win.webContents.emit('before-input-event', { preventDefault() {} },
          { type: 'keyDown', key: ',', control: true });
      });
      await page.waitForSelector(settings);
      const prior = await active(page);
      const url = server.httpUrl + '/normal';
      await page.evaluate(address => window.browser.navigate(address), url);
      await page.waitForFunction(address => document.querySelector('#address').value === address &&
        document.querySelector('#reload').getAttribute('aria-label') === 'Reload page', url);
      const requests = await page.evaluate(() => Promise.all(Array.from({ length: 8 },
        () => window.browser.openInternal('settings'))));
      assert.equal(new Set(requests).size, 1);
      await page.waitForSelector(settings);
      await page.evaluate(async id => {
        await window.browser.switchTab(id);
        await window.browser.back();
      }, prior);
      await page.waitForSelector('.tab.active ' + settings);
      await delay(400);
      assert.equal(await page.locator(settings).count(), 1, 'Back duplicated Settings');
      assert.equal(await active(page), requests[0]);
      await audit(num, num - 1);
      console.log('PASS Settings shortcut, simultaneous requests and Back', num);
      for (const expected of [true, false]) {
        await native.evaluate(win => {
          for (const isAutoRepeat of [false, true]) {
            win.webContents.emit('before-input-event', { preventDefault() {} },
              { type: 'keyDown', key: 'F11', isAutoRepeat });
          }
        });
        for (let i = 0; i < 40 && await native.evaluate(win => win.isFullScreen()) !== expected; i++) await delay(50);
        assert.equal(await native.evaluate(win => win.isFullScreen()), expected);
      }
      console.log('PASS fullscreen input and repeat suppression', num);
      await native.dispose();
    }
    await exercise(regular, 1);
    await regular.locator('.tab').first().locator('.tab-title').click();
    await regular.waitForSelector('.tab:first-child.active');
    const popupReady = app.waitForEvent('window', {
      predicate: async page => { await page.waitForLoadState(); return page.url().endsWith('/toolbar-panel.html'); },
      timeout: 8000,
    });
    await regular.click('#browser-menu-button');
    const popup = await popupReady;
    const menu = await app.browserWindow(popup);
    for (let i = 0; i < 40 && !await menu.evaluate(win => win.isVisible()); i++) await delay(100);
    assert.ok(await menu.evaluate(win => win.isVisible()));
    await popup.locator('[data-tp-test="menu-settings"]').click({ timeout: 7000 });
    await regular.waitForSelector('.tab.active ' + settings);
    await delay(300);
    assert.equal(await menu.evaluate(win => win.isVisible()), false);
    assert.equal(await regular.locator(settings).count(), 1);
    // Simulate late input delivered from the menu after dismissal.
    await popup.evaluate(() => window.toolbarPanel.action('newPrivateWindow'));
    await audit(1, 0);
    await menu.dispose();
    console.log('PASS Settings menu reused tab, ignored late window command');

    // Close a Settings tab with forward history, open Settings and restore the closed tab.
    await regular.locator('.tab.active .tab-close').click();
    await waitCount(regular, 2);
    await regular.evaluate(() => window.browser.back());
    await regular.waitForSelector('.tab.active ' + settings);
    await regular.locator('.tab.active .tab-close').click();
    await waitCount(regular, 1);
    await regular.evaluate(async () => {
      await window.browser.openInternal('settings');
      await window.browser.restoreClosedTab();
    });
    await waitCount(regular, 3);
    await regular.waitForFunction(url => document.querySelector('#address').value === url, server.httpUrl + '/normal');
    assert.equal(await regular.locator(settings).count(), 1);
    await audit(1, 0);
    console.log('PASS restoring closed Settings retained website without duplicate');
    const nextWindow = () => app.waitForEvent('window', {
      predicate: async page => { await page.waitForLoadState(); return page.url().endsWith('/index.html'); },
      timeout: 10000,
    });
    const ready = nextWindow();
    await regular.evaluate(() => window.browser.newPrivateWindow());
    const priv = await ready;
    await priv.waitForSelector('#private-badge');
    await exercise(priv, 2);
    {
      const page = priv;
      const closed = page.waitForEvent('close');
      while (!page.isClosed()) {
        const n = (await tabIds(page)).length;
        await page.locator('.tab.active .tab-close').click();
        if (n === 1) break;
        await waitCount(page, n - 1);
      }
      await closed;
      await delay(500);
      await audit(1, 1);
    }
    // A burst of IPC requests should stop before allocating another renderer.
    const created = await regular.evaluate(async () =>
      (await Promise.all(Array.from({ length: 32 }, () => window.browser.newTab()))).filter(Boolean).length);
    assert.ok(created > 0 && created <= 12);
    await audit(1, 1);
    assert.deepEqual(browser.logs.rendererErrors, []);
    assert.doesNotMatch(browser.logs.mainStderr.join(''), /UnhandledPromiseRejection|Uncaught Exception/);
    console.log('PASS final tab close and window ownership', process.platform);
  } finally {
    await browser?.close();
    await server.close();
  }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
