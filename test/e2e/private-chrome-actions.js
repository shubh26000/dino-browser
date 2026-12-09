const assert = require('node:assert/strict');
const { startFixtureServers } = require('./fixture-server');
const { launchBrowser } = require('./harness');

const tabIds = (page) => page.locator('.tab').evaluateAll((tabs) => tabs.map((tab) => tab.dataset.tabId));

async function run() {
  const fixture = await startFixtureServers();
  let browser;
  try {
    browser = await launchBrowser({ packaged: process.argv.includes('--packaged'), logName: 'private-chrome-actions' });
    const { electronApp, uiPage } = browser;
    uiPage.setDefaultTimeout(6000);
    const firstUrl = `${fixture.httpUrl}/normal`;
    await uiPage.evaluate((url) => window.browser.navigate(url), firstUrl);
    await uiPage.waitForFunction((url) => document.querySelector('#address').value === url
      && document.querySelector('#reload').getAttribute('aria-label') === 'Reload page', firstUrl);
    await uiPage.evaluate(() => window.browser.toggleBookmark());
    const bookmark = (await uiPage.evaluate(() => window.browser.getLibrary())).bookmarks.find(({ url }) => url === firstUrl);
    assert.ok(bookmark);
    await uiPage.evaluate((url) => window.browser.newTab(url), `${fixture.httpUrl}/page2`);
    await uiPage.locator('.tab').nth(1).waitFor();
    const regularIds = await tabIds(uiPage);

    const privateReady = electronApp.waitForEvent('window', {
      predicate: async (page) => {
        await page.waitForLoadState();
        return page.url().endsWith('/index.html');
      },
      timeout: 6000,
    });
    await uiPage.evaluate(() => window.browser.newPrivateWindow());
    const privatePage = await privateReady;
    privatePage.setDefaultTimeout(6000);
    await privatePage.locator('#private-badge').waitFor();
    await privatePage.evaluate(() => window.browser.newTab());
    await privatePage.locator('.tab').nth(1).waitFor();
    const originalPrivateIds = await tabIds(privatePage);
    const nativePrivate = await electronApp.browserWindow(privatePage);
    const privateId = await nativePrivate.evaluate((win) => win.id);
    await nativePrivate.dispose();

    const orderChanged = await privatePage.evaluate(([first, second]) => window.browser.reorderTab(first, second), originalPrivateIds);
    await electronApp.evaluate(({ Menu, dialog }) => {
      const fixtureState = { selected: 'New tab', ownerIds: [], dialogs: [] };
      globalThis.privateChromeTest = fixtureState;
      Menu.prototype.popup = function pickItem(options) {
        fixtureState.ownerIds.push(options.window.id);
        this.items.find(({ label }) => label === fixtureState.selected).click();
      };
      dialog.showOpenDialog = (owner) => {
        fixtureState.dialogs.push(owner.id);
        return Promise.resolve({ canceled: true, filePaths: [] });
      };
    });
    await privatePage.evaluate((id) => window.browser.showTabContextMenu(id), originalPrivateIds[0]);
    await electronApp.evaluate(() => { globalThis.privateChromeTest.selected = 'Open bookmark'; });
    await privatePage.evaluate((id) => window.browser.showBookmarkContextMenu(id), bookmark.id);
    const extensionPanelReady = electronApp.waitForEvent('window', {
      predicate: async (panel) => {
        await panel.waitForLoadState();
        return panel.url().endsWith('/toolbar-panel.html');
      },
      timeout: 6000,
    });
    await privatePage.locator('#extensions-button').click();
    const extensionPanel = await extensionPanelReady;
    await extensionPanel.getByRole('button', { name: 'Install unpacked…' }).click({ timeout: 6000 });
    const result = await electronApp.evaluate(() => globalThis.privateChromeTest);
    const regularAfter = await tabIds(uiPage);
    const privateIds = await tabIds(privatePage);
    console.log(JSON.stringify({ privateId, ...result, regularIds, regularAfter, originalPrivateIds, privateIds }));
    assert.deepEqual(result.ownerIds, [privateId, privateId], 'Private tab and bookmark menus use their initiating window');
    assert.deepEqual(result.dialogs, [privateId], 'The extension folder chooser uses its initiating window');
    assert.equal(orderChanged, true);
    assert.deepEqual(regularAfter, regularIds, 'Private actions leave the regular tab strip intact');
    assert.deepEqual(privateIds.slice(0, 2), [...originalPrivateIds].reverse());
    assert.equal(privateIds.length, 4);
    await privatePage.waitForFunction((url) => document.querySelector('#address').value === url, firstUrl);
    await electronApp.evaluate(() => { globalThis.privateChromeTest.selected = 'Close other tabs'; });
    const keepId = await privatePage.locator('.tab.active').getAttribute('data-tab-id');
    await privatePage.evaluate((id) => window.browser.showTabContextMenu(id), keepId);
    await privatePage.waitForFunction(() => document.querySelectorAll('.tab').length === 1);
    assert.deepEqual(await tabIds(privatePage), [keepId]);
    assert.deepEqual(await tabIds(uiPage), regularIds);
  } finally {
    await browser?.close();
    await fixture.close();
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
