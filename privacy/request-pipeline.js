'use strict';

const { performance } = require('node:perf_hooks');
const { sanitizeUserAgentString, upgradeToHttps } = require('../shields');
const { getEffectiveSitePolicy, getHostname } = require('./policy-store');
const { isThirdParty } = require('./filter-engine');
const { deAmpUrl, debounceUrl, stripAllTrackingParams } = require('./bounce-amp');

const attachedSessions = new WeakMap();
const UPGRADEABLE_SUBRESOURCE_TYPES = new Set([
  'script',
  'stylesheet',
  'image',
  'font',
  'media',
  'xhr',
  'subFrame',
  'object',
]);

function isAllowedSocialSsoHost(urlValue, policy) {
  const host = getHostname(urlValue);
  if (!host || !policy) return false;
  if (policy.allowGoogleLogin && host === 'accounts.google.com') return true;
  if (policy.allowFacebookEmbeds && (host === 'www.facebook.com' || host === 'facebook.com' || host === 'connect.facebook.net')) return true;
  if (policy.allowTwitterEmbeds && host === 'platform.twitter.com') return true;
  if (policy.allowLinkedinEmbeds && (host === 'www.linkedin.com' || host === 'linkedin.com' || host === 'platform.linkedin.com')) return true;
  return false;
}

function setNormalizedHeader(headers, targetName, value) {
  const lowerTarget = targetName.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lowerTarget) {
      // eslint-disable-next-line security/detect-object-injection -- Header name selected from existing headers or a fixed HTTP field.
      delete headers[key];
    }
  }
  // eslint-disable-next-line security/detect-object-injection -- Header name selected from existing headers or a fixed HTTP field.
  headers[targetName] = value;
}

function deleteHeaderCaseInsensitive(headers, targetName) {
  const lowerTarget = targetName.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lowerTarget) {
      // eslint-disable-next-line security/detect-object-injection -- Header name selected from existing headers or a fixed HTTP field.
      delete headers[key];
    }
  }
}

function applyReferrerPolicyHeader(headers, destinationUrl, policy) {
  let refererKey = null;
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === 'referer') {
      refererKey = key;
      break;
    }
  }
  // eslint-disable-next-line security/detect-object-injection -- Header name selected from existing headers or a fixed HTTP field.
  if (!refererKey || !headers[refererKey]) return;
  if (policy.referrerPolicy === 'default') return;

  let refParsed;
  let destParsed;
  try {
    // eslint-disable-next-line security/detect-object-injection -- Header name selected from existing headers or a fixed HTTP field.
    refParsed = new URL(headers[refererKey]);
    destParsed = new URL(destinationUrl);
  } catch {
    return;
  }
  if (refParsed.origin === destParsed.origin) return;

  if (policy.referrerPolicy === 'strict') {
    // eslint-disable-next-line security/detect-object-injection -- Header name selected from existing headers or a fixed HTTP field.
    delete headers[refererKey];
    return;
  }
  // trim_cross_origin: strip referrer on HTTPS->HTTP downgrade; otherwise keep origin + '/' only.
  if (refParsed.protocol === 'https:' && destParsed.protocol === 'http:') {
    // eslint-disable-next-line security/detect-object-injection -- Header name selected from existing headers or a fixed HTTP field.
    delete headers[refererKey];
    return;
  }
  // eslint-disable-next-line security/detect-object-injection -- Header name selected from existing headers or a fixed HTTP field.
  headers[refererKey] = `${refParsed.origin}/`;
}

function parseProtocol(urlValue) {
  if (typeof urlValue !== 'string' || !urlValue) return '';
  if (urlValue.startsWith('https://')) return 'https:';
  if (urlValue.startsWith('http://')) return 'http:';
  if (urlValue.startsWith('wss://')) return 'wss:';
  if (urlValue.startsWith('ws://')) return 'ws:';
  try {
    return new URL(urlValue).protocol;
  } catch {
    return '';
  }
}

