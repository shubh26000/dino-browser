'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');

const REPO = path.resolve(__dirname, '..', '..');
const PACKAGED = process.argv.includes('--packaged');
const SOAK = process.argv.includes('--soak');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForAddr(ui, substring, timeout = 7000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const val = await ui.inputValue('#address').catch(() => '');
    if (val.includes(substring)) return val;
    await sleep(40);
  }
  throw new Error(`Timed out waiting for #address to include "${substring}"; actual="${await ui.inputValue('#address')}"`);
}

async function waitForInternal(ui, pageName = 'home', timeout = 7000) {
  await ui.waitForFunction(
    (p) => !document.querySelector('#internal-page').hidden && document.querySelector('#address').value === (p === 'home' ? '' : `browser://${p}`),
    pageName,
    { timeout },
  );
}

async function focusMainWindow(app) {
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.webContents.getURL().endsWith('/index.html'));
    if (win) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
  });
  await sleep(60);
}

/**
 * Send horizontal/vertical mouseWheel ticks to active web WebContentsView (or internal UI page).
 * Note: Electron's sendInputEvent `deltaX` is scroll offset: +deltaX produces DOM WheelEvent.deltaX = -deltaX.
 * So finger swipe RIGHT (Back, DOM dx < 0) uses sendInputEvent deltaX > 0; finger swipe LEFT (Forward, DOM dx > 0) uses deltaX < 0.
 */
async function sendWebWheelBurst(app, steps, { x = 400, y = 300, modifiers = [], gapMs = 18, skipFocus = false } = {}) {
  if (!skipFocus) await focusMainWindow(app);
  for (const step of steps) {
    await app.evaluate(({ BrowserWindow, webContents }, payload) => {
      const uiIds = new Set(BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed()).map((w) => w.webContents.id));
      const target = webContents.getAllWebContents().find((wc) => !uiIds.has(wc.id) && !wc.isDestroyed());
      if (!target) throw new Error('No active web WebContents found');
      target.sendInputEvent({
        type: 'mouseWheel',
        x: payload.x,
        y: payload.y,
        deltaX: payload.deltaX,
        deltaY: payload.deltaY,
        canScroll: true,
        modifiers: payload.modifiers,
        hasPreciseScrollingDeltas: true,
      });
    }, { x: step.x ?? x, y: step.y ?? y, deltaX: -step.dx, deltaY: -step.dy, modifiers: step.modifiers || modifiers });
    await sleep(step.gapMs ?? gapMs);
  }
}

async function sendInternalWheelBurst(app, ui, steps, { x = 400, y = 300, modifiers = [], gapMs = 18 } = {}) {
  await focusMainWindow(app);
  await ui.mouse.move(x, y);
  for (const step of steps) {
    await app.evaluate(({ BrowserWindow }, payload) => {
      const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.webContents.getURL().endsWith('/index.html'));
      win?.webContents.sendInputEvent({
        type: 'mouseWheel',
        x: payload.x,
        y: payload.y,
        deltaX: payload.deltaX,
        deltaY: payload.deltaY,
        canScroll: true,
        modifiers: payload.modifiers,
        hasPreciseScrollingDeltas: true,
      });
    }, { x: step.x ?? x, y: step.y ?? y, deltaX: -step.dx, deltaY: -step.dy, modifiers: step.modifiers || modifiers });
    await sleep(step.gapMs ?? gapMs);
  }
}

async function sendWheelToUrl(app, url, steps) {
  await app.evaluate(async ({ webContents }, { url, steps }) => {
    const tab = webContents.getAllWebContents().find((contents) => contents.getURL() === url && !contents.isDestroyed());
    if (!tab) throw new Error('The expected swipe target is not loaded.');
    for (const dx of steps) {
      tab.sendInputEvent({
        type: 'mouseWheel', x: 500, y: 340, deltaX: -dx, deltaY: 0, canScroll: true,
        hasPreciseScrollingDeltas: steps.length > 1,
      });
      if (steps.length > 1) await new Promise((resolve) => setTimeout(resolve, 18));
    }
  }, { url, steps });
}

function percentile(values, p) {
  const ordered = values.toSorted((a, b) => a - b);
  return ordered[Math.max(0, Math.ceil(p * ordered.length) - 1)] ?? null;
}

