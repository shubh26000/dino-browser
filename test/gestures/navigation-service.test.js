'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { BrowserStore } = require('../../browser-store');
const { NavigationService, createNavState } = require('../../navigation-gestures/navigation-service');

function makeFakeWebContents(initialEntries = []) {
  const entries = initialEntries.map((e) => ({ ...e }));
  let activeIndex = entries.length ? entries.length - 1 : -1;
  return {
    _entries: entries,
    isDestroyed: () => false,
    // eslint-disable-next-line security/detect-object-injection -- Numeric array index, not a property name.
    getURL: () => entries[activeIndex]?.url || '',
    // eslint-disable-next-line security/detect-object-injection -- Numeric array index, not a property name.
    getTitle: () => entries[activeIndex]?.title || '',
    navigationHistory: {
      getAllEntries: () => entries.map((e) => ({ ...e })),
      getActiveIndex: () => activeIndex,
      length: () => entries.length,
      canGoBack: () => activeIndex > 0,
      canGoForward: () => activeIndex >= 0 && activeIndex < entries.length - 1,
      goToIndex: (idx) => { activeIndex = idx; },
      restore: ({ index, entries: next }) => {
        entries.length = 0;
        entries.push(...next.map((e) => ({ ...e })));
        activeIndex = index;
      },
    },
    _push(url, title) {
      entries.length = activeIndex + 1;
      entries.push({ url, title });
      activeIndex = entries.length - 1;
    },
    _replaceCurrent(url, title) {
      // eslint-disable-next-line security/detect-object-injection -- Numeric array index, not a property name.
      if (activeIndex >= 0) entries[activeIndex] = { url, title };
    },
    _jumpWc(idx) {
      activeIndex = idx;
    },
  };
}

test('Phase 2 NavigationService: Start Page -> A -> B -> Back -> A -> Back -> Start Page -> Forward -> B', () => {
  const events = [];
  const svc = new NavigationService({
    showInternalEntry: (_t, e) => events.push(['internal', e.page]),
    showWebEntry: () => events.push(['web']),
    onStateChanged: () => {},
  });
  const tab = { id: '1', kind: 'internal', page: 'home', view: null };
  svc.ensureNav(tab, { initialInternalPage: 'home' });

  assert.equal(svc.canGoBack(tab), false);
  assert.equal(svc.canGoForward(tab), false);

  const prepA = svc.prepareNavigateToWebUrl(tab, 'https://a.example/');
  assert.equal(prepA.strategy, 'create');
  const wc = makeFakeWebContents();
  tab.view = { webContents: wc };
  wc._push('https://a.example/', 'Site A');
  svc.syncOnDidNavigate(tab, wc);

  assert.equal(svc.canGoBack(tab), true);
  assert.equal(svc.canGoForward(tab), false);
  assert.equal(svc.entries(tab).length, 2);

  wc._push('https://b.example/', 'Site B');
  svc.syncOnDidNavigate(tab, wc);
  assert.equal(svc.entries(tab).length, 3);
  assert.deepEqual(svc.getDropdownEntries(tab, 'back').map((e) => e.index), [1, 0]);

  assert.equal(svc.goBack(tab), true);
  wc._jumpWc(0);
  svc.syncOnDidNavigate(tab, wc);
  assert.equal(svc.getCurrentEntry(tab).url, 'https://a.example/');
  assert.equal(svc.canGoBack(tab), true);
  assert.equal(svc.canGoForward(tab), true);

  // Back to Start Page
  assert.equal(svc.goBack(tab), true);
  assert.equal(tab.kind, 'internal');
  assert.equal(svc.getActiveIndex(tab), 0);
  assert.equal(svc.canGoBack(tab), false);
  assert.equal(svc.canGoForward(tab), true);
  assert.equal(wc.navigationHistory.getActiveIndex(), 0, 'Web view remains parked cleanly on A');
  svc.syncOnDidNavigate(tab, wc);
  assert.equal(svc.getActiveIndex(tab), 0, 'A late navigation event from the parked view cannot move Home');

  // Forward returns to Site A without reload
  assert.equal(svc.goForward(tab), true);
  assert.equal(tab.kind, 'web');
  assert.equal(svc.getActiveIndex(tab), 1);

  // Forward to Site B
  assert.equal(svc.goForward(tab), true);
  wc._jumpWc(1);
  svc.syncOnDidNavigate(tab, wc);
  assert.equal(svc.getActiveIndex(tab), 2);
  assert.equal(svc.canGoForward(tab), false);
});

