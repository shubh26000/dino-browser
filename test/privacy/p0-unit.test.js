'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { PrivacyFilterEngine, isThirdParty } = require('../../privacy/filter-engine');
const {
  getEffectiveSitePolicy,
  getSiteKey,
  isValidHttpsDnsTemplate,
  resolveDnsResolverOptions,
  sanitizeSiteOverrides,
} = require('../../privacy/policy-store');
const { isPrefetchRequest, runBeforeRequestSteps, runBeforeSendHeadersSteps } = require('../../privacy/request-pipeline');

test('PSL resolves multi-label public and private suffixes accurately', () => {
  assert.equal(getSiteKey('https://news.a.co.uk/article'), 'a.co.uk');
  assert.equal(getSiteKey('https://cdn.b.co.uk/app.js'), 'b.co.uk');
  assert.equal(getSiteKey('https://site.github.io/page'), 'site.github.io');
  assert.equal(getSiteKey('https://other.github.io/script.js'), 'other.github.io');
  assert.equal(getSiteKey('https://blog.blogspot.com/post'), 'blog.blogspot.com');
  assert.equal(isThirdParty('https://other.github.io/s.js', 'https://site.github.io/'), true);
  assert.equal(isThirdParty('https://sub.site.github.io/s.js', 'https://site.github.io/'), false);
  assert.equal(isThirdParty('https://cdn.a.co.uk/s.js', 'https://www.a.co.uk/'), false);
  assert.equal(isThirdParty('https://ads.b.co.uk/s.js', 'https://www.a.co.uk/'), true);
});

test('policy-store enforces siteOverride > globalDefault > modeDefault precedence & validates inputs', () => {
  const settings = {
    shieldsEnabled: true,
    shieldsMode: 'standard',
    adsBlocking: true,
    trackersBlocking: true,
    cosmeticFiltering: true,
    blockPrefetch: true,
    webrtcPolicy: 'default_public_interface_only',
    siteOverrides: sanitizeSiteOverrides({
      '__proto__': { mode: 'off' },
      'news.co.uk': { mode: 'aggressive', webrtcPolicy: 'disable_non_proxied_udp' },
      'shop.example.com': { mode: 'off' },
    }),
    shieldExceptions: ['exception.example'],
  };
  assert.equal(Object.hasOwn(settings.siteOverrides, '__proto__'), false);

  const newsPolicy = getEffectiveSitePolicy('https://www.news.co.uk/story', settings);
  assert.equal(newsPolicy.mode, 'aggressive');
  assert.equal(newsPolicy.webrtcPolicy, 'disable_non_proxied_udp');

  const exPolicy = getEffectiveSitePolicy('https://sub.exception.example/', settings);
  assert.equal(exPolicy.mode, 'off');
  assert.equal(exPolicy.shieldsActive, false);

  assert.equal(isValidHttpsDnsTemplate('https://dns.quad9.net/dns-query'), true);
  assert.equal(isValidHttpsDnsTemplate('http://insecure.dns/dns-query'), false);
  assert.equal(resolveDnsResolverOptions({ dnsMode: 'secure', dnsProvider: 'quad9' }).secureDnsServers[0], 'https://dns.quad9.net/dns-query');
  assert.equal(resolveDnsResolverOptions({ dnsMode: 'off' }).secureDnsMode, 'off');
});

