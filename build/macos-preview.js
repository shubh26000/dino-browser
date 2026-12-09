'use strict';

const { build } = require('../package.json');

module.exports = {
  appId: build.appId,
  productName: build.productName,
  files: build.files,
  directories: { output: 'dist/mac-preview' },
  publish: null,
  mac: {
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
