'use strict';

const assert = require('node:assert/strict');
const { launchBrowser } = require('./harness');
const { startFixtureServers } = require('./fixture-server');

const REQUEST = `navigator.mediaDevices.getUserMedia({ audio: true }).then((stream) => {
  stream.getTracks().forEach((track) => track.stop());
  return 'allowed';
}, (error) => error.name)`;

async function run() {
  const fixture = await startFixtureServers();
  let browser;
  try {
    browser = await launchBrowser({
      packaged: process.argv.includes('--packaged'),
      extraArgs: ['--use-fake-device-for-media-stream'],
      logName: 'media-permissions',
    });
    const { electronApp, uiPage } = browser;
    await electronApp.evaluate(({ dialog }) => {
      globalThis.dinoMediaTest = { prompts: [], response: 1 };
      const original = dialog.showMessageBox;
      dialog.showMessageBox = (owner, options) => {
        if (options.title !== 'Dino Browser · Site permission') return original(owner, options);
        globalThis.dinoMediaTest.prompts.push({ message: options.message, buttons: options.buttons, defaultId: options.defaultId });
        return Promise.resolve({ response: globalThis.dinoMediaTest.response });
      };
    });
    const requestOn = (address) => browser.evalInWebView(address, REQUEST);
    const prompts = () => electronApp.evaluate(() => globalThis.dinoMediaTest.prompts);
    const address = `${fixture.httpUrl}/normal`;
    await uiPage.evaluate((url) => window.browser.navigate(url), address);
    await uiPage.getByRole('button', { name: 'Fixture Normal', exact: true }).waitFor();
    assert.equal(await requestOn(address), 'allowed');
    assert.deepEqual(await prompts(), [{
      message: `Allow ${fixture.httpUrl} to use your microphone?`,
      buttons: ['Block', 'Allow once'],
      defaultId: 0,
    }]);
    assert.equal(await requestOn(address), 'allowed');
    assert.equal((await prompts()).length, 1);

    // A background tab cannot open a prompt while another page owns browser focus.
    const other = `${fixture.httpUrl}/page2`;
    await uiPage.evaluate((url) => window.browser.newTab(url), other);
    await uiPage.getByRole('button', { name: 'Page 2', exact: true }).waitFor();
    assert.equal(await requestOn(address), 'NotAllowedError');
    assert.equal((await prompts()).length, 1);
    await electronApp.evaluate(() => { globalThis.dinoMediaTest.response = 0; });
    assert.equal(await requestOn(other), 'NotAllowedError');
    assert.equal(await requestOn(other), 'NotAllowedError');
    assert.equal((await prompts()).length, 2);

    // A full reload ends the document's previous denial.
    await electronApp.evaluate(() => { globalThis.dinoMediaTest.response = 1; });
    await uiPage.getByRole('button', { name: 'Reload page', exact: true }).click();
    await uiPage.getByRole('button', { name: 'Page 2', exact: true }).waitFor();
    assert.equal(await requestOn(other), 'allowed');
    assert.equal((await prompts()).length, 3);
    console.log('PASS Chromium media prompts, default Block, same-document reuse, and navigation reset');
  } finally {
    await browser?.close();
    await fixture.close();
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
