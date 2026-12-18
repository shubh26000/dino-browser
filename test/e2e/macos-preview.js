'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { launchBrowser } = require('./harness');
const { startFixtureServers } = require('./fixture-server');

async function waitForPage(browser, ui, address, step) {
  console.log('Checking', step);
  try {
    await ui.waitForFunction((url) => document.querySelector('#address').value === url
      && document.querySelector('#reload').getAttribute('aria-label') === 'Reload page',
    address, { timeout: 8000 });
    assert.equal(await browser.evalInWebView(address, 'document.querySelector("#marker")?.textContent'), 'dino-fixture-ok');
  } catch (error) {
    const chrome = await ui.evaluate(async () => ({
      address: document.querySelector('#address').value,
      tabs: [...document.querySelectorAll('.tab-title')].map((tab) => tab.getAttribute('aria-label')),
      savedSession: await window.browser.getLibrary().then(lib => lib.lastSession, err => err.message),
    })).catch(() => null);
    console.error(step, JSON.stringify({
      chrome,
      windows: await browser.electronApp.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().map(win => [win.webContents.id, win.webContents.getURL()])),
      webViews: await browser.getWebViewUrls().catch(() => []),
      errors: browser.logs.rendererErrors,
      mainLog: browser.logs.mainStderr.slice(-6),
    }));
    throw error;
  }
}

async function quitMac(browser) {
  const appHandle = browser.electronApp;
  const proc = appHandle.process();
  if (proc.exitCode !== null || proc.signalCode) return;
  const stopped = new Promise(resolve => proc.once('exit', code => resolve(code)));
  await appHandle.evaluate(({ app }) => {
    setTimeout(() => app.quit(), 0);
  });
  assert.equal(await stopped, 0, 'Mac application should quit cleanly');
  console.log('Native quit finished');
}

