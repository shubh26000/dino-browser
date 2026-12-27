'use strict';

const BUILTIN_RULES = [
  { domain: 'doubleclick.net', category: 'ads' },
  { domain: 'googlesyndication.com', category: 'ads' },
  { domain: 'adservice.google.com', category: 'ads' },
  { domain: 'adnxs.com', category: 'ads' },
  { domain: 'criteo.com', category: 'ads' },
  { domain: 'taboola.com', category: 'ads' },
  { domain: 'outbrain.com', category: 'ads' },
  { domain: 'google-analytics.com', category: 'trackers' },
  { domain: 'hotjar.com', category: 'trackers' },
  { domain: 'segment.io', category: 'trackers' },
  { domain: 'scorecardresearch.com', category: 'trackers' },
  { domain: 'connect.facebook.net', category: 'trackers' },
  { domain: 'pixel.facebook.com', category: 'trackers' },
  { domain: 'analytics.tiktok.com', category: 'trackers' },
];

const TRACKING_PARAMETERS = new Set([
  'fbclid',
  'gclid',
  'dclid',
  'gbraid',
  'wbraid',
  'msclkid',
  'mc_eid',
  'igshid',
  'vero_id',
  'ref_src',
  'campaign_id',
]);

function hostFromUrl(value) {
  try {
    return new URL(value).hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  } catch {
    return '';
  }
}

function matchesDomain(host, domain) {
  const normalizedHost = typeof host === 'string'
    ? host.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '')
    : '';
  const normalizedDomain = typeof domain === 'string'
    ? domain.toLowerCase().replace(/\.+$/, '')
    : '';
  if (!normalizedHost || !normalizedDomain) return false;
  return normalizedHost === normalizedDomain || normalizedHost.endsWith(`.${normalizedDomain}`);
}

function isShieldException(topLevelUrl, exceptions = []) {
  const topLevelHost = hostFromUrl(topLevelUrl);
  return exceptions.some((exception) => matchesDomain(topLevelHost, exception));
}

function cleanTrackingParameters(address, preserveSigned = false) {
  let parsed;
  try {
    parsed = new URL(address);
  } catch {
    return address;
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.search || parsed.search === '?') return address;

  if (preserveSigned) for (const key of parsed.searchParams.keys()) {
    if (['signature', 'sig', 'x-amz-signature', 'x-goog-signature'].includes(key.toLowerCase())) return address;
  }
  const rawPairs = parsed.search.slice(1).split('&');
  let changed = false;
  const kept = [];
  for (const pair of rawPairs) {
    if (!pair) continue;
    const eqIndex = pair.indexOf('=');
    const rawKey = eqIndex >= 0 ? pair.slice(0, eqIndex) : pair;
    let decodedKey;
    try {
      decodedKey = decodeURIComponent(rawKey.replace(/\+/g, ' ')).toLowerCase();
    } catch {
      decodedKey = rawKey.toLowerCase();
    }
    if (TRACKING_PARAMETERS.has(decodedKey) || decodedKey.startsWith('utm_')) {
      changed = true;
    } else {
      kept.push(pair);
    }
  }
  if (!changed) return address;
  parsed.search = kept.length ? `?${kept.join('&')}` : '';
  return parsed.href;
}

