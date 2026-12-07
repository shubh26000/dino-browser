'use strict';

const gestureReleaseDuration = Object.freeze({ commit: 205, cancel: 175, 'button-step': 180, reduced: 90 });

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function easeOutCubic(t) {
  const p = clamp(t, 0, 1);
  return 1 - Math.pow(1 - p, 3);
}

// Damped spring curve with <= 8% overshoot
function cancelSpringCurve(t) {
  const p = clamp(t, 0, 1);
  if (p >= 1) return 1;
  return 1 - Math.exp(-5.4 * p) * Math.cos(4.2 * p);
}

function computeTrackingFrame(params = {}) {
  const {
    direction = 'back',
    progress = 0,
    viewWidth = 1280,
    viewHeight = 720,
    pointerY = 360,
    deadEnd = false,
    reducedMotion = false,
    popBoost = 0,
  } = params;

  const w = Math.max(320, viewWidth || 1280);
  const h = Math.max(200, viewHeight || 720);
  const p = Math.max(0, progress || 0);
  const sign = direction === 'back' ? 1 : -1;

  if (reducedMotion) {
    return {
      currentX: 0,
      targetX: 0,
      targetScale: 1,
      targetOpacity: 0,
      shadowOpacity: 0,
      waveDepth: 0,
      waveHeight: 160,
      waveCenterY: clamp(pointerY, 90, Math.max(90, h - 90)),
      arrowOpacity: deadEnd ? 0 : (p >= 1 ? 1 : 0.65),
      arrowPopScale: 1,
      waveBright: p >= 1,
    };
  }

  let currentX;
  if (deadEnd) {
    currentX = sign * Math.min(40, 40 * easeOutCubic(clamp(p, 0, 1)));
  } else {
    // Exponential resistance reaching ~30% viewWidth at p = 1.5
    currentX = sign * (0.30 * w * (1 - Math.exp(-1.55 * p)));
  }

  const pClamped = clamp(p, 0, 1);
  const targetOffsetMag = deadEnd ? 0 : (0.26 * w * 0.30 * (1 - pClamped));
  const targetX = deadEnd ? 0 : -sign * targetOffsetMag;
  const targetScale = deadEnd ? 1 : (0.97 + 0.03 * pClamped);
  const targetOpacity = deadEnd ? 0 : (0.78 + 0.22 * pClamped);
  const shadowOpacity = deadEnd ? 0 : clamp(0.08 + p * 0.24, 0, 0.38);

  const waveHeight = deadEnd ? clamp(h * 0.22, 110, 150) : clamp(h * 0.30, 150, 260);
  const halfH = waveHeight * 0.5;
  const waveCenterY = clamp(Number.isFinite(pointerY) ? pointerY : h * 0.5, halfH + 12, Math.max(halfH + 12, h - halfH - 12));
  const waveDepth = deadEnd
    ? 22 * easeOutCubic(pClamped)
    : 56 * easeOutCubic(clamp(p / 1.15, 0, 1.15));

  const arrowOpacity = deadEnd ? 0 : clamp((p - 0.12) / 0.48, 0, 1);
  const arrowPopScale = 1 + 0.12 * clamp(popBoost, 0, 1);

  return {
    currentX,
    targetX,
    targetScale,
    targetOpacity,
    shadowOpacity,
    waveDepth,
    waveHeight,
    waveCenterY,
    arrowOpacity,
    arrowPopScale,
    waveBright: !deadEnd && p >= 1,
  };
}

function computeWaveSvgPath({ side = 'left', depth = 0, centerY = 300, height = 200, viewWidth = 1280 }) {
  const d = Math.max(0, depth);
  const h = Math.max(60, height);
  const half = h * 0.5;
  const top = centerY - half;
  const bottom = centerY + half;
  const edgeX = side === 'left' ? 0 : viewWidth;
  const peakX = side === 'left' ? d : viewWidth - d;
  const c1y = top + h * 0.24;
  const c2y = centerY - h * 0.20;
  const c3y = centerY + h * 0.20;
  const c4y = bottom - h * 0.24;
  return [
    `M ${edgeX} ${top.toFixed(1)}`,
    `C ${edgeX} ${c1y.toFixed(1)}, ${peakX.toFixed(1)} ${c2y.toFixed(1)}, ${peakX.toFixed(1)} ${centerY.toFixed(1)}`,
    `C ${peakX.toFixed(1)} ${c3y.toFixed(1)}, ${edgeX} ${c4y.toFixed(1)}, ${edgeX} ${bottom.toFixed(1)}`,
    'Z',
  ].join(' ');
}

// A short, time-based follow keeps the indicator moving between uneven wheel samples.
function followGestureValue(current, target, elapsedMs, tolerance) {
  if (Math.abs(target - current) <= tolerance) return target;
  const next = current + (target - current) * -Math.expm1(-Math.max(0, elapsedMs) / 19);
  return Math.abs(target - next) <= tolerance ? target : next;
}

function releaseGestureIndicator(start, mode, fraction) {
  const t = clamp(fraction, 0, 1);
  const blend = t * t * (3 - 2 * t);
  const remaining = 1 - blend;
  return {
    depth: mode === 'commit' && start.depth > 0 ? start.depth + 14 * blend : start.depth * remaining,
    waveOpacity: start.waveOpacity * remaining,
    shadowOpacity: start.shadowOpacity * remaining,
    arrowOpacity: start.arrowOpacity * remaining,
  };
}

const gesturePhysics = {
  clamp,
  easeOutCubic,
  cancelSpringCurve,
  computeTrackingFrame,
  computeWaveSvgPath,
  gestureReleaseDuration,
  followGestureValue,
  releaseGestureIndicator,
};

if (typeof module === 'object' && module.exports) module.exports = gesturePhysics;
else window.DinoGesturePhysics = gesturePhysics;