async function run() {
  assert.equal(process.platform, 'darwin');
  assert.equal(process.arch, 'arm64');
  assert.ok(process.argv[2], 'Pass the executable inside the packaged Dino Browser.app.');
  const installedExecutable = path.resolve(process.argv[2]);
  await fs.access(installedExecutable);
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dino-mac-preview-'));
  const fixture = await startFixtureServers();
  const homeUrl = `${fixture.httpUrl}/normal`;
  const pageUrl = `${fixture.httpUrl}/page2`;
  let browser;

  try {
    browser = await launchBrowser({ installedExecutable, userDataDir, logName: 'macos-preview' });
    const { uiPage, electronApp } = browser;
    assert.equal(await electronApp.evaluate(() => process.arch), 'arm64');
    assert.equal(await uiPage.evaluate(() => window.browser.platform), 'darwin');
    assert.equal(await uiPage.locator('.window-controls').isVisible(), false);
    assert.equal(await electronApp.evaluate(({ Menu }) => Menu.getApplicationMenu().items.length), 3);
    assert.equal(await uiPage.evaluate(() => window.browser.getUpdateStatus().then(status => status.state)), 'idle');
    const glass = () => uiPage.locator('.browser-chrome').evaluate(el => window.getComputedStyle(el).backgroundColor);
    const balanced = await glass();
    await uiPage.evaluate(() => window.browser.updateSettings({ macGlass: 'solid' }));
    await uiPage.waitForSelector('body[data-glass="solid"]');
    assert.notEqual(await glass(), balanced);
    await uiPage.evaluate(() => window.browser.updateSettings({ macGlass: 'clear' }));
    await uiPage.waitForSelector('body[data-glass="clear"]');
    assert.notEqual(await glass(), balanced);

    await uiPage.evaluate(() => window.browser.updateSettings({ startupBehavior: 'continue' }));
    await uiPage.evaluate((url) => window.browser.navigate(url), homeUrl);
    await waitForPage(browser, uiPage, homeUrl, 'initial navigation');
    await uiPage.evaluate(() => window.browser.toggleBookmark());
    await uiPage.evaluate((url) => window.browser.navigate(url), pageUrl);
    await uiPage.getByRole('button', { name: 'Page 2', exact: true }).waitFor();

    await electronApp.evaluate(({ webContents }, url) => {
      const page = webContents.getAllWebContents().find((contents) => !contents.isDestroyed() && contents.getURL() === url);
      if (!page) throw new Error('The Mac navigation fixture is unavailable.');
      page.focus();
      page.sendInputEvent({ type: 'keyDown', keyCode: '[', modifiers: ['meta'] });
      page.sendInputEvent({ type: 'keyUp', keyCode: '[', modifiers: ['meta'] });
    }, pageUrl);
    await waitForPage(browser, uiPage, homeUrl, 'Command+[ navigation');

    // Closing the primary window should leave the Mac application running and allow Dock activation.
    const closed = uiPage.waitForEvent('close', { timeout: 8000 });
    await electronApp.evaluate(async ({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((item) => item.webContents.getURL().endsWith('/index.html'));
      await new Promise(resolve => {
        win.once('closed', () => resolve());
        win.close();
      });
    });
    await closed;
    const reopened = electronApp.waitForEvent('window', {
      predicate: (page) => page.waitForURL('**/index.html', { timeout: 3500 }).then(() => true, () => false),
      timeout: 8000,
    });
    await electronApp.evaluate(({ app }) => { app.emit('activate'); app.emit('activate'); });
    const reopenedPage = await reopened;
    reopenedPage.on('pageerror', (error) => browser.logs.rendererErrors.push(error.message));
    await waitForPage(browser, reopenedPage, homeUrl, 'Dock session restore');
    assert.equal(await electronApp.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().filter(win => win.webContents.getURL().endsWith('/index.html')).length), 1);
    assert.deepEqual(browser.logs.rendererErrors, []);
    console.log('Quitting for profile restore');
    await quitMac(browser);
    browser = null;

    // A new process should recover the real profile through the platform key provider.
    console.log('Relaunching with saved profile');
    browser = await launchBrowser({ installedExecutable, userDataDir, logName: 'macos-preview-restart' });
    await waitForPage(browser, browser.uiPage, homeUrl, 'session restore after quitting');
    assert.equal(await browser.uiPage.getAttribute('body', 'data-glass'), 'clear');
    const library = await browser.uiPage.evaluate(() => window.browser.getLibrary());
    assert.equal(library.bookmarks.some((bookmark) => bookmark.url === homeUrl), true);
    const ui = browser.uiPage;
    console.log('Checking download');
    await ui.evaluate(downloadPath => window.browser.updateSettings({ downloadPath, askDownloadLocation: false }), userDataDir);
    await browser.evalInWebView(homeUrl, 'document.location.href = "/download/attachment"');
    await ui.waitForFunction(async () => (await window.browser.getLibrary()).downloads.some(
      item => item.filename === 'fixture-sample.txt' && item.state === 'completed'), null, { timeout: 10000 });
    assert.equal(await fs.readFile(path.join(userDataDir, 'fixture-sample.txt'), 'utf8'), 'Dino Fixture Attachment\n');
    console.log('Opening private window');
    const privateReady = browser.electronApp.waitForEvent('window', {
      predicate: page => page.waitForURL('**/index.html', { timeout: 3500 }).then(() => true, () => false),
      timeout: 10000,
    });
    await ui.evaluate(() => window.browser.newPrivateWindow());
    const privatePage = await privateReady;
    await privatePage.locator('.tab').waitFor();
    assert.equal(await privatePage.evaluate(() => window.browser.isPrivateWindow()), true);
    const secret = homeUrl + '?private=1';
    await privatePage.evaluate(url => window.browser.navigate(url), secret);
    await waitForPage(browser, privatePage, secret, 'private navigation');
    assert.equal(await ui.evaluate(async url => (await window.browser.getLibrary()).history.some(
      entry => entry.url === url), secret), false);
    console.log('Closing private window');
    const privateWindow = await browser.electronApp.browserWindow(privatePage);
    await Promise.all([
      privatePage.waitForEvent('close', { timeout: 8000 }),
      privateWindow.evaluate(win => win.close()),
    ]);
    await privateWindow.dispose();
    await waitForPage(browser, ui, homeUrl, 'regular window after private close');
    assert.equal(await ui.evaluate(() => window.browser.isPrivateWindow()), false);
    const primaryClosed = ui.waitForEvent('close', { timeout: 8000 });
    await browser.electronApp.evaluate(({ BrowserWindow }) => {
      const primary = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('/index.html'));
      primary.close();
    });
    await primaryClosed;
    assert.deepEqual(browser.logs.rendererErrors, []);
    console.log('PASS Mac packaged navigation, Command shortcut, Dock activation, and encrypted profile restore');
  } catch (error) {
    console.error('Packaged smoke test failed', error);
    throw error;
  } finally {
    console.log('Closing browser and fixtures');
    if (browser) await quitMac(browser);
    await fixture.close();
    await fs.rm(userDataDir, { recursive: true, force: true });
  }
}

setTimeout(() => {
  console.error('Mac smoke test stalled');
  process.exit(1);
}, 60000).unref();
run().catch((error) => { console.error(error); process.exitCode = 1; });
