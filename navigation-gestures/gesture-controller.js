'use strict';

const { nativeTheme } = require('electron');
const { GestureRecognizer, GESTURE_STATES } = require('./gesture-recognizer');
const { gestureReleaseDuration } = require('./gesture-physics');
const { resolveWheelInput } = require('./wheel-input');
const { GestureCalibration, CALIBRATION_IDLE_MS } = require('./gesture-calibration');

const SNAPSHOT_CHECK_WORLD = 1048;
const SAFE_PAGE_FOR_PREVIEW = `(() => {
  if (document.querySelector('iframe, frame, embed, object')) return false;
  for (const input of document.querySelectorAll('input[type="password" i]')) {
    if (input === document.activeElement || input.getClientRects().length) return false;
  }
  return true;
})()`;

class GestureController {
  constructor(deps) {
    this.deps = deps;
    // deps: getWin, getActiveTab, getNavigationService, getToolbarHeight, getSettings, isUiBlocked, snapshotStore, overlayManager
    this.recognizer = new GestureRecognizer();
    this.releaseTimer = null;
    this.stageHideTimer = null;
    this.isTabSwitching = false;
    this.isWindowResizing = false;
    this.resizeClearTimer = null;
    this.captureTimers = new Map();
    this.calibration = null;
    this.calibrationTimer = null;
    this.lastOverlayStats = null;
    this.ignoreWheelUntil = -Infinity;
  }

  getReducedMotion() {
    const s = this.deps.getSettings?.() || {};
    return Boolean(s.reduceMotion || s.reduceEffects || nativeTheme.prefersReducedMotion);
  }

  isUiContextBlocked(tab) {
    const win = this.deps.getWin?.();
    if (!win || win.isDestroyed()) return 'window-destroyed';
    if (!win.isFocused()) return 'window-unfocused';
    if (this.deps.isUiBlocked?.()) return 'dialog-open';
    if (this.isTabSwitching) return 'tab-switching';
    if (this.isWindowResizing) return 'window-resizing';
    if (tab?.htmlFullscreen) return 'fullscreen';
    const wc = tab?.view?.webContents;
    if (wc && !wc.isDestroyed() && typeof wc.isDevToolsFocused === 'function' && wc.isDevToolsFocused()) {
      return 'devtools-focused';
    }
    return null;
  }

  noteTabSwitch() {
    this.isTabSwitching = true;
    this.cancelActive('tab-switch');
    setTimeout(() => { this.isTabSwitching = false; }, 120);
  }

  noteWindowResize() {
    this.isWindowResizing = true;
    this.cancelActive('window-resize');
    clearTimeout(this.resizeClearTimer);
    this.resizeClearTimer = setTimeout(() => { this.isWindowResizing = false; }, 160);
  }

  navigateFromPlatformCommand(tab, direction) {
    const now = Date.now();
    if (this.calibration) {
      this.calibration.recordCommand(direction, now);
      this.sendCalibrationStatus();
      return;
    }
    if (!tab || this.recognizer.shouldSuppressShortcut(now)) return;
    const nav = this.deps.getNavigationService?.();
    const canNavigate = direction === 'back' ? nav?.canGoBack(tab) : nav?.canGoForward(tab);
    if (!canNavigate) return;
    this.cancelActive('platform-command');
    this.ignoreWheelUntil = now + this.recognizer.config.cooldownMs;
    this.animateButtonStep(tab, direction);
    if (direction === 'back') nav.goBack(tab);
    else nav.goForward(tab);
  }

  clearTimers() {
    clearTimeout(this.releaseTimer);
    this.releaseTimer = null;
  }

  clearStageTimer() {
    clearTimeout(this.stageHideTimer);
    this.stageHideTimer = null;
  }

