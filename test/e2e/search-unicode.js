const assert = require('node:assert/strict');
const { launchBrowser } = require('./harness');

async function run() {
  const app = await launchBrowser({
    packaged: process.argv.includes('--packaged'),
    logName: 'search-unicode',
    extraArgs: ['--host-resolver-rules=MAP www.google.com ~NOTFOUND'],
  });
  try {
    const text = 'find ' + String.fromCharCode(0xd83d);
    await app.uiPage.evaluate((value) => window.browser.navigate(value), text);
    const expected = 'https://www.google.com/search?q=find%20%EF%BF%BD';
    await app.uiPage.waitForFunction((url) => document.querySelector('#address').value === url, expected);
    assert.equal(await app.uiPage.locator('#address').inputValue(), expected);
  } finally {
    await app.close();
  }
}

run().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
