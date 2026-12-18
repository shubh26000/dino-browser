'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const mac = require('../../mac-update');

async function run() {
  const update = await mac.latest('2.0.4', false);
  assert.ok(update, 'Expected a public Apple Silicon preview');
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'dino-update-test-'));
  try {
    const file = await mac.download(directory, update, () => {});
    await mac.verify(file, update);
    assert.match(execFileSync('/usr/bin/xattr', ['-p', 'com.apple.quarantine', file], { encoding: 'utf8' }), /Dino Browser/);
    execFileSync('/usr/bin/hdiutil', ['verify', file]);
    assert.equal(await mac.download(directory, update, () => assert.fail('Redownload')), file);
    console.log('Verified GitHub download', update.name);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
