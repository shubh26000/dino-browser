'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs/promises');
const { launchBrowser } = require('./harness');

async function verify() {
  const root = process.env.RUNNER_TEMP;
  const userDataDir = path.join(root, 'upgrade-profile');
  const exe = 'Dino Browser.app/Contents/MacOS/Dino Browser';
  const start = folder => launchBrowser({ installedExecutable: path.join(root, folder, exe), userDataDir });
  const old = await start('old');
  const dmg = path.join(userDataDir, 'MacUpdates', 'Dino-Browser-2.0.7-macOS-arm64-preview.dmg');
  try {
    const ui = old.uiPage;
    assert.equal((await ui.evaluate(() => window.browser.getAbout())).version, '2.0.6');
    await ui.evaluate(() => window.browser.updateSettings({ macGlass: 'clear' }));
    await ui.evaluate(() => window.browser.openInternal('settings'));
    await ui.evaluate(() => window.browser.checkForUpdates());
    await ui.waitForFunction(async () => (await window.browser.getUpdateStatus()).state === 'installer-ready', null, { timeout: 120000 });
    await ui.getByRole('button', { name: 'Open installer' }).waitFor();
    assert.equal((await ui.evaluate(() => window.browser.getUpdateStatus())).availableVersion, '2.0.7');
    execFileSync('hdiutil', ['verify', dmg]);
    execFileSync('xattr', ['-p', 'com.apple.quarantine', dmg]);
    console.log('Public 2.0.6 downloaded 2.0.7 and offered Open installer');
  } finally {
    await old.electronApp.close();
  }
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  await fs.rename(path.join(root, 'old/Dino Browser.app'), path.join(root, 'previous.app'));
  const mount = path.join(root, 'image');
  execFileSync('hdiutil', ['attach', '-readonly', '-nobrowse', '-mountpoint', mount, dmg]);
  try {
    execFileSync('ditto', [path.join(mount, 'Dino Browser.app'), path.join(root, 'old/Dino Browser.app')]);
  } finally {
    execFileSync('hdiutil', ['detach', mount]);
  }
  console.log('Reopening at original application path');
  const next = await start('old');
  try {
    assert.equal((await next.uiPage.evaluate(() => window.browser.getAbout())).version, '2.0.7');
    assert.equal((await next.uiPage.evaluate(() => window.browser.getLibrary())).settings.macGlass, 'clear');
    console.log('Public 2.0.7 launched and retained 2.0.6 preferences');
  } finally {
    await next.electronApp.close();
  }
}
setTimeout(() => process.exit(1), 240000).unref();
verify().catch(error => { console.error(error); process.exit(1); });
