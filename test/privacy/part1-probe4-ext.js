'use strict';

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dino-ext-wr-'));
  const prof = path.join(root, 'p');
  const ext = path.join(root, 'e');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  fs.mkdirSync(prof);
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  fs.mkdirSync(ext);

  const hits = [];
  const srv = http.createServer((req, res) => {
    const host = (req.headers.host || '').split(':')[0].toLowerCase();
    hits.push(`${host}${req.url}`);
    if (req.url === '/page') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<script src="http://doubleclick.net:${srv.address().port}/ad.js"></script><script src="http://firstparty.test:${srv.address().port}/ok.js"></script>`);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    res.end('/* ok */');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;

  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  fs.writeFileSync(path.join(ext, 'manifest.json'), JSON.stringify({
    manifest_version: 2,
    name: 'WR Ext',
    version: '1.0',
    permissions: ['webRequest', 'webRequestBlocking', '<all_urls>'],
    background: { scripts: ['bg.js'], persistent: true },
  }));
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  fs.writeFileSync(path.join(ext, 'bg.js'), `
    window.__err = null;
    try {
      chrome.webRequest.onBeforeRequest.addListener(
        (d) => { if (d.url.includes('/ok.js')) return { cancel: true }; return { cancel: false }; },
        { urls: ['<all_urls>'] },
        ['blocking']
      );
      window.__added = true;
    } catch (e) { window.__err = e.message; }
  `);

  const hostRules = 'MAP doubleclick.net 127.0.0.1, MAP firstparty.test 127.0.0.1';
  const app = await _electron.launch({
    executablePath: path.join(REPO_ROOT, 'node_modules', 'electron', 'dist', 'electron.exe'),
    cwd: REPO_ROOT,
    args: ['.', `--user-data-dir=${prof}`, `--host-resolver-rules=${hostRules}`],
  });
  const ui = await app.firstWindow();
  await ui.waitForFunction(() => Boolean(window.browser));
  await ui.evaluate(() => window.browser.updateSettings({ extensionSupportEnabled: true, httpsFirst: false }));
  await app.close();

  const app2 = await _electron.launch({
    executablePath: path.join(REPO_ROOT, 'node_modules', 'electron', 'dist', 'electron.exe'),
    cwd: REPO_ROOT,
    args: ['.', `--user-data-dir=${prof}`, `--host-resolver-rules=${hostRules}`],
  });
  const ui2 = await app2.firstWindow();
  await ui2.waitForFunction(() => Boolean(window.browser));
  const loadRes = await app2.evaluate(async ({ session }, ePath) => {
    const s = session.fromPartition('persist:browser-session');
    try {
      const l = await s.extensions.loadExtension(ePath, { allowFileAccess: false });
      return { loaded: true, id: l.id };
    } catch (e) {
      return { loaded: false, err: e.message };
    }
  }, ext);
  await sleep(600);
  const bgState = await app2.evaluate(({ session }) => {
    const s = session.fromPartition('persist:browser-session');
    return s.extensions.getAllExtensions().map((e) => ({ id: e.id, name: e.name }));
  });
  hits.length = 0;
  await ui2.evaluate((u) => window.browser.navigate(u), `http://firstparty.test:${port}/page`);
  await sleep(1200);
  console.log('EXT_WR_TEST:', JSON.stringify({ loadRes, bgState, hits }));
  await app2.close();
  await srv.close();
  fs.rmSync(root, { recursive: true, force: true });
})();
