'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { deAmpUrl, debounceUrl, stripAllTrackingParams } = require('../../privacy/bounce-amp');
const { ListsManager, isValidHttpsListUrl, validateCustomFilterLines } = require('../../privacy/lists-manager');
const { PrivacyFilterEngine } = require('../../privacy/filter-engine');
const {
  runBeforeRequestSteps,
  runBeforeSendHeadersSteps,
  runHeadersReceivedSteps,
} = require('../../privacy/request-pipeline');

test('P1 bounce-amp strips expanded tracking params, debounces wrappers, and de-AMPs URLs', () => {
  const cleaned = stripAllTrackingParams('https://news.example.com/read?utm_source=x&fbclid=123&gclid=abc&page=2');
  assert.equal(cleaned, 'https://news.example.com/read?page=2');

  const debounced = debounceUrl('https://www.google.com/url?q=https%3A%2F%2Ftarget.example.com%2Fa%3Ffbclid%3D999%26ok%3D1');
  assert.equal(debounced, 'https://target.example.com/a?ok=1');

  const seen = new Set(['https://target.example.com/a?ok=1']);
  assert.equal(debounceUrl('https://www.google.com/url?q=https%3A%2F%2Ftarget.example.com%2Fa%3Fok%3D1', seen), null);

  const deAmped1 = deAmpUrl('https://example-com.cdn.ampproject.org/c/s/example.com/story?utm_medium=amp');
  assert.equal(deAmped1, 'https://example.com/story');

  const deAmped2 = deAmpUrl('https://www.google.com/amp/s/blog.example.org/post/1');
  assert.equal(deAmped2, 'https://blog.example.org/post/1');
});

test('P1 ListsManager supports ETag 304, atomic swaps, SHA-256 integrity, and preserves last-known-good on error', async () => {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dino-p1-lists-'));
  assert.equal(isValidHttpsListUrl('https://mirror.example.com/lists'), true);
  assert.equal(isValidHttpsListUrl('http://insecure.example.com/lists'), false);

  const validated = validateCustomFilterLines(['||bad.example^', '<script>alert(1)</script>', '##.ad-box']);
  assert.deepEqual(validated.valid, ['||bad.example^', '##.ad-box']);
  assert.deepEqual(validated.invalid, ['<script>alert(1)</script>']);

  const v1Text = '||optional-tracker.example^\n';
  const v1Sha = crypto.createHash('sha256').update(v1Text, 'utf8').digest('hex');
  let mode = 'ok';
  const seenRequests = [];

  const mockFetch = async (url, init = {}) => {
    seenRequests.push({ url, headers: init.headers || {} });
    if (mode === 'ok') {
      return {
        ok: true,
        status: 200,
        headers: new Map([['etag', '"v1"'], ['content-length', String(v1Text.length)]]),
        text: async () => v1Text,
      };
    }
    if (mode === '304') {
      return { ok: false, status: 304, headers: new Map(), text: async () => '' };
    }
    if (mode === 'bad_sha') {
      return {
        ok: true,
        status: 200,
        headers: new Map([['etag', '"v2"']]),
        text: async () => '||corrupt.example^\n',
      };
    }
    return { ok: false, status: 503, headers: new Map(), text: async () => '' };
  };

  const manager = new ListsManager({ userDataDir, fetchFn: mockFetch });
  const r1 = await manager.updateRemoteList('easylist', 'https://easylist.to/easylist/easylist.txt', {
    mirrorUrl: 'https://proxy.example.com/lists/',
    expectedSha256: v1Sha,
  });
  assert.equal(r1.status, 'updated');
  assert.equal(seenRequests[0].url, 'https://proxy.example.com/lists/https%3A%2F%2Feasylist.to%2Feasylist%2Feasylist.txt');

  mode = '304';
  const r2 = await manager.updateRemoteList('easylist', 'https://easylist.to/easylist/easylist.txt');
  assert.equal(r2.status, 'up-to-date');
  assert.equal(seenRequests[1].headers['If-None-Match'], '"v1"');

  mode = 'bad_sha';
  const r3 = await manager.updateRemoteList('easylist', 'https://easylist.to/easylist/easylist.txt', {
    expectedSha256: v1Sha,
  });
  assert.equal(r3.status, 'error');
  assert.match(r3.error, /SHA-256/);
  // Previous valid cached file must remain intact on disk
  assert.equal(manager.readCachedRemoteList('easylist'), v1Text);

  fs.rmSync(userDataDir, { recursive: true, force: true });
});