function isPrefetchRequest(details, requestHeaders = {}) {
  const secPurpose = String(requestHeaders['Sec-Purpose'] || requestHeaders['sec-purpose'] || '').toLowerCase();
  const purpose = String(requestHeaders.Purpose || requestHeaders.purpose || '').toLowerCase();
  const xMoz = String(requestHeaders['X-Moz'] || requestHeaders['x-moz'] || '').toLowerCase();
  if (secPurpose.includes('prefetch') || secPurpose.includes('prerender') || purpose.includes('prefetch') || xMoz.includes('prefetch')) {
    return true;
  }
  return details.resourceType === 'other' && Boolean(secPurpose || purpose);
}

function runBeforeRequestSteps(details, context) {
  const protocol = parseProtocol(details.url);
  if (!['http:', 'https:', 'ws:', 'wss:'].includes(protocol)) {
    return { action: 'allow' };
  }

  const {
    settings,
    filterEngine,
    malwareGuard,
    bypassedMalwareHosts,
    topLevelUrl,
    allowInsecureHttp,
    seenRedirectUrls,
    attemptedSubresourceUpgrades,
  } = context;
  const policy = getEffectiveSitePolicy(topLevelUrl, settings);

  if (context.protectedSession && ['http:', 'ws:'].includes(protocol)) {
    if (protocol === 'http:' && details.method === 'GET' && details.resourceType === 'mainFrame') {
      return { action: 'redirect', redirectUrl: details.url.replace(/^http:/, 'https:'), reason: 'https-first', policy };
    }
    return { action: 'block', reason: 'insecure', category: 'custom', domain: getHostname(details.url), policy };
  }
  // 1. Offline local malware / phishing host protection (URLhaus bundled + opt-in local cache)
  if (malwareGuard && policy.malwareProtection !== false) {
    const malware = malwareGuard.matchUrl(details.url, bypassedMalwareHosts, details.resourceType === 'mainFrame');
    if (malware.blocked) {
      return {
        action: 'block',
        reason: 'malware',
        category: 'custom',
        domain: malware.domain,
        url: details.url,
        policy,
      };
    }
  }
  // 2. Main-frame URL cleaning, bounce protection, De-AMP, and HTTPS-first upgrade
  if (details.resourceType === 'mainFrame' && ['http:', 'https:'].includes(protocol)) {
    if (policy.urlCleaning) {
      const cleanedUrl = stripAllTrackingParams(details.url);
      if (cleanedUrl !== details.url && !(seenRedirectUrls && seenRedirectUrls.has(cleanedUrl))) {
        seenRedirectUrls?.add(details.url);
        return { action: 'redirect', redirectUrl: cleanedUrl, reason: 'tracking-parameters', policy };
      }
    }
    if (policy.bounceProtectionEnabled) {
      const debounced = debounceUrl(details.url, seenRedirectUrls);
      if (debounced && !(seenRedirectUrls && seenRedirectUrls.has(debounced))) {
        seenRedirectUrls?.add(details.url);
        return { action: 'redirect', redirectUrl: debounced, reason: 'bounce-tracking', policy };
      }
    }
    if (policy.deAmpEnabled) {
      const canonical = deAmpUrl(details.url, seenRedirectUrls);
      if (canonical && !(seenRedirectUrls && seenRedirectUrls.has(canonical))) {
        seenRedirectUrls?.add(details.url);
        return { action: 'redirect', redirectUrl: canonical, reason: 'de-amp', policy };
      }
    }
    if (policy.httpsFirst && !allowInsecureHttp && protocol === 'http:') {
      const upgrade = upgradeToHttps(details.url);
      if (upgrade) {
        return { action: 'redirect', ...upgrade, reason: 'https-first', policy };
      }
    }
    return { action: 'allow', policy };
  }

  // 3. Network filter engine (PSL, resource types, social widgets, optional/custom lists)
  if (filterEngine) {
    const match = filterEngine.matchNetworkRequest({
      url: details.url,
      topLevelUrl,
      resourceType: details.resourceType,
      policy,
    });
    if (match.blocked) {
      return { action: 'block', ...match, policy };
    }
  }

  // 4. Aggressive / Strict HTTPS subresource upgrades (after blocking so blocked ads are never upgraded/fetched)
  if (
    policy.httpsUpgradeSubresources
    && !allowInsecureHttp
    && protocol === 'http:'
    && UPGRADEABLE_SUBRESOURCE_TYPES.has(details.resourceType)
    && !(attemptedSubresourceUpgrades && attemptedSubresourceUpgrades.has(details.url))
  ) {
    const upgrade = upgradeToHttps(details.url);
    if (upgrade) {
      attemptedSubresourceUpgrades?.add(details.url);
      return { action: 'redirect', ...upgrade, reason: 'https-subresource', policy };
    }
  }

  return { action: 'allow', policy };
}

