'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launchBrowser } = require('./harness');
const { startFixtureServers } = require('./fixture-server');

async function navigate(page, url) {
  await page.evaluate(address => window.browser.navigate(address), url);
  await page.waitForFunction(address => document.querySelector('#address').value === address
    && document.querySelector('#reload').getAttribute('aria-label') === 'Reload page', url, { timeout: 10000 });
}

async function run() {
  const output = path.resolve(__dirname, '../../dist/store');
  const folder = process.env.DINO_STORE_PAYLOAD || path.join(output, 'win-unpacked');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Checks the unpacked test payload for the external updater.
  assert(!fs.existsSync(path.join(folder, 'resources', 'app-update.yml')));
  const browser = await launchBrowser({
    installedExecutable: path.join(folder, 'Dino Browser.exe'),
    logName: 'microsoft-store',
  });
  const { electronApp, uiPage } = browser;
  let fixture;
  try {
    const runtime = await electronApp.evaluate(({ app, BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find(w => w.isVisible());
      win.unmaximize();
      win.setContentSize(1440, 900);
      return { electron: process.versions.electron, chrome: process.versions.chrome, profile: app.getPath('userData') };
    });
    console.log(runtime);
    assert.equal(runtime.electron, require('../../build/store/config').electronVersion);
    assert.equal(await electronApp.evaluate(({ app }) => app.getVersion()), require('../../package.json').version);
    assert.equal(runtime.profile, browser.profileDir);
    assert.equal(await uiPage.evaluate(async () => (await window.browser.getLibrary()).storeEdition), true);
    assert.equal(await uiPage.evaluate(async () => (await window.browser.getUpdateStatus()).state), 'store');
    assert.equal(await uiPage.evaluate(async () => (await window.browser.checkForUpdates()).state), 'store');
    await assert.rejects(uiPage.evaluate(() => window.browser.installUpdate()), /no downloaded update/);
    async function capture(name) {
      await uiPage.waitForFunction(() => window.innerWidth >= 1366 && window.innerHeight >= 768, null, { timeout: 5000 });
      await uiPage.evaluate(() => document.fonts.ready.then(() => true));
      const png = await uiPage.screenshot({
        path: path.join(output, 'listing', name + '.png'), animations: 'disabled', scale: 'css',
      });
      console.log(name, png.readUInt32BE(16), png.readUInt32BE(20));
    }
    await uiPage.mouse.move(1, 1);
    await capture('01-start');
    await uiPage.evaluate(() => window.browser.openInternal('settings'));
    const nav = uiPage.getByRole('navigation', { name: 'Settings sections' });
    await nav.waitFor();
    await capture('02-settings');
    await nav.getByRole('button', { name: 'About', exact: true }).click();
    await uiPage.getByText('Microsoft Store manages updates for this edition.').waitFor();
    assert.equal(await uiPage.getByRole('button', { name: 'Check for updates' }).count(), 0);
    assert.equal(await uiPage.getByText('Check for updates automatically').count(), 0);
    fixture = await startFixtureServers();
    const normalUrl = fixture.httpUrl + '/normal';
    await navigate(uiPage, normalUrl);
    assert.equal(await browser.evalInWebView(normalUrl, 'document.getElementById("marker").textContent'), 'dino-fixture-ok');
    await uiPage.evaluate(() => window.browser.toggleBookmark());
    await uiPage.waitForFunction(async url => (await window.browser.getLibrary()).bookmarks.some(item => item.url === url),
      normalUrl, { timeout: 5000 });
    const ready = electronApp.waitForEvent('window', { timeout: 10000 });
    await uiPage.evaluate(() => window.browser.newPrivateWindow());
    const privatePage = await ready;
    await privatePage.locator('.tab').waitFor();
    const privateUrl = fixture.httpUrl + '/page2';
    await navigate(privatePage, privateUrl);
    assert.equal(await privatePage.evaluate(() => window.browser.isPrivateWindow()), true);
    const history = await uiPage.evaluate(async () => (await window.browser.getLibrary()).history);
    assert(history.some(item => item.url === normalUrl));
    assert(!history.some(item => item.url === privateUrl));
    assert.deepEqual(browser.logs.rendererErrors, []);
    console.log('Store channel checks passed');
  } finally {
    await browser.close();
    await fixture?.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
