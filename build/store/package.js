'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');
const { version } = require('../../package.json');

process.chdir(path.resolve(__dirname, '../..'));
const out = path.resolve(config.directories.output);
const test = process.argv.includes('--test');
const env = process.env;
const identity = test ? 'DinoBrowser.LocalValidationOnly' : env.DINO_STORE_IDENTITY;
const publisher = test ? 'CN=DinoBrowserLocalTest' : env.DINO_STORE_PUBLISHER;
const publisherName = test ? 'Local validation only' : env.DINO_STORE_PUBLISHER_NAME;
const title = test ? 'Dino Browser Test' : env.DINO_STORE_DISPLAY_NAME;
if (!identity || !publisher || !publisherName?.trim() || !title?.trim()) {
  throw new Error('Missing Partner Center values. See build/store/README.md or use --test for a local package.');
}
if (!/^[a-zA-Z0-9.-]{3,50}$/.test(identity) || !publisher.startsWith('CN=')) {
  throw new Error('Check the Partner Center identity and Publisher distinguished name.');
}
const preview = config.electronVersion.includes('-');
if (!test && preview && !process.argv.includes('--preview')) {
  throw new Error('This runtime is a prerelease. Use --preview for a preview build or validate a stable runtime.');
}
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Expected a numeric Windows version.');
const makeAppx = env.MAKEAPPX_EXE || path.resolve('dist/store-tools/sdk/bin/10.0.26100.0/x64/makeappx.exe');
// eslint-disable-next-line security/detect-non-literal-fs-filename -- Windows SDK utility selected by the local build operator.
if (!fs.existsSync(makeAppx)) throw new Error('Set MAKEAPPX_EXE to the x64 Windows SDK MakeAppx.exe path.');
const xml = value => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const manifest = `<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
  xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
  xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
  IgnorableNamespaces="uap rescap">
  <Identity Name="${xml(identity)}" Publisher="${xml(publisher)}" Version="${version}.0" ProcessorArchitecture="x64" />
  <Properties>
    <DisplayName>${xml(title)}</DisplayName>
    <PublisherDisplayName>${xml(publisherName)}</PublisherDisplayName>
    <Logo>StoreAssets\\Dino50.png</Logo>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.19041.0" MaxVersionTested="10.0.26100.0" />
  </Dependencies>
  <Resources><Resource Language="en-US" /></Resources>
  <Applications>
    <Application Id="DinoBrowser" Executable="Dino Browser.exe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="${xml(title)}" Description="Web browser with privacy controls and a customizable start page"
        BackgroundColor="transparent" Square44x44Logo="StoreAssets\\Dino44.png" Square150x150Logo="StoreAssets\\Dino150.png" />
      <Extensions>
        <uap:Extension Category="windows.protocol"><uap:Protocol Name="http" /></uap:Extension>
        <uap:Extension Category="windows.protocol"><uap:Protocol Name="https" /></uap:Extension>
      </Extensions>
    </Application>
  </Applications>
  <Capabilities><rescap:Capability Name="runFullTrust" /></Capabilities>
</Package>`;

const run = (exe, args) => execFileSync(exe, args, { stdio: 'inherit', windowsHide: true });
process.env.CSC_IDENTITY_AUTO_DISCOVERY = 'false';
run(process.execPath, [require.resolve('electron-builder/cli.js'), '--config', 'build/store/config.js', '--win', 'dir', '--x64', '--publish', 'never']);
const stage = path.join(out, 'win-unpacked');
// eslint-disable-next-line security/detect-non-literal-fs-filename -- Fixed resources path under the build output.
if (fs.existsSync(path.join(stage, 'resources', 'app-update.yml'))) throw new Error('Unexpected external updater configuration.');
const assets = path.join(stage, 'StoreAssets');
// eslint-disable-next-line security/detect-non-literal-fs-filename -- Fixed StoreAssets directory under the build output.
fs.mkdirSync(assets, { recursive: true });
run('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', path.resolve('build/store/assets.ps1'), '-Destination', assets]);
// eslint-disable-next-line security/detect-non-literal-fs-filename -- Fixed listing directory under the build output.
fs.mkdirSync(path.join(out, 'listing'), { recursive: true });
fs.copyFileSync(path.join(assets, 'Dino300.png'), path.join(out, 'listing', 'Dino300.png'));
// eslint-disable-next-line security/detect-non-literal-fs-filename -- Fixed manifest path under the build output.
fs.writeFileSync(path.join(stage, 'AppxManifest.xml'), manifest, 'utf8');
const file = path.join(out, `Dino-Browser-${version}-x64${test ? '-TEST-ONLY' : preview ? '-PREVIEW' : ''}.msix`);
run(makeAppx, ['pack', '/d', stage, '/p', file, '/o']);
console.log('Unsigned MSIX', file);
const unpacked = fs.mkdtempSync(path.join(out, 'verify-'));
run(makeAppx, ['unpack', '/p', file, '/d', unpacked, '/o']);
process.env.DINO_STORE_PAYLOAD = unpacked;
run(process.execPath, ['test/e2e/store.js']);