function runBeforeSendHeadersSteps(details, context) {
  const protocol = parseProtocol(details.url);
  if (!['http:', 'https:', 'ws:', 'wss:'].includes(protocol)) {
    return { headers: details.requestHeaders, cancel: false };
  }
  const { settings, topLevelUrl, sanitizedUserAgent, primaryLocale, cachedPolicy } = context;
  const policy = cachedPolicy || getEffectiveSitePolicy(topLevelUrl, settings);
  const headers = { ...(details.requestHeaders || {}) };

  if (policy.blockPrefetch && isPrefetchRequest(details, headers)) {
    return { headers, cancel: true, reason: 'prefetch' };
  }

  if (sanitizedUserAgent) {
    for (const key of Object.keys(headers)) {
      if (key.toLowerCase() === 'user-agent') {
        // eslint-disable-next-line security/detect-object-injection -- Header name selected from existing headers or a fixed HTTP field.
        headers[key] = sanitizeUserAgentString(headers[key]) || sanitizedUserAgent;
      }
    }
  }

  if (policy.alignLocaleHeaders && primaryLocale) {
    for (const key of Object.keys(headers)) {
      if (key.toLowerCase() === 'accept-language') {
        // eslint-disable-next-line security/detect-object-injection -- Header name selected from existing headers or a fixed HTTP field.
        headers[key] = primaryLocale;
      }
    }
  }

  if (policy.shieldsActive && ['http:', 'https:'].includes(protocol)) {
    const thirdParty = isThirdParty(details.url, topLevelUrl);
    const ssoAllowed = thirdParty && isAllowedSocialSsoHost(details.url, policy);
    if (policy.cookiePolicy === 'block_all' || (policy.cookiePolicy === 'block_third_party' && thirdParty && !ssoAllowed)) {
      deleteHeaderCaseInsensitive(headers, 'cookie');
    }
  }

  if (policy.gpcEnabled && ['http:', 'https:'].includes(protocol)) {
    setNormalizedHeader(headers, 'Sec-GPC', '1');
  }
  if (policy.dntEnabled && ['http:', 'https:'].includes(protocol)) {
    setNormalizedHeader(headers, 'DNT', '1');
  }
  if (['http:', 'https:'].includes(protocol)) {
    applyReferrerPolicyHeader(headers, details.url, policy);
  }

  return { headers, cancel: false };
}

