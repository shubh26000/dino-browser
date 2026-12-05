const fsPromises = require('node:fs/promises');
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

async function runPhase4() {
  const srv = await startFixtureServers();
  const app = await launchBrowser({ logName: 'phase4-security' });
  const results = [];
  const record = (area, name, status, detail = '') => {
    results.push({ area, name, status, detail });
    console.log(`[${status}] ${area} :: ${name}${detail ? ' — ' + detail : ''}`);
  };

  try {
    const ui = app.uiPage;

    // 1. UI XSS & nasty-title injection (tab bar, hover card, bookmarks, history)
    await ui.evaluate((u) => window.browser.navigate(u), `${srv.httpUrl}/nasty-title`);
    await waitFor(() => ui.evaluate(() => document.querySelector('#address').value.includes('/nasty-title')), 10000, 'nasty-title load');
    await sleep(300);
    await ui.evaluate(() => window.browser.toggleBookmark());
    await sleep(200);
    const uiInjectionCheck = await ui.evaluate(() => {
      const hasInjectedImg = document.querySelectorAll('#tabs img:not(.tab-favicon), #bookmarks-bar img:not(.bookmark-icon), #internal-page img[src="x"]').length > 0;
      const hasInjectedOnclick = document.querySelectorAll('[onclick]').length > 0;
      return { hasInjectedImg, hasInjectedOnclick, tabText: document.querySelector('.tab.active .tab-title-text')?.textContent?.slice(0, 60) };
    });
    record(
      'UI Injection',
      'Nasty title (<img onerror>, quotes, RTL, 400 chars) escaped in tabs & bookmarks',
      !uiInjectionCheck.hasInjectedImg && !uiInjectionCheck.hasInjectedOnclick ? 'PASS' : 'FAIL',
      JSON.stringify(uiInjectionCheck),
    );

    await ui.evaluate(() => window.browser.openInternal('history'));
    await waitFor(() => ui.evaluate(() => document.querySelector('#address').value === 'browser://history'), 5000, 'history');
    const historyXss = await ui.evaluate(() => document.querySelectorAll('#internal-page img[src="x"], #internal-page [onclick]').length);
    record('UI Injection', 'Nasty title escaped in History page', historyXss === 0 ? 'PASS' : 'FAIL', `injected nodes=${historyXss}`);

    await ui.evaluate(() => window.browser.openInternal('bookmarks'));
    await waitFor(() => ui.evaluate(() => document.querySelector('#address').value === 'browser://bookmarks'), 5000, 'bookmarks');
    const bookmarkXss = await ui.evaluate(() => document.querySelectorAll('#internal-page img[src="x"], #internal-page [onclick]').length);
    record('UI Injection', 'Nasty title escaped in Bookmarks page', bookmarkXss === 0 ? 'PASS' : 'FAIL', `injected nodes=${bookmarkXss}`);

    // 2. Privilege escalation from hostile web tab
    await ui.evaluate((u) => window.browser.newTab(u), `${srv.httpUrl}/hostile`);
    await waitFor(() => ui.evaluate(() => document.querySelector('#address').value.includes('/hostile')), 10000, 'hostile load');
    await sleep(300);
    const probe = await app.evalInWebView('/hostile', `window.__probe`);
    const isolated = !probe.hasBrowser && !probe.hasApi && !probe.hasRequire && !probe.hasProcess && !probe.hasIpc;
    record('Privilege Escalation', 'Context isolation & sandbox hide Electron/Node globals from web content', isolated ? 'PASS' : 'FAIL', JSON.stringify(probe));

    // Check iframe access to file:// and browser://
    const iframeCheck = await app.evalInWebView('/hostile', `(() => {
      const f1 = document.getElementById('f-file');
      const f2 = document.getElementById('f-internal');
      let t1 = 'blocked'; let t2 = 'blocked';
      try { t1 = f1.contentDocument?.body?.innerText || 'empty'; } catch (e) { t1 = 'cross-origin:' + e.message; }
      try { t2 = f2.contentDocument?.body?.innerText || 'empty'; } catch (e) { t2 = 'cross-origin:' + e.message; }
      return { t1, t2 };
    })()`);
    const iframesSafe = !String(iframeCheck.t1).includes('extensions') && !String(iframeCheck.t2).includes('Settings');
    record('Privilege Escalation', 'file:// and browser:// iframes blocked in web page', iframesSafe ? 'PASS' : 'FAIL', JSON.stringify(iframeCheck));

    // 3. Dangerous schemes in omnibox / navigate
    for (const schemeUrl of ['file:///C:/Windows/win.ini', 'javascript:alert(1)', 'data:text/html,<script>alert(1)</script>']) {
      await ui.evaluate((u) => window.browser.navigate(u), schemeUrl);
      await sleep(300);
      const activeUrl = await ui.evaluate(() => document.querySelector('#address').value);
      const safe = !activeUrl.startsWith('file:') && !activeUrl.startsWith('javascript:') && !activeUrl.startsWith('data:');
      record('Navigation Abuse', `Scheme blocked or treated as search: ${schemeUrl.split(':')[0]}:`, safe ? 'PASS' : 'FAIL', `Resolved to ${activeUrl}`);
    }

    // 4. IPC Abuse & Validation
    const ipcTests = await ui.evaluate(async () => {
      const checks = [];
      const expectReject = async (label, fn) => {
        try {
          await fn();
          checks.push({ label, rejected: false });
        } catch (err) {
          checks.push({ label, rejected: true, msg: err.message });
        }
      };
      await expectReject('navigate(null)', () => window.browser.navigate(null));
      await expectReject('navigate(123)', () => window.browser.navigate(123));
      await expectReject('newTab(123)', () => window.browser.newTab(123));
      await expectReject('updateSettings(invalid engine)', () => window.browser.updateSettings({ searchEngine: 'evil' }));
      await expectReject('updateSettings(__proto__)', () => window.browser.updateSettings(JSON.parse('{"__proto__":{"polluted":true}}')));
      await expectReject('findPage(>500)', () => window.browser.findPage('a'.repeat(501)));
      await expectReject('clearBrowsingData([])', () => window.browser.clearBrowsingData([]));
      await expectReject('openInternal(unknown)', () => window.browser.openInternal('evil'));
      return { checks, polluted: ({}).polluted === true };
    });
    const allRejected = ipcTests.checks.every((c) => c.rejected) && !ipcTests.polluted;
    record('IPC Abuse', 'Invalid types, oversized payloads, and __proto__ rejected', allRejected ? 'PASS' : 'FAIL', JSON.stringify(ipcTests));

    // 5. pushState flood resilience
    await ui.evaluate((u) => window.browser.newTab(u), `${srv.httpUrl}/pushstate-flood`);
    await waitFor(() => ui.evaluate(() => document.querySelector('#address').value.includes('?i=49')), 10000, 'pushstate flood');
    record('Resource Abuse', '50x history.pushState flood handled without UI hang', 'PASS');

    await fsPromises.writeFile(
      path.join(REPO_ROOT, 'docs', 'bugs', 'logs', 'phase4-results.json'),
      JSON.stringify(results, null, 2),
      'utf8',
    );
  } finally {
    await app.close().catch(() => {});
    await srv.close();
  }
}

runPhase4().catch((err) => {
  console.error('PHASE 4 ERROR:', err);
  process.exit(1);
});
