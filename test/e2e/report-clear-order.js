const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { launchBrowser } = require('./harness');

async function run() {
  const app = await launchBrowser({ packaged: process.argv.includes('--packaged'), logName: 'report-clear-order' });
  try {
    // Pause the first report rename, leaving all unrelated profile writes alone.
    await app.electronApp.evaluate(({ app: electron }) => {
      const fsp = process.getBuiltinModule('fs/promises');
      const target = process.getBuiltinModule('path').join(electron.getPath('userData'), 'breakage-reports.json');
      const original = fsp.rename;
      const entered = Promise.withResolvers();
      const release = Promise.withResolvers();
      globalThis.auditReportWrite = { entered, release };
      fsp.rename = async (from, to) => {
        if (to === target) {
          fsp.rename = original;
          entered.resolve();
          await release.promise;
        }
        return original(from, to);
      };
    });
    const add = app.uiPage.evaluate(() => window.browser.reportBreakage({ urlOrHost: 'https://test.invalid/' }));
    await app.electronApp.evaluate(() => globalThis.auditReportWrite.entered.promise);
    const clear = app.uiPage.evaluate(() => window.browser.clearBreakageReports());
    try {
      await Promise.race([clear, new Promise((resolve) => setTimeout(resolve, 250))]);
    } finally {
      await app.electronApp.evaluate(() => globalThis.auditReportWrite.release.resolve());
    }
    await Promise.all([add, clear]);
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
    const saved = await fs.readFile(path.join(app.profileDir, 'breakage-reports.json'), 'utf8');
    assert.deepEqual(JSON.parse(saved), []);
  } finally {
    await app.close();
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
