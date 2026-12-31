'use strict';
const assert = require('node:assert/strict');
// Diagnostic observations on a disposable profile. Only fixture URLs and synthetic cookies.
const { launchBrowser } = require('./harness');
const { startFixtureServers } = require('./fixture-server');
const { setTimeout: wait } = require('node:timers/promises');
const installedExecutable = process.env.DINO_TEST_EXE;
function log(label, result) {
  console.log('REGRESSION', label, JSON.stringify(result));
  switch (label) {
    case 'find initial': assert.equal(result, '1 of 1'); break;
    case 'find switched': assert.equal(result[1], '0 of 0'); break;
    case 'find empty': assert.equal(result, '0 of 0'); break;
    case 'ember chosen in private': assert.ok(result.private && result.regular); break;
    case 'private sound settings': assert.ok(result.private && !result.rules); break;
    case 'global EQ after private disable': assert.equal(result, true); break;
    case 'history before': assert.equal(result, false); break;
    case 'history after': assert.deepEqual(result, { saved: 0, visible: false }); break;
    case 'cookie after private clear': assert.deepEqual(result, { regular: ['regular'], private: [] }); break;
    case 'private clear dialog':
    case 'regular clear dialog': assert.equal(result, 1); break;
    case 'after private zoom and global policy change':
      assert.equal(result.length, 3);
      assert.ok(result.every(v => v.policy === 'disable_non_proxied_udp'));
      assert.deepEqual(result.map(v => v.zoom).sort(), [0, 0, 1]);
      break;
    case 'private geometry': assert.ok(result.view.includes(result.chrome)); break;
    case 'private rule before last site closes': assert.ok(result.rule?.allow); break;
    case 'private EQ after closing last website and clearing data': assert.ok(!result.rule); break;
    case 'after clearing parked page':
      assert.equal(result.history, 0);
      assert.equal(result.views.length, 1);
      break;
    case 'ordinary site list after all data clear':
    case 'renderer errors': assert.equal(result.length, 0); break;
    case 'restart':
      assert.equal(result.backDisabled, true);
      assert.ok(!JSON.stringify(result.session).includes('/normal'));
      break;
    case 'previous page after restart': assert.ok(result.endsWith('/page2')); break;
  }
}
const open = async (p, page) => {
  const id = await p.evaluate(page => window.browser.openInternal(page), page);
  await wait(400);
  return id;
};
const close = async (p, id) => {
  await p.evaluate(id => window.browser.closeTab(id), id);
  await wait(350);
};
const key = async (app, page, key, shift = false) => {
  const handle = await app.browserWindow(page);
  await handle.evaluate((win, input) => {
    win.focus();
    win.webContents.emit('before-input-event', { preventDefault() {} }, input);
  }, { type: 'keyDown', key, meta: process.platform === 'darwin', control: process.platform !== 'darwin', shift });
  await handle.dispose();
  await wait(350);
};
const library = p => p.evaluate(() => window.browser.getLibrary());
const sound = async p => {
  await p.evaluate(() => window.browser.soundGet());
  await wait(250);
  return p.evaluate(() => {
    const s = window.lastSound;
    return { private: s.private, rules: s.sites.length, enabled: s.enabled, rule: s.site, origin: s.origin };
  });
};

