'use strict';

const assert = require('node:assert/strict');
const { launchBrowser } = require('./harness');
const { startFixtureServers } = require('./fixture-server');

const { waitForDocument, swipeBack } = require('../gestures/swipe-fixture');

async function run() {
  const installedExecutable = process.env.DINO_EXE;
  assert.ok(installedExecutable);
  const fixture = await startFixtureServers();
  let browser;
  try {
    browser = await launchBrowser({ installedExecutable, logName: 'linux-features' });
    const { uiPage: ui, electronApp } = browser;
    ui.setDefaultTimeout(10000);
    const first = fixture.httpUrl + '/normal';
    const second = fixture.httpUrl + '/page2';
    for (const url of [first, second]) {
      console.log('Navigating to', url);
      await ui.evaluate(address => window.browser.navigate(address), url);
      await waitForDocument(electronApp, url);
    }
    console.log('Sending horizontal scroll input');
    await swipeBack(electronApp, second);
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
    assert.equal(await sound.getByRole('button', { name: 'Open system sound settings' }).count(), 1);
    console.log('PASS EQ controls, Rock preset and system sound link');
    const privateReady = electronApp.waitForEvent('window', {
      predicate: page => page.waitForURL('**/index.html', { timeout: 4000 }).then(() => true, () => false),
      timeout: 12000,
    });
    await ui.evaluate(() => window.browser.newPrivateWindow());
    const privatePage = await privateReady;
    await privatePage.locator('.tab').waitFor();
    const secret = first + '?private';
    assert.equal(await privatePage.evaluate(() => window.browser.isPrivateWindow()), true);
    await privatePage.evaluate(url => window.browser.navigate(url), secret);
    await waitForDocument(electronApp, secret);
    const win = await electronApp.browserWindow(privatePage);
    await Promise.all([privatePage.waitForEvent('close'), win.evaluate(w => w.close())]);
    await win.dispose();
    const recent = await ui.evaluate(async () => (await window.browser.getLibrary()).history);
    assert.ok(recent.some(entry => entry.url === first));
    assert.ok(!recent.some(entry => entry.url === secret));
    console.log('PASS private page excluded from regular history');
    assert.deepEqual(browser.logs.rendererErrors, []);
  } catch (error) {
    console.error('Linux feature test failed', error, browser?.logs.mainStderr.slice(-6));
    throw error;
  } finally {
    await browser?.close();
    await fixture.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
