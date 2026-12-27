const assert = require('node:assert/strict');
const { launchBrowser } = require('./harness');

async function run() {
  const app = await launchBrowser({ installedExecutable: process.env.DINO_EXE, packaged: process.argv.includes('--packaged'), logName: 'security-tools' });
  const ui = app.uiPage;
  ui.setDefaultTimeout(12000);
  try {
    await ui.evaluate(() => window.browser.openInternal('shields'));
    await ui.getByText('Security checkup', { exact: true }).click();
    await ui.getByText(/offline threat domains/).waitFor();
    const getVault = async () => {
      const started = app.electronApp.waitForEvent('window', { timeout: 10000, predicate: p => p.url().includes('vault.dino.invalid') });
      await ui.getByRole('button', { name: 'Open Vault' }).click();
      const page = await started;
      page.setDefaultTimeout(10000);
      return page;
    };
    const pass = 'local test secret only';
    const vault = await getVault();
    await vault.fill('#secret', pass);
    await vault.fill('#confirm', pass);
    await vault.click('#unlock');
    await vault.fill('#notes', 'private fixture');
    await vault.click('#save');
    await vault.getByText('Saved on this device.').waitFor();
    const data = await vault.evaluate(() => window.localStorage.getItem('dino.vault.v1'));
    assert.ok(data.startsWith('DINO1.') && !data.includes('private fixture'));
    await vault.click('#lock');
    assert.equal(await vault.inputValue('#notes'), '');
    await vault.fill('#secret', 'wrong test secret');
    await vault.click('#unlock');
    await vault.getByText(/Could not open/).waitFor();
    await vault.close();
    const again = await getVault();
    await again.fill('#secret', pass);
    await again.click('#unlock');
    await again.locator('#notes').waitFor();
    assert.equal(await again.inputValue('#notes'), 'private fixture');
    await again.close();
    await ui.getByRole('button', { name: 'Protected window' }).click();
    await ui.waitForTimeout(500);
    const opened = await app.electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter(w => w.isVisible()).length);
    assert.ok(opened >= 2);
    console.log('PASS security checkup, encrypted vault, lock, wrong password, reopen, protected session');
  } finally { await app.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
