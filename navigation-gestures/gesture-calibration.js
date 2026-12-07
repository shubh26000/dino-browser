'use strict';

const { GestureRecognizer, DEFAULT_GESTURE_CONFIG } = require('./gesture-recognizer');
const { normalizeWheelDeltas } = require('./wheel-input');

const STEPS = ['back', 'forward', 'back', 'forward'];
const PRESETS = ['low', 'normal', 'high'];
const CALIBRATION_IDLE_MS = 180;
const MAX_SAMPLES = 192;
const MAX_TRIAL_MS = 3000;

function replay(samples, sensitivity) {
  const recognizer = new GestureRecognizer();
  const outputs = samples.map((sample) => recognizer.processWheel({
    ...sample, canGoBack: true, canGoForward: true, sensitivity,
  }));
  const release = recognizer.tick(samples.at(-1).t + DEFAULT_GESTURE_CONFIG.releaseIdleMs);
  return outputs.find(({ action }) => action === 'commit')?.direction
    ?? (release.action === 'commit' ? release.direction : null);
}

class GestureCalibration {
  constructor() {
    this.trials = [];
    this.samples = [];
    this.ignoreUntil = 0;
    this.lastInput = null;
    this.feedback = null;
  }

  status() {
    const complete = this.trials.length === STEPS.length;
    const supported = this.trials.filter(({ input }) => input !== 'command');
    const sensitivity = complete && supported.length
      ? PRESETS.find((preset) => supported.every(({ matches }) => matches.includes(preset)))
      : null;
    const recommendation = sensitivity ? {
      swipeNavigationEnabled: true,
      swipeSensitivity: sensitivity,
      ...(supported.some(({ input }) => input === 'line') ? { swipeLegacyLineScroll: true } : {}),
    } : null;
    return {
      trialCount: this.trials.length,
      totalTrials: STEPS.length,
      direction: STEPS[this.trials.length] || null,
      lastInput: this.lastInput,
      feedback: this.feedback,
      recommendation,
      commandOnly: complete && !supported.length,
    };
  }

  recordWheel(sample, t) {
    if (this.trials.length === STEPS.length || t < this.ignoreUntil || !sample.isTrusted) return false;
    if (!this.samples.length) {
      this.lastInput = sample.deltaMode === 1 ? 'line' : sample.deltaMode === 0 ? 'pixel' : 'page';
      this.feedback = null;
    }
    if (this.samples.length >= MAX_SAMPLES || (this.samples.length && t - this.samples[0].t > MAX_TRIAL_MS)) {
      this.samples = [];
      this.feedback = 'too-long';
      this.ignoreUntil = t + CALIBRATION_IDLE_MS;
      return true;
    }
    this.samples.push({ ...sample, t });
    return true;
  }

  finishWheel(t) {
    const samples = this.samples.splice(0);
    if (!samples.length || this.trials.length === STEPS.length) return;
    const expected = STEPS[this.trials.length];
    const mode = samples[0].deltaMode;
    if (samples.some((sample) => sample.ctrl || sample.shift || sample.alt || sample.meta)) {
      this.feedback = 'modifier';
      return;
    }
    if (mode > 1 || samples.some((sample) => sample.deltaMode !== mode)) {
      this.feedback = 'unsupported';
      return;
    }
    const normalized = samples.map((sample) => ({ ...sample, ...normalizeWheelDeltas(sample, true) }));
    const sumX = normalized.reduce((sum, sample) => sum + sample.dx, 0);
    const sumY = normalized.reduce((sum, sample) => sum + Math.abs(sample.dy), 0);
    if (Math.abs(sumX) < Math.max(12, sumY * 1.35)) {
      this.feedback = 'horizontal';
      return;
    }
    if ((sumX < 0 ? 'back' : 'forward') !== expected) {
      this.feedback = 'direction';
      return;
    }
    const matches = PRESETS.filter((preset) => replay(normalized, preset) === expected);
    if (!matches.length) {
      this.feedback = 'longer';
      return;
    }
    this.trials.push({ input: this.lastInput, matches });
    this.feedback = null;
    this.ignoreUntil = t + 100;
  }

  recordCommand(direction, t) {
    if (this.trials.length === STEPS.length || t < this.ignoreUntil) return;
    this.samples = [];
    this.lastInput = 'command';
    if (direction !== STEPS[this.trials.length]) {
      this.feedback = 'direction';
      return;
    }
    this.trials.push({ input: 'command' });
    this.feedback = null;
    this.ignoreUntil = t + CALIBRATION_IDLE_MS;
  }
}

module.exports = { GestureCalibration, CALIBRATION_IDLE_MS };
