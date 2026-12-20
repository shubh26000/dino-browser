'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const fc = require('fast-check');

const {
  GESTURE_STATES,
  GestureRecognizer,
  getEffectiveThresholds,
} = require('../../navigation-gestures/gesture-recognizer');

function feedStream(rec, events, releaseAt) {
  const outputs = events.map((ev) => rec.processWheel(ev));
  if (Number.isFinite(releaseAt)) {
    outputs.push(rec.tick(releaseAt));
  }
  return outputs;
}

test('Phase 3 GestureRecognizer: direction matches natural-scroll-independent overscroll (right pull = Back, left pull = Forward)', () => {
  const rec = new GestureRecognizer();
  // Wheel dx < 0 (content pulled rightward) -> BACK
  let out = feedStream(rec, [
    { t: 1000, dx: -12, dy: 0, canGoBack: true, canGoForward: true, viewWidth: 1200 },
    { t: 1016, dx: -90, dy: 0, canGoBack: true, canGoForward: true, viewWidth: 1200 },
    { t: 1032, dx: -90, dy: 0, canGoBack: true, canGoForward: true, viewWidth: 1200 },
    { t: 1048, dx: -95, dy: 0, canGoBack: true, canGoForward: true, viewWidth: 1200 },
  ], 1200);
  assert.equal(out.at(-1).action, 'commit');
  assert.equal(out.at(-1).direction, 'back');

  // Within cooldown, subsequent swipe must be ignored; also Alt+Arrow duplicate suppressed
  assert.equal(rec.shouldSuppressShortcut(1300), true);
  assert.equal(rec.processWheel({ t: 1350, dx: 200, dy: 0, canGoBack: true, canGoForward: true }).action, 'none');

  // After cooldown (500ms + gap), wheel dx > 0 (content pulled leftward) -> FORWARD
  out = feedStream(rec, [
    { t: 2000, dx: 22, dy: 0, canGoBack: true, canGoForward: true, viewWidth: 1200 },
    { t: 2016, dx: 95, dy: 0, canGoBack: true, canGoForward: true, viewWidth: 1200 },
    { t: 2032, dx: 95, dy: 0, canGoBack: true, canGoForward: true, viewWidth: 1200 },
    { t: 2048, dx: 95, dy: 0, canGoBack: true, canGoForward: true, viewWidth: 1200 },
  ], 2200);
  assert.equal(out.at(-1).action, 'commit');
  assert.equal(out.at(-1).direction, 'forward');
});

