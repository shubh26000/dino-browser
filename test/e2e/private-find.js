const assert = require('node:assert/strict');
const { startFixtureServers } = require('./fixture-server');
const { launchBrowser } = require('./harness');

async function navigate(page, url) {
  await page.evaluate((address) => window.browser.navigate(address), url);
  await page.waitForFunction((address) => document.querySelector('#address').value === address
    && document.querySelector('#reload').getAttribute('aria-label') === 'Reload page', url);
}

async function run() {
  const server = await startFixtureServers();
  let browser;
  try {
    browser = await launchBrowser({
      packaged: process.argv.includes('--packaged'),
      logName: 'private-find',
    });
    const { electronApp, uiPage } = browser;
    await navigate(uiPage, `${server.httpUrl}/page2`);
    const privateReady = electronApp.waitForEvent('window', { timeout: 10000 });
    await uiPage.evaluate(() => window.browser.newPrivateWindow());
    const privatePage = await privateReady;
    await privatePage.locator('.tab').waitFor();
    const privateUrl = `${server.httpUrl}/normal`;
    await navigate(privatePage, privateUrl);

    const nativeWindow = await electronApp.browserWindow(privatePage);
    await nativeWindow.evaluate((win, url) => {
      const web = win.contentView.children.find((view) => view.webContents?.getURL() === url).webContents;
      win.focus();
      web.focus();
      web.sendInputEvent({ type: 'keyDown', keyCode: 'F', modifiers: ['control'] });
    }, privateUrl);
    await privatePage.locator('#find-bar').waitFor({ state: 'visible', timeout: 4000 });
    assert.ok(await uiPage.locator('#find-bar').isHidden(), 'Find should open only in the originating private window');
    await privatePage.locator('#find-query').fill('dino-fixture-ok');
    await privatePage.waitForFunction(() => document.querySelector('#find-count').textContent === '1 of 1', null, { timeout: 4000 });
    assert.equal(await uiPage.locator('#find-count').textContent(), '0 of 0');

    await privatePage.locator('#find-query').fill('Page Two');
    await privatePage.waitForFunction(() => document.querySelector('#find-count').textContent === '0 of 0', null, { timeout: 4000 });
    await nativeWindow.evaluate((win) => win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }));
    await privatePage.locator('#find-bar').waitFor({ state: 'hidden', timeout: 4000 });
    await nativeWindow.dispose();
    console.log('PASS Find uses only the selected private page and closes in its own window');
  } finally {
    await browser?.close();
    await server.close();
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
