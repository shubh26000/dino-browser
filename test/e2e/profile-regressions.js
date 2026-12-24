'use strict';

const assert = require('node:assert/strict');
const { launchBrowser } = require('./harness');
const { startFixtureServers } = require('./fixture-server');

const packaged = process.argv.includes('--packaged');
const installedExecutable = process.env.DINO_TEST_EXE || null;

async function checkWidgets(browser) {
  const { uiPage: ui, electronApp } = browser;
  await ui.evaluate(() => window.browser.updateStartPage({
    layout: 'cards', widgets: ['todo', 'notes'], notes: 'original',
    todoItems: Array.from({ length: 50 }, (_, i) => ({ id: String(i), text: 'Task ' + (i + 1), done: false })),
  }));
  const input = ui.locator('.todo-form input');
  await input.fill('Next task');
  await ui.locator('.todo-form button').click();
  const tasks = await ui.evaluate(async () => (await window.browser.getLibrary()).startPage.todoItems);
  assert.equal(tasks.length, 50);
  assert.equal(tasks[0].text, 'Task 1');
  assert.equal(tasks.at(-1).text, 'Task 50');
  await ui.getByRole('button', { name: 'Remove Task 2', exact: true }).click();
  await ui.waitForFunction(() => document.querySelectorAll('.todo-remove').length === 49);
  assert.equal(await input.inputValue(), 'Next task');
  await input.press('Enter');
  await ui.getByRole('button', { name: 'Remove Next task' }).waitFor();

  const notes = ui.locator('.quick-notes');
  await notes.fill('first draft');
  await notes.fill('last edit');
  const mac = process.platform === 'darwin';
  const closing = (mac ? ui : electronApp).waitForEvent('close', { timeout: 10000 });
  await electronApp.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('/index.html'));
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'W', modifiers: [process.platform === 'darwin' ? 'meta' : 'control'] });
  });
  await closing;
  // The Dock keeps the Mac process alive after closing the final window.
  if (mac) await electronApp.close();
}

async function checkReset(ui) {
  const defaults = await ui.evaluate(async () => (await window.browser.getLibrary()).settings);
  const changes = {
    cookiePolicy: 'block_all', referrerPolicy: 'strict', webrtcPolicy: 'disable_non_proxied_udp',
    dnsMode: 'off', dnsProvider: 'quad9',
  };
  await ui.evaluate(patch => window.browser.updateSettings(patch), changes);
  await ui.evaluate(() => window.browser.openInternal('settings'));
  for (const [key, value] of Object.entries(changes)) {
    assert.equal(await ui.locator('select[data-setting-key="' + key + '"]').inputValue(), value);
  }
  await ui.locator('#settings-section-reset').getByRole('button', { name: 'Reset settings' }).click();
  await ui.getByRole('button', { name: 'Restore defaults', exact: true }).click();
  await ui.waitForFunction(expected => Object.entries(expected).every(([key, value]) =>
    document.querySelector('select[data-setting-key="' + key + '"]')?.value === value),
  Object.fromEntries(Object.entries(defaults).filter(([key]) => Object.hasOwn(changes, key))));
}

