'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');

const REPO = path.resolve(__dirname, '..', '..');
const PACKAGED = process.argv.includes('--packaged');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForAddr(ui, substring, timeout = 7000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const val = await ui.inputValue('#address').catch(() => '');
    if (val.includes(substring)) return val;
    await sleep(50);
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

async function launchDino(profileDir, extraArgs = []) {
  const executablePath = PACKAGED
    ? path.join(REPO, 'dist', 'win-unpacked', 'Dino Browser.exe')
    : path.join(REPO, 'node_modules', 'electron', 'dist', 'electron.exe');
  const args = PACKAGED
    ? [`--user-data-dir=${profileDir}`, '--mute-audio', ...extraArgs]
    : ['.', `--user-data-dir=${profileDir}`, '--mute-audio', ...extraArgs];
  const app = await _electron.launch({ executablePath, cwd: REPO, args });
  const ui = await app.firstWindow();
  await ui.waitForSelector('.tab');
  return { app, ui };
}

async function runPhase2Acceptance() {
  const srv = http.createServer((req, res) => {
    const urlPath = req.url.split('?')[0];
    if (urlPath === '/redirect-source') {
      res.writeHead(302, { Location: '/redirect-target' });
      res.end();
      return;
    }
    if (urlPath === '/slow') {
      setTimeout(() => {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<html><head><title>Slow Page</title></head><body><h1>Slow</h1></body></html>');
      }, 900);
      return;
    }
    if (urlPath.startsWith('/step/')) {
      const n = urlPath.slice('/step/'.length);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<html><head><title>Step ${n}</title></head><body><h1>Step ${n}</h1><a id="open-popup" href="/step/popup" target="_blank">Open Blank</a></body></html>`);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<html><head><title>Page ${urlPath}</title></head><body><h1>${urlPath}</h1></body></html>`);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  const base = `http://127.0.0.1:${port}`;
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dino-p2-nav-e2e-'));

  let current = await launchDino(profileDir);
  try {
    let { app, ui } = current;
    await sleep(300);

    // 1. S2: Direct start-page URL navigation -> Back returns to Start Page
    await ui.evaluate((u) => window.browser.navigate(u), `${base}/step/a`);
    await waitForAddr(ui, '/step/a');
    assert.equal(await ui.evaluate(() => document.querySelector('#back').disabled), false, 'S2: Back must be enabled on first site from Start Page');
    await ui.click('#back');
    await waitForInternal(ui, 'home');
    assert.equal(await ui.evaluate(() => document.querySelector('#forward').disabled), false, 'S2: Forward must return to Site A');

    // 2. Back to Start Page -> Navigate elsewhere (/step/c) discards Forward entries
    await ui.evaluate((u) => window.browser.navigate(u), `${base}/step/c`);
    await waitForAddr(ui, '/step/c');
    assert.equal(await ui.evaluate(() => document.querySelector('#forward').disabled), true, 'Navigating from Start Page must discard old Forward entries');

    // 3. S1 across button, Alt+Left/Right, app-command, and 2-finger gesture: Start Page -> A -> B
    await ui.evaluate(() => window.browser.newTab());
    await waitForInternal(ui, 'home');
    await ui.evaluate((u) => window.browser.navigate(u), `${base}/step/a`);
    await waitForAddr(ui, '/step/a');
    await ui.evaluate((u) => window.browser.navigate(u), `${base}/step/b`);
    await waitForAddr(ui, '/step/b');

    // Dropdown entries check
    const backMenuEntries = await ui.evaluate(() => window.browser.getNavEntries('back'));
    assert.equal(backMenuEntries.length, 2);
    assert.equal(backMenuEntries[1].kind, 'internal', 'Start Page must appear in Back dropdown');

    // Back via Alt+ArrowLeft -> A -> Back via mouse app-command -> Start Page
    await app.evaluate(({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('/step/b'));
      wc.sendInputEvent({ type: 'keyDown', keyCode: 'Left', modifiers: ['alt'] });
    });
    await waitForAddr(ui, '/step/a');
    await app.evaluate(({ BrowserWindow }) => {
      const mainWin = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('index.html'));
      mainWin.emit('app-command', {}, 'browser-backward');
    });
    await waitForInternal(ui, 'home');
    // Forward via button -> A -> Forward via Alt+ArrowRight -> B
    await ui.click('#forward');
    await waitForAddr(ui, '/step/a');
    await app.evaluate(({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('/step/a'));
      wc.sendInputEvent({ type: 'keyDown', keyCode: 'Right', modifiers: ['alt'] });
    });
    await waitForAddr(ui, '/step/b');

    // An immediate wheel tail from the same driver command is ignored.
    await app.evaluate(async ({ webContents }) => {
      const wc = webContents.getAllWebContents().find((contents) => contents.getURL().includes('/step/b'));
      for (let i = 0; i < 4; i += 1) {
        wc.sendInputEvent({ type: 'mouseWheel', x: 300, y: 300, deltaX: 40, deltaY: 0, canScroll: true });
        await new Promise((resolve) => setTimeout(resolve, 15));
      }
    });
    await sleep(300);
    assert.ok((await ui.inputValue('#address')).endsWith('/step/b'));
    await sleep(250);

    // 4. 2-finger gesture back -> A -> back -> Start Page (Note: Start Page is internal, so wheel on A -> Start Page works!)
    await app.evaluate(async ({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('/step/b'));
      for (let i = 0; i < 4; i += 1) {
        wc.sendInputEvent({ type: 'mouseWheel', x: 300, y: 300, deltaX: 40, deltaY: 0, canScroll: true });
        await new Promise((r) => setTimeout(r, 15));
      }
    });
    await waitForAddr(ui, '/step/a');
    await sleep(750);
    await app.evaluate(async ({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('/step/a'));
      for (let i = 0; i < 4; i += 1) {
        wc.sendInputEvent({ type: 'mouseWheel', x: 300, y: 300, deltaX: 40, deltaY: 0, canScroll: true });
        await new Promise((r) => setTimeout(r, 15));
      }
    });
    await waitForInternal(ui, 'home');
    await sleep(550);
    const sendLineSwipe = () => ui.evaluate(async () => {
      for (let i = 0; i < 8; i += 1) {
        window.browser.sendGestureWheel({ dx: 3, dy: 0, deltaMode: 1, viewWidth: window.innerWidth, isTrusted: true });
        await new Promise((resolve) => setTimeout(resolve, 32));
      }
    });
    await sendLineSwipe();
    await sleep(170);
    assert.equal(await ui.inputValue('#address'), '', 'Legacy wheel input is off by default');
    await ui.evaluate(() => window.browser.updateSettings({ swipeLegacyLineScroll: true }));
    await sendLineSwipe();
    await waitForAddr(ui, '/step/a');
    await ui.evaluate(() => window.browser.updateSettings({ swipeLegacyLineScroll: false }));
    // Verify goToHistoryIndex directly jumps back to B
    await ui.evaluate(() => window.browser.goToHistoryIndex(2));
    await waitForAddr(ui, '/step/b');

    // 5. Redirect creates 1 user step, not 2; Link-opened tab has NO Start Page entry
    await ui.evaluate((u) => window.browser.navigate(u), `${base}/redirect-source`);
    await waitForAddr(ui, '/redirect-target');
    const entriesAfterRedir = await ui.evaluate(() => window.browser.getNavEntries('back'));
    assert.equal(entriesAfterRedir[0].url.includes('/step/b'), true, '302 redirect must not leave extra redirect-source entry');

    await ui.evaluate((u) => window.browser.navigate(u), `${base}/step/link-source`);
    await waitForAddr(ui, '/step/link-source');
    await app.evaluate(async ({ webContents }, url) => {
      const wc = webContents.getAllWebContents().find((contents) => contents.getURL() === url);
      await wc.executeJavaScript("document.querySelector('#open-popup').click()");
    }, `${base}/step/link-source`);
    await waitForAddr(ui, '/step/popup');
    assert.equal(await ui.evaluate(() => document.querySelector('#back').disabled), true, 'URL-opened tab must not start with Start Page');
    await ui.click('.tab.active .tab-close');
    await sleep(200);

    // 6. Exercise indexed navigation through a long history before testing persistence.
    await ui.evaluate(() => window.browser.newTab());
    await waitForInternal(ui, 'home');
    for (let i = 1; i <= 20; i += 1) {
      const step = `/chain/${String(i).padStart(2, '0')}`;
      await ui.evaluate((u) => window.browser.navigate(u), base + step);
      await waitForAddr(ui, step);
    }
    assert.equal(await ui.evaluate(async () => (await window.browser.getNavEntries('back')).length), 20);
    await ui.evaluate(() => window.browser.goToHistoryIndex(0));
    await waitForInternal(ui, 'home');
    await ui.evaluate(() => window.browser.goToHistoryIndex(20));
    await waitForAddr(ui, '/chain/20');
    await ui.click('.tab.active .tab-close');

    // Close and reopen a separate tab with five prior entries.
    await ui.evaluate(() => window.browser.newTab());
    await waitForInternal(ui, 'home');
    for (let i = 1; i <= 5; i += 1) {
      await ui.evaluate((u) => window.browser.navigate(u), `${base}/step/${i}`);
      await waitForAddr(ui, `/step/${i}`);
    }
    const fiveEntries = await ui.evaluate(() => window.browser.getNavEntries('back'));
    assert.equal(fiveEntries.length, 5, 'Should have 5 prior entries (4 web + Start Page)');

    // Close 6-entry tab -> Reopen Closed Tab -> verify full history stack preserved including Start Page
    await ui.click('.tab.active .tab-close');
    await sleep(250);
    await ui.evaluate(() => window.browser.restoreClosedTab());
    await waitForAddr(ui, '/step/5');
    const restoreDeadline = Date.now() + 5000;
    while (!(await app.evaluate(({ webContents }, url) => webContents.getAllWebContents().some(
      (contents) => contents.getURL() === url && !contents.isLoading(),
    ), `${base}/step/5`))) {
      if (Date.now() >= restoreDeadline) throw new Error('The reopened Site 5 did not finish loading');
      await sleep(40);
    }
    const reopenedBack = await ui.evaluate(() => window.browser.getNavEntries('back'));
    assert.equal(reopenedBack.length, 5, 'Reopened closed tab must restore full history including Start Page');
    assert.equal(reopenedBack[4].kind, 'internal');

    // 7. Back during slow load cancels slow load cleanly and lands on /step/4; then Forward -> /step/5 + 50x rapid steps
    const slowStarted = new Promise((resolve) => {
      const listener = (req) => {
        if (req.url === '/slow') {
          srv.off('request', listener);
          resolve();
        }
      };
      srv.on('request', listener);
    });
    await ui.evaluate((u) => { void window.browser.navigate(u); }, `${base}/slow`);
    let requestTimeout;
    try {
      await Promise.race([slowStarted, new Promise((_, reject) => {
        requestTimeout = setTimeout(() => reject(new Error('The slow fixture was never requested')), 5000);
      })]);
    } finally {
      clearTimeout(requestTimeout);
    }
    await ui.evaluate(() => window.browser.back());
    await waitForAddr(ui, '/step/4');
    await ui.click('#forward');
    await waitForAddr(ui, '/step/5');
    for (let k = 0; k < 25; k += 1) {
      await ui.evaluate(() => window.browser.back());
      await ui.evaluate(() => window.browser.forward());
    }
    await sleep(600);
    await waitForAddr(ui, '/step/5');

    // 8. Session capture & restore ("Continue where you left off") preserving Start Page + 5 entries
    await ui.evaluate(() => window.browser.updateSettings({ startupBehavior: 'continue' }));
    await sleep(150);
    await app.close();

    current = await launchDino(profileDir);
    ({ app, ui } = current);
    await waitForAddr(ui, '/step/5');
    const restoredBack = await ui.evaluate(() => window.browser.getNavEntries('back'));
    assert.equal(restoredBack.length, 5, 'Restored session tab must keep full 5-entry back history + Start Page');
    await ui.evaluate(() => window.browser.goToHistoryIndex(0));
    await waitForInternal(ui, 'home');

    // Search applications can fill Chromium's history without loading separate documents.
    await ui.evaluate((url) => window.browser.navigate(url), `${base}/search?q=0`);
    await waitForAddr(ui, '/search?q=0');
    const search = (code) => app.evaluate(({ webContents }, { base, code }) => webContents.getAllWebContents()
      .find((contents) => contents.getURL().startsWith(`${base}/search?`)).executeJavaScript(code, true), { base, code });
    for (let query = 1; query <= 55; query += 1) {
      await search(`history.pushState({}, '', '/search?q=${query}')`);
      await waitForAddr(ui, `/search?q=${query}`);
    }
    await search("history.replaceState({}, '', '/search?q=55&source=results')");
    await waitForAddr(ui, '/search?q=55&source=results');
    const searchBack = await ui.evaluate(() => window.browser.getNavEntries('back'));
    assert.deepEqual(searchBack.slice(0, 2).map((entry) => entry.url), [`${base}/search?q=54`, `${base}/search?q=53`]);
    assert.equal(searchBack.at(-1).kind, 'internal', 'Chromium history pruning must preserve the Start Page anchor');
    for (const [button, query] of [['back', '54'], ['back', '53'], ['forward', '54'], ['forward', '55&source=results']]) {
      await ui.click(`#${button}`);
      await waitForAddr(ui, `/search?q=${query}`);
      const deadline = Date.now() + 5000;
      while (await search('location.search') !== `?q=${query}`) {
        if (Date.now() >= deadline) throw new Error(`The search document did not reach ${query}`);
        await sleep(25);
      }
    }

    console.log(`PASS Phase 2 Navigation E2E (${PACKAGED ? 'packaged' : 'dev'}) — buttons, gestures, search history pruning, redirects, rapid navigation and session restore verified.`);
  } finally {
    await current.app.close().catch(() => {});
    srv.close();
    fs.rmSync(profileDir, { recursive: true, force: true });
  }
}

runPhase2Acceptance().catch((err) => {
  console.error(err);
  process.exit(1);
});
