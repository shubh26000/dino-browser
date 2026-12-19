'use strict';

const { build } = require('../package.json');

module.exports = {
  appId: build.appId,
  productName: build.productName,
  files: [...build.files, 'mac-update.js'],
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
    identity: '-',
    hardenedRuntime: false,
    notarize: false,
    extendInfo: {
      NSCameraUsageDescription: 'Dino uses your camera when you allow a website to request it.',
      NSMicrophoneUsageDescription: 'Dino uses your microphone when you allow a website to request it.',
    },
  },
};
