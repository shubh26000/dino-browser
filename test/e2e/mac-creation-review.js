'use strict';
const { launchBrowser } = require('./harness');
const { startFixtureServers } = require('./fixture-server');
const { setTimeout: wait } = require('node:timers/promises');
const log = (name, obj) => console.log('OBS', name, JSON.stringify(obj));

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
    const url = origin + '/normal';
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
    if (version !== '2.0.16') return;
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
    const reopen = async launch => {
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
      await ui.waitForSelector('.tab');
    };
    await ui.evaluate(() => window.browser.updateSettings({ startupBehavior: 'home' }));
    await closeOwner();
    await app.evaluate(({ app }, u) => {
      app.emit('activate');
      app.emit('second-instance', {}, [process.execPath, u]);
    }, origin + '/page2');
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
      if (i === 1) log('selectedAfterLaunch', await ui.locator('#address').inputValue());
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
    log('errors', browser.logs.rendererErrors.length);
  } finally {
    await browser?.close();
    await fixture.close();
  }
}
review().catch(e => { console.error(e); process.exitCode = 1; });
