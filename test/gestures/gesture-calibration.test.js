'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { GestureCalibration } = require('../../navigation-gestures/gesture-calibration');

function swipe(calibration, { dx, dy = 0, deltaMode = 0, t = 1000, count = 5, ctrl = false }) {
  for (let i = 0; i < count; i += 1) {
    calibration.recordWheel({
      dx, dy, deltaMode, ctrl, viewWidth: 1000, isTrusted: true,
    }, t + i * 40);
  }
  calibration.finishWheel(t + count * 40 + 190);
  return calibration.status();
}

test('calibration recommends the least sensitive preset that recognized four intended swipes', () => {
  const calibration = new GestureCalibration();
  [42, 36, 35, 38].forEach((dx, i) => swipe(calibration, { dx: i % 2 ? dx : -dx, t: 1000 + i * 1200 }));
  assert.deepEqual(calibration.status().recommendation, { swipeNavigationEnabled: true, swipeSensitivity: 'normal' });
  assert.equal(calibration.status().direction, null);
});

test('line input recommends compatibility without enabling mouse wheel navigation', () => {
  const calibration = new GestureCalibration();
  [-3, 3, -3, 3].forEach((dx, i) => swipe(calibration, { dx, deltaMode: 1, t: 1000 + i * 1200 }));
  assert.deepEqual(calibration.status().recommendation, {
    swipeNavigationEnabled: true, swipeSensitivity: 'low', swipeLegacyLineScroll: true,
  });
});

test('setup discards isolated wheel pulses and input that cannot advance the current prompt', () => {
  const calibration = new GestureCalibration();
  assert.equal(swipe(calibration, { dx: -240, count: 1 }).feedback, 'longer');
  assert.equal(swipe(calibration, { dx: -7, dy: 45, t: 2000 }).feedback, 'horizontal');
  assert.equal(swipe(calibration, { dx: -42, ctrl: true, t: 3000 }).feedback, 'modifier');
  assert.equal(swipe(calibration, { dx: 42, t: 4000 }).feedback, 'direction');
  assert.equal(swipe(calibration, { dx: -42, deltaMode: 2, t: 5000 }).feedback, 'unsupported');
  assert.equal(calibration.status().trialCount, 0);
  assert.equal(calibration.status().recommendation, null);
});

test('mapped commands complete setup with no preference recommendation', () => {
  const calibration = new GestureCalibration();
  calibration.recordCommand('back', 1000);
  calibration.recordCommand('forward', 1050);
  assert.equal(calibration.status().trialCount, 1, 'ignore overlapping input from the first action');
  ['forward', 'back', 'forward'].forEach((direction, i) => calibration.recordCommand(direction, 2000 + i * 1000));
  assert.equal(calibration.status().commandOnly, true);
  assert.equal(calibration.status().recommendation, null);
});
