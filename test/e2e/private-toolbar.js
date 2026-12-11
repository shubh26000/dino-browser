const assert = require('node:assert/strict');
const { startFixtureServers } = require('./fixture-server');
const { launchBrowser } = require('./harness');

async function navigate(page, url) {
  await page.evaluate((address) => window.browser.navigate(address), url);
  await page.waitForFunction((address) => document.querySelector('#address').value === address
    && document.querySelector('#reload').getAttribute('aria-label') === 'Reload page', url);
}

async function openPanel(app, page, button, file) {
  const match = (win) => win.url().endsWith('/' + file);
  const opened = app.windows().find(match)
    || app.waitForEvent('window', { predicate: async (win) => {
      await win.waitForLoadState();
      return match(win);
    }, timeout: 5000 });
  await page.locator(button).click({ timeout: 6000 });
  const panel = await opened;
  panel.setDefaultTimeout(6000);
  return panel;
}

async function checkOwner(app, panel, owner) {
  const nativePanel = await app.browserWindow(panel);
  const nativeOwner = await app.browserWindow(owner);
  try {
    const id = await nativeOwner.evaluate((win) => win.id);
    assert.equal(await nativePanel.evaluate((win) => win.getParentWindow()?.id), id, 'Panel must belong to its initiating window');
  } finally {
    await nativePanel.dispose();
    await nativeOwner.dispose();
  }
}

async function checkInitialBounds(app, panel, owner, button) {
  const nativePanel = await app.browserWindow(panel);
  const nativeOwner = await app.browserWindow(owner);
  try {
    const anchor = await owner.locator(button).evaluate((element) => (
      Math.ceil(element.offsetParent.getBoundingClientRect().top + element.offsetTop + element.offsetHeight)
    ));
    const ownerTop = await nativeOwner.evaluate((win) => win.getContentBounds().y);
    const panelId = await nativePanel.evaluate((win) => win.id);
    const initialBounds = await app.evaluate((_electron, id) => globalThis.toolbarShowBounds.get(id), panelId);
    assert.ok(initialBounds, 'The native panel should be shown after receiving its layout');
    assert.equal(initialBounds.y, ownerTop + anchor, 'The panel should open directly below its toolbar button');
    assert.deepEqual(await nativePanel.evaluate((win) => win.getBounds()), initialBounds,
      'The native panel should use its final bounds as soon as it is shown');
  } finally {
    await nativePanel.dispose();
    await nativeOwner.dispose();
  }
}

