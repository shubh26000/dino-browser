'use strict';
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { launchBrowser } = require('./harness');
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
    const awaitTabs = n => ui.waitForFunction(num => document.querySelectorAll('.tab').length === num, n);
    const windows = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter(w => !w.getParentWindow()).length);
    await app.evaluate(({ app }) => app.focus({ steal: true }));
    await win.evaluate(w => w.focus());
    await awaitTabs(1);
    console.log('Allows native fullscreen:', await win.evaluate(w => w.isFullScreenable()));
    await win.evaluate(w => {
      globalThis.nativeEntries = 0;
      w.on('enter-full-screen', () => { globalThis.nativeEntries++; });
    });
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
    await menu('[data-tp-test="menu-settings"]');
    await ui.waitForSelector('.tab.active .tab-title[aria-label="Settings"]');
    const url = fixture.origin + '/';
    await ui.evaluate(u => window.browser.newTab(u), url);
    await pageReady(app, url);
    const page = code => app.evaluate(({ webContents }, { url, code }) =>
      webContents.getAllWebContents().find(w => w.getURL() === url).executeJavaScript(code, true), { url, code });
    const beforeVideo = await win.evaluate(w => w.getBounds());
    await page(`(async () => {
      const c = document.createElement('canvas');
      const v = document.createElement('video');
      document.body.appendChild(v);
      v.muted = true;
      v.srcObject = c.captureStream(24);
      const ctx = c.getContext('2d');
      setInterval(() => {
        ctx.fillStyle = 'hsl(' + (Date.now() / 50 % 360) + ', 60%, 40%)';
        ctx.fillRect(0, 0, c.width, c.height);
      }, 50);
      await v.play();
      await document.querySelector('audio').play();
    })()`);
    await delay(500);
    for (let i = 0; i < 2; i++) {
      for (const enter of [true, false]) {
        const action = enter ? 'document.querySelector("video").requestFullscreen()' : 'document.exitFullscreen()';
        console.log('Request', action);
        await page(`window.transitionResult = 'pending';
          ${action}.then(() => { window.transitionResult = 'resolved'; },
            error => { window.transitionResult = error.name; }); void 0`);
        await delay(1500);
        for (let n = 0; n < 20 && await page('window.transitionResult') === 'pending'; n++) await delay(300);
        const state = await page('({ dom: Boolean(document.fullscreenElement), result: window.transitionResult })');
        console.log('Document after transition', state);
        console.log('Video fullscreen', enter, await win.evaluate(w => ({
          native: w.isFullScreen(), simple: w.isSimpleFullScreen(), entries: globalThis.nativeEntries,
          frame: w.getBounds(),
        })));
        if (process.env.DINO_BASELINE && (state.result !== 'resolved' || state.dom !== enter)) {
          console.log('BASELINE STOP: player could not complete the transition within 7.5 seconds');
          return;
        }
        assert.deepEqual(state, { dom: enter, result: 'resolved' });
        assert.equal(await win.evaluate(w => w.isSimpleFullScreen()), enter);
      }
    }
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
    const next = fixture.origin + '/next';
    await ui.evaluate(u => window.browser.navigate(u), next);
    await pageReady(app, next);
    console.log('Onward navigation', await windows(), 'windows, original frame', beforeVideo,
      'final frame', await win.evaluate(w => w.getBounds()));
    if (!process.env.DINO_BASELINE) {
      assert.equal(await win.evaluate(() => globalThis.nativeEntries), 0);
      assert.deepEqual(await win.evaluate(w => w.getBounds()), beforeVideo);
      assert.equal(await windows(), 1);
    }
    assert.deepEqual(browser.logs.rendererErrors, []);
    assert.doesNotMatch(browser.logs.mainStderr.join(''), /UnhandledPromiseRejection|Uncaught Exception/);
    console.log('PASS video playback and navigation completed');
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
