'use strict';

const { cleanTrackingParameters } = require('../shields');

const EXPANDED_TRACKING_PARAMS = new Set([
  'fbclid', 'gclid', 'dclid', 'gbraid', 'wbraid', 'msclkid', 'mc_eid',
  'igshid', 'vero_id', 'ref_src', 'campaign_id', 'yclid', '_hsenc', '_hsmi',
  'mkt_tok', 'oly_enc_id', 'oly_anon_id', 'rb_clickid', 's_cid', 'wickedid',
  'twclid', 'ttclid', 'irclickid', 'li_fat_id', 'spm', 'scm', 'zanpid',
  'epik', 's_kwcid', 'icid', '__s', 'ml_subscriber', 'ml_subscriber_hash',
]);

const BOUNCE_RULES = [
  { host: 'www.google.com', path: '/url', param: 'q' },
  { host: 'www.google.com', path: '/url', param: 'url' },
  { host: 'l.facebook.com', path: '/l.php', param: 'u' },
  { host: 'lm.facebook.com', path: '/l.php', param: 'u' },
  { host: 'www.youtube.com', path: '/redirect', param: 'q' },
  { host: 'out.reddit.com', path: '/', param: 'url' },
  { host: 'gate.sc', path: '/', param: 'url' },
  { host: 'slack-redir.net', path: '/link', param: 'url' },
  { host: 'links.duckduckgo.com', path: '/d.js', param: 'uddg' },
];

function stripAllTrackingParams(address) {
  let cleaned = cleanTrackingParameters(address);
  let parsed;
  try {
    parsed = new URL(cleaned);
  } catch {
    return cleaned;
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.search || parsed.search === '?') return cleaned;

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
    if (EXPANDED_TRACKING_PARAMS.has(decodedKey) || decodedKey.startsWith('utm_')) {
      changed = true;
    } else {
      kept.push(pair);
    }
  }
  if (!changed) return cleaned;
  parsed.search = kept.length ? `?${kept.join('&')}` : '';
  cleaned = parsed.href;
  return cleaned;
}

function debounceUrl(address, seenUrls = null) {
  let parsed;
  try {
    parsed = new URL(address);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) return null;
  const host = parsed.hostname.toLowerCase();
  for (const rule of BOUNCE_RULES) {
    if (host === rule.host && (parsed.pathname === rule.path || rule.path === '/')) {
      const target = parsed.searchParams.get(rule.param);
      if (!target) continue;
      try {
        const dest = new URL(target);
        if (!['http:', 'https:'].includes(dest.protocol)) continue;
        if (dest.href === address || (seenUrls && seenUrls.has(dest.href))) continue;
        return stripAllTrackingParams(dest.href);
      } catch {
        continue;
      }
    }
  }
  return null;
}

function deAmpUrl(address, seenUrls = null) {
  let parsed;
  try {
    parsed = new URL(address);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) return null;
  const host = parsed.hostname.toLowerCase();

  // Google AMP Cache pattern: https://<host-with-dashes>.cdn.ampproject.org/c/s/<canonical...> or /c/<canonical...>
  if (host.endsWith('.cdn.ampproject.org') || host === 'cdn.ampproject.org') {
    const match = parsed.pathname.match(/^\/[cvw]\/(s\/)?([^?#]+)/i);
    if (match) {
      const proto = match[1] ? 'https://' : 'http://';
      const candidate = `${proto}${match[2]}${parsed.search}${parsed.hash}`;
      try {
        const dest = new URL(candidate);
        if (dest.href !== address && !(seenUrls && seenUrls.has(dest.href))) {
          return stripAllTrackingParams(dest.href);
        }
      } catch {
        return null;
      }
    }
  }

  // Google /amp/s/<canonical...> viewer URLs
  if (/^(www\.)?google\./i.test(host) && parsed.pathname.startsWith('/amp/s/')) {
    const target = `https://${parsed.pathname.slice('/amp/s/'.length)}${parsed.search}${parsed.hash}`;
    try {
      const dest = new URL(target);
      if (dest.href !== address && !(seenUrls && seenUrls.has(dest.href))) {
        return stripAllTrackingParams(dest.href);
      }
    } catch {
      return null;
    }
  }

  return null;
}

module.exports = {
  BOUNCE_RULES,
  EXPANDED_TRACKING_PARAMS,
  deAmpUrl,
  debounceUrl,
  stripAllTrackingParams,
};