test('Phase 2 NavigationService: Back to Start Page then new URL recreates web view and clears forward entries', () => {
  const svc = new NavigationService({});
  const tab = { id: '2', kind: 'internal', page: 'home', view: null };
  svc.ensureNav(tab, { initialInternalPage: 'home' });

  svc.prepareNavigateToWebUrl(tab, 'https://a.example/');
  const wc = makeFakeWebContents([{ url: 'https://a.example/', title: 'A' }]);
  tab.view = { webContents: wc };
  svc.syncOnDidNavigate(tab, wc);

  svc.goBack(tab);
  assert.equal(svc.canGoForward(tab), true);

  const prepC = svc.prepareNavigateToWebUrl(tab, 'https://c.example/');
  assert.equal(prepC.strategy, 'recreate');
  const wc2 = makeFakeWebContents([{ url: 'https://c.example/', title: 'C' }]);
  tab.view = { webContents: wc2 };
  svc.syncOnDidNavigate(tab, wc2);

  assert.equal(svc.entries(tab).length, 2);
  assert.equal(svc.canGoForward(tab), false);
  assert.equal(svc.canGoBack(tab), true);
});

test('Phase 2 NavigationService: redirect/replaceState stays single step, pushHome anchors cleanly, and link tab skips Start Page', () => {
  const svc = new NavigationService({});
  const linkTab = { id: 'link', kind: 'web', view: null };
  const wc = makeFakeWebContents([{ url: 'https://first.example/', title: 'First' }]);
  linkTab.view = { webContents: wc };
  svc.ensureNav(linkTab, { initialUrl: 'https://first.example/', initialTitle: 'First' });
  svc.syncOnDidNavigate(linkTab, wc);
  assert.equal(svc.canGoBack(linkTab), false, 'Link-opened tab must not start with Start Page');

  // Redirect replaces in place
  wc._replaceCurrent('https://first.example/landing', 'Landing');
  svc.syncOnDidNavigate(linkTab, wc);
  assert.equal(svc.entries(linkTab).length, 1);
  assert.equal(svc.getCurrentEntry(linkTab).url, 'https://first.example/landing');

  // Explicit Home button pushes a new Start Page entry
  svc.pushInternalPage(linkTab, 'home');
  assert.equal(svc.entries(linkTab).length, 2);
  assert.equal(svc.canGoBack(linkTab), true);
  assert.equal(linkTab.kind, 'internal');

  // Back from pushed Home returns to landing
  svc.goBack(linkTab);
  assert.equal(linkTab.kind, 'web');
  assert.equal(svc.getCurrentEntry(linkTab).url, 'https://first.example/landing');
});

test('Phase 2 BrowserStore persists and validates multi-entry lastSession histories including Start Page', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dino-p2-sess-'));
  const enc = {
    isEncryptionAvailable: () => true,
    encryptString: (x) => Buffer.from(x),
    decryptString: (x) => x.toString('utf8'),
  };
  const store = new BrowserStore(path.join(dir, 'data.enc'), enc);
  await store.load();
  const nav = createNavState({
    timeline: [
      { kind: 'internal', page: 'home', title: 'New tab', url: '' },
      { kind: 'web', url: 'https://a.example/', title: 'A', wcIndex: 0 },
      { kind: 'web', url: 'https://b.example/', title: 'B', wcIndex: 1 },
    ],
    cursor: 1,
  });
  const svc = new NavigationService({});
  const serialized = svc.serializeTabHistory({ nav, kind: 'web', view: null });
  store.setLastSession([serialized], 0);
  await store.save();

  const reloaded = new BrowserStore(path.join(dir, 'data.enc'), enc);
  await reloaded.load();
  assert.equal(reloaded.state.lastSession.tabs.length, 1);
  assert.equal(reloaded.state.lastSession.tabs[0].cursor, 1);
  assert.equal(reloaded.state.lastSession.tabs[0].entries.length, 3);
  assert.equal(reloaded.state.lastSession.tabs[0].entries[0].kind, 'internal');

  fs.rmSync(dir, { recursive: true, force: true });
});

test('repeated Home preserves Forward, all-history clear closes unreachable contents exactly once', () => {
  const nav = new NavigationService();
  let closed = 0;
  const contents = { close: () => { closed++; }, isDestroyed: () => false };
  const tab = { view: { webContents: contents }, kind: 'web', nav: createNavState({
    timeline: [{ kind: 'internal', page: 'home' }, { kind: 'web', url: 'https://example.org/' }],
  }) };
  nav.goBack(tab);
  for (let i = 0; i < 75; i++) nav.pushInternalPage(tab, 'home');
  assert.equal(nav.canGoForward(tab), true);
  assert.equal(nav.canGoBack(tab), false);
  assert.equal(closed, 0);
  nav.clearTabHistory(tab);
  nav.clearTabHistory(tab);
  assert.equal(tab.view, null);
  assert.equal(closed, 1);
  assert.equal(nav.canGoForward(tab), false);
});
