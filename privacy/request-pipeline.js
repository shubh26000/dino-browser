'use strict';

const { cleanTrackingParameters, sanitizeUserAgentString, upgradeToHttps } = require('../shields');
const { getEffectiveSitePolicy, getHostname } = require('./policy-store');

const attachedSessions = new WeakMap();

function parseProtocol(urlValue) {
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

  const { settings, filterEngine, topLevelUrl, allowInsecureHttp } = context;
  const policy = getEffectiveSitePolicy(topLevelUrl, settings);

  // 1. Malware / badware placeholder (P2 URLhaus hook)
  // 2. HTTPS upgrade (mainFrame in P0; expanded in P1)
  if (details.resourceType === 'mainFrame' && ['http:', 'https:'].includes(protocol)) {
    if (policy.urlCleaning) {
      const cleanedUrl = cleanTrackingParameters(details.url);
      if (cleanedUrl !== details.url) {
        return { action: 'redirect', redirectUrl: cleanedUrl, reason: 'tracking-parameters', policy };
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

  // 3. Network filter engine (with PSL + resource types)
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

  return { action: 'allow', policy };
}

function runBeforeSendHeadersSteps(details, context) {
  const protocol = parseProtocol(details.url);
  if (!['http:', 'https:', 'ws:', 'wss:'].includes(protocol)) {
    return { headers: details.requestHeaders, cancel: false };
  }
  const { settings, topLevelUrl, sanitizedUserAgent, primaryLocale } = context;
  const policy = getEffectiveSitePolicy(topLevelUrl, settings);
  const headers = { ...(details.requestHeaders || {}) };

  if (policy.blockPrefetch && isPrefetchRequest(details, headers)) {
    return { headers, cancel: true, reason: 'prefetch' };
  }

  if (sanitizedUserAgent) {
    for (const key of Object.keys(headers)) {
      if (key.toLowerCase() === 'user-agent') {
        headers[key] = sanitizeUserAgentString(headers[key]) || sanitizedUserAgent;
      }
    }
  }

  if (policy.alignLocaleHeaders && primaryLocale) {
    for (const key of Object.keys(headers)) {
      if (key.toLowerCase() === 'accept-language') {
        headers[key] = primaryLocale;
      }
    }
  }

  return { headers, cancel: false };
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
  };
  attachedSessions.set(targetSession, state);

  targetSession.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, (details, callback) => {
    let responded = false;
    const finish = (response) => {
      if (responded) return;
      responded = true;
      callback(response);
    };
    try {
      const ctx = state.deps.getRequestContext(details);
      const outcome = runBeforeRequestSteps(details, ctx);
      if (outcome.action === 'block') {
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
    let responded = false;
    const finish = (response) => {
      if (responded) return;
      responded = true;
      callback(response);
    };
    try {
      const ctx = state.deps.getRequestContext(details);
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
    let responded = false;
    const finish = (response) => {
      if (responded) return;
      responded = true;
      callback(response);
    };
    try {
      // Step 7: CSP / header policy hook point (expanded in P1).
      finish({ responseHeaders: details.responseHeaders });
    } catch (error) {
      state.errorCount += 1;
      console.error('Privacy pipeline onHeadersReceived error:', error);
      state.deps.onPipelineError?.('onHeadersReceived', error);
      finish({ responseHeaders: details.responseHeaders });
    }
  });

  targetSession.webRequest.onCompleted({ urls: ['<all_urls>'] }, (details) => {
    try {
      state.deps.onCompleted?.(details);
    } catch {
      // Never throw from stats observer
    }
  });

  return state;
}

module.exports = {
  attachSessionPipeline,
  isPrefetchRequest,
  runBeforeRequestSteps,
  runBeforeSendHeadersSteps,
};
