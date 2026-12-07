'use strict';

function normalizeOutputCapabilities(raw = {}) {
  const channels = Number.isInteger(raw?.destinationMaxChannels) && raw.destinationMaxChannels >= 1
    && raw.destinationMaxChannels <= 32 ? raw.destinationMaxChannels : null;
  const sampleRate = Number.isFinite(raw?.sampleRate) && raw.sampleRate >= 8000 && raw.sampleRate <= 384000
    ? raw.sampleRate : null;
  const reportedSpatial = ['on', 'off'].includes(raw?.systemSpatial) ? raw.systemSpatial : 'unknown';
  return { channels, sampleRate, reportedSpatial };
}

function spatialControls(raw, { sourceChannels, profile } = {}) {
  const { channels, sampleRate, reportedSpatial } = normalizeOutputCapabilities(raw);
  const outputLayouts = ['auto'];
  if (channels >= 2) outputLayouts.push('stereo');
  if (channels >= 6) outputLayouts.push('5.1');
  if (channels >= 8) outputLayouts.push('7.1');
  const headphones = profile === 'headphones';
  const virtualSurroundAvailable = headphones && channels >= 2 && [6, 8].includes(sourceChannels);
  const virtualSurroundAllowed = virtualSurroundAvailable && reportedSpatial !== 'on';
  return {
    channels, sampleRate, reportedSpatial, outputLayouts,
    showStereoWidth: channels >= 2,
    showCrossfeed: channels >= 2 && headphones,
    virtualSurroundAvailable,
    virtualSurroundAllowed,
    virtualSurroundDefault: 'off',
  };
}

module.exports = { normalizeOutputCapabilities, spatialControls };
