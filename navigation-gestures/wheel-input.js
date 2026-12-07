'use strict';

const PIXEL = 0;
const LINE = 1;
const LEGACY_DIP_PER_LINE = 24;
const LEGACY_MAX_DIP_PER_EVENT = 48;

function normalizeWheelDeltas({ dx, dy, deltaMode = PIXEL }, legacyLineScroll = false) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  if (deltaMode === PIXEL) return { dx, dy };
  if (deltaMode !== LINE || !legacyLineScroll) return null;
  const scale = (delta) => Math.sign(delta) * Math.min(Math.abs(delta) * LEGACY_DIP_PER_LINE, LEGACY_MAX_DIP_PER_EVENT);
  return { dx: scale(dx), dy: scale(dy) };
}

function resolveWheelInput(sample, settings) {
  const continuous = settings.swipeNavigationEnabled !== false;
  const mouseWheel = settings.swipeMouseWheelNavigation === true;
  const deltas = normalizeWheelDeltas(sample, mouseWheel || (continuous && settings.swipeLegacyLineScroll === true));
  if (!deltas) return null;
  const magnitude = Math.abs(sample.dx);
  const notchMinimum = sample.deltaMode === LINE ? 1 : 56;
  const allowSingleStep = mouseWheel && magnitude >= notchMinimum && magnitude >= 4 * Math.abs(sample.dy);
  const allowContinuous = continuous && (sample.deltaMode !== LINE || settings.swipeLegacyLineScroll === true);
  return { ...deltas, allowSingleStep, allowContinuous };
}

module.exports = { normalizeWheelDeltas, resolveWheelInput };
