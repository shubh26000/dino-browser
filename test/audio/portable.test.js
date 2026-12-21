const test = require('node:test');
const assert = require('node:assert/strict');
const { portableCurves, normalizeSettings } = require('../../audio/dsp');
const { downloadWarning, cleanTrackingParameters } = require('../../shields');
const { normalizeAddress } = require('../../navigation');

test('Android curve is accepted without applying invalid gain or extra bands', () => {
  const gains = [-6, -5, -3, -2, 0, 2, 3, 2, -1, -3];
  const encode = bands => JSON.stringify({ version: 1, presets: { Podcast: bands } });
  assert.deepEqual(portableCurves(encode(gains)), [['Podcast', gains]]);
  assert.deepEqual(normalizeSettings({ preset: 'podcast' }).bands.map(b => b.gain), gains);
  for (const bad of [[], [...gains, 0], gains.map(() => 13), gains.map(() => 1.5)]) {
    assert.throws(() => portableCurves(encode(bad)));
  }
});
test('warn for software and disguised filenames and preserve normal downloads', () => {
  assert.equal(downloadWarning('memo.pdf'), '');
  assert.equal(downloadWarning('invoice.pdf.EXE'), 'software');
  assert.equal(downloadWarning('tool.PKG'), 'software');
  assert.equal(downloadWarning('Dino.AppImage'), 'software');
  assert.equal(downloadWarning('browser.deb'), 'software');
  assert.equal(downloadWarning('binary', 'application/x-executable'), 'software');
  assert.equal(downloadWarning('photo\u202egpj.exe'), 'disguised');
  assert.equal(downloadWarning('unknown', 'application/java-archive'), 'software');
});
test('leave signed URLs intact during clean sharing', () => {
  const url = 'https://example.org/?utm_source=a&X-Amz-Signature=abc';
  assert.equal(cleanTrackingParameters(url, true), url);
  assert.equal(cleanTrackingParameters('https://example.org/?utm_source=a&keep=1#test'), 'https://example.org/?keep=1#test');
});
test('route explicit search shortcuts and encode user content', () => {
  assert.equal(normalizeAddress('@GitHub blue & green'), 'https://github.com/search?q=blue%20%26%20green');
  assert.equal(normalizeAddress('@youtube jazz'), 'https://www.youtube.com/results?search_query=jazz');
});

test('encrypted transfers include titles and links only and detect file changes', async () => {
  const { encryptLinks, decryptLinks } = require('../../privacy/link-transfer');
  const phrase = 'example-only-passphrase';
  const entries = [{ url: 'https://example.org/', title: 'Dino' }];
  const file = await encryptLinks([{ ...entries[0], history: ['private'], createdAt: 555 }], phrase);
  assert.deepEqual(await decryptLinks(file, phrase), entries);
  assert.equal(file.includes('example.org'), false);
  file[42] ^= 1;
  await assert.rejects(decryptLinks(file, phrase));
  await assert.rejects(encryptLinks([{ url: 'file:///example', title: 'Example' }], phrase));
});