test('P1 FilterEngine respects social widget toggles, cookie banners, and custom ABP rules', () => {
  const engine = new PrivacyFilterEngine();
  engine.initSync([], {
    customFilterRules: ['||custom-abp-ad.example^', '##.custom-banner'],
  });

  const stdPolicy = {
    shieldsActive: true,
    adsBlocking: true,
    trackersBlocking: true,
    cosmeticFiltering: true,
    allowGoogleLogin: false,
    allowFacebookEmbeds: false,
    allowTwitterEmbeds: false,
    allowLinkedinEmbeds: false,
    blockCookieBanners: false,
  };

  const googleBlocked = engine.matchNetworkRequest({
    url: 'https://accounts.google.com/gsi/client',
    topLevelUrl: 'https://news.example.com/',
    resourceType: 'script',
    policy: stdPolicy,
  });
  assert.equal(googleBlocked.blocked, true);

  const googleAllowed = engine.matchNetworkRequest({
    url: 'https://accounts.google.com/gsi/client',
    topLevelUrl: 'https://news.example.com/',
    resourceType: 'script',
    policy: { ...stdPolicy, allowGoogleLogin: true },
  });
  assert.equal(googleAllowed.blocked, false);

  const customBlocked = engine.matchNetworkRequest({
    url: 'https://cdn.custom-abp-ad.example/ad.js',
    topLevelUrl: 'https://news.example.com/',
    resourceType: 'script',
    policy: stdPolicy,
  });
  assert.equal(customBlocked.blocked, true);

  const cosmeticsStd = engine.getCosmetics({ url: 'https://news.example.com/', classes: [], ids: [], policy: stdPolicy });
  assert.ok(cosmeticsStd.styles.includes('.custom-banner'));
  assert.equal(cosmeticsStd.styles.includes('#onetrust-banner-sdk'), false);

  const cosmeticsBanner = engine.getCosmetics({
    url: 'https://news.example.com/',
    classes: [],
    ids: [],
    policy: { ...stdPolicy, blockCookieBanners: true },
  });
  assert.ok(cosmeticsBanner.styles.includes('#onetrust-banner-sdk'));
});

test('P1 RequestPipeline enforces cookie policy, Sec-GPC, DNT, referrer trimming, CSP scripts, and HTTPS subresources', () => {
  const settings = {
    shieldsEnabled: true,
    shieldsMode: 'aggressive',
    cookiePolicy: 'block_third_party',
    gpcEnabled: true,
    dntEnabled: true,
    referrerPolicy: 'trim_cross_origin',
    blockScripts: true,
    siteOverrides: {},
  };

  const upgradedSub = runBeforeRequestSteps({
    url: 'http://cdn.example.org/app.js',
    resourceType: 'script',
  }, {
    settings,
    topLevelUrl: 'https://site.example.com/',
    attemptedSubresourceUpgrades: new Set(),
  });
  assert.equal(upgradedSub.action, 'redirect');
  assert.equal(upgradedSub.redirectUrl, 'https://cdn.example.org/app.js');
  assert.equal(upgradedSub.reason, 'https-subresource');

  const reqHeaders = runBeforeSendHeadersSteps({
    url: 'https://tracker.other.example/collect',
    resourceType: 'xhr',
    requestHeaders: {
      Cookie: 'uid=123',
      Referer: 'https://site.example.com/private/path?secret=1',
    },
  }, {
    settings,
    topLevelUrl: 'https://site.example.com/private/path?secret=1',
  });
  assert.equal(reqHeaders.headers.Cookie, undefined);
  assert.equal(reqHeaders.headers['Sec-GPC'], '1');
  assert.equal(reqHeaders.headers.DNT, '1');
  assert.equal(reqHeaders.headers.Referer, 'https://site.example.com/');

  const strictHeaders = runBeforeSendHeadersSteps({
    url: 'https://tracker.other.example/collect',
    resourceType: 'xhr',
    requestHeaders: {
      Cookie: 'uid=123',
      Referer: 'https://site.example.com/private/path',
    },
  }, {
    settings: { ...settings, referrerPolicy: 'strict' },
    topLevelUrl: 'https://site.example.com/',
  });
  assert.equal(strictHeaders.headers.Referer, undefined);

  const respHeaders = runHeadersReceivedSteps({
    url: 'https://tracker.other.example/frame.html',
    resourceType: 'subFrame',
    responseHeaders: {
      'Set-Cookie': ['third_party=1; Path=/'],
      'Content-Security-Policy': ["default-src 'self'"],
    },
  }, {
    settings,
    topLevelUrl: 'https://site.example.com/',
  });
  assert.equal(respHeaders.responseHeaders['Set-Cookie'], undefined);
  assert.ok(respHeaders.responseHeaders['Content-Security-Policy'].some((v) => v.includes("script-src 'none'")));
});
