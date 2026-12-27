'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { suspiciousAddress, reviewExtension } = require('../../privacy/navigation-safety');
const { MalwareGuard } = require('../../privacy/malware-guard');
const { runBeforeRequestSteps } = require('../../privacy/request-pipeline');
const { downloadWarning } = require('../../shields');

test('lookalikes are checked during navigation only and respect local controls', () => {
  const guard = new MalwareGuard();
  for (const url of ['https://www.google.com/', 'https://github.com/', 'https://site.example/google.com', 'https://payments.example/?id=microsoft.com']) {
    assert.equal(suspiciousAddress(url), false);
  }
  for (const host of ['accounts.google.com.example.org', 'раypal.com', 'g00gle.com']) {
    const url = new URL('https://' + host);
    assert.equal(suspiciousAddress(url.href), true);
    assert.equal(guard.matchUrl(url.href, new Set([url.hostname]), true).blocked, false);
    const result = runBeforeRequestSteps({ url: url.href, resourceType: 'mainFrame' }, { malwareGuard: guard, settings: {}, topLevelUrl: url.href });
    assert.equal(result.reason, 'malware');
  }
  assert.equal(suspiciousAddress('https://google.com@site.example/'), true);
});

test('protected sessions upgrade insecure GETs without replaying POST bodies', () => {
  const url = 'http://site.example/';
  const ctx = { protectedSession: true, settings: {}, topLevelUrl: url };
  const check = method => runBeforeRequestSteps({ url, resourceType: 'mainFrame', method }, ctx);
  assert.equal(check('GET').redirectUrl, 'https://site.example/');
  assert.equal(check('POST').action, 'block');
});

test('extension access expansion requires affirmative review', async () => {
  const record = { path: 'sample', name: 'Sample', permissions: [], hostPermissions: ['https://sample.example/*'] };
  const changed = { ...record, hostPermissions: ['<all_urls>'] };
  assert.equal(await reviewExtension(record, () => record, assert.fail), record);
  assert.equal(await reviewExtension(record, () => changed, opts => {
    assert.equal(opts.defaultId, 0);
    assert.match(opts.detail, /all_urls/);
    return { response: 0 };
  }), null);
  assert.equal(await reviewExtension(record, () => changed, () => ({ response: 1 })), changed);
});

test('disguised downloads and additional desktop packages require review', () => {
  for (const name of ['Setup.AppImage', 'photo.jpg.iso', 'file.cpl', 'package.deb', 'sample.rpm']) assert.equal(downloadWarning(name), 'software');
  assert.equal(downloadWarning('photo\u200b.png'), 'disguised');
  assert.equal(downloadWarning('photo.png'), '');
});
