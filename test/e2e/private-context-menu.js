const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { startFixtureServers } = require('./fixture-server');
const { launchBrowser } = require('./harness');

async function run() {
  const server = await startFixtureServers();
  let browser;
  try {
    browser = await launchBrowser({
      packaged: process.argv.includes('--packaged'),
      logName: 'private-context-menu',
    });
    const { electronApp, uiPage } = browser;
    const privateReady = electronApp.waitForEvent('window', { timeout: 10000 });
    await uiPage.evaluate(() => window.browser.newPrivateWindow());
    const privatePage = await privateReady;
    await privatePage.locator('.tab').waitFor();
    const source = `${server.httpUrl}/normal`;
    const target = `${server.httpUrl}/page/2`;
    await privatePage.evaluate((url) => window.browser.navigate(url), source);
    const native = await electronApp.browserWindow(privatePage);
    try {
      // The empty tab also says "Reload page". Wait for the actual page in this window.
      async function waitForPage(url) {
        const deadline = Date.now() + 10000;
        do {
          const id = await native.evaluate((win, expected) => win.contentView.children.find(({ webContents }) =>
            webContents && !webContents.isDestroyed() && webContents.getURL() === expected && !webContents.isLoadingMainFrame(),
          )?.webContents.id, url);
          if (id) return id;
          await delay(50);
        } while (Date.now() < deadline);
        throw new Error(`Private window did not finish loading ${url}`);
      }
      const sourceContentsId = await waitForPage(source);
      const outcome = await electronApp.evaluate(({ Menu, webContents, BrowserWindow }, { sourceContentsId, target }) => {
        const originalPopup = Menu.prototype.popup;
        const sourceContents = webContents.fromId(sourceContentsId);
        const owner = BrowserWindow.getAllWindows().find((win) => win.contentView.children.some((view) => view.webContents === sourceContents));
        let displayedInOwner = false;
        Menu.prototype.popup = function selectOpenInNewTab(options) {
          displayedInOwner = options.window === owner;
          this.items.find((item) => item.label === 'Open link in new tab').click();
        };
        try {
          sourceContents.emit('context-menu', {}, { linkURL: target });
          const regular = BrowserWindow.getAllWindows().find((win) => win !== owner && win.webContents.getURL().endsWith('/index.html'));
          return { displayedInOwner, regularWebViews: regular.contentView.children.filter((view) => view.webContents).length };
        } finally {
          Menu.prototype.popup = originalPopup;
        }
      }, { sourceContentsId, target });
      assert.equal(outcome.regularWebViews, 0, 'A private link must not open in the normal window');
      assert.equal(outcome.displayedInOwner, true, 'The menu should belong to the private window');
      await privatePage.waitForFunction((url) => document.querySelector('#address').value === url, target);
      await waitForPage(target);
      assert.ok(!(await uiPage.evaluate(() => window.browser.getLibrary())).history.some((entry) => entry.url === target));
    } finally {
      await native.dispose();
    }
    console.log('PASS private context-menu navigation stays in the originating private window');
  } finally {
    await browser?.close();
    await server.close();
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
