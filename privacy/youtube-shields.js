'use strict';

const { getSiteKey } = require('./policy-store');

const YOUTUBE_AD_KEYS = ['adPlacements', 'playerAds', 'adSlots', 'adBreakHeartbeatParams'];

function isYouTubeHostOrUrl(urlOrHost) {
  const siteKey = getSiteKey(urlOrHost);
  return siteKey === 'youtube.com' || siteKey === 'youtu.be' || siteKey === 'youtube-nocookie.com';
}

function pruneYouTubeAdProperties(target, depth = 0) {
  if (!target || typeof target !== 'object' || depth > 5) return false;
  let prunedCount = 0;

  if (Array.isArray(target)) {
    for (let i = target.length - 1; i >= 0; i -= 1) {
      // eslint-disable-next-line security/detect-object-injection -- Numeric array index, not a property name.
      const item = target[i];
      if (item && typeof item === 'object' && ('adSlotRenderer' in item || 'promotedSparklesWebRenderer' in item || 'displayAdRenderer' in item)) {
        target.splice(i, 1);
        prunedCount += 1;
      } else if (pruneYouTubeAdProperties(item, depth + 1)) {
        prunedCount += 1;
      }
    }
    return prunedCount > 0;
  }

  for (const key of YOUTUBE_AD_KEYS) {
    if (Object.hasOwn(target, key)) {
      // eslint-disable-next-line security/detect-object-injection -- Fixed list of content fields on the current object.
      if (Array.isArray(target[key]) && target[key].length > 0) prunedCount += 1;
      // eslint-disable-next-line security/detect-object-injection -- Fixed list of content fields on the current object.
      else if (target[key]) prunedCount += 1;
      // eslint-disable-next-line security/detect-object-injection -- Fixed list of content fields on the current object.
      if (Array.isArray(target[key])) target[key] = [];
      // eslint-disable-next-line security/detect-object-injection -- Fixed list of content fields on the current object.
      else delete target[key];
    }
  }

  for (const key of ['playerResponse', 'response', 'contents', 'twoColumnWatchNextResults', 'richGridRenderer']) {
    // eslint-disable-next-line security/detect-object-injection -- Fixed list of content fields on the current object.
    if (Object.hasOwn(target, key) && target[key] && typeof target[key] === 'object') {
      // eslint-disable-next-line security/detect-object-injection -- Fixed list of content fields on the current object.
      if (pruneYouTubeAdProperties(target[key], depth + 1)) prunedCount += 1;
    }
  }
  return prunedCount > 0;
}

module.exports = {
  YOUTUBE_AD_KEYS,
  isYouTubeHostOrUrl,
  pruneYouTubeAdProperties,
};
