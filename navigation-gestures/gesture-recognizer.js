'use strict';

const GESTURE_STATES = {
  IDLE: 'IDLE',
  PENDING: 'PENDING',
  TRACKING_BACK: 'TRACKING_BACK',
  TRACKING_FORWARD: 'TRACKING_FORWARD',
  DEAD_END: 'DEAD_END',
  COMMITTING: 'COMMITTING',
  CANCELLING: 'CANCELLING',
  COOLDOWN: 'COOLDOWN',
  IGNORED: 'IGNORED',
};

const SENSITIVITY_PRESETS = {
  low: { commitScale: 1.25, axisRatio: 1.85, flickVelocity: 1.35 },
  normal: { commitScale: 1.0, axisRatio: 1.55, flickVelocity: 1.05 },
  high: { commitScale: 0.78, axisRatio: 1.35, flickVelocity: 0.85 },
};

const DEFAULT_GESTURE_CONFIG = {
  gestureGapMs: 150,
  axisLockDistance: 12,
  axisRatio: 1.55,
  trackingVerticalCancelRatio: 0.6,
  trackingVerticalCancelCount: 3,
  smoothingAlpha: 0.35,
  commitMinPx: 120,
  commitMaxPx: 260,
  commitWidthRatio: 0.17,
  flickMinTravelPx: 56,
  flickVelocityThreshold: 1.05,
  retractionCancelRatio: 0.25,
  releaseIdleMs: 120,
  cooldownMs: 500,
  typingGuardMs: 400,
  deadEndMaxOffset: 40,
};

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function getEffectiveThresholds(config, viewWidth = 1280, sensitivity = 'normal') {
  const preset = Object.getOwnPropertyDescriptor(SENSITIVITY_PRESETS, sensitivity)?.value || SENSITIVITY_PRESETS.normal;
  const safeWidth = Number.isFinite(viewWidth) && viewWidth > 0 ? viewWidth : 1280;
  const baseCommit = clamp(config.commitWidthRatio * safeWidth, config.commitMinPx, config.commitMaxPx);
  return {
    commitDistance: baseCommit * preset.commitScale,
    axisRatio: preset.axisRatio,
    flickVelocity: preset.flickVelocity,
  };
}

class GestureRecognizer {
  constructor(config = {}) {
    this.config = { ...DEFAULT_GESTURE_CONFIG, ...config };
    this.reset();
  }

  reset() {
    this.state = GESTURE_STATES.IDLE;
    this.direction = null; // 'back' | 'forward'
    this.ignoredReason = null;
    this.pendingDx = 0;
    this.pendingDy = 0;
    this.smoothedDx = 0;
    this.travel = 0;
    this.maxTravel = 0;
    this.velocity = 0;
    this.pointerY = 300;
    this.viewWidth = 1280;
    this.sensitivity = 'normal';
    this.verticalDriftCount = 0;
    this.lastSignedStep = 0;
    this.decayCount = 0;
    this.lastEventAt = -Infinity;
    this.cooldownUntil = -Infinity;
    this.animationUntil = -Infinity;
    this.gestureEndedAt = -Infinity;
    this.hasFreshGap = true;
    this.lastDirectionCanNavigate = true;
    this.lastCommitAt = -Infinity;
    this.wheelSamples = 0;
    this.allowSingleStep = false;
    this.allowContinuous = true;
  }

  setAnimationActive(untilTs) {
    this.animationUntil = Number.isFinite(untilTs) ? untilTs : -Infinity;
  }

  finishAnimation(t) {
    this.animationUntil = -Infinity;
    if (this.state === GESTURE_STATES.COMMITTING || this.state === GESTURE_STATES.CANCELLING) {
      if (t < this.cooldownUntil) {
        this.state = GESTURE_STATES.COOLDOWN;
      } else {
        this.clearTrackingFields();
        this.state = GESTURE_STATES.IDLE;
      }
    }
  }

  shouldSuppressShortcut(t) {
    return (t - this.lastCommitAt) <= this.config.cooldownMs || this.state === GESTURE_STATES.COMMITTING;
  }

  clearTrackingFields() {
    this.direction = null;
    this.ignoredReason = null;
    this.pendingDx = 0;
    this.pendingDy = 0;
    this.smoothedDx = 0;
    this.travel = 0;
    this.maxTravel = 0;
    this.velocity = 0;
    this.verticalDriftCount = 0;
    this.lastSignedStep = 0;
    this.decayCount = 0;
    this.wheelSamples = 0;
    this.allowSingleStep = false;
    this.allowContinuous = true;
  }

