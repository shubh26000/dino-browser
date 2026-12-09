'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { BrowserStore } = require('../../browser-store');
const { SnapshotStore } = require('../../navigation-gestures/snapshot-store');
const {
  computeTrackingFrame,
  computeWaveSvgPath,
  cancelSpringCurve,
  easeOutCubic,
  followGestureValue,
  releaseGestureIndicator,
} = require('../../navigation-gestures/gesture-physics');
const {
  isInteractiveSwipeTarget,
  isHorizontalSwipeAllowedAtTarget,
} = require('../../privacy/gesture-preload');

test('Phase 4 SnapshotStore enforces LRU memory cap, clears per tab, and purges cleanly', () => {
  const store = new SnapshotStore({ maxTotalBytes: 300, maxEntries: 10 });
  store.setRaw('t1', 'e1', { dataUrl: 'data:image/jpeg;base64,' + 'A'.repeat(100), bytes: 120, width: 100, height: 80 });
  store.setRaw('t1', 'e2', { dataUrl: 'data:image/jpeg;base64,' + 'B'.repeat(100), bytes: 120, width: 100, height: 80 });
  assert.equal(store.stats().count, 2);
  assert.equal(store.stats().totalBytes, 240);

  // Touch e1 so e2 becomes oldest LRU
  assert.ok(store.get('t1', 'e1'));
  store.setRaw('t2', 'e3', { dataUrl: 'data:image/jpeg;base64,' + 'C'.repeat(100), bytes: 120, width: 100, height: 80 });
  assert.equal(store.get('t1', 'e2'), null, 'LRU entry e2 must be evicted to stay under 300 bytes');
  assert.ok(store.get('t1', 'e1'));
  assert.ok(store.get('t2', 'e3'));

  store.clearTab('t1');
  assert.equal(store.get('t1', 'e1'), null);
  assert.ok(store.get('t2', 'e3'));

  store.clearAll();
  assert.equal(store.stats().count, 0);
  assert.equal(store.stats().totalBytes, 0);
});

test('Phase 4 gesture-physics computes resistance curve, parallax, wave Bezier, overshoot <= 8%, and reduced motion', () => {
  const backMid = computeTrackingFrame({ direction: 'back', progress: 0.5, viewWidth: 1200, viewHeight: 700, pointerY: 350 });
  assert.ok(backMid.currentX > 0 && backMid.currentX < 360);
  assert.ok(backMid.targetX < 0, 'Target parallax layer sits offset behind current layer');
  assert.ok(backMid.waveDepth > 10 && backMid.waveDepth <= 60);
  assert.ok(backMid.arrowOpacity > 0 && backMid.arrowOpacity <= 1);
  assert.equal(backMid.waveBright, false);

  const ready = computeTrackingFrame({ direction: 'forward', progress: 1.05, viewWidth: 1200, viewHeight: 700, pointerY: 350, popBoost: 1 });
  assert.ok(ready.currentX < 0);
  assert.equal(ready.waveBright, true);
  assert.equal(ready.arrowPopScale, 1.12);

  const dead = computeTrackingFrame({ direction: 'back', progress: 1.0, viewWidth: 1200, viewHeight: 700, deadEnd: true });
  assert.ok(dead.currentX <= 40);
  assert.equal(dead.arrowOpacity, 0, 'Dead end shows wave bulge without arrow');

  const reduced = computeTrackingFrame({ direction: 'back', progress: 1.0, viewWidth: 1200, viewHeight: 700, reducedMotion: true });
  assert.equal(reduced.currentX, 0);
  assert.equal(reduced.waveDepth, 0);

  const pathStr = computeWaveSvgPath({ side: 'left', depth: 48, centerY: 350, height: 200, viewWidth: 1200 });
  assert.ok(pathStr.startsWith('M 0 ') && pathStr.includes('C ') && pathStr.endsWith(' Z'));

  // Cancel spring overshoot <= 8%
  let maxSpring = 0;
  for (let i = 0; i <= 100; i += 1) {
    maxSpring = Math.max(maxSpring, cancelSpringCurve(i / 100));
  }
  assert.ok(maxSpring <= 1.08, `Cancel spring overshoot must be <= 8%, got ${maxSpring}`);
  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);
});

