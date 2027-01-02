'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs/promises');
const { launchBrowser } = require('./harness');

async function verify() {
  const root = process.env.RUNNER_TEMP;
  const userDataDir = path.join(root, 'upgrade-profile');
  const exe = 'Dino Browser.app/Contents/MacOS/Dino Browser';
  const start = folder => launchBrowser({ installedExecutable: path.join(root, folder, exe), userDataDir });
  const old = await start('old');
  assert.equal(await old.electronApp.evaluate(({ app }) => app.getName()), 'dino-browser');
  let encrypted, mount;
  // DiskImageMounter can take several seconds after the button returns.
  const mountedVolume = () => {
    const images = execFileSync('hdiutil', ['info', '-plist']);
    return execFileSync('python3', ['-c', `
import os, plistlib, sys
for image in plistlib.loads(sys.stdin.buffer.read())['images']:
    if os.path.realpath(image.get('image-path', '')) == os.path.realpath(sys.argv[1]):
        for entity in image.get('system-entities', []):
            if entity.get('mount-point'):
                print(entity['mount-point'])
                sys.exit(0)
`, dmg], { input: images, encoding: 'utf8' }).trim();
  };
  const dmg = path.join(root, 'Dino-Browser-2.0.19-macOS-arm64-preview.dmg');
  try {
    const ui = old.uiPage;
    assert.equal((await ui.evaluate(() => window.browser.getAbout())).version, '2.0.18');
    encrypted = await old.electronApp.evaluate(async ({ safeStorage }) =>
      (await safeStorage.encryptStringAsync('Dino migration fixture')).toString('base64'));
    await ui.evaluate(() => window.browser.updateSettings({ macGlass: 'clear' }));
    await ui.evaluate(() => window.browser.updateStartPage({ wallpaper: 'alpine-lake', notes: 'Mac upgrade fixture' }));
    await ui.evaluate(() => window.browser.updateStartPage({
      shortcuts: [{ id: 'fixture', title: 'Saved link', url: 'https://example.org/' }],
    }));
    execFileSync('hdiutil', ['verify', dmg]);
    execFileSync('hdiutil', ['attach', '-nobrowse', '-readonly', dmg]);
    for (let attempt = 0; attempt < 60 && !mount; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 1000));
      mount = mountedVolume();
    }
    assert.ok(mount?.startsWith('/Volumes/'), 'Open installer must mount the verified image');
    console.log('Candidate DMG mounted for migration test');
  } finally {
    await old.electronApp.close();
  }
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  await fs.rename(path.join(root, 'old/Dino Browser.app'), path.join(root, 'previous.app'));
  try {
    execFileSync('ditto', [path.join(mount, 'Dino Browser.app'), path.join(root, 'old/Dino Browser.app')]);
  } finally {
    execFileSync('hdiutil', ['detach', mount]);
  }
  console.log('Reopening at original application path');
  const identity = folder => execFileSync('codesign', ['-d', '-r-', path.join(root, folder, 'Dino Browser.app')], { encoding: 'utf8' });
  assert.equal(identity('old'), identity('reference'), 'Installed image must match the reference app');
  const next = await start('old');
  try {
    assert.equal((await next.uiPage.evaluate(() => window.browser.getAbout())).version, '2.0.19');
    const decrypted = await next.electronApp.evaluate(({ safeStorage }, data) =>
      safeStorage.decryptStringAsync(Buffer.from(data, 'base64')), encrypted);
    assert.equal(typeof decrypted === 'string' ? decrypted : decrypted.result, 'Dino migration fixture');
    const { settings, startPage } = await next.uiPage.evaluate(() => window.browser.getLibrary());
    assert.equal(settings.macGlass, 'clear');
    assert.equal(startPage.wallpaper, 'alpine-lake');
    assert.equal(startPage.rotateWallpapers, false);
    assert.equal(startPage.notes, 'Mac upgrade fixture');
    assert.deepEqual(startPage.shortcuts, [{ id: 'fixture', title: 'Saved link', url: 'https://example.org/' }]);
    console.log('PASS encrypted data, Liquid Glass, pinned wallpaper, shortcuts and Quick Notes');
    console.log('Candidate 2.0.19 launched and retained 2.0.18 preferences');
  } finally {
    await next.electronApp.close();
  }
}
setTimeout(() => process.exit(1), 240000).unref();
verify().catch(error => { console.error(error); process.exit(1); });
