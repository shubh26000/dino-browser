'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { spatialControls } = require('../../audio/capabilities');

test('unknown or stereo endpoints do not advertise a multichannel output layout', () => {
  assert.deepEqual(spatialControls(null).outputLayouts, ['auto']);
  const stereo = spatialControls({ destinationMaxChannels: 2, sampleRate: 48000 }, { sourceChannels: 2, profile: 'speakers' });
  assert.deepEqual(stereo.outputLayouts, ['auto', 'stereo']);
  assert.equal(stereo.showStereoWidth, true);
  assert.equal(stereo.virtualSurroundAvailable, false);
  assert.equal(stereo.reportedSpatial, 'unknown');
});

test('5.1 and 7.1 layouts only appear at the matching endpoint channel count', () => {
  assert.deepEqual(spatialControls({ destinationMaxChannels: 6 }).outputLayouts, ['auto', 'stereo', '5.1']);
  assert.deepEqual(spatialControls({ destinationMaxChannels: 8 }).outputLayouts, ['auto', 'stereo', '5.1', '7.1']);
  assert.deepEqual(spatialControls({ destinationMaxChannels: -1 }).outputLayouts, ['auto']);
});

test('system spatial on suppresses browser virtualization and unknown stays off by default', () => {
  const profile = { sourceChannels: 6, profile: 'headphones' };
  for (const state of ['on', 'off', 'unknown']) {
    const controls = spatialControls({ destinationMaxChannels: 2, systemSpatial: state }, profile);
    assert.equal(controls.virtualSurroundAvailable, true);
    assert.equal(controls.virtualSurroundAllowed, state !== 'on');
    assert.equal(controls.virtualSurroundDefault, 'off');
  }
});
