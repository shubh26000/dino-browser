'use strict';

const tldts = require('tldts');

const PRIVACY_SCHEMA_VERSION = 2;
const SHIELDS_MODES = new Set(['standard', 'aggressive', 'off']);
const COOKIE_POLICIES = new Set(['block_third_party', 'block_all', 'allow']);
const FINGERPRINT_MODES = new Set(['standard', 'strict', 'off']);
const REFERRER_POLICIES = new Set(['trim_cross_origin', 'strict', 'default']);
const WEBRTC_POLICIES = new Set([
  'default_public_interface_only',
  'disable_non_proxied_udp',
  'default',
]);
const DNS_MODES = new Set(['automatic', 'secure', 'off']);
const DNS_PROVIDERS = {
  cloudflare: 'https://cloudflare-dns.com/dns-query',
  quad9: 'https://dns.quad9.net/dns-query',
  custom: null,
};

const AUTHORITY_HOST_CACHE_MAX = 1024;
const hostCache = new Map();
const siteKeyCache = new Map();

function setBounded(map, key, value) {
  if (map.size >= AUTHORITY_HOST_CACHE_MAX) {
    const firstKey = map.keys().next().value;
    map.delete(firstKey);
  }
  map.set(key, value);
}

function extractAuthorityFast(urlOrHost) {
  const s = urlOrHost.trim();
  const schemeIdx = s.indexOf('://');
  if (schemeIdx === -1) return s;
  const start = schemeIdx + 3;
  // Bail out to full URL parser for credentials or IPv6 literals or non-http(s)/ws(s)
  let end = s.length;
  for (let i = start; i < s.length; i += 1) {
    const ch = s.charCodeAt(i);
    if (ch === 47 || ch === 63 || ch === 35) { // '/', '?', '#'
      end = i;
      break;
    }
    if (ch === 64 || ch === 91) { // '@', '['
      return null;
    }
  }
  const auth = s.slice(start, end);
  const colonIdx = auth.indexOf(':');
  return colonIdx === -1 ? auth : auth.slice(0, colonIdx);
}

function getHostname(urlOrHost) {
  if (typeof urlOrHost !== 'string' || !urlOrHost) return '';
  const cachedKey = urlOrHost.length <= 256 ? urlOrHost : null;
  if (cachedKey) {
    const hit = hostCache.get(cachedKey);
    if (hit !== undefined) return hit;
  }
  let result = '';
  const trimmed = urlOrHost.trim();
  if (trimmed) {
    if (trimmed.includes('://')) {
      const fastHost = extractAuthorityFast(trimmed);
      if (fastHost !== null) {
        result = fastHost.toLowerCase().replace(/\.+$/, '');
      } else {
        try {
          result = new URL(trimmed).hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
        } catch {
          result = '';
        }
      }
    } else {
      result = trimmed.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
    }
  }
  if (cachedKey) setBounded(hostCache, cachedKey, result);
  return result;
}

function getSiteKey(urlOrHost) {
  const hostname = getHostname(urlOrHost);
  if (!hostname) return '';
  const hit = siteKeyCache.get(hostname);
  if (hit !== undefined) return hit;
  const domain = tldts.getDomain(hostname, { allowPrivateDomains: true });
  const key = (domain || hostname).toLowerCase();
  setBounded(siteKeyCache, hostname, key);
  return key;
}

