'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { GestureRecognizer } = require('../../navigation-gestures/gesture-recognizer');
const { normalizeWheelDeltas, resolveWheelInput } = require('../../navigation-gestures/wheel-input');

test('wheel input preserves precise deltas and gates the line-based fallback', () => {
  assert.deepEqual(normalizeWheelDeltas({ dx: -24.5, dy: 2.5, deltaMode: 0 }), { dx: -24.5, dy: 2.5 });
  assert.equal(normalizeWheelDeltas({ dx: 3, dy: 1, deltaMode: 1 }), null);
  assert.deepEqual(normalizeWheelDeltas({ dx: -3, dy: 1, deltaMode: 1 }, true), { dx: -48, dy: 24 });
  assert.deepEqual(normalizeWheelDeltas({ dx: 900, dy: 0, deltaMode: 1 }, true), { dx: 48, dy: 0 });
  assert.equal(normalizeWheelDeltas({ dx: 2, dy: 0, deltaMode: 2 }, true), null);
  assert.equal(normalizeWheelDeltas({ dx: '3', dy: 0, deltaMode: 1 }, true), null);
});

test('horizontal wheel opt-in and continuous swipes can be controlled separately', () => {
  function run(samples, settings, flags = {}) {
    const recognizer = new GestureRecognizer();
    samples.forEach((sample, i) => {
      const input = resolveWheelInput(sample, settings);
      if (input) recognizer.processWheel({
        ...input, ...flags, t: 1000 + i * 24, canGoBack: true, viewWidth: 1000,
        enabled: input.allowContinuous || input.allowSingleStep,
      });
    });
    return recognizer.tick(1000 + samples.length * 24 + 150).action;
  }

  const notch = { dx: -120, dy: 0, deltaMode: 0 };
  assert.notEqual(run([notch], {}), 'commit');
  assert.equal(run([notch], { swipeMouseWheelNavigation: true, swipeNavigationEnabled: false }), 'commit');
  assert.notEqual(run([notch], { swipeMouseWheelNavigation: true }, { pageConsumed: true }), 'commit');
  assert.equal(run([{ dx: -1, dy: 0, deltaMode: 1 }], { swipeMouseWheelNavigation: true }), 'commit');
  const touchpad = Array.from({ length: 7 }, () => ({ dx: -34, dy: 0, deltaMode: 0 }));
  assert.equal(run(touchpad, {}), 'commit');
  assert.notEqual(run(touchpad, { swipeMouseWheelNavigation: true, swipeNavigationEnabled: false }), 'commit');
  assert.notEqual(run([notch], { swipeNavigationEnabled: false }), 'commit');
});

test('line input follows the same direction and accidental navigation guards', () => {
  function replay(dx, dy, extra = {}, count = 6) {
    const recognizer = new GestureRecognizer();
    const deltas = normalizeWheelDeltas({ dx, dy, deltaMode: 1 }, true);
    const sample = { ...deltas, viewWidth: 1000, canGoBack: true, canGoForward: true, ...extra };
    const outputs = Array.from({ length: count }, (_, i) => (
      recognizer.processWheel({ ...sample, t: 1000 + i * 35 })
    ));
    outputs.push(recognizer.tick(1000 + (count - 1) * 35 + 140));
    return outputs.find(({ action }) => action === 'commit')?.direction;
  }

  assert.equal(replay(-3, 0), 'back');
  assert.equal(replay(3, 0), 'forward');
  assert.equal(replay(-3, 0, {}, 1), undefined);
  assert.equal(replay(-0.5, 3), undefined);
  assert.equal(replay(-3, 0, { pageConsumed: true }), undefined);
  assert.equal(replay(-3, 0, { ctrl: true }), undefined);
});
