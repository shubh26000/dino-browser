'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { setTimeout: sleep } = require('node:timers/promises');
const { extractFile, uncache } = require('@electron/asar');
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
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  while (await fs.stat(exe).catch(() => null)) {
    if (Date.now() >= deadline) throw new Error('The uninstaller left the installed executable behind.');
    await sleep(300);
  }
}

async function waitForInstalledVersion(installDir, uninstall) {
  const archive = path.join(installDir, 'resources', 'app.asar');
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline) {
    try {
      uncache(archive);
      const installedVersion = JSON.parse(extractFile(archive, 'package.json').toString('utf8')).version;
      if (installedVersion === version) {
        await fs.access(uninstall);
        return;
      }
    } catch {
      // The installer can temporarily remove or lock these files during the upgrade.
    }
    await sleep(500);
  }
  throw new Error(`The automatic installer did not upgrade Dino to ${version}.`);
}

async function waitForAutomaticDownload(uiPage) {
  const deadline = Date.now() + 150000;
  let status;
  do {
    status = await uiPage.evaluate(() => window.browser.getUpdateStatus());
    if (['downloaded', 'error', 'not-available'].includes(status.state)) return status;
    await sleep(750);
  } while (Date.now() < deadline);
  throw new Error(`The automatic download did not finish: ${JSON.stringify(status)}`);
}

async function run() {
  assert.equal(process.env.GITHUB_ACTIONS, 'true', 'Use an isolated GitHub Actions runner for the real installer test.');
  assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted', 'The runner must be disposable.');
  assert.ok(process.argv[2], 'Pass the previous release installer path.');
  const previous = path.resolve(process.argv[2]);
  const previousVersion = process.argv[3] || '2.0.1';
  const automatic = process.argv.includes('--automatic');
  const startupBehavior = automatic ? 'home' : 'continue';
  const candidate = path.resolve('dist', `Dino-Browser-Setup-${version}.exe`);
  await fs.access(previous);
  if (!automatic) await fs.access(candidate);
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
    assert.equal(await browser.electronApp.evaluate(({ app }) => app.getVersion()), previousVersion);
    const url = `${fixture.httpUrl}/normal`;
    await browser.uiPage.evaluate(({ startupBehavior, automatic }) => window.browser.updateSettings(
      automatic ? { startupBehavior } : { startupBehavior, autoUpdateApp: false },
    ), { startupBehavior, automatic });
    const widgetData = {
      notes: 'Keep this note across the upgrade',
      todoItems: Array.from({ length: 50 }, (_, i) => ({ id: 'upgrade-' + i, text: 'Saved task ' + i, done: i === 1 })),
    };
    await browser.uiPage.evaluate(patch => window.browser.updateStartPage(patch), widgetData);
    await browser.uiPage.evaluate((address) => window.browser.navigate(address), url);
    await browser.uiPage.getByRole('button', { name: 'Fixture Normal', exact: true }).waitFor();
    await browser.uiPage.evaluate(() => window.browser.toggleBookmark());
    if (automatic) {
      const status = await waitForAutomaticDownload(browser.uiPage);
      assert.equal(status.state, 'downloaded', JSON.stringify(status));
      assert.equal(status.availableVersion, version);
      console.log(`PASS Dino ${previousVersion} automatically downloaded ${version} from GitHub`);
    }
    await browser.close();
    browser = null;

    if (automatic) {
      await waitForInstalledVersion(installDir, uninstall);
    } else {
      // The upgrade flag sent by electron-updater also supports older clients that omit /S.
      await runInstaller(candidate, ['--updated', `/D=${installDir}`]);
    }
    browser = await launchBrowser({ installedExecutable, userDataDir, logName: 'installer-upgraded-version' });
    assert.equal(await browser.electronApp.evaluate(({ app }) => app.getVersion()), version);
    const archive = path.join(installDir, 'resources', 'app.asar');
    uncache(archive);
    assert.deepEqual(extractFile(archive, 'assets/dino-menu.svg'), await fs.readFile('assets/dino-menu.svg'));
    await browser.uiPage.locator('#browser-menu-button.dino-menu').waitFor();
    await browser.uiPage.waitForFunction((address) => document.querySelector('#address').value === address, url);
    const library = await browser.uiPage.evaluate(() => window.browser.getLibrary());
    assert.equal(library.settings.startupBehavior, startupBehavior);
    assert.equal(library.bookmarks.some((bookmark) => bookmark.url === url), true);
    assert.equal(library.startPage.notes, widgetData.notes);
    assert.deepEqual(library.startPage.todoItems, widgetData.todoItems);
    console.log('PASS upgraded profile retained the note, 50 tasks, bookmark, startup preference and open tab');
    await browser.close();
    browser = null;

    await runInstaller(uninstall, ['/S']);
    await waitForUninstall(installedExecutable);
    await fs.access(path.join(userDataDir, 'browser-data.enc'));
    console.log(`PASS fresh ${previousVersion} install, ${automatic ? 'automatic' : 'silent'} upgrade to ${version}, profile and session retention, and uninstall`);
  } finally {
    await browser?.close();
    await fixture.close();
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
    if (await fs.stat(uninstall).catch(() => null)) {
      await runInstaller(uninstall, ['/S']);
      await waitForUninstall(installedExecutable);
    }
    await fs.rm(root, { recursive: true, force: true });
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