function isValidHttpsDnsTemplate(value) {
  if (value === null || value === undefined || value === '') return true;
  if (typeof value !== 'string' || value.length > 512) return false;
  try {
    const parsed = new URL(value.replace(/\{\?dns\}/g, ''));
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

function resolveDnsResolverOptions(settings = {}) {
  const mode = DNS_MODES.has(settings.dnsMode) ? settings.dnsMode : 'automatic';
  const provider = Object.hasOwn(DNS_PROVIDERS, settings.dnsProvider) ? settings.dnsProvider : 'cloudflare';
  if (mode === 'off') {
    return {
      enableBuiltInResolver: false,
      secureDnsMode: 'off',
      secureDnsServers: [],
    };
  }
  let server = Object.getOwnPropertyDescriptor(DNS_PROVIDERS, provider)?.value;
  if (provider === 'custom') {
    server = isValidHttpsDnsTemplate(settings.customDnsTemplate) && settings.customDnsTemplate
      ? settings.customDnsTemplate.trim()
      : DNS_PROVIDERS.cloudflare;
  }
  return {
    enableBuiltInResolver: true,
    secureDnsMode: mode,
    secureDnsServers: server ? [server] : [],
  };
}

function sanitizeSiteOverrides(rawOverrides) {
  if (!rawOverrides || typeof rawOverrides !== 'object' || Array.isArray(rawOverrides)) {
    return {};
  }
  const clean = {};
  const entries = Object.entries(rawOverrides).slice(0, 500);
  for (const [rawKey, override] of entries) {
    if (typeof rawKey !== 'string' || !override || typeof override !== 'object' || Array.isArray(override)) continue;
    const key = getHostname(rawKey);
    if (!key || key.length > 253 || key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    const item = {};
    if (SHIELDS_MODES.has(override.mode)) item.mode = override.mode;
    if (COOKIE_POLICIES.has(override.cookiePolicy)) item.cookiePolicy = override.cookiePolicy;
    if (FINGERPRINT_MODES.has(override.fingerprintProtection)) item.fingerprintProtection = override.fingerprintProtection;
    if (REFERRER_POLICIES.has(override.referrerPolicy)) item.referrerPolicy = override.referrerPolicy;
    for (const flag of [
      'adsBlocking',
      'trackersBlocking',
      'cosmeticFiltering',
      'blockPrefetch',
      'httpsFirst',
      'urlCleaning',
      'forgetOnClose',
      'blockScripts',
      'deAmpEnabled',
      'bounceProtectionEnabled',
      'gpcEnabled',
      'blockCookieBanners',
      'allowGoogleLogin',
      'allowFacebookEmbeds',
      'allowTwitterEmbeds',
      'allowLinkedinEmbeds',
      'youtubeAdBlocking',
      'malwareProtection',
    ]) {
      // eslint-disable-next-line security/detect-object-injection -- Fixed list of policy flags.
      if (typeof override[flag] === 'boolean') item[flag] = override[flag];
    }
    if (WEBRTC_POLICIES.has(override.webrtcPolicy)) item.webrtcPolicy = override.webrtcPolicy;
    // eslint-disable-next-line security/detect-object-injection -- Normalized site key with own-property checks or dictionary storage.
    if (Object.keys(item).length > 0) clean[key] = item;
  }
  return clean;
}

function getEffectiveSitePolicy(topLevelUrl, settings = {}) {
  const host = getHostname(topLevelUrl);
  const siteKey = getSiteKey(topLevelUrl);
  const exceptions = Array.isArray(settings.shieldExceptions) ? settings.shieldExceptions : [];
  const inExceptions = Boolean(host && exceptions.some((ex) => host === ex || host.endsWith(`.${ex}`)));
  const overrides = settings.siteOverrides && typeof settings.siteOverrides === 'object' ? settings.siteOverrides : {};
  // eslint-disable-next-line security/detect-object-injection -- Normalized site key with own-property checks or dictionary storage.
  const override = (host && Object.hasOwn(overrides, host) && overrides[host])
    // eslint-disable-next-line security/detect-object-injection -- Normalized site key with own-property checks or dictionary storage.
    || (siteKey && Object.hasOwn(overrides, siteKey) && overrides[siteKey])
    || {};

  const globalMode = settings.shieldsEnabled === false
    ? 'off'
    : (SHIELDS_MODES.has(settings.shieldsMode) ? settings.shieldsMode : 'standard');

  let mode = override.mode || globalMode;
  if (inExceptions && !override.mode) mode = 'off';

  const shieldsActive = mode !== 'off';
  const aggressive = mode === 'aggressive';

  return {
    host,
    siteKey,
    mode,
    shieldsActive,
    aggressive,
    adsBlocking: shieldsActive && (override.adsBlocking ?? settings.adsBlocking !== false),
    trackersBlocking: shieldsActive && (override.trackersBlocking ?? settings.trackersBlocking !== false),
    cosmeticFiltering: shieldsActive && (override.cosmeticFiltering ?? settings.cosmeticFiltering !== false),
    blockPrefetch: shieldsActive && (override.blockPrefetch ?? settings.blockPrefetch !== false),
    httpsFirst: override.httpsFirst ?? settings.httpsFirst !== false,
    httpsUpgradeSubresources: shieldsActive && (aggressive || settings.httpsMode === 'strict'),
    urlCleaning: shieldsActive && (override.urlCleaning ?? settings.urlCleaning !== false),
    deAmpEnabled: shieldsActive && (override.deAmpEnabled ?? settings.deAmpEnabled !== false),
    bounceProtectionEnabled: shieldsActive && (override.bounceProtectionEnabled ?? settings.bounceProtectionEnabled !== false),
    cookiePolicy: !shieldsActive ? 'allow' : (override.cookiePolicy || (COOKIE_POLICIES.has(settings.cookiePolicy) ? settings.cookiePolicy : 'block_third_party')),
    forgetOnClose: override.forgetOnClose ?? Boolean(settings.forgetSitesOnClose),
    gpcEnabled: override.gpcEnabled ?? settings.gpcEnabled !== false,
    dntEnabled: Boolean(settings.dntEnabled),
    referrerPolicy: !shieldsActive ? 'default' : (override.referrerPolicy || (REFERRER_POLICIES.has(settings.referrerPolicy) ? settings.referrerPolicy : 'trim_cross_origin')),
    blockScripts: Boolean(override.blockScripts ?? settings.blockScripts),
    blockCookieBanners: shieldsActive && (override.blockCookieBanners ?? (settings.blockCookieBanners === null || settings.blockCookieBanners === undefined ? aggressive : settings.blockCookieBanners)),
    allowGoogleLogin: Boolean(override.allowGoogleLogin ?? settings.allowGoogleLogin),
    allowFacebookEmbeds: Boolean(override.allowFacebookEmbeds ?? settings.allowFacebookEmbeds),
    allowTwitterEmbeds: Boolean(override.allowTwitterEmbeds ?? settings.allowTwitterEmbeds),
    allowLinkedinEmbeds: Boolean(override.allowLinkedinEmbeds ?? settings.allowLinkedinEmbeds),
    youtubeAdBlocking: shieldsActive && (override.youtubeAdBlocking ?? settings.youtubeAdBlocking !== false),
    fingerprintProtection: !shieldsActive
      ? 'off'
      : (override.fingerprintProtection
        || (FINGERPRINT_MODES.has(settings.fingerprintProtection)
          ? settings.fingerprintProtection
          : (aggressive ? 'strict' : 'standard'))),
    malwareProtection: override.malwareProtection ?? settings.malwareProtection !== false,
    webrtcPolicy: override.webrtcPolicy || (WEBRTC_POLICIES.has(settings.webrtcPolicy) ? settings.webrtcPolicy : 'default_public_interface_only'),
    alignLocaleHeaders: settings.alignLocaleHeaders !== false,
  };
}

module.exports = {
  COOKIE_POLICIES,
  DNS_MODES,
  DNS_PROVIDERS,
  FINGERPRINT_MODES,
  PRIVACY_SCHEMA_VERSION,
  REFERRER_POLICIES,
  SHIELDS_MODES,
  WEBRTC_POLICIES,
  getEffectiveSitePolicy,
  getHostname,
  getSiteKey,
  isValidHttpsDnsTemplate,
  resolveDnsResolverOptions,
  sanitizeSiteOverrides,
};
