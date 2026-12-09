const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { startFixtureServers } = require('./fixture-server');
const { launchBrowser } = require('./harness');

async function run() {
  const packaged = process.argv.includes('--packaged');
  const prefix = path.join(os.tmpdir(), 'dino-restart-regression-');
  const userDataDir = await fs.mkdtemp(prefix);
  const server = await startFixtureServers();
  let browser;
  try {
    browser = await launchBrowser({ packaged, userDataDir, logName: 'toolbar-restart-before' });
    const { electronApp, uiPage } = browser;
    const url = `${server.httpUrl}/page2`;
    await uiPage.evaluate(() => window.browser.updateSettings({ startupBehavior: 'continue' }));
    await uiPage.evaluate((address) => window.browser.navigate(address), url);
    await uiPage.waitForFunction((address) => document.querySelector('#address').value === address
      && document.querySelector('#reload').getAttribute('aria-label') === 'Reload page', url);
    await electronApp.evaluate(({ app }) => {
      // The harness starts the replacement process with the same disposable profile.
      app.relaunch = () => {};
    });
    const opened = electronApp.waitForEvent('window', { timeout: 5000 });
    await uiPage.locator('#extensions-button').click();
    const panel = await opened;
    await panel.getByRole('button', { name: 'Enable extension support' }).click();
    const closing = electronApp.waitForEvent('close', { timeout: 10000 });
    await panel.getByRole('button', { name: 'Restart browser' }).click().catch((error) => {
      if (!panel.isClosed()) throw error;
    });
    await closing;
    await browser.close();

    browser = await launchBrowser({ packaged, userDataDir, logName: 'toolbar-restart-after' });
    assert.equal((await browser.uiPage.evaluate(() => window.browser.getLibrary())).settings.extensionSupportEnabled, true);
    await browser.uiPage.waitForFunction((address) => document.querySelector('#address').value === address, url, { timeout: 5000 });
    console.log('PASS restarting from the extension toolbar flushes the current tabs to the saved session');
  } finally {
    await browser?.close();
    await server.close();
    if (path.resolve(userDataDir).startsWith(path.resolve(prefix))) {
      await fs.rm(userDataDir, { recursive: true, force: true });
    }
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