  getContextBlockReason(ev) {
    if (ev.enabled === false) return 'disabled';
    if (ev.isTrusted === false) return 'untrusted';
    if (ev.source === 'touchscreen') return 'touchscreen';
    if (ev.ctrl || ev.shift || ev.alt || ev.meta) return 'modifier-key';
    if (ev.composing) return 'ime-composing';
    if (Number.isFinite(ev.lastKeyAt) && ev.lastKeyAt > 0 && (ev.t - ev.lastKeyAt) < this.config.typingGuardMs) {
      return 'typing-guard';
    }
    if (ev.mouseDown) return 'mouse-down';
    if (ev.fullscreen) return 'fullscreen';
    if (ev.dialogOpen) return 'dialog-open';
    if (ev.windowFocused === false) return 'window-unfocused';
    if (ev.devToolsFocused) return 'devtools-focused';
    if (ev.overChrome) return 'over-chrome';
    if (ev.tabSwitching) return 'tab-switching';
    if (ev.windowResizing) return 'window-resizing';
    if (ev.pageConsumed || ev.defaultPrevented) return 'page-consumed';
    return null;
  }

  isMomentumEvent(ev) {
    return typeof ev.momentumPhase === 'string' && ev.momentumPhase !== '' && ev.momentumPhase !== 'none';
  }

  latchIgnored(reason, t) {
    const prevState = this.state;
    this.state = GESTURE_STATES.IGNORED;
    this.ignoredReason = reason;
    this.lastEventAt = t;
    if ([GESTURE_STATES.TRACKING_BACK, GESTURE_STATES.TRACKING_FORWARD, GESTURE_STATES.DEAD_END].includes(prevState)) {
      return this.transitionToCancel(reason, t);
    }
    return this.snapshot('ignore', reason);
  }

  transitionToCancel(reason, t) {
    this.state = GESTURE_STATES.CANCELLING;
    this.ignoredReason = reason;
    this.gestureEndedAt = t;
    this.animationUntil = t + 200;
    return this.snapshot('cancel', reason);
  }

  snapshot(action = 'none', reason = null) {
    const thresholds = getEffectiveThresholds(this.config, this.viewWidth, this.sensitivity);
    const isDeadEnd = this.state === GESTURE_STATES.DEAD_END;
    const rawP = isDeadEnd
      ? clamp(this.travel / this.config.deadEndMaxOffset, 0, 1)
      : (thresholds.commitDistance > 0 ? this.travel / thresholds.commitDistance : 0);
    return {
      action, // 'none' | 'start' | 'update' | 'commit' | 'cancel' | 'ignore'
      state: this.state,
      direction: this.direction,
      travel: this.travel,
      maxTravel: this.maxTravel,
      progress: Math.max(0, rawP),
      velocity: this.velocity,
      pointerY: this.pointerY,
      deadEnd: isDeadEnd,
      commitDistance: thresholds.commitDistance,
      ignoredReason: reason || this.ignoredReason,
    };
  }

