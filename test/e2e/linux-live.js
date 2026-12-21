'use strict';

// Exercise the real GitHub release feed from an updater-capable build
// numbered below the first Linux release solely for this CI test.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');

async function upgrade(executablePath, format) {
  const isDeb = format === 'deb';
  const profile = path.join(os.homedir(), 'upgrade-profile');
  const target = '2.0.9';
  const name = 'Dino-Browser-2.0.9-linux-' + (isDeb ? 'amd64-preview.deb' : 'x86_64-preview.AppImage');
  const digest = isDeb
    ? 'aeb78487650712a461cee70d6532cdd485ada169c7d7dea6d11794a462f4cfc0'
    : '05e10b5cdd199735d9f954e7a862b5014d1c59f57f2ca6394e4798ad7cdc0e44';
  async function start() {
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
    assert.equal(await ui.evaluate(async () => (await window.browser.getAbout()).version), '2.0.8');
    await ui.evaluate(() => window.browser.updateSettings({ reduceMotion: true }));
    await app.evaluate(({ shell }, setup) => {
      // Record the handoff instead of opening a GUI package manager on CI.
      if (setup.isDeb) shell.openPath = installer => {
        globalThis.dinoHandoff = installer;
        return Promise.resolve('');
      };
    }, { isDeb });
    await ui.evaluate(() => window.browser.openInternal('settings'));
    await ui.getByRole('button', { name: 'Check for updates' }).click();
    const ready = isDeb ? 'installer-ready' : 'downloaded';
    await ui.getByRole('button', { name: isDeb ? 'Open installer' : 'Restart to update' }).waitFor({ timeout: 150000 });
    const status = await ui.evaluate(() => window.browser.getUpdateStatus());
    assert.equal(status.state, ready, JSON.stringify(status));
    assert.equal(status.availableVersion, target);
    assert.equal(status.percent, 100);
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
    console.log('PASS verified', isDeb ? 'Debian installer handoff and apt upgrade' : 'AppImage replacement on exit',
      'and launched', target, 'with retained settings');
  } finally {
    await next.close();
  }
}

upgrade(process.argv[2], process.argv[3]).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