async function measureRepeatedSwipes(app, ui, base) {
  const warmupCount = 8;
  const measuredCount = 60;
  const latencies = [];
  const frameIntervals = [];
  const memory = [];
  const pathFor = (index) => `/page/${index}`;
  for (const index of [1, 2]) {
    await ui.evaluate((url) => window.browser.navigate(url), base + pathFor(index));
    await waitForAddr(ui, pathFor(index));
  }
  await focusMainWindow(app);
  await sleep(650);
  const overlay = app.windows().find((page) => page.url().includes('gesture-overlay.html'));
  assert.ok(overlay, 'An overlay is ready after loading the web pages');
  for (let i = 0; i < warmupCount + measuredCount; i += 1) {
    const from = pathFor(i % 2 === 0 ? 2 : 1);
    const to = pathFor(i % 2 === 0 ? 1 : 2);
    await sendWheelToUrl(app, base + from, Array(9).fill(i % 2 === 0 ? -45 : 45));
    await waitForAddr(ui, to);
    // Leave a quiet gap for the gesture cooldown and let the animation finish.
    await sleep(550);
    if (i < warmupCount) continue;
    const stat = await overlay.evaluate(() => window.__dinoGestureStats);
    if (Number.isFinite(stat.firstTrackingFrameMs)) latencies.push(stat.firstTrackingFrameMs);
    frameIntervals.push(...stat.frameDeltas);
    const swipe = i + 1 - warmupCount;
    if (swipe === 1 || swipe % 10 === 0) {
      const mainRssMiB = await app.evaluate(() => process.memoryUsage().rss / (1024 * 1024));
      memory.push({ swipe, mainRssMiB: +mainRssMiB.toFixed(1) });
    }
  }
  assert.equal(latencies.length, measuredCount, 'Every measured swipe must report its first frame');
  const frameP95 = percentile(frameIntervals, 0.95);
  console.log('Repeated swipe measurements:', JSON.stringify({
    measuredCount, warmupCount,
    mainInputToFirstFrameMs: { median: percentile(latencies, 0.5), p95: percentile(latencies, 0.95) },
    animationFrameIntervalMs: { median: percentile(frameIntervals, 0.5), p95: frameP95, max: Math.max(...frameIntervals) },
    mainProcessMemory: memory,
  }));
}

async function launchDino(profileDir) {
  const executablePath = PACKAGED
    ? path.join(REPO, 'dist', 'win-unpacked', 'Dino Browser.exe')
    : path.join(REPO, 'node_modules', 'electron', 'dist', 'electron.exe');
  const args = PACKAGED
    ? [`--user-data-dir=${profileDir}`, '--mute-audio']
    : ['.', `--user-data-dir=${profileDir}`, '--mute-audio'];
  const app = await _electron.launch({ executablePath, cwd: REPO, args });
  const ui = await app.firstWindow();
  await ui.waitForSelector('.tab');
  return { app, ui };
}

