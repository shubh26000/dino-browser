'use strict';

const tldts = require('tldts');

const PRIVACY_SCHEMA_VERSION = 1;
const SHIELDS_MODES = new Set(['standard', 'aggressive', 'off']);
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

function getSiteKey(urlOrHost) {
  if (typeof urlOrHost !== 'string' || !urlOrHost.trim()) return '';
  let hostname = urlOrHost.trim();
  if (hostname.includes('://')) {
    try {
      hostname = new URL(hostname).hostname;
    } catch {
      return '';
    }
  }
  hostname = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (!hostname) return '';
  const domain = tldts.getDomain(hostname, { allowPrivateDomains: true });
  return (domain || hostname).toLowerCase();
}

function getHostname(urlOrHost) {
  if (typeof urlOrHost !== 'string' || !urlOrHost.trim()) return '';
  if (urlOrHost.includes('://')) {
    try {
      return new URL(urlOrHost).hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
    } catch {
      return '';
    }
  }
  return urlOrHost.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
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
  let server = DNS_PROVIDERS[provider];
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
    for (const flag of ['adsBlocking', 'trackersBlocking', 'cosmeticFiltering', 'blockPrefetch', 'httpsFirst', 'urlCleaning']) {
      if (typeof override[flag] === 'boolean') item[flag] = override[flag];
    }
    if (WEBRTC_POLICIES.has(override.webrtcPolicy)) item.webrtcPolicy = override.webrtcPolicy;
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
  const override = (host && Object.hasOwn(overrides, host) && overrides[host])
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
    urlCleaning: shieldsActive && (override.urlCleaning ?? settings.urlCleaning !== false),
    webrtcPolicy: override.webrtcPolicy || (WEBRTC_POLICIES.has(settings.webrtcPolicy) ? settings.webrtcPolicy : 'default_public_interface_only'),
    alignLocaleHeaders: settings.alignLocaleHeaders !== false,
  };
}

module.exports = {
  DNS_MODES,
  DNS_PROVIDERS,
  PRIVACY_SCHEMA_VERSION,
  SHIELDS_MODES,
  WEBRTC_POLICIES,
  getEffectiveSitePolicy,
  getHostname,
  getSiteKey,
  isValidHttpsDnsTemplate,
  resolveDnsResolverOptions,
  sanitizeSiteOverrides,
};