test('filter-engine matches EasyList resource types, serializes cache, and stays under 1 ms per lookup', async (context) => {
  const cacheDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dino-filter-cache-'));
  context.after(() => fs.rm(cacheDir, { recursive: true, force: true }));

  const engine = new PrivacyFilterEngine({ cacheDir });
  const initMetrics = engine.initSync(['custom-tracker.test']);
  assert.equal(initMetrics.fromCache, false);
  // Wait briefly for async cache write
  await new Promise((r) => setTimeout(r, 150));

  const cachedEngine = new PrivacyFilterEngine({ cacheDir });
  const cachedMetrics = cachedEngine.initSync(['custom-tracker.test']);
  assert.equal(cachedMetrics.fromCache, true);
  assert.equal(cachedMetrics.parseMs < 50, true);

  const policy = getEffectiveSitePolicy('https://site.github.io/', { shieldsMode: 'standard', shieldsEnabled: true });
  // Third-party script blocked; first-party googletagmanager allowed by $third-party modifier
  assert.equal(cachedEngine.matchNetworkRequest({
    url: 'https://www.googletagmanager.com/gtm.js',
    topLevelUrl: 'https://site.github.io/',
    resourceType: 'script',
    policy,
  }).blocked, true);
  assert.equal(cachedEngine.matchNetworkRequest({
    url: 'https://www.googletagmanager.com/gtm.js',
    topLevelUrl: 'https://www.googletagmanager.com/',
    resourceType: 'script',
    policy,
  }).blocked, false);
  // connect.facebook.net$script,third-party blocks script but allows image
  assert.equal(cachedEngine.matchNetworkRequest({
    url: 'https://connect.facebook.net/en_US/fbevents.js',
    topLevelUrl: 'https://site.github.io/',
    resourceType: 'script',
    policy,
  }).blocked, true);
  assert.equal(cachedEngine.matchNetworkRequest({
    url: 'https://connect.facebook.net/pixel.png',
    topLevelUrl: 'https://site.github.io/',
    resourceType: 'image',
    policy,
  }).blocked, false);
  // Custom host rule works
  assert.equal(cachedEngine.matchNetworkRequest({
    url: 'https://sub.custom-tracker.test/a.js',
    topLevelUrl: 'https://site.github.io/',
    resourceType: 'script',
    policy,
  }).blocked, true);
  // Cosmetic rule lookup
  const cos = cachedEngine.getCosmetics({ url: 'https://site.github.io/', classes: ['ad-banner'], ids: [], policy });
  assert.equal(cos.styles.includes('.ad-banner'), true);

  const start = performance.now();
  for (let i = 0; i < 1000; i += 1) {
    cachedEngine.matchNetworkRequest({
      url: 'https://cdn.example.org/assets/app.js',
      topLevelUrl: 'https://example.org/',
      resourceType: 'script',
      policy,
    });
  }
  const avgMs = (performance.now() - start) / 1000;
  assert.equal(avgMs < 1, true, `Expected < 1ms/req, got ${avgMs}`);
});

test('request-pipeline orders steps cleanly, blocks prefetch, and aligns UA/Accept-Language', () => {
  const settings = {
    shieldsEnabled: true,
    shieldsMode: 'standard',
    blockPrefetch: true,
    alignLocaleHeaders: true,
    httpsFirst: true,
    urlCleaning: true,
  };
  assert.equal(isPrefetchRequest({ resourceType: 'other' }, { 'Sec-Purpose': 'prefetch' }), true);
  const prefetchDecision = runBeforeSendHeadersSteps(
    { url: 'https://example.com/next.html', resourceType: 'other', requestHeaders: { 'Sec-Purpose': 'prefetch', 'Accept-Language': 'en-US,en-IN;q=0.9,hi;q=0.8', 'User-Agent': 'Mozilla/5.0 dino-browser/1.0.6 Chrome/156.0.8078.109 Electron/45.5.0 Safari/537.36' } },
    { settings, topLevelUrl: 'https://example.com/', sanitizedUserAgent: 'Mozilla/5.0 Chrome/156.0.8078.109 Safari/537.36', primaryLocale: 'en-US' },
  );
  assert.equal(prefetchDecision.cancel, true);

  const headerDecision = runBeforeSendHeadersSteps(
    { url: 'https://example.com/api', resourceType: 'xhr', requestHeaders: { 'Accept-Language': 'en-US,en-IN;q=0.9,hi;q=0.8', 'User-Agent': 'Mozilla/5.0 dino-browser/1.0.6 Chrome/156.0.8078.109 Electron/45.5.0 Safari/537.36' } },
    { settings, topLevelUrl: 'https://example.com/', sanitizedUserAgent: 'Mozilla/5.0 Chrome/156.0.8078.109 Safari/537.36', primaryLocale: 'en-US' },
  );
  assert.equal(headerDecision.cancel, false);
  assert.equal(headerDecision.headers['Accept-Language'], 'en-US');
  assert.equal(headerDecision.headers['User-Agent'].includes('Electron'), false);
  assert.equal(headerDecision.headers['User-Agent'].includes('dino-browser'), false);

  const navRedirect = runBeforeRequestSteps(
    { url: 'http://example.com/a?utm_source=1#h', resourceType: 'mainFrame' },
    { settings, filterEngine: null, topLevelUrl: 'http://example.com/a?utm_source=1#h', allowInsecureHttp: false },
  );
  assert.equal(navRedirect.action, 'redirect');
  assert.equal(navRedirect.redirectUrl, 'http://example.com/a#h');
});