function makeGuardsHtml() {
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Guards Fixture</title>
<style>
  body { margin: 0; font-family: sans-serif; height: 2200px; }
  .row { display: flex; flex-wrap: wrap; gap: 8px; padding: 12px; }
  #safe-zone { width: 220px; height: 90px; background: #1e293b; color: #fff; padding: 8px; }
  #hscroll { width: 220px; height: 90px; overflow-x: auto; background: #0f172a; }
  #hscroll-inner { width: 1400px; height: 60px; background: linear-gradient(90deg, #3b82f6, #10b981); }
  #prevent-zone { width: 220px; height: 90px; background: #334155; color: #fff; }
</style>
</head>
<body>
  <div class="row">
    <div id="safe-zone">Safe Swipe Surface</div>
    <div id="hscroll"><div id="hscroll-inner">Scrollable Horizontal Code/Table</div></div>
    <div id="prevent-zone">Prevented Zone</div>
    <canvas id="canvas-pad" width="220" height="90"></canvas>
    <video id="video-el" width="220" height="90" controls></video>
    <textarea id="txt" rows="3" cols="24">Edit text here</textarea>
    <input id="inp" type="text" value="Typing input">
    <input id="range" type="range" min="0" max="100" value="50">
    <iframe id="subframe" width="240" height="90" src="/subframe"></iframe>
  </div>
  <button id="fs-btn" type="button">FS</button>
  <script>
    document.getElementById('prevent-zone').addEventListener('wheel', (e) => { e.preventDefault(); }, { passive: false });
    document.getElementById('fs-btn').addEventListener('click', () => {
      document.getElementById('video-el').requestFullscreen?.().catch(() => {});
    });
  </script>
</body>
</html>`;
}

async function runGestureE2E() {
  const srv = http.createServer((req, res) => {
    const u = req.url.split('?')[0];
    if (u === '/guards') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(makeGuardsHtml());
      return;
    }
    if (u === '/page/2') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><title>Video player fixture</title>
        <video style="position:fixed;inset:0;width:100%;height:100%;background:#15151a"></video>
        <script>document.querySelector('video').addEventListener('wheel', event => event.stopPropagation());</script>`);
      return;
    }
    if (u === '/subframe') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!DOCTYPE html><html><body style="margin:0"><div id="sub-hscroll" style="width:220px;height:80px;overflow-x:auto"><div style="width:1200px;height:60px;background:#6366f1">Subframe HScroll</div></div></body></html>');
      return;
    }
    if (u === '/sensitive') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!DOCTYPE html><html><head><title>Login</title></head><body><form><input type="password" id="pw" value="secret"></form></body></html>');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!DOCTYPE html><html><head><title>Page ${u}</title></head><body style="height:2400px"><h1>${u}</h1></body></html>`);
  });

  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const port = srv.address().port;
  const base = `http://127.0.0.1:${port}`;
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dino-gesture-e2e-'));
  let current = await launchDino(profileDir);

  try {
    const { app, ui } = current;
    await focusMainWindow(app);

    // 1. Verify Start Page -> /guards -> /page/2 chain (S1 via swipe gesture!)
    await waitForInternal(ui, 'home');
    await ui.evaluate((u) => window.browser.navigate(u), `${base}/guards`);
    await waitForAddr(ui, '/guards');
    await sleep(350); // allow idle snapshot capture
    await ui.evaluate((u) => window.browser.navigate(u), `${base}/page/2`);
    await waitForAddr(ui, '/page/2');
    await sleep(350);

    // Start Chromium contentTracing during animated slow swipe back + settle
    await app.evaluate(async ({ contentTracing }) => {
      await contentTracing.startRecording({
        included_categories: ['blink.user_timing', 'cc', 'devtools.timeline', 'ipc'],
      });
    });

    // 2. A swipe over a custom video player works even if the player stops bubbling.
    const slowBackSteps = Array.from({ length: 10 }, () => ({ dx: -36, dy: 0 }));
    await sendWebWheelBurst(app, slowBackSteps, { x: 500, y: 350, gapMs: 18 });
    await sleep(360); // releaseIdleMs (120) + commit slide (240)
    await waitForAddr(ui, '/guards');

    const tracePath = path.join(profileDir, 'gesture-trace.json');
    await app.evaluate(async ({ contentTracing }, outPath) => {
      await contentTracing.stopRecording(outPath);
    }, tracePath);
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
    const traceBytes = fs.statSync(tracePath).size;
    assert.equal(traceBytes > 1000, true, 'Chromium contentTracing must record gesture animation');

    const overlayPage = app.windows().find((p) => p.url().includes('gesture-overlay.html'));
    const stats = overlayPage
      ? await overlayPage.evaluate(() => window.__dinoGestureStats)
      : await ui.evaluate(() => window.__dinoGestureStats);
    assert.equal(stats.frames > 0, true, `Expected rAF gesture animation frames; got ${JSON.stringify(stats)}`);
    const sorted = [...stats.frameDeltas].sort((a, b) => a - b);
    const medianDeltaMs = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
    if (sorted.length >= 2) {
      assert.equal(medianDeltaMs < 35, true, `Expected fluid rAF cadence; median frame delta was ${medianDeltaMs.toFixed(2)}ms`);
    }
    const perfSummary = {
      frames: stats.frames,
      mainInputToFirstFrameMs: stats.firstTrackingFrameMs,
      medianRafDeltaMs: +medianDeltaMs.toFixed(2),
      maxRafDeltaMs: +stats.maxFrameDeltaMs.toFixed(2),
      traceBytes,
    };
    console.log('Gesture animation telemetry:', JSON.stringify(perfSummary));

    // 3. Cooldown guard + fast flick swipe left (Forward) -> /page/2 -> Wait cooldown -> Back -> /guards
    await sleep(550);
    const fastFlickForward = [
      { dx: 30, dy: 0 },
      { dx: 48, dy: 1 },
      { dx: 52, dy: 0 },
    ];
    await sendWebWheelBurst(app, fastFlickForward, { x: 500, y: 350, gapMs: 12 });
    await sleep(220);
    await waitForAddr(ui, '/page/2');

    // Double-trigger cooldown test: immediate second swipe within 500ms must be ignored
    await sendWebWheelBurst(app, fastFlickForward.map((s) => ({ ...s, dx: -s.dx })), { x: 500, y: 350, gapMs: 12 });
    await sleep(220);
    assert.equal((await ui.inputValue('#address')).includes('/page/2'), true, 'Immediate swipe during cooldown must not double-navigate');

    // 4. Swipe all the way back through /guards -> Start Page!
    await sleep(550);
    await sendWebWheelBurst(app, slowBackSteps, { x: 500, y: 350, gapMs: 18 });
    await sleep(220);
    await waitForAddr(ui, '/guards');

    await sleep(550);
    await sendWebWheelBurst(app, slowBackSteps, { x: 500, y: 350, gapMs: 18 });
    await sleep(220);
    await waitForInternal(ui, 'home');

    // 5. Dead-end rubber band at Start Page (index 0): swipe Back further must NOT navigate or crash, still on Start Page
    await sleep(550);
    await sendInternalWheelBurst(app, ui, [{ dx: -24, dy: 0 }, { dx: -28, dy: 0 }], { x: 500, y: 320, gapMs: 18 });
    await sleep(220);
    await waitForInternal(ui, 'home');

    // 6. Swipe Forward from Start Page back to /guards
    await sleep(550);
    const homeFwdSteps = Array.from({ length: 9 }, () => ({ dx: 38, dy: 0 }));
    await sendInternalWheelBurst(app, ui, homeFwdSteps, { x: 500, y: 320, gapMs: 18 });
    await sleep(220);
    await waitForAddr(ui, '/guards');
    await sleep(550);

    // 7. MUST-NOT-NAVIGATE MATRIX on /guards (we are at index 1 with canGoBack=true, canGoForward=true!)
    function measureElementBoxes() {
      return app.evaluate(({ BrowserWindow, webContents }) => {
        const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed());
        const winWcId = win.webContents.id;
        const target = webContents.getAllWebContents().find((wc) => wc.id !== winWcId && !wc.isDestroyed());
        return target.executeJavaScript(`(() => {
          const ids = ['safe-zone', 'hscroll', 'prevent-zone', 'canvas-pad', 'video-el', 'txt', 'inp', 'range', 'subframe'];
          const out = {};
          for (const id of ids) {
            const r = document.getElementById(id).getBoundingClientRect();
            out[id] = { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
          }
          return out;
        })()`);
      });
    }
    const boxes = await measureElementBoxes();

    async function assertMustNotNavigate(label, fn) {
      await fn();
      await sleep(220);
      const addr = await ui.inputValue('#address');
      assert.equal(addr.includes('/guards'), true, `Must-not-navigate [${label}] unexpectedly navigated to ${addr}`);
      await sleep(180); // clear gestureGapMs cleanly
    }

    // 7a. Vertical scroll with horizontal drift
    await assertMustNotNavigate('vertical-scroll-drift', () => sendWebWheelBurst(app, [
      { dx: -4, dy: 30 },
      { dx: -30, dy: 36 },
      { dx: -50, dy: 25 },
      { dx: -60, dy: 10 },
    ], { ...boxes['safe-zone'], gapMs: 16 }));
    await app.evaluate(async ({ BrowserWindow, webContents }) => {
      const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed());
      const target = webContents.getAllWebContents().find((wc) => wc.id !== win.webContents.id && !wc.isDestroyed());
      await target.executeJavaScript('window.scrollTo(0, 0)');
    });
    await sleep(60);

    // 7b. Horizontal scrollable element (#hscroll)
    await assertMustNotNavigate('overflow-x-container', () => sendWebWheelBurst(app, [
      { dx: 35, dy: 0 }, { dx: 45, dy: 0 }, { dx: 55, dy: 0 }, { dx: 55, dy: 0 }, { dx: 55, dy: 0 },
    ], { ...boxes.hscroll, gapMs: 16 }));

    // 7c. Horizontal scrollable iframe (#subframe)
    await assertMustNotNavigate('iframe-overflow-x', () => sendWebWheelBurst(app, [
      { dx: 35, dy: 0 }, { dx: 45, dy: 0 }, { dx: 55, dy: 0 }, { dx: 55, dy: 0 }, { dx: 55, dy: 0 },
    ], { ...boxes.subframe, gapMs: 16 }));

    // 7d. Page preventDefault() listener
    await assertMustNotNavigate('prevent-default', () => sendWebWheelBurst(app, slowBackSteps, { ...boxes['prevent-zone'], gapMs: 16 }));

    // 7e. Canvas, Video, Textarea, Input, Range slider
    for (const key of ['canvas-pad', 'video-el', 'txt', 'inp', 'range']) {
      // eslint-disable-next-line security/detect-object-injection -- Fixture keys defined by the test.
      await assertMustNotNavigate(`interactive-${key}`, () => sendWebWheelBurst(app, slowBackSteps, { ...boxes[key], gapMs: 16 }));
    }

    // 7f. Pinch zoom (ctrlKey) & Shift+wheel
    await assertMustNotNavigate('ctrl-pinch-zoom', () => sendWebWheelBurst(app, slowBackSteps, { ...boxes['safe-zone'], modifiers: ['control'], gapMs: 16 }));
    await assertMustNotNavigate('shift-wheel', () => sendWebWheelBurst(app, slowBackSteps, { ...boxes['safe-zone'], modifiers: ['shift'], gapMs: 16 }));

    // 7g. Retraction cancel (swipe out then swipe back >25%)
    await assertMustNotNavigate('retraction-cancel', () => sendWebWheelBurst(app, [
      { dx: -40, dy: 0 },
      { dx: -50, dy: 0 },
      { dx: -50, dy: 0 },
      { dx: 45, dy: 0 },
      { dx: 45, dy: 0 },
    ], { ...boxes['safe-zone'], gapMs: 18 }));

    // 7h. Typing guard (<400ms after keyDown)
    await assertMustNotNavigate('typing-guard', async () => {
      await app.evaluate(({ BrowserWindow, webContents }) => {
        const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed());
        const target = webContents.getAllWebContents().find((wc) => wc.id !== win.webContents.id && !wc.isDestroyed());
        target.sendInputEvent({ type: 'keyDown', keyCode: 'A' });
        target.sendInputEvent({ type: 'keyUp', keyCode: 'A' });
      });
      await sendWebWheelBurst(app, slowBackSteps, { ...boxes['safe-zone'], gapMs: 16 });
    });

    // 7i. Mouse button held guard
    await assertMustNotNavigate('mousedown-guard', async () => {
      await focusMainWindow(app);
      const point = boxes['safe-zone'];
      const pressed = await app.evaluate(async ({ webContents }, { url, point }) => {
        const target = webContents.getAllWebContents().find((wc) => !wc.isDestroyed() && wc.getURL() === url);
        if (!target) throw new Error('Mouse guard fixture is unavailable.');
        target.focus();
        await target.executeJavaScript(`void (window.dinoGuardPress = new Promise((resolve) => {
          window.addEventListener('mousedown', (event) => {
            resolve(event.isTrusted && event.button === 0 && event.target.id === 'safe-zone');
          }, { once: true, capture: true });
          setTimeout(() => resolve(false), 1500);
        }))`);
        target.sendInputEvent({ type: 'mouseDown', ...point, button: 'left', clickCount: 1 });
        return { id: target.id, observed: await target.executeJavaScript('window.dinoGuardPress') };
      }, { url: `${base}/guards`, point });
      try {
        assert.equal(pressed.observed, true, 'The guarded page must receive a trusted left-button press');
        await sendWebWheelBurst(app, slowBackSteps, {
          ...point, gapMs: 16, skipFocus: true, modifiers: ['leftbuttondown'],
        });
      } finally {
        await app.evaluate(({ webContents }, { id, point }) => {
          webContents.fromId(id)?.sendInputEvent({ type: 'mouseUp', ...point, button: 'left', clickCount: 1 });
        }, { id: pressed.id, point });
      }
    });

    // 7j. Open toolbar menu / findbar guard
    await assertMustNotNavigate('dialog-menu-guard', async () => {
      await ui.click('#browser-menu-button');
      await sleep(120);
      await sendWebWheelBurst(app, slowBackSteps, { ...boxes['safe-zone'], gapMs: 16, skipFocus: true });
      await focusMainWindow(app);
    });
    await assertMustNotNavigate('findbar-guard', async () => {
      await focusMainWindow(app);
      await app.evaluate(({ BrowserWindow }) => {
        const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.webContents.getURL().endsWith('/index.html'));
        win?.webContents.send('browser:show-find');
      });
      await ui.waitForSelector('#find-bar:not([hidden])');
      await sendWebWheelBurst(app, slowBackSteps, { ...boxes['safe-zone'], gapMs: 16 });
      await ui.click('#find-close');
    });

    // 8. Private window swipe test (Start Page -> /page/1 -> /page/2 -> Swipe Back -> /page/1)
    await ui.evaluate(() => window.browser.newPrivateWindow?.());
    await sleep(450);
    const privWinIdx = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
    assert.equal(privWinIdx >= 2, true, 'Private window should open');
    const privPage = app.windows().find((p) => p !== ui && p.url().includes('index.html'));
    assert.ok(privPage, 'Private window renderer page should exist');
    await privPage.waitForSelector('#address');
    await privPage.evaluate((u) => window.browser.navigate(u), `${base}/page/1`);
    await waitForAddr(privPage, '/page/1');
    await sleep(300);
    await privPage.evaluate((u) => window.browser.navigate(u), `${base}/page/2`);
    await waitForAddr(privPage, '/page/2');
    await sleep(300);
    await app.evaluate(async ({ BrowserWindow, webContents }) => {
      const uiIds = new Set(BrowserWindow.getAllWindows().map((w) => w.webContents.id));
      const wc = webContents.getAllWebContents().find((c) => !uiIds.has(c.id) && !c.isDestroyed() && c.getURL().includes('/page/2'));
      if (!wc) throw new Error('Private window /page/2 WebContents not found');
      const priv = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.contentView.children.some((v) => v.webContents?.id === wc.id));
      if (!priv) throw new Error('Owner private BrowserWindow not found');
      if (priv.isMinimized()) priv.restore();
      priv.show();
      priv.focus();
      await new Promise((r) => setTimeout(r, 80));
      for (let i = 0; i < 10; i += 1) {
        wc.sendInputEvent({ type: 'mouseWheel', x: 400, y: 300, deltaX: 38, deltaY: 0, hasPreciseScrollingDeltas: true, canScroll: true });
        await new Promise((r) => setTimeout(r, 18));
      }
    });
    await waitForAddr(privPage, '/page/1');
    await privPage.close();
    await sleep(200);
    await focusMainWindow(app);

    // 9. Guided setup gives a recommendation and saves only when requested.
    await ui.evaluate(() => window.browser.openInternal('settings'));
    await waitForInternal(ui, 'settings');
    await ui.evaluate(() => window.browser.updateSettings({ swipeSensitivity: 'high', swipeLegacyLineScroll: false }));
    await ui.click('button:has-text("Set up gestures…")');
    await ui.waitForSelector('dialog.gesture-test-dialog[open]');
    const padBox = await ui.locator('.gesture-test-pad').boundingBox();
    const padPosition = {
      x: Math.round(padBox.x + 25),
      y: Math.round(padBox.y + 25),
      gapMs: 18,
    };
    const progress = ui.locator('.gesture-setup-progress');
    await progress.filter({ hasText: '0 of 4' }).waitFor();
    await sendInternalWheelBurst(app, ui, [{ dx: -180, dy: 0 }], padPosition);
    await ui.locator('.gesture-test-telemetry').filter({ hasText: 'continuous swipe' }).waitFor();
    assert.ok((await progress.textContent()).includes('0 of 4'));
    for (let i = 0; i < 4; i += 1) {
      await sendInternalWheelBurst(app, ui, Array.from({ length: 8 }, () => ({
        dx: i % 2 === 0 ? -50 : 50, dy: 0,
      })), padPosition);
      await progress.filter({ hasText: `${i + 1} of 4` }).waitFor();
      await sleep(110);
    }
    await ui.getByText('Recommended sensitivity: Low').waitFor();
    assert.equal(await ui.evaluate(async () => (await window.browser.getLibrary()).settings.swipeSensitivity), 'high');
    assert.equal(await ui.inputValue('#address'), 'browser://settings');
    await ui.getByRole('button', { name: 'Apply recommendation' }).click();
    await ui.locator('dialog.gesture-test-dialog').waitFor({ state: 'detached' });
    assert.equal(await ui.evaluate(async () => (await window.browser.getLibrary()).settings.swipeSensitivity), 'low');
    await ui.click('button:has-text("Set up gestures…")');
    await ui.click('dialog.gesture-test-dialog button:has-text("Close")');
    assert.equal(await ui.evaluate(async () => (await window.browser.getLibrary()).settings.swipeSensitivity), 'low');

    // Mouse wheel navigation is independent of continuous swipe configuration.
    await ui.evaluate(() => window.browser.updateSettings({
      swipeNavigationEnabled: false, swipeMouseWheelNavigation: false,
    }));
    for (const url of [base + '/page/mouse1', base + '/page/mouse2']) {
      await ui.evaluate((address) => window.browser.navigate(address), url);
      await waitForAddr(ui, new URL(url).pathname);
    }
    await focusMainWindow(app);
    await sleep(260);
    await sendWheelToUrl(app, base + '/page/mouse2', [-120]);
    await sleep(220);
    assert.ok((await ui.inputValue('#address')).endsWith('/page/mouse2'));
    await ui.evaluate(() => window.browser.updateSettings({ swipeMouseWheelNavigation: true }));
    await sendWheelToUrl(app, base + '/page/mouse2', [-120]);
    await waitForAddr(ui, '/page/mouse1');
    await ui.evaluate(() => window.browser.updateSettings({
      swipeNavigationEnabled: true, swipeMouseWheelNavigation: false, swipeSensitivity: 'normal',
    }));

    if (SOAK) {
      await sleep(550);
      await measureRepeatedSwipes(app, ui, base);
    }

    // Reduced motion toggle check
    await ui.evaluate(() => window.browser.updateSettings({ reduceEffects: true, swipeNavigationEnabled: true }));
    await sleep(120);

    // 10. 500-swipe SnapshotStore + Recognizer stress/memory check inside running Electron app
    const stressResult = await app.evaluate(async ({ BrowserWindow }, repoRoot) => {
      const req = process.getBuiltinModule('module').createRequire(`${repoRoot}/package.json`);
      const { SnapshotStore } = req('./navigation-gestures/snapshot-store');
      const { GestureRecognizer } = req('./navigation-gestures/gesture-recognizer');
      const store = new SnapshotStore({ maxTotalBytes: 50 * 1024 * 1024, maxEntries: 180 });
      const rec = new GestureRecognizer();
      const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.webContents.getURL().endsWith('/index.html'));
      const sampleImg = await win.webContents.capturePage();
      const rssBefore = process.memoryUsage().rss;
      for (let i = 0; i < 500; i += 1) {
        const tabId = `tab-${i % 8}`;
        store.setFromNativeImage(tabId, `entry-${i}`, sampleImg);
        let t = i * 1000 + 10;
        for (let k = 0; k < 6; k += 1) {
          rec.processWheel({ t, dx: i % 2 === 0 ? -42 : 42, dy: 0, canGoBack: true, canGoForward: true, viewWidth: 1280 });
          t += 16;
        }
        rec.tick(t + 140);
        rec.finishAnimation(t + 160);
      }
      const statsSnap = store.stats();
      const rssAfter = process.memoryUsage().rss;
      store.clearAll();
      return {
        entries: statsSnap.count,
        totalBytes: statsSnap.totalBytes,
        rssDeltaMB: +((rssAfter - rssBefore) / (1024 * 1024)).toFixed(2),
      };
    }, REPO);
    assert.equal(stressResult.entries > 0 && stressResult.entries <= 180, true, '500-swipe stress must respect maxEntries LRU cap');
    assert.equal(stressResult.totalBytes <= 50 * 1024 * 1024, true, '500-swipe stress must respect 50MB SnapshotStore cap');

    console.log(`PASS Gesture E2E (${PACKAGED ? 'packaged' : 'dev'}) — navigation, accidental input guards, Private Windows, guided setup, separate mouse wheel preference, and snapshot cache cap (${JSON.stringify(stressResult)}) verified.`);
  } finally {
    await current.app.close().catch(() => {});
    srv.close();
    fs.rmSync(profileDir, { recursive: true, force: true });
  }
}

runGestureE2E().catch((err) => {
  console.error(err);
  process.exit(1);
});
