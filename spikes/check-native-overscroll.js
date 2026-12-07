'use strict';
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');

const REPO = path.resolve(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const srv = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<html><body><h1>${req.url}</h1></body></html>`);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spike-native-'));

  const app = await _electron.launch({
    executablePath: path.join(REPO, 'node_modules/electron/dist/electron.exe'),
    cwd: REPO,
    args: ['.', `--user-data-dir=${dir}`, '--mute-audio', '--enable-features=OverscrollHistoryNavigation,TouchpadOverscrollHistoryNavigation,ElasticOverscrollWin'],
  });
  try {
    const ui = await app.firstWindow();
    await ui.waitForSelector('.tab');
    // Unregister cosmetic-preload on session to isolate PURE Chromium overscroll
    await app.evaluate(({ session }) => {
      for (const p of ['browser-session', 'persist:browser-session']) {
        const s = session.fromPartition(p);
        s.setPreloads?.([]);
        for (const entry of s.getPreloadScripts?.() || []) {
          s.unregisterPreloadScript(entry.id);
        }
      }
    });
    await ui.evaluate((u) => window.browser.navigate(u), `http://127.0.0.1:${port}/one`);
    await sleep(500);
    await ui.evaluate((u) => window.browser.navigate(u), `http://127.0.0.1:${port}/two`);
    await sleep(500);

    const res = await app.evaluate(async ({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => c.getURL().includes('/two'));
      const evs = [];
      wc.on('input-event', (_e, ev) => evs.push(JSON.parse(JSON.stringify(ev))));
      for (let i = 0; i < 6; i += 1) {
        wc.sendInputEvent({ type: 'mouseWheel', x: 300, y: 300, deltaX: 60, deltaY: 0, canScroll: true, hasPreciseScrollingDeltas: true });
        await new Promise((r) => setTimeout(r, 15));
      }
      await new Promise((r) => setTimeout(r, 250));
      return { urlAfter: wc.getURL(), evs: evs.slice(0, 8), totalEvs: evs.length };
    });
    console.log(JSON.stringify(res, null, 2));
  } finally {
    await app.close().catch(() => {});
    srv.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
