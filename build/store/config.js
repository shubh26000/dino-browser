'use strict';

const { build } = require('../../package.json');

module.exports = {
  ...build,
  appId: 'com.shubh26000.dinobrowser.store',
  directories: { ...build.directories, output: 'dist/store' },
  // Keep the Store runtime independent of the GitHub installer.
  electronVersion: '46.0.0-beta.8',
  extraMetadata: { dinoChannel: 'microsoft-store' },
  toolsets: { winCodeSign: '1.1.0' },
  win: { target: 'dir', icon: build.win.icon },
  publish: null,
};
