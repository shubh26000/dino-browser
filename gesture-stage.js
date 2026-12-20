/* global performance cancelAnimationFrame */
'use strict';

window.createDinoGestureStage = function createDinoGestureStage(root) {
  if (!root) return null;
  const { clamp, computeTrackingFrame, computeWaveSvgPath, followGestureValue,
    gestureReleaseDuration, releaseGestureIndicator } = window.DinoGesturePhysics;

  const edgeShadow = document.createElement('div');
  edgeShadow.className = 'gesture-edge-shadow';

  const waveSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  waveSvg.setAttribute('class', 'gesture-wave-svg');
  waveSvg.setAttribute('aria-hidden', 'true');
  const wavePath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  wavePath.setAttribute('class', 'gesture-wave-path');
  waveSvg.append(wavePath);

  const arrowBadge = document.createElement('div');
  arrowBadge.className = 'gesture-wave-arrow';
  const arrowSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  arrowSvg.setAttribute('viewBox', '0 0 24 24');
  arrowSvg.setAttribute('width', '20');
  arrowSvg.setAttribute('height', '20');
  arrowSvg.setAttribute('fill', 'none');
  arrowSvg.setAttribute('stroke', 'currentColor');
  arrowSvg.setAttribute('stroke-width', '2.5');
  arrowSvg.setAttribute('stroke-linecap', 'round');
  arrowSvg.setAttribute('stroke-linejoin', 'round');
  const arrowPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  arrowSvg.append(arrowPath);
  arrowBadge.append(arrowSvg);

  root.replaceChildren(edgeShadow, waveSvg, arrowBadge);
  const inOverlay = root.classList.contains('overlay-mode');
  const stats = {
    lastPhase: 'idle', frames: 0, frameDeltas: [], maxFrameDeltaMs: 0, firstTrackingFrameMs: null,
  };
  window.__dinoGestureStats = stats;

  let trackingRaf = null;
  let releaseRaf = null;
  let latest = null;
  let displayed = null;
  let indicator = null;
  let viewBox = '';
  let path = '';
  let side = '';
  let startInputAt = null;

  function paint(frame, visual) {
    const bounds = '0 0 ' + frame.viewWidth + ' ' + frame.viewHeight;
    if (viewBox !== bounds) {
      viewBox = bounds;
      waveSvg.setAttribute('viewBox', viewBox);
    }
    const nextSide = frame.direction === 'forward' ? 'right' : 'left';
    if (side !== nextSide) {
      side = nextSide;
      edgeShadow.classList.toggle('right-side', side === 'right');
      arrowPath.setAttribute('d', side === 'right' ? 'M9 18l6-6-6-6' : 'M15 18l-6-6 6-6');
    }
    const shape = visual.depth > 0 && visual.waveOpacity > 0
      ? computeWaveSvgPath({
        side, depth: visual.depth, centerY: visual.centerY, height: visual.height, viewWidth: frame.viewWidth,
      }) : '';
    if (shape !== path) {
      path = shape;
      wavePath.setAttribute('d', path);
    }
    waveSvg.style.opacity = String(visual.waveOpacity);
    wavePath.classList.toggle('ready', visual.ready);
    edgeShadow.style.opacity = String(visual.shadowOpacity);
    arrowBadge.style.opacity = String(visual.arrowOpacity);
    arrowBadge.classList.toggle('ready', visual.ready);
    const reveal = frame.reducedMotion ? 1 : clamp(visual.depth / 64, 0, 1);
    arrowSvg.style.transform = 'scale(' + (0.72 + reveal * 0.28).toFixed(3) + ')';
    const inset = frame.reducedMotion ? 16 : clamp(visual.depth * 0.45 - 10, 6, 26);
    const x = side === 'right' ? frame.viewWidth - inset - 32 : inset;
    const y = visual.centerY - 16;
    arrowBadge.style.transform = 'translate3d(' + x.toFixed(2) + 'px, ' + y.toFixed(2) + 'px, 0)';
  }

  function readVisual(frame, progress, pointerY) {
    const values = computeTrackingFrame({ ...frame, progress, pointerY });
    return {
      depth: values.waveDepth,
      height: values.waveHeight,
      centerY: frame.reducedMotion ? frame.viewHeight / 2 : values.waveCenterY,
      ready: !frame.deadEnd && frame.progress >= 1,
      waveOpacity: frame.reducedMotion ? 0 : 1,
      shadowOpacity: values.shadowOpacity * clamp(progress * 3, 0, 1),
      arrowOpacity: values.arrowOpacity,
    };
  }

  function stopTracking() {
    if (trackingRaf !== null) cancelAnimationFrame(trackingRaf);
    trackingRaf = null;
  }

  function stopRelease() {
    if (releaseRaf !== null) cancelAnimationFrame(releaseRaf);
    releaseRaf = null;
  }

  function hideStage() {
    stopTracking();
    stopRelease();
    root.hidden = true;
    latest = null;
    displayed = null;
    indicator = null;
    startInputAt = null;
    waveSvg.style.opacity = '0';
    edgeShadow.style.opacity = '0';
    arrowBadge.style.opacity = '0';
    stats.lastPhase = 'clear';
  }

  function track(now) {
    trackingRaf = null;
    if (!latest) return;
    const targetProgress = Math.max(0, latest.progress || 0);
    const targetY = Number.isFinite(latest.pointerY) ? latest.pointerY : latest.viewHeight / 2;
    const elapsed = displayed ? clamp(now - displayed.time, 0, 32) : 16;
    const progress = latest.reducedMotion ? targetProgress
      : followGestureValue(displayed?.progress ?? 0, targetProgress, elapsed, 0.002);
    const pointerY = latest.reducedMotion ? targetY
      : followGestureValue(displayed?.pointerY ?? targetY, targetY, elapsed, 0.3);
    if (!displayed && startInputAt !== null) stats.firstTrackingFrameMs = Math.max(0, Date.now() - startInputAt);
    displayed = { progress, pointerY, time: now };
    indicator = readVisual(latest, progress, pointerY);
    paint(latest, indicator);
    if (progress !== targetProgress || pointerY !== targetY) trackingRaf = requestAnimationFrame(track);
  }

  function settle(frame) {
    stopTracking();
    stopRelease();
    const mode = frame.phase;
    // Use the indicator that was actually painted. A queued wheel sample must
    // not jump to its unpainted position when the user lifts their fingers.
    const start = mode === 'button-step'
      ? { ...readVisual(frame, 0.35, frame.viewHeight / 2), waveOpacity: 0.65, arrowOpacity: 0, shadowOpacity: 0 }
      : indicator || readVisual(latest || frame, 0, frame.pointerY);
    const duration = frame.reducedMotion ? gestureReleaseDuration.reduced : Object.getOwnPropertyDescriptor(gestureReleaseDuration, mode)?.value;
    const startTime = performance.now();
    let previousTime = startTime;
    paint(frame, start);

    function tick(now) {
      const delta = Math.max(0, now - previousTime);
      previousTime = now;
      stats.frames += 1;
      if (stats.frameDeltas.length < 120) stats.frameDeltas.push(delta);
      stats.maxFrameDeltaMs = Math.max(stats.maxFrameDeltaMs, delta);

      const fraction = clamp((now - startTime) / duration, 0, 1);
      paint(frame, { ...start, ...releaseGestureIndicator(start, mode, fraction) });
      if (fraction < 1) releaseRaf = requestAnimationFrame(tick);
      else hideStage();
    }
    releaseRaf = requestAnimationFrame(tick);
  }

  return {
    update(frame) {
      if (!frame || frame.phase === 'clear') {
        hideStage();
        return;
      }
      if (frame.phase === 'start' || (frame.phase === 'update' && !latest)) {
        hideStage();
        stats.frames = 0;
        stats.frameDeltas = [];
        stats.maxFrameDeltaMs = 0;
        stats.firstTrackingFrameMs = null;
        startInputAt = Number.isFinite(frame.inputReceivedAt) ? frame.inputReceivedAt : null;
      }
      stats.lastPhase = frame.phase;
      if (!inOverlay) root.style.top = Math.max(0, frame.toolbarHeight ?? 94) + 'px';
      root.hidden = false;

      if (frame.phase === 'start' || frame.phase === 'update') {
        stopRelease();
        latest = frame;
        if (trackingRaf === null) trackingRaf = requestAnimationFrame(track);
      } else {
        settle(frame);
      }
    },
  };
};
