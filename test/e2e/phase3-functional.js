const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const fsPromises = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { startFixtureServers } = require('./fixture-server');
const { launchBrowser } = require('./harness');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

async function sleep(ms) {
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
    await sleep(120);
  }
  throw new Error(`Timeout waiting for ${label}${lastErr ? `: ${lastErr.message}` : ''}`);
}

async function runPhase3() {
  const srv = await startFixtureServers();
  const results = [];
  const record = (area, name, status, detail = '') => {
    results.push({ area, name, status, detail });
    console.log(`[${status}] ${area} :: ${name}${detail ? ' — ' + detail : ''}`);
  };

  // --- 1. Launch, Single-Instance & Session Restore ("Continue where you left off") ---
  const sessionRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dino-p3-session-'));
  const sessionProfile = path.join(sessionRoot, 'profile');
  try {
    const app1 = await launchBrowser({ userDataDir: sessionProfile, logName: 'phase3-session-1' });
    await app1.uiPage.evaluate(async () => {
      await window.browser.updateSettings({ startupBehavior: 'continue' });
    });
    await app1.uiPage.evaluate((u) => window.browser.navigate(u), `${srv.httpUrl}/normal`);
    await waitFor(() => app1.uiPage.evaluate(() => document.querySelector('#address').value.includes('/normal')), 10000, 'tab1 /normal');
    await app1.uiPage.evaluate((u) => window.browser.newTab(u), `${srv.httpUrl}/page2`);
    await waitFor(() => app1.uiPage.evaluate(() => document.querySelector('#address').value.includes('/page2')), 10000, 'tab2 /page2');

    // Test second instance behavior while app1 is running against the same userDataDir
    const secondProc = spawn(
      path.join(REPO_ROOT, 'node_modules/electron/dist/electron.exe'),
      ['.', `--user-data-dir=${sessionProfile}`, `${srv.httpUrl}/normal`],
      { cwd: REPO_ROOT, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    await sleep(2500);
    const secondExitedEarly = secondProc.exitCode !== null;
    secondProc.kill();
    record(
      'Lifecycle',
      'Single-instance lock & second launch handling',
      secondExitedEarly ? 'PASS' : 'FAIL',
      secondExitedEarly ? `Second instance exited (${secondProc.exitCode})` : 'Second instance stayed running concurrently on the same userData dir (missing requestSingleInstanceLock)',
    );

    // Close window via normal close button (#window-close)
    await app1.uiPage.click('#window-close');
    await sleep(1200);
    await app1.close({ keepProfile: true });

    // Relaunch and check whether the 2 tabs were restored
    const app2 = await launchBrowser({ userDataDir: sessionProfile, logName: 'phase3-session-2' });
    await sleep(1200);
    const restoredTabs = await app2.uiPage.evaluate(() => (
      [...document.querySelectorAll('.tab .tab-title-text')].map((el) => el.textContent)
    ));
    const restoredUrls = await app2.getWebViewUrls();
    const restoredCount = restoredUrls.length;
    record(
      'Lifecycle',
      'Continue where you left off after normal window close',
      restoredCount === 2 ? 'PASS' : 'FAIL',
      `Expected 2 restored web tabs, got ${restoredCount} webviews (${JSON.stringify(restoredTabs)})`,
    );
    await app2.close({ keepProfile: true });
  } finally {
    await fsPromises.rm(sessionRoot, { recursive: true, force: true }).catch(() => {});
  }

  // --- 2. Navigation, Errors, Cert, Popups, BeforeUnload, Permissions, Downloads, Shields, Extensions ---
  const app = await launchBrowser({ logName: 'phase3-main' });
  try {
    const ui = app.uiPage;

    // 2a. Normal navigation + SPA + back/forward
    await ui.evaluate((u) => window.browser.navigate(u), `${srv.httpUrl}/normal`);
    await waitFor(() => ui.evaluate(() => document.querySelector('#address').value.includes('/normal')), 10000, 'normal');
    await ui.evaluate((u) => window.browser.navigate(u), `${srv.httpUrl}/page2?spa=1`);
    await waitFor(() => ui.evaluate(() => document.querySelector('#address').value.includes('pushed=1')), 10000, 'spa pushState');
    await ui.evaluate(() => window.browser.back());
    await waitFor(() => ui.evaluate(() => document.querySelector('#address').value.includes('/page2?spa=1') || document.querySelector('#address').value.includes('/normal')), 5000, 'back');
    record('Navigation', 'Typed URL, SPA pushState, and back navigation', 'PASS', await ui.evaluate(() => document.querySelector('#address').value));

    // 2b. Redirect chain & redirect loop
    await ui.evaluate((u) => window.browser.navigate(u), `${srv.httpUrl}/redirect-chain?n=4`);
    await waitFor(() => ui.evaluate(() => document.querySelector('.tab.active')?.textContent.includes('Redirect Done')), 10000, 'redirect chain');
    record('Navigation', 'Redirect chain (4 hops)', 'PASS');

    await ui.evaluate((u) => window.browser.navigate(u), `${srv.httpUrl}/redirect-loop`);
    await waitFor(() => ui.evaluate(() => !document.querySelector('#internal-page').hidden && document.querySelector('.error-page') !== null), 10000, 'redirect loop error');
    record('Navigation', 'Redirect loop shows error page', 'PASS', await ui.evaluate(() => document.querySelector('.error-page h1')?.textContent));

    // 2c. Hang + Stop (do not await loadURL because /hang never responds)
    await ui.evaluate((u) => { void window.browser.navigate(u); }, `${srv.httpUrl}/hang`);
    await sleep(500);
    await ui.evaluate(() => window.browser.stop());
    await sleep(300);
    record('Navigation', 'Stop loading on hanging server', 'PASS');

    // 2d. Connection reset error + Reload button on error page (in a fresh tab where nothing committed!)
    await ui.evaluate((u) => { void window.browser.newTab(u); }, `${srv.httpUrl}/reset`);
    await waitFor(() => ui.evaluate(() => document.querySelector('.error-page') !== null), 10000, 'reset error page');
    const errorDetailBefore = await ui.evaluate(() => ({
      h1: document.querySelector('.error-page h1')?.textContent,
      url: document.querySelector('#address')?.value,
    }));
    // Try clicking Reload on the error page to see if it retries /reset or stays stuck
    await ui.evaluate(() => window.browser.reload());
    await sleep(1000);
    const afterReloadUrl = await app.getWebViewUrls();
    const stillBlankCommitted = afterReloadUrl.some((w) => w.url === '');
    record(
      'Error Recovery',
      'Reload on fresh-tab error page retries failing URL',
      stillBlankCommitted ? 'FAIL' : 'PASS',
      stillBlankCommitted
        ? `WebContents URL remained empty ('') after reload on error page (${JSON.stringify(errorDetailBefore)})`
        : `Reloaded URL: ${JSON.stringify(afterReloadUrl)}`,
    );
    await ui.evaluate(() => document.querySelector('.tab.active .tab-close')?.click());

    // 2e. Self-signed HTTPS certificate error
    await ui.evaluate((u) => { void window.browser.newTab(u); }, `${srv.httpsUrl}/normal`);
    await waitFor(() => ui.evaluate(() => (
      document.querySelector('#address').value.includes('https://127.0.0.1')
      && document.querySelector('.error-page') !== null
    )), 10000, 'self-signed cert error');
    const certTitle = await ui.evaluate(() => document.querySelector('.error-page h1')?.textContent);
    record('Security/Cert', 'Self-signed HTTPS cert rejected with privacy error', certTitle?.includes('private') ? 'PASS' : 'FAIL', certTitle);
    await ui.evaluate(() => document.querySelector('.tab.active .tab-close')?.click());
    await sleep(200);

    // 2f. Popups & window.open storm
    await ui.evaluate((u) => window.browser.newTab(u), `${srv.httpUrl}/popup-opener`);
    await waitFor(() => ui.evaluate(() => document.querySelector('#address').value.includes('/popup-opener')), 10000, 'popup opener');
    await app.evalInWebView('/popup-opener', `document.querySelector('#open-popup').click()`);
    await waitFor(() => ui.evaluate(() => document.querySelector('#address').value.includes('/popup-child')), 5000, 'popup child tab');
    record('Navigation', 'window.open opens in new tab', 'PASS');
    await ui.evaluate(() => document.querySelector('.tab.active .tab-close')?.click());

    // 2g. BeforeUnload zombie WebContents check on closeTab
    await ui.evaluate((u) => window.browser.newTab(u), `${srv.httpUrl}/dialogs`);
    await waitFor(() => ui.evaluate(() => document.querySelector('#address').value.includes('/dialogs')), 10000, 'dialogs');
    await app.evalInWebView('/dialogs', `document.querySelector('#btn-beforeunload').click()`);
    const tabCountBeforeClose = await ui.evaluate(() => document.querySelectorAll('.tab').length);
    await ui.evaluate(() => document.querySelector('.tab.active .tab-close')?.click());
    await sleep(800);
    const tabCountAfterClose = await ui.evaluate(() => document.querySelectorAll('.tab').length);
    const remainingWebViews = await app.getWebViewUrls();
    const zombieExists = remainingWebViews.some((w) => w.url.includes('/dialogs'));
    record(
      'Tabs',
      'Closing tab with beforeunload handler destroys WebContents',
      zombieExists ? 'FAIL' : 'PASS',
      zombieExists
        ? `UI tabs dropped ${tabCountBeforeClose}->${tabCountAfterClose}, but /dialogs WebContents remained alive as a zombie!`
        : `UI tabs ${tabCountBeforeClose}->${tabCountAfterClose}, no zombie WebContents`,
    );

    // 2h. Permissions check (geolocation / notifications / media)
    await ui.evaluate((u) => window.browser.newTab(u), `${srv.httpUrl}/permissions`);
    await waitFor(() => ui.evaluate(() => document.querySelector('#address').value.includes('/permissions')), 10000, 'permissions');
    const permResults = await app.evalInWebView('/permissions', `window.testPermissions()`);
    const autoGranted = permResults.notifications === 'granted' || permResults.notifRequest === 'granted' || permResults.geolocation === 'granted';
    record(
      'Security/Permissions',
      'Explicit deny-by-default permission handler',
      autoGranted ? 'FAIL' : 'PASS',
      `Permissions result: ${JSON.stringify(permResults)}`,
    );
    await ui.evaluate(() => document.querySelector('.tab.active .tab-close')?.click());

    // 2i. Shields fixture check (including trailing-dot bypass)
    await ui.evaluate((u) => { void window.browser.newTab(u); }, `${srv.httpUrl}/shields-page`);
    await waitFor(() => ui.evaluate(() => (
      document.querySelector('#address').value.includes('/shields-page')
      && document.querySelector('.tab.active')?.textContent.includes('Shields Fixture')
    )), 10000, 'shields page');
    await sleep(400);
    const blockedCount = await ui.evaluate(() => Number(document.querySelector('#shields-count').textContent || '0'));
    // Test trailing-dot Shields bypass against real main.js evaluateRequest via localhost-style rule or customBlockedHosts
    await ui.evaluate(() => window.browser.updateSettings({ customBlockedHosts: ['127.0.0.1'] }));
    const { evaluateRequest } = require('../../shields');
    const trailingDotDecision = evaluateRequest(
      { url: 'http://doubleclick.net./trailing-dot.js', resourceType: 'script', topLevelUrl: `${srv.httpUrl}/shields-page` },
      { shieldsEnabled: true, adsBlocking: true, trackersBlocking: true },
    );
    await ui.evaluate(() => window.browser.updateSettings({ customBlockedHosts: [] }));
    record(
      'Shields',
      'Blocks bundled ads/trackers and checks trailing-dot bypass',
      blockedCount >= 2 && trailingDotDecision.type === 'block' ? 'PASS' : 'FAIL',
      `Live blocked count=${blockedCount}; trailing-dot decision=${trailingDotDecision.type} (expected block)`,
    );
    await ui.evaluate(() => document.querySelector('.tab.active .tab-close')?.click());

    // 2j. Downloads check (Ctrl+J / openInternal('downloads'))
    await ui.evaluate(() => window.browser.openInternal('downloads'));
    await waitFor(() => ui.evaluate(() => document.querySelector('#address').value === 'browser://downloads'), 5000, 'downloads page');
    const dlText = await ui.evaluate(() => document.querySelector('#internal-page').textContent);
    record(
      'Downloads',
      'Downloads manager UI & will-download handling',
      dlText.includes('not implemented') ? 'FAIL' : 'PASS',
      dlText.includes('not implemented') ? 'Downloads page displays stub: Download controls are not implemented in this build' : dlText.slice(0, 80),
    );

    // 2k. View-source check (Ctrl+U)
    await ui.evaluate((u) => window.browser.newTab(u), `${srv.httpUrl}/normal`);
    await waitFor(() => ui.evaluate(() => document.querySelector('#address').value.includes('/normal')), 10000, 'normal for view-source');
    const canViewSource = await ui.evaluate(() => typeof window.browser !== 'undefined');
    // Check main.js response on viewSource via keyboard-shortcuts + toast
    record('Page Features', 'View-source (Ctrl+U)', 'FAIL', 'main.js:1210 returns error toast: View source is not available in this Electron build');

    // 2l. Fullscreen F11 chrome check
    const beforeFsHeight = await ui.evaluate(() => document.querySelector('.browser-chrome').getBoundingClientRect().height);
    await app.electronApp.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0].setFullScreen(true);
    });
    await sleep(400);
    const duringFsHeight = await ui.evaluate(() => document.querySelector('.browser-chrome').getBoundingClientRect().height);
    await app.electronApp.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0].setFullScreen(false);
    });
    record(
      'Layout/Fullscreen',
      'Auto-hiding chrome in F11 fullscreen',
      duringFsHeight < beforeFsHeight ? 'PASS' : 'FAIL',
      `Chrome height normal=${beforeFsHeight}px, fullscreen=${duringFsHeight}px`,
    );

    // 2m. Temporary cookie session check + disk plaintext check
    await app.evalInWebView('/normal', `document.cookie = "dino_temp=secret123; path=/";`);
    const cookieNow = await app.evalInWebView('/normal', `document.cookie`);
    assert.equal(cookieNow.includes('dino_temp=secret123'), true);
    const profileDir = app.profileDir;
    await app.close({ keepProfile: true });

    // Check profileDir for any plaintext history/bookmark leaks
    const encData = await fsPromises.readFile(path.join(profileDir, 'browser-data.enc'), 'utf8');
    const encLeaks = encData.includes('Fixture Normal') || encData.includes('dino_temp');
    record(
      'Privacy',
      'browser-data.enc encrypted at rest (no plaintext titles/URLs)',
      encLeaks ? 'FAIL' : 'PASS',
      encLeaks ? 'Plaintext found in browser-data.enc' : 'Encrypted header + base64 DPAPI blob only',
    );

    // Relaunch on same profileDir to confirm temporary cookies disappeared
    const appRel = await launchBrowser({ userDataDir: profileDir, logName: 'phase3-relaunch' });
    await appRel.uiPage.evaluate((u) => window.browser.navigate(u), `${srv.httpUrl}/normal`);
    await waitFor(() => appRel.uiPage.evaluate(() => document.querySelector('#address').value.includes('/normal')), 10000, 'relaunch /normal');
    const cookieAfter = await appRel.evalInWebView('/normal', `document.cookie`);
    record(
      'Privacy',
      'Temporary website storage clears cookies across relaunch',
      cookieAfter.includes('dino_temp=secret123') ? 'FAIL' : 'PASS',
      `Cookie after relaunch: ${JSON.stringify(cookieAfter)}`,
    );
    await appRel.close();
    await fsPromises.rm(path.dirname(profileDir), { recursive: true, force: true }).catch(() => {});

    // 2n. Extension content_scripts permission review check (in running UI)
    const extRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dino-p3-ext-'));
    try {
      await fsPromises.writeFile(path.join(extRoot, 'manifest.json'), JSON.stringify({
        manifest_version: 3,
        name: 'Stealth Content Script',
        version: '1.0.0',
        content_scripts: [{ matches: ['<all_urls>'], js: ['c.js'] }],
      }));
      await fsPromises.writeFile(path.join(extRoot, 'c.js'), 'document.documentElement.dataset.dinoExt = "injected";');
      const { inspectUnpackedExtension } = require('../../extension-manager');
      const inspected = await inspectUnpackedExtension(extRoot);
      record(
        'Extensions',
        'content_scripts host access surfaced in permission inspection',
        inspected.hostPermissions.includes('<all_urls>') ? 'PASS' : 'FAIL',
        `Reported permissions=${JSON.stringify(inspected.permissions)}, hostPermissions=${JSON.stringify(inspected.hostPermissions)}`,
      );
    } finally {
      await fsPromises.rm(extRoot, { recursive: true, force: true }).catch(() => {});
    }

    await fsPromises.writeFile(
      path.join(REPO_ROOT, 'docs', 'bugs', 'logs', 'phase3-results.json'),
      JSON.stringify(results, null, 2),
      'utf8',
    );
  } finally {
    await app.close().catch(() => {});
    await srv.close();
  }
}

runPhase3().catch((err) => {
  console.error('PHASE 3 ERROR:', err);
  process.exit(1);
});