async function run() {
  const server = await startFixtureServers();
  let browser;
  try {
    browser = await launchBrowser({ packaged: process.argv.includes('--packaged'), logName: 'private-toolbar' });
    const { electronApp, uiPage } = browser;
    await electronApp.evaluate(({ app }) => {
      globalThis.toolbarShowBounds = new Map();
      app.on('browser-window-created', (_event, win) => {
        if (win.getParentWindow()) win.once('show', () => globalThis.toolbarShowBounds.set(win.id, win.getBounds()));
      });
    });
    uiPage.setDefaultTimeout(6000);
    const regularUrl = new URL('/page2', server.httpUrl);
    regularUrl.hostname = 'localhost';
    await navigate(uiPage, regularUrl.href);
    const opened = electronApp.waitForEvent('window', { timeout: 5000 });
    await uiPage.evaluate(() => window.browser.newPrivateWindow());
    const privatePage = await opened;
    privatePage.setDefaultTimeout(6000);
    await privatePage.locator('#private-badge').waitFor();
    const privateWindow = await electronApp.browserWindow(privatePage);
    await privateWindow.evaluate((win) => {
      if (win.isMaximized()) win.unmaximize();
      win.setSize(840, 540);
    });
    await privateWindow.dispose();
    await navigate(privatePage, `${server.httpUrl}/normal`);

    const menu = await openPanel(electronApp, privatePage, '#browser-menu-button', 'toolbar-panel.html');
    await menu.locator('[data-tp-test="menu-new-tab"]').waitFor();
    await checkOwner(electronApp, menu, privatePage);
    await checkInitialBounds(electronApp, menu, privatePage, '#browser-menu-button');
    await menu.evaluate(() => window.toolbarPanel.close());
    await privatePage.waitForFunction(() => document.querySelector('#browser-menu-button').getAttribute('aria-expanded') === 'false');
    await openPanel(electronApp, privatePage, '#browser-menu-button', 'toolbar-panel.html');
    await menu.locator('[data-tp-test="menu-new-tab"]').click();
    await privatePage.waitForFunction(() => document.querySelectorAll('.tab').length === 2);
    assert.equal(await uiPage.locator('.tab').count(), 1);
    await privatePage.locator('.tab.active .tab-close').click();

    const shields = await openPanel(electronApp, privatePage, '#shields-button', 'shields-panel.html');
    await shields.locator('.sp-host').waitFor();
    await checkOwner(electronApp, shields, privatePage);
    assert.equal(await shields.locator('.sp-host').textContent(), '127.0.0.1');
    const toggle = shields.locator('[data-sp-test="sp-hero-switch"]');
    assert.equal(await toggle.getAttribute('aria-checked'), 'true');
    await toggle.click();
    await shields.getByText('Shields down for this site').waitFor();
    await privatePage.waitForFunction(() => document.querySelector('#shields-button').classList.contains('shields-off'));
    const { settings } = await uiPage.evaluate(() => window.browser.getLibrary());
    assert.deepEqual(settings.shieldExceptions, []);
    assert.deepEqual(settings.siteOverrides, {});
    assert.equal(await shields.locator('[data-sp-test="sp-report-breakage"]').count(), 0);
    await shields.evaluate(() => window.shieldsPanel.close());
    await privatePage.waitForFunction(() => document.querySelector('#shields-button').getAttribute('aria-expanded') === 'false');

    const bookmark = await openPanel(electronApp, privatePage, '#bookmark', 'toolbar-panel.html');
    await bookmark.locator('#tp-bm-name').waitFor();
    await checkOwner(electronApp, bookmark, privatePage);
    assert.equal(await bookmark.locator('#tp-bm-name').inputValue(), 'Fixture Normal');
    const { bookmarks } = await uiPage.evaluate(() => window.browser.getLibrary());
    assert.deepEqual(bookmarks.map(({ url }) => url), [`${server.httpUrl}/normal`]);
    await bookmark.locator('[data-tp-test="bm-done"]').click();
    await privatePage.waitForFunction(() => document.querySelector('#bookmark').getAttribute('aria-expanded') === 'false');

    const extensions = await openPanel(electronApp, privatePage, '#extensions-button', 'toolbar-panel.html');
    await extensions.locator('[data-tp-test="ext-manage"]').waitFor();
    await checkOwner(electronApp, extensions, privatePage);
    await extensions.evaluate(() => window.toolbarPanel.close());

    const nativePrivate = await electronApp.browserWindow(privatePage);
    await Promise.all([
      shields.waitForEvent('close', { timeout: 5000 }),
      nativePrivate.evaluate((win) => win.close()),
    ]);
    await nativePrivate.dispose();
    const regularShields = await openPanel(electronApp, uiPage, '#shields-button', 'shields-panel.html');
    await regularShields.locator('.sp-host').waitFor();
    await checkOwner(electronApp, regularShields, uiPage);
    assert.equal(await regularShields.locator('.sp-host').textContent(), 'localhost');
    assert.equal(await regularShields.locator('[data-sp-test="sp-hero-switch"]').getAttribute('aria-checked'), 'true');
    await regularShields.evaluate(() => window.shieldsPanel.close());
    const nextPrivateReady = electronApp.waitForEvent('window', { timeout: 5000 });
    await uiPage.evaluate(() => window.browser.newPrivateWindow());
    const nextPrivatePage = await nextPrivateReady;
    nextPrivatePage.setDefaultTimeout(6000);
    await nextPrivatePage.locator('#private-badge').waitFor();
    await navigate(nextPrivatePage, `${server.httpUrl}/normal`);
    assert.equal(await nextPrivatePage.locator('#shields-button').getAttribute('aria-label'), 'Shields on');

    console.log('PASS private browser and Shields panels keep their owner, tab actions and site settings isolated');
  } finally {
    await browser?.close();
    await server.close();
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
