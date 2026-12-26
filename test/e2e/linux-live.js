'use strict';

// Only the Debian GUI handoff is intercepted. The browser uses the public feed.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');

const fuse = process.env.DINO_REQUIRE_FUSE === '1';
const mounts = new Set();

function processExecutable(pid) {
  assert.match(String(pid), /^\d+$/);
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Numeric PID of the tested browser on the isolated runner.
  return fs.realpath('/proc/' + pid + '/exe');
}

async function checkMount(pid, stage) {
  assert.ok(!process.env.APPIMAGE_EXTRACT_AND_RUN);
  const exe = await processExecutable(pid);
  const info = await fs.readFile('/proc/self/mountinfo', 'utf8');
  const match = info.split('\n').find(line => exe.startsWith(line.split(' ')[4] + '/') && (line.includes(' - fuse.') || line.includes(' - fuse ')));
  assert.ok(match, 'Expected an actual FUSE mount for ' + exe);
  mounts.add(match.split(' ')[4]);
  console.log('PASS FUSE', stage, exe, match.split(' - ')[1]);
}

async function upgrade(executablePath, format) {
  const isDeb = format === 'installer';
  const profile = path.join(os.homedir(), 'upgrade-profile');
  const target = '2.0.12';
  const name = 'Dino-Browser-2.0.12-linux-' + (isDeb ? 'amd64-preview.deb' : 'x86_64-preview.AppImage');
  const digest = isDeb
    ? 'cdd5eeb1b223c1c41838dadc3d4a429cfb0c1f0904eb7273412ff2d5f183a502'
    : '333fb39db655f1048203c9c4a461de9e490f656441924610ab2a71ad602954f6';
  // The restart test lets Electron relaunch its actual AppImage without
  // Playwright's injected main-process inspector arguments.
  const restart = format === 'restart';
  const client = 'public 2.0.11';
  let launched = false;
  async function start() {
    if (restart && !launched) {
      assert.equal(process.env.GITHUB_ACTIONS, 'true');
      const { chromium } = require('playwright');
      const { setTimeout: delay } = require('node:timers/promises');
      {
        const child = require('node:child_process').spawn(executablePath, [
          '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=9333',
        ], { stdio: 'inherit' });
        child.on('exit', (code, signal) => console.log('Original process exit', code, signal));
        child.unref();
        launched = true;
      }
      for (let i = 0; i < 120; i++) {
        const browser = await chromium.connectOverCDP('http://127.0.0.1:9333', { timeout: 2000 }).catch(() => null);
        if (browser) {
          const ui = browser.contexts()[0].pages().find(page => page.url().endsWith('/index.html'));
          if (ui) return {
            firstWindow: () => ui,
            close: async () => {
              if (browser.isConnected()) await ui.evaluate(() => window.browser.closeWindow()).catch(() => {});
              await browser.close();
            },
          };
          await browser.close();
        }
        await delay(250);
      }
      throw new Error('Could not attach to the running AppImage');
    }
    const app = await _electron.launch({
      executablePath, args: restart ? [] : ['--user-data-dir=' + profile], chromiumSandbox: true, timeout: 30000,
    });
    app.process().stderr.on('data', chunk => process.stderr.write(chunk));
    return app;
  }
  const app = await start();
  try {
    const ui = await app.firstWindow();
    await ui.waitForSelector('.tab');
    assert.equal(await ui.evaluate(async () => (await window.browser.getAbout()).version), '2.0.11');
    await ui.evaluate(() => window.browser.updateSettings({ reduceMotion: true }));
    await ui.evaluate(() => window.browser.updateStartPage({ wallpaper: 'alpine-lake', notes: 'Linux upgrade fixture' }));
    if (fuse) {
      const pid = restart
        ? require('node:child_process').execFileSync('xdotool', ['search', '--sync', '--onlyvisible', '--name', '^Dino Browser', 'getwindowpid'], { encoding: 'utf8', timeout: 10000 }).trim()
        : await app.evaluate(() => process.pid);
      await checkMount(pid, '2.0.11');
    }
    console.log('PASS started', client, format);
    if (isDeb) await app.evaluate(({ shell }) => {
      // Record the handoff instead of opening a GUI package manager on CI.
      shell.openPath = installer => {
        globalThis.dinoHandoff = installer;
        return Promise.resolve('');
      };
    });
    await ui.evaluate(() => window.browser.openInternal('settings'));
    await ui.getByRole('button', { name: 'Check for updates' }).click();
    const ready = isDeb ? 'installer-ready' : 'downloaded';
    await ui.getByRole('button', { name: isDeb ? 'Open installer' : 'Restart to update' }).waitFor({ timeout: 150000 });
    const status = await ui.evaluate(() => window.browser.getUpdateStatus());
    assert.equal(status.state, ready, JSON.stringify(status));
    assert.equal(status.availableVersion, target);
    assert.equal(status.percent, 100);
    console.log('PASS verified public feed', status);
    if (restart) {
      const closed = ui.waitForEvent('close', { timeout: 30000 });
      await ui.getByRole('button', { name: 'Restart to update' }).click();
      await closed;
    }
    if (isDeb) {
      await ui.getByRole('button', { name: 'Open installer' }).click();
      await ui.getByText('Finish installation in your package manager', { exact: false }).waitFor();
      const actual = await app.evaluate(() => globalThis.dinoHandoff);
      assert.equal(actual, path.join(profile, 'LinuxUpdates', name));
    }
  } finally {
    await app.close();
  }
  const staged = isDeb ? path.join(profile, 'LinuxUpdates', name) : executablePath;
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test compares the installed package to the pinned release digest.
  assert.equal(createHash('sha256').update(await fs.readFile(staged)).digest('hex'), digest);
  if (isDeb) {
    // Run only in the disposable worker. Verify the exact file passed to the
    // installer, then let apt perform the authenticated package transaction.
    assert.equal(process.env.GITHUB_ACTIONS, 'true');
    const { execFileSync } = require('node:child_process');
    execFileSync('sudo', ['apt-get', 'install', '-y', staged], { stdio: 'inherit' });
  }
  async function verifyNewWindow() {
    // Identify
    // the new window on this isolated display before starting any new client.
    const { execFileSync } = require('node:child_process');
    const { setTimeout: delay } = require('node:timers/promises');
    const xdo = (...args) => execFileSync('xdotool', args, { encoding: 'utf8', timeout: 35000 }).trim();
    const id = xdo('search', '--sync', '--onlyvisible', '--name', '^Dino Browser').split('\n')[0];
    const pid = xdo('getwindowpid', id);
    assert.match(pid, /^\d+$/);
    const exe = await processExecutable(pid);
    console.log('Relaunched Dino window', id, pid, exe);
    if (fuse) await checkMount(pid, '2.0.12 automatic restart');
    const extracted = await fs.mkdtemp(path.join(os.tmpdir(), 'dino-release-check-'));
    const env = { ...process.env };
    delete env.APPIMAGE_EXTRACT_AND_RUN;
    execFileSync(executablePath, ['--appimage-extract'], { cwd: extracted, env, stdio: 'ignore' });
    const asar = 'resources/app.asar';
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Compare the app.asar of the two test installations.
    const hash = async file => createHash('sha256').update(await fs.readFile(file)).digest('hex');
    const running = await hash(path.join(path.dirname(exe), asar));
    assert.equal(running, await hash(path.join(extracted, 'squashfs-root', asar)));
    console.log('PASS automatic restart matched 2.0.12 app.asar', running);
    // Close through the keyboard and reopen the same default profile to
    // inspect the About version, settings and feed via Playwright.
    for (let i = 0; i < 30; i++) {
      await delay(500);
      if (!await processExecutable(pid).catch(() => null)) break;
      if (i % 6 === 0) xdo('windowfocus', '--sync', id, 'key', '--clearmodifiers', 'ctrl+w');
    }
    assert.equal(await processExecutable(pid).catch(() => null), null);
  }
  if (restart) await verifyNewWindow();
  if (restart) {
    // This is the actual replaced public file. Allow no manual fallback for
    // the new restart implementation shipped in the target release.
    launched = false;
    const upgraded = await start();
    try {
      const ui = await upgraded.firstWindow();
      await ui.waitForSelector('.tab');
      assert.equal(await ui.evaluate(async () => (await window.browser.getAbout()).version), target);
      assert.equal(await ui.evaluate(async () => (await window.browser.getLibrary()).settings.reduceMotion), true);
      const closed = ui.waitForEvent('close', { timeout: 30000 });
      console.log('Testing native restart from', target);
      await ui.evaluate(() => { void window.browser.restart(); });
      await closed;
    } finally {
      await upgraded.close();
    }
    await verifyNewWindow();
    console.log('PASS published 2.0.12 automatically restarted without assistance');
  }
  const next = await start();
  try {
    const ui = await next.firstWindow();
    await ui.waitForSelector('.tab');
    assert.equal(await ui.evaluate(async () => (await window.browser.getAbout()).version), target);
    assert.equal(await ui.evaluate(async () => (await window.browser.getLibrary()).settings.reduceMotion), true);
    await ui.evaluate(() => window.browser.openInternal('settings'));
    await ui.getByRole('button', { name: 'Check for updates' }).click();
    await ui.waitForFunction(async () => (await window.browser.getUpdateStatus()).state === 'not-available', null, { timeout: 45000 });
    if (fuse) await checkMount(await next.evaluate(() => process.pid), '2.0.12 reopened');
    console.log('PASS live release', name, digest, 'latest confirmed');
    const { startPage } = await ui.evaluate(() => window.browser.getLibrary());
    assert.equal(startPage.notes, 'Linux upgrade fixture');
    assert.equal(startPage.wallpaper, 'alpine-lake');
    assert.equal(startPage.rotateWallpapers, false);
    console.log('PASS Quick Notes and pinned wallpaper retained');
    const sound = ui.locator('#settings-section-sound');
    const navigation = ui.getByRole('navigation', { name: 'Settings sections' });
    await navigation.getByRole('button', { name: 'Sound', exact: true }).click();
    const toggle = sound.getByRole('checkbox', { name: 'Enable EQ' });
    await toggle.check();
    const preset = sound.locator('.sound-actions select').first();
    await preset.selectOption({ label: 'Rock' });
    assert.equal(await preset.inputValue(), 'rock');
    assert.equal(await toggle.isChecked(), true);
    await sound.getByText('Spatial and output', { exact: true }).click();
    assert.equal(await sound.getByRole('button', { name: 'Open system sound settings' }).count(), 1);
    console.log('PASS equalizer, preset and desktop sound shortcut');
    console.log('PASS verified', isDeb ? 'Debian installer handoff and apt upgrade' : 'AppImage replacement on ' + format,
      'and launched', target, 'with retained settings');
  } finally {
    await next.close();
  }
  if (fuse) {
    const { setTimeout: delay } = require('node:timers/promises');
    for (let i = 0; i < 50; i++) {
      const info = await fs.readFile('/proc/self/mountinfo', 'utf8');
      if (![...mounts].some(dir => info.includes(' ' + dir + ' '))) {
        console.log('PASS all Dino FUSE mounts released after exit');
        return;
      }
      await delay(100);
    }
    throw new Error('An AppImage mount was left behind');
  }
}

upgrade(process.argv[2], process.argv[3]).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
