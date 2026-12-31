'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const { launchBrowser } = require('./harness');
const { startFixtureServers } = require('./fixture-server');
const { setTimeout: wait } = require('node:timers/promises');
function log(name, obj) {
  console.log('OBS', name, JSON.stringify(obj));
  if (name.startsWith('media-')) assert.ok(obj.nodes < 300, 'retained detached player subtree');
  if (name === 'soundAllow') assert.equal(obj, true);
  if (name === 'idle' || name === 'extraGC') assert.deepEqual(obj.held, {});
  if (name === 'settings3') assert.equal(obj.settings, 1);
  if (name === 'privateOnly+activate+url') {
    assert.equal(obj.roots, 2);
    assert.equal(obj.localPages, 1);
  }
  if (name.startsWith('nestedActivate')) {
    assert.equal(obj.roots, 1);
    assert.equal(obj.tabs, 1);
  }
  if (name === 'rapidNewTab') assert.equal(obj, 12);
  if (name.startsWith('pinned') && 'active' in obj) assert.equal(obj.active, 1);
  if (name === 'realSecondInstances') assert.equal(obj, 2);
  if (name === 'errors') assert.equal(obj, 0);
}

async function review() {
  const fixture = await startFixtureServers();
  const origin = fixture.httpUrl;
  let browser;
  try {
    browser = await launchBrowser({ installedExecutable: process.env.DINO_TEST_EXE, logName: 'mac-creation' });
    const { electronApp: app } = browser;
    let ui = browser.uiPage;
    const version = await app.evaluate(({ app }) => {
      const session = new (process.getBuiltinModule('node:inspector').Session)();
      session.connect();
      globalThis.collect = () => new Promise((resolve, reject) =>
        session.post('HeapProfiler.collectGarbage', e => e ? reject(e) : resolve()));
      globalThis.watch = { refs: [], created: 0, closed: 0 };
      app.on('browser-window-created', (_, win) => {
        globalThis.watch.created++;
        win.once('closed', () => { globalThis.watch.closed++; });
      });
      app.focus({ steal: true });
      return app.getVersion();
    });
    ui.setDefaultTimeout(8000);
    await ui.evaluate(() => window.browser.updateSettings({ autoUpdateApp: false, reduceMotion: true }));
    const measure = async name => {
      await wait(450);
      const state = await app.evaluate(({ app, BrowserWindow, webContents }, origin) => {
        const all = BrowserWindow.getAllWindows();
        return {
          roots: all.filter(w => w.webContents.getURL().endsWith('/index.html')).length,
          other: all.filter(w => !w.webContents.getURL().endsWith('/index.html')).map(w =>
            [w.webContents.getURL().split('/').pop(), w.isVisible()]),
          localPages: webContents.getAllWebContents().filter(w => w.getURL().startsWith(origin)).length,
          created: globalThis.watch.created, closed: globalThis.watch.closed,
          lock: app.hasSingleInstanceLock(), activateListeners: app.listenerCount('activate'),
        };
      }, origin);
      if (!ui.isClosed()) {
        state.tabs = await ui.locator('.tab').count();
        state.settings = await ui.locator('.tab-title[aria-label="Settings"]').count();
      }
      log(name, state);
    };
    const key = async (key, repeats, shift = false) => {
      const handle = await app.browserWindow(ui);
      await handle.evaluate((w, { key, repeats, shift }) => {
        for (let i = 0; i <= repeats; i++) {
          w.webContents.emit('before-input-event', { preventDefault() {} }, {
            type: 'keyDown', key, meta: true, shift, isAutoRepeat: i > 0,
          });
        }
      }, { key, repeats, shift });
      await handle.dispose();
    };
    const url = origin + '/normal';
    assert.equal(version, '2.0.18');
    {
      // A removed player can retain its entire parent subtree in the audio preload.
      await ui.evaluate(u => window.browser.navigate(u), url);
      await ui.waitForFunction(u => document.querySelector('#address').value === u &&
        document.querySelector('#reload').getAttribute('aria-label') === 'Reload page', url);
      await wait(500);
      const mediaGc = async (label, count = 0) => {
        if (count) await browser.evalInWebView('/normal', `(() => {
          const block = document.createElement('section');
          const media = document.createElement('video');
          block.append(media);
          for (let i = 0; i < ${count}; i++) block.append(document.createElement('span'));
          document.body.append(block);
          media.volume = 0.6;
          media.dispatchEvent(new Event('volumechange'));
          block.remove();
        })()`);
        await wait(650);
        log('media-' + label, await app.evaluate(async ({ webContents }, url) => {
          const wc = webContents.getAllWebContents().find(w => w.getURL() === url);
          const client = wc.debugger;
          client.attach('1.3');
          try {
            for (let i = 0; i < 3; i++) await client.sendCommand('HeapProfiler.collectGarbage');
            return await client.sendCommand('Memory.getDOMCounters');
          } finally { client.detach(); }
        }, url));
      };
      await mediaGc('baseline');
      await mediaGc('off', 1000);
      log('soundAllow', await ui.evaluate(() => window.browser.soundSite({ action: 'allow' })));
      await wait(500);
      await mediaGc('on', 1000);
      await mediaGc('replace', 2000);
      await ui.evaluate(() => window.browser.soundUpdate({ enabled: false }));
      await wait(3000);
      await mediaGc('disabled');
      await ui.evaluate(() => window.browser.soundSite({ action: 'allow' }));
      await wait(350);
      await mediaGc('tinyReplacement', 1);
      const audioTab = await ui.locator('.tab.active').getAttribute('data-tab-id');
      await ui.evaluate(() => window.browser.newTab());
      await ui.evaluate(id => window.browser.closeTab(id), audioTab);
      await wait(800);
    }
    await measure(version);
    for (let i = 1; i <= 3; i++) {
      await ui.click('#new-tab');
      await measure('plus' + i);
    }
    await app.evaluate(({ app }) => { for (let i = 0; i < 6; i++) app.emit('activate'); });
    await measure('activate6');
    for (let i = 0; i < 3; i++) await ui.evaluate(() => window.browser.openInternal('settings'));
    await measure('settings3');
    await key('t', 3);
    await measure('cmdT+3repeats');
    await wait(3200);
    await ui.evaluate(u => window.browser.newTab(u), url);
    await ui.waitForFunction(url => document.querySelector('#address').value === url &&
      document.querySelector('#reload').getAttribute('aria-label') === 'Reload page', url);
    await measure('onePage');
    await app.evaluate(({ webContents }, url) => {
      return webContents.getAllWebContents().find(w => w.getURL() === url)
        .executeJavaScript('for(let i=0;i<3;i++)window.open("/page2?popup="+i);void 0', true);
    }, url);
    await wait(800);
    await measure('pageOpen3');
    await key('n', 2, true);
    await wait(1300);
    await measure('private+2repeats');
    const closeOwner = async () => {
      await app.evaluate(({ BrowserWindow, webContents }, origin) => {
        const all = BrowserWindow.getAllWindows();
        for (const w of all) {
          const label = w.webContents.getURL().split('/').pop();
          globalThis.watch.refs.push([label, new WeakRef(w)], [label + ':wc', new WeakRef(w.webContents)]);
        }
        for (const wc of webContents.getAllWebContents()) {
          if (wc.getURL().startsWith(origin)) globalThis.watch.refs.push(['page', new WeakRef(wc)]);
        }
      }, origin);
      const h = await app.browserWindow(ui);
      await h.evaluate(w => w.close());
      await h.dispose();
      await wait(650);
    };
    const gc = async label => {
      for (let i = 0; i < 3; i++) {
        await app.evaluate(() => globalThis.collect());
        await wait(180);
      }
      log(label, await app.evaluate(({ app, session }) => {
        const held = new Map();
        for (const [name, ref] of globalThis.watch.refs) {
          const obj = ref.deref();
          if (obj) {
            const status = name + (obj.isDestroyed() ? ':dead' : ':live');
            held.set(status, (held.get(status) || 0) + 1);
          }
        }
        return { tracked: globalThis.watch.refs.length, held: Object.fromEntries(held), heap: process.memoryUsage().heapUsed,
          listeners: [app, session.defaultSession].map(e => e.eventNames().reduce((n, k) => n + e.listenerCount(k), 0)) };
      }));
    };
    const reopen = async (launch, expectTabs = true) => {
      const ready = app.waitForEvent('window', { predicate: async p => {
        await p.waitForLoadState();
        return p.url().endsWith('/index.html');
      }, timeout: 10000 });
      await app.evaluate(({ app }, launch) => {
        let nested = 0;
        const reenter = () => { if (++nested === 1) app.emit('activate'); };
        app.on('browser-window-created', reenter);
        app.emit('activate');
        app.off('browser-window-created', reenter);
        if (launch) app.emit('second-instance', {}, [process.execPath, launch]);
      }, launch);
      ui = await ready;
      ui.setDefaultTimeout(8000);
      if (expectTabs) await ui.waitForSelector('.tab');
      else await ui.waitForSelector('#new-tab');
    };
    await ui.evaluate(() => window.browser.updateSettings({ startupBehavior: 'home' }));
    await closeOwner();
    await app.evaluate(({ app }, u) => {
      app.emit('activate');
      app.emit('second-instance', {}, [process.execPath, u]);
    }, origin + '/page2');
    await wait(1200);
    await measure('privateOnly+activate+url');
    await app.evaluate(({ BrowserWindow }) => {
      for (const w of BrowserWindow.getAllWindows()) {
        if (w.webContents.getURL().endsWith('/index.html')) w.close();
      }
    });
    await wait(1150);
    await measure('allClosed');
    await gc('baseline');
    for (let i = 1; i <= 6; i++) {
      await reopen(i === 1 ? origin + '/normal' : null);
      await measure('nestedActivate' + i);
      if (i === 1) assert.equal(await ui.locator('#address').inputValue(), url);
      await ui.evaluate(u => window.browser.newTab(u), url + '?cycle=' + i);
      await wait(500);
      await ui.evaluate(() => window.browser.openInternal('settings'));
      await wait(350);
      await ui.click('#browser-menu-button');
      await wait(450);
      await closeOwner();
      if ([1, 3, 6].includes(i)) {
        await measure('closed' + i);
        await gc('gc' + i);
      }
    }
    await wait(3500);
    await gc('idle');
    await reopen(null);
    await wait(3200);
    await app.evaluate(({ app }, u) => {
      for (let i = 0; i < 3; i++) app.emit('second-instance', {}, [process.execPath, u]);
    }, url);
    await measure('threeExplicitUrlLaunches');
    const nativeUrl = url + '?native';
    const handled = await app.evaluate(({ app }, u) => {
      let accepted = 0;
      const event = { preventDefault() { accepted++; } };
      app.emit('open-url', event, 'about:blank');
      app.emit('open-url', event, u);
      return accepted;
    }, nativeUrl);
    assert.equal(handled, 1);
    await ui.waitForFunction(u => document.querySelector('#address').value === u, nativeUrl);
    assert.equal(await ui.locator('.tab').count(), 5);
    // Use genuine launches against the disposable profile as well as deterministic events.
    const runFile = require('node:util').promisify(require('node:child_process').execFile);
    const launch = async suffix => {
      await runFile(process.env.DINO_TEST_EXE, ['--user-data-dir=' + browser.profileDir, url + suffix],
        { timeout: 10000 });
      await measure('executable' + suffix);
    };
    await app.evaluate(({ app }) => {
      globalThis.inputs = 0;
      app.on('second-instance', () => { globalThis.inputs++; });
    });
    await launch('?visible');
    await closeOwner();
    const pending = app.waitForEvent('window', { predicate: async p => {
      await p.waitForLoadState();
      return p.url().endsWith('/index.html');
    }, timeout: 12000 });
    await launch('?closed');
    ui = await pending;
    await ui.waitForFunction(u => document.querySelector('#address').value === u, url + '?closed', { timeout: 8000 });
    assert.equal(await ui.locator('.tab').count(), 1);
    await closeOwner();
    log('realSecondInstances', await app.evaluate(() => globalThis.inputs));
    await reopen(null);
    await wait(3200);
    // Run Dino's real context menu handler without leaving an OS menu open in CI.
    const choose = async (action, id) => {
      await app.evaluate(({ Menu }, action) => {
        const popup = Menu.prototype.popup;
        Menu.prototype.popup = function () {
          Menu.prototype.popup = popup;
          const item = this.items.find(item => item.label === action);
          if (action === 'Add tab to group') item.submenu.items[0].click();
          else item.click();
        };
      }, action);
      await ui.evaluate(id => window.browser.showTabContextMenu(id), id);
    };
    const first = await ui.locator('.tab.active').getAttribute('data-tab-id');
    await choose('Pin tab', first);
    await wait(350);
    const burst = () => ui.evaluate(() => Promise.all(Array.from({ length: 14 }, () => window.browser.newTab())));
    log('rapidNewTab', (await burst()).filter(Boolean).length);
    await closeOwner();
    await reopen(null, false);
    await measure('pinnedDuringCooldown');
    const selection = async label => log(label, await ui.evaluate(() => ({
      active: document.querySelectorAll('.tab.active').length, groups: document.querySelectorAll('.tab-group-button').length,
      tabs: document.querySelectorAll('.tab').length, address: document.querySelector('#address').value,
    })));
    await selection('pinnedSelection');
    await wait(3500);
    await selection('pinnedAfterCooldown');
    const pinned = await ui.locator('.tab').first().getAttribute('data-tab-id');
    if (await ui.locator('.pinned-tab').count()) await choose('Unpin tab', pinned);
    await choose('Close other tabs', pinned);
    await choose('Add tab to group', pinned);
    await wait(400);
    await selection('groupBefore');
    const created = (await burst()).filter(Boolean);
    await ui.evaluate(ids => Promise.all(ids.map(id => window.browser.closeTab(id))), created);
    await ui.locator('.tab-group-button').first().click();
    await wait(450);
    await selection('groupDuringCooldown');
    assert.equal(await ui.locator('.tab-group-button').getAttribute('aria-expanded'), 'true');
    await wait(3300);
    await selection('groupAfterCooldown');
    await closeOwner();
    await reopen(null);
    await ui.evaluate(() => window.browser.updateSettings({ reduceMotion: false }));
    await wait(3300);
    const plus = await ui.locator('#new-tab').boundingBox();
    const before = await ui.locator('.tab').count();
    await measure('beforeFastPointer');
    for (let i = 0; i < 8; i++) await ui.mouse.click(plus.x + plus.width / 2, plus.y + plus.height / 2);
    await wait(2000);
    await measure('afterFastPointer8');
    await wait(3200);
    await measure('afterFastPointerIdle');
    assert.equal(await ui.locator('.tab').count(), before + 8);
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Isolated test profile.
    const events = JSON.parse(await fs.readFile(path.join(browser.profileDir, 'window-events.json'), 'utf8'));
    assert.ok(events.length <= 256);
    assert.equal(events.filter(e => e.event === 'pointer').slice(-8).length, 8);
    for (const event of ['tab-limit', 'group-rollback', 'link', 'window-open', 'window-close']) {
      assert.ok(events.some(e => e.event === event), event);
    }
    assert.ok(!JSON.stringify(events).includes(origin));
    log('diagnosticEvents', events.length);
    await closeOwner();
    await gc('extraGC');
    await reopen(null);
    log('errors', browser.logs.rendererErrors.length);
  } finally {
    await browser?.close();
    await fixture.close();
  }
}
review().catch(e => { console.error(e); process.exitCode = 1; });
