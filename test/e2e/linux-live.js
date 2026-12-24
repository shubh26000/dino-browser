'use strict';

// Only the Debian GUI handoff is intercepted. The browser uses the public feed.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');

async function upgrade(executablePath, format) {
  const isDeb = format === 'installer';
  const profile = path.join(os.homedir(), 'upgrade-profile');
  const target = '2.0.10';
  const name = 'Dino-Browser-2.0.10-linux-' + (isDeb ? 'amd64-preview.deb' : 'x86_64-preview.AppImage');
  const digest = isDeb
    ? '242e9299ad046c46d3aef77d1d0c690e716e216ca356c6211f5a49c1db31fe78'
    : 'e3db2fb5b1eb3e25e3744e0c4138e771fe67b21732c7cbc22823c0bc75955bd3';
  // The restart test lets Electron relaunch its actual AppImage without
  // Playwright's injected main-process inspector arguments.
  const restart = format === 'restart';
  let launched = false;
  async function start() {
    if (restart) {
      assert.equal(process.env.GITHUB_ACTIONS, 'true');
      const { chromium } = require('playwright');
      const { setTimeout: delay } = require('node:timers/promises');
      if (!launched) {
        const child = require('node:child_process').spawn(executablePath, [
          '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=9333',
        ], { stdio: 'inherit' });
        child.on('exit', (code, signal) => console.log('Original process exit', code, signal));
        child.unref();
        launched = true;
      }
      for (let i = 0; i < 120; i++) {
        if (i === 16 || i === 80) {
          const { execFileSync } = require('node:child_process');
          const processes = execFileSync('ps', ['-eo', 'pid,ppid,comm,args'], { encoding: 'utf8' });
          console.log('Dino process check', processes.split('\\n').filter(line => /dino-browser|AppImage|AppRun/.test(line) && !line.includes('bash')).map(line => line.slice(0, 230)));
          console.log('X11 windows', execFileSync('xwininfo', ['-root', '-tree'], { encoding: 'utf8' }).slice(0, 1800));
        }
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
      executablePath, args: ['--user-data-dir=' + profile], chromiumSandbox: true, timeout: 30000,
    });
    app.process().stderr.on('data', chunk => process.stderr.write(chunk));
    return app;
  }
  const app = await start();
  try {
    const ui = await app.firstWindow();
    await ui.waitForSelector('.tab');
    assert.equal(await ui.evaluate(async () => (await window.browser.getAbout()).version), '2.0.9');
    await ui.evaluate(() => window.browser.updateSettings({ reduceMotion: true }));
    console.log('PASS started public 2.0.9', format);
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
  const next = await start();
  try {
    const ui = await next.firstWindow();
    await ui.waitForSelector('.tab');
    assert.equal(await ui.evaluate(async () => (await window.browser.getAbout()).version), target);
    assert.equal(await ui.evaluate(async () => (await window.browser.getLibrary()).settings.reduceMotion), true);
    await ui.evaluate(() => window.browser.openInternal('settings'));
    await ui.getByRole('button', { name: 'Check for updates' }).click();
    await ui.waitForFunction(async () => (await window.browser.getUpdateStatus()).state === 'not-available', null, { timeout: 45000 });
    console.log('PASS live release', name, digest, 'latest confirmed');
    console.log('PASS verified', isDeb ? 'Debian installer handoff and apt upgrade' : 'AppImage replacement on ' + format,
      'and launched', target, 'with retained settings');
  } finally {
    await next.close();
  }
}

upgrade(process.argv[2], process.argv[3]).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
