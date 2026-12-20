'use strict';

const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function getUnusedPort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dino-p1-probe2-'));
  const profile = path.join(root, 'profile');
  const extDir = path.join(root, 'ext');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  fs.mkdirSync(profile, { recursive: true });
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  fs.mkdirSync(extDir, { recursive: true });

  const hits = [];
  const srv = http.createServer((req, res) => {
    const host = (req.headers.host || '').split(':')[0].toLowerCase();
    hits.push(`${host}${req.url}`);
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<title>Plain HTTP OK</title><h1>Loaded over HTTP</h1>');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const httpPort = srv.address().port;
  const closedPort = await getUnusedPort();

  // MV3 extension attempting chrome.webRequest or background fetch in persist:browser-session
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  fs.writeFileSync(path.join(extDir, 'manifest.json'), JSON.stringify({
    manifest_version: 3,
    name: 'Conflict Ext',
    version: '1.0.0',
    permissions: ['webRequest'],
    host_permissions: ['<all_urls>'],
    background: { service_worker: 'bg.js' },
  }));
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  fs.writeFileSync(path.join(extDir, 'bg.js'), `
    let wrInstalled = false;
    try {
      if (chrome?.webRequest?.onBeforeRequest) {
        chrome.webRequest.onBeforeRequest.addListener(() => ({ cancel: false }), { urls: ['<all_urls>'] }, []);
        wrInstalled = true;
      }
    } catch (e) { self.__wrErr = e.message; }
    self.__wrInstalled = wrInstalled;
    setTimeout(() => {
      fetch('http://doubleclick.net:${httpPort}/ext-bg-ad').catch(() => {});
      fetch('http://firstparty.test:${httpPort}/ext-bg-ok').catch(() => {});
    }, 400);
  `);

  const hostRules = 'MAP doubleclick.net 127.0.0.1, MAP firstparty.test 127.0.0.1, MAP http-fallback.test 127.0.0.1';
  const app = await _electron.launch({
    executablePath: path.join(REPO_ROOT, 'node_modules', 'electron', 'dist', 'electron.exe'),
    cwd: REPO_ROOT,
    args: ['.', `--user-data-dir=${profile}`, `--host-resolver-rules=${hostRules}`],
  });
  const ui = await app.firstWindow();
  await ui.waitForFunction(() => Boolean(window.browser));

  // 1. Test HTTPS-first fallback on refused closedPort
  await ui.evaluate((u) => window.browser.navigate(u), `http://http-fallback.test:${closedPort}/page`);
  await sleep(1500);
  const errUi = await ui.evaluate(() => ({
    buttons: [...document.querySelectorAll('#internal-page button')].map((b) => b.textContent),
    text: document.querySelector('#internal-page')?.innerText,
    address: document.querySelector('#address')?.value,
  }));
  // Try clicking fallback if present, or invoking openHttpFallback
  let fallbackErr = null;
  let afterFallback = null;
  try {
    await ui.evaluate(() => window.browser.openHttpFallback());
    await sleep(1200);
    afterFallback = await ui.evaluate(() => ({
      address: document.querySelector('#address')?.value,
      text: document.querySelector('#internal-page')?.innerText,
    }));
  } catch (e) {
    fallbackErr = e.message;
  }

  // 2. Test extension in persist:browser-session (turn on extensionSupportEnabled & inspect/install)
  await ui.evaluate(() => window.browser.updateSettings({ extensionSupportEnabled: true }));
  await app.close();

  const app2 = await _electron.launch({
    executablePath: path.join(REPO_ROOT, 'node_modules', 'electron', 'dist', 'electron.exe'),
    cwd: REPO_ROOT,
    args: ['.', `--user-data-dir=${profile}`, `--host-resolver-rules=${hostRules}`],
  });
  const ui2 = await app2.firstWindow();
  await ui2.waitForFunction(() => Boolean(window.browser));
  hits.length = 0;
  const extInfo = await app2.evaluate(async ({ session }, ePath) => {
    const s = session.fromPartition('persist:browser-session');
    try {
      const ext = await s.extensions.loadExtension(ePath, { allowFileAccess: false });
      return { loaded: true, id: ext.id };
    } catch (e) {
      return { loaded: false, err: e.message };
    }
  }, extDir);
  await sleep(1500);
  // Now navigate in a tab after extension loaded to see if Shields still blocks doubleclick.net!
  await ui2.evaluate((u) => window.browser.navigate(u), `http://firstparty.test:${httpPort}/dest`);
  await sleep(1200);
  const hitsSnapshot = [...hits];
  await app2.close();

  console.log(JSON.stringify({ errUi, fallbackErr, afterFallback, extInfo, hitsSnapshot }, null, 2));
  await srv.close();
  fs.rmSync(root, { recursive: true, force: true });
})();
