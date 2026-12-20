const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { launchBrowser } = require('./harness');

async function run() {
  const browser = await launchBrowser({
    packaged: process.argv.includes('--packaged'),
    logName: 'bookmark-import',
  });
  const { electronApp, uiPage, profileDir } = browser;
  try {
    const selected = path.join(profileDir, 'bookmarks.json');
    await electronApp.evaluate(({ dialog }, filePaths) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths });
    }, [selected]);

    // A wide export can stay below the file limit even when its folder has many children.
    const entries = Array.from({ length: 140000 }, () => ({ type: 'folder', children: [] }));
    entries.push({ type: 'url', url: 'https://example.org/imported', name: 'Imported bookmark' });
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
    await fs.writeFile(selected, JSON.stringify({ roots: { bookmark_bar: { children: entries } } }), 'utf8');
    assert.equal(await uiPage.evaluate(() => window.browser.importBookmarks()), 1);
    const library = await uiPage.evaluate(() => window.browser.getLibrary());
    assert.deepEqual(library.bookmarks.map(({ url }) => url), ['https://example.org/imported']);

    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
    await fs.writeFile(selected, JSON.stringify([
      { type: 'url', name: 'First', url: 'https://example.org/first' },
      { type: 'folder', children: [{ type: 'url', name: 'Second', url: 'https://example.org/second' }] },
      { title: 'Third', url: 'https://example.org/third' },
    ]), 'utf8');
    assert.equal(await uiPage.evaluate(() => window.browser.importBookmarks()), 3);
    const ordered = await uiPage.evaluate(() => window.browser.getLibrary());
    assert.deepEqual(ordered.bookmarks.slice(-3).map(entry => entry.title), ['First', 'Second', 'Third']);

    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
    await fs.writeFile(selected, 'null', 'utf8');
    await assert.rejects(uiPage.evaluate(() => window.browser.importBookmarks()), /bookmarks JSON must contain an object or array/i);
    const longUrl = 'https://example.org/?q=' + 'a'.repeat(700);
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
    await fs.writeFile(selected, JSON.stringify([{ type: 'url', url: longUrl, name: '' }]), 'utf8');
    assert.equal(await uiPage.evaluate(() => window.browser.importBookmarks()), 1);
    const populated = await uiPage.evaluate(() => window.browser.getLibrary());
    assert.equal(populated.bookmarks.find(({ url }) => url === longUrl).title.length, 500);
    console.log('PASS bookmark import handles wide folders and rejects a null document clearly');
  } finally {
    await browser.close();
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
