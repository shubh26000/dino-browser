'use strict';

const assert = require('node:assert/strict');
const { startFixtureServers } = require('../e2e/fixture-server');
const { launchBrowser } = require('../e2e/harness');

async function run() {
  const fixture = await startFixtureServers();
  let browser;
  try {
    browser = await launchBrowser({ packaged: process.argv.includes('--packaged'), logName: 'sound-teardown' });
    const { electronApp, uiPage } = browser;
    const privateReady = electronApp.waitForEvent('window', {
      predicate: async (page) => {
        await page.waitForLoadState();
        return page.url().endsWith('/index.html');
      },
      timeout: 6000,
    });
    await uiPage.evaluate(() => window.browser.newPrivateWindow());
    const privatePage = await privateReady;
    await privatePage.locator('#private-badge').waitFor({ timeout: 6000 });
    const url = `${fixture.httpUrl}/normal`;
    await privatePage.evaluate((target) => window.browser.navigate(target), url);
    await privatePage.waitForFunction((target) => document.querySelector('#address').value === target
      && document.querySelector('#reload').getAttribute('aria-label') === 'Reload page', url, { timeout: 6000 });
    const nativeWindow = await electronApp.browserWindow(privatePage);
    const privateId = await nativeWindow.evaluate((win) => win.id);
    await nativeWindow.dispose();

    const result = await electronApp.evaluate(({ BrowserWindow, ipcMain }, { privateId, url }) => {
      const win = BrowserWindow.fromId(privateId);
      const view = win.contentView.children.find((child) => child.webContents?.getURL() === url);
      if (!view) throw new Error('Private tab WebContentsView did not load');
      const contents = view.webContents;
      const senderFrame = contents.mainFrame;
      const sender = { sender: contents, senderFrame };
      ipcMain.emit('sound:ready', sender);
      // The tab controller can still own a live view while its native window closes.
      win.contentView.removeChildView(view);
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Private window did not close')), 4000);
        win.prependOnceListener('closed', () => {
          clearTimeout(timeout);
          const state = { windowDestroyed: win.isDestroyed(), contentsDestroyed: contents.isDestroyed(), errors: {} };
          const deliveries = {
            ready: () => ipcMain.emit('sound:ready', sender),
            load: () => contents.emit('did-finish-load'),
          };
          for (const [name, deliver] of Object.entries(deliveries)) {
            try {
              deliver();
            } catch (error) {
              // eslint-disable-next-line security/detect-object-injection -- Fixture keys defined by the test.
              state.errors[name] = error.message;
            }
          }
          resolve(state);
        });
        win.close();
      });
    }, { privateId, url });
    console.log(JSON.stringify(result));
    assert.equal(result.windowDestroyed, true);
    assert.equal(result.contentsDestroyed, false);
    assert.deepEqual(result.errors, {}, 'Late audio events must be ignored when their native window has closed');
    await uiPage.locator('.tab').first().waitFor({ timeout: 6000 });
  } finally {
    await browser?.close();
    await fixture.close();
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
