'use strict';

const fs = require('node:fs');
const fsPromises = require('node:fs/promises');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { _electron } = require('playwright');
const { generateSelfSignedCert } = require('../e2e/self-signed-cert');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const LOG_DIR = path.join(REPO_ROOT, 'docs', 'privacy', 'logs');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(fn, timeoutMs = 8000, label = 'condition') {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const val = await fn().catch(() => null);
    if (val) return val;
    await sleep(100);
  }
  throw new Error(`Timeout waiting for ${label}`);
}

function startAuditServer() {
  const hits = [];
  const wsHits = [];
  const certPair = generateSelfSignedCert('firstparty.test');
  let httpsPort = 0;

  const requestHandler = (req, res) => {
    const scheme = req.socket.encrypted ? 'https' : 'http';
    const hostHeader = (req.headers.host || '').split(':')[0].toLowerCase();
    const fullUrl = `${scheme}://${req.headers.host || '127.0.0.1'}${req.url}`;
    hits.push({
      ts: Date.now(),
      scheme,
      method: req.method,
      host: hostHeader,
      url: req.url,
      fullUrl,
      headers: { ...req.headers },
    });

    const urlPath = (req.url || '/').split('?')[0];

    if (urlPath === '/matrix') {
      const port = httpsPort;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
<head>
  <title>Privacy Audit Matrix</title>
  <link rel="icon" href="https://doubleclick.net:${port}/r/favicon.ico">
  <link rel="stylesheet" href="https://criteo.com:${port}/r/style.css">
  <link rel="prefetch" href="https://doubleclick.net:${port}/r/prefetch">
  <style>
    @font-face { font-family: 'AdFont'; src: url('https://google-analytics.com:${port}/r/font.woff2') format('woff2'); }
    body { font-family: 'AdFont', sans-serif; }
  </style>
</head>
<body>
  <h1 id="title">Audit Matrix</h1>
  <img src="https://doubleclick.net:${port}/r/img.png" alt="ad">
  <iframe src="https://doubleclick.net:${port}/r/iframe.html"></iframe>
  <video src="https://doubleclick.net:${port}/r/media.mp4" preload="auto"></video>
  <script src="https://doubleclick.net:${port}/r/script.js"></script>
  <script src="https://sub.doubleclick.net:${port}/r/subdomain.js"></script>
  <script src="https://DOUBLECLICK.NET:${port}/r/uppercase.js"></script>
  <script src="https://doubleclick.net.:${port}/r/trailingdot.js"></script>
  <script src="https://notdoubleclick.net:${port}/r/lookalike.js"></script>
  <script src="https://xn--bcher-kva.doubleclick.net:${port}/r/punycode.js"></script>
  <a id="click-utm" href="https://firstparty.test:${port}/dest?keep=a%20b&utm_source=mail&gclid=999#frag1">Link</a>
  <a id="click-redir" href="https://firstparty.test:${port}/redir-utm">Redir</a>
  <script>
    window.__matrix = {};
    fetch('https://doubleclick.net:${port}/r/fetch').then(() => { window.__matrix.fetch = 'loaded'; }).catch(() => { window.__matrix.fetch = 'blocked'; });
    try {
      const x = new XMLHttpRequest();
      x.open('GET', 'https://doubleclick.net:${port}/r/xhr', true);
      x.onload = () => { window.__matrix.xhr = 'loaded'; };
      x.onerror = () => { window.__matrix.xhr = 'blocked'; };
      x.send();
    } catch { window.__matrix.xhr = 'error'; }
    try {
      window.__matrix.beacon = navigator.sendBeacon('https://doubleclick.net:${port}/r/beacon', 'ping');
    } catch { window.__matrix.beacon = 'error'; }
    try {
      const ws = new WebSocket('wss://doubleclick.net:${port}/r/ws');
      ws.onopen = () => { window.__matrix.ws = 'opened'; ws.close(); };
      ws.onerror = () => { window.__matrix.ws = 'blocked'; };
    } catch { window.__matrix.ws = 'error'; }
    window.__swPromise = (async () => {
      if (!navigator.serviceWorker) return 'unsupported';
      const reg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      return 'registered:' + Boolean(reg);
    })().catch((e) => 'sw-err:' + e.message);
    window.__matrix.navInfo = {
      ua: navigator.userAgent,
      uaData: navigator.userAgentData ? { brands: navigator.userAgentData.brands, platform: navigator.userAgentData.platform } : null,
      languages: navigator.languages,
      gpc: navigator.globalPrivacyControl,
      dnt: navigator.doNotTrack,
    };
  </script>
</body>
</html>`);
      return;
    }

    if (urlPath === '/sw.js') {
      const port = httpsPort;
      res.writeHead(200, { 'Content-Type': 'application/javascript' });
      res.end(`
        self.addEventListener('install', (e) => {
          self.skipWaiting();
          e.waitUntil(fetch('https://doubleclick.net:${port}/r/sw-fetch').catch(() => {}));
        });
        self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
      `);
      return;
    }

    if (urlPath === '/sw-trigger') {
      const port = httpsPort;
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<script>
        (async () => {
          await navigator.serviceWorker.register('/sw.js');
          const reg = await navigator.serviceWorker.ready;
          window.__swDone = Boolean(reg);
        })();
      </script><p>SW trigger port ${port}</p>`);
      return;
    }

    if (urlPath === '/dest') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<title>Dest</title><p id="dest-url"></p><script>document.getElementById('dest-url').textContent = location.href;</script>`);
      return;
    }

    if (urlPath === '/redir-utm') {
      const port = httpsPort;
      res.writeHead(302, { Location: `https://firstparty.test:${port}/dest?ok=1&fbclid=xyz#keephash` });
      res.end();
      return;
    }

    if (urlPath === '/storage') {
      res.writeHead(200, {
        'Content-Type': 'text/html',
        'Set-Cookie': 'dino_audit_cookie=secret_cookie_val; Path=/; Max-Age=86400',
      });
      res.end(`<title>Storage Setter</title><script>
        localStorage.setItem('dino_ls', 'secret_ls_val');
        sessionStorage.setItem('dino_ss', 'secret_ss_val');
        const req = indexedDB.open('dino_idb', 1);
        req.onupgradeneeded = () => { req.result.createObjectStore('s'); };
        req.onsuccess = () => {
          const tx = req.result.transaction('s', 'readwrite');
          tx.objectStore('s').put('secret_idb_val', 'k');
          tx.oncomplete = () => { window.__storageSet = true; };
        };
        caches.open('dino_cache').then((c) => c.put('/cached-item', new Response('secret_cache_val')));
      </script>`);
      return;
    }

    if (urlPath === '/storage-check') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<title>Storage Check</title><script>
        window.__readStorage = (async () => {
          const idbVal = await new Promise((resolve) => {
            const req = indexedDB.open('dino_idb', 1);
            req.onupgradeneeded = () => { req.result.createObjectStore('s'); };
            req.onsuccess = () => {
              const tx = req.result.transaction('s', 'readonly');
              const get = tx.objectStore('s').get('k');
              get.onsuccess = () => resolve(get.result || null);
              get.onerror = () => resolve(null);
            };
            req.onerror = () => resolve(null);
          });
          const cacheNames = await caches.keys();
          return {
            cookie: document.cookie,
            ls: localStorage.getItem('dino_ls'),
            ss: sessionStorage.getItem('dino_ss'),
            idb: idbVal,
            caches: cacheNames,
          };
        })();
      </script>`);
      return;
    }

    if (urlPath === '/webrtc') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<title>WebRTC Probe</title><script>
        window.__iceResult = (async () => {
          const candidates = [];
          const pc = new RTCPeerConnection({ iceServers: [] });
          pc.createDataChannel('test');
          pc.onicecandidate = (e) => { if (e.candidate) candidates.push(e.candidate.candidate); };
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          await new Promise((r) => setTimeout(r, 900));
          pc.close();
          return candidates;
        })().catch((e) => ['err:' + e.message]);
      </script>`);
      return;
    }

    if (urlPath === '/perms') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<title>Permissions Probe</title><script>
        window.__permProbe = (async () => {
          const out = {};
          for (const name of ['notifications', 'geolocation', 'microphone', 'camera', 'midi', 'clipboard-read']) {
            try { out[name] = (await navigator.permissions.query({ name })).state; }
            catch (e) { out[name] = 'err:' + e.message; }
          }
          out.geoRequest = await new Promise((r) => {
            navigator.geolocation.getCurrentPosition(() => r('granted'), (e) => r('denied:' + e.code), { timeout: 1500 });
          });
          out.notifRequest = await Notification.requestPermission().catch((e) => 'err:' + e.message);
          out.mediaDevices = navigator.mediaDevices ? await navigator.mediaDevices.getUserMedia({ audio: true, video: true }).then(() => 'granted', (e) => 'denied:' + e.name) : 'unavailable';
          out.displayMedia = navigator.mediaDevices ? await navigator.mediaDevices.getDisplayMedia({ video: true }).then(() => 'granted', (e) => 'denied:' + e.name) : 'unavailable';
          out.midiAccess = navigator.requestMIDIAccess ? await navigator.requestMIDIAccess().then(() => 'granted', (e) => 'denied:' + e.name) : 'unsupported';
          out.clipboardRead = navigator.clipboard?.readText ? await navigator.clipboard.readText().then(() => 'granted', (e) => 'denied:' + e.name) : 'unsupported';
          return out;
        })();
      </script>`);
      return;
    }

    if (urlPath === '/r/iframe.html') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html><body>ad iframe</body></html>');
      return;
    }
    if (urlPath.startsWith('/r/')) {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('ok');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<html><body>default</body></html>');
  };

  const httpServer = http.createServer(requestHandler);
  const httpsServer = https.createServer({ key: certPair.key, cert: certPair.cert }, requestHandler);

  const attachUpgrade = (srv) => {
    srv.on('upgrade', (req, socket) => {
      const hostHeader = (req.headers.host || '').split(':')[0].toLowerCase();
      wsHits.push({ host: hostHeader, url: req.url, ts: Date.now() });
      const key = req.headers['sec-websocket-key'];
      const accept = crypto.createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
      socket.write(
        'HTTP/1.1 101 Switching Protocols\r\n'
        + 'Upgrade: websocket\r\n'
        + 'Connection: Upgrade\r\n'
        + `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
      );
    });
  };
  attachUpgrade(httpServer);
  attachUpgrade(httpsServer);

  return Promise.all([
    new Promise((r) => httpServer.listen(0, '127.0.0.1', r)),
    new Promise((r) => httpsServer.listen(0, '127.0.0.1', r)),
  ]).then(() => {
    httpsPort = httpsServer.address().port;
    return {
      port: httpServer.address().port,
      httpsPort,
      hits,
      wsHits,
      clearHits() { hits.length = 0; wsHits.length = 0; },
      close() { return Promise.all([new Promise((r) => httpServer.close(r)), new Promise((r) => httpsServer.close(r))]); },
    };
  });
}

