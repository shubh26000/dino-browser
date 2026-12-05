'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { evaluateRequest, isLocalHost, matchesDomain, upgradeToHttps } = require('../../shields');
const { getEffectiveSitePolicy, sanitizeSiteOverrides } = require('../../privacy/policy-store');
const { PrivacyFilterEngine } = require('../../privacy/filter-engine');
const { MalwareGuard } = require('../../privacy/malware-guard');
const { runBeforeRequestSteps, runBeforeSendHeadersSteps } = require('../../privacy/request-pipeline');

test('Mutation check: local host boundary invariants prevent SSRF/private bypasses', () => {
  assert.equal(isLocalHost('127.0.0.1'), true);
  assert.equal(isLocalHost('localhost'), true);
  assert.equal(isLocalHost('::1'), true);
  assert.equal(isLocalHost('[::1]'), true);
  // Boundary bypasses must NOT count as local:
  assert.equal(isLocalHost('localhost.attacker.example'), false);
  assert.equal(isLocalHost('127.0.0.1.attacker.example'), false);
  assert.equal(isLocalHost('not-doubleclick.net'), false);
  assert.equal(matchesDomain('notdoubleclick.net', 'doubleclick.net'), false);
  assert.equal(matchesDomain('sub.doubleclick.net.', 'doubleclick.net'), true);
  assert.equal(upgradeToHttps('http://127.0.0.1.evil.example/x')?.redirectUrl, 'https://127.0.0.1.evil.example/x');
});

test('Mutation check: siteOverrides reject prototype pollution & invalid flags', () => {
  const sanitized = sanitizeSiteOverrides({
    __proto__: { mode: 'off' },
    constructor: { adsBlocking: false },
    'example.com': { mode: 'invalid', blockScripts: 'yes', adsBlocking: false },
  });
  assert.equal(Object.hasOwn(sanitized, '__proto__'), false);
  assert.equal(Object.hasOwn(sanitized, 'constructor'), false);
  assert.equal(sanitized['example.com'].mode, undefined);
  assert.equal(sanitized['example.com'].blockScripts, undefined);
  assert.equal(sanitized['example.com'].adsBlocking, false);
});

test('Mutation check: blocked ad over HTTP is cancelled BEFORE subresource HTTPS upgrade', () => {
  const engine = new PrivacyFilterEngine();
  engine.initSync([], {});
  const out = runBeforeRequestSteps({
    url: 'http://doubleclick.net/pixel.js',
    resourceType: 'script',
  }, {
    settings: { shieldsEnabled: true, shieldsMode: 'aggressive', httpsMode: 'strict' },
    filterEngine: engine,
    topLevelUrl: 'https://news.example.com/',
    attemptedSubresourceUpgrades: new Set(),
  });
  assert.equal(out.action, 'block', 'Blocked ad over http:// must be blocked immediately, never upgraded and fetched');
});

test('Mutation check: malware guard blocks exact and subdomain matches without affecting unrelated hosts', () => {
  const guard = new MalwareGuard();
  assert.equal(guard.matchUrl('https://sub.malware.test/payload.exe').blocked, true);
  assert.equal(guard.matchUrl('https://safe-malware.test/ok').blocked, false);
});

test('Mutation check: shields-off keeps mainFrame HTTP fallback usable and strips prefetch only when shieldsActive', () => {
  const offPolicy = getEffectiveSitePolicy('https://broken.example/', {
    shieldsEnabled: true,
    shieldExceptions: ['broken.example'],
  });
  assert.equal(offPolicy.shieldsActive, false);
  assert.equal(offPolicy.adsBlocking, false);
  assert.equal(offPolicy.cookiePolicy, 'allow');

  const hdrs = runBeforeSendHeadersSteps({
    url: 'https://broken.example/prefetch.js',
    resourceType: 'other',
    requestHeaders: { 'Sec-Purpose': 'prefetch' },
  }, {
    settings: { shieldsEnabled: true, shieldExceptions: ['broken.example'] },
    topLevelUrl: 'https://broken.example/',
  });
  assert.equal(hdrs.cancel, false);

  const legacyEval = evaluateRequest(
    { url: 'http://doubleclick.net./ad.js', resourceType: 'script', topLevelUrl: 'https://news.example/' },
    { shieldsEnabled: true, adsBlocking: true, trackersBlocking: true },
  );
  assert.equal(legacyEval.type, 'block');
});
