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
    const linkWindow = app.electronApp.waitForEvent('window', { predicate: p => p.url().includes('review.dino.invalid') });
    await ui.getByRole('button', { name: 'Review QR or link' }).click();
    const review = await linkWindow;
    await review.fill('#link', 'https://google.com@other.example/test');
    await review.click('#check');
    assert.equal(await review.textContent('#host'), 'other.example');
    await review.getByText(/embedded credentials/).waitFor();
    // Synthetic QR encodes only https://review.example/hello.
    const qr = ["1111111001110110001111111", "1000001000011000001000001", "1011101001110011001011101", "1011101010111101001011101", "1011101010101100101011101", "1000001001100010101000001", "1111111010101010101111111", "0000000001010010100000000", "1100011101111111000011000", "0001010110110001000111110", "0000001011001001011011011", "0100100100100001111001001", "0101001001101000101000001", "1100100101110101010100010", "1000111110101011111111011", "1000110000100011000101101", "1011001010111111111110100", "0000000011110001100010000", "1111111010010100101010001", "1000001010000011100010001", "1011101000101101111110110", "1011101001110111111000011", "1011101001001110000001101", "1000001011001010100110001", "1111111010001000101001001"];
    await review.evaluate(async rows => {
      const canvas = document.createElement('canvas');
      canvas.height = canvas.width = (rows.length + 8) * 8;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#000';
      rows.forEach((row, y) => Array.from(row).forEach((bit, x) => {
        if (bit === '1') ctx.fillRect((x + 4) * 8, (y + 4) * 8, 8, 8);
      }));
      const input = document.getElementById('photo');
      const transfer = new window.DataTransfer();
      const png = await new Promise(resolve => canvas.toBlob(resolve));
      transfer.items.add(new window.File([png], 'fixture.png', { type: 'image/png' }));
      input.files = transfer.files;
      input.dispatchEvent(new Event('change'));
    }, qr);
    await review.getByText('review.example', { exact: true }).waitFor({ timeout: 5000 });
    assert.equal(await review.inputValue('#link'), 'https://review.example/hello');
    await review.close();
    const privateReady = app.electronApp.waitForEvent('window', {
      timeout: 15000, predicate: page => page.url().endsWith('/index.html'),
    });
    await ui.getByRole('button', { name: 'Protected window' }).click();
    const privateUi = await privateReady;
    privateUi.setDefaultTimeout(12000);
    await privateUi.locator('#private-badge').waitFor();
    const gateFor = mode => app.electronApp.waitForEvent('window', {
      timeout: 10000, predicate: p => p.url().includes('lock.html?mode=' + mode),
    });
    const [setup] = await Promise.all([gateFor('setup'), privateUi.click('#private-badge')]);
    await setup.fill('#secret', pass);
    await setup.fill('#confirm', pass);
    const [locked] = await Promise.all([gateFor('resume'), setup.click('#action')]);
    await locked.fill('#secret', 'wrong passphrase');
    await locked.click('#action');
    await locked.getByText(/Try your passphrase/).waitFor({ timeout: 5000 });
    await locked.fill('#secret', pass);
    await Promise.all([locked.waitForEvent('close'), locked.click('#action')]);
    // Private windows keep background processing active. Check the native window,
    // since Chromium document visibility can differ from OS window visibility.
    const owner = await app.electronApp.browserWindow(privateUi);
    assert.equal(await owner.evaluate(win => win.isVisible()), true);
    const autoLocked = gateFor('resume');
    await app.electronApp.evaluate(({ powerMonitor }) => { powerMonitor.emit('lock-screen'); });
    const gate = await autoLocked;
    await gate.locator('#secret').waitFor();
    assert.equal(await owner.evaluate(win => win.isVisible()), false);
    await Promise.all([privateUi.waitForEvent('close', { timeout: 8000 }), gate.close()]);
    console.log('PASS security checkup, encrypted vault, lock, wrong password, reopen, QR review, protected session, private lock');
  } finally { await app.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
