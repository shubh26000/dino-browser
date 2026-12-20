'use strict';

const { build } = require('../package.json');
const team = process.env.DINO_MAC_TEAM_ID;
if (team && !/^[A-Z0-9]{10}$/.test(team)) throw new Error('Invalid Apple Developer Team ID');

module.exports = {
  appId: build.appId,
  productName: build.productName,
  files: [...build.files, 'mac-update.js', 'mac-keychain.js'],
  forceCodeSigning: Boolean(team),
  extraMetadata: { version: '2.0.7' },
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
    notarize: false,
    extendInfo: {
      NSCameraUsageDescription: 'Dino uses your camera when you allow a website to request it.',
      NSMicrophoneUsageDescription: 'Dino uses your microphone when you allow a website to request it.',
    },
  },
};
