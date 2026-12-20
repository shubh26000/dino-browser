'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');
const { generateSelfSignedCert } = require('../e2e/self-signed-cert');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const PACKAGED = process.argv.includes('--packaged');

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function runP1E2E() {
  const hits = [];
  const cert = generateSelfSignedCert('site-a.example');
  let httpsPort = 0;

  const handler = (req, res) => {
    const host = (req.headers.host || '').split(':')[0].toLowerCase();
    const parsedUrl = new URL(req.url || '/', `https://${host}:${httpsPort}`);
    const pathname = parsedUrl.pathname;
    hits.push({ host, pathname, search: parsedUrl.search, headers: { ...req.headers } });

    if (pathname === '/store') {
      const val = parsedUrl.searchParams.get('set');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><body><script>
        if (${JSON.stringify(val)}) localStorage.setItem('tp_key', ${JSON.stringify(val)});
        window.__tpVal = localStorage.getItem('tp_key');
        if (window.parent !== window) {
          window.parent.postMessage({ type: 'tp-store', val: window.__tpVal }, '*');
        }
      </script></body></html>`);
      return;
    }

    if (pathname === '/partition') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      const mode = parsedUrl.searchParams.get('mode') || 'read';
      const qs = mode === 'set' ? '?set=fromA' : '';
      res.end(`<!doctype html><html><body>
        <script>
          window.__iframeMsgs = [];
          window.addEventListener('message', (e) => window.__iframeMsgs.push(e.data));
        </script>
        <iframe src="https://thirdparty.example:${httpsPort}/store${qs}"></iframe>
      </body></html>`);
      return;
    }

    if (pathname === '/secret/path') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Set-Cookie': ['fp_sid=firstparty; Path=/'],
      });
      res.end(`<!doctype html><html><head>
        <script>
          window.__gpc = navigator.globalPrivacyControl;
          window.__dnt = navigator.doNotTrack;
        </script>
      </head><body>
        <div id="cookie-banner" class="cookie-consent-banner">Accept all cookies</div>
        <div id="social-box" class="fb-like">Like</div>
        <div id="g-signin" class="g_id_signin">Sign in with Google</div>
        <script src="https://accounts.google.com:${httpsPort}/gsi/client"></script>
        <script src="https://tracker-cookie.example:${httpsPort}/beacon.js"></script>
        <script src="http://subcdn.example:${httpsPort}/upgraded.js"></script>
        <iframe src="https://tracker-cookie.example:${httpsPort}/set-tp-cookie"></iframe>
        <script>
          window.__gpcLoaded = window.__gpc;
        </script>
      </body></html>`);
      return;
    }

    if (pathname === '/set-tp-cookie') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Set-Cookie': ['tp_uid=blocked123; Path=/; SameSite=None; Secure'],
      });
      res.end('<html><body>tp</body></html>');
      return;
    }

    if (pathname === '/beacon.js' || pathname === '/gsi/client') {
      res.writeHead(200, { 'Content-Type': 'application/javascript' });
      if (pathname === '/gsi/client') {
        res.end('window.__googleSignInLoaded = true;');
      } else {
        res.end('window.__beaconLoaded = true;');
      }
      return;
    }

    if (pathname === '/upgraded.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript' });
      res.end('window.__upgradedSubresource = true;');
      return;
    }

    if (pathname === '/target') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><body><h1 id="ok">Target Reached</h1><div id="q">${parsedUrl.search}</div></body></html>`);
      return;
    }

    if (pathname === '/noscript') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><body>
        <h1 id="static-title">Static Content</h1>
        <script>window.__inlineRan = true;</script>
        <script src="https://noscript.example:${httpsPort}/external-script.js"></script>
        <iframe src="https://noscript.example:${httpsPort}/child-script.html"></iframe>
        <script>
          try { new Worker('https://noscript.example:${httpsPort}/worker.js'); window.__workerTried = true; } catch { window.__workerBlocked = true; }
        </script>
      </body></html>`);
      return;
    }

    if (pathname === '/child-script.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<html><body><script>window.top.__childFrameRan = true;</script></body></html>');
      return;
    }

    if (pathname === '/external-script.js' || pathname === '/worker.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript' });
      res.end('window.__extRan = true;');
      return;
    }

    if (pathname === '/forget') {
      const headers = { 'Content-Type': 'text/html; charset=utf-8' };
      if (parsedUrl.searchParams.get('write') === '1') {
        headers['Set-Cookie'] = ['ephemeral_sid=xyz; Path=/'];
      }
      res.writeHead(200, headers);
      res.end(`<!doctype html><html><body><script>
        window.__beforeCookie = document.cookie;
        window.__beforeLs = localStorage.getItem('ephemeral_key');
        if (!window.__beforeLs && '${parsedUrl.searchParams.get('write') || ''}' === '1') {
          localStorage.setItem('ephemeral_key', 'saved_secret');
        }
      </script></body></html>`);
      return;
    }

    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('ok');
  };

  const httpsSrv = https.createServer({ key: cert.key, cert: cert.cert }, handler);
  const httpSrv = http.createServer((_req, res) => {
    res.writeHead(500);
    res.end('should not hit plain HTTP');
  });
  await Promise.all([
    new Promise((r) => httpsSrv.listen(0, '127.0.0.1', r)),
    new Promise((r) => httpSrv.listen(0, '127.0.0.1', r)),
  ]);
  httpsPort = httpsSrv.address().port;

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dino-p1-e2e-'));
  const profile = path.join(root, 'profile');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  fs.mkdirSync(profile, { recursive: true });
  const executablePath = PACKAGED
    ? path.join(REPO_ROOT, 'dist', 'win-unpacked', 'Dino Browser.exe')
    : path.join(REPO_ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
  const hostRules = [
    'MAP site-a.example 127.0.0.1',
    'MAP site-b.example 127.0.0.1',
    'MAP thirdparty.example 127.0.0.1',
    'MAP tracker-cookie.example 127.0.0.1',
    'MAP subcdn.example 127.0.0.1',
    'MAP accounts.google.com 127.0.0.1',
    'MAP www.google.com 127.0.0.1',
    'MAP target.example 127.0.0.1',
    'MAP target-example.cdn.ampproject.org 127.0.0.1',
    'MAP noscript.example 127.0.0.1',
    'MAP ephemeral.example 127.0.0.1',
  ].join(', ');
  const baseArgs = [
    `--user-data-dir=${profile}`,
    `--host-resolver-rules=${hostRules}`,
    '--ignore-certificate-errors',
  ];
  const args = PACKAGED ? baseArgs : ['.', ...baseArgs];

  const app = await _electron.launch({ executablePath, cwd: REPO_ROOT, args });
  try {
    const ui = await app.firstWindow();
    await ui.waitForFunction(() => Boolean(window.browser));
    await ui.waitForSelector('.tab.active');

    // Configure P1 settings
    await ui.evaluate(() => window.browser.updateSettings({
      shieldsMode: 'standard',
      httpsMode: 'strict',
      cookiePolicy: 'block_third_party',
      gpcEnabled: true,
      dntEnabled: false,
      referrerPolicy: 'trim_cross_origin',
      blockCookieBanners: true,
      bounceProtectionEnabled: true,
      deAmpEnabled: true,
      urlCleaning: true,
    }));

    // 1. Third-party storage partitioning verification (site-a vs site-b)
    await ui.evaluate((u) => window.browser.navigate(u), `https://site-a.example:${httpsPort}/partition?mode=set`);
    await sleep(1100);
    await ui.evaluate((u) => window.browser.newTab(u), `https://site-b.example:${httpsPort}/partition?mode=read`);
    await sleep(1100);
    const partMsgs = await app.evaluate(async ({ webContents }) => {
      const wcA = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('site-a.example'));
      const wcB = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('site-b.example'));
      return {
        a: await wcA.executeJavaScript('window.__iframeMsgs'),
        b: await wcB.executeJavaScript('window.__iframeMsgs'),
      };
    });
    assert.equal(partMsgs.a[0]?.val, 'fromA', 'Iframe on site-a should read its own stored value');
    assert.equal(partMsgs.b[0]?.val, null, 'Third-party storage partitioning must prevent site-b from reading site-a iframe localStorage');

    // 2. Navigate site-a /secret/path: verifies GPC, Referrer trim, HTTPS subresource upgrade, cookie policy, cookie banner + social hiding
    await ui.evaluate((u) => window.browser.navigate(u), `https://site-a.example:${httpsPort}/secret/path?token=123`);
    await sleep(1500);

    const secCheck = await app.evaluate(({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('/secret/path'));
      return wc.executeJavaScript(`({
        gpc: window.__gpcLoaded,
        dnt: navigator.doNotTrack,
        cookieBannerDisplay: getComputedStyle(document.getElementById('cookie-banner')).display,
        socialDisplay: getComputedStyle(document.getElementById('social-box')).display,
        gSignInDisplay: getComputedStyle(document.getElementById('g-signin')).display,
        googleLoaded: Boolean(window.__googleSignInLoaded),
        upgradedSubresource: Boolean(window.__upgradedSubresource),
        fpCookie: document.cookie,
      })`);
    });
    assert.equal(secCheck.gpc, true, 'navigator.globalPrivacyControl must be true before head scripts');
    assert.notEqual(secCheck.dnt, '1', 'DNT is off by default');
    assert.equal(secCheck.cookieBannerDisplay, 'none', 'Cookie banner should be hidden');
    assert.equal(secCheck.socialDisplay, 'none', 'Facebook social widget should be hidden');
    assert.equal(secCheck.gSignInDisplay, 'none', 'Google Sign-In widget should be hidden by default');
    assert.equal(secCheck.googleLoaded, false, 'accounts.google.com/gsi script should be blocked by default');
    assert.equal(secCheck.upgradedSubresource, true, 'http://subcdn.example subresource must upgrade to HTTPS and execute');
    assert.ok(secCheck.fpCookie.includes('fp_sid=firstparty'), 'First-party cookie must remain intact');

    // Verify server headers received on cross-origin tracker-cookie.example & subcdn.example
    const tpCookieRespHit = hits.find((h) => h.host === 'tracker-cookie.example' && h.pathname === '/set-tp-cookie');
    assert.ok(tpCookieRespHit, 'set-tp-cookie iframe loaded');
    assert.equal(tpCookieRespHit.headers['sec-gpc'], '1', 'Sec-GPC: 1 header sent');
    assert.equal(tpCookieRespHit.headers.referer, `https://site-a.example:${httpsPort}/`, 'Cross-origin Referer trimmed to origin/');

    // Verify third-party cookie Set-Cookie was stripped by checking session cookies for tracker-cookie.example
    const sessionCookies = await app.evaluate(({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('site-a.example'));
      return wc.session.cookies.get({});
    });
    assert.equal(
      sessionCookies.some((c) => c.domain.includes('tracker-cookie.example')),
      false,
      'Third-party Set-Cookie must be stripped from browser session',
    );
    assert.equal(
      sessionCookies.some((c) => c.domain.includes('site-a.example') && c.name === 'fp_sid'),
      true,
      'First-party cookie must be saved in browser session',
    );

    // 3. Per-site Google Sign-In exception works when enabled for site-a.example
    await ui.evaluate(() => window.browser.setSiteOverride('site-a.example', { allowGoogleLogin: true }));
    await ui.evaluate((u) => window.browser.navigate(u), `https://site-a.example:${httpsPort}/secret/path?retry=1`);
    await sleep(1200);
    const ssoAllowed = await app.evaluate(({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('/secret/path'));
      return wc.executeJavaScript('Boolean(window.__googleSignInLoaded)');
    });
    assert.equal(ssoAllowed, true, 'Google Sign-In script should load when per-site allowGoogleLogin is enabled');

    // 4. Bounce tracking & expanded query param stripping
    await ui.evaluate(
      (u) => window.browser.navigate(u),
      `https://www.google.com:${httpsPort}/url?q=${encodeURIComponent(`https://target.example:${httpsPort}/target?fbclid=999&keep=yes`)}`,
    );
    await sleep(1100);
    const bounceHitsGoogle = hits.some((h) => h.host === 'www.google.com' && h.pathname === '/url');
    assert.equal(bounceHitsGoogle, false, 'Bounce wrapper www.google.com/url must never reach the network');
    const targetState = await app.evaluate(async ({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('target.example'));
      return wc ? { url: wc.getURL(), q: await wc.executeJavaScript("document.getElementById('q').textContent") } : null;
    });
    assert.ok(targetState?.url.includes('/target?keep=yes'), 'Redirected directly to canonical clean target');
    assert.equal(targetState?.q, '?keep=yes');

    // 5. De-AMP
    await ui.evaluate(
      (u) => window.browser.navigate(u),
      `https://target-example.cdn.ampproject.org:${httpsPort}/c/s/target.example:${httpsPort}/target?gclid=abc&ampkeep=1`,
    );
    await sleep(1100);
    const ampCacheHit = hits.some((h) => h.host.endsWith('cdn.ampproject.org'));
    assert.equal(ampCacheHit, false, 'AMP cache URL must be redirected before fetching');

    // 6. Per-site CSP Script Blocking (inline + external + child iframe)
    await ui.evaluate(() => window.browser.setSiteOverride('noscript.example', { blockScripts: true }));
    await ui.evaluate((u) => window.browser.navigate(u), `https://noscript.example:${httpsPort}/noscript`);
    await sleep(1100);
    const noscriptCheck = await app.evaluate(({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('/noscript'));
      return wc.executeJavaScript(`({
        title: document.getElementById('static-title')?.textContent,
        inlineRan: Boolean(window.__inlineRan),
        extRan: Boolean(window.__extRan),
        childFrameRan: Boolean(window.__childFrameRan),
      })`);
    });
    assert.equal(noscriptCheck.title, 'Static Content');
    assert.equal(noscriptCheck.inlineRan, false);
    assert.equal(noscriptCheck.extRan, false);
    assert.equal(noscriptCheck.childFrameRan, false);

    // 7. Forget this site when closed
    await ui.evaluate(() => window.browser.setSiteOverride('ephemeral.example', { forgetOnClose: true }));
    const readEphemeral = async (url, expression) => {
      const deadline = Date.now() + 10000;
      while (Date.now() < deadline) {
        const snapshot = await app.evaluate(({ webContents }, { url, expression }) => {
          const wc = webContents.getAllWebContents().find(c => !c.isDestroyed() && c.getURL() === url);
          if (!wc || wc.isLoadingMainFrame()) return null;
          return wc.executeJavaScript(expression);
        }, { url, expression });
        if (snapshot) return snapshot;
        await sleep(100);
      }
      throw new Error('Timed out waiting for ' + url);
    };
    const readUrl = `https://ephemeral.example:${httpsPort}/forget`;
    const writeUrl = readUrl + '?write=1';
    const ephemeralTabId = await ui.evaluate((u) => window.browser.newTab(u), writeUrl);
    const beforeClose = await readEphemeral(writeUrl, '({ ls: localStorage.getItem("ephemeral_key"), c: document.cookie })');
    assert.equal(beforeClose.ls, 'saved_secret');
    assert.ok(beforeClose.c.includes('ephemeral_sid=xyz'));

    // Close ephemeral tab and wait > 2s grace timer
    await ui.evaluate((id) => window.browser.closeTab(id), ephemeralTabId);
    await sleep(2700);
    await ui.evaluate((u) => window.browser.newTab(u), readUrl);
    const afterReopen = await readEphemeral(readUrl, '({ ls: window.__beforeLs, c: window.__beforeCookie })');
    assert.equal(afterReopen.ls, null, 'localStorage must be cleared after tab closed with forgetOnClose');
    assert.equal(afterReopen.c, '', 'Cookies must be cleared after tab closed with forgetOnClose');

    // 8. Lists manager offline/default assertion via UI IPC
    const listStatus = await ui.evaluate(() => window.browser.getListsStatus());
    assert.equal(listStatus.autoUpdatesEnabled, false, 'Automatic remote list updates must default to OFF');

    console.log(`PASS P1 E2E (${PACKAGED ? 'packaged' : 'dev'}) — partitioning, cookies, GPC, referrer, HTTPS subresources, bounce, De-AMP, CSP script block, forget-on-close, and lists status verified.`);
  } finally {
    await app.close().catch(() => {});
    httpsSrv.close();
    httpSrv.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

runP1E2E().catch((err) => {
  console.error(err);
  process.exit(1);
});