test('Phase 3 GestureRecognizer: all 9 accidental-touch guards block unintended navigation', () => {
  const cases = [
    ['ctrl+wheel zoom', { ctrl: true }],
    ['shift+wheel hscroll', { shift: true }],
    ['alt+wheel', { alt: true }],
    ['meta+wheel', { meta: true }],
    ['pageConsumed', { pageConsumed: true }],
    ['defaultPrevented', { defaultPrevented: true }],
    ['untrusted synthetic', { isTrusted: false }],
    ['momentum event', { momentumPhase: 'active' }],
    ['typing guard (<400ms)', { lastKeyAt: 900 }],
    ['IME composing', { composing: true }],
    ['mouse button held', { mouseDown: true }],
    ['HTML fullscreen', { fullscreen: true }],
    ['dialog/menu open', { dialogOpen: true }],
    ['window unfocused', { windowFocused: false }],
    ['devtools focused', { devToolsFocused: true }],
    ['over chrome', { overChrome: true }],
    ['tab switching', { tabSwitching: true }],
    ['window resizing', { windowResizing: true }],
    ['touchscreen source', { source: 'touchscreen' }],
    ['feature disabled', { enabled: false }],
  ];

  for (const [label, extra] of cases) {
    const rec = new GestureRecognizer();
    const out = feedStream(rec, [
      { t: 1000, dx: -100, dy: 0, canGoBack: true, canGoForward: true, ...extra },
      { t: 1016, dx: -150, dy: 0, canGoBack: true, canGoForward: true, ...extra },
      { t: 1032, dx: -150, dy: 0, canGoBack: true, canGoForward: true, ...extra },
    ], 1200);
    assert.equal(out.some((s) => s.action === 'commit'), false, `Guard "${label}" must never commit`);
  }

  // Scroll latching: starts vertical -> ignored even when later events are pure horizontal
  const recLatch = new GestureRecognizer();
  const latchOut = feedStream(recLatch, [
    { t: 1000, dx: -2, dy: 25, canGoBack: true },
    { t: 1016, dx: -150, dy: 0, canGoBack: true },
    { t: 1032, dx: -150, dy: 0, canGoBack: true },
  ], 1200);
  assert.equal(latchOut.some((s) => s.action === 'commit'), false, 'Scroll-latched vertical gesture must stay ignored');

  // Vertical drift mid-tracking cancels cleanly
  const recDrift = new GestureRecognizer();
  const driftOut = feedStream(recDrift, [
    { t: 1000, dx: -30, dy: 0, canGoBack: true },
    { t: 1016, dx: -30, dy: 0, canGoBack: true },
    { t: 1032, dx: -4, dy: 24, canGoBack: true },
    { t: 1048, dx: -4, dy: 24, canGoBack: true },
    { t: 1064, dx: -4, dy: 24, canGoBack: true },
  ]);
  assert.equal(driftOut.at(-1).action, 'cancel');
  assert.equal(driftOut.at(-1).ignoredReason, 'vertical-drift');

  // Safety valve: target disappears mid-gesture -> cancels
  const recSafety = new GestureRecognizer();
  const safetyOut = feedStream(recSafety, [
    { t: 1000, dx: -60, dy: 0, canGoBack: true },
    { t: 1016, dx: -60, dy: 0, canGoBack: false },
  ]);
  assert.equal(safetyOut.at(-1).action, 'cancel');
  assert.equal(safetyOut.at(-1).ignoredReason, 'history-invalidated');
});

test('Phase 3 GestureRecognizer: dead-end rubber bands up to 40px and never commits, and sensitivity presets scale thresholds', () => {
  const rec = new GestureRecognizer();
  const res = feedStream(rec, [
    { t: 1000, dx: -40, dy: 0, canGoBack: false, canGoForward: false },
    { t: 1016, dx: -120, dy: 0, canGoBack: false, canGoForward: false },
    { t: 1032, dx: -120, dy: 0, canGoBack: false, canGoForward: false },
  ], 1200);
  assert.equal(res[0].state, GESTURE_STATES.DEAD_END);
  assert.ok(res[2].travel <= 40);
  assert.equal(res.at(-1).action, 'cancel');

  const low = getEffectiveThresholds(rec.config, 1400, 'low');
  const normal = getEffectiveThresholds(rec.config, 1400, 'normal');
  const high = getEffectiveThresholds(rec.config, 1400, 'high');
  assert.ok(low.commitDistance > normal.commitDistance && normal.commitDistance > high.commitDistance);
  assert.ok(low.axisRatio > normal.axisRatio && normal.axisRatio > high.axisRatio);
});

test('Phase 3 GestureRecognizer: replays recorded fixture traces accurately', () => {
  const fixturePath = path.join(__dirname, '..', 'fixtures', 'gestures', 'baseline-traces.json');
  const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
  for (const trace of fixture.traces) {
    const rec = new GestureRecognizer();
    const out = feedStream(rec, trace.events, trace.releaseAt);
    const committed = out.find((s) => s.action === 'commit');
    const cancelled = out.find((s) => s.action === 'cancel');
    if (trace.expectAction === 'commit') {
      assert.ok(committed, `Trace "${trace.id}" must commit`);
      assert.equal(committed.direction, trace.expectDirection);
    } else if (trace.expectAction === 'cancel') {
      assert.equal(Boolean(committed), false, `Trace "${trace.id}" must not commit`);
      assert.ok(cancelled, `Trace "${trace.id}" must cancel`);
    } else {
      assert.equal(Boolean(committed), false, `Trace "${trace.id}" must never commit`);
    }
  }
});

