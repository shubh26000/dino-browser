const assert = require('node:assert/strict');
const http = require('node:http');
const { setTimeout: delay } = require('node:timers/promises');
const { launchBrowser } = require('./harness');

async function run() {
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><title>Tab stress fixture</title><p>Loopback fixture</p>');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await launchBrowser({ packaged: true, logName: 'manual-tab-stress' });
    const { uiPage, electronApp } = browser;
    const base = `http://127.0.0.1:${server.address().port}/audit-tab/`;
    const samples = [];
    const sample = async (stage) => {
      const metrics = await browser.sampleMetrics();
      const views = await electronApp.evaluate(({ BrowserWindow, webContents }, url) => {
        const win = BrowserWindow.getAllWindows().find((owner) => owner.webContents.getURL().endsWith('/index.html'));
        return {
          nativeAttached: win.contentView.children.filter((view) => view.webContents?.getURL().startsWith(url)).length,
          loaded: webContents.getAllWebContents().filter((contents) => contents.getURL().startsWith(url)).length,
        };
      }, base);
      const point = {
        stage, ...views, processes: metrics.metrics.length,
        mainRssMiB: Math.round(metrics.mainMemory.rss / (1024 * 1024)),
      };
      samples.push(point);
      return point;
    };
    const saved = await sample('before opening');
    assert.equal(saved.loaded, 0);
    const tabs = await uiPage.evaluate(async (url) => {
      const ids = [];
      for (let count = 0; count < 100; count += 1) ids.push(await window.browser.newTab(url + count));
      return ids;
    }, base);
    const deadline = Date.now() + 20000;
    let opened = await sample('opened 100 tabs');
    while (opened.loaded < 100 && Date.now() < deadline) {
      await delay(500);
      opened = await sample('waiting for all loads');
    }
    assert.equal(opened.loaded, 100);
    assert.equal(opened.nativeAttached, 1);
    await uiPage.evaluate(async (ids) => {
      for (let count = 0; count < 20; count += 1) {
        await window.browser.switchTab(ids.at(count));
        await window.browser.reorderTab(ids.at(count), ids[99 - count]);
      }
      for (const id of ids) await window.browser.closeTab(id);
    }, tabs);
    await delay(2500);
    const closed = await sample('after all 100 closed');
    assert.equal(closed.loaded, 0);
    assert.equal(closed.nativeAttached, 0);
    assert.equal(await uiPage.locator('.tab').count(), 1);
    const result = { mode: 'packaged', tabsOpened: 100, switchReorderIterations: 20, samples };
    console.log(JSON.stringify(result));
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
