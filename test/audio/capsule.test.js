'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fc = require('fast-check');
const { capsuleVisibility, cleanStatus } = require('../../audio/manager');

test('capsule debounces sound, holds during brief silence and remains while the panel has focus', () => {
  let state = capsuleVisibility({ visible: false }, true, 0);
  state = capsuleVisibility(state, true, 299);
  assert.equal(state.visible, false);
  state = capsuleVisibility(state, true, 300);
  assert.equal(state.visible, true);
  state = capsuleVisibility(state, false, 500);
  assert.equal(capsuleVisibility(state, false, 8499).visible, true);
  assert.equal(capsuleVisibility(state, false, 8500).visible, false);
  assert.equal(capsuleVisibility(state, false, 15000, true).visible, true);
});

test('generated bursts shorter than 300 ms cannot open the capsule', () => {
  fc.assert(fc.property(fc.array(fc.integer({ min: 1, max: 299 }), { maxLength: 200 }), (bursts) => {
    let clock = 0;
    let state = { visible: false };
    for (const duration of bursts) {
      state = capsuleVisibility(state, true, clock);
      state = capsuleVisibility(state, true, clock + duration);
      assert.equal(state.visible, false);
      clock += duration + 1;
      state = capsuleVisibility(state, false, clock);
      clock += 10;
    }
  }), { numRuns: 150 });
});

test('renderer reports are restricted to supported fields and coarse numerical bins', () => {
  assert.equal(cleanStatus({ reason: 'unexpected', routed: true }), null);
  const status = cleanStatus({ reason: 'direct', rate: -1, channels: 512, spectrum: Array(24).fill(0.1), rawAudio: [1, 2, 3] });
  assert.equal(status.rate, null);
  assert.equal(status.channels, null);
  assert.deepEqual(status.spectrum, Array(24).fill(0));
  assert.equal(Object.hasOwn(status, 'rawAudio'), false);
});
