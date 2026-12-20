'use strict';

const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const readline = require('node:readline/promises');
const { launchBrowser } = require('../test/e2e/harness');

const fixture = `<!doctype html><meta charset="utf-8"><title>Dino gesture fixture</title>
<style>
body{font:18px system-ui;margin:32px;min-height:190vh}
.scroller{overflow-x:auto;width:320px;max-width:90%;border:1px solid;padding:12px}
.scroller div{width:960px}
</style>
<h1>Gesture trace fixture</h1>
<p>Swipe on this page, scroll the box, try pinch or Shift+wheel, and type in the test field.</p>
<div class="scroller"><div>Horizontal scroller. Move in either direction, then try again at an edge.</div></div>
<p><label>Typing guard sample <input autocomplete="off" spellcheck="false"></label></p>
<script>
window.gestureTrace = [];
function record(event) {
  if (gestureTrace.length < 16000) gestureTrace.push(event);
}
window.addEventListener('wheel', (event) => {
  const { deltaMode, deltaX: dx, deltaY: dy, ctrlKey, shiftKey, altKey, metaKey, clientY } = event;
  const path = event.composedPath();
  const scroller = path.find((node) => node instanceof HTMLElement && node.classList.contains('scroller'));
  const sample = { source: 'wheel', t: performance.now(), dx, dy, deltaMode, ctrl: ctrlKey,
    shift: shiftKey, alt: altKey, meta: metaKey, pointerY: clientY, viewWidth: window.innerWidth,
    region: scroller ? 'horizontal-box' : path.some((node) => node instanceof HTMLInputElement) ? 'input' : 'page',
    scrollLeft: scroller?.scrollLeft ?? null,
    scrollMax: scroller ? scroller.scrollWidth - scroller.clientWidth : null };
  queueMicrotask(() => record({ ...sample, defaultPrevented: event.defaultPrevented }));
}, { capture: true, passive: true });
window.addEventListener('keydown', (event) => {
  const nav = event.altKey && ['ArrowLeft', 'ArrowRight'].includes(event.key) ? event.key : null;
  record({ source: 'key', t: performance.now(), navigationKey: nav, character: event.key.length === 1 });
}, true);
</script>`;

async function record() {
  const out = process.argv.find((arg) => arg.startsWith('--out='))?.slice('--out='.length);
  if (!out) throw new Error('Usage: node spikes/record-gestures.js --out=<new-file.json>');
  if (!process.stdin.isTTY) throw new Error('Run this recorder in an interactive Windows terminal.');
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(fixture);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  let browser;
  const terminal = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    browser = await launchBrowser({ logName: 'gesture-recorder' });
    const { electronApp: app, uiPage: ui } = browser;
    await ui.waitForSelector('.tab');
    const fixtureUrl = `http://127.0.0.1:${server.address().port}/gesture-fixture`;
    await ui.evaluate((url) => window.browser.navigate(url), fixtureUrl);
    await ui.waitForFunction((url) => document.querySelector('#address').value === url, fixtureUrl);
    await app.evaluate(async ({ BrowserWindow, webContents }, url) => {
      const tab = webContents.getAllWebContents().find((contents) => contents.getURL() === url);
      if (tab.isLoading()) await new Promise((resolve) => tab.once('did-finish-load', resolve));
      const win = BrowserWindow.getAllWindows()[0];
      const stream = [];
      const add = (event) => { if (stream.length < 16000) stream.push(event); };
      tab.gestureRecorderStream = stream;
      tab.on('input-event', (_event, input) => {
        if (/^(mouseWheel|gestureScroll)/.test(input.type)) {
          const { type, deltaX, deltaY, phase, momentumPhase } = input;
          add({ source: 'input-event', t: Date.now(), type, deltaX, deltaY, phase, momentumPhase });
        }
      });
      win.on('app-command', (_event, command) => {
        if (/back|forward/.test(command)) add({ source: 'app-command', t: Date.now(), command });
      });
      win.focus();
      tab.focus();
    }, fixtureUrl);
    await terminal.question('Record swipes over the fixture, then return here and press Enter to save. ');
    const stream = await app.evaluate(async ({ webContents }, url) => {
      const tab = webContents.getAllWebContents().find((contents) => contents.getURL() === url);
      return {
        mainEvents: tab.gestureRecorderStream,
        pageEvents: await tab.executeJavaScript('window.gestureTrace'),
      };
    }, fixtureUrl);
    const destination = path.resolve(out);
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Local benchmark input or output path.
    await fs.writeFile(destination, JSON.stringify({
      schema: 1,
      recordedAt: new Date().toISOString(),
      ...stream,
    }, null, 2) + '\n', { flag: 'wx' });
    console.log(`Saved ${stream.pageEvents.length} page and ${stream.mainEvents.length} main events to ${destination}`);
  } finally {
    terminal.close();
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

record().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
