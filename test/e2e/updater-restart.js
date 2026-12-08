'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { startFixtureServers } = require('./fixture-server');
const { launchBrowser } = require('./harness');

async function run() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dino-updater-restart-'));
  const server = await startFixtureServers();
  const userDataDir = path.join(root, 'profile');
  const logPath = path.join(root, 'install.json');
  const url = `${server.httpUrl}/normal`;
  let browser;
  try {
    browser = await launchBrowser({ packaged: true, userDataDir, logName: 'updater-restart' });
    const { electronApp, uiPage } = browser;
    await uiPage.evaluate(() => window.browser.updateSettings({ startupBehavior: 'continue', autoUpdateApp: false }));
    await uiPage.evaluate((address) => window.browser.navigate(address), url);
    await uiPage.waitForFunction((address) => document.querySelector('#address').value === address
      && document.querySelector('#reload').getAttribute('aria-label') === 'Reload page', url, { timeout: 6000 });
    await uiPage.evaluate(() => window.browser.newTab());
    await uiPage.evaluate(() => window.browser.openInternal('settings'));
    await uiPage.locator('#settings-section-about').waitFor({ state: 'attached', timeout: 6000 });

    await electronApp.evaluate(({ app }, logPath) => {
      const path = process.getBuiltinModule('node:path');
      const fs = process.getBuiltinModule('node:fs');
      const appRequire = process.getBuiltinModule('node:module').createRequire(path.join(app.getAppPath(), 'package.json'));
      const { autoUpdater } = appRequire('electron-updater');
      const { BrowserStore } = appRequire('./browser-store');
      const save = BrowserStore.prototype.save;
      let saved = false;
      BrowserStore.prototype.save = async function saveForRestart(...args) {
        const result = await save.apply(this, args);
        saved = true;
        return result;
      };
      // Capture native launch arguments without replacing the running checkout.
      autoUpdater.downloadedUpdateHelper = { file: 'fixture.exe', downloadedFileInfo: {} };
      autoUpdater.doInstall = (options) => {
        fs.writeFileSync(logPath, JSON.stringify({ ...options, saved }));
        return true;
      };
      autoUpdater.emit('update-downloaded', { version: '99.0.0' });
    }, logPath);
    await uiPage.getByRole('button', { name: 'About', exact: true }).click();
    const closing = electronApp.waitForEvent('close', { timeout: 10000 });
    await uiPage.getByRole('button', { name: 'Restart to update' }).click().catch((error) => {
      if (!uiPage.isClosed()) throw error;
    });
    await closing;
    const install = JSON.parse(await fs.readFile(logPath, 'utf8'));
    console.log(JSON.stringify(install));
    assert.equal(install.isSilent, true, 'Restart to update must request a silent NSIS upgrade');
    assert.equal(install.isForceRunAfter, true, 'The updater must reopen Dino after installing');
    assert.equal(install.saved, true, 'The profile must be saved before the installer can replace Dino');
    await browser.close();

    browser = await launchBrowser({ packaged: true, userDataDir, logName: 'updater-reopened' });
    await browser.uiPage.waitForFunction((address) => document.querySelector('#address').value === address,
      url, { timeout: 6000 });
  } finally {
    await browser?.close();
    await server.close();
    await fs.rm(root, { recursive: true, force: true });
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
