const assert = require('node:assert/strict');
const { startFixtureServers } = require('./fixture-server');
const { launchBrowser } = require('./harness');

async function run() {
  const server = await startFixtureServers();
  let browser;
  try {
    browser = await launchBrowser({
      packaged: process.argv.includes('--packaged'),
      logName: 'tab-view-lifecycle',
    });
    const { electronApp, uiPage } = browser;
    const first = `${server.httpUrl}/normal`;
    const second = `${server.httpUrl}/page/2`;
    const attached = async (page) => {
      const native = await electronApp.browserWindow(page);
      try {
        return await native.evaluate((window) => window.contentView.children
          .map((view) => view.webContents?.getURL())
          .filter((url) => url?.startsWith('http://127.0.0.1:')));
      } finally {
        await native.dispose();
      }
    };
    async function exercise(page, restore) {
      await page.evaluate((url) => window.browser.navigate(url), first);
      await page.waitForFunction((url) => document.querySelector('#address').value === url, first);
      const newId = await page.evaluate((url) => window.browser.newTab(url), second);
      await page.waitForFunction((url) => document.querySelector('#address').value === url, second);
      await page.waitForFunction(() => document.querySelector('#reload').getAttribute('aria-label') === 'Reload page');
      assert.deepEqual(await attached(page), [second], 'Only the newly selected page should be attached');
      await page.evaluate((id) => window.browser.closeTab(id), newId);
      assert.deepEqual(await attached(page), [first]);
      if (restore) {
        await page.evaluate(() => window.browser.restoreClosedTab());
        await page.waitForFunction((url) => document.querySelector('#address').value === url, second);
        await page.waitForFunction(() => document.querySelector('#reload').getAttribute('aria-label') === 'Reload page');
        assert.deepEqual(await attached(page), [second], 'Restoring a tab must also detach the previous page');
      }
    }
    await exercise(uiPage, true);
    const privatePage = electronApp.waitForEvent('window', { timeout: 10000,
      predicate: (page) => page.waitForSelector('.tab', { timeout: 1500 }).then(() => true, () => false),
    });
    await uiPage.evaluate(() => window.browser.newPrivateWindow());
    await exercise(await privatePage, false);
    console.log('PASS only the active webpage is attached in regular and private windows');
  } finally {
    await browser?.close();
    await server.close();
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