test('Phase 3 Property Test: random wheel streams never double-commit within cooldown and never throw', () => {
  fc.assert(
    fc.property(
      fc.array(
        fc.record({
          dt: fc.integer({ min: 1, max: 260 }),
          dx: fc.integer({ min: -250, max: 250 }),
          dy: fc.integer({ min: -120, max: 120 }),
          ctrl: fc.boolean(),
          shift: fc.boolean(),
          pageConsumed: fc.boolean(),
          canGoBack: fc.boolean(),
          canGoForward: fc.boolean(),
          momentum: fc.constantFrom('none', 'active', 'none', 'none'),
        }),
        { minLength: 5, maxLength: 60 },
      ),
      (steps) => {
        const rec = new GestureRecognizer();
        let t = 1000;
        const commits = [];
        for (const s of steps) {
          t += s.dt;
          const tickRes = rec.tick(t);
          if (tickRes.action === 'commit') commits.push(t);
          const evRes = rec.processWheel({
            t,
            dx: s.dx,
            dy: s.dy,
            ctrl: s.ctrl,
            shift: s.shift,
            pageConsumed: s.pageConsumed,
            canGoBack: s.canGoBack,
            canGoForward: s.canGoForward,
            momentumPhase: s.momentum,
          });
          assert.ok(evRes && typeof evRes.state === 'string');
          assert.ok(evRes.travel >= 0);
          if (evRes.action === 'commit') commits.push(t);
        }
        const finalRes = rec.tick(t + 200);
        if (finalRes.action === 'commit') commits.push(t + 200);

        for (let i = 1; i < commits.length; i += 1) {
          assert.ok((commits.at(i) - commits[i - 1]) >= rec.config.cooldownMs, 'Commits cannot occur faster than cooldownMs');
        }
      },
    ),
    { numRuns: 150 },
  );
});

test('Hardware Trace Replay: Lenovo Yoga Slim 7i real touchpad bursts and inertia decay behave deterministically', () => {
  const raw = JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'gestures', 'real-yoga-trace.json'), 'utf8'),
  );
  const wheels = raw.events.filter((e) => e.source === 'gesture:wheel-event' || e.source === 'browser:gesture-wheel');
  const bursts = [];
  let cur = [];
  for (const w of wheels) {
    if (cur.length && (w.sample.t - cur[cur.length - 1].sample.t) > 150) {
      bursts.push(cur);
      cur = [];
    }
    cur.push(w);
  }
  if (cur.length) bursts.push(cur);
  assert.ok(bursts.length >= 30, 'Expected full hardware bursts in real-yoga-trace.json');

  const replayBurst = (b) => {
    const rec = new GestureRecognizer();
    const actions = b.map((w) => rec.processWheel({ ...w.sample, canGoBack: true, canGoForward: true }));
    const tail = rec.tick(b[b.length - 1].sample.t + 140);
    return [...actions, tail];
  };

  // Start Page real back/forward bursts commit cleanly
  assert.ok(replayBurst(bursts[26]).some((r) => r.action === 'commit' && r.direction === 'back'));
  assert.ok(replayBurst(bursts[27]).some((r) => r.action === 'commit' && r.direction === 'forward'));

  // Short twitch burst cancels without navigating
  assert.equal(replayBurst(bursts[6]).some((r) => r.action === 'commit'), false);

  // Real pinch-zoom bursts (ctrl=true) never commit
  for (const pinchIdx of [28, 31, 32]) {
    assert.equal(replayBurst(bursts.at(pinchIdx)).some((r) => r.action === 'commit'), false);
  }

  // Windows exponential inertia decay triggers commit promptly without waiting 400ms
  const rec = new GestureRecognizer();
  const inertiaSeries = [
    { t: 1000, dx: 72 }, { t: 1016, dx: 179 }, { t: 1032, dx: 160 }, { t: 1048, dx: 80 },
    { t: 1064, dx: 24 }, { t: 1080, dx: 20 }, { t: 1096, dx: 16 }, { t: 1112, dx: 14 },
  ].map((s) => ({ ...s, dy: 0, canGoBack: true, canGoForward: true, viewWidth: 1280 }));
  const res = inertiaSeries.map((ev) => rec.processWheel(ev));
  assert.equal(res[res.length - 1].action, 'commit');
  assert.equal(res[res.length - 1].direction, 'forward');
});
