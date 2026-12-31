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
  // Playwright also disconnects its Node inspector so native quit can finish.
  const diagnostic = setTimeout(() => {
    console.error('Waiting for native quit', browser.logs.mainStderr.slice(-8));
  }, 15000);
  try {
    await appHandle.evaluate(({ app }) => {
      for (const event of ['before-quit', 'will-quit', 'quit']) {
        app.on(event, () => console.error('Mac lifecycle', event));
      }
    });
    await appHandle.close();
    assert.equal(await stopped, 0, 'Mac application should quit cleanly');
  } finally {
    clearTimeout(diagnostic);
  }
  console.log('Native quit finished');
}

async function run() {
  assert.equal(process.platform, 'darwin');
  assert.equal(process.arch, 'arm64');
  assert.ok(process.argv[2], 'Pass the executable inside the packaged Dino Browser.app.');
  const installedExecutable = path.resolve(process.argv[2]);
  await fs.access(installedExecutable);
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dino-mac-preview-'));
  const userDataDir = path.join(root, 'profile');
  const downloadDir = path.join(root, 'downloads');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  await fs.mkdir(downloadDir);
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
    const media = await uiPage.context().newCDPSession(uiPage);
    await media.send('Emulation.setEmulatedMedia', { features: [
      { name: 'prefers-reduced-transparency', value: 'no-preference' },
      { name: 'forced-colors', value: 'none' },
    ] });
    await uiPage.waitForSelector('body[data-glass="balanced"]');
    const glass = () => uiPage.locator('.browser-chrome').evaluate(el => {
      const style = window.getComputedStyle(el);
      return [style.backgroundColor, style.getPropertyValue('--glass-fill'), document.body.className];
    });
    const balanced = await glass();
    console.log('Glass', balanced, await uiPage.evaluate(() => [...document.styleSheets].map(s => s.href)));
    assert.equal(balanced[1].trim(), '78%');
    assert.equal(await uiPage.locator('.toolbar').evaluate(el => window.getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');
    await uiPage.evaluate(() => window.browser.updateSettings({ macGlass: 'solid' }));
    await uiPage.waitForSelector('body[data-glass="solid"]');
    assert.notEqual((await glass())[0], balanced[0]);
    await uiPage.evaluate(() => window.browser.updateSettings({ macGlass: 'clear' }));
    await uiPage.waitForSelector('body[data-glass="clear"]');
    assert.equal((await glass())[1].trim(), '60%');
    assert.notEqual((await glass())[0], balanced[0]);
    await media.detach();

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
    await ui.evaluate(downloadPath => window.browser.updateSettings({ downloadPath, askDownloadLocation: false }), downloadDir);
    await browser.evalInWebView(homeUrl, 'document.location.href = "/download/attachment"');
    // Await each IPC response before deciding whether to poll again.
    let download;
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      download = await ui.evaluate(async () => (await window.browser.getLibrary()).downloads.find(
        item => item.filename === 'fixture-sample.txt'));
      if (download?.state === 'completed') break;
      await require('node:timers/promises').setTimeout(150);
    }
    assert.equal(download?.state, 'completed', JSON.stringify(download ?? 'No fixture download recorded'));
    const savedFile = path.join(downloadDir, 'fixture-sample.txt');
    assert.equal(download.savePath, savedFile);
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
    console.log('Completed fixture download', download.savePath, await fs.readdir(downloadDir));
    await fs.access(savedFile, fs.constants.R_OK).catch(async () => {
      // Allow for the final filesystem rename after Chromium reports completion.
      await require('node:timers/promises').setTimeout(500);
    });
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
    assert.equal(await fs.readFile(savedFile, 'utf8'), 'Dino Fixture Attachment\n');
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
    await quitMac(browser);
    browser = null;
    console.log('Testing packaged updater with simulated older version');
    const updateProfile = path.join(userDataDir, 'update-test');
    browser = await launchBrowser({ installedExecutable, userDataDir: updateProfile, logName: 'mac-update' });
    const page = browser.uiPage;
    assert.equal((await page.evaluate(() => window.browser.getAbout())).version,
      require('../../build/macos-preview').extraMetadata.version);
    await browser.electronApp.evaluate(({ app }) => { app.getVersion = () => '2.0.4'; });
    await page.evaluate(() => window.browser.openInternal('settings'));
    await page.locator('.update-status').waitFor({ state: 'attached' });
    const updateWindowReady = browser.electronApp.waitForEvent('window', {
      predicate: async p => { await p.waitForLoadState(); return p.url().endsWith('/index.html'); },
      timeout: 10000,
    });
    await page.evaluate(() => window.browser.newPrivateWindow());
    const updateWindow = await updateWindowReady;
    await updateWindow.locator('#private-badge').waitFor();
    await updateWindow.evaluate(() => window.browser.openInternal('settings'));
    await updateWindow.locator('.update-status').waitFor({ state: 'attached' });
    const result = await updateWindow.evaluate(() => window.browser.checkForUpdates());
    await updateWindow.getByRole('button', { name: 'Open installer' }).waitFor();
    console.log('PASS update check in private Settings reflects installer status');
    assert.equal(result.state, 'installer-ready', result.error);
    await page.getByRole('button', { name: 'Open installer' }).waitFor();
    const repeat = await page.evaluate(() => window.browser.checkForUpdates());
    assert.equal(repeat.state, 'installer-ready', repeat.error);
    assert.equal(repeat.availableVersion, result.availableVersion);
    await page.getByRole('button', { name: 'Open installer' }).waitFor();
    const dmg = path.join(updateProfile, 'MacUpdates', 'Dino-Browser-' + result.availableVersion + '-macOS-arm64-preview.dmg');
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
    await fs.appendFile(dmg, 'tampered');
    await assert.rejects(page.evaluate(() => window.browser.installUpdate()), /Unexpected installer size/);
    assert.equal((await page.evaluate(() => window.browser.getUpdateStatus())).state, 'error');
    await updateWindow.locator('.update-status').filter({ hasText: 'Could not check' }).waitFor({ state: 'attached' });
    console.log('Packaged updater verified a public preview and refused a modified disk image');
    console.log('PASS Mac packaged navigation, Command shortcut, Dock activation, and encrypted profile restore');
  } catch (error) {
    console.error('Packaged smoke test failed', error);
    throw error;
  } finally {
    console.log('Closing browser and fixtures');
    if (browser) await quitMac(browser);
    await fixture.close();
    await fs.rm(root, { recursive: true, force: true });
  }
}

setTimeout(() => {
  console.error('Mac smoke test stalled');
  process.exit(1);
}, 180000).unref();
run().catch((error) => { console.error(error); process.exitCode = 1; });
