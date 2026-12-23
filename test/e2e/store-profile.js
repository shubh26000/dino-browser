'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const os = require('node:os');
const { launchBrowser } = require('./harness');
const { startFixtureServers } = require('./fixture-server');

async function run() {
  const [previous, current] = process.argv.slice(2);
  assert(previous && current, 'Pass the old and new unpacked Store folders');
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dino-store-profile-'));
  const fixture = await startFixtureServers();
  const url = fixture.httpUrl + '/page2';
  let browser;
  try {
    browser = await launchBrowser({
      installedExecutable: path.resolve(previous, 'Dino Browser.exe'), userDataDir, logName: 'store-old',
    });
    const from = await browser.electronApp.evaluate(({ app }) => app.getVersion());
    assert.equal(await browser.uiPage.evaluate(async () => (await window.browser.getUpdateStatus()).state), 'store');
    await browser.uiPage.evaluate(async address => {
      await window.browser.updateSettings({ reduceMotion: true, startupBehavior: 'continue' });
      await window.browser.updateStartPage({
        notes: 'Store test note',
        todoItems: Array.from({ length: 50 }, (_, i) => ({ id: String(i), text: 'Task ' + i, done: i === 1 })),
      });
      await window.browser.navigate(address);
    }, url);
    await browser.uiPage.waitForFunction(address => document.querySelector('#address').value === address &&
      document.querySelector('#reload').getAttribute('aria-label') === 'Reload page', url);
    await browser.uiPage.evaluate(() => window.browser.toggleBookmark());
    await browser.uiPage.waitForFunction(async address =>
      (await window.browser.getLibrary()).bookmarks.some(b => b.url === address), url);
    await browser.close();
    browser = null;
    browser = await launchBrowser({
      installedExecutable: path.resolve(current, 'Dino Browser.exe'), userDataDir, logName: 'store-new',
    });
    const to = await browser.electronApp.evaluate(({ app }) => app.getVersion());
    assert.equal(to, require('../../package.json').version);
    assert.notEqual(from, to);
    await browser.uiPage.waitForFunction(address => document.querySelector('#address').value === address, url);
    const library = await browser.uiPage.evaluate(() => window.browser.getLibrary());
    assert(library.storeEdition && library.settings.reduceMotion);
    assert(library.bookmarks.some(b => b.url === url));
    assert.equal(library.startPage.notes, 'Store test note');
    assert.equal(library.startPage.todoItems.length, 50);
    assert.equal(library.startPage.todoItems[1].done, true);
    assert.equal(library.startPage.todoItems.at(-1).text, 'Task 49');
    assert.equal(await browser.uiPage.evaluate(async () => (await window.browser.getUpdateStatus()).state), 'store');
    assert.deepEqual(browser.logs.rendererErrors, []);
    console.log('PASS Store profile', from, 'to', to, 'with bookmark, setting, note, 50 tasks, open tab and Store update channel');
  } finally {
    await browser?.close();
    await fixture.close();
    if (path.dirname(userDataDir) === path.resolve(os.tmpdir()) && path.basename(userDataDir).startsWith('dino-store-profile-')) {
      await fs.rm(userDataDir, { recursive: true, force: true });
    }
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
