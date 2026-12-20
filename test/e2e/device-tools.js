'use strict';

const { launchBrowser } = require('./harness');
const path = require('node:path');
const assert = require('node:assert/strict');

async function check() {
  const app = await launchBrowser({ logName: 'device-tools', installedExecutable: process.env.DINO_TEST_EXE || null });
  try {
    const ui = app.uiPage;
    ui.setDefaultTimeout(5000);
    for (const cmd of ['history', 'tabs', 'bookmarks']) {
      await ui.locator('#address').fill('@' + cmd + ' green tea');
      await ui.locator('#address').press('Enter');
      await ui.waitForFunction(() => document.querySelector('#internal-page .page-search')?.value === 'green tea', null, { timeout: 5000 });
      console.log('Filtered', cmd);
    }
    await ui.evaluate(() => window.browser.openInternal('settings'));
    await ui.locator('[aria-label="Bookmark transfer passphrase"]').waitFor({ state: 'attached' });
    await ui.locator('[aria-label="Open Dino preset file"]').waitFor({ state: 'attached' });
    await app.electronApp.evaluate(({ dialog }, file) => {
      dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath: file });
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [file] });
    }, path.join(app.profileDir, 'qa.dinolinks'));
    const { encryptLinks } = require('../../privacy/link-transfer');
    const fs = require('node:fs/promises');
    const fixture = await encryptLinks([{ title: 'Tea', url: 'https://example.org/tea' }], 'test-passphrase');
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Disposable profile created by the harness.
    await fs.writeFile(path.join(app.profileDir, 'qa.dinolinks'), fixture);
    const counts = await ui.evaluate(async () => [
      await window.browser.transferLinks('import', 'test-passphrase'),
      await window.browser.transferLinks('export', 'test-passphrase'),
      await window.browser.transferLinks('import', 'test-passphrase'),
    ]);
    assert.equal(counts[0], 1);
    assert.ok(counts[1] >= 1);
    assert.equal(counts[2], 0);
    assert.deepEqual(app.logs.rendererErrors, []);
    console.log('PASS settings, encrypted file round trip and duplicate handling');
  } catch (error) {
    console.error(app.logs.rendererErrors, await app.uiPage.evaluate(() => ({
      page: document.querySelector('#internal-page h1')?.textContent,
      search: document.querySelector('#internal-page .page-search')?.value,
      address: document.querySelector('#address')?.value
    })));
    throw error;
  } finally { await app.close(); }
}

check().catch(error => { console.error(error); process.exitCode = 1; });
