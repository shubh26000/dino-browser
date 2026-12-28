'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const test = require('node:test');
const path = require('node:path');

test('threat snapshot and QR decoder are the reviewed upstream bytes', () => {
  for (const [file, expected] of [
    ['tif.txt', 'd28fa8d9683717ce8e499dbe29a999a7b0a344fadd40e0ef1d8ce452dbdaef6a'],
    ['jsqr.vendor', 'bc40c8a15196236b2314db0856f72ca0b49980cd5413b8c852a7349f5fee0859'],
  ]) {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Two fixed bundled assets.
    const data = fs.readFileSync(path.join(__dirname, '../../privacy/shared', file));
    assert.equal(createHash('sha256').update(data).digest('hex'), expected);
  }
});

test('vault and QR documents restrict all network connections and scripts', () => {
  for (const name of ['vault', 'review']) {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Known, local HTML documents.
    const html = fs.readFileSync(path.join(__dirname, '../../privacy/shared', name + '.html'), 'utf8');
    assert.match(html, /default-src 'none'; script-src 'self'; style-src 'self'; form-action 'none'/);
    assert.doesNotMatch(html, /connect-src|unsafe-inline|unsafe-eval|<iframe/i);
  }
});