function runHeadersReceivedSteps(details, context) {
  const protocol = parseProtocol(details.url);
  if (!['http:', 'https:'].includes(protocol)) {
    return { responseHeaders: details.responseHeaders, cancel: false };
  }
  const { settings, topLevelUrl, cachedPolicy } = context;
  const policy = cachedPolicy || getEffectiveSitePolicy(topLevelUrl, settings);
  const responseHeaders = { ...(details.responseHeaders || {}) };

  if (policy.shieldsActive) {
    const thirdParty = isThirdParty(details.url, topLevelUrl);
    const ssoAllowed = thirdParty && isAllowedSocialSsoHost(details.url, policy);
    if (policy.cookiePolicy === 'block_all' || (policy.cookiePolicy === 'block_third_party' && thirdParty && !ssoAllowed)) {
      deleteHeaderCaseInsensitive(responseHeaders, 'set-cookie');
    }
  }

  const directives = [];
  if (policy.httpsUpgradeSubresources && protocol === 'https:' && ['mainFrame', 'subFrame'].includes(details.resourceType)) {
    directives.push('upgrade-insecure-requests');
  }
  if (policy.blockScripts && ['mainFrame', 'subFrame'].includes(details.resourceType)) {
    directives.push("script-src 'none'", "worker-src 'none'");
  }
  if (directives.length > 0) {
    let cspKey = 'Content-Security-Policy';
    for (const key of Object.keys(responseHeaders)) {
      if (key.toLowerCase() === 'content-security-policy') {
        cspKey = key;
        break;
      }
    }
    // eslint-disable-next-line security/detect-object-injection -- Header name selected from existing headers or a fixed HTTP field.
    const existing = Array.isArray(responseHeaders[cspKey]) ? responseHeaders[cspKey] : [];
    // eslint-disable-next-line security/detect-object-injection -- Header name selected from existing headers or a fixed HTTP field.
    responseHeaders[cspKey] = [...existing, `${directives.join('; ')};`];
  }

  return { responseHeaders, cancel: false };
}

