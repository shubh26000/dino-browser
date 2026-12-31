'use strict';

const { build, version } = require('../package.json');
const team = require('./mac-notary').signingOptions(process.env)?.team;

module.exports = {
  appId: build.appId,
  productName: build.productName,
  files: [...build.files, 'mac-update.js', 'mac-keychain.js'],
  forceCodeSigning: Boolean(team),
  extraMetadata: { version },
  directories: { output: 'dist/mac-preview' },
  publish: null,
  beforePack: ({ arch }) => {
    if (arch !== require('electron-builder').Arch.arm64) throw new Error('Only Apple Silicon is supported.');
  },
  mac: {
    category: 'public.app-category.productivity',
    target: 'dir',
    icon: 'assets/browser-icon.png',
    identity: team || '-',
    hardenedRuntime: Boolean(team),
    // package-mac.sh submits the tested app and final DMG separately.
    notarize: false,
    extendInfo: {
      NSCameraUsageDescription: 'Dino uses your camera when you allow a website to request it.',
      NSMicrophoneUsageDescription: 'Dino uses your microphone when you allow a website to request it.',
    },
  },
};
