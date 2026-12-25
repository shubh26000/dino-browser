'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');

async function verify(executablePath) {
  const wayland = process.env.XDG_SESSION_TYPE === 'wayland';
  const kde = process.env.XDG_CURRENT_DESKTOP === 'KDE';
  if (wayland) assert.ok(process.env.WAYLAND_DISPLAY && !process.env.DISPLAY);
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'dino-linux-'));
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<title>Dino Linux fixture</title><p>Local page</p>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/linux-preview';
  try {
    for (const first of [true, false]) {
      const app = await _electron.launch({
        executablePath,
        args: ['--user-data-dir=' + profile, ...(wayland ? ['--ozone-platform=wayland'] : []), ...(first ? [url + '/first', url] : [])],
        chromiumSandbox: true,
        timeout: 30000,
      });
      app.process().stderr.on('data', data => process.stderr.write(data));
      try {
        const ui = await app.firstWindow({ timeout: 30000 });
        await ui.waitForSelector('.tab');
        const info = await app.evaluate(({ app, safeStorage }) => ({
          packaged: app.isPackaged,
          backend: safeStorage.getSelectedStorageBackend(),
          sandbox: !app.commandLine.hasSwitch('no-sandbox'),
        }));
        assert.deepEqual(info, { packaged: true, backend: kde ? 'kwallet5' : 'gnome_libsecret', sandbox: true });
        console.log('Desktop', process.env.XDG_CURRENT_DESKTOP, wayland ? 'Wayland' : 'X11', info);
        assert.equal(await ui.evaluate(() => window.browser.linuxPreview), true);
        const format = executablePath.endsWith('.AppImage') ? 'AppImage' : 'deb';
        if (format === 'AppImage' && !process.env.APPIMAGE_EXTRACT_AND_RUN) {
          const exe = await app.evaluate(() => process.execPath);
          const mounts = await fs.readFile('/proc/self/mountinfo', 'utf8');
          assert.ok(mounts.split('\n').some(line => exe.startsWith(line.split(' ')[4] + '/') &&
            (line.includes(' - fuse.') || line.includes(' - fuse '))), 'Expected a mounted AppImage');
          console.log('PASS mounted AppImage', exe);
        }
        assert.equal(await ui.evaluate(async () => (await window.browser.getUpdateStatus()).format), format);
        if (first) {
          await ui.waitForFunction(async u => (await window.browser.getLibrary()).history.some(h => h.url === u), url);
          await ui.waitForFunction(() => document.querySelectorAll('.tab').length === 2);
          await ui.waitForFunction(expected => document.querySelector('#address').value === expected, url);
          await ui.evaluate(() => window.browser.toggleBookmark());
          await app.evaluate(({ app }, link) => {
            app.emit('second-instance', {}, ['dino-browser', '--foreground', link, link + '?extra']);
          }, url + '/external');
          await ui.waitForFunction(() => document.querySelectorAll('.tab').length === 4);
          await ui.evaluate(() => window.browser.openInternal('settings'));
          await ui.getByRole('button', { name: 'Check for updates' }).waitFor({ state: 'attached' });
          await ui.getByText(format === 'deb' ? 'Debian preview.' : 'AppImage preview.', { exact: false }).waitFor({ state: 'attached' });
          await ui.getByText('Spatial and output', { exact: true }).first().waitFor({ state: 'attached' });
          assert.equal(await ui.getByText('Open Windows Sound settings').count(), 0);
          await ui.locator('#settings-section-sound').getByText('Open system sound settings').waitFor({ state: 'attached' });
        } else {
          const library = await ui.evaluate(() => window.browser.getLibrary());
          assert.ok(library.bookmarks.some(b => b.url === url), 'Bookmark missing after restart');
          await ui.evaluate(() => window.browser.newTab());
          await ui.waitForSelector('.home-search-input');
          await ui.screenshot({ path: 'dist/linux-start.png', animations: 'disabled' });
        }
      } finally {
        await app.close();
      }
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Isolated test profile.
      const data = await fs.readFile(path.join(profile, 'browser-data.enc'), 'utf8');
      assert.ok(data.startsWith('ChromiumBrowserEncrypted:v1\n'));
      assert.ok(!data.includes(url));
    }
    console.log('PASS Linux package, URL launch, sandbox, update controls, encryption and bookmark restore');
  } finally {
    server.close();
    await fs.rm(profile, { recursive: true, force: true });
  }
}

verify(process.argv[2]).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
