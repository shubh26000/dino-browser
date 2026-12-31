'use strict';
const assert = require('node:assert/strict');
// Read aggregate counts on an isolated profile. Keep only weak handles to measured nodes.
const { launchBrowser } = require('./harness');
const { startFixtureServers } = require('./fixture-server');
const { setTimeout: wait } = require('node:timers/promises');
const log = (label, value) => console.log('MEMORY', label, JSON.stringify(value));

async function review() {
  const fixture = await startFixtureServers();
  let browser;
  try {
    browser = await launchBrowser({ installedExecutable: process.env.DINO_TEST_EXE, logName: 'mac-memory' });
    const { electronApp: app, uiPage: ui } = browser;
    const cdp = await ui.context().newCDPSession(ui);
    const origin = fixture.httpUrl;
    await ui.evaluate(() => {
      window.testShells = [];
      window.testTiles = [];
      return window.browser.updateSettings({ autoUpdateApp: false, reduceMotion: true });
    });
    await app.evaluate(() => {
      const inspector = process.getBuiltinModule('node:inspector');
      const session = new inspector.Session();
      session.connect();
      globalThis.collectDino = () => new Promise((resolve, reject) =>
        session.post('HeapProfiler.collectGarbage', e => e ? reject(e) : resolve()));
    });
    const measure = async label => {
      await wait(550);
      for (let pass = 0; pass < 2; pass++) {
        await app.evaluate(() => globalThis.collectDino());
        await cdp.send('HeapProfiler.collectGarbage');
        await wait(150);
      }
      const { nodes, jsEventListeners } = await cdp.send('Memory.getDOMCounters');
      const { usedSize } = await cdp.send('Runtime.getHeapUsage');
      const views = await app.evaluate(({ webContents }, origin) => webContents.getAllWebContents()
        .filter(wc => wc.getURL().startsWith(origin + '/')).length, origin);
      const probe = await cdp.send('Runtime.evaluate', { expression: `(() => {
        const shells = window.testShells.map(ref => ref.deref()).filter(Boolean);
        const ids = new Set(browserState.tabs.map(t => t.id));
        return {tabs: ids.size, shells: shells.length, detached: shells.filter(s => !s.isConnected).length,
          settingsElements: shells.reduce((n, s) => n + s.querySelectorAll('*').length, 0),
          retainedByUpdate: Boolean(updateStatusLine && shells.some(s => s.contains(updateStatusLine))),
          retainedByDownloads: Boolean(downloadFolderLine && shells.some(s => s.contains(downloadFolderLine))),
          detachedTiles: window.testTiles.filter(ref => ref.deref()?.isConnected === false).length,
          photoIds: tabPhotos.size, staleIds: [...tabPhotos.keys()].filter(id => !ids.has(id)).length,
          loadingTimers: loadingTimers.size};
      })()`, returnByValue: true });
      if (probe.exceptionDetails) throw new Error(probe.result.description);
      assert.equal(probe.result.value.shells, 0, label + ' retained a Settings page');
      assert.equal(probe.result.value.staleIds, 0, label + ' leaked wallpaper IDs');
      if (label === 'parked') assert.equal(views, 5);
      else assert.equal(views, 0, label + ' kept unreachable web contents');
      log(label, { ...probe.result.value, views, nodes, jsEventListeners, heapKiB: Math.round(usedSize / 1024) });
    };
    const active = id => ui.waitForFunction(id => document.querySelector('.tab.active')?.dataset.tabId === id,
      id, { timeout: 7000 });
    const open = async page => {
      const id = await ui.evaluate(p => window.browser.openInternal(p), page);
      if (!id) throw new Error('No tab created');
      await active(id);
      return id;
    };
    const close = async id => {
      await ui.evaluate(id => window.browser.closeTab(id), id);
      await ui.waitForFunction(id => ![...document.querySelectorAll('.tab')].some(t => t.dataset.tabId === id),
        id, { timeout: 7000 });
    };
    await measure('initial');
    for (let i = 1; i <= 12; i++) {
      const id = await open('settings');
      await ui.evaluate(() => {
        window.testShells.push(new WeakRef(document.querySelector('.settings-shell')));
        window.testTiles.push(new WeakRef(document.querySelector('.tab.active')));
      });
      await close(id);
      if ([1, 6, 12].includes(i)) await measure('closed-settings-' + i);
    }
    await close(await open('history'));
    await wait(3200);
    await measure('after-history');
    let current = await open('home');
    for (let i = 1; i <= 18; i++) {
      current = await ui.evaluate(async id => {
        window.testTiles.push(new WeakRef(document.querySelector('.tab.active')));
        const [, next] = await Promise.all([window.browser.closeTab(id), window.browser.openInternal('home')]);
        return next;
      }, current);
      if (!current) throw new Error('Replacement tab was rate limited');
      await active(current);
      if (i % 9 === 0) {
        await measure('replacements-' + i);
        await wait(3200);
      }
    }
    await measure('idle');
    await close(current);
    await measure('count-decreased');

    const home = await open('home');
    const handle = await app.browserWindow(ui);
    const history = () => ui.evaluate(async () => {
      const back = await window.browser.getNavEntries('back');
      return { back: back.length, home: back.filter(e => e.page === 'home').length };
    });
    log('before-home', await history());
    for (let i = 1; i <= 3; i++) {
      await handle.evaluate(win => {
        for (let j = 0; j < 25; j++) win.webContents.emit('before-input-event',
          { preventDefault() {} }, { type: 'keyDown', key: 'Home', alt: true });
      });
      await wait(300);
      assert.deepEqual(await history(), { back: 0, home: 0 });
    }
    await handle.dispose();
    await close(home);
    const ids = [];
    for (let i = 0; i < 5; i++) {
      ids.push(await open('home'));
      const url = origin + '/normal?i=' + i;
      await ui.evaluate(url => window.browser.navigate(url), url);
      await ui.waitForFunction(url => document.querySelector('#address').value === url &&
        document.querySelector('#reload').getAttribute('aria-label') === 'Reload page', url, { timeout: 8000 });
      await wait(300);
      await ui.evaluate(() => window.browser.back());
      await ui.waitForFunction(() => Boolean(document.querySelector('#internal-page:not([hidden]) #start-page')),
        null, { timeout: 7000 });
    }
    await measure('parked');
    await ui.evaluate(() => window.browser.clearBrowsingData({
      timeRange: 'all', history: true, websiteData: true, cache: true,
    }));
    let forward = 0;
    for (const id of ids) {
      await ui.evaluate(id => window.browser.switchTab(id), id);
      await active(id);
      forward += await ui.evaluate(async () => (await window.browser.getNavEntries('forward')).length);
    }
    assert.equal(forward, 0);
    await measure('cleared');
    await wait(3000);
    await measure('cleared-idle');
    for (const id of ids) await close(id);
    await measure('parked-tabs-closed');
    // Sample real child windows while switching owners. Closing a panel can hide it
    // for reuse. Closing the parent must release it.
    await app.evaluate(({ app }) => {
      const probe = globalThis.panelProbe = { windows: [], contents: [] };
      app.on('browser-window-created', (_, win) => probe.windows.push(new WeakRef(win)));
      app.on('web-contents-created', (_, wc) => probe.contents.push(new WeakRef(wc)));
    });
    const panels = async page => {
      for (const action of ['showBrowserMenu', 'showShieldsMenu', 'soundPanel']) {
        const toggle = open => page.evaluate(({ action, open }) => {
          const opts = { x: 700, y: 90, right: 750, open, suppressReopen: !open };
          if (action === 'soundPanel') return window.browser.soundPanel(opts);
          if (action === 'showShieldsMenu') return window.browser.showShieldsMenu(opts);
          return window.browser.showBrowserMenu(opts);
        }, { action, open });
        const shown = await toggle(true);
        if (!(shown === true || shown?.open)) throw new Error('Did not open ' + action);
        await wait(460);
        await toggle(false);
        await wait(120);
      }
    };
    const inspect = async label => {
      await wait(600);
      for (let pass = 0; pass < 2; pass++) {
        await app.evaluate(() => globalThis.collectDino());
        await wait(250);
      }
      const sample = await app.evaluate(({ BrowserWindow }) => {
        const { windows, contents } = globalThis.panelProbe;
        const state = refs => {
          const alive = refs.map(r => r.deref()).filter(Boolean);
          return { created: refs.length, live: alive.filter(v => !v.isDestroyed()).length,
            destroyedButHeld: alive.filter(v => v.isDestroyed()).length };
        };
        const open = BrowserWindow.getAllWindows();
        const primary = open.find(w => w.webContents.getURL().endsWith('/index.html'));
        return { windows: state(windows), contents: state(contents), total: open.length,
          surfaces: open.map(w => w.webContents.getURL().startsWith('file:') ? w.webContents.getURL().split('/').pop() : 'other'),
          listeners: ['blur', 'close', 'move', 'resize'].map(event => primary.listenerCount(event)) };
      });
      log(label, sample);
      if (label.startsWith('private-closed')) {
        assert.equal(sample.windows.live, 0);
        assert.equal(sample.contents.live, 0);
        assert.equal(sample.windows.destroyedButHeld + sample.contents.destroyedButHeld, 0);
      } else if (label.startsWith('regular-panels')) {
        assert.equal(sample.windows.live, 3);
        assert.equal(sample.windows.created, 19);
      }
    };
    await inspect('windows-before');
    for (let i = 1; i <= 4; i++) {
      const ready = app.waitForEvent('window', { timeout: 10000, predicate: async page => {
        await page.waitForLoadState();
        return page.url().endsWith('/index.html');
      } });
      await ui.evaluate(() => window.browser.newPrivateWindow());
      const page = await ready;
      await page.waitForSelector('#private-badge', { timeout: 7000 });
      await panels(page);
      const win = await app.browserWindow(page);
      const closed = page.waitForEvent('close', { timeout: 10000 });
      await win.evaluate(w => w.close());
      await closed;
      await win.dispose();
      await inspect('private-closed-' + i);
    }
    for (let i = 1; i <= 4; i++) {
      await panels(ui);
      await inspect('regular-panels-' + i);
    }
  } finally {
    await browser?.close();
    await fixture.close();
  }
}
review().catch(e => { console.error(e); process.exitCode = 1; });