async function checkLists({ uiPage: ui, electronApp }, base) {
  async function open(route, title) {
    const id = await ui.evaluate(url => window.browser.newTab(url), base + route);
    await ui.locator('.tab.active .tab-title').filter({ hasText: title }).waitFor();
    return id;
  }
  const close = id => ui.evaluate(tab => window.browser.closeTab(tab), id);
  const search = () => ui.evaluate(() => window.browser.openInternal('tab-search'));
  const first = await open('/normal', 'Fixture Normal');
  await ui.evaluate(() => window.browser.toggleBookmark());
  await ui.evaluate(() => window.browser.openInternal('bookmarks'));
  await ui.locator('.bookmark-folder-pill[data-folder=bar]').click();
  await ui.locator('.bookmark-row select').selectOption('reading');
  await ui.locator('.bookmark-row').waitFor({ state: 'detached' });
  assert.equal(await ui.locator('.bookmark-folder-pill[aria-pressed=true]').getAttribute('data-folder'), 'bar');
  await ui.locator('.bookmark-folder-pill[data-folder=reading]').click();
  await ui.locator('.bookmark-row').waitFor();

  const second = await open('/page2', 'Page 2');
  await close(first);
  // Simulate an older closure without changing the system clock.
  await electronApp.evaluate(() => {
    const now = Date.now;
    Date.now = () => now() - 2 * 60 * 60 * 1000;
    globalThis.restoreFixtureClock = () => { Date.now = now; };
  });
  try {
    await close(second);
  } finally {
    await electronApp.evaluate(() => {
      globalThis.restoreFixtureClock();
      delete globalThis.restoreFixtureClock;
    });
  }
  await search();
  const closed = ui.locator('article.entry-row').filter({ has: ui.locator('strong') });
  await closed.filter({ hasText: 'Fixture Normal' }).getByRole('button', { name: 'Restore' }).click();
  await ui.waitForFunction(url => document.querySelector('#address').value === url, base + '/normal');
  await open('/normal', 'Fixture Normal');
  const unrelated = await open('/popup-child', 'Popup Child');
  await search();
  await ui.getByRole('button', { name: 'Show duplicate tabs (2)' }).click();
  await ui.locator('.tab-search-input').fill('Fixture');
  await close(unrelated);
  await closed.filter({ hasText: 'Popup Child' }).waitFor();
  assert.equal(await ui.locator('.tab-search-input').inputValue(), 'Fixture');
  assert.equal(await ui.getByRole('button', { name: 'Show all tabs' }).count(), 1);
  assert.equal(await ui.locator('.tab-search-list .entry-row').count(), 2);
  assert.deepEqual(await closed.locator('strong').allTextContents(), ['Popup Child', 'Page 2']);
  await ui.evaluate(() => window.browser.clearBrowsingData({
    history: true, cache: false, websiteData: false, timeRange: 'hour',
  }));
  await closed.filter({ hasText: 'Popup Child' }).waitFor({ state: 'detached' });
  assert.deepEqual(await closed.locator('strong').allTextContents(), ['Page 2']);
  await ui.evaluate(() => window.browser.clearBrowsingData({
    history: true, cache: false, websiteData: false, timeRange: 'all',
  }));
  await ui.getByText('No recently closed tabs.', { exact: true }).waitFor();
  assert.equal(await ui.locator('.tab-search-list .entry-row').count(), 2);
}

async function run() {
  const fixture = await startFixtureServers();
  let original;
  let reopened;
  try {
    original = await launchBrowser({ packaged, installedExecutable, logName: 'profile-widgets' });
    original.uiPage.setDefaultTimeout(8000);
    await checkWidgets(original);
    reopened = await launchBrowser({ packaged, installedExecutable, userDataDir: original.profileDir, logName: 'profile-lists' });
    const ui = reopened.uiPage;
    ui.setDefaultTimeout(8000);
    const { notes, todoItems } = await ui.evaluate(async () => (await window.browser.getLibrary()).startPage);
    assert.equal(notes, 'last edit');
    assert.equal(todoItems.at(-1).text, 'Next task');
    if (process.platform === 'darwin') {
      await reopened.electronApp.evaluate(({ app }) => {
        process.on('uncaughtExceptionMonitor', error => console.error('Main error:', error.stack));
        for (const event of ['before-quit', 'will-quit', 'quit', 'window-all-closed']) {
          app.on(event, () => console.error('Mac lifecycle', event));
        }
      });
    }
    await checkReset(ui);
    await checkLists(reopened, fixture.httpUrl);
    assert.deepEqual([...original.logs.rendererErrors, ...reopened.logs.rendererErrors], []);
    console.log('PASS last-tab notes, task limit, settings reset, bookmark folder, selected restore, tab filters and timed clearing');
  } finally {
    console.log('Closing profile test browser');
    const watchdog = setTimeout(() => {
      console.error('Profile teardown timed out', reopened?.logs.mainStderr.slice(-15));
      process.exit(1);
    }, 30000);
    await reopened?.close();
    console.log('Closed profile test browser');
    await original?.close();
    await fixture.close();
    clearTimeout(watchdog);
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
