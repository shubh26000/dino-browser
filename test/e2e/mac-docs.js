const { launchBrowser } = require('./harness');
const assert = require('node:assert/strict');
async function run() {
  const { uiPage: p, electronApp } = await launchBrowser({ installedExecutable: process.argv[2] });
  p.setDefaultTimeout(12000);
  const media = await p.context().newCDPSession(p);
  await media.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await media.send('Emulation.setEmulatedMedia', {features: [{name:'prefers-reduced-transparency',value:'no-preference'}]});
  const shot = async name => {
    await p.waitForTimeout(1200);
    await p.screenshot({path:'captures/macos-'+name+'.png'});
    console.log('Captured',name);
  };
  assert.equal((await p.evaluate(()=>window.browser.getAbout())).version, '2.0.6');
  await p.evaluate(()=>window.browser.updateSettings({macGlass:'clear', theme:'night', autoUpdateApp:false}));
  await p.evaluate(()=>window.browser.updateStartPage({wallpaper:'alpine-lake',wallpaperPath:null}));
  await p.waitForSelector('body[data-glass="clear"]');
  assert.equal(await p.locator('.browser-chrome').evaluate(el=>window.getComputedStyle(el).getPropertyValue('--glass-fill').trim()),'60%');
  await p.locator('.start-clock').first().click({force:true,timeout:1500}).catch(()=>{});
  await shot('start-page');
  await p.evaluate(()=>window.browser.openInternal('settings'));
  await p.locator('.settings-nav-link[aria-controls="settings-section-appearance"]').click();
  await p.mouse.move(1,1);
  await shot('settings');
  await p.getByLabel('Liquid Glass', {exact:true}).evaluate(el=>el.scrollIntoView({block:'center'}));
  await shot('glass');
  await p.locator('.settings-nav-link[aria-controls="settings-section-sound"]').click();
  const preset=p.locator('#settings-section-sound select').filter({has:p.locator('option[value="rock"]')}).first();
  await preset.selectOption('rock');
  await p.mouse.move(1,1);
  await p.waitForTimeout(4200);
  await shot('equalizer');
  await electronApp.evaluate(({app})=>app.quit());
}
run().then(()=>process.exit(0)).catch(e=>{console.error(e);process.exit(1);});
