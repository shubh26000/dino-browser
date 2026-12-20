'use strict';

const fs = require('node:fs');
const { GestureRecognizer, DEFAULT_GESTURE_CONFIG } = require('../../navigation-gestures/gesture-recognizer');
const { resolveWheelInput } = require('../../navigation-gestures/wheel-input');

const MAX_CAPTURE_BYTES = 8 * 1024 * 1024;

function pageConsumes(event) {
  if (event.defaultPrevented === true || event.region === 'input') return true;
  if (event.region !== 'horizontal-box') return false;
  if (!Number.isFinite(event.scrollLeft) || !Number.isFinite(event.scrollMax)) return true;
  return event.dx < 0 ? event.scrollLeft > 1 : event.scrollLeft < event.scrollMax - 2;
}

function replayCapture(capture, settings = {}) {
  if (capture?.schema !== 1 || !Array.isArray(capture.pageEvents) || !Array.isArray(capture.mainEvents)) {
    throw new TypeError('Expected a schema 1 capture from spikes/record-gestures.js.');
  }
  const recognizer = new GestureRecognizer();
  const bursts = [];
  const keyboardCommands = [];
  let current = null;
  let lastCharacterAt = -Infinity;
  let lastWheelAt = -Infinity;

  function recordResult(result) {
    if (result?.action === 'commit') current.navigations.push(result.direction);
    if (result?.ignoredReason) current.reason = result.ignoredReason;
  }

  for (const event of capture.pageEvents) {
    if (!Number.isFinite(event?.t) || event.t < 0) continue;
    if (event.source === 'key') {
      if (event.character) lastCharacterAt = event.t;
      if (event.navigationKey === 'ArrowLeft' || event.navigationKey === 'ArrowRight') {
        keyboardCommands.push(event.navigationKey === 'ArrowLeft' ? 'back' : 'forward');
      }
      continue;
    }
    if (event.source !== 'wheel' || !Number.isFinite(event.dx) || !Number.isFinite(event.dy)) continue;
    if (event.t < lastWheelAt) continue;
    if (!current || event.t - lastWheelAt >= DEFAULT_GESTURE_CONFIG.gestureGapMs) {
      if (current) recordResult(recognizer.tick(lastWheelAt + DEFAULT_GESTURE_CONFIG.releaseIdleMs + 1));
      current = { samples: 0, unit: ['pixel', 'line', 'page'][event.deltaMode] || 'unknown', navigations: [], reason: null };
      bursts.push(current);
    }
    current.samples += 1;
    lastWheelAt = event.t;
    const input = resolveWheelInput(event, settings);
    if (!input) {
      current.reason = 'input-disabled';
      continue;
    }
    recordResult(recognizer.processWheel({
      ...input,
      t: event.t + 1,
      lastKeyAt: Number.isFinite(lastCharacterAt) ? lastCharacterAt + 1 : 0,
      viewWidth: event.viewWidth,
      ctrl: event.ctrl,
      shift: event.shift,
      alt: event.alt,
      meta: event.meta,
      pageConsumed: pageConsumes(event),
      enabled: input.allowContinuous || input.allowSingleStep,
      canGoBack: true,
      canGoForward: true,
    }));
  }
  if (current) recordResult(recognizer.tick(lastWheelAt + DEFAULT_GESTURE_CONFIG.releaseIdleMs + 1));

  const windowsCommands = capture.mainEvents
    .filter((event) => event?.source === 'app-command')
    .flatMap(({ command }) => {
      if (['browser-backward', 'browser-back', 'back'].includes(command)) return ['back'];
      if (['browser-forward', 'forward'].includes(command)) return ['forward'];
      return [];
    });
  return { bursts, keyboardCommands, windowsCommands };
}

if (require.main === module) {
  try {
    const args = process.argv.slice(2);
    const path = args.find((arg) => !arg.startsWith('--'));
    if (!path) throw new Error('Usage: node test/gestures/replay-capture.js <capture.json> [--legacy] [--mouse] [--expect=back,forward,none]');
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
    if (fs.statSync(path).size > MAX_CAPTURE_BYTES) throw new Error('Capture exceeds 8 MiB.');
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
    const capture = JSON.parse(fs.readFileSync(path, 'utf8'));
    const result = replayCapture(capture, {
      swipeLegacyLineScroll: args.includes('--legacy'),
      swipeMouseWheelNavigation: args.includes('--mouse'),
    });
    console.log(JSON.stringify(result, null, 2));
    const expected = args.find((arg) => arg.startsWith('--expect='))?.slice('--expect='.length);
    if (expected !== undefined) {
      const actual = result.bursts.map(({ navigations }) => navigations.join('+') || 'none').join(',');
      if (actual !== expected) {
        console.error(`Expected ${expected}; recorded ${actual}.`);
        process.exitCode = 1;
      }
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { replayCapture };
