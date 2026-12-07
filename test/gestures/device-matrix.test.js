'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { replayCapture } = require('./replay-capture');

function wheel(t, dx, extras = {}) {
  return { source: 'wheel', t, dx, dy: 0, deltaMode: 0, viewWidth: 1280, region: 'page', ...extras };
}

function burst(t, dx, extras) {
  return Array.from({ length: 8 }, (_, i) => wheel(t + i * 18, dx, extras));
}

const capture = {
  schema: 1,
  pageEvents: [
    ...burst(1000, -42),
    ...burst(2500, 3, { deltaMode: 1 }),
    wheel(4000, -120),
    ...burst(5500, -42, { region: 'horizontal-box' }),
    ...burst(7000, 4, { dy: 43 }),
    ...burst(8500, -42, { ctrl: true }),
    { source: 'key', t: 9980, character: true },
    ...burst(10000, -42),
    ...burst(11500, -42, { defaultPrevented: true }),
    { source: 'key', t: 13000, navigationKey: 'ArrowRight' },
  ],
  mainEvents: [{ source: 'app-command', t: 20000, command: 'browser-backward' }],
};

test('capture replay covers pixel swipes, legacy input, mouse tilt, scroll containers, vertical drift, pinch and typing', () => {
  const navigationByBurst = (settings) => replayCapture(capture, settings).bursts.map(({ navigations }) => navigations);
  assert.deepEqual(navigationByBurst({}), [['back'], [], [], [], [], [], [], []]);
  assert.deepEqual(navigationByBurst({ swipeLegacyLineScroll: true }), [['back'], ['forward'], [], [], [], [], [], []]);
  assert.deepEqual(navigationByBurst({ swipeMouseWheelNavigation: true }), [['back'], [], ['back'], [], [], [], [], []]);
  assert.deepEqual(navigationByBurst({ swipeNavigationEnabled: false }), [[], [], [], [], [], [], [], []]);
});

test('capture replay reports keyboard and OS navigation commands independently of wheel input', () => {
  const result = replayCapture(capture);
  assert.deepEqual(result.keyboardCommands, ['forward']);
  assert.deepEqual(result.windowsCommands, ['back']);
  assert.throws(() => replayCapture({ schema: 2, pageEvents: [], mainEvents: [] }), /schema 1/);
});

test('a horizontal scroller only gives up the gesture at its matching edge', () => {
  const { bursts } = replayCapture({
    schema: 1, mainEvents: [],
    pageEvents: [
      ...burst(1000, -42, { region: 'horizontal-box', scrollLeft: 120, scrollMax: 300 }),
      ...burst(2500, -42, { region: 'horizontal-box', scrollLeft: 0, scrollMax: 300 }),
    ],
  });
  assert.deepEqual(bursts.map(({ navigations }) => navigations), [[], ['back']]);
});
