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
    const count = () => ui.locator('.tab').count();
    const awaitTabs = n => ui.waitForFunction(num => document.querySelectorAll('.tab').length === num, n);
    const windows = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter(w => !w.getParentWindow()).length);
    await app.evaluate(({ app }) => app.focus({ steal: true }));
    await win.evaluate(w => w.focus());
    await awaitTabs(1);
    const plus = ui.locator('#new-tab');
    const start = await plus.boundingBox();
    for (const x of [4, 20, 35]) {
      const before = await count();
      await plus.click({ position: { x, y: 16 } });
      await awaitTabs(before + 1);
      assert.equal((await plus.boundingBox()).x, start.x);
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
      await (await panel).locator(selector).click({ timeout: 7000 });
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
    console.log('PASS unsolicited page requests blocked');

    for (const expected of [true, false]) {
      await menu('[aria-label="Toggle fullscreen"]');
      for (let i = 0; i < 50 && await win.evaluate(w => w.isFullScreen()) !== expected; i++) await delay(150);
      assert.equal(await win.evaluate(w => w.isFullScreen()), expected);
      await delay(900);
      assert.equal(await ui.locator('#new-tab').isVisible(), true);
      assert.ok(await win.evaluate(w => w.contentView.children.some(view => view.getBounds().y >= 80)));
    }
    console.log('PASS native fullscreen enter and exit with accessible chrome');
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
    console.log('PASS bounded burst and idle stability', bounded);
  } catch (error) {
    console.error(error, browser?.logs.mainStderr.slice(-5));
    throw error;
  } finally {
    await browser?.close();
    fixture.instance.close();
  }
}
testMac().catch(error => { console.error(error); process.exitCode = 1; });
