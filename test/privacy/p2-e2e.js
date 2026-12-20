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
  const diag = await app.evaluate(({ webContents }) => webContents.getAllWebContents().map((c) => ({
    url: c.getURL(),
    loading: c.isLoading(),
  }))).catch(() => null);
  throw new Error(`Timed out waiting for page matching ${needle}; wcs=${JSON.stringify(diag)}`);
}

async function runP2E2E() {
  const hits = [];
  const cert = generateSelfSignedCert('www.youtube.com');
  let httpsPort = 0;

  const handler = (req, res) => {
    const host = (req.headers.host || '').split(':')[0].toLowerCase();
    const pathname = (req.url || '/').split('?')[0];
    hits.push({ host, pathname });

    if (pathname === '/watch') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><head>
        <script>
          window.ytInitialPlayerResponse = {
            videoDetails: { videoId: 'dino123', title: 'Dino Test Video' },
            adPlacements: [{ adPlacementRenderer: { id: 'preroll-1' } }],
            playerAds: [{ adSlot: 'preroll-2' }],
          };
          window.__ytInlineCheck = {
            title: window.ytInitialPlayerResponse.videoDetails?.title,
            adCount: (window.ytInitialPlayerResponse.adPlacements || []).length + (window.ytInitialPlayerResponse.playerAds || []).length,
          };
        </script>
      </head><body>
        <ytd-ad-slot-renderer id="yt-banner">Buy Ad</ytd-ad-slot-renderer>
        <div class="html5-video-player ad-showing">
          <video></video>
          <button type="button" class="ytp-skip-ad-button" onclick="window.__skipClicked = true; document.querySelector('.html5-video-player').classList.remove('ad-showing');">Skip Ad</button>
        </div>
        <dialog id="playback-message" aria-label="Playback notice">
          <ytd-enforcement-message-view-model>
            <button type="button" onclick="this.closest('dialog').close()">Dismiss playback notice</button>
          </ytd-enforcement-message-view-model>
        </dialog>
        <script src="https://doubleclick.net:${httpsPort}/ads.js"></script>
        <script src="https://www.youtube.com:${httpsPort}/pagead/adunit.js"></script>
        <script>
          const video = document.querySelector('video');
          window.__videoSeeks = [];
          Object.defineProperties(video, {
            duration: { get: () => 120 },
            currentTime: { get: () => 0, set: (time) => window.__videoSeeks.push(time) },
          });
          video.playbackRate = 1.25;
          document.getElementById('playback-message').showModal();
          window.__runPlayerApi = async () => {
            const resp = await fetch('/youtubei/v1/player');
            const json = await resp.json();
            return {
              title: json.videoDetails?.title,
              adPlacementsLen: (json.adPlacements || []).length,
              adSlotsLen: (json.adSlots || []).length,
            };
          };
        </script>
      </body></html>`);
      return;
    }

    if (pathname === '/youtubei/v1/player') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        videoDetails: { title: 'SPA Next Video' },
        adPlacements: [{ id: 'midroll' }],
        adSlots: [{ id: 'overlay' }],
      }));
      return;
    }

    if (pathname === '/fingerprint') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><body>
        <canvas id="c" width="120" height="40"></canvas>
        <canvas id="gl" width="32" height="32"></canvas>
        <script>
          const ctx = document.getElementById('c').getContext('2d');
          ctx.fillStyle = '#336699';
          ctx.fillRect(0, 0, 120, 40);
          ctx.font = '16px sans-serif';
          ctx.fillStyle = '#ffaa00';
          ctx.fillText('Dino FP Check', 6, 26);
          const img = ctx.getImageData(0, 0, 64, 24).data;
          let sum = 0;
          for (let i = 0; i < img.length; i += 4) sum = (sum * 31 + img[i]) >>> 0;

          const gl = document.getElementById('gl').getContext('webgl');
          const dbg = gl ? gl.getExtension('WEBGL_debug_renderer_info') : null;
          const renderer = (gl && dbg) ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'no-gl';

          window.__fp = {
            canvasUrl: document.getElementById('c').toDataURL(),
            canvasHash: sum,
            hw: navigator.hardwareConcurrency,
            pluginsLen: navigator.plugins.length,
            webglRenderer: renderer,
          };
        </script>
      </body></html>`);
      return;
    }

    if (pathname === '/autoplay') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><body>
        <audio id="aud" src="data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA"></audio>
        <script>
          window.__checkMediaAndPerms = async () => {
            let playError = null;
            const ac = new AudioContext();
            const audioCtxState = ac.state;
            try {
              const a = document.getElementById('aud');
              await Promise.race([
                a.play(),
                new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 1500)),
              ]);
            } catch (err) {
              playError = err.name || String(err);
            }
            const notif = await Notification.requestPermission().catch(() => 'denied');
            const geoStatus = await new Promise((resolve) => {
              navigator.geolocation.getCurrentPosition(
                () => resolve('granted'),
                (e) => resolve('denied:' + e.code),
                { timeout: 600 },
              );
            });
            return { playError, audioCtxState, notif, geoStatus };
          };
        </script>
      </body></html>`);
      return;
    }

    if (pathname === '/payload') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<html><body><h1 id="bypassed-ok">Reached After Proceed</h1></body></html>');
      return;
    }

    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    res.end('window.__adSubLoaded = true;');
  };

  const httpsSrv = https.createServer({ key: cert.key, cert: cert.cert }, handler);
  await new Promise((r) => httpsSrv.listen(0, '127.0.0.1', r));
  httpsPort = httpsSrv.address().port;

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dino-p2-e2e-'));
  const profile = path.join(root, 'profile');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  fs.mkdirSync(profile, { recursive: true });
  const executablePath = PACKAGED
    ? path.join(REPO_ROOT, 'dist', 'win-unpacked', 'Dino Browser.exe')
    : path.join(REPO_ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
  const hostRules = [
    'MAP www.youtube.com 127.0.0.1',
    'MAP doubleclick.net 127.0.0.1',
    'MAP site-a.example 127.0.0.1',
    'MAP site-b.example 127.0.0.1',
    'MAP malware.test 127.0.0.1',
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
    await ui.waitForSelector('.tab');

    // 1. YouTube ad blocking fixture
    await ui.evaluate((u) => window.browser.navigate(u), `https://www.youtube.com:${httpsPort}/watch?v=dino123`);
    await waitForPage(app, ['youtube.com', '/watch?v=dino123']);
    await sleep(300);

    const ytResult = await app.evaluate(({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('youtube.com') && c.getURL().includes('/watch'));
      return wc.executeJavaScript(`(async () => {
        const api = await window.__runPlayerApi();
        const video = document.querySelector('video');
        const dialog = document.getElementById('playback-message');
        const dismiss = dialog.querySelector('button');
        const canDismiss = dismiss.checkVisibility();
        if (canDismiss) dismiss.click();
        return {
          inline: window.__ytInlineCheck,
          api,
          bannerDisplay: getComputedStyle(document.getElementById('yt-banner')).display,
          skipClicked: Boolean(window.__skipClicked),
          adLoaded: Boolean(window.__adSubLoaded),
          playbackNoticeDismissed: !dialog.open,
          seeks: window.__videoSeeks,
          playbackRate: video.playbackRate,
          muted: video.muted,
        };
      })()`);
    });
    assert.equal(ytResult.inline.title, 'Dino Test Video');
    assert.equal(ytResult.inline.adCount, 0, 'Inline ytInitialPlayerResponse ads must be pruned');
    assert.equal(ytResult.api.title, 'SPA Next Video');
    assert.equal(ytResult.api.adPlacementsLen, 0, 'SPA fetch JSON adPlacements must be pruned');
    assert.equal(ytResult.api.adSlotsLen, 0, 'SPA fetch JSON adSlots must be pruned');
    assert.equal(ytResult.bannerDisplay, 'none', 'ytd-ad-slot-renderer must be hidden');
    assert.equal(ytResult.skipClicked, true, 'In-player skip button fallback must fire');
    assert.equal(ytResult.playbackNoticeDismissed, true, 'A playback notice must remain visible and dismissible');
    assert.deepEqual(ytResult.seeks, [], 'Skipping an ad must leave the video timeline alone');
    assert.equal(ytResult.playbackRate, 1.25, 'Skipping an ad must preserve the viewer’s playback speed');
    assert.equal(ytResult.muted, false, 'Skipping an ad must preserve the viewer’s mute preference');
    assert.equal(ytResult.adLoaded, false, 'doubleclick.net & /pagead/ subresources must be blocked');
    assert.equal(hits.some((h) => h.host === 'doubleclick.net' || h.pathname.startsWith('/pagead/')), false);

    // Verify toggling YouTube ad blocking OFF per-site leaves ytInitialPlayerResponse unpruned
    await ui.evaluate(() => window.browser.setSiteOverride('www.youtube.com', { youtubeAdBlocking: false }));
    await ui.evaluate((u) => window.browser.navigate(u), `https://www.youtube.com:${httpsPort}/watch?v=offcheck`);
    await waitForPage(app, 'offcheck');
    await sleep(250);
    const ytOffCheck = await app.evaluate(({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('offcheck'));
      return wc.executeJavaScript('window.__ytInlineCheck.adCount');
    });
    assert.equal(ytOffCheck, 2, 'Disabling YouTube ad blocking must stop scriptlet pruning');

    // 2. Fingerprinting protection ("farbling")
    await ui.evaluate((u) => window.browser.navigate(u), `https://site-a.example:${httpsPort}/fingerprint`);
    await waitForPage(app, ['site-a.example', '/fingerprint']);
    await sleep(200);
    const fpA1 = await app.evaluate(({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('site-a.example') && c.getURL().includes('/fingerprint'));
      return wc.executeJavaScript('window.__fp');
    });

    await ui.evaluate((u) => window.browser.navigate(u), `https://site-a.example:${httpsPort}/fingerprint?reload=1`);
    await waitForPage(app, 'fingerprint?reload=1');
    await sleep(200);
    const fpA2 = await app.evaluate(({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('site-a.example') && c.getURL().includes('/fingerprint'));
      return wc.executeJavaScript('window.__fp');
    });
    assert.equal(fpA1.canvasHash, fpA2.canvasHash, 'Canvas farbling must stay deterministic across reloads on same origin');
    assert.equal(fpA1.canvasUrl, fpA2.canvasUrl);

    await ui.evaluate((u) => window.browser.navigate(u), `https://site-b.example:${httpsPort}/fingerprint`);
    await waitForPage(app, ['site-b.example', '/fingerprint']);
    await sleep(200);
    const fpB = await app.evaluate(({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('site-b.example') && c.getURL().includes('/fingerprint'));
      return wc.executeJavaScript('window.__fp');
    });
    assert.notEqual(fpA1.canvasHash, fpB.canvasHash, 'Canvas farbling must differ across distinct origins');

    // Verify Strict mode clamps plugins/hw/WebGL renderer
    await ui.evaluate(() => window.browser.setSiteOverride('site-b.example', { fingerprintProtection: 'strict' }));
    await ui.evaluate((u) => window.browser.navigate(u), `https://site-b.example:${httpsPort}/fingerprint?strict=1`);
    await waitForPage(app, 'fingerprint?strict=1');
    await sleep(200);
    const fpBStrict = await app.evaluate(({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('site-b.example') && c.getURL().includes('/fingerprint'));
      return wc.executeJavaScript('window.__fp');
    });
    assert.equal(fpBStrict.hw, 4);
    assert.equal(fpBStrict.pluginsLen, 0);
    assert.equal(fpBStrict.webglRenderer, 'ANGLE (Generic WebGL Renderer)');

    // 3. Autoplay & quiet permission denial
    await ui.evaluate((u) => window.browser.navigate(u), `https://site-a.example:${httpsPort}/autoplay`);
    await waitForPage(app, '/autoplay');
    await sleep(200);
    const mediaPerms = await app.evaluate(({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('/autoplay'));
      return wc.executeJavaScript('window.__checkMediaAndPerms()');
    });
    assert.equal(mediaPerms.notif, 'denied', 'Notifications must be denied silently');
    assert.ok(String(mediaPerms.geoStatus).startsWith('denied:'), 'Geolocation must be denied silently');
    assert.equal(mediaPerms.audioCtxState, 'suspended', 'AudioContext must start suspended without user gesture');
    assert.equal(mediaPerms.playError, 'NotAllowedError', 'Unprompted media autoplay without gesture must reject with NotAllowedError');

    // 4. Local URLhaus malware host blocking + Proceed anyway bypass
    await ui.evaluate((u) => window.browser.navigate(u), `https://malware.test:${httpsPort}/payload`);
    await sleep(1200);
    assert.equal(hits.some((h) => h.host === 'malware.test'), false, 'Malware host must never touch the network before bypass');
    await ui.waitForSelector('.malware-bypass');
    const headingText = await ui.textContent('.error-page h1');
    assert.match(headingText || '', /Dangerous site blocked locally/);

    await ui.click('.malware-bypass');
    await sleep(1000);
    assert.equal(hits.some((h) => h.host === 'malware.test'), true, 'Proceed anyway must allow navigation');
    const bypassedTitle = await app.evaluate(({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('malware.test'));
      return wc ? wc.executeJavaScript("document.getElementById('bypassed-ok')?.textContent") : null;
    });
    assert.equal(bypassedTitle, 'Reached After Proceed');

    console.log(`PASS P2 E2E (${PACKAGED ? 'packaged' : 'dev'}) — YouTube shields, farbling, autoplay/quiet permissions, and local URLhaus malware interstitial verified.`);
  } finally {
    await app.close().catch(() => {});
    httpsSrv.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

runP2E2E().catch((err) => {
  console.error(err);
  process.exit(1);
});
