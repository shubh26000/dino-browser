'use strict';

// Use real packaged applications and a simulated GitHub response. The network
// substitution lives only in Playwright's main-process test context.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');

async function upgrade(executablePath, file) {
  const isDeb = file.endsWith('.deb');
  const profile = path.join(os.homedir(), 'upgrade-profile');
  const target = '2.0.10';
  const name = path.basename(file);
  const tag = 'linux-v' + target + '-preview';
  const asset = 'https://github.com/shubh26000/dino-browser/releases/download/' + tag + '/' + name;
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- CI-only package fixture.
  const data = await fs.readFile(file);
  const digest = createHash('sha256').update(data).digest('hex');
  const releases = [{
    tag_name: tag, draft: false, prerelease: true, assets: [{
      name, browser_download_url: asset, state: 'uploaded', size: data.length, digest: 'sha256:' + digest,
    }],
  }];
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
    assert.equal(await ui.evaluate(async () => (await window.browser.getAbout()).version), '2.0.9');
    await ui.evaluate(() => window.browser.updateSettings({ reduceMotion: true }));
    await app.evaluate(({ shell }, setup) => {
      const originalFetch = globalThis.fetch;
      globalThis.fetch = (url, options) => {
        if (url === 'https://api.github.com/repos/shubh26000/dino-browser/releases?per_page=100&page=1') {
          return globalThis.Response.json(setup.releases);
        }
        if (url === setup.asset) {
          return new globalThis.Response(process.getBuiltinModule('fs').createReadStream(setup.file));
        }
        return originalFetch(url, options);
      };
      // Record the handoff instead of opening a GUI package manager on CI.
      if (setup.isDeb) shell.openPath = installer => {
        process.getBuiltinModule('fs').writeFileSync(setup.handoff, installer);
        return Promise.resolve('');
      };
    }, { file, asset, releases, isDeb, handoff: path.join(os.homedir(), 'installer') });
    await ui.evaluate(() => window.browser.openInternal('settings'));
    await ui.getByRole('button', { name: 'Check for updates' }).click();
    const ready = isDeb ? 'installer-ready' : 'downloaded';
    await ui.waitForFunction(async targetState => {
      const { state } = await window.browser.getUpdateStatus();
      return state === targetState || state === 'error' || state === 'not-available';
    }, ready, { timeout: 60000, polling: 150 });
    await ui.getByRole('button', { name: isDeb ? 'Open installer' : 'Restart to update' }).waitFor();
    const status = await ui.evaluate(() => window.browser.getUpdateStatus());
    assert.equal(status.state, ready, JSON.stringify(status));
    assert.equal(status.availableVersion, target);
    assert.equal(status.percent, 100);
    if (isDeb) {
      await ui.getByRole('button', { name: 'Open installer' }).click();
      await ui.waitForFunction(async () => (await window.browser.getUpdateStatus()).opened, null, { polling: 150 });
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- CI-only handoff record.
      const actual = await fs.readFile(path.join(os.homedir(), 'installer'), 'utf8');
      assert.equal(actual, path.join(profile, 'LinuxUpdates', name));
    }
  } finally {
    await app.close();
  }
  const staged = isDeb ? path.join(profile, 'LinuxUpdates', name) : executablePath;
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test compares the installed package to its fixture.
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