function attachSessionPipeline(targetSession, deps) {
  const existing = attachedSessions.get(targetSession);
  if (existing) {
    existing.deps = deps;
    return existing;
  }

  const state = {
    deps,
    errorCount: 0,
    requestPolicyCache: new Map(),
    navigationHops: new Map(),
  };
  attachedSessions.set(targetSession, state);

  const getCachedContext = (details) => {
    const ctx = state.deps.getRequestContext(details);
    if (details.id === undefined) return ctx;
    const cached = state.requestPolicyCache.get(details.id);
    if (cached && cached.settings === ctx.settings && cached.topLevelUrl === (ctx.topLevelUrl || details.url)) {
      return { ...ctx, cachedPolicy: cached.policy };
    }
    return ctx;
  };

  targetSession.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, (details, callback) => {
    const t0 = typeof state.deps.onMeasure === 'function' ? performance.now() : 0;
    let responded = false;
    const finish = (response) => {
      if (responded) return;
      responded = true;
      if (t0) state.deps.onMeasure('onBeforeRequest', details.resourceType, performance.now() - t0);
      callback(response);
    };
    try {
      const ctx = state.deps.getRequestContext(details);
      if (details.resourceType === 'mainFrame' && details.id !== undefined && ctx.settings?.malwareProtection !== false) {
        const hops = (state.navigationHops.get(details.id) || 0) + 1;
        if (state.navigationHops.size >= 512) state.navigationHops.clear();
        state.navigationHops.set(details.id, hops);
        if (hops > 12) {
          const blocked = { action: 'block', domain: getHostname(details.url), reason: 'redirect-loop', category: 'custom' };
          state.deps.onBlocked?.(details, blocked, ctx);
          finish({ cancel: true });
          return;
        }
      }
      const outcome = runBeforeRequestSteps(details, ctx);
      if (details.id !== undefined && outcome.policy) {
        if (state.requestPolicyCache.size >= 1024) state.requestPolicyCache.clear();
        state.requestPolicyCache.set(details.id, {
          settings: ctx.settings,
          topLevelUrl: ctx.topLevelUrl || details.url,
          policy: outcome.policy,
        });
      }
      if (outcome.action === 'block') {
        if (outcome.reason === 'malware') {
          state.deps.onMalwareBlocked?.(details, outcome, ctx);
        }
        state.deps.onBlocked?.(details, outcome, ctx);
        finish({ cancel: true });
        return;
      }
      if (outcome.action === 'redirect') {
        state.deps.onRedirect?.(details, outcome, ctx);
        finish({ redirectURL: outcome.redirectUrl });
        return;
      }
      finish({});
    } catch (error) {
      state.errorCount += 1;
      console.error('Privacy pipeline onBeforeRequest error:', error);
      state.deps.onPipelineError?.('onBeforeRequest', error);
      finish({});
    }
  });

  targetSession.webRequest.onBeforeSendHeaders({ urls: ['<all_urls>'] }, (details, callback) => {
    const t0 = typeof state.deps.onMeasure === 'function' ? performance.now() : 0;
    let responded = false;
    const finish = (response) => {
      if (responded) return;
      responded = true;
      if (t0) state.deps.onMeasure('onBeforeSendHeaders', details.resourceType, performance.now() - t0);
      callback(response);
    };
    try {
      const ctx = getCachedContext(details);
      const outcome = runBeforeSendHeadersSteps(details, ctx);
      if (outcome.cancel) {
        state.deps.onBlocked?.(details, {
          action: 'block',
          category: 'trackers',
          domain: getHostname(details.url),
          reason: outcome.reason || 'prefetch',
        }, ctx);
        finish({ cancel: true });
        return;
      }
      finish({ requestHeaders: outcome.headers });
    } catch (error) {
      state.errorCount += 1;
      console.error('Privacy pipeline onBeforeSendHeaders error:', error);
      state.deps.onPipelineError?.('onBeforeSendHeaders', error);
      finish({ requestHeaders: details.requestHeaders });
    }
  });

  targetSession.webRequest.onHeadersReceived({ urls: ['<all_urls>'] }, (details, callback) => {
    const t0 = typeof state.deps.onMeasure === 'function' ? performance.now() : 0;
    let responded = false;
    const finish = (response) => {
      if (responded) return;
      responded = true;
      if (t0) state.deps.onMeasure('onHeadersReceived', details.resourceType, performance.now() - t0);
      callback(response);
    };
    try {
      const ctx = getCachedContext(details);
      const outcome = runHeadersReceivedSteps(details, ctx);
      finish({ responseHeaders: outcome.responseHeaders });
    } catch (error) {
      state.errorCount += 1;
      console.error('Privacy pipeline onHeadersReceived error:', error);
      state.deps.onPipelineError?.('onHeadersReceived', error);
      finish({ responseHeaders: details.responseHeaders });
    }
  });

  targetSession.webRequest.onCompleted({ urls: ['<all_urls>'] }, (details) => {
    state.navigationHops.delete(details.id);
    if (details.id !== undefined) state.requestPolicyCache.delete(details.id);
    try {
      state.deps.onCompleted?.(details);
    } catch {
      // Never throw from stats observer
    }
  });
  targetSession.webRequest.onErrorOccurred?.({ urls: ['<all_urls>'] }, (details) => {
    state.navigationHops.delete(details.id);
    if (details.id !== undefined) state.requestPolicyCache.delete(details.id);
  });

  return state;
}

function blockRetiredRequest(_details, callback) { callback({ cancel: true }); }

function detachSessionPipeline(targetSession) {
  const state = attachedSessions.get(targetSession);
  if (!state) return;
  attachedSessions.delete(targetSession);
  state.requestPolicyCache.clear();
  state.navigationHops.clear();
  state.deps = {};
  const requests = targetSession.webRequest;
  requests.onBeforeRequest({ urls: ['<all_urls>'] }, blockRetiredRequest);
  requests.onBeforeSendHeaders(null);
  requests.onHeadersReceived(null);
  requests.onCompleted(null);
  requests.onErrorOccurred(null);
}

module.exports = {
  detachSessionPipeline,
  attachSessionPipeline,
  isAllowedSocialSsoHost,
  isPrefetchRequest,
  runBeforeRequestSteps,
  runBeforeSendHeadersSteps,
  runHeadersReceivedSteps,
};
