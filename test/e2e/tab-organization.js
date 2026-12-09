'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { launchBrowser } = require('./harness');
const { startFixtureServers } = require('./fixture-server');

async function selectTabMenu(browser, tab, labels) {
  await browser.electronApp.evaluate(({ Menu }, labels) => {
    const original = Menu.buildFromTemplate;
    Menu.buildFromTemplate = (template) => {
      if (!template.some((entry) => entry.label === 'Pin tab' || entry.label === 'Unpin tab')) {
        return original.call(Menu, template);
      }
      Menu.buildFromTemplate = original;
      let found = { submenu: template };
      for (const label of labels) found = found.submenu.find((entry) => entry.label === label);
      return { popup: () => found.click() };
    };
  }, labels);
  await tab.click({ button: 'right' });
}

async function run() {
  const fixture = await startFixtureServers();
  const profileDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dino-tabs-'));
  const packaged = process.argv.includes('--packaged');
  let browser;
  try {
    browser = await launchBrowser({ packaged, userDataDir: profileDir, logName: 'tab-organization' });
    const { uiPage } = browser;
    await uiPage.evaluate(() => window.browser.updateSettings({ startupBehavior: 'home', autoUpdateApp: false }));
    const first = uiPage.getByRole('button', { name: 'Fixture Normal', exact: true });
    const second = uiPage.getByRole('button', { name: 'Page 2', exact: true });
    const third = uiPage.getByRole('button', { name: 'Popup Child', exact: true });
    await uiPage.evaluate((base) => window.browser.navigate(`${base}/normal`), fixture.httpUrl);
    await first.waitFor();
    await selectTabMenu(browser, first, ['Pin tab']);
    await uiPage.locator('#tabs .tab').first().getByRole('button', { name: 'Fixture Normal (pinned)' }).waitFor();
    await uiPage.evaluate((base) => window.browser.newTab(`${base}/page2`), fixture.httpUrl);
    await second.waitFor();
    await selectTabMenu(browser, second, ['Add tab to group', 'New group']);
    const group = uiPage.getByRole('button', { name: /^Group 1,/ });
    await group.waitFor();
    await uiPage.evaluate((base) => window.browser.newTab(`${base}/popup-child`), fixture.httpUrl);
    await third.waitFor();
    await selectTabMenu(browser, third, ['Add tab to group', 'Group 1']);
    await uiPage.getByRole('button', { name: 'Group 1, 2 tabs' }).click({ button: 'right' });
    const rename = uiPage.getByRole('dialog', { name: 'Rename tab group' });
    await rename.getByLabel('Group name').fill('Work research');
    await rename.getByRole('button', { name: 'Save' }).click();
    const work = uiPage.getByRole('button', { name: 'Work research, 2 tabs' });
    await work.click();
    await uiPage.waitForFunction(() => document.querySelector('.tab-group-button')?.getAttribute('aria-expanded') === 'false');
    assert.equal(await second.count(), 0);
    assert.equal(await third.count(), 0);

    const closing = browser.electronApp.waitForEvent('close');
    await uiPage.evaluate(() => { void window.browser.closeWindow(); }).catch((error) => {
      if (!uiPage.isClosed()) throw error;
    });
    await closing;
    await browser.close();
    browser = await launchBrowser({ packaged, userDataDir: profileDir, logName: 'tab-organization-reopen' });
    const reopened = browser.uiPage;
    await reopened.locator('#tabs .tab').first().getByRole('button', { name: 'Fixture Normal (pinned)' }).waitFor();
    const savedGroup = reopened.getByRole('button', { name: 'Work research, 2 tabs' });
    assert.equal(await savedGroup.getAttribute('aria-expanded'), 'false');
    assert.equal(await reopened.locator('#tabs .tab.active .tab-title').getAttribute('aria-label'), 'New tab');
    await savedGroup.click();
    await reopened.getByRole('button', { name: 'Page 2', exact: true }).waitFor();
    await reopened.getByRole('button', { name: 'Popup Child', exact: true }).waitFor();
    assert.deepEqual(browser.logs.rendererErrors, []);
    console.log('PASS pinned tabs, named groups, collapse and restore');
  } finally {
    await browser?.close();
    await fixture.close();
    await fs.rm(profileDir, { recursive: true, force: true });
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
