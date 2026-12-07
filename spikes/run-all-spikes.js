/* global performance */
'use strict';

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');

const REPO = path.resolve(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const percentile = (arr, p) => {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * p))];
};

async function startFixtureServer() {
  const srv = http.createServer((req, res) => {
    const urlPath = req.url.split('?')[0];
    if (urlPath === '/page1') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=60' });
      res.end(`<!doctype html><html><head><title>Spike Page 1</title><style>
        body { margin:0; font-family: sans-serif; height: 2000px; background: linear-gradient(#121826, #1b2840); color: #fff; padding: 24px; }
        .hscroll { width: 320px; overflow-x: auto; white-space: nowrap; border: 1px solid #555; padding: 12px; }
        .wide { width: 1200px; height: 40px; background: linear-gradient(90deg, #336, #69c); }
      </style></head><body>
        <h1>Page 1</h1>
        <div class="hscroll" id="hs"><div class="wide">Scrollable horizontal box</div></div>
        <canvas id="cv" width="200" height="80"></canvas>
        <input id="inp" type="text" value="test">
        <script>
          window.__persistedEvents = [];
          window.addEventListener('pageshow', (e) => window.__persistedEvents.push({ type: 'pageshow', persisted: e.persisted, ts: performance.now() }));
        </script>
      </body></html>`);
      return;
    }
    if (urlPath === '/page2') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=60' });
      res.end('<!doctype html><html><head><title>Spike Page 2</title></head><body style="background:#203048;color:#fff;padding:24px;"><h1>Page 2</h1></body></html>');
      return;
    }
    if (urlPath === '/nostore') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end('<!doctype html><html><head><title>No Store</title></head><body><h1>No Store</h1></body></html>');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('ok');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return srv;
}

