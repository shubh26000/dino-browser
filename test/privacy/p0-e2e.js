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

async function runP0E2E() {
  const hits = [];
  const cert = generateSelfSignedCert('site.github.io');
  let httpsPort = 0;

  const handler = (req, res) => {
    const host = (req.headers.host || '').split(':')[0].toLowerCase();
    hits.push({ host, url: req.url, headers: { ...req.headers } });
    const pathname = (req.url || '/').split('?')[0];

    if (pathname === '/p0') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
<head>
  <link rel="prefetch" href="https://site.github.io:${httpsPort}/prefetched.js">
  <script>
    window.__p0 = {
      langsAtHead: Array.from(navigator.languages || []),
      langAtHead: navigator.language,
      uaAtHead: navigator.userAgent,
      hasBrowserGlobal: typeof window.browser !== 'undefined',
      hasRequire: typeof window.require !== 'undefined',
    };
  </script>
</head>
<body>
  <div id="static-ad" class="ad-banner">Static Ad</div>
  <div id="shadow-host"></div>
  <script src="https://googletagmanager.com:${httpsPort}/gtm.js"></script>
  <script src="https://connect.facebook.net:${httpsPort}/sdk.js"></script>
  <img src="https://connect.facebook.net:${httpsPort}/allowed-img.png">
  <script>
    window.__p0.staticAdDisplay = getComputedStyle(document.getElementById('static-ad')).display;
    const dyn = document.createElement('div');
    dyn.id = 'dyn-ad';
    dyn.className = 'ad-slot';
    dyn.textContent = 'Dynamic Ad';
    document.body.appendChild(dyn);
    const sh = document.getElementById('shadow-host').attachShadow({ mode: 'open' });
    const shAd = document.createElement('div');
    shAd.className = 'ad-banner';
    shAd.textContent = 'Shadow Ad';
    sh.appendChild(shAd);
    window.__p0.shadowAdRef = shAd;
  </script>
</body>
</html>`);
      return;
    }

    if (pathname === '/webrtc') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<script>
        window.__runIce = async () => {
          const c = [];
          const pc = new RTCPeerConnection({ iceServers: [] });
          pc.createDataChannel('x');
          pc.onicecandidate = (e) => { if (e.candidate) c.push(e.candidate.candidate); };
          await pc.setLocalDescription(await pc.createOffer());
          await new Promise((r) => setTimeout(r, 700));
          pc.close();
          return c;
        };
      </script>`);
      return;
    }

    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('ok');
  };

  const httpSrv = http.createServer(handler);
  const httpsSrv = https.createServer({ key: cert.key, cert: cert.cert }, handler);
  await Promise.all([
    new Promise((r) => httpSrv.listen(0, '127.0.0.1', r)),
    new Promise((r) => httpsSrv.listen(0, '127.0.0.1', r)),
  ]);
  httpsPort = httpsSrv.address().port;

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dino-p0-e2e-'));
  const profile = path.join(root, 'profile');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  fs.mkdirSync(profile, { recursive: true });
  const executablePath = PACKAGED
    ? path.join(REPO_ROOT, 'dist', 'win-unpacked', 'Dino Browser.exe')
    : path.join(REPO_ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
  const hostRules = [
    'MAP site.github.io 127.0.0.1',
    'MAP googletagmanager.com 127.0.0.1',
    'MAP connect.facebook.net 127.0.0.1',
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

    // Verify Secure DNS & WebRTC settings apply cleanly via IPC
    const updated = await ui.evaluate(() => window.browser.updateSettings({
      dnsMode: 'secure',
      dnsProvider: 'quad9',
      webrtcPolicy: 'disable_non_proxied_udp',
      alignLocaleHeaders: true,
    }));
    assert.equal(updated.dnsProvider, 'quad9');
    assert.equal(updated.webrtcPolicy, 'disable_non_proxied_udp');

    // Open /p0 page on site.github.io
    await ui.evaluate((u) => window.browser.navigate(u), `https://site.github.io:${httpsPort}/p0`);
    await sleep(1600);

    const p0Result = await app.evaluate(({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('/p0'));
      return wc.executeJavaScript(`({
        ...window.__p0,
        dynDisplay: getComputedStyle(document.getElementById('dyn-ad')).display,
        shadowDisplay: getComputedStyle(window.__p0.shadowAdRef).display,
      })`);
    });

    assert.equal(p0Result.hasBrowserGlobal, false, 'Web page must never see window.browser');
    assert.equal(p0Result.hasRequire, false, 'Web page must never see window.require');
    assert.equal(p0Result.uaAtHead.includes('Electron'), false, 'UA must hide Electron token');
    assert.equal(p0Result.uaAtHead.includes('dino-browser'), false, 'UA must hide app token');
    assert.equal(p0Result.langsAtHead.length, 1, `navigator.languages should be aligned to 1 tag, got ${JSON.stringify(p0Result.langsAtHead)}`);
    assert.equal(p0Result.staticAdDisplay, 'none', 'Static cosmetic rule must hide .ad-banner before script runs');
    assert.equal(p0Result.dynDisplay, 'none', 'MutationObserver cosmetic rule must hide dynamically inserted .ad-slot');
    assert.equal(p0Result.shadowDisplay, 'none', 'Cosmetic rule must hide shadow DOM .ad-banner');

    const firstHit = hits.find((h) => h.host === 'site.github.io' && h.url === '/p0');
    assert.ok(firstHit, 'Expected /p0 request on site.github.io');
    assert.equal(firstHit.headers['accept-language'], p0Result.langAtHead, 'Accept-Language must match navigator.language');
    assert.equal(firstHit.headers['user-agent'], p0Result.uaAtHead, 'HTTP User-Agent must match navigator.userAgent');
    assert.equal(hits.some((h) => h.host === 'googletagmanager.com'), false, 'Third-party googletagmanager script must be blocked');
    assert.equal(hits.some((h) => h.url === '/sdk.js'), false, 'connect.facebook.net script must be blocked');
    assert.equal(hits.some((h) => h.url === '/allowed-img.png'), true, 'connect.facebook.net image should not be blocked by $script rule');
    assert.equal(hits.some((h) => h.url === '/prefetched.js'), false, 'Prefetch request must be cancelled when blockPrefetch=true');

    // WebRTC disable_non_proxied_udp verification
    await ui.evaluate((u) => window.browser.navigate(u), `https://site.github.io:${httpsPort}/webrtc`);
    await sleep(800);
    const iceStrict = await app.evaluate(({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('/webrtc'));
      return wc.executeJavaScript('window.__runIce()');
    });
    assert.equal(iceStrict.length, 0, `disable_non_proxied_udp must yield 0 ICE candidates, got ${JSON.stringify(iceStrict)}`);

    console.log(JSON.stringify({ mode: PACKAGED ? 'packaged' : 'dev', status: 'P0_E2E_PASS', p0Result, iceStrictCount: iceStrict.length }));
  } finally {
    await app.close().catch(() => {});
    await Promise.all([new Promise((r) => httpSrv.close(r)), new Promise((r) => httpsSrv.close(r))]);
    fs.rmSync(root, { recursive: true, force: true });
  }
}

runP0E2E().catch((err) => {
  console.error('P0_E2E_ERROR:', err);
  process.exit(1);
});