  sendUiFrame(payload, tabKind = null) {
    const win = this.deps.getWin?.();
    const overlay = this.deps.overlayManager;
    if (!payload || payload.phase === 'clear') {
      overlay?.hide();
      if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) {
        win.webContents.send('browser:gesture-frame', { phase: 'clear' });
      }
      return;
    }
    const targetKind = tabKind || (this.deps.getActiveTab?.()?.kind === 'web' ? 'web' : 'internal');
    if (targetKind === 'web' && overlay) {
      overlay.sendFrame(payload);
      return;
    }
    overlay?.hide();
    if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) {
      win.webContents.send('browser:gesture-frame', payload);
    }
  }

  sendCalibrationStatus() {
    if (!this.calibration) return;
    const win = this.deps.getWin?.();
    if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) {
      win.webContents.send('browser:gesture-calibration', this.calibration.status());
    }
  }

  setCalibration(enabled) {
    clearTimeout(this.calibrationTimer);
    this.calibration = enabled ? new GestureCalibration() : null;
    if (enabled) this.cancelActive('calibration');
    return this.calibration?.status() ?? null;
  }

  measureCalibrationWheel(sample) {
    const calibration = this.calibration;
    if (!calibration?.recordWheel(sample, Date.now())) return;
    clearTimeout(this.calibrationTimer);
    if (calibration.samples.length <= 1) this.sendCalibrationStatus();
    this.calibrationTimer = setTimeout(() => {
      if (this.calibration !== calibration) return;
      calibration.finishWheel(Date.now());
      this.sendCalibrationStatus();
    }, CALIBRATION_IDLE_MS);
  }

  onStagePainted() {
    // Keep live WebContentsView visible so Windows Precision Touchpad scroll latch stays intact.
  }

  acceptsWebInput(tab, contents) {
    return Boolean(tab && this.deps.getActiveTab?.() === tab && tab.kind === 'web'
      && !tab.error && tab.view?.webContents === contents);
  }

  async captureSnapshotForTab(tab, entryUid) {
    const s = this.deps.getSettings?.() || {};
    if (s.swipeShowPreview === false || tab?.hasSensitiveInput) return null;
    if (!tab || !entryUid) return null;
    const store = this.deps.snapshotStore;
    if (!store) return null;
    const nav = this.deps.getNavigationService?.();
    const revision = store.clearRevision;
    const isCurrent = () => this.deps.getActiveTab?.() === tab
      && nav?.getCurrentEntry(tab)?.uid === entryUid
      && this.deps.getSettings?.()?.swipeShowPreview !== false
      && !this.releaseTimer && !this.stageHideTimer
      && revision === store.clearRevision;
    if (!isCurrent()) return null;
    try {
      if (tab.kind === 'web' && tab.view && !tab.view.webContents.isDestroyed() && !tab.error) {
        const contents = tab.view.webContents;
        const mayCapture = () => contents.executeJavaScriptInIsolatedWorld(
          SNAPSHOT_CHECK_WORLD, [{ code: SAFE_PAGE_FOR_PREVIEW }],
        );
        if ((await mayCapture()) !== true || !isCurrent()) return null;
        const img = await contents.capturePage();
        if (!isCurrent() || tab.view?.webContents !== contents || (await mayCapture()) !== true || !isCurrent()) return null;
        return store.setFromNativeImage(tab.id, entryUid, img);
      }
      if (tab.kind === 'internal') {
        const win = this.deps.getWin?.();
        if (!win || win.isDestroyed() || this.deps.getActiveTab?.()?.id !== tab.id) return null;
        const bounds = win.getContentBounds();
        const th = this.deps.getToolbarHeight?.() || 94;
        const rect = { x: 0, y: th, width: Math.max(1, bounds.width), height: Math.max(1, bounds.height - th) };
        const img = await win.webContents.capturePage(rect);
        return isCurrent() ? store.setFromNativeImage(tab.id, entryUid, img) : null;
      }
    } catch {
      // Non-fatal snapshot capture failure.
    }
    return null;
  }

  scheduleIdleCapture(tab, delayMs = 260) {
    if (!tab) return;
    const nav = this.deps.getNavigationService?.();
    this.deps.snapshotStore?.pruneTabEntries(tab.id, new Set(nav?.entries(tab).map(({ uid }) => uid)));
    const cur = nav?.getCurrentEntry(tab);
    if (!cur?.uid) return;
    clearTimeout(this.captureTimers.get(tab.id));
    const timer = setTimeout(() => {
      this.captureTimers.delete(tab.id);
      if (this.deps.getActiveTab?.()?.id === tab.id) {
        const settings = this.deps.getSettings?.() || {};
        if (tab.kind === 'web' && (settings.swipeNavigationEnabled !== false || settings.swipeMouseWheelNavigation === true)) {
          this.deps.overlayManager?.warm();
        }
        void this.captureSnapshotForTab(tab, cur.uid);
      }
    }, delayMs);
    timer.unref?.();
    this.captureTimers.set(tab.id, timer);
  }

  handleWheelEvent(rawSample) {
    if (this.calibration) return;
    const tab = this.deps.getActiveTab?.();
    const nav = this.deps.getNavigationService?.();
    if (!tab || !nav) return;

    if (typeof rawSample?.hasSensitiveInput === 'boolean') {
      tab.hasSensitiveInput = rawSample.hasSensitiveInput;
    }

    const s = this.deps.getSettings?.() || {};
    const now = Date.now();
    const deltas = resolveWheelInput(rawSample, s);
    if (!deltas) return;
    if (now < this.ignoreWheelUntil) {
      this.ignoreWheelUntil = Math.max(this.ignoreWheelUntil, now + this.recognizer.config.gestureGapMs);
      return;
    }
    const win = this.deps.getWin?.();
    const bounds = win && !win.isDestroyed() ? win.getContentBounds() : { width: 1280, height: 720 };
    const uiBlock = this.isUiContextBlocked(tab);
    const prevState = this.recognizer.state;

    const snap = this.recognizer.processWheel({
      ...rawSample,
      ...deltas,
      t: now,
      viewWidth: rawSample.viewWidth || bounds.width,
      enabled: deltas.allowContinuous || deltas.allowSingleStep,
      sensitivity: s.swipeSensitivity || 'normal',
      canGoBack: nav.canGoBack(tab),
      canGoForward: nav.canGoForward(tab),
      windowFocused: uiBlock !== 'window-unfocused' && uiBlock !== 'window-destroyed',
      dialogOpen: uiBlock === 'dialog-open',
      fullscreen: Boolean(rawSample.fullscreen || uiBlock === 'fullscreen'),
      devToolsFocused: uiBlock === 'devtools-focused',
      tabSwitching: this.isTabSwitching,
      windowResizing: this.isWindowResizing,
    });

    if (snap.action === 'start') {
      this.clearStageTimer();
      this.emitStageFrame('start', tab, snap, now);
      this.armReleaseTimer();
    } else if (snap.action === 'update') {
      this.emitStageFrame('update', tab, snap);
      this.armReleaseTimer();
    } else if (snap.action === 'commit') {
      this.clearTimers();
      this.executeCommit(tab, snap);
    } else if (snap.action === 'cancel') {
      this.clearTimers();
      this.emitStageFrame('cancel', tab, snap);
      this.scheduleHideAfterAnimation('cancel');
    } else if (snap.action === 'ignore' && [GESTURE_STATES.TRACKING_BACK, GESTURE_STATES.TRACKING_FORWARD, GESTURE_STATES.DEAD_END].includes(prevState)) {
      this.clearTimers();
      this.emitStageFrame('cancel', tab, snap);
      this.scheduleHideAfterAnimation('cancel');
    }
  }

  armReleaseTimer() {
    this.clearTimers();
    this.releaseTimer = setTimeout(() => {
      this.releaseTimer = null;
      const tab = this.deps.getActiveTab?.();
      const snap = this.recognizer.tick(Date.now());
      if (!tab) {
        this.cancelActive('no-tab');
        return;
      }
      if (snap.action === 'commit') {
        this.executeCommit(tab, snap);
      } else if (snap.action === 'cancel') {
        this.emitStageFrame('cancel', tab, snap);
        this.scheduleHideAfterAnimation('cancel');
      }
    }, this.recognizer.config.releaseIdleMs + 5);
    this.releaseTimer.unref?.();
  }

  emitStageFrame(phase, tab, snap, inputReceivedAt) {
    const win = this.deps.getWin?.();
    const bounds = win && !win.isDestroyed() ? win.getContentBounds() : { width: 1280, height: 720 };
    const th = this.deps.getToolbarHeight?.() || 94;
    this.sendUiFrame({
      phase,
      direction: snap.direction,
      progress: snap.progress,
      travel: snap.travel,
      velocity: snap.velocity,
      pointerY: snap.pointerY,
      deadEnd: snap.deadEnd,
      reducedMotion: this.getReducedMotion(),
      commitDistance: snap.commitDistance,
      toolbarHeight: th,
      viewWidth: bounds.width,
      viewHeight: Math.max(200, bounds.height - th),
      ...(phase === 'start' ? { inputReceivedAt } : {}),
    }, tab?.kind || 'internal');
  }

  executeCommit(tab, snap) {
    const nav = this.deps.getNavigationService?.();
    this.emitStageFrame('commit', tab, snap);
    const ok = snap.direction === 'back' ? nav?.goBack(tab) : nav?.goForward(tab);
    if (!ok) this.emitStageFrame('cancel', tab, snap);
    this.scheduleHideAfterAnimation(ok ? 'commit' : 'cancel');
  }

  scheduleHideAfterAnimation(phase) {
    this.clearStageTimer();
    const duration = this.getReducedMotion() ? gestureReleaseDuration.reduced : Object.getOwnPropertyDescriptor(gestureReleaseDuration, phase)?.value;
    // The live page can load before the fade finishes. Keep the native overlay
    // around for the final transparent frame, with a short scheduling margin.
    this.stageHideTimer = setTimeout(() => {
      this.stageHideTimer = null;
      this.sendUiFrame({ phase: 'clear' });
    }, duration + 65);
    this.stageHideTimer.unref?.();
  }

  animateButtonStep(tab, direction) {
    const s = this.deps.getSettings?.() || {};
    if (s.animateHistoryNavigation === false || this.getReducedMotion() || !tab) return;
    const win = this.deps.getWin?.();
    const bounds = win && !win.isDestroyed() ? win.getContentBounds() : { width: 1280, height: 720 };
    const th = this.deps.getToolbarHeight?.() || 94;
    this.sendUiFrame({
      phase: 'button-step',
      direction,
      progress: 1,
      deadEnd: false,
      reducedMotion: false,
      toolbarHeight: th,
      viewWidth: bounds.width,
      viewHeight: Math.max(200, bounds.height - th),
    }, tab.kind);
    this.scheduleHideAfterAnimation('button-step');
  }

  cancelActive(reason = 'reset') {
    this.clearTimers();
    this.recognizer.reset();
    this.clearStageTimer();
    this.sendUiFrame({ phase: 'clear', reason });
  }

  clearPreviews() {
    for (const timer of this.captureTimers.values()) clearTimeout(timer);
    this.captureTimers.clear();
    this.deps.snapshotStore?.clearAll();
    this.cancelActive('clear-previews');
  }
}

module.exports = { GestureController };
