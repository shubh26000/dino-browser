'use strict';
const assert = require('node:assert/strict');
const { promisify } = require('node:util');
const runFile = promisify(require('node:child_process').execFile);
const { setTimeout: delay } = require('node:timers/promises');
const { launchBrowser, clickWebButton } = require('./harness');
const { tone, server, pageReady, waitForSoundPanel } = require('../audio/sound-e2e');

async function testMac() {
  assert.equal(process.arch, 'arm64');
  const wav = tone();
  const fixture = await server((req, res) => {
    if (req.url === '/tone.wav') {
      res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': wav.length });
      return res.end(wav);
    }
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<title>Tab fixture</title><audio loop controls src="/tone.wav"></audio>');
  });
  let browser;
  try {
    browser = await launchBrowser({ installedExecutable: process.env.DINO_TEST_EXE, logName: 'mac-stability' });
    const { uiPage: ui, electronApp: app } = browser;
    const win = await app.browserWindow(ui);
    ui.setDefaultTimeout(9000);
    const count = () => ui.locator('.tab').count();
    const awaitTabs = n => ui.waitForFunction(num => document.querySelectorAll('.tab').length === num, n);
    const windows = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter(w => !w.getParentWindow()).length);
    await app.evaluate(({ app }) => app.focus({ steal: true }));
    await win.evaluate(w => w.focus());
    await awaitTabs(1);
    assert.equal(await win.evaluate(w => w.isFullScreenable()), false);
    await win.evaluate(w => {
      globalThis.nativeEntries = 0;
      w.on('enter-full-screen', () => { globalThis.nativeEntries++; });
    });
    const original = app.process().pid;
    let relaunches = 0;
    await app.evaluate(({ app }) => {
      globalThis.macDuplicateLaunches = 0;
      app.on('second-instance', () => { globalThis.macDuplicateLaunches++; });
    });
    // Exercise the actual packaged executable. A second process must exit
    // within the timeout, leaving a single original profile owner.
    for (let i = 0; i < 2; i++) {
      await runFile(process.env.DINO_TEST_EXE, ['--user-data-dir=' + browser.profileDir], { timeout: 10000 });
      relaunches = await app.evaluate(() => globalThis.macDuplicateLaunches);
    }
    assert.equal(relaunches, 2);
    await app.evaluate(({ app }) => { app.emit('activate'); app.emit('activate'); });
    assert.equal(await app.evaluate(() => process.pid), original);
    assert.equal(await windows(), 1);
    assert.equal(await count(), 1);
    console.log('PASS two packaged launches exited, one original process and window', original);
    const plus = ui.locator('#new-tab');
    const geometry = () => plus.evaluate(el => {
      const rect = el.getBoundingClientRect();
      return { x: rect.x, width: rect.width, right: window.innerWidth - rect.right, scroll: window.scrollX };
    });
    const start = await geometry();
    console.log('Mac plus geometry', start);
    for (const x of [4, 20, 35]) {
      const before = await count();
      await plus.click({ position: { x, y: 16 } });
      await awaitTabs(before + 1);
      const next = await geometry();
      console.log('After new tab', next);
      assert.equal(next.right, start.right);
      assert.equal(next.width, start.width);
      assert.equal(next.scroll, 0);
    }
    await ui.locator('.tab').first().click({ position: { x: 2, y: 15 } });
    await ui.waitForSelector('.tab:first-child.active');
    await win.evaluate(w => {
      for (const key of ['t', 'n']) {
        for (let i = 0; i < 8; i++) {
          w.webContents.emit('before-input-event', { preventDefault() {} }, {
            type: 'keyDown', key, meta: true, shift: key === 'n', isAutoRepeat: true,
          });
        }
      }
    });
    await delay(350);
    assert.equal(await count(), 4);
    assert.equal(await windows(), 1);
    console.log('PASS Mac click targets, held shortcuts and window count');

    async function menu(selector) {
      const match = page => page.url().endsWith('/toolbar-panel.html');
      const panel = app.windows().find(match) || app.waitForEvent('window', {
        predicate: async page => { await page.waitForLoadState(); return match(page); }, timeout: 6000,
      });
      await ui.click('#browser-menu-button');
      const popup = await panel;
      const native = await app.browserWindow(popup);
      for (let i = 0; i < 40 && !await native.evaluate(w => w.isVisible()); i++) await delay(100);
      assert.equal(await native.evaluate(w => w.isVisible()), true, 'Menu visible before ' + selector);
      await popup.locator(selector).click({ timeout: 7000 });
      await native.dispose();
    }
    for (let i = 0; i < 2; i++) {
      await menu('[data-tp-test="menu-settings"]');
      await ui.waitForSelector('.tab.active .tab-title[aria-label="Settings"]');
      await delay(300);
      assert.equal(await count(), 5);
    }
    console.log('PASS Settings singleton from Mac menu');
    const url = fixture.origin + '/';
    await ui.evaluate(u => window.browser.newTab(u), url);
    await pageReady(app, url);
    const page = code => app.evaluate(({ webContents }, { url, code }) =>
      webContents.getAllWebContents().find(w => w.getURL() === url).executeJavaScript(code, true), { url, code });
    await page('for (let i = 0; i < 3; i++) window.open("/unsolicited"); void 0');
    await delay(300);
    assert.equal(await count(), 6);
    assert.equal(await windows(), 1);
    await page(`const btn = document.createElement('button'); btn.id = 'open';
      btn.textContent = 'Open'; btn.onclick = () => {
        window.open('/requested'); window.open('/duplicate');
      }; document.body.append(btn); void 0`);
    await clickWebButton(app, url, '#open');
    await awaitTabs(7);
    await delay(300);
    assert.equal(await count(), 7);
    await ui.click('.tab.active .tab-close');
    await awaitTabs(6);
    console.log('PASS unsolicited page requests blocked, one child per click');

    const beforeVideo = await win.evaluate(w => w.getBounds());
    await page(`(async () => {
      const canvas = document.createElement('canvas');
      const video = document.body.appendChild(document.createElement('video'));
      video.muted = true;
      video.srcObject = canvas.captureStream(24);
      const ctx = canvas.getContext('2d');
      setInterval(() => {
        ctx.fillStyle = 'hsl(' + (Date.now() / 50 % 360) + ', 60%, 40%)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }, 50);
      await video.play();
    })()`);
    async function player(enter, keepBrowserFull = false) {
      const action = enter ? 'document.querySelector("video").requestFullscreen()' : 'document.exitFullscreen()';
      await page(`window.transitionResult = 'pending';
        ${action}.then(() => { window.transitionResult = 'resolved'; },
          error => { window.transitionResult = error.name; }); void 0`);
      for (let i = 0; i < 50 && await page('window.transitionResult') === 'pending'; i++) await delay(150);
      assert.equal(await page('window.transitionResult'), 'resolved', action);
      const expected = enter || keepBrowserFull;
      for (let i = 0; i < 40 && await win.evaluate(w => w.isSimpleFullScreen()) !== expected; i++) await delay(100);
      await delay(450);
      assert.equal(await page('Boolean(document.fullscreenElement)'), enter);
      assert.equal(await win.evaluate(w => w.isSimpleFullScreen()), expected);
      assert.equal(await win.evaluate(w => w.isFullScreen()), false);
      assert.equal(await win.evaluate(w => w.contentView.children.some(v => v.getBounds().y === 0)), enter);
      if (!expected) assert.deepEqual(await win.evaluate(w => w.getBounds()), beforeVideo);
    }
    for (let cycle = 0; cycle < 2; cycle++) {
      await player(true);
      await player(false);
    }
    console.log('PASS HTML video expands in place and restores the original window');
    await page('document.querySelector("audio").play()');
    await ui.waitForSelector('#sound-capsule.sound-visible');
    const opened = waitForSoundPanel(app);
    await ui.click('#sound-capsule');
    const panel = await opened;
    panel.setDefaultTimeout(9000);
    const dock = panel.locator('#sound-dock');
    const toggle = dock.getByRole('checkbox', { name: 'Enable EQ' });
    await toggle.check();
    await dock.locator('.sound-actions select').first().selectOption('rock');
    await dock.getByText('Equalizer is processing this tab.').waitFor();
    assert.equal(await page('document.querySelector("audio").muted'), true);
    await toggle.uncheck();
    await dock.getByText('Original playback is active.').waitFor();
    assert.equal(await page('document.querySelector("audio").muted'), false);
    console.log('PASS generated 440 Hz tone routed through EQ and restored to original audio');
    await dock.getByRole('button', { name: 'Close', exact: true }).click();
    await delay(300);
    assert.equal(await windows(), 1);
    assert.deepEqual(await win.evaluate(w => w.getBounds()), beforeVideo);
    assert.equal(await win.evaluate(w => w.isFocused()), true, 'Equalizer returns focus to the same owner');
    for (const expected of [true, false]) {
      await menu('[aria-label="Toggle fullscreen"]');
      for (let i = 0; i < 50 && await win.evaluate(w => w.isFullScreen() || w.isSimpleFullScreen()) !== expected; i++) await delay(150);
      console.log('Fullscreen requested', expected, await win.evaluate(w => ({
        active: w.isFullScreen() || w.isSimpleFullScreen(), bounds: w.getBounds(), children: w.getChildWindows().map(c => [c.isVisible(), c.isFullScreen()]),
      })));
      assert.equal(await win.evaluate(w => w.isSimpleFullScreen()), expected);
      assert.equal(await win.evaluate(w => w.isFullScreen()), false);
      await delay(900);
      if (expected) {
        await player(true);
        await player(false, true);
      }
      assert.equal(await ui.locator('#new-tab').isVisible(), true);
      assert.ok(await win.evaluate(w => w.contentView.children.some(view => view.getBounds().y >= 80)));
    }
    console.log('PASS in-place fullscreen enter and exit with accessible chrome');
    const next = fixture.origin + '/next';
    await ui.evaluate(u => window.browser.navigate(u), next);
    await pageReady(app, next);
    assert.equal(await win.evaluate(() => globalThis.nativeEntries), 0);
    assert.equal(await windows(), 1);
    assert.deepEqual(await win.evaluate(w => w.getBounds()), beforeVideo);
    console.log('PASS Settings, video, EQ and onward navigation without native fullscreen or extra windows');
    await ui.evaluate(async () => {
      for (let i = 0; i < 18; i++) await window.browser.newTab();
    });
    await delay(650);
    const bounded = await count();
    assert.ok(bounded > 6 && bounded <= 18, String(bounded));
    await delay(1100);
    assert.equal(await count(), bounded);
    assert.equal(await windows(), 1);
    assert.deepEqual(browser.logs.rendererErrors, []);
    assert.doesNotMatch(browser.logs.mainStderr.join(''), /UnhandledPromiseRejection|Uncaught Exception/);
    console.log('PASS bounded burst and idle stability', bounded);
  } catch (error) {
    console.error(error, browser?.logs.mainStderr.slice(-5), browser?.logs.mainStdout.slice(-6));
    console.log('Sound status', await browser?.electronApp.windows().find(p => p.url().endsWith('/sound-panel.html'))?.locator('body').innerText().catch(() => 'closed'));
    throw error;
  } finally {
    await browser?.close();
    fixture.instance.close();
  }
}
testMac().catch(error => { console.error(error); process.exitCode = 1; });
