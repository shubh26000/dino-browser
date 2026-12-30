'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const { setTimeout: delay } = require('node:timers/promises');
const { launchBrowser } = require('./harness');
const { server } = require('../audio/sound-e2e');

const mode = process.argv[2];
assert.ok(['home', 'tabs', 'windows', 'empty', 'limit', 'control'].includes(mode));
assert.equal(process.arch, 'arm64');
assert.equal(process.platform, 'darwin');
assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted');
const home = ['home', 'limit', 'control'].includes(mode);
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

// Only return counters and short retainer paths. Heap contents stay on the runner.
async function summarizeHeap(electron, renderer) {
  let snapshot = renderer;
  if (!renderer) {
    const chunks = [];
    for await (const part of process.getBuiltinModule('node:v8').getHeapSnapshot()) chunks.push(part);
    snapshot = JSON.parse(Buffer.concat(chunks).toString());
  }
  const { nodes, edges, strings, snapshot: { meta } } = snapshot;
  const width = meta.node_fields.length;
  const step = meta.edge_fields.length;
  const size = meta.node_fields.indexOf('edge_count');
  const detached = meta.node_fields.indexOf('detachedness');
  const kind = i => meta.node_types[0][nodes[i]];
  const label = i => ['string', 'code', 'concatenated string', 'sliced string'].includes(kind(i))
    ? kind(i) : strings[nodes[i + 1]].slice(0, 72);
  const groups = new Map();
  const incoming = new Map();
  let edge = 0;
  for (let i = 0; i < nodes.length; i += width) {
    const name = label(i);
    const gone = detached >= 0 && nodes[i + detached] === 2;
    if ((renderer && (name.startsWith('<') || /^(EventListener|V8EventListener|HTML.*Element|Text|Attr|CSSAnimation|Animation)$/.test(name))) || gone || name.startsWith('Detached ') || /^(BrowserWindow|Session|WebContents|BaseWindow)$/.test(name)) {
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(i);
    }
    const end = edge + nodes[i + size] * step;
    for (; edge < end; edge += step) {
      const type = meta.edge_types[0][edges[edge]];
      if (type === 'weak') continue;
      const dest = edges[edge + 2];
      if (!incoming.has(dest)) incoming.set(dest, []);
      incoming.get(dest).push([i, edge]);
    }
  }
  function path(from) {
    const queue = [[from, label(from)]];
    const seen = new Set([from]);
    for (let j = 0; j < queue.length && j < 40000; j++) {
      const [cur, route] = queue[j];
      if (cur === 0 || kind(cur) === 'synthetic') return route;
      for (const [parent, offset] of incoming.get(cur) || []) {
        if (seen.has(parent)) continue;
        seen.add(parent);
        const type = meta.edge_types[0][edges[offset]];
        const index = edges[offset + 1];
        const key = ['element', 'hidden'].includes(type) ? type : strings[index].slice(0, 60);
        queue.push([parent, route + ' <- ' + key + ' @' + (label(parent) || kind(parent))]);
      }
    }
    return 'unresolved';
  }
  return [...groups].sort((a,b) => b[1].length - a[1].length).slice(0, 20)
    .map(([name, ids]) => ({ name, count: ids.length, route: path(ids[Math.floor(ids.length / 2)]) }));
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
    report.warnings = {};
    ui.on('console', entry => {
      const key = entry.type();
      report.warnings[key] = (report.warnings[key] || 0) + 1;
    });
    const pid = app.process().pid;
    const cdp = await ui.context().newCDPSession(ui);
    const about = await ui.evaluate(() => window.browser.getAbout());
    assert.equal(about.version, '2.0.13');
    report.version = about.version;
    await app.evaluate(({ app }) => {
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
      app.on('browser-window-created', (_, win) => {
        win.on('unresponsive', () => probe.faults.push('unresponsive'));
      });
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
        if (mode === 'control') assert.equal(data.shortcutDialogs, report.samples[0].shortcutDialogs);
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
    // Control only. Supply the ID the app looks up, without changing the package.
    if (mode === 'control') {
      await ui.evaluate(() => {
        const dialogs = document.querySelectorAll('#start-page > dialog.shortcut-dialog');
        if (!dialogs.length) throw new Error('No shortcut dialog on the start page');
        dialogs[0].id = 'shortcut-dialog';
      });
    }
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
    if (home) {
      const inspect = async () => ({
        ...await cdp.send('Memory.getDOMCounters'),
        ...await ui.evaluate(() => ({
          live: document.querySelectorAll('*').length,
          forms: document.forms.length,
          animations: document.getAnimations().length,
          backgroundLayers: document.querySelectorAll('.start-wallpaper-layer').length,
        })),
      });
      report.beforeSnapshot = await inspect();
      const chunks = [];
      cdp.on('HeapProfiler.addHeapSnapshotChunk', ({ chunk }) => chunks.push(chunk));
      await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false });
      report.retention = await summarizeHeap(null, JSON.parse(chunks.join('')));
      report.afterSnapshot = await inspect();
      await cdp.send('Runtime.discardConsoleEntries');
      await cdp.send('HeapProfiler.collectGarbage');
      report.afterDiscard = await inspect();
      if (mode === 'control') {
        assert.ok(report.afterDiscard.jsEventListeners <= report.samples[0].jsEventListeners + 40);
      }
    } else if (mode === 'empty' || mode === 'windows') {
      report.retention = await app.evaluate(summarizeHeap);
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