async function review() {
  const fixture = await startFixtureServers();
  const origin = fixture.httpUrl;
  const navigate = async (page, route) => {
    const url = origin + route;
    await page.evaluate(url => window.browser.navigate(url), url);
    await page.waitForFunction(url => document.querySelector('#address').value === url &&
      document.querySelector('#reload').getAttribute('aria-label') === 'Reload page', url, { timeout: 8000 });
    await wait(400);
  };
  let browser;
  try {
    browser = await launchBrowser({ installedExecutable, logName: 'desktop-review' });
    const { electronApp: app, uiPage: ui } = browser;
    const cookies = set => app.evaluate(async ({ webContents }, { origin, set }) => {
      const out = {};
      for (const c of webContents.getAllWebContents()) {
        if (!c.getURL().startsWith(origin + '/')) continue;
        const label = c.session.isPersistent() ? 'regular' : 'private';
        if (set) await c.session.cookies.set({ url: origin, name: 'testOnly', value: label });
        const observed = (await c.session.cookies.get({ url: origin, name: 'testOnly' })).map(t => t.value);
        if (label === 'regular') out.regular = observed;
        else out.private = observed;
      }
      return out;
    }, { origin, set });
    const views = () => app.evaluate(({ webContents }, origin) => webContents.getAllWebContents()
      .filter(w => w.getURL().startsWith(origin)).map(w => ({
        path: w.getURL().split('/').at(-1), persistent: w.session.isPersistent(),
        zoom: w.getZoomLevel(), policy: w.getWebRTCIPHandlingPolicy(),
      })), origin);
    ui.setDefaultTimeout(7000);
    await ui.evaluate(() => window.browser.updateSettings({ autoUpdateApp: false }));
    await navigate(ui, '/normal');
    if (process.platform === 'darwin') {
      assert.equal(await ui.locator('#back').getAttribute('aria-keyshortcuts'), 'Meta+[');
      assert.equal(await ui.locator('#forward').getAttribute('aria-keyshortcuts'), 'Meta+]');
    }
    await key(app, ui, 'f');
    const field = ui.locator('#find-query');
    const count = ui.locator('#find-count');
    await field.fill('dino-fixture-ok');
    await wait(600);
    log('find initial', await count.textContent());
    const tab = await open(ui, 'home');
    await navigate(ui, '/page2');
    log('find switched', [await field.isVisible(), await count.textContent()]);
    await field.fill('');
    await wait(600);
    log('find empty', await count.textContent());
    await ui.click('#find-close');
    await close(ui, tab);
    await ui.evaluate(origin => window.browser.soundSite({ action: 'allow', origin }), origin);
    await wait(1300);
    const ready = app.waitForEvent('window', { predicate: async p => {
      await p.waitForLoadState();
      return p.url().endsWith('/index.html');
    }, timeout: 8000 });
    await ui.evaluate(() => window.browser.newPrivateWindow());
    const priv = await ready;
    priv.setDefaultTimeout(7000);
    await priv.waitForSelector('#private-badge');
    for (const p of [ui, priv]) await p.evaluate(() => window.browser.onSoundState(s => { window.lastSound = s; }));
    await open(priv, 'settings');
    await priv.evaluate(() => document.querySelector('[data-theme-option="ember"]').click());
    await wait(700);
    const theme = p => p.evaluate(() => document.body.classList.contains('palette-ember'));
    log('ember chosen in private', { saved: (await library(ui)).settings.theme, regular: await theme(ui), private: await theme(priv) });
    log('private sound settings', await sound(priv));
    const oldProfile = (await library(ui)).sound.profile;
    assert.deepEqual(Object.keys((await library(priv)).sound.sites), []);
    await priv.evaluate(profile => window.browser.soundUpdate({ enabled: false, profile }),
      oldProfile === 'speakers' ? 'headphones' : 'speakers');
    assert.equal((await library(ui)).sound.profile, oldProfile);
    log('global EQ after private disable', (await library(ui)).sound.enabled);
    await open(priv, 'history');
    const showsHistory = () => priv.evaluate(() => document.body.innerText.includes('Fixture Normal'));
    log('history before', await showsHistory());
    await ui.evaluate(() => window.browser.clearBrowsingData({ timeRange: 'all', history: true, websiteData: false, cache: false }));
    await wait(700);
    await open(priv, 'history');
    log('history after', { saved: (await library(priv)).history.length, visible: await showsHistory() });
    const first = await open(priv, 'home');
    await navigate(priv, '/normal');
    await priv.evaluate(() => window.browser.soundSite({ action: 'allow' }));
    log('private EQ before', await sound(priv));
    log('cookie before', await cookies(true));
    const sites = await priv.evaluate(() => window.browser.listSiteData());
    const site = sites.find(s => s.cookieCount > 0 && s.origins.includes(origin));
    assert.ok(site, 'Private origin is present in its own site list');
    await priv.evaluate(key => window.browser.clearSiteData(key), site.siteKey);
    assert.deepEqual(await cookies(false), { private: [], regular: ['regular'] });
    await cookies(true);
    await priv.evaluate(() => window.browser.clearBrowsingData({ timeRange: 'all', history: false, cache: false, websiteData: true }));
    log('cookie after private clear', await cookies(false));
    await key(app, priv, process.platform === 'darwin' ? 'Backspace' : 'Delete', true);
    log('private clear dialog', await priv.locator('dialog[open]').count());
    await priv.keyboard.press('Escape');
    await key(app, ui, process.platform === 'darwin' ? 'Backspace' : 'Delete', true);
    log('regular clear dialog', await ui.locator('dialog[open]').count());
    await ui.keyboard.press('Escape');
    const second = await open(priv, 'home');
    await navigate(priv, '/page2');
    log('geometry baseline views', await views());
    await key(app, priv, '+');
    await ui.evaluate(() => window.browser.updateSettings({ density: 'compact', webrtcPolicy: 'disable_non_proxied_udp' }));
    await wait(600);
    await priv.evaluate(id => window.browser.switchTab(id), first);
    await wait(600);
    log('after private zoom and global policy change', await views());
    const handle = await app.browserWindow(priv);
    log('private geometry', { view: await handle.evaluate(win => win.contentView.children.map(c => c.getBounds().y)),
      chrome: await priv.locator('.browser-chrome').evaluate(el => el.getBoundingClientRect().bottom) });
    await handle.dispose();
    await priv.evaluate(() => window.browser.soundSite({ action: 'allow' }));
    log('private rule before last site closes', await sound(priv));
    await close(priv, second);
    await close(priv, first);
    await wait(1300);
    await ui.evaluate(() => window.browser.updateSettings({ forgetSitesOnClose: false }));
    await ui.evaluate(() => window.browser.clearBrowsingData({ timeRange: 'all', history: true, cache: true, websiteData: true }));
    await wait(500);
    await open(priv, 'home');
    await navigate(priv, '/page2');
    log('private EQ after closing last website and clearing data', await sound(priv));
    const privHandle = await app.browserWindow(priv);
    const closed = priv.waitForEvent('close');
    await privHandle.evaluate(w => w.close());
    await closed;
    await privHandle.dispose();
    const parked = await open(ui, 'home');
    await navigate(ui, '/normal');
    await ui.evaluate(() => window.browser.back());
    await wait(600);
    await ui.evaluate(() => window.browser.clearBrowsingData({ history: true, cache: true, websiteData: true, timeRange: 'all' }));
    log('after clearing parked page', { sound: await sound(ui), views: await views(), history: (await library(ui)).history.length });
    await close(ui, parked);
    log('site rows before full clear', await ui.evaluate(() => window.browser.listSiteData()));
    await ui.evaluate(() => window.browser.clearBrowsingData({ timeRange: 'all' }));
    log('site rows after full clear', await ui.evaluate(() => window.browser.listSiteData()));
    await ui.evaluate(() => window.browser.updateSettings({ forgetSitesOnClose: true }));
    log('before closing owner', await cookies(true));
    if (process.platform !== 'darwin') return;
    const owner = await app.browserWindow(ui);
    const ended = ui.waitForEvent('close');
    const session = await app.evaluateHandle(({ webContents }, origin) =>
      webContents.getAllWebContents().find(c => c.getURL().startsWith(origin)).session, origin);
    await owner.evaluate(w => w.close());
    await ended;
    await owner.dispose();
    await wait(3500);
    log('regular cookies after window close', await session.evaluate(async (s, url) =>
      (await s.cookies.get({ url, name: 'testOnly' })).length, origin));
    await session.dispose();
    const reopened = app.waitForEvent('window', { predicate: async p => {
      await p.waitForLoadState();
      return p.url().endsWith('/index.html');
    }, timeout: 8000 });
    await app.evaluate(({ app }) => app.emit('activate'));
    const next = await reopened;
    await next.waitForSelector('#new-tab');
    await next.evaluate(() => window.browser.clearBrowsingData({ timeRange: 'all' }));
    log('site rows after clear', await next.evaluate(() => window.browser.listSiteData()));
    log('renderer errors', browser.logs.rendererErrors);
    await next.evaluate(() => window.browser.updateSettings({ forgetSitesOnClose: false }));
    await wait(600);
    const lone = await open(next, 'home');
    await navigate(next, '/normal');
    await close(next, lone);
    await next.evaluate(() => window.browser.clearBrowsingData({ timeRange: 'all' }));
    log('ordinary site list after all data clear', await next.evaluate(() => window.browser.listSiteData()));
    await next.evaluate(() => window.browser.updateSettings({ startupBehavior: 'continue', clearHistoryOnExit: true }));
    await navigate(next, '/normal');
    await navigate(next, '/page2');
    await wait(1500);
    const profile = browser.profileDir;
    await browser.close({ keepProfile: true });
    browser = null;
    browser = await launchBrowser({ installedExecutable, userDataDir: profile, logName: 'desktop-review-restart' });
    const after = browser.uiPage;
    await after.waitForFunction(url => document.querySelector('#address').value === url, origin + '/page2', { timeout: 8000 });
    await wait(1000);
    const data = await library(after);
    log('restart', { clear: data.settings.clearHistoryOnExit, history: data.history.map(h => h.url),
      session: data.lastSession.tabs.map(t => t.entries.map(e => e.url)), backDisabled: await after.locator('#back').isDisabled() });
    await after.evaluate(() => window.browser.back());
    await wait(1100);
    log('previous page after restart', await after.locator('#address').inputValue());
    // Cross the restore boundary using one new page and twenty lightweight
    // local fixtures. Last selected must survive even beyond position 20.
    await after.evaluate(() => window.browser.updateSettings({ clearHistoryOnExit: false }));
    for (let i = 0; i < 20; i++) {
      if (i === 10) await wait(3300);
      const id = await after.evaluate(url => window.browser.newTab(url), origin + '/normal?restore=' + i);
      assert.ok(id);
    }
    const selected = origin + '/normal?restore=19';
    await after.waitForFunction(url => document.querySelectorAll('.tab').length === 21 &&
      document.querySelector('#address').value === url &&
      document.querySelector('#reload').getAttribute('aria-label') === 'Reload page', selected, { timeout: 20000 });
    await wait(1400);
    await browser.close({ keepProfile: true });
    browser = null;
    browser = await launchBrowser({ installedExecutable, userDataDir: profile, logName: 'desktop-review-limit' });
    await browser.uiPage.waitForFunction(url => document.querySelectorAll('.tab').length === 20 &&
      document.querySelector('#address').value === url, selected, { timeout: 12000 });
    log('restore cap with active tab 21', (await library(browser.uiPage)).lastSession.tabs.length);

  } finally {
    await browser?.close();
    await fixture.close();
  }
}
review().catch(e => { console.error(e); process.exitCode = 1; });
