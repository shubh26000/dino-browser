'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { performance } = require('node:perf_hooks');

const { PrivacyFilterEngine } = require('../../privacy/filter-engine');
const {
  runBeforeRequestSteps,
  runBeforeSendHeadersSteps,
  runHeadersReceivedSteps,
} = require('../../privacy/request-pipeline');
const { getEffectiveSitePolicy } = require('../../privacy/policy-store');
const { pruneYouTubeAdProperties } = require('../../privacy/youtube-shields');

test('CI Perf Guard: 300-request synthetic pipeline stays fast and blocks ads accurately', () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dino-ci-perf-'));
  try {
    const fe = new PrivacyFilterEngine({ cacheDir });
    fe.initSync([], { youtubeAdBlocking: true });

    const settings = {
      shieldsEnabled: true,
      youtubeAdBlocking: true,
      adsBlocking: true,
      trackersBlocking: true,
      blockPrefetch: true,
    };
    const topLevelUrl = 'https://www.youtube.com/watch?v=LXb3EKWsInQ';
    const samples = [
      { url: 'https://www.youtube.com/s/player/05692067/base.js', resourceType: 'script', expectBlock: false },
      { url: 'https://rr1---sn-ci5gup-cagez.googlevideo.com/videoplayback?range=0-1024', resourceType: 'media', expectBlock: false },
      { url: 'https://i.ytimg.com/vi/LXb3EKWsInQ/hqdefault.jpg', resourceType: 'image', expectBlock: false },
      { url: 'https://www.youtube.com/youtubei/v1/player', resourceType: 'xhr', expectBlock: false },
      { url: 'https://googleads.g.doubleclick.net/pagead/id', resourceType: 'xhr', expectBlock: true },
      { url: 'https://www.google-analytics.com/analytics.js', resourceType: 'script', expectBlock: true },
    ];

    const perReqMs = [];
    let blockedCount = 0;
    let expectedBlocked = 0;

    // Warm caches with 1 pass
    for (const s of samples) {
      runBeforeRequestSteps({ url: s.url, resourceType: s.resourceType }, { settings, filterEngine: fe, topLevelUrl });
    }

    for (let i = 0; i < 300; i += 1) {
      const s = samples[i % samples.length];
      if (s.expectBlock) expectedBlocked += 1;
      const t0 = performance.now();
      const pre = runBeforeRequestSteps(
        { id: i + 1, url: s.url, resourceType: s.resourceType },
        { settings, filterEngine: fe, topLevelUrl },
      );
      if (pre.action === 'block') {
        blockedCount += 1;
      } else {
        const ctx = {
          settings,
          topLevelUrl,
          cachedPolicy: pre.policy,
          sanitizedUserAgent: 'Chrome/156.0.0.0',
          primaryLocale: 'en-US',
        };
        runBeforeSendHeadersSteps({ id: i + 1, url: s.url, resourceType: s.resourceType, requestHeaders: { Referer: 'https://www.google.com/search?q=yt' } }, ctx);
        runHeadersReceivedSteps({ id: i + 1, url: s.url, resourceType: s.resourceType, responseHeaders: {} }, ctx);
      }
      perReqMs.push(performance.now() - t0);
    }

    perReqMs.sort((a, b) => a - b);
    const totalMs = perReqMs.reduce((a, b) => a + b, 0);
    const p95 = perReqMs[Math.floor(perReqMs.length * 0.95)];

    assert.equal(blockedCount, expectedBlocked);
    assert.ok(p95 < 0.5, `Expected synthetic pipeline p95 < 0.5ms, got ${p95.toFixed(4)}ms`);
    assert.ok(totalMs < 60, `Expected 300 synthetic pipeline requests < 60ms, got ${totalMs.toFixed(2)}ms`);
  } finally {
    fs.rmSync(cacheDir, { recursive: true, force: true });
  }
});

test('CI Perf Guard: cosmetic-preload uses only single frame-bootstrap sendSync and async cosmetics', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'privacy', 'cosmetic-preload.js'), 'utf8');
  const sendSyncCalls = src.match(/ipcRenderer\.sendSync\(/g) || [];
  assert.equal(sendSyncCalls.length, 1, 'cosmetic-preload should call ipcRenderer.sendSync only once for frame-bootstrap');
  assert.ok(src.includes("ipcRenderer.sendSync('privacy:frame-bootstrap'"));
  assert.ok(src.includes("ipcRenderer.invoke('privacy:get-cosmetics'"));

  const fe = new PrivacyFilterEngine({ cacheDir: os.tmpdir() });
  fe.initSync([], { youtubeAdBlocking: true });
  const policy = { shieldsActive: true, cosmeticFiltering: true, youtubeAdBlocking: true };
  fe.getCosmetics({ url: 'https://www.youtube.com/watch?v=M7lc1UVf-VE', classes: [], ids: [], policy });
  const tCos0 = performance.now();
  for (let i = 0; i < 200; i += 1) {
    fe.getCosmetics({ url: 'https://www.youtube.com/watch?v=M7lc1UVf-VE', classes: [], ids: [], policy });
  }
  const cosMs = performance.now() - tCos0;
  assert.ok(cosMs < 5, `200 cached initial getCosmetics calls took ${cosMs.toFixed(2)}ms`);
});

test('CI Perf Guard: YouTube JSON pruner & policy lookups stay under budget', () => {
  const settings = { shieldsEnabled: true, youtubeAdBlocking: true };
  const tPolicy0 = performance.now();
  for (let i = 0; i < 500; i += 1) {
    getEffectiveSitePolicy('https://www.youtube.com/watch?v=M7lc1UVf-VE', settings);
  }
  const policyMs = performance.now() - tPolicy0;
  assert.ok(policyMs < 25, `500 cached policy lookups took ${policyMs.toFixed(2)}ms`);

  const payload = {
    videoDetails: { videoId: 'M7lc1UVf-VE', title: 'Test Video' },
    adPlacements: [{ adPlacementRenderer: { config: { a: 1 } } }],
    playerAds: [{ playerLegacyDesktopWatchAdsRenderer: {} }],
    adSlots: [{ adSlotRenderer: {} }],
    streamingData: { formats: Array.from({ length: 20 }, (_, i) => ({ itag: i, url: 'https://googlevideo.com/' })) },
  };
  const tPrune0 = performance.now();
  for (let i = 0; i < 100; i += 1) {
    const clone = { ...payload, adPlacements: [{ a: 1 }], playerAds: [{ b: 2 }], adSlots: [{ c: 3 }] };
    pruneYouTubeAdProperties(clone);
    assert.deepEqual(clone.adPlacements, []);
    assert.deepEqual(clone.playerAds, []);
    assert.deepEqual(clone.adSlots, []);
    assert.equal(clone.videoDetails.videoId, 'M7lc1UVf-VE');
  }
  const pruneMs = performance.now() - tPrune0;
  assert.ok(pruneMs < 15, `100 YouTube payload prunes took ${pruneMs.toFixed(2)}ms`);
});