test('swipe tracking follows irregular samples without overshooting and settles from the painted frame', () => {
  const advance = (samples) => samples.reduce((value, elapsed) => followGestureValue(value, 1, elapsed, 0), 0);
  assert.ok(Math.abs(advance([16, 16, 16]) - advance([8, 11, 17, 12])) < 1e-10);
  const firstFrame = followGestureValue(0.25, 0.8, 16, 0.002);
  assert.ok(firstFrame > 0.25 && firstFrame < 0.8);
  assert.equal(followGestureValue(0.799, 0.8, 16, 0.002), 0.8);

  const starting = { depth: 28, waveOpacity: 1, shadowOpacity: 0.12, arrowOpacity: 0.36 };
  for (const mode of ['commit', 'cancel']) {
    assert.deepEqual(releaseGestureIndicator(starting, mode, 0), starting);
    const mid = releaseGestureIndicator(starting, mode, 0.5);
    assert.ok(mid.arrowOpacity > 0 && mid.arrowOpacity < starting.arrowOpacity);
    const end = releaseGestureIndicator(starting, mode, 1);
    assert.equal(end.waveOpacity + end.shadowOpacity + end.arrowOpacity, 0);
  }
  assert.deepEqual(releaseGestureIndicator({
    depth: 0, waveOpacity: 0, shadowOpacity: 0, arrowOpacity: 0.65,
  }, 'commit', 1), { depth: 0, waveOpacity: 0, shadowOpacity: 0, arrowOpacity: 0 });
});

test('a swipe over video can navigate while native controls, canvas and editors retain their input', () => {
  assert.equal(isInteractiveSwipeTarget({ nodeType: 1, tagName: 'INPUT' }), true);
  assert.equal(isInteractiveSwipeTarget({ nodeType: 1, tagName: 'TEXTAREA' }), true);
  assert.equal(isInteractiveSwipeTarget({ nodeType: 1, tagName: 'CANVAS' }), true);
  assert.equal(isInteractiveSwipeTarget({ nodeType: 1, tagName: 'VIDEO', controls: false }), false);
  assert.equal(isInteractiveSwipeTarget({ nodeType: 1, tagName: 'VIDEO', controls: true }), true);
  assert.equal(isInteractiveSwipeTarget({ nodeType: 1, tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(isInteractiveSwipeTarget({ nodeType: 1, tagName: 'DIV', getAttribute: (k) => (k === 'role' ? 'slider' : null) }), true);
  assert.equal(isInteractiveSwipeTarget({ nodeType: 1, tagName: 'ARTICLE', getAttribute: () => null }), false);

  // Root overflow-x: hidden or overscroll-behavior-x: contain must still permit horizontal swipe navigation
  const makeMockDoc = (rootOverflowX, rootOverscrollX) => {
    const htmlEl = { nodeType: 1, tagName: 'HTML', clientWidth: 1280, scrollWidth: 1320, scrollLeft: 0, parentElement: null };
    const bodyEl = { nodeType: 1, tagName: 'BODY', clientWidth: 1280, scrollWidth: 1280, scrollLeft: 0, parentElement: htmlEl };
    const doc = { documentElement: htmlEl, body: bodyEl, scrollingElement: htmlEl };
    const win = {
      getComputedStyle: (el) => {
        if (el === htmlEl) return { overflowX: rootOverflowX, overscrollBehaviorX: rootOverscrollX };
        return { overflowX: 'visible', overscrollBehaviorX: 'auto' };
      },
    };
    return { bodyEl, doc, win };
  };

  const hiddenRoot = makeMockDoc('hidden', 'contain');
  assert.equal(isHorizontalSwipeAllowedAtTarget(hiddenRoot.bodyEl, 'forward', hiddenRoot.doc, hiddenRoot.win), true);
  const noneRoot = makeMockDoc('visible', 'none');
  assert.equal(isHorizontalSwipeAllowedAtTarget(noneRoot.bodyEl, 'back', noneRoot.doc, noneRoot.win), false);
});

test('Phase 5 BrowserStore persists gesture preferences and validates sensitivity', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dino-p5-settings-'));
  const enc = {
    isEncryptionAvailable: () => true,
    encryptString: (x) => Buffer.from(x),
    decryptString: (x) => x.toString('utf8'),
  };
  const store = new BrowserStore(path.join(dir, 'data.enc'), enc);
  await store.load();
  store.updateSettings({
    swipeNavigationEnabled: false,
    swipeSensitivity: 'high',
    swipeShowPreview: false,
    animateHistoryNavigation: false,
  });
  assert.throws(() => store.updateSettings({ swipeSensitivity: 'turbo' }));
  await store.save();

  const reloaded = new BrowserStore(path.join(dir, 'data.enc'), enc);
  await reloaded.load();
  assert.equal(reloaded.state.settings.swipeNavigationEnabled, false);
  assert.equal(reloaded.state.settings.swipeSensitivity, 'high');
  assert.equal(reloaded.state.settings.swipeShowPreview, false);
  assert.equal(reloaded.state.settings.animateHistoryNavigation, false);
  fs.rmSync(dir, { recursive: true, force: true });
});