function isLocalHost(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (
    host === 'localhost'
    || host.endsWith('.localhost')
    || host.endsWith('.local')
    || host === '::1'
    || (host.includes(':') && (host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:')))
  ) return true;

  const octets = host.split('.').map(Number);
  if (octets.length !== 4 || octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return !host.includes('.');
  }
  return octets[0] === 10
    || octets[0] === 127
    || (octets[0] === 169 && octets[1] === 254)
    || (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31)
    || (octets[0] === 192 && octets[1] === 168);
}

function upgradeToHttps(address) {
  let parsed;
  try {
    parsed = new URL(address);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' || isLocalHost(parsed.hostname)) return null;

  const fallbackUrl = parsed.href;
  parsed.protocol = 'https:';
  if (parsed.port === '80') parsed.port = '';
  return { redirectUrl: parsed.href, fallbackUrl };
}

function findBlockRule(host, customBlockedHosts = []) {
  return BUILTIN_RULES.find((rule) => matchesDomain(host, rule.domain))
    || (customBlockedHosts.some((domain) => matchesDomain(host, domain))
      ? { domain: customBlockedHosts.find((domain) => matchesDomain(host, domain)), category: 'custom' }
      : null);
}

function sanitizeUserAgentString(ua) {
  if (typeof ua !== 'string') return '';
  return ua
    .replace(/\s+(?:dino-browser|chromium-desktop-browser|Chromium Browser|Dino Browser)\/\S+/gi, '')
    .replace(/\s+Electron\/\S+/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function evaluateRequest(details, settings = {}) {
  const isMainFrame = details.resourceType === 'mainFrame';
  let parsed;
  try {
    parsed = new URL(details.url);
  } catch {
    return { type: 'allow' };
  }
  if (!['http:', 'https:', 'ws:', 'wss:'].includes(parsed.protocol)) {
    return { type: 'allow' };
  }

  if (isMainFrame && ['http:', 'https:'].includes(parsed.protocol)) {
    if (
      settings.shieldsEnabled === false
      || isShieldException(details.url, settings.shieldExceptions || [])
    ) {
      return { type: 'allow' };
    }
    const cleanedUrl = settings.urlCleaning === false
      ? details.url
      : cleanTrackingParameters(details.url);
    if (cleanedUrl !== details.url) {
      return { type: 'redirect', redirectUrl: cleanedUrl, reason: 'tracking-parameters' };
    }
    if (settings.httpsFirst !== false) {
      const upgrade = upgradeToHttps(details.url);
      if (upgrade) return { type: 'redirect', ...upgrade, reason: 'https-first' };
    }
    return { type: 'allow' };
  }

  if (
    settings.shieldsEnabled === false
    || isShieldException(
      settings.topLevelUrl || details.topLevelUrl || details.initiatorOrigin || details.referrer,
      settings.shieldExceptions || [],
    )
  ) {
    return { type: 'allow' };
  }

  const rule = findBlockRule(parsed.hostname, settings.customBlockedHosts || []);
  if (rule?.category === 'ads' && settings.adsBlocking === false) return { type: 'allow' };
  if (rule?.category === 'trackers' && settings.trackersBlocking === false) return { type: 'allow' };
  if (!rule) return { type: 'allow' };
  return { type: 'block', category: rule.category, domain: rule.domain };
}

function downloadWarning(filename, mime = '') {
  if (/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/u.test(filename)) return 'disguised';
  const extensions = new Set(['exe', 'scr', 'com', 'msi', 'msix', 'cmd', 'bat', 'ps1', 'vbs', 'js', 'jse',
    'lnk', 'hta', 'jar', 'apk', 'dmg', 'pkg', 'app', 'command', 'sh', 'reg', 'url', 'desktop',
    'deb', 'rpm', 'appimage', 'flatpak', 'flatpakref', 'snap', 'run', 'msp', 'cpl', 'inf', 'wsf', 'vbe', 'wsh', 'iso', 'img', 'xapk', 'pif', 'scf']);
  const parts = filename.toLowerCase().split('.').slice(1);
  return parts.some(part => extensions.has(part.trim())) ||
    ['application/x-msdownload', 'application/x-msdos-program', 'application/java-archive',
      'application/vnd.android.package-archive', 'application/x-apple-diskimage', 'application/x-executable',
      'application/x-sh', 'application/x-pie-executable', 'application/vnd.debian.binary-package', 'application/x-deb',
      'application/x-rpm', 'application/vnd.appimage', 'application/x-sharedlib'].includes(mime.split(';')[0].trim().toLowerCase())
    ? 'software' : '';
}

module.exports = {
  downloadWarning,
  BUILTIN_RULES,
  cleanTrackingParameters,
  evaluateRequest,
  isLocalHost,
  isShieldException,
  matchesDomain,
  sanitizeUserAgentString,
  upgradeToHttps,
};