  processWheel(rawEvent) {
    const ev = rawEvent || {};
    const t = Number.isFinite(ev.t) ? ev.t : 0;
    const dx = Number.isFinite(ev.dx) ? ev.dx : 0;
    const dy = Number.isFinite(ev.dy) ? ev.dy : 0;
    if (Number.isFinite(ev.pointerY)) this.pointerY = ev.pointerY;
    if (Number.isFinite(ev.viewWidth) && ev.viewWidth > 0) this.viewWidth = ev.viewWidth;
    if (ev.sensitivity) this.sensitivity = ev.sensitivity;

    const gap = t - this.lastEventAt;
    const isFreshStream = gap >= this.config.gestureGapMs;

    if (t < this.cooldownUntil || t < this.animationUntil) {
      this.state = t < this.cooldownUntil ? GESTURE_STATES.COOLDOWN : this.state;
      this.lastEventAt = t;
      return this.snapshot('none', 'cooldown');
    }

    if (this.state === GESTURE_STATES.COOLDOWN || this.state === GESTURE_STATES.COMMITTING || this.state === GESTURE_STATES.CANCELLING) {
      if (isFreshStream) {
        this.clearTrackingFields();
        this.state = GESTURE_STATES.IDLE;
      } else {
        this.lastEventAt = t;
        return this.snapshot('none', 'cooldown');
      }
    }

    if (isFreshStream) {
      this.clearTrackingFields();
      this.state = GESTURE_STATES.IDLE;
      this.hasFreshGap = true;
    }

    const dt = Math.max(1, Number.isFinite(this.lastEventAt) && !isFreshStream ? (t - this.lastEventAt) : 16);
    this.lastEventAt = t;

    if (this.state === GESTURE_STATES.IGNORED) {
      return this.snapshot('none', this.ignoredReason);
    }

    // Momentum events cannot start a gesture; during tracking they only release/ignore cleanly
    if (this.isMomentumEvent(ev)) {
      if (this.state === GESTURE_STATES.IDLE || this.state === GESTURE_STATES.PENDING) {
        return this.latchIgnored('momentum-tail', t);
      }
      return this.release(t, { fromMomentum: true });
    }

    const blockReason = this.getContextBlockReason(ev);
    if (blockReason) {
      return this.latchIgnored(blockReason, t);
    }

    // Explicit OS phase cancellation or end
    if (ev.phase === 'cancelled') {
      if ([GESTURE_STATES.TRACKING_BACK, GESTURE_STATES.TRACKING_FORWARD, GESTURE_STATES.DEAD_END].includes(this.state)) {
        return this.transitionToCancel('phase-cancelled', t);
      }
      this.clearTrackingFields();
      this.state = GESTURE_STATES.IDLE;
      return this.snapshot('none', 'phase-cancelled');
    }
    if (ev.phase === 'ended') {
      if ([GESTURE_STATES.TRACKING_BACK, GESTURE_STATES.TRACKING_FORWARD, GESTURE_STATES.DEAD_END].includes(this.state)) {
        return this.release(t);
      }
      this.clearTrackingFields();
      this.state = GESTURE_STATES.IDLE;
      return this.snapshot('none');
    }

    const thresholds = getEffectiveThresholds(this.config, this.viewWidth, this.sensitivity);
    if (this.state === GESTURE_STATES.IDLE) {
      this.allowSingleStep = ev.allowSingleStep === true;
      this.allowContinuous = ev.allowContinuous !== false;
    }
    if (Math.abs(dx) >= Math.max(1, Math.abs(dy))) {
      this.wheelSamples += Math.max(1, Math.min(8, ev.sampleCount || 1));
    }

    // Direction convention: Chromium DOM WheelEvent dx < 0 means user pulled page rightward => BACK
    // pullDx > 0 = pulling content rightward (toward BACK); pullDx < 0 = pulling leftward (toward FORWARD)
    const pullDx = -dx;

    if (this.state === GESTURE_STATES.IDLE || this.state === GESTURE_STATES.PENDING) {
      this.state = GESTURE_STATES.PENDING;
      this.pendingDx += pullDx;
      this.pendingDy += dy;
      const absX = Math.abs(this.pendingDx);
      const absY = Math.abs(this.pendingDy);

      if (absY >= this.config.axisLockDistance && absX < absY * thresholds.axisRatio) {
        return this.latchIgnored('vertical-scroll', t);
      }
      if (absX < this.config.axisLockDistance) {
        return this.snapshot('none');
      }
      if (absX < absY * thresholds.axisRatio) {
        return this.latchIgnored('diagonal-scroll', t);
      }

      const dir = this.pendingDx > 0 ? 'back' : 'forward';
      const canNavigate = dir === 'back' ? Boolean(ev.canGoBack) : Boolean(ev.canGoForward);
      this.direction = dir;
      this.lastDirectionCanNavigate = canNavigate;
      this.smoothedDx = Math.abs(pullDx);
      this.travel = absX;
      this.maxTravel = this.travel;
      this.velocity = absX / dt;

      if (!canNavigate) {
        this.state = GESTURE_STATES.DEAD_END;
        this.travel = Math.min(this.travel, this.config.deadEndMaxOffset);
        this.maxTravel = this.travel;
        return this.snapshot('start');
      }
      this.state = dir === 'back' ? GESTURE_STATES.TRACKING_BACK : GESTURE_STATES.TRACKING_FORWARD;
      return this.snapshot('start');
    }

    // Active tracking states (TRACKING_BACK | TRACKING_FORWARD | DEAD_END)
    const dir = this.direction;
    const stillValid = dir === 'back' ? Boolean(ev.canGoBack ?? this.lastDirectionCanNavigate) : Boolean(ev.canGoForward ?? this.lastDirectionCanNavigate);
    if (this.state !== GESTURE_STATES.DEAD_END && !stillValid) {
      return this.transitionToCancel('history-invalidated', t);
    }

    if (Math.abs(dy) > Math.abs(dx) * (1 / this.config.trackingVerticalCancelRatio) && Math.abs(dy) > 4) {
      this.verticalDriftCount += 1;
      if (this.verticalDriftCount >= this.config.trackingVerticalCancelCount) {
        return this.transitionToCancel('vertical-drift', t);
      }
    } else {
      this.verticalDriftCount = 0;
    }

    const signedStep = dir === 'back' ? pullDx : -pullDx;
    const alpha = this.config.smoothingAlpha;
    this.smoothedDx = alpha * signedStep + (1 - alpha) * this.smoothedDx;
    this.velocity = 0.5 * (this.smoothedDx / dt) + 0.5 * this.velocity;

    if (this.state === GESTURE_STATES.DEAD_END) {
      this.travel = clamp(this.travel + signedStep * 0.45, 0, this.config.deadEndMaxOffset);
      this.maxTravel = Math.max(this.maxTravel, this.travel);
      if (this.travel <= 0) {
        return this.transitionToCancel('retracted', t);
      }
      return this.snapshot('update');
    }

    this.travel = Math.max(0, this.travel + signedStep);
    if (this.travel > this.maxTravel) {
      this.maxTravel = this.travel;
    } else if (this.maxTravel > 0 && (this.maxTravel - this.travel) / this.maxTravel > this.config.retractionCancelRatio) {
      return this.transitionToCancel('retracted', t);
    }

    if (signedStep > 0 && signedStep <= 24 && this.lastSignedStep > 0 && signedStep <= this.lastSignedStep * 1.02 && this.maxTravel >= this.config.flickMinTravelPx) {
      this.decayCount += 1;
    } else {
      this.decayCount = 0;
    }
    this.lastSignedStep = signedStep;

    if (this.decayCount >= 4 && (this.travel >= thresholds.commitDistance || this.velocity >= thresholds.flickVelocity)) {
      return this.release(t, { fromMomentum: true });
    }

    return this.snapshot('update');
  }

