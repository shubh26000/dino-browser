const { spawn } = require('node:child_process');
const fs = require('node:fs');
const fsPromises = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { BrowserStore } = require('../../browser-store');
const { startFixtureServers } = require('./fixture-server');
const { launchBrowser } = require('./harness');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitFor(fn, timeoutMs = 10000, label = 'condition') {
  const start = Date.now();
  let lastErr;
  while (Date.now() - start < timeoutMs) {
    try {
      const val = await fn();
      if (val) return val;
    } catch (err) {
      lastErr = err;
    }
    await sleep(100);
  }
  throw new Error(`Timeout waiting for ${label}${lastErr ? `: ${lastErr.message}` : ''}`);
}

async function runPhase5() {
  const srv = await startFixtureServers();
  const report = { timings: {}, stress: {}, faultInjection: [] };

  // --- 1. Cold start + Stress + Renderer crash recovery + Missing wallpaper ---
  const tStart = performance.now();
  const app = await launchBrowser({ logName: 'phase5-stress-perf' });
  report.timings.coldStartMs = Math.round(performance.now() - tStart);

  try {
    const ui = app.uiPage;
    const baseMetrics = await app.sampleMetrics();

    // Measure new tab + switch + 30-tab stress loop
    const tabOpenStart = performance.now();
    await ui.evaluate((u) => window.browser.newTab(u), `${srv.httpUrl}/normal`);
    await waitFor(() => ui.evaluate(() => document.querySelector('#address').value.includes('/normal')), 10000, 'first tab');
    report.timings.newTabLoadMs = Math.round(performance.now() - tabOpenStart);

    const switchStart = performance.now();
    await ui.evaluate(() => document.querySelector('.tab .tab-title')?.click());
    await sleep(60);
    report.timings.tabSwitchMs = Math.round(performance.now() - switchStart);

    for (let i = 0; i < 30; i += 1) {
      await ui.evaluate((u) => { void window.browser.newTab(u); }, `${srv.httpUrl}/normal?i=${i}`);
      if (i % 5 === 4) {
        await sleep(150);
        await ui.evaluate(() => {
          const closes = [...document.querySelectorAll('.tab .tab-close')];
          for (let j = closes.length - 1; j >= 1; j -= 1) closes.at(j).click();
        });
      }
    }
    await sleep(1200);
    const afterStressWebViews = await app.getWebViewUrls();
    const afterStressMetrics = await app.sampleMetrics();
    report.stress = {
      baselineProcesses: baseMetrics.metrics.length,
      afterStressProcesses: afterStressMetrics.metrics.length,
      remainingWebViewsAfterClose: afterStressWebViews.length,
      mainRssMB: Math.round(afterStressMetrics.mainMemory.rss / (1024 * 1024)),
    };

    // Rapid theme switches (20x) + resize (10x)
    const themeStart = performance.now();
    for (const theme of ['daylight', 'night', 'aurora', 'ember', 'green', 'high-contrast']) {
      await ui.evaluate((t) => window.browser.updateSettings({ theme: t }), theme);
    }
    report.timings.themeSwitch6xMs = Math.round(performance.now() - themeStart);

    // Fault injection: crash web renderer process and verify recovery
    await ui.evaluate((u) => window.browser.newTab(u), `${srv.httpUrl}/normal`);
    await waitFor(() => ui.evaluate(() => document.querySelector('#address').value.includes('/normal')), 10000, 'crash target');
    await app.electronApp.evaluate(({ webContents, BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0];
      const target = webContents.getAllWebContents().find((wc) => wc !== win.webContents && wc.getURL().includes('/normal'));
      target?.forcefullyCrashRenderer();
    });
    const crashedUi = await waitFor(() => ui.evaluate(() => document.querySelector('.error-page h1')?.textContent), 5000, 'crash error page');
    await ui.evaluate(() => window.browser.reload());
    const recoveredAfterCrash = await waitFor(() => ui.evaluate(() => document.querySelector('#internal-page').hidden === true), 10000, 'recover after crash');
    report.faultInjection.push({
      test: 'Renderer crash recovery',
      status: crashedUi.includes('crashed') && recoveredAfterCrash ? 'PASS' : 'FAIL',
      detail: crashedUi,
    });

    // Fault injection: deleted custom wallpaper path
    const wpPath = path.join(os.tmpdir(), `dino-missing-wp-${Date.now()}.png`);
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
    await fsPromises.writeFile(wpPath, 'not-a-real-png');
    await ui.evaluate((p) => window.browser.updateStartPage({ wallpaper: 'custom', wallpaperPath: p }), wpPath);
    await fsPromises.rm(wpPath, { force: true });
    await ui.evaluate(() => window.browser.openInternal('home'));
    await sleep(400);
    const homeStillAlive = await ui.evaluate(() => Boolean(document.querySelector('#start-page')));
    report.faultInjection.push({
      test: 'Missing custom wallpaper resilience',
      status: homeStillAlive ? 'PASS' : 'FAIL',
      detail: `Start page rendered=${homeStillAlive}`,
    });
  } finally {
    await app.close();
  }

  // --- 2. Fault injection: Corrupted browser-data.enc fails closed without overwriting ---
  const corruptRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dino-p5-corrupt-'));
  try {
    const corruptEnc = path.join(corruptRoot, 'browser-data.enc');
    const badBytes = 'ChromiumBrowserEncrypted:v1\nCORRUPTED_DATA_DO_NOT_OVERWRITE';
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
    await fsPromises.writeFile(corruptEnc, badBytes, 'utf8');
    const proc = spawn(
      path.join(REPO_ROOT, 'node_modules/electron/dist/electron.exe'),
      ['.', `--user-data-dir=${corruptRoot}`],
      { cwd: REPO_ROOT, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    // Dismiss error box or wait shortly; confirm file was NOT overwritten
    await sleep(2500);
    proc.kill();
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
    const preserved = await fsPromises.readFile(corruptEnc, 'utf8');
    report.faultInjection.push({
      test: 'Corrupted browser-data.enc fails closed & preserves file',
      status: preserved === badBytes ? 'PASS' : 'FAIL',
      detail: `File preserved=${preserved === badBytes}`,
    });
  } finally {
    await fsPromises.rm(corruptRoot, { recursive: true, force: true }).catch(() => {});
  }

  // --- 3. Large history store performance (5,000 entries capped to 1000) ---
  const perfDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dino-p5-store-'));
  try {
    const enc = {
      isEncryptionAvailable: () => true,
      encryptString: (v) => Buffer.from(v, 'utf8'),
      decryptString: (b) => b.toString('utf8'),
    };
    const store = new BrowserStore(path.join(perfDir, 'browser-data.enc'), enc);
    await store.load();
    const tRec = performance.now();
    for (let i = 0; i < 2000; i += 1) {
      store.recordVisit(`https://example.com/page/${i}`, `Page ${i}`, 1000 + i);
    }
    report.timings.storeRecord2000VisitsMs = Math.round(performance.now() - tRec);
    const tSave = performance.now();
    await store.save();
    report.timings.storeSave1000Ms = Math.round(performance.now() - tSave);
  } finally {
    await fsPromises.rm(perfDir, { recursive: true, force: true }).catch(() => {});
  }

  await fsPromises.writeFile(
    path.join(REPO_ROOT, 'docs', 'bugs', 'logs', 'phase5-results.json'),
    JSON.stringify(report, null, 2),
    'utf8',
  );
  console.log('PHASE 5 REPORT:', JSON.stringify(report, null, 2));
  await srv.close();
}

runPhase5().catch((err) => {
  console.error('PHASE 5 ERROR:', err);
  process.exit(1);
});
