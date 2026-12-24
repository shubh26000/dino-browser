const assert = require('node:assert/strict');
const { launchBrowser } = require('./harness');
const { photos } = require('../../assets/wallpapers/catalog');

async function main() {
  if (process.platform !== 'win32') return;
  const app = await launchBrowser({
    installedExecutable: process.env.DINO_TEST_EXE || null,
    logName: 'windows-new-tab',
  });
  const ui = app.uiPage;
  ui.setDefaultTimeout(10000);
  const active = () => ui.locator('.tab.active').getAttribute('data-tab-id');
  async function settled() {
    await ui.waitForFunction(() => {
      const root = document.querySelector('#start-page');
      const layers = document.querySelectorAll('.start-wallpaper-layer');
      return layers.length === 1 && layers[0].dataset.wallpaper === root.dataset.wallpaper
        && layers[0].querySelector('img.is-loaded') && !layers[0].hidden;
    });
    return ui.locator('#start-page').getAttribute('data-wallpaper');
  }
  try {
    await ui.waitForSelector('[data-start-key="rotateWallpapers"]:checked', { state: 'attached' });
    const first = await settled();
    const firstTab = await active();
    await ui.fill('.home-search-input', 'unsent');
    const seen = new Set([first]);
    for (let i = 1; i < photos.length; i += 1) {
      const before = await active();
      await ui.click('#new-tab');
      await ui.waitForFunction((id) => document.querySelector('.tab.active').dataset.tabId !== id, before);
      assert.equal(await ui.inputValue('.home-search-input'), '');
      seen.add(await settled());
    }
    assert.equal(seen.size, photos.length);
    await ui.evaluate((id) => window.browser.switchTab(id), firstTab);
    await ui.waitForFunction((id) => document.querySelector('.tab.active').dataset.tabId === id, firstTab);
    assert.equal(await settled(), first);
    await ui.click('.start-customize-button');
    await ui.click('[data-start-wallpaper="alpine-lake"]');
    await ui.waitForFunction(() => !document.querySelector('[data-start-key="rotateWallpapers"]').checked);
    await ui.evaluate(() => window.browser.newTab());
    await ui.waitForSelector('#customize-drawer', { state: 'hidden' });
    assert.equal(await settled(), 'alpine-lake');
    await ui.click('.start-customize-button');
    await ui.click('[data-start-key="rotateWallpapers"]');
    await ui.waitForFunction(() => document.querySelector('[data-start-key="rotateWallpapers"]').checked);
    await ui.evaluate(async () => {
      for (let i = 0; i < 5; i += 1) await window.browser.newTab();
    });
    const previous = await settled();
    await ui.evaluate(() => window.browser.updateSettings({ reduceMotion: true }));
    await ui.waitForSelector('body.reduce-motion');
    await ui.click('#new-tab');
    await ui.waitForFunction((photo) => document.querySelector('#start-page').dataset.wallpaper !== photo, previous);
    await settled();
    assert.equal(await ui.locator('.tab-glint, .start-entrance-item').count(), 0);
    assert.deepEqual(app.logs.rendererErrors, []);
    console.log('PASS Windows photo rotation, switching, pinning, rapid creation and reduced motion');
  } finally {
    await app.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