  release(t, _opts = {}) {
    const activeTracking = [GESTURE_STATES.TRACKING_BACK, GESTURE_STATES.TRACKING_FORWARD, GESTURE_STATES.DEAD_END].includes(this.state);
    if (!activeTracking) {
      this.clearTrackingFields();
      this.state = GESTURE_STATES.IDLE;
      this.gestureEndedAt = t;
      return this.snapshot('none');
    }

    if (this.state === GESTURE_STATES.DEAD_END) {
      return this.transitionToCancel('dead-end', t);
    }

    const thresholds = getEffectiveThresholds(this.config, this.viewWidth, this.sensitivity);
    const distanceCommit = this.travel >= thresholds.commitDistance;
    const flickCommit = this.travel >= this.config.flickMinTravelPx && this.velocity >= thresholds.flickVelocity;
    const continuousCommit = this.allowContinuous && this.wheelSamples >= 2 && (distanceCommit || flickCommit);
    const singleStepCommit = this.allowSingleStep && this.wheelSamples === 1;

    if (continuousCommit || singleStepCommit) {
      const committedDir = this.direction;
      this.state = GESTURE_STATES.COMMITTING;
      this.gestureEndedAt = t;
      this.lastCommitAt = t;
      this.cooldownUntil = t + this.config.cooldownMs;
      this.animationUntil = t + 240;
      const snap = this.snapshot('commit');
      snap.direction = committedDir;
      return snap;
    }

    return this.transitionToCancel(this.wheelSamples < 2 ? 'isolated-wheel-step' : 'below-threshold', t);
  }

  tick(now) {
    if (
      [GESTURE_STATES.TRACKING_BACK, GESTURE_STATES.TRACKING_FORWARD, GESTURE_STATES.DEAD_END].includes(this.state)
      && (now - this.lastEventAt) >= this.config.releaseIdleMs
    ) {
      return this.release(now);
    }
    if (this.state === GESTURE_STATES.PENDING && (now - this.lastEventAt) >= this.config.releaseIdleMs) {
      this.clearTrackingFields();
      this.state = GESTURE_STATES.IDLE;
      return this.snapshot('none', 'twitch');
    }
    if ((this.state === GESTURE_STATES.COMMITTING || this.state === GESTURE_STATES.CANCELLING) && now >= this.animationUntil) {
      if (now < this.cooldownUntil) {
        this.state = GESTURE_STATES.COOLDOWN;
      } else {
        this.clearTrackingFields();
        this.state = GESTURE_STATES.IDLE;
      }
      return this.snapshot('none');
    }
    if (this.state === GESTURE_STATES.COOLDOWN && now >= this.cooldownUntil) {
      this.clearTrackingFields();
      this.state = GESTURE_STATES.IDLE;
      return this.snapshot('none');
    }
    return this.snapshot('none');
  }
}

module.exports = {
  GESTURE_STATES,
  SENSITIVITY_PRESETS,
  DEFAULT_GESTURE_CONFIG,
  GestureRecognizer,
  getEffectiveThresholds,
};
