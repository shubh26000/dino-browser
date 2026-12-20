const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const fc = require('fast-check');

const {
  describeNavigationError,
  getHomeUrl,
  isAllowedNavigation,
  isTrustedUiUrl,
  normalizeAddress,
} = require('../../navigation');
const {
  cleanTrackingParameters,
  evaluateRequest,
  isLocalHost,
  isShieldException,
  matchesDomain,
  upgradeToHttps,
} = require('../../shields');
const { BrowserStore } = require('../../browser-store');
const { inspectUnpackedExtension } = require('../../extension-manager');
const { resolveBrowserShortcut } = require('../../keyboard-shortcuts');

test('fuzz navigation.js: normalizeAddress and isAllowedNavigation never throw and block unsafe protocols', () => {
  fc.assert(
    fc.property(
      fc.oneof(
        fc.string(),
        fc.constantFrom(
          '', ' ', 'localhost', 'localhost:3000', '127.0.0.1:8080/path', '[::1]:3000',
          'node.js', 'example', 'a b', 'http://', 'https:///', '//example.com',
          'HTTP://EXAMPLE.COM', 'http:/example.com', 'javascript:alert(1)',
          'data:text/html,<script>alert(1)</script>', 'file:///C:/Windows/win.ini',
          'view-source:https://example.com', 'blob:https://example.com/1',
          'ftp://example.com', 'mailto:user@example.com', 'about:blank',
          'https://dino-internal@evil.com', 'http://user:pass@example.com',
          'https://example.com:99999', 'a'.repeat(5000), '\u0000\u202e\n\r',
        ),
      ),
      fc.constantFrom('google', 'bing', 'duckduckgo', 'unknown', 'toString', 'constructor', '__proto__'),
      (input, engine) => {
        const normalized = normalizeAddress(input, engine);
        assert.equal(typeof normalized, 'string');
        assert.equal(normalized.includes('undefined'), false, `Unexpected 'undefined' in normalized URL for engine=${engine}: ${normalized}`);
        const allowed = isAllowedNavigation(normalized);
        assert.equal(typeof allowed, 'boolean');
        assert.equal(isAllowedNavigation('javascript:alert(1)'), false);
        assert.equal(isAllowedNavigation('file:///C:/Windows/win.ini'), false);
        assert.equal(isAllowedNavigation('data:text/html,hi'), false);
        assert.equal(typeof isTrustedUiUrl(input, 'file:///app/index.html'), 'boolean');
        const errDesc = describeNavigationError(-105, input, normalized);
        assert.equal(typeof errDesc.title, 'string');
      },
    ),
    { numRuns: 300 },
  );
  assert.equal(typeof getHomeUrl('toString'), 'string');
  assert.equal(getHomeUrl('toString').startsWith('https://'), true);
});

test('fuzz shields.js: local host classification, domain matching, and URL cleaning invariants', () => {
  fc.assert(
    fc.property(
      fc.oneof(
        fc.webUrl(),
        fc.string(),
        fc.constantFrom(
          'http://fc2.com/',
          'http://fdic.gov/',
          'http://doubleclick.net./ad.js',
          'https://roads.example/script.js',
          'https://example.com/search?q=hello+world&utm_source=x#frag',
          'https://example.com/?a=1&a=2&fbclid=xyz',
        ),
      ),
      (url) => {
        const cleaned = cleanTrackingParameters(url);
        assert.equal(typeof cleaned, 'string');
        const upg = upgradeToHttps(url);
        if (upg) {
          assert.equal(upg.redirectUrl.startsWith('https://'), true);
        }
        const decision = evaluateRequest(
          { url, resourceType: 'script', topLevelUrl: 'https://example.com/' },
          { shieldsEnabled: true, adsBlocking: true, trackersBlocking: true, httpsFirst: true, urlCleaning: true },
        );
        assert.equal(['allow', 'block', 'redirect'].includes(decision.type), true);
        assert.equal(typeof isShieldException(url, ['example.com']), 'boolean');
      },
    ),
    { numRuns: 300 },
  );

  // Explicit invariants flagged during Phase 1 review:
  assert.equal(isLocalHost('fc2.com'), false, 'Public domain fc2.com must NOT be treated as IPv6 ULA local host');
  assert.equal(isLocalHost('fdic.gov'), false, 'Public domain fdic.gov must NOT be treated as IPv6 ULA local host');
  assert.equal(matchesDomain('doubleclick.net.', 'doubleclick.net'), true, 'Trailing-dot FQDN must still match Shields rules');
});

