const assert = require('node:assert/strict');
const { startFixtureServers } = require('./fixture-server');
const { launchBrowser } = require('./harness');

async function countListeners(session) {
  const { result } = await session.send('Runtime.evaluate', { expression: 'document.querySelector("#internal-page")' });
  try {
    const { listeners } = await session.send('DOMDebugger.getEventListeners', { objectId: result.objectId });
    return listeners.filter(({ type }) => type === 'scroll' || type === 'wheel').length;
  } finally {
    await session.send('Runtime.releaseObject', { objectId: result.objectId });
  }
}

async function run() {
  const fixture = await startFixtureServers();
  let browser;
  try {
    browser = await launchBrowser({ packaged: process.argv.includes('--packaged'), logName: 'renderer-lifecycle' });
    const { uiPage } = browser;
    const cdp = await uiPage.context().newCDPSession(uiPage);
    try {
      const baseline = await countListeners(cdp);
      const observations = [];
      for (let attempt = 0; attempt < 3; attempt += 1) {
        await uiPage.evaluate(() => window.browser.openInternal('settings'));
        await uiPage.locator('.settings-nav').waitFor();
        observations.push(await countListeners(cdp));
        await uiPage.locator('.tab.active .tab-close').click();
        await uiPage.locator('#start-page').waitFor();
        observations.push(await countListeners(cdp));
      }

      const url = `${fixture.httpUrl}/slow-headers?ms=5000`;
      await uiPage.evaluate((address) => { void window.browser.navigate(address); }, url);
      await uiPage.getByRole('button', { name: 'Stop loading' }).waitFor();
      let spinnerVisible = true;
      try {
        await uiPage.locator('.tab.active .tab-loading-spinner').waitFor({ state: 'visible', timeout: 1200 });
      } catch {
        spinnerVisible = false;
      }
      await uiPage.getByRole('button', { name: 'Stop loading' }).click();
      await uiPage.locator('.tab.active .tab-loading-spinner').waitFor({ state: 'hidden' });
      console.log(JSON.stringify({ baseline, observations, spinnerVisible }));
      assert.deepEqual(observations, [baseline + 1, baseline, baseline + 1, baseline, baseline + 1, baseline]);
      assert.equal(spinnerVisible, true, 'A slow page should display its delayed tab loading indicator');
    } finally {
      await cdp.detach();
    }
  } finally {
    await browser?.close();
    await fixture.close();
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
