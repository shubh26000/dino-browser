'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { deriveOriginSeed } = require('../../privacy/farbling');
const { MalwareGuard, parseMalwareHostLines } = require('../../privacy/malware-guard');
const { isYouTubeHostOrUrl, pruneYouTubeAdProperties } = require('../../privacy/youtube-shields');
const { PrivacyFilterEngine } = require('../../privacy/filter-engine');
const { runBeforeRequestSteps } = require('../../privacy/request-pipeline');
const { ListsManager } = require('../../privacy/lists-manager');

test('P2 youtube-shields classifies hosts and prunes ad fields without breaking videoDetails', () => {
  assert.equal(isYouTubeHostOrUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), true);
  assert.equal(isYouTubeHostOrUrl('https://youtu.be/abc'), true);
  assert.equal(isYouTubeHostOrUrl('https://vimeo.com/123'), false);

  const payload = {
    videoDetails: { videoId: 'v1', title: 'Demo' },
    adPlacements: [{ adPlacementRenderer: {} }],
    playerAds: [{ playerLegacyDesktopWatchAdsRenderer: {} }],
    adSlots: [{ id: 'slot1' }],
    response: {
      contents: [
        { videoRenderer: { videoId: 'v2' } },
        { adSlotRenderer: { adId: 'feed-ad' } },
      ],
    },
  };
  const changed = pruneYouTubeAdProperties(payload);
  assert.equal(changed, true);
  assert.equal(payload.videoDetails.title, 'Demo');
  assert.deepEqual(payload.adPlacements, []);
  assert.deepEqual(payload.playerAds, []);
  assert.deepEqual(payload.adSlots, []);
  assert.equal(payload.response.contents.length, 1);
  assert.equal(payload.response.contents[0].videoRenderer.videoId, 'v2');
});

test('P2 FilterEngine scopes YouTube rules cleanly to YouTube when youtubeAdBlocking is enabled', () => {
  const engine = new PrivacyFilterEngine();
  engine.initSync([], {});
  const ytEnabled = engine.matchNetworkRequest({
    url: 'https://www.youtube.com/pagead/viewthroughconversion',
    topLevelUrl: 'https://www.youtube.com/watch?v=1',
    resourceType: 'xhr',
    policy: { shieldsActive: true, adsBlocking: true, trackersBlocking: true, youtubeAdBlocking: true },
  });
  assert.equal(ytEnabled.blocked, true);

  const ytDisabled = engine.matchNetworkRequest({
    url: 'https://www.youtube.com/pagead/viewthroughconversion',
    topLevelUrl: 'https://www.youtube.com/watch?v=1',
    resourceType: 'xhr',
    policy: { shieldsActive: true, adsBlocking: true, trackersBlocking: true, youtubeAdBlocking: false },
  });
  assert.equal(ytDisabled.blocked, false);

  const ytCosmetics = engine.getCosmetics({
    url: 'https://www.youtube.com/watch?v=1',
    classes: [],
    ids: [],
    policy: { shieldsActive: true, cosmeticFiltering: true, youtubeAdBlocking: true },
  });
  assert.ok(ytCosmetics.styles.includes('ytd-ad-slot-renderer'));
});

test('P2 farbling deriveOriginSeed is deterministic per (secret, siteKey) and varies across origins and sessions', () => {
  const secret1 = crypto.randomBytes(32);
  const secret2 = crypto.randomBytes(32);
  assert.equal(deriveOriginSeed(secret1, 'site-a.example'), deriveOriginSeed(secret1, 'site-a.example'));
  assert.notEqual(deriveOriginSeed(secret1, 'site-a.example'), deriveOriginSeed(secret1, 'site-b.example'));
  assert.notEqual(deriveOriginSeed(secret1, 'site-a.example'), deriveOriginSeed(secret2, 'site-a.example'));
});

test('P2 MalwareGuard matches bundled and optional hostfile lists locally and bypasses explicitly', () => {
  const parsed = parseMalwareHostLines([
    '# comment',
    '127.0.0.1 evil-hostfile.example # trailing',
    '0.0.0.0 drop.example',
    '||bad-abp.example^',
  ].join('\n'));
  assert.equal(parsed.has('evil-hostfile.example'), true);
  assert.equal(parsed.has('drop.example'), true);
  assert.equal(parsed.has('bad-abp.example'), true);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dino-p2-malware-'));
  const cacheDir = path.join(tmp, 'filter-lists');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  fs.mkdirSync(cacheDir, { recursive: true });
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  fs.writeFileSync(path.join(cacheDir, 'urlhaus_online.txt'), '127.0.0.1 downloaded-malware.example\n', 'utf8');

  const manager = new ListsManager({ userDataDir: tmp });
  const guard = new MalwareGuard({ listsManager: manager });
  guard.reload({ enabledOptionalLists: ['urlhaus_online'] });

  assert.equal(guard.matchUrl('https://sub.malware.test/bin.exe').blocked, true);
  assert.equal(guard.matchUrl('https://downloaded-malware.example/x').blocked, true);
  assert.equal(guard.matchUrl('https://malware.test/bin.exe', new Set(['malware.test'])).blocked, false);

  const step1 = runBeforeRequestSteps({
    url: 'http://malware.test/drop?utm_source=x',
    resourceType: 'mainFrame',
  }, {
    settings: { shieldsEnabled: true, httpsFirst: true, urlCleaning: true, malwareProtection: true },
    malwareGuard: guard,
    bypassedMalwareHosts: new Set(),
    topLevelUrl: 'http://malware.test/drop?utm_source=x',
  });
  assert.equal(step1.action, 'block');
  assert.equal(step1.reason, 'malware');

  fs.rmSync(tmp, { recursive: true, force: true });
});