test('fuzz browser-store.js: rejects malformed/corrupted files and prototype pollution attempts', async (context) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dino-fuzz-store-'));
  context.after(() => fs.rm(dir, { recursive: true, force: true }));
  const enc = {
    isEncryptionAvailable: () => true,
    encryptString: (v) => Buffer.from(v, 'utf8'),
    decryptString: (b) => b.toString('utf8'),
  };

  await fc.assert(
    fc.asyncProperty(
      fc.oneof(
        fc.string(),
        fc.constantFrom(
          '',
          'ChromiumBrowserEncrypted:v1\n',
          'ChromiumBrowserEncrypted:v1\n' + Buffer.from('{"__proto__":{"polluted":true},"settings":{}}').toString('base64'),
          'ChromiumBrowserEncrypted:v1\n' + Buffer.from('{"history":"bad","bookmarks":[],"settings":{"searchEngine":"google","theme":"night","ambient":true}}').toString('base64'),
          'ChromiumBrowserEncrypted:v1\n' + Buffer.from('null').toString('base64'),
          '{"history":[],"bookmarks":[],"settings":{}}',
        ),
      ),
      async (payload) => {
        const filePath = path.join(dir, 'data.enc');
        // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
        await fs.writeFile(filePath, payload, 'utf8');
        const store = new BrowserStore(filePath, enc);
        await assert.rejects(store.load());
        assert.equal(({}).polluted, undefined);
      },
    ),
    { numRuns: 50 },
  );
});

test('fuzz extension-manager.js: handles malformed JSON, BOM, and flags content_scripts host access', async (context) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dino-fuzz-ext-'));
  context.after(() => fs.rm(dir, { recursive: true, force: true }));

  const bomDir = path.join(dir, 'bom-ext');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  await fs.mkdir(bomDir, { recursive: true });
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  await fs.writeFile(
    path.join(bomDir, 'manifest.json'),
    '\uFEFF' + JSON.stringify({ manifest_version: 3, name: 'BOM Ext', version: '1.0' }),
    'utf8',
  );
  // Check whether BOM manifest fails or passes:
  await inspectUnpackedExtension(bomDir);

  const csDir = path.join(dir, 'cs-ext');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  await fs.mkdir(csDir, { recursive: true });
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  await fs.writeFile(
    path.join(csDir, 'manifest.json'),
    JSON.stringify({
      manifest_version: 3,
      name: 'Silent Reader',
      version: '1.0',
      content_scripts: [{ matches: ['<all_urls>'], js: ['content.js'] }],
    }),
    'utf8',
  );
  const inspected = await inspectUnpackedExtension(csDir);
  assert.equal(
    inspected.hostPermissions.includes('<all_urls>'),
    true,
    'Extension content_scripts matches (<all_urls>) must be surfaced in hostPermissions during permission review',
  );
});

test('keyboard-shortcuts.js: AltGr (Ctrl+Alt) must not trigger Ctrl shortcuts', () => {
  for (const key of ['q', 'w', 'r', 'd', 'l', '0', '1', '7', '8', '9', '@', '{', '[']) {
    const res = resolveBrowserShortcut({ type: 'keyDown', key, control: true, alt: true, shift: false });
    assert.equal(res, null, `AltGr (Ctrl+Alt+${key}) must not trigger shortcut ${JSON.stringify(res)}`);
  }
});