function getUnusedPort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

async function runPart1Audit() {
  fs.mkdirSync(LOG_DIR, { recursive: true });
  const srv = await startAuditServer();
  const port = srv.httpsPort;
  const httpPort = srv.port;
  const closedPort = await getUnusedPort();
  const hostRules = [
    'MAP *.doubleclick.net 127.0.0.1',
    'MAP doubleclick.net 127.0.0.1',
    'MAP criteo.com 127.0.0.1',
    'MAP google-analytics.com 127.0.0.1',
    'MAP notdoubleclick.net 127.0.0.1',
    'MAP firstparty.test 127.0.0.1',
    'MAP site.github.io 127.0.0.1',
    'MAP other.github.io 127.0.0.1',
    'MAP fallback-http.test 127.0.0.1',
  ].join(', ');

  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dino-privacy-p1-'));
  const profileDir = path.join(rootDir, 'profile');
  const netLogPath = path.join(LOG_DIR, 'part1-clean-netlog.json');
  const findings = [];
  const report = {};

  try {
    // 1. Clean profile NetLog idle + basic page launch
    {
      const netProfile = path.join(rootDir, 'netlog-profile');
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
      fs.mkdirSync(netProfile, { recursive: true });
      const appNet = await _electron.launch({
        executablePath: path.join(REPO_ROOT, 'node_modules', 'electron', 'dist', 'electron.exe'),
        cwd: REPO_ROOT,
        args: [
          '.',
          `--user-data-dir=${netProfile}`,
          `--host-resolver-rules=${hostRules}`,
          `--log-net-log=${netLogPath}`,
          '--net-log-capture-mode=Everything',
        ],
      });
      await appNet.firstWindow();
      await sleep(3000);
      await appNet.close();
      const rawNet = await fsPromises.readFile(netLogPath, 'utf8');
      const hostMatches = [...new Set((rawNet.match(/https?:\/\/[^\s"\\]+/g) || []).slice(0, 200))];
      const dnsHostMatches = [...new Set((rawNet.match(/"host":"[^"]+"/g) || []).map((s) => s.slice(8, -1)))];
      report.netLog = { urlSample: hostMatches, dnsHosts: dnsHostMatches };
    }

    // 2. Main audit browser session
    const app = await _electron.launch({
      executablePath: path.join(REPO_ROOT, 'node_modules', 'electron', 'dist', 'electron.exe'),
      cwd: REPO_ROOT,
      args: [
        '.',
        `--user-data-dir=${profileDir}`,
        `--host-resolver-rules=${hostRules}`,
        '--ignore-certificate-errors',
        '--enable-logging',
        '--trace-warnings',
      ],
      env: { ...process.env, ELECTRON_ENABLE_LOGGING: '1' },
    });
    const ui = await app.firstWindow();
    await ui.waitForFunction(() => Boolean(window.browser));

    // A. Resource-type matrix + server ground-truth
    srv.clearHits();
    await ui.evaluate((u) => window.browser.navigate(u), `https://firstparty.test:${port}/matrix`);
    await waitFor(() => ui.evaluate(() => document.querySelector('#address').value.includes('/matrix')), 10000, 'matrix load');
    await sleep(2000);

    const matrixInPage = await app.evaluate(({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('/matrix'));
      if (!wc) return { error: 'no wc' };
      return wc.executeJavaScript('(async () => ({ matrix: window.__matrix, swResolved: await window.__swPromise }))()');
    });
    const uiTabState = await ui.evaluate(() => new Promise((resolve) => {
      // Trigger getLibrary vs reading badge + active state
      const badge = document.querySelector('#shields-count')?.textContent;
      resolve({ badge });
    }));
    const mainTabStats = await app.evaluate(({ BrowserWindow, webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('/matrix'));
      return { url: wc?.getURL(), title: wc?.getTitle(), winCount: BrowserWindow.getAllWindows().length };
    });

    const serverBlockedHostsHits = srv.hits.filter((h) => h.host.includes('doubleclick') || h.host === 'criteo.com' || h.host === 'google-analytics.com');
    const lookalikeHits = srv.hits.filter((h) => h.host === 'notdoubleclick.net');
    const firstPartyHeaders = srv.hits.find((h) => h.host === 'firstparty.test' && h.url === '/matrix')?.headers || {};

    report.matrix = {
      inPage: matrixInPage,
      uiTabState,
      mainTabStats,
      blockedHostHttpHits: serverBlockedHostsHits.map((h) => `${h.host}${h.url}`),
      wsHits: srv.wsHits,
      lookalikeHits: lookalikeHits.map((h) => `${h.host}${h.url}`),
      firstPartyHeaders: {
        userAgent: firstPartyHeaders['user-agent'],
        secChUa: firstPartyHeaders['sec-ch-ua'],
        secChUaPlatform: firstPartyHeaders['sec-ch-ua-platform'],
        acceptLanguage: firstPartyHeaders['accept-language'],
        referer: firstPartyHeaders.referer,
        secGpc: firstPartyHeaders['sec-gpc'],
        dnt: firstPartyHeaders.dnt,
      },
    };

    // B. Tracking param stripping on click, redirect, fragments, and signed-like URL
    srv.clearHits();
    await app.evaluate(async ({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('/matrix'));
      await wc.executeJavaScript('document.getElementById("click-utm").click()');
    });
    await waitFor(() => ui.evaluate(() => document.querySelector('#address').value.includes('/dest')), 6000, 'click-utm');
    const clickedUrl = await app.evaluate(({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('/dest'));
      return wc.getURL();
    });
    const clickedReqUrl = srv.hits.find((h) => h.url.startsWith('/dest'))?.url;

    // 302 redirect with fbclid
    srv.clearHits();
    await ui.evaluate((u) => window.browser.navigate(u), `https://firstparty.test:${port}/redir-utm`);
    await waitFor(() => ui.evaluate(() => document.querySelector('#address').value.includes('/dest')), 6000, 'redir-utm');
    const redirFinalUrl = await app.evaluate(({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('/dest'));
      return wc.getURL();
    });
    const redirDestHit = srv.hits.find((h) => h.url.startsWith('/dest'))?.url;
    report.trackingParams = { clickedUrl, clickedReqUrl, redirFinalUrl, redirDestHit };

    // C. WebRTC ICE candidate probe
    await ui.evaluate((u) => window.browser.navigate(u), `https://firstparty.test:${port}/webrtc`);
    await waitFor(() => ui.evaluate(() => document.querySelector('#address').value.includes('/webrtc')), 6000, 'webrtc');
    await sleep(1200);
    const iceCandidates = await app.evaluate(({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('/webrtc'));
      return wc.executeJavaScript('window.__iceResult');
    });
    report.webrtc = { iceCandidates };

    // D. Permissions matrix
    await ui.evaluate((u) => window.browser.navigate(u), `https://firstparty.test:${port}/perms`);
    await waitFor(() => ui.evaluate(() => document.querySelector('#address').value.includes('/perms')), 6000, 'perms');
    await sleep(1200);
    const permsResult = await app.evaluate(({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('/perms'));
      return wc.executeJavaScript('window.__permProbe');
    });
    report.permissions = permsResult;

    // E. HTTPS-first fallback test on plain HTTP-only port AND refused closedPort
    await ui.evaluate((u) => window.browser.navigate(u), `http://fallback-http.test:${httpPort}/dest`);
    await sleep(1500);
    const httpOnlyErrState = await ui.evaluate(() => ({
      address: document.querySelector('#address').value,
      bodyText: document.querySelector('#internal-page')?.innerText || '',
      hasFallbackBtn: Boolean([...document.querySelectorAll('#internal-page button')].find((b) => /continue|http/i.test(b.textContent))),
    }));
    await ui.evaluate((u) => window.browser.navigate(u), `http://fallback-http.test:${closedPort}/dest`);
    await sleep(1500);
    const closedErrState = await ui.evaluate(() => ({
      address: document.querySelector('#address').value,
      bodyText: document.querySelector('#internal-page')?.innerText || '',
      hasFallbackBtn: Boolean([...document.querySelectorAll('#internal-page button')].find((b) => /continue|http/i.test(b.textContent))),
    }));
    // Also test calling openHttpFallback() when hasFallbackBtn is true!
    let fallbackOutcome = null;
    if (closedErrState.hasFallbackBtn) {
      await ui.evaluate(() => window.browser.openHttpFallback()).catch((e) => { fallbackOutcome = e.message; });
      await sleep(1200);
      fallbackOutcome = await ui.evaluate(() => ({
        addressAfterFallback: document.querySelector('#address').value,
        stillShowsHttpsInError: (document.querySelector('#internal-page')?.innerText || '').includes('https://'),
      }));
    }
    report.httpsFirstFallback = { httpOnlyErrState, closedErrState, fallbackOutcome };

    // F. Storage & Cookies persistence across quit
    await ui.evaluate((u) => window.browser.navigate(u), `https://firstparty.test:${port}/storage`);
    await waitFor(() => ui.evaluate(() => document.querySelector('#address').value.includes('/storage')), 6000, 'storage');
    await sleep(1000);
    await app.close();

    // Check profileDir on disk after quit for plaintext leaks (cookies/ls/idb/cache)
    const walkFiles = (dir) => {
      const out = [];
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walkFiles(p));
        // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
        else out.push({ path: path.relative(profileDir, p), size: fs.statSync(p).size });
      }
      return out;
    };
    const filesOnDisk = walkFiles(profileDir);
    const plaintextLeaks = [];
    for (const f of filesOnDisk) {
      if (f.size > 5 * 1024 * 1024 || f.path === 'browser-data.enc') continue;
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
      const content = fs.readFileSync(path.join(profileDir, f.path));
      for (const needle of ['secret_cookie_val', 'secret_ls_val', 'secret_ss_val', 'secret_idb_val', 'secret_cache_val', 'Privacy Audit Matrix']) {
        if (content.includes(needle)) plaintextLeaks.push({ file: f.path, needle });
      }
    }

    // Relaunch and inspect storage
    const app2 = await _electron.launch({
      executablePath: path.join(REPO_ROOT, 'node_modules', 'electron', 'dist', 'electron.exe'),
      cwd: REPO_ROOT,
      args: ['.', `--user-data-dir=${profileDir}`, `--host-resolver-rules=${hostRules}`, '--ignore-certificate-errors'],
    });
    const ui2 = await app2.firstWindow();
    await ui2.waitForFunction(() => Boolean(window.browser));
    await ui2.evaluate((u) => window.browser.navigate(u), `https://firstparty.test:${port}/storage-check`);
    await waitFor(() => ui2.evaluate(() => document.querySelector('#address').value.includes('/storage-check')), 6000, 'storage-check');
    await sleep(800);
    const afterRestartStorage = await app2.evaluate(({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('/storage-check'));
      return wc.executeJavaScript('window.__readStorage');
    });
    await app2.close();

    report.storageAudit = {
      filesOnDiskCount: filesOnDisk.length,
      plaintextLeaks,
      afterRestartStorage,
    };

    // G. Extension chrome.webRequest vs Shields check
    const extRoot = path.join(rootDir, 'test-ext');
    const extProfile = path.join(rootDir, 'ext-profile');
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
    fs.mkdirSync(extRoot, { recursive: true });
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
    fs.mkdirSync(extProfile, { recursive: true });
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
    fs.writeFileSync(path.join(extRoot, 'manifest.json'), JSON.stringify({
      manifest_version: 3,
      name: 'Audit Net Ext',
      version: '1.0.0',
      host_permissions: ['<all_urls>'],
      background: { service_worker: 'bg.js' },
    }));
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
    fs.writeFileSync(path.join(extRoot, 'bg.js'), `
      setTimeout(() => { fetch('https://doubleclick.net:${port}/r/ext-sw-beacon').catch(() => {}); }, 400);
    `);
    srv.clearHits();
    const appExt = await _electron.launch({
      executablePath: path.join(REPO_ROOT, 'node_modules', 'electron', 'dist', 'electron.exe'),
      cwd: REPO_ROOT,
      args: ['.', `--user-data-dir=${extProfile}`, `--host-resolver-rules=${hostRules}`, '--ignore-certificate-errors'],
    });
    const uiExt = await appExt.firstWindow();
    await uiExt.waitForFunction(() => Boolean(window.browser));
    const extLoadResult = await appExt.evaluate(async ({ session }, ePath) => {
      const s = session.fromPartition('browser-session');
      try {
        const ext = await s.extensions.loadExtension(ePath, { allowFileAccess: false });
        return { loaded: true, id: ext.id };
      } catch (e) {
        return { loaded: false, err: e.message };
      }
    }, extRoot);
    await sleep(1200);
    const extHits = srv.hits.filter((h) => h.url.includes('ext-sw-beacon')).map((h) => `${h.host}${h.url}`);
    await appExt.close();
    report.extensions = { extLoadResult, extHits };

    const outPath = path.join(LOG_DIR, 'part1-audit-results.json');
    await fsPromises.writeFile(outPath, JSON.stringify({ report, findings }, null, 2), 'utf8');
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await srv.close().catch(() => {});
    await fsPromises.rm(rootDir, { recursive: true, force: true }).catch(() => {});
  }
}

runPart1Audit().catch((err) => {
  console.error('PART1_AUDIT_ERR:', err);
  process.exit(1);
});
