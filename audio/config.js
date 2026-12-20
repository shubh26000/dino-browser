'use strict';

const { normalizeSettings } = require('./dsp');

const PROFILES = ['speakers', 'headphones'];
const MAX_SITES = 100;
const MODES = ['off', 'wide', 'virtual'];

function soundSite(value) {
  try {
    if (typeof value !== 'string' || value.length > 2048) return '';
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) ? url.origin : '';
  } catch {
    return '';
  }
}

function normalizeSound(raw = {}) {
  const sites = Object.create(null);
  for (const [key, site] of Object.entries(raw?.sites ?? {}).slice(0, MAX_SITES)) {
    if (soundSite(key) !== key || !site || typeof site !== 'object') continue;
    // eslint-disable-next-line security/detect-object-injection -- Site dictionary keyed by URL origin.
    sites[key] = { allow: site.allow === true, profile: PROFILES.includes(site.profile) ? site.profile : null };
    // eslint-disable-next-line security/detect-object-injection -- Site dictionary keyed by URL origin.
    if (site.eq && typeof site.eq === 'object') sites[key].eq = normalizeSettings(site.eq);
  }
  return {
    version: 1,
    enabled: raw?.enabled === true,
    capsule: ['audio', 'always', 'never'].includes(raw?.capsule) ? raw.capsule : 'audio',
    shortcut: ['KeyS', 'KeyZ', 'off'].includes(raw?.shortcut) ? raw.shortcut : 'KeyS',
    profile: PROFILES.includes(raw?.profile) ? raw.profile : 'speakers',
    // eslint-disable-next-line security/detect-object-injection -- Known audio profile or codec name.
    profiles: Object.fromEntries(PROFILES.map((profile) => [profile, normalizeSettings(raw?.profiles?.[profile])])),
    spatial: MODES.includes(raw?.spatial) ? raw.spatial : 'off',
    width: Number.isFinite(raw?.width) ? Math.min(2, Math.max(0, raw.width)) : 1,
    crossfeed: raw?.crossfeed === true,
    layout: ['auto', 'stereo', '5.1', '7.1'].includes(raw?.layout) ? raw.layout : 'auto',
    sites,
  };
}

function patchSound(previous, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch) || Object.keys(patch).length > 10) throw new TypeError('Invalid sound settings.');
  if (!Object.keys(patch).every((key) => ['enabled', 'capsule', 'shortcut', 'profile', 'profileEq', 'spatial', 'width', 'crossfeed', 'layout'].includes(key))) {
    throw new TypeError('Unknown sound setting.');
  }
  const next = normalizeSound({ ...previous, ...patch });
  if (Object.hasOwn(patch, 'profileEq')) next.profiles[next.profile] = normalizeSettings(patch.profileEq);
  return next;
}

function setSoundSite(sound, origin, action) {
  if (!soundSite(origin) || (soundSite(origin) !== origin)) throw new TypeError('Invalid sound site.');
  // eslint-disable-next-line security/detect-object-injection -- Site dictionary keyed by URL origin.
  if (action === 'remove') delete sound.sites[origin];
  // eslint-disable-next-line security/detect-object-injection -- Site dictionary keyed by URL origin.
  else if (action === 'block') sound.sites[origin] = { allow: false, profile: null };
  // eslint-disable-next-line security/detect-object-injection -- Site dictionary keyed by URL origin.
  else if (action === 'allow') sound.sites[origin] = { allow: true, profile: null };
  // eslint-disable-next-line security/detect-object-injection -- Site dictionary keyed by URL origin.
  else if (action === 'remember') sound.sites[origin] = {
    allow: true, profile: sound.profile, eq: normalizeSettings(sound.profiles[sound.profile]),
  };
  else throw new TypeError('Invalid site audio action.');
  if (Object.keys(sound.sites).length > MAX_SITES) delete sound.sites[Object.keys(sound.sites)[0]];
}

module.exports = { normalizeSound, patchSound, soundSite, setSoundSite };
