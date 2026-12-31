'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const { setTimeout: delay } = require('node:timers/promises');
const { launchBrowser } = require('./harness');
const { server } = require('../audio/sound-e2e');

const mode = process.argv[2];
assert.ok(['home', 'tabs', 'windows', 'empty', 'limit'].includes(mode));
assert.equal(process.arch, 'arm64');
assert.equal(process.platform, 'darwin');
assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted');
const home = ['home', 'limit'].includes(mode);
const rounds = mode === 'limit' ? 1 : home ? 5 : 10;
const ram = Math.round(os.totalmem() / 1048576);
const report = { mode, ram, rounds, samples: [] };
function save() {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Mode comes from a closed list.
  fs.writeFileSync('mac-stress-' + mode + '.json', JSON.stringify(report, null, 2));
}
async function until(check, label) {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await delay(150);
  }
  throw new Error('Timeout waiting for ' + label);
}

async function stress() {
  const fixture = await server((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' });
    res.end(`<!doctype html><title>Local page</title><canvas width="640" height="360"></canvas>
      <script>
        const ctx = document.querySelector('canvas').getContext('2d');
        for (let i=0; i<250; i++) {
          ctx.fillStyle = 'hsl('+i+',50%,50%)';
          ctx.fillRect(i*2,i,100,100);
          const row = document.createElement('p');
          row.textContent = location.pathname + ' ' + i;
          document.body.append(row);
        }
        window.payload = new Uint8Array(1024*1024).fill(37);
        document.title = 'Ready ' + location.pathname;
      </script>`);
  });
  let browser;
  try {
    browser = await launchBrowser({ installedExecutable: process.env.DINO_TEST_EXE, logName: 'stress-' + mode });
    const { electronApp: app, uiPage: ui } = browser;
    const pid = app.process().pid;
    const cdp = await ui.context().newCDPSession(ui);
    const about = await ui.evaluate(() => window.browser.getAbout());
    assert.equal(about.version, '2.0.17');
    report.version = about.version;
    await app.evaluate(({ app, BrowserWindow }) => {
      const probe = globalThis.dinoProbe = { faults: [], sessions: [], views: [], windows: [] };
      app.on('session-created', session => probe.sessions.push(new WeakRef(session)));
      app.on('web-contents-created', (_, wc) => probe.views.push(new WeakRef(wc)));
      app.on('browser-window-created', (_, win) => probe.windows.push(new WeakRef(win)));
      app.on('render-process-gone', (_, wc, details) => {
        if (details.reason !== 'clean-exit') probe.faults.push('renderer ' + details.reason);
      });
      app.on('child-process-gone', (_, details) => {
        if (details.reason !== 'clean-exit') probe.faults.push(details.type + ' ' + details.reason);
      });
      const watch = win => win.on('unresponsive', () => probe.faults.push('unresponsive'));
      app.on('browser-window-created', (_, win) => watch(win));
      BrowserWindow.getAllWindows().forEach(watch);
      const inspector = process.getBuiltinModule('node:inspector');
      const session = new inspector.Session();
      session.connect();
      probe.collect = () => new Promise((resolve, reject) => session.post('HeapProfiler.collectGarbage',
        err => err ? reject(err) : resolve()));
    });
    const uiCount = () => ui.locator('.tab').count();
    const count = () => app.evaluate(({ BrowserWindow, webContents }, origin) => {
      const pages = webContents.getAllWebContents().filter(wc => wc.getURL().startsWith(origin));
      return {
        owners: BrowserWindow.getAllWindows().filter(w => !w.getParentWindow()).length,
        pages: pages.length,
        ready: pages.filter(wc => !wc.isLoadingMainFrame() && wc.getTitle().startsWith('Ready ')).length,
      };
    }, fixture.origin);
    async function sample(cycle, phase, collect = false) {
      if (collect) {
        await cdp.send('HeapProfiler.collectGarbage');
        await app.evaluate(() => globalThis.dinoProbe.collect());
        await delay(300);
        await app.evaluate(() => globalThis.dinoProbe.collect());
      }
      const values = await app.evaluate(async ({ app, BrowserWindow, webContents }) => {
        const probe = globalThis.dinoProbe;
        const metrics = app.getAppMetrics();
        const kib = n => Math.round(n / 1024 * 10) / 10;
        const mib = n => kib(n / 1024);
        const live = refs => refs.filter(ref => ref.deref()).length;
        const mem = process.memoryUsage();
        const privateInfo = await process.getProcessMemoryInfo();
        return {
          pid: process.pid, totalWorkingSet: kib(metrics.reduce((n, m) => n + m.memory.workingSetSize, 0)),
          mainRss: mib(mem.rss), mainPrivate: kib(privateInfo.private), mainHeap: mib(mem.heapUsed),
          external: mib(mem.external), processes: metrics.length, renderers: metrics.filter(m => m.type === 'Tab').length,
          webContents: webContents.getAllWebContents().length,
          windows: BrowserWindow.getAllWindows().length, weakSessions: live(probe.sessions),
          closedWindows: probe.windows.filter(ref => ref.deref()?.isDestroyed()).length,
          closedViews: probe.views.filter(ref => ref.deref()?.isDestroyed()).length,
          weakViews: live(probe.views), weakWindows: live(probe.windows), faults: probe.faults,
          appListeners: app.eventNames().reduce((n, name) => n + app.listenerCount(name), 0),
        };
      });
      const dom = await cdp.send('Memory.getDOMCounters');
      const heap = await cdp.send('Runtime.getHeapUsage');
      const data = { cycle, phase, ...values, ...await count(), primaryTabs: await uiCount(),
        shortcutDialogs: await ui.locator('#start-page > dialog.shortcut-dialog').count(),
        chromeHeap: Math.round(heap.usedSize / 104857.6) / 10, ...dom };
      report.samples.push(data);
      save();
      console.log('SAMPLE', JSON.stringify(data));
      assert.equal(values.pid, pid);
      assert.ok(data.owners <= 6 && data.webContents < 55 && data.primaryTabs <= (mode === 'limit' ? 100 : 45), 'Unexpected runaway growth');
      assert.ok(values.totalWorkingSet < Math.min(7000, ram * 0.70), 'Stop before high memory pressure');
      if (phase === 'clean' || phase === 'idle') {
        assert.equal(data.owners, 1);
        assert.equal(data.primaryTabs, 1);
        assert.equal(data.pages, 0);
        assert.equal(data.shortcutDialogs, 1);
        if (home) {
          assert.ok(data.nodes <= report.samples[0].nodes + 120, 'Start page DOM grew');
          assert.ok(data.jsEventListeners <= report.samples[0].jsEventListeners + 40, 'Start page listeners grew');
        }
      }
    }
    async function openTabs(page, n, path) {
      const ids = [];
      for (let i = 0; i < n; i++) {
        const url = path ? fixture.origin + '/' + path + '/' + i : null;
        const id = await page.evaluate(address => address ? window.browser.newTab(address) : window.browser.newTab(), url);
        assert.ok(id, 'Unexpected rate limit at tab ' + i);
        ids.push(id);
        if (i % 4 === 3) await delay(100);
        if ((i + 1) % 12 === 0 && i + 1 < n) await delay(3200);
      }
      await page.waitForFunction(num => document.querySelectorAll('.tab').length === num, n + 1, { timeout: 10000 });
      for (const id of [ids[0], ids.at(-1), ids[1]]) await page.evaluate(key => window.browser.switchTab(key), id);
      return ids;
    }
    async function closeTabs(page, ids) {
      await page.evaluate(async keys => {
        for (const key of keys) await window.browser.closeTab(key);
      }, ids);
    }
    async function openWindow() {
      const opened = app.waitForEvent('window', { timeout: 10000, predicate: async page => {
        await page.waitForLoadState();
        return page.url().endsWith('/index.html');
      } });
      await ui.evaluate(() => window.browser.newPrivateWindow());
      const page = await opened;
      await page.waitForSelector('#private-badge', { timeout: 10000 });
      assert.ok(await page.evaluate(() => window.browser.isPrivateWindow()));
      return page;
    }
    async function closeWindow(page) {
      const win = await app.browserWindow(page);
      const closed = page.waitForEvent('close', { timeout: 10000 });
      await win.evaluate(w => w.close());
      await closed;
      await win.dispose();
    }
    await delay(3500);
    await sample(0, 'baseline', true);
    for (let cycle = 1; cycle <= rounds; cycle++) {
      const group = [];
      const perWindow = mode === 'windows' ? 4 : 0;
      const n = mode === 'empty' ? 0 : mode === 'limit' ? 99 : home ? 36 : mode === 'windows' ? 4 : 12;
      const primary = n ? await openTabs(ui, n, home ? null : 'regular') : [];
      if (mode === 'windows' || mode === 'empty') {
        for (let i = 0; i < 3; i++) {
          const page = await openWindow();
          group.push({ page, ids: perWindow ? await openTabs(page, perWindow, 'private-' + i) : [] });
        }
      }
      const expected = home ? 0 : n + perWindow * group.length;
      await until(async () => (await count()).ready === expected, expected + ' fully loaded pages');
      if (mode === 'windows') {
        // Probe one same-origin page in each window before it writes any state.
        const isolated = await app.evaluate(async ({ webContents }, origin) => {
          const targets = webContents.getAllWebContents().filter(wc =>
            wc.getURL().startsWith(origin + '/private-') && wc.getURL().endsWith('/0'));
          const sessions = new Set(targets.map(wc => wc.session));
          if (sessions.size !== 3 || targets.some(wc => wc.session.isPersistent())) return false;
          const checks = await Promise.all(targets.map(wc => wc.executeJavaScript(`(() => {
            const clean = !document.cookie && !localStorage.getItem('probe');
            localStorage.setItem('probe', 'private');
            document.cookie = 'probe=private;path=/';
            return clean && document.cookie === 'probe=private' && localStorage.getItem('probe') === 'private';
          })()`)));
          return checks.every(Boolean);
        }, fixture.origin);
        assert.ok(isolated, 'Private windows must start with separate, empty storage');
      }
      await delay(450);
      await sample(cycle, 'loaded');
      if (cycle === 1 && mode !== 'empty') {
        // A bounded burst simulates extra input. Observe the count after going idle.
        await ui.evaluate(async () => {
          for (let i = 0; i < 16; i++) await window.browser.newTab();
        });
        await delay(400);
        const first = await uiCount();
        report.afterBurst = first;
        if (mode === 'limit') assert.equal(first, 100);
        await delay(800);
        assert.equal(await uiCount(), first);
        const extra = await ui.evaluate(() => Array.from(document.querySelectorAll('.tab'), t => t.dataset.tabId).slice(1));
        await closeTabs(ui, extra);
      } else await closeTabs(ui, primary);
      for (const { page, ids } of group.reverse()) {
        if (cycle % 2 === 0) await closeTabs(page, ids);
        await closeWindow(page);
      }
      await until(async () => {
        const state = await count();
        return state.pages === 0 && state.owners === 1 && await uiCount() === 1;
      }, 'all extra pages and windows to close');
      await delay(3400);
      await sample(cycle, 'settled');
      await sample(cycle, 'clean', true);
    }
    await delay(15000);
    await sample(rounds, 'idle', true);
    assert.deepEqual(browser.logs.rendererErrors, []);
    assert.doesNotMatch(browser.logs.mainStderr.join(''), /UnhandledPromiseRejection|Uncaught Exception|MaxListenersExceededWarning/);
    assert.deepEqual(report.samples.at(-1).faults, []);
    const idle = report.samples.at(-1);
    assert.equal(idle.closedWindows, 0, 'Closed browser windows still retained');
    assert.equal(idle.closedViews, 0, 'Destroyed web contents still retained');
    assert.ok(idle.weakSessions <= (mode === 'windows' ? 3 : 0), 'Private sessions growing');
    if (home) {
      // Exercise the real lookup used by Add and Edit, after measuring cleanup.
      await ui.evaluate(() => window.browser.updateStartPage({ showShortcuts: true, layout: 'cards' }));
      const dialog = ui.locator('#shortcut-dialog[open]');
      await ui.locator('.start-shortcut-add').evaluate(button => button.click());
      await dialog.locator('input[aria-label="Shortcut name"]').fill('Fixture');
      await dialog.locator('input[type=url]').fill('https://example.org/');
      await dialog.locator('button[type=submit]').click();
      await ui.locator('.start-shortcut-actions:has(summary[aria-label="More options for Fixture"])')
        .getByText('Edit', { exact: true }).evaluate(button => button.click());
      assert.equal(await dialog.locator('input[aria-label="Shortcut name"]').inputValue(), 'Fixture');
      await dialog.getByText('Cancel', { exact: true }).click();
      assert.equal(await dialog.count(), 0);
      assert.equal(await ui.locator('#shortcut-dialog').count(), 1);
      console.log('PASS one reusable Add and Edit shortcut dialog');
    }
    await cdp.detach();
    await browser.close();
    browser = null;
    report.cleanExit = true;
    console.log('PASS', mode, 'completed', rounds, 'cycles and clean exit');
  } finally {
    save();
    await browser?.close();
    fixture.instance.close();
  }
}
stress().catch(err => { console.error(err); process.exitCode = 1; });
