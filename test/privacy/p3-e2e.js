'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');
const { generateSelfSignedCert } = require('../e2e/self-signed-cert');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const PACKAGED = process.argv.includes('--packaged');

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function waitForPage(app, needle, timeoutMs = 8000) {
  const parts = Array.isArray(needle) ? needle : [needle];
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const found = await app.evaluate(({ webContents }, substrs) => {
      const wc = webContents.getAllWebContents().find(
        (c) => !c.isDestroyed() && substrs.every((s) => c.getURL().includes(s)),
      );
      return Boolean(wc && !wc.isLoading());
    }, parts);
    if (found) return;
    await sleep(120);
  }
  throw new Error(`Timed out waiting for ${parts.join(' & ')}`);
}

async function runP3E2E() {
  const cert = generateSelfSignedCert('norm.example');
  let httpsPort = 0;

  const httpsSrv = https.createServer({ key: cert.key, cert: cert.cert }, (req, res) => {
    const pathname = (req.url || '/').split('?')[0];
    if (pathname === '/public') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Set-Cookie': ['norm_cookie=public123; Path=/'],
      });
      res.end('<html><head><title>Normal Page</title></head><body><h1>Normal</h1></body></html>');
      return;
    }
    if (pathname === '/secret-private') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Set-Cookie': ['priv_cookie=secret999; Path=/'],
      });
      res.end(`<!doctype html><html><head><title>Secret Private Visit</title></head><body>
        <canvas id="pc" width="60" height="20"></canvas>
        <script>
          const c = document.getElementById('pc').getContext('2d');
          c.fillStyle = '#2288cc'; c.fillRect(0,0,60,20);
          window.__privCookie = document.cookie;
          window.__privCanvas = document.getElementById('pc').toDataURL();
        </script>
      </body></html>`);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('ok');
  });
  await new Promise((r) => httpsSrv.listen(0, '127.0.0.1', r));
  httpsPort = httpsSrv.address().port;

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dino-p3-e2e-'));
  const profile = path.join(root, 'profile');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  fs.mkdirSync(profile, { recursive: true });
  const executablePath = PACKAGED
    ? path.join(REPO_ROOT, 'dist', 'win-unpacked', 'Dino Browser.exe')
    : path.join(REPO_ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
  const hostRules = 'MAP norm.example 127.0.0.1, MAP priv.example 127.0.0.1';
  const baseArgs = [
    `--user-data-dir=${profile}`,
    `--host-resolver-rules=${hostRules}`,
    '--ignore-certificate-errors',
  ];
  const args = PACKAGED ? baseArgs : ['.', ...baseArgs];

  const app = await _electron.launch({ executablePath, cwd: REPO_ROOT, args });
  try {
    const ui = await app.firstWindow();
    await ui.waitForSelector('.tab');

    // 1. Navigate normal window to norm.example and set cookie
    await ui.evaluate((u) => window.browser.navigate(u), `https://norm.example:${httpsPort}/public`);
    await waitForPage(app, ['norm.example', '/public']);
    await sleep(300);

    // 2. Site Data Viewer lists norm.example with 1 cookie & clears it cleanly
    const siteData = await ui.evaluate(() => window.browser.listSiteData());
    const normEntry = siteData.find((e) => e.siteKey === 'norm.example');
    assert.ok(normEntry && normEntry.cookieCount >= 1, 'Site data viewer must list active first-party cookies');

    await ui.evaluate(() => window.browser.clearSiteData('norm.example'));
    const siteDataAfterClear = await ui.evaluate(() => window.browser.listSiteData());
    assert.equal(siteDataAfterClear.some((e) => e.siteKey === 'norm.example'), false, 'Clearing individual site data must remove its cookies');

    // 3. Open Private Window via IPC and verify isolation
    const mainWinsBefore = app.windows().filter((w) => w.url().includes('index.html')).length;
    await ui.evaluate(() => window.browser.newPrivateWindow());
    await sleep(900);
    const mainWinsAfter = app.windows().filter((w) => w.url().includes('index.html'));
    assert.equal(mainWinsAfter.length, mainWinsBefore + 1, 'Private Window must open as a separate BrowserWindow');
    const privWin = mainWinsAfter.find((w) => w !== ui);
    await privWin.waitForSelector('#private-badge', { timeout: 8000 });
    const privTheme = await privWin.evaluate(() => ({
      hasPrivateClass: document.body.classList.contains('theme-private'),
      badge: document.querySelector('#private-badge')?.textContent,
      notice: document.querySelector('.private-home-notice')?.textContent,
    }));
    assert.equal(privTheme.hasPrivateClass, true);
    assert.equal(privTheme.badge, 'Private');
    assert.match(privTheme.notice || '', /not a Tor window/i);

    await privWin.evaluate((u) => window.browser.navigate(u), `https://priv.example:${httpsPort}/secret-private`);
    await waitForPage(app, ['priv.example', '/secret-private']);
    await sleep(300);

    const privPageCheck = await app.evaluate(({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('priv.example'));
      return wc.executeJavaScript('({ c: window.__privCookie })');
    });
    assert.ok(privPageCheck.c.includes('priv_cookie=secret999'), 'Private Window first-party cookie works in its isolated memory session');

    // Verify Private Window did NOT leak cookie into primary session or History!
    const normLibrary = await ui.evaluate(() => window.browser.getLibrary());
    assert.equal(
      normLibrary.history.some((h) => h.url.includes('secret-private')),
      false,
      'Private Window navigation must NOT be recorded in History',
    );
    const normSiteData = await ui.evaluate(() => window.browser.listSiteData());
    assert.equal(
      normSiteData.some((e) => e.siteKey === 'priv.example'),
      false,
      'Private Window cookies must NOT leak into normal browser session',
    );

    // Close Private Window cleanly
    await privWin.evaluate(() => {
      setTimeout(() => { void window.browser.closeWindow(); }, 20);
    });
    await sleep(500);

    // 4. Local Shields Breakage Reporter
    await ui.evaluate((u) => window.browser.reportBreakage({
      urlOrHost: u,
      category: 'layout',
      note: 'Nav bar collapsed',
    }), `https://norm.example:${httpsPort}/checkout?secret=1`);
    const reports = await ui.evaluate(() => window.browser.getBreakageReports());
    assert.equal(reports.length, 1);
    assert.equal(reports[0].host, 'norm.example');
    assert.equal(JSON.stringify(reports[0]).includes('secret'), false);
    await ui.evaluate(() => window.browser.clearBreakageReports());
    const clearedReports = await ui.evaluate(() => window.browser.getBreakageReports());
    assert.equal(clearedReports.length, 0);

    console.log(`PASS P3 E2E (${PACKAGED ? 'packaged' : 'dev'}) — Private Windows, isolated session/no-history, Site Data Viewer, and Local Breakage Reporter verified.`);
  } finally {
    await app.close().catch(() => {});
    httpsSrv.closeAllConnections?.();
    httpsSrv.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

runP3E2E().catch((err) => {
  console.error(err);
  process.exit(1);
});