async function runSpikeAB(port) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spike-ab-'));
  const app = await _electron.launch({
    executablePath: path.join(REPO, 'node_modules/electron/dist/electron.exe'),
    cwd: REPO,
    args: [
      '.',
      `--user-data-dir=${dir}`,
      '--mute-audio',
      '--enable-features=OverscrollHistoryNavigation,TouchpadOverscrollHistoryNavigation,ElasticOverscrollWin',
    ],
  });
  try {
    const ui = await app.firstWindow();
    await ui.waitForSelector('.tab');
    // Isolate Chromium overscroll from Dino's own wheel navigation.
    await app.evaluate(({ session }) => {
      for (const partition of ['browser-session', 'persist:browser-session']) {
        const tabSession = session.fromPartition(partition);
        for (const preload of tabSession.getPreloadScripts()) {
          tabSession.unregisterPreloadScript(preload.id);
        }
      }
    });
    await ui.evaluate((u) => window.browser.navigate(u), `http://127.0.0.1:${port}/page1`);
    await sleep(600);
    await ui.evaluate((u) => window.browser.navigate(u), `http://127.0.0.1:${port}/page2`);
    await sleep(600);

    const logData = await app.evaluate(async ({ webContents, BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0];
      const wc = webContents.getAllWebContents().find((c) => c.getURL().includes('/page2'));
      const inputEvents = [];
      const keyEvents = [];
      const appCmds = [];
      wc.on('input-event', (_e, ev) => inputEvents.push({ ...ev }));
      wc.on('before-input-event', (_e, inp) => keyEvents.push({ type: inp.type, key: inp.key, alt: inp.alt }));
      win.on('app-command', (_e, cmd) => appCmds.push(cmd));

      await wc.executeJavaScript(`(() => {
        window.__wheelLog = [];
        window.addEventListener('wheel', (e) => {
          window.__wheelLog.push({
            isTrusted: e.isTrusted, deltaX: e.deltaX, deltaY: e.deltaY, deltaMode: e.deltaMode,
            ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey,
            defaultPrevented: e.defaultPrevented,
          });
        }, { passive: true });
      })()`);

      for (let i = 0; i < 6; i += 1) {
        wc.sendInputEvent({ type: 'mouseWheel', x: 300, y: 300, deltaX: 50, deltaY: 0, canScroll: true, hasPreciseScrollingDeltas: true });
        await new Promise((r) => setTimeout(r, 12));
      }
      await new Promise((r) => setTimeout(r, 180));
      const urlAfterOverscroll = wc.getURL();
      const wheelLog = await wc.executeJavaScript('window.__wheelLog || []').catch(() => []);
      return {
        urlAfterOverscroll,
        navigatedByChromiumNativeOverscroll: urlAfterOverscroll.includes('/page1'),
        inputEventCount: inputEvents.length,
        sampleInputEvents: inputEvents.slice(0, 3),
        wheelCount: wheelLog.length,
        sampleWheelEvents: wheelLog.slice(0, 2),
        keyEvents,
        appCmds,
      };
    });
    return logData;
  } finally {
    await app.close().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function runSpikeD(port, scaleFactor) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `spike-d-${scaleFactor}-`));
  const app = await _electron.launch({
    executablePath: path.join(REPO, 'node_modules/electron/dist/electron.exe'),
    cwd: REPO,
    args: ['.', `--user-data-dir=${dir}`, `--force-device-scale-factor=${scaleFactor}`, '--mute-audio'],
  });
  try {
    const ui = await app.firstWindow();
    await ui.waitForSelector('.tab');
    await sleep(400);

    // Measure start page capture
    const startPageStats = await app.evaluate(async ({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0];
      const times = [];
      let pngBytes = 0;
      let jpgBytes = 0;
      for (let i = 0; i < 5; i += 1) {
        const t0 = performance.now();
        const img = await win.webContents.capturePage();
        times.push(performance.now() - t0);
        if (i === 0) {
          pngBytes = img.toPNG().length;
          const sz = img.getSize();
          const scaled = img.resize({ width: Math.max(1, Math.round(sz.width * 0.5)), quality: 'good' });
          jpgBytes = scaled.toJPEG(80).length;
        }
      }
      return { medianMs: times.sort((a, b) => a - b)[2], pngKB: +(pngBytes / 1024).toFixed(1), jpgHalfScaleKB: +(jpgBytes / 1024).toFixed(1) };
    });

    await ui.evaluate((u) => window.browser.navigate(u), `http://127.0.0.1:${port}/page1`);
    await sleep(700);
    const webStats = await app.evaluate(async ({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => c.getURL().includes('/page1'));
      const times = [];
      let sizeInfo = null;
      for (let i = 0; i < 6; i += 1) {
        const t0 = performance.now();
        const img = await wc.capturePage();
        times.push(performance.now() - t0);
        if (i === 0) {
          const sz = img.getSize();
          const png = img.toPNG();
          const downscaled = img.resize({ width: Math.max(1, Math.round(sz.width * 0.5)), quality: 'good' });
          const jpg = downscaled.toJPEG(80);
          sizeInfo = { pixelSize: sz, rawBitmapMB: +((sz.width * sz.height * 4) / (1024 * 1024)).toFixed(2), pngKB: +(png.length / 1024).toFixed(1), jpgHalfScaleKB: +(jpg.length / 1024).toFixed(1) };
        }
      }
      times.sort((a, b) => a - b);
      return { medianMs: +times[2].toFixed(2), p95Ms: +times[5].toFixed(2), ...sizeInfo };
    });
    return { scaleFactor, startPageStats, webStats };
  } finally {
    await app.close().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function runSpikeCEF(port) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spike-cef-'));
  const app = await _electron.launch({
    executablePath: path.join(REPO, 'node_modules/electron/dist/electron.exe'),
    cwd: REPO,
    args: ['.', `--user-data-dir=${dir}`, '--mute-audio'],
  });
  try {
    const ui = await app.firstWindow();
    await ui.waitForSelector('.tab');
    await ui.evaluate((u) => window.browser.navigate(u), `http://127.0.0.1:${port}/page1`);
    await sleep(600);

    // Spike C: measure page-side wheel + composedPath inspection over 500 events
    const spikeC = await app.evaluate(async ({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => c.getURL().includes('/page1'));
      return wc.executeJavaScript(`(() => {
        const target = document.getElementById('hs');
        target.scrollLeft = 40;
        const times = [];
        for (let i = 0; i < 500; i += 1) {
          const t0 = performance.now();
          let consumed = false;
          const path = [target, document.body, document.documentElement];
          for (const el of path) {
            const st = getComputedStyle(el);
            if ((st.overflowX === 'auto' || st.overflowX === 'scroll') && el.scrollWidth > el.clientWidth + 1 && el.scrollLeft > 1) {
              consumed = true;
              break;
            }
          }
          if (!consumed) throw new Error('expected consumed');
          times.push(performance.now() - t0);
        }
        times.sort((a, b) => a - b);
        return { samples: times.length, p50Ms: +times[250].toFixed(4), p95Ms: +times[475].toFixed(4) };
      })()`);
    });

    // Spike E: compare UI rAF transform animation vs overlay WebContentsView vs live view setBounds
    const uiRaf = await ui.evaluate(() => new Promise((resolve) => {
      const box = document.createElement('div');
      box.style.cssText = 'position:fixed;inset:94px 0 0 0;background:#1b2840;will-change:transform;z-index:9999;pointer-events:none;';
      document.body.append(box);
      const deltas = [];
      let prev = performance.now();
      let frame = 0;
      function step(now) {
        deltas.push(now - prev);
        prev = now;
        frame += 1;
        box.style.transform = `translate3d(${frame * 4}px, 0, 0)`;
        if (frame < 40) requestAnimationFrame(step);
        else {
          box.remove();
          resolve(deltas.slice(1));
        }
      }
      requestAnimationFrame(step);
    }));

    const boundsRes = await app.evaluate(async ({ BrowserWindow, WebContentsView }) => {
      const win = BrowserWindow.getAllWindows()[0];
      const baseBounds = win.getContentBounds();
      const view = win.contentView.children.find((v) => v instanceof WebContentsView);
      const deltas = [];
      let prev = performance.now();
      for (let i = 1; i <= 35; i += 1) {
        await new Promise((r) => setTimeout(r, 16));
        const t0 = performance.now();
        view.setBounds({ x: i * 4, y: 94, width: baseBounds.width, height: Math.max(100, baseBounds.height - 94) });
        deltas.push({ frameGapMs: t0 - prev, setBoundsCallMs: performance.now() - t0 });
        prev = t0;
      }
      view.setBounds({ x: 0, y: 94, width: baseBounds.width, height: Math.max(100, baseBounds.height - 94) });

      // Quick test of transparent overlay WebContentsView creation + show latency
      const ovT0 = performance.now();
      const ov = new WebContentsView({ webPreferences: { transparent: true, backgroundThrottling: false, sandbox: true } });
      ov.setBackgroundColor('#00000000');
      win.contentView.addChildView(ov);
      ov.setBounds({ x: 0, y: 94, width: baseBounds.width, height: Math.max(100, baseBounds.height - 94) });
      const ovCreateMs = performance.now() - ovT0;
      win.contentView.removeChildView(ov);
      ov.webContents.close();
      return { setBoundsCallP95Ms: +Math.max(...deltas.map((d) => d.setBoundsCallMs)).toFixed(3), frameGapP95Ms: +deltas.map((d) => d.frameGapMs).sort((a, b) => a - b)[Math.floor(deltas.length * 0.95)].toFixed(2), transparentOverlayCreateMs: +ovCreateMs.toFixed(2) };
    });

    // Spike F: bfcache & back latency check (/page1 -> /page2 -> Back)
    await ui.evaluate((u) => window.browser.navigate(u), `http://127.0.0.1:${port}/page2`);
    await sleep(500);
    const backCached = await app.evaluate(async ({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => c.getURL().includes('/page2'));
      const t0 = performance.now();
      const navDone = new Promise((res) => wc.once('did-navigate', () => res(performance.now() - t0)));
      const stopDone = new Promise((res) => wc.once('did-stop-loading', () => res(performance.now() - t0)));
      wc.navigationHistory.goBack();
      const [didNavMs, didStopMs] = await Promise.all([navDone, stopDone]);
      const persisted = await wc.executeJavaScript('window.__persistedEvents || []');
      return { didNavMs: +didNavMs.toFixed(2), didStopMs: +didStopMs.toFixed(2), persisted, bfcacheHit: Boolean(persisted.some((e) => e.persisted)) };
    });

    await ui.evaluate((u) => window.browser.navigate(u), `http://127.0.0.1:${port}/nostore`);
    await sleep(500);
    await ui.evaluate((u) => window.browser.navigate(u), `http://127.0.0.1:${port}/page2`);
    await sleep(500);
    const backNoStore = await app.evaluate(async ({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => c.getURL().includes('/page2'));
      const t0 = performance.now();
      const stopDone = new Promise((res) => wc.once('did-stop-loading', () => res(performance.now() - t0)));
      wc.navigationHistory.goBack();
      const didStopMs = await stopDone;
      return { didStopMs: +didStopMs.toFixed(2) };
    });

    return {
      spikeC,
      spikeE: {
        uiRafMedianMs: +percentile(uiRaf, 0.5).toFixed(2),
        uiRafP95Ms: +percentile(uiRaf, 0.95).toFixed(2),
        uiRafDroppedOver20Ms: uiRaf.filter((d) => d > 20).length,
        boundsRes,
      },
      spikeF: { backCached, backNoStore },
    };
  } finally {
    await app.close().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

(async () => {
  const srv = await startFixtureServer();
  const port = srv.address().port;
  try {
    const ab = await runSpikeAB(port);
    const d100 = await runSpikeD(port, 1.0);
    const d150 = await runSpikeD(port, 1.5);
    const d200 = await runSpikeD(port, 2.0);
    const cef = await runSpikeCEF(port);
    console.log(JSON.stringify({ ab, spikeD: [d100, d150, d200], ...cef }, null, 2));
  } finally {
    srv.close();
  }
})();
