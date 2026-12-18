'use strict';

const assert = require('node:assert/strict');
const { launchBrowser } = require('./harness');

async function verifyAboutNavigation(uiPage, nav) {
  const about = nav.getByRole('button', { name: 'About', exact: true });
  await about.click();
  await uiPage.waitForFunction(() => {
    const page = document.getElementById('internal-page');
    const heading = document.querySelector('#settings-section-about-title').getBoundingClientRect();
    const destination = page.getBoundingClientRect().top + parseFloat(window.getComputedStyle(page).scrollPaddingTop);
    return Math.abs(heading.top - destination) < 8;
  }, null, { timeout: 4000 });
  assert.equal(await about.getAttribute('aria-current'), 'true');
  assert.equal(await uiPage.getByRole('button', { name: 'Check for updates' }).isVisible(), true);
}

async function run() {
  const browser = await launchBrowser({ packaged: process.argv.includes('--packaged'), logName: 'settings' });
  const { electronApp, uiPage } = browser;
  const capture = process.argv.includes('--capture');
  try {
    await uiPage.evaluate(() => window.browser.openInternal('settings'));
    const search = uiPage.getByRole('searchbox', { name: 'Search all settings' });
    const nav = uiPage.getByRole('navigation', { name: 'Settings sections' });
    const sound = uiPage.locator('#settings-section-sound');
    await sound.getByRole('heading', { name: 'Equalizer' }).waitFor();
    if (capture) await browser.screenshot('settings-desktop');

    await search.fill('equalizer');
    await sound.getByRole('heading', { name: 'Equalizer' }).waitFor({ timeout: 2500 });
    await search.press('Escape');
    assert.equal(await search.inputValue(), '');
    assert.equal(await nav.getByRole('button', { name: 'Sound', exact: true }).isVisible(), true);

    await search.fill('Bing');
    const engine = uiPage.getByLabel('Default search engine', { exact: true });
    await engine.selectOption('bing');
    await uiPage.waitForFunction(async () => (await window.browser.getLibrary()).settings.searchEngine === 'bing');
    assert.equal(await uiPage.locator('.settings-search-status').textContent(), '1 result');
    if (capture) await browser.screenshot('settings-search');

    await search.fill('no matching setting [*');
    await uiPage.locator('.settings-no-results').waitFor();
    await uiPage.getByRole('button', { name: 'Clear settings search' }).click();
    assert.equal(await search.inputValue(), '');
    assert.equal(await search.evaluate((element) => document.activeElement === element), true);
    assert.equal(await sound.isVisible(), true);

    const appearance = nav.getByRole('button', { name: 'Appearance', exact: true });
    await appearance.click();
    await appearance.press('ArrowDown');
    const gestures = nav.getByRole('button', { name: 'Gestures', exact: true });
    assert.equal(await gestures.getAttribute('aria-current'), 'true');
    assert.equal(await gestures.evaluate((element) => document.activeElement === element), true);
    await uiPage.locator('#settings-section-gestures').getByRole('button', { name: 'Set up gestures…' }).click();
    await uiPage.locator('dialog.gesture-test-dialog[open]').waitFor();
    await uiPage.locator('dialog.gesture-test-dialog').getByRole('button', { name: 'Close', exact: true }).click();
    await uiPage.locator('dialog.gesture-test-dialog').waitFor({ state: 'detached' });

    await uiPage.evaluate(() => window.browser.updateSettings({ reduceMotion: false }));
    await verifyAboutNavigation(uiPage, nav);
    await nav.getByRole('button', { name: 'Get started', exact: true }).click();

    await electronApp.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((candidate) => candidate.webContents.getURL().endsWith('/index.html'));
      if (win.isMaximized()) win.unmaximize();
      win.setSize(720, 600);
    });
    await uiPage.waitForFunction(() => window.innerWidth <= 760);
    await uiPage.evaluate(() => window.browser.updateSettings({ theme: 'daylight', reduceMotion: true }));
    await verifyAboutNavigation(uiPage, nav);
    const layout = await uiPage.evaluate(() => {
      const page = document.getElementById('internal-page');
      const header = document.querySelector('.settings-header').getBoundingClientRect();
      const section = document.querySelector('#settings-section-about').getBoundingClientRect();
      return {
        fits: page.scrollWidth <= page.clientWidth + 1,
        pinned: Math.abs(header.top - page.getBoundingClientRect().top) < 2,
        aboutVisible: section.top >= header.bottom,
      };
    });
    assert.deepEqual(layout, { fits: true, pinned: true, aboutVisible: true });
    if (capture) await browser.screenshot('settings-narrow');

    await uiPage.evaluate(() => window.browser.openInternal('home'));
    await uiPage.evaluate(() => window.browser.soundUpdate({ capsule: 'always' }));
    const panelReady = electronApp.waitForEvent('window', {
      predicate: (page) => page.waitForURL('**/audio/sound-panel.html', { timeout: 2500 }).then(() => true, () => false),
      timeout: 6000,
    });
    await uiPage.locator('#sound-capsule').click();
    const panel = await panelReady;
    await panel.getByRole('button', { name: 'Open Sound settings', exact: true }).click();
    await uiPage.waitForFunction(() => {
      const heading = document.querySelector('#settings-section-sound-title')?.getBoundingClientRect();
      const sidebar = document.querySelector('.settings-sidebar')?.getBoundingClientRect();
      const current = document.querySelector('.settings-nav-link[aria-current="true"]');
      return current?.getAttribute('aria-controls') === 'settings-section-sound'
        && heading?.top >= sidebar?.bottom && heading?.bottom < window.innerHeight;
    }, null, { timeout: 6000 });
    assert.deepEqual(browser.logs.rendererErrors, []);
    console.log('PASS Settings search, saved preferences, keyboard navigation, gestures, narrow layout, and the Sound shortcut');
  } finally {
    await browser.close();
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
