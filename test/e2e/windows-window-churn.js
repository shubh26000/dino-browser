'use strict';
const { launchBrowser } = require('./harness');
const { startFixtureServers } = require('./fixture-server');
const { setTimeout: wait } = require('node:timers/promises');
const { performance } = require('node:perf_hooks');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const mode = process.argv[2];
const log = (name, data) => console.log('PROBE', name, JSON.stringify(data));

async function review() {
  const fixture = await startFixtureServers();
  let browser;
  try {
    const base = fixture.httpUrl;
    browser = await launchBrowser({ installedExecutable: process.env.DINO_TEST_EXE, logName: 'churn-' + mode });
    const { electronApp: app, uiPage: ui } = browser;
    ui.setDefaultTimeout(8500);
    await ui.evaluate(() => window.browser.updateSettings({ autoUpdateApp: false, startupBehavior: 'home' }));
    assert.ok(['launch', 'groups', 'churn'].includes(mode));
    const version = await app.evaluate(({ app, BrowserWindow }) => {
      const p = globalThis.probe = { seen: new Set(), watching: [], sessions: [], faults: [], binds: 0 };
      const inspector = new (process.getBuiltinModule('node:inspector').Session)();
      inspector.connect();
      p.gc = () => new Promise((resolve, reject) => inspector.post('HeapProfiler.collectGarbage',
        error => error ? reject(error) : resolve()));
      const watch = (kind, obj) => {
        p.watching.push([kind, new WeakRef(obj)]);
        if (kind === 'owner') obj.on('unresponsive', () => p.faults.push('unresponsive'));
      };
      BrowserWindow.getAllWindows().forEach(w => watch('owner', w));
      app.on('browser-window-created', (_, w) => watch(w.getParentWindow() ? 'panel' : 'owner', w));
      app.on('web-contents-created', (_, wc) => watch('contents', wc));
      app.on('session-created', s => p.sessions.push(new WeakRef(s)));
      app.on('render-process-gone', (_, wc, d) => {
        if (d.reason !== 'clean-exit') p.faults.push(d.reason);
      });
      return app.getVersion();
    });
    assert.equal(version, require('../../package.json').version);
    const snap = async label => {
      for (let i = 0; i < 3; i++) {
        await app.evaluate(() => globalThis.probe.gc());
        await wait(130);
      }
      const state = await app.evaluate(({ app, BrowserWindow, webContents }, base) => {
        const p = globalThis.probe;
        const dead = new Map();
        for (const [kind, ref] of p.watching) {
          const obj = ref.deref();
          if (obj?.isDestroyed()) dead.set(kind, (dead.get(kind) || 0) + 1);
        }
        const ss = p.sessions.map(r => r.deref()).filter(Boolean);
        const all = BrowserWindow.getAllWindows();
        const metrics = app.getAppMetrics();
        for (const w of webContents.getAllWebContents()) {
          if (w.getURL().startsWith(base)) p.seen.add(w.getOSProcessId());
        }
        const memory = process.memoryUsage();
        return { roots: all.filter(w => w.webContents.getURL().endsWith('/index.html')).length,
          windows: all.map(w => [w.id, w.webContents.getURL().split('/').pop().split('?')[0], w.isVisible(), w.getParentWindow()?.id]), all: all.length, pages: webContents.getAllWebContents().filter(w => w.getURL().startsWith(base)).length,
          weak: p.watching.length, retainedDestroyed: Object.fromEntries(dead),
          sessions: ss.length, sessionListeners: ss.map(s => s.eventNames().reduce((n,k) => n + s.listenerCount(k), 0)),
          processes: metrics.length, pool: metrics.map(m =>
            [m.type, m.name || '', Math.round(m.memory.workingSetSize / 1024), p.seen.has(m.pid)]), mainHeapKiB: Math.round(memory.heapUsed / 1024),
          totalWorkingMiB: Math.round(metrics.reduce((sum,m) => sum + m.memory.workingSetSize, 0) / 1024),
          faults: p.faults };
      }, base);
      log(label, state);
      assert.ok(state.roots <= 5);
      assert.deepEqual(state.faults, []);
      if (label === 'longIdle') {
        assert.equal(state.pages, 0);
        assert.equal(state.roots, 1);
        assert.deepEqual(state.retainedDestroyed, {});
        assert.ok(state.sessions <= 3);
      }
    };
    const summary = page => page.evaluate(() => ({
      tabs: document.querySelectorAll('.tab').length, active: document.querySelectorAll('.tab.active').length,
      groupedActive: !!document.querySelector('.tab.active.grouped-tab'),
      expanded: document.querySelector('.tab-group-button')?.getAttribute('aria-expanded'),
      address: document.querySelector('#address').value.split('/').at(-1),
    }));
    const newRoot = () => app.waitForEvent('window', { timeout: 9500, predicate: async p => {
      await p.waitForLoadState();
      return p.url().endsWith('/index.html');
    } });
    const openPrivate = async () => {
      const ready = newRoot();
      await ui.evaluate(() => window.browser.newPrivateWindow());
      const page = await ready;
      page.setDefaultTimeout(8000);
      await page.waitForSelector('#private-badge');
      await page.waitForSelector('.tab');
      return page;
    };
    const launchLink = url => app.evaluate(({ app }, address) =>
      app.emit('second-instance', {}, [process.execPath, address]), url);
    const close = async page => {
      const h = await app.browserWindow(page);
      await h.evaluate(w => w.close());
      await h.dispose();
    };
    const id = page => page.locator('.tab.active').getAttribute('data-tab-id');
    await snap('initial');
    if (mode === 'churn') {
      const cdp = await ui.context().newCDPSession(ui);
      await ui.evaluate(() => {
        window.oldTabs = [];
        const observer = new window.MutationObserver(changes => {
          for (const change of changes) for (const node of change.removedNodes) {
            if (node.matches?.('.tab')) window.oldTabs.push(new WeakRef(node));
          }
        });
        observer.observe(document.querySelector('.tab').parentNode, { childList: true });
      });
      const sample = async label => {
        await snap(label);
        for (let i = 0; i < 2; i++) await cdp.send('HeapProfiler.collectGarbage');
        const counters = { ...await cdp.send('Memory.getDOMCounters'), ...await ui.evaluate(() => ({
          old: window.oldTabs.length, detached: window.oldTabs.filter(r => r.deref()?.isConnected === false).length,
          visible: document.querySelectorAll('.tab').length,
          containers: Array.from(document.querySelectorAll('body > *, main > *')).filter(el => el.childElementCount)
            .map(el => [el.id || el.tagName, el.querySelectorAll('*').length]),
        })) };
        log(label + '-ui', counters);
        if (label === 'longIdle') {
          assert.equal(counters.visible, 1);
          assert.equal(counters.detached, 0);
        }
      };
      for (let cycle = 0; cycle < 15; cycle++) {
        const start = performance.now();
        const pages = [ui];
        for (let i = 0; i < 3; i++) pages.push(await openPrivate());
        const rows = await Promise.all(pages.map((page, i) => page.evaluate(
          ({ base, cycle, i }) => Promise.all(['normal','slow-headers?ms=2500','slow-body','page2'].map(
            (route, j) => window.browser.newTab(base + '/' + route + '#' + [cycle, i, j].join('-')))),
          { base, cycle, i })));
        assert.ok(rows.flat().every(Boolean));
        await wait(160);
        if (!cycle || cycle === 5 || cycle === 11) await snap('during-' + (cycle + 1));
        if (!cycle) log('inflight', await app.evaluate(({ webContents }) =>
          webContents.getAllWebContents().filter(w => w.isLoadingMainFrame()).length));
        await Promise.all(pages.map(async (page, i) => {
          if (i === 0 || (i + cycle) % 2 === 0) {
            await page.evaluate(ids => Promise.all([...ids.reverse(), ids[0]].map(t => window.browser.closeTab(t))), rows.at(i));
          }
          if (i) await close(page);
        }));
        await wait(1100);
        await sample('cycle-' + (cycle + 1));
        await wait(Math.max(0, 3280 - (performance.now() - start)));
      }
      await wait(8500);
      await sample('idle');
      await wait(11000);
      await sample('longIdle');
      await cdp.detach();
      const exit = app.waitForEvent('close', { timeout: 12000 });
      await ui.locator('.tab.active .tab-close').click();
      await exit;
    }
    if (mode === 'groups') {
      // Invoke the actual native menu item with no interactive popup.
      const menu = async (tab, command) => {
        await app.evaluate(({ Menu }, command) => {
          const orig = Menu.prototype.popup;
          Menu.prototype.popup = function () {
            Menu.prototype.popup = orig;
            const item = this.items.find(item => item.label === command);
            if (command === 'Add tab to group') item.submenu.items[0].click();
            else item.click();
          };
        }, command);
        await ui.evaluate(t => window.browser.showTabContextMenu(t), tab);
        await wait(220);
      };
      const home = await id(ui);
      const tab = await ui.evaluate(u => window.browser.newTab(u), base + '/normal');
      await ui.waitForFunction(u => document.querySelector('#address').value === u, base + '/normal');
      await menu(tab, 'Add tab to group');
      const second = await ui.evaluate(u => window.browser.newTab(u), base + '/page2');
      await ui.waitForFunction(u => document.querySelector('#address').value === u, base + '/page2');
      await app.evaluate(({ Menu }) => {
        const orig = Menu.prototype.popup;
        Menu.prototype.popup = function () {
          Menu.prototype.popup = orig;
          this.items.find(i => i.label === 'Add tab to group').submenu.items.at(-1).click();
        };
      });
      await ui.evaluate(t => window.browser.showTabContextMenu(t), second);
      await wait(350);
      log('joined', await summary(ui));
      await ui.evaluate(t => window.browser.closeTab(t), second);
      await ui.locator('.tab-group-button').click();
      await wait(400);
      log('collapsed', await summary(ui));
      assert.equal((await summary(ui)).expanded, 'false');
      await ui.evaluate(() => window.browser.restoreClosedTab());
      await wait(800);
      log('afterUndo', await summary(ui));
      assert.equal((await summary(ui)).expanded, 'true');
      assert.equal((await summary(ui)).groupedActive, true);
      await ui.evaluate(t => window.browser.switchTab(t), home);
      await wait(500);
      log('afterSwitch', await summary(ui));
      assert.equal((await summary(ui)).tabs, 3);
      await ui.locator('.tab-group-button').click();
      await ui.locator('.tab-group-button[aria-expanded="false"]').waitFor();
      await menu(home, 'Close other tabs');
      await wait(600);
      await snap('afterCloseOthers');
      await ui.evaluate(() => window.browser.updateSettings({ startupBehavior: 'continue' }));
      await ui.evaluate(u => window.browser.newTab(u), base + '/normal');
      await ui.waitForFunction(u => document.querySelector('#address').value === u, base + '/normal');
      await wait(400);
      await openPrivate(); // Windows exits when the last window closes.
      await close(ui);
      await wait(700);
      const next = newRoot();
      await launchLink(base + '/page2?restart');
      const restored = await next;
      await restored.waitForSelector('.tab', { timeout: 5000 });
      await wait(600);
      log('restoreInitial', await summary(restored));
      await restored.evaluate(() => window.browser.restoreClosedTab());
      await wait(600);
      log('undoAfterWindowClose', await summary(restored));
      assert.equal((await summary(restored)).expanded, 'true');
      assert.equal((await summary(restored)).groupedActive, true);
    }
    if (mode === 'launch') {
      // Inject exactly one input while the private shell is loading.
      await app.evaluate(({ app }, code) => {
        app.once('browser-window-created', (_, w) => {
          w.webContents.once('did-start-loading', () => {
            const event = { preventDefault() { globalThis.probe.binds++; } };
            w.webContents.emit('before-input-event', event, {
              type: 'keyDown', key: code, control: true, isAutoRepeat: false,
            });
          });
        });
      }, ',');
      const priv = await openPrivate();
      await wait(650);
      log('earlyPrivateSettings', { ...await summary(priv), settings: await priv.locator('.tab-title[aria-label="Settings"]').count(),
        handled: await app.evaluate(() => globalThis.probe.binds) });
      assert.equal((await summary(priv)).tabs, 1);
      assert.equal(await priv.locator('.tab.active .tab-title[aria-label="Settings"]').count(), 1);
      await close(priv);
      await wait(700);
      await app.evaluate(({ app }) => {
        app.once('browser-window-created', (_, w) => {
          w.webContents.once('did-start-loading', () => {
            w.webContents.emit('before-input-event', { preventDefault() { globalThis.probe.binds++; } }, {
              type: 'keyDown', key: 't', control: true, isAutoRepeat: false,
            });
          });
        });
      });
      const early = await openPrivate();
      await wait(400);
      log('earlyPrivateT', { ...await summary(early), handled: await app.evaluate(() => globalThis.probe.binds) });
      assert.equal((await summary(early)).tabs, 1);
      assert.equal(await app.evaluate(() => globalThis.probe.binds), 2);
      // Keep this window open while the regular window is repeatedly recreated.
      const anchor = await app.browserWindow(early);
      const privateId = await anchor.evaluate(w => w.id);
      await anchor.dispose();
      await wait(850);
      await close(ui);
      await wait(850);
      const trace = async label => {
        await wait(500);
        // eslint-disable-next-line security/detect-non-literal-fs-filename -- Disposable profile, fixed file name.
        const rows = JSON.parse(await fs.readFile(path.join(browser.profileDir, 'window-events.json'), 'utf8'));
        log(label, rows.slice(-30).map(e => e.event + '/' + e.tabs));
      };
      for (let i = 0; i < 4; i++) {
        const result = await app.evaluate(({ app, BrowserWindow }, { u, privateId }) => {
          app.emit('second-instance', {}, [process.execPath, u]);
          const win = BrowserWindow.getAllWindows().find(w => !w.getParentWindow() && w.id !== privateId);
          if (win) win.close();
          return !!win;
        }, { u: base + '/page2?cancelled=' + i, privateId });
        assert.ok(result);
        await wait(550);
      }
      await trace('cancelHistory');
      await snap('beforeReopen');
      const active = newRoot();
      await launchLink(base + '/normal?fresh');
      const fresh = await active;
      await fresh.waitForSelector('.tab', { timeout: 6000 });
      await wait(800);
      log('afterCancelledLaunch', await summary(fresh));
      await trace('freshLaunchHistory');
      assert.equal((await summary(fresh)).tabs, 1);
      assert.equal((await summary(fresh)).address, 'normal?fresh');
      // Close vetoed by a later listener. The new request still belongs here.
      await app.evaluate(({ app, BrowserWindow }, { u, privateId }) => {
        const win = BrowserWindow.getAllWindows().find(w => w.id !== privateId && w.webContents.getURL().endsWith('/index.html'));
        win.once('close', event => {
          event.preventDefault();
          app.emit('second-instance', {}, [process.execPath, u]);
        });
        win.close();
      }, { u: base + '/normal?veto', privateId });
      await fresh.waitForFunction(() => document.querySelector('#address').value.endsWith('normal?veto'));
      assert.equal((await summary(fresh)).tabs, 2);
      await close(early);
      await wait(600);
      const replacement = newRoot();
      await app.evaluate(({ app, BrowserWindow }, { u, privateId }) => {
        const owner = BrowserWindow.getAllWindows().find(w => w.id !== privateId && w.webContents.getURL().endsWith('/index.html'));
        owner.close();
        app.emit('second-instance', {}, [process.execPath, u]);
      }, { u: base + '/normal?closing', privateId });
      const successor = await replacement;
      await successor.waitForFunction(() => document.querySelector('#address')?.value.endsWith('normal?closing'), null, { timeout: 8500 });
      await wait(650);
      await trace('raceHistory');
      await snap('duringClose');
      const visible = app.windows().filter(w => !w.isClosed() && w.url().endsWith('/index.html'));
      for (const w of visible) log('afterRace', await summary(w));
      assert.equal(visible.length, 1);
      assert.equal((await summary(successor)).tabs, 1);
    }
    assert.deepEqual(browser.logs.rendererErrors, []);
    assert.doesNotMatch(browser.logs.mainStderr.join(''), /UnhandledPromiseRejection|Uncaught Exception|MaxListenersExceededWarning|Object has been destroyed|Private session cleanup failed/);
    console.log('PASS', mode);
  } finally {
    await browser?.close();
    await fixture.close();
  }
}
review().catch(e => { console.error(e); process.exitCode = 1; });
