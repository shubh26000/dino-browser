'use strict';

const fs = require('node:fs');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');
const { generateSelfSignedCert } = require('../e2e/self-signed-cert');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dino-p1-probe3-'));
  const profile = path.join(root, 'profile');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  fs.mkdirSync(profile, { recursive: true });

  const hits = [];
  const certPair = generateSelfSignedCert('firstparty.test');
  let httpsPort = 0;
  const srv = https.createServer({ key: certPair.key, cert: certPair.cert }, (req, res) => {
    const host = (req.headers.host || '').split(':')[0].toLowerCase();
    hits.push(`${host}${req.url}`);
    if (req.url === '/page') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<title>SW Page</title>
        <script src="https://doubleclick.net:${httpsPort}/page-script.js"></script>
        <script>
          window.__loadedAd = false;
          navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready);
        </script>`);
      return;
    }
    if (req.url === '/page-script.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript' });
      res.end('window.__loadedAd = true;');
      return;
    }
    if (req.url === '/sw.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript' });
      res.end(`
        self.addEventListener('install', (e) => {
          self.skipWaiting();
          e.waitUntil(fetch('https://doubleclick.net:${httpsPort}/sw-only-ad').catch(() => {}));
        });
      `);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('ok');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  httpsPort = srv.address().port;

  const hostRules = 'MAP doubleclick.net 127.0.0.1, MAP firstparty.test 127.0.0.1';
  const app = await _electron.launch({
    executablePath: path.join(REPO_ROOT, 'node_modules', 'electron', 'dist', 'electron.exe'),
    cwd: REPO_ROOT,
    args: ['.', `--user-data-dir=${profile}`, `--host-resolver-rules=${hostRules}`, '--ignore-certificate-errors'],
  });
  const ui = await app.firstWindow();
  await ui.waitForFunction(() => Boolean(window.browser));

  // Track exact onBeforeRequest counts seen in Electron vs UI counter
  await ui.evaluate((u) => window.browser.navigate(u), `https://firstparty.test:${httpsPort}/page`);
  await sleep(1500);
  const beforeEx = await ui.evaluate(() => ({
    badge: document.querySelector('#shields-count')?.textContent,
    badgeHidden: document.querySelector('#shields-count')?.hidden,
  }));
  const loadedAdBefore = await app.evaluate(({ webContents }) => {
    const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('/page'));
    return wc.executeJavaScript('window.__loadedAd');
  });
  const hitsBefore = [...hits];

  // Add exception for firstparty.test and reload
  hits.length = 0;
  await ui.evaluate(() => window.browser.updateSettings({ shieldExceptions: ['firstparty.test'] }));
  await ui.evaluate(() => window.browser.reload());
  await sleep(1500);
  const afterEx = await ui.evaluate(() => ({
    badge: document.querySelector('#shields-count')?.textContent,
    shieldsOffClass: document.querySelector('#shields-button')?.classList.contains('shields-off'),
  }));
  const loadedAdAfter = await app.evaluate(({ webContents }) => {
    const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('/page'));
    return wc.executeJavaScript('window.__loadedAd');
  });
  const hitsAfter = [...hits];

  // Check Shields stats + bandwidth/time estimates via getLibrary
  const lib = await ui.evaluate(() => window.browser.getLibrary());
  await app.close();
  await srv.close();
  fs.rmSync(root, { recursive: true, force: true });

  console.log(JSON.stringify({
    beforeEx,
    loadedAdBefore,
    hitsBefore,
    afterEx,
    loadedAdAfter,
    hitsAfter,
    shieldsStats: lib.shieldsStats,
    shieldExceptions: lib.settings.shieldExceptions,
  }, null, 2));
})();
