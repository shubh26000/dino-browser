'use strict';

const assert = require('node:assert/strict');
const { launchBrowser } = require('./harness');
const { startFixtureServers } = require('./fixture-server');

const { waitForDocument, swipeBack } = require('../gestures/swipe-fixture');

async function run() {
  const installedExecutable = process.env.DINO_TEST_EXE;
  assert.ok(installedExecutable);
  const fixture = await startFixtureServers();
  let browser;
  try {
    browser = await launchBrowser({ installedExecutable, logName: 'mac-features' });
    const { uiPage: ui, electronApp } = browser;
    ui.setDefaultTimeout(10000);
    const first = fixture.httpUrl + '/normal';
    const second = fixture.httpUrl + '/page2';
    for (const url of [first, second]) {
      console.log('Navigating to', url);
      await ui.evaluate(address => window.browser.navigate(address), url);
      await waitForDocument(electronApp, url);
    }
    // Electron delivers a wheel burst only to a focused window. A hosted Mac
    // may still be handing off focus from the preceding packaged app test.
    const targetId = await waitForDocument(electronApp, second);
    const owner = await electronApp.browserWindow(ui);
    await electronApp.evaluate(({ app }) => app.focus({ steal: true }));
    await owner.evaluate(win => { win.show(); win.focus(); });
    await electronApp.evaluate(({ webContents }, id) => webContents.fromId(id).focus(), targetId);
    await ui.waitForFunction(url => document.querySelector('#address').value === url, second);
    const deadline = Date.now() + 5000;
    while (!await electronApp.evaluate(({ webContents }, id) => {
      const web = webContents.fromId(id);
      return web.isFocused() && web.navigationHistory.canGoBack();
    }, targetId)) {
      if (Date.now() >= deadline) throw new Error('The second fixture page never acquired focus and back history');
      await ui.waitForTimeout(50);
    }
    // The controller deliberately ignores input for 120 ms after a switch
    // and 160 ms after a resize. Send one gesture outside both windows.
    await ui.waitForTimeout(200);
    console.log('Sending horizontal scroll input');
    const samples = await swipeBack(electronApp, second);
    console.log('Wheel delivery from fixture', JSON.stringify(samples));
    await waitForDocument(electronApp, first);
    await ui.waitForFunction(url => document.querySelector('#address').value === url, first);
    console.log('PASS precise horizontal wheel back gesture');
    await ui.evaluate(url => window.browser.newTab(url), fixture.httpUrl + '/shields-page');
    await ui.waitForFunction(() => Number(document.querySelector('#shields-count').textContent) >= 2);
    console.log('PASS Shields blocked ad and tracker fixture requests');
    await ui.evaluate(() => window.browser.openInternal('settings'));
    const navigation = ui.getByRole('navigation', { name: 'Settings sections' });
    await navigation.getByRole('button', { name: 'Sound', exact: true }).click();
    const sound = ui.locator('#settings-section-sound');
    const toggle = sound.getByRole('checkbox', { name: 'Enable EQ' });
    await toggle.check();
    const preset = sound.locator('.sound-actions select').first();
    await preset.selectOption({ label: 'Rock' });
    await ui.waitForFunction(() => document.querySelector('#settings-section-sound .sound-actions select').value === 'rock');
    assert.equal(await toggle.isChecked(), true);
    await sound.getByText('Spatial and output', { exact: true }).click();
    assert.equal(await sound.getByRole('button', { name: 'Open Mac Sound settings' }).count(), 1);
    console.log('PASS EQ controls, Rock preset and system sound link');
    assert.deepEqual(browser.logs.rendererErrors, []);
  } catch (error) {
    console.error('Mac feature test failed', error, browser?.logs.mainStderr.slice(-6));
    if (browser) {
      console.error('Fixture tabs', await browser.getWebViewUrls());
      console.error('Toolbar', await browser.uiPage.evaluate(() => ({
        address: document.querySelector('#address')?.value,
        focus: document.activeElement?.id,
      })));
    }
    throw error;
  } finally {
    await browser?.close();
    await fixture.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
