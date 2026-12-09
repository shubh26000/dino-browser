'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { setTimeout: sleep } = require('node:timers/promises');
const { version } = require('../../package.json');
const { launchBrowser } = require('./harness');
const { startFixtureServers } = require('./fixture-server');

function runInstaller(exe, args) {
  return new Promise((resolve, reject) => {
    // NSIS takes /D and its unquoted path from the end of the command line.
    const child = spawn(exe, args, {
      argv0: `"${exe}"`,
      windowsVerbatimArguments: true,
      timeout: 120000,
    });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`${path.basename(exe)} failed (${code ?? signal}).`));
    });
  });
}

async function waitForUninstall(exe) {
  const deadline = Date.now() + 30000;
  while (await fs.stat(exe).catch(() => null)) {
    if (Date.now() >= deadline) throw new Error('The uninstaller left the installed executable behind.');
    await sleep(300);
  }
}

async function run() {
  assert.equal(process.env.GITHUB_ACTIONS, 'true', 'Use an isolated GitHub Actions runner for the real installer test.');
  assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted', 'The runner must be disposable.');
  assert.ok(process.argv[2], 'Pass the previous release installer path.');
  const previous = path.resolve(process.argv[2]);
  const candidate = path.resolve('dist', `Dino-Browser-Setup-${version}.exe`);
  await fs.access(previous);
  await fs.access(candidate);
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dino-installed-'));
  const installDir = path.join(root, 'installation');
  const installedExecutable = path.join(installDir, 'Dino Browser.exe');
  const uninstall = path.join(installDir, 'Uninstall Dino Browser.exe');
  const userDataDir = path.join(root, 'profile');
  const fixture = await startFixtureServers();
  let browser;
  try {
    await runInstaller(previous, ['/S', `/D=${installDir}`]);
    browser = await launchBrowser({ installedExecutable, userDataDir, logName: 'installer-old-version' });
    assert.equal(await browser.electronApp.evaluate(({ app }) => app.getVersion()), '2.0.1');
    const url = `${fixture.httpUrl}/normal`;
    await browser.uiPage.evaluate(() => window.browser.updateSettings({ startupBehavior: 'continue', autoUpdateApp: false }));
    await browser.uiPage.evaluate((address) => window.browser.navigate(address), url);
    await browser.uiPage.getByRole('button', { name: 'Fixture Normal', exact: true }).waitFor();
    await browser.uiPage.evaluate(() => window.browser.toggleBookmark());
    await browser.close();
    browser = null;

    // The upgrade flag sent by electron-updater also supports older clients that omit /S.
    await runInstaller(candidate, ['--updated', `/D=${installDir}`]);
    browser = await launchBrowser({ installedExecutable, userDataDir, logName: 'installer-upgraded-version' });
    assert.equal(await browser.electronApp.evaluate(({ app }) => app.getVersion()), version);
    await browser.uiPage.waitForFunction((address) => document.querySelector('#address').value === address, url);
    const library = await browser.uiPage.evaluate(() => window.browser.getLibrary());
    assert.equal(library.settings.startupBehavior, 'continue');
    assert.equal(library.bookmarks.some((bookmark) => bookmark.url === url), true);
    await browser.close();
    browser = null;

    await runInstaller(uninstall, ['/S']);
    await waitForUninstall(installedExecutable);
    await fs.access(path.join(userDataDir, 'browser-data.enc'));
    console.log(`PASS fresh 2.0.1 install, silent upgrade to ${version}, profile and session retention, and uninstall`);
  } finally {
    await browser?.close();
    await fixture.close();
    if (await fs.stat(uninstall).catch(() => null)) {
      await runInstaller(uninstall, ['/S']);
      await waitForUninstall(installedExecutable);
    }
    await fs.rm(root, { recursive: true, force: true });
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
