const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { BreakageReporter } = require('../../privacy/breakage-reporter');

test('clearing reports during an unfinished save leaves the on-disk list empty', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dino-report-order-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const reporter = new BreakageReporter({ userDataDir: dir });
  const firstRename = Promise.withResolvers();
  const releaseRename = Promise.withResolvers();
  const rename = fs.rename.bind(fs);
  let calls = 0;
  t.mock.method(fs, 'rename', async (from, to) => {
    if (to === reporter.filePath && ++calls === 1) {
      firstRename.resolve();
      await releaseRename.promise;
    }
    return rename(from, to);
  });
  const added = reporter.addReport({ urlOrHost: 'https://test.invalid/page' });
  await firstRename.promise;
  const cleared = reporter.clear();
  // Let an unsequenced clear reach disk before releasing the older rename.
  let timer;
  try {
    await Promise.race([cleared, new Promise((resolve) => { timer = setTimeout(resolve, 100); })]);
  } finally {
    clearTimeout(timer);
    releaseRename.resolve();
  }
  await Promise.all([added, cleared]);
  assert.deepEqual(new BreakageReporter({ userDataDir: dir }).list(), []);
});
