'use strict';

const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { launchBrowser } = require('../e2e/harness');

async function runBaseline() {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(req.url === '/a' ? '<title>Site A</title><h1>Site A</h1>' : '<title>Site B</title><h1>Site B</h1>');
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  let browser;
  try {
    browser = await launchBrowser({ logName: 'navigation-baseline' });
    const { electronApp: app, uiPage: ui } = browser;
    const base = `http://127.0.0.1:${server.address().port}`;
    const profileDir = browser.profileDir;
    assert.equal(await app.evaluate(({ app }) => app.getPath('userData')), path.resolve(profileDir));

    const snapshot = () => ui.evaluate(() => ({
      home: !document.querySelector('#internal-page').hidden,
      address: document.querySelector('#address').value,
      back: !document.querySelector('#back').disabled,
      forward: !document.querySelector('#forward').disabled,
    }));
    const history = (url) => app.evaluate(({ webContents }, address) => {
      const tab = webContents.getAllWebContents().find((wc) => wc.getURL() === address);
      return {
        activeIndex: tab.navigationHistory.getActiveIndex(),
        entries: tab.navigationHistory.getAllEntries().map(({ url: entry }) => new URL(entry).pathname),
      };
    }, url);
    const waitForSite = (url) => ui.waitForFunction((address) => (
      document.querySelector('#address').value === address && document.querySelector('#internal-page').hidden
    ), url);
    const go = async (step) => {
      const url = base + step;
      await ui.locator('#address').fill(url);
      await ui.locator('#address').press('Enter');
      await waitForSite(url);
    };

    await ui.waitForFunction(() => !document.querySelector('#internal-page').hidden && document.querySelector('.tab.active'));
    assert.deepEqual(await snapshot(), { home: true, address: '', back: false, forward: false });
    await go('/a');
    const s2 = { ui: await snapshot(), history: await history(base + '/a') };
    assert.equal(s2.ui.back, false, 'S2 baseline: Back is disabled on the first site');
    assert.deepEqual(s2.history, { activeIndex: 0, entries: ['/a'] });

    await go('/b');
    await ui.locator('#back').click();
    await waitForSite(base + '/a');
    const s1 = { ui: await snapshot(), history: await history(base + '/a') };
    assert.equal(s1.ui.back, false, 'S1 baseline: Back stops at Site A');
    assert.equal(s1.ui.forward, true);
    assert.deepEqual(s1.history, { activeIndex: 0, entries: ['/a', '/b'] });

    await app.evaluate(async ({ BrowserWindow, webContents }, address) => {
      const tab = webContents.getAllWebContents().find((wc) => wc.getURL() === address);
      tab.sendInputEvent({ type: 'keyDown', keyCode: 'Left', modifiers: ['alt'] });
      tab.sendInputEvent({ type: 'keyUp', keyCode: 'Left', modifiers: ['alt'] });
      BrowserWindow.getAllWindows()[0].emit('app-command', {}, 'browser-backward');
      for (let i = 0; i < 4; i += 1) {
        tab.sendInputEvent({ type: 'mouseWheel', x: 300, y: 300, deltaX: 40, deltaY: 0, canScroll: true });
        await new Promise((resolve) => setTimeout(resolve, 16));
      }
    }, base + '/a');
    assert.deepEqual(await snapshot(), s1.ui, 'Keyboard, app-command, and synthetic swipe stay on Site A');
    assert.deepEqual(await history(base + '/a'), s1.history);

    await ui.locator('#forward').click();
    await waitForSite(base + '/b');
    assert.equal((await snapshot()).forward, false);
    console.log(JSON.stringify({ electron: await app.evaluate(() => process.versions.electron), s2, s1 }, null, 2));
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

runBaseline().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
