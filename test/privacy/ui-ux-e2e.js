'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');
const { generateSelfSignedCert } = require('../e2e/self-signed-cert');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const PACKAGED = process.argv.includes('--packaged');

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function waitForPage(app, needle, timeoutMs = 8000) {
  const parts = Array.isArray(needle) ? needle : [needle];
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const found = await app.evaluate(({ webContents }, substrs) => {
      const wc = webContents.getAllWebContents().find(
        (c) => !c.isDestroyed() && substrs.every((s) => c.getURL().includes(s)),
      );
      return Boolean(wc && !wc.isLoading());
    }, parts);
    if (found) return;
    await sleep(120);
  }
  throw new Error(`Timed out waiting for ${parts.join(' & ')}`);
}

async function waitForChromeColor(ui, color) {
  // A hosted desktop can stop scheduling animation frames once the toolbar
  // settles. Read the final style independently of the frame-by-frame trace.
  const toolbar = ui.locator('.toolbar');
  const deadline = Date.now() + 5000;
  for (;;) {
    const actual = await toolbar.evaluate((element) => window.getComputedStyle(element).backgroundColor);
    if (actual === color) return;
    if (Date.now() >= deadline) throw new Error(`Expected toolbar to settle at ${color}, got ${actual}`);
    await sleep(50);
  }
}

async function runUiUxE2E() {
  const cert = generateSelfSignedCert('darksite.example');
  let httpsPort = 0;

  const httpsSrv = https.createServer({ key: cert.key, cert: cert.cert }, (req, res) => {
    const pathname = (req.url || '/').split('?')[0];
    if (pathname === '/dark') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><head>
        <meta name="theme-color" content="#161b26">
      </head><body><h1>Dark Site</h1><script>window.__inlineActive = true;</script></body></html>`);
      return;
    }
    if (pathname === '/broken.ico') {
      res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
      res.end('not-an-ico');
      return;
    }
    if (pathname === '/favicon.png') {
      const png = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        'base64',
      );
      res.writeHead(200, { 'Content-Type': 'image/png' });
      res.end(png);
      return;
    }
    if (pathname === '/light' || pathname === '/slow-light') {
      const sendLightPage = () => {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!doctype html><html><head>
        <title>Light Search</title>
        <meta name="theme-color" content="#ffffff">
        <link rel="shortcut icon" href="/broken.ico">
        <link rel="icon" type="image/png" href="/favicon.png">
      </head><body><h1>Light Site</h1></body></html>`);
      };
      if (pathname === '/slow-light') setTimeout(sendLightPage, 550);
      else sendLightPage();
      return;
    }
    if (pathname === '/painted' || pathname === '/unpainted') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(pathname === '/painted'
        ? '<!doctype html><body style="background: #527c56"><h1>CSS-painted page</h1>'
        : '<!doctype html><h1>Unpainted page</h1>');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('ok');
  });
  await new Promise((r) => httpsSrv.listen(0, '127.0.0.1', r));
  httpsPort = httpsSrv.address().port;

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dino-uiux-e2e-'));
  const profile = path.join(root, 'profile');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
  fs.mkdirSync(profile, { recursive: true });
  const executablePath = PACKAGED
    ? path.join(REPO_ROOT, 'dist', 'win-unpacked', 'Dino Browser.exe')
    : path.join(REPO_ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
  const hostRules = 'MAP darksite.example 127.0.0.1, MAP lightsite.example 127.0.0.1';
  const baseArgs = [
    `--user-data-dir=${profile}`,
    `--host-resolver-rules=${hostRules}`,
    '--ignore-certificate-errors',
  ];
  const args = PACKAGED ? baseArgs : ['.', ...baseArgs];

  const app = await _electron.launch({ executablePath, cwd: REPO_ROOT, args });
  try {
    const ui = await app.firstWindow();
    await ui.waitForSelector('.tab');
    await sleep(300);

    // 1. Browser opens maximized automatically
    const isMaximized = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMaximized());
    assert.equal(isMaximized, true, 'Dino Browser should automatically open maximized on launch');
    const reloadPath = await ui.locator('#reload svg path').getAttribute('d');

    // 2. Unified Start Page stats card check
    const statsLayout = await ui.evaluate(() => {
      const card = document.querySelector('.privacy-stats .privacy-stats-card');
      const items = [...document.querySelectorAll('.privacy-stats .privacy-stats-card .privacy-stat')];
      return {
        hasUnifiedCard: Boolean(card),
        cardCount: document.querySelectorAll('.privacy-stats .privacy-stats-card').length,
        labels: items.map((el) => el.querySelector('span')?.textContent),
        hasWeekChart: Boolean(card?.querySelector('[data-privacy-week-chart]')),
      };
    });
    assert.equal(statsLayout.hasUnifiedCard, true, 'Start page stats must be grouped into one unified card');
    assert.equal(statsLayout.cardCount, 1);
    assert.deepEqual(statsLayout.labels, ['Trackers & ads blocked', 'Bandwidth saved (est.)', 'Time saved (est.)']);
    assert.equal(statsLayout.hasWeekChart, true);
    const home = ui.locator('#start-page');
    await home.getByRole('searchbox', { name: 'Search the web or enter an address' }).waitFor();
    await home.getByRole('button', { name: 'Search', exact: true }).waitFor();
    assert.equal(await home.getByRole('combobox', { name: /search engine/i, includeHidden: true }).count(), 0);
    await home.getByRole('search', { name: 'Google search' }).locator('img[src="assets/google-g.png"]').waitFor();
    await home.getByRole('button', { name: 'Wallpapers', exact: true }).click();
    const gallery = home.getByRole('dialog', { name: 'Customize start page' });
    const lake = gallery.getByRole('button', { name: 'Alpine Lake', exact: true });
    await lake.click();
    await ui.waitForFunction(() => document.querySelector('[data-start-wallpaper="alpine-lake"]')?.getAttribute('aria-pressed') === 'true'
      && document.querySelector('.start-wallpaper.is-loaded')?.getAttribute('src') === 'assets/wallpapers/alpine-lake.jpg');
    await gallery.getByRole('button', { name: 'Done', exact: true }).click();
    await ui.evaluate(() => window.browser.openInternal('settings'));
    const engine = ui.locator('[data-setting-key="searchEngine"]');
    await engine.selectOption('bing');
    await ui.waitForFunction(async () => (await window.browser.getLibrary()).settings.searchEngine === 'bing');
    await ui.evaluate(() => window.browser.openInternal('home'));
    await home.getByRole('search', { name: 'Web search' }).waitFor();
    assert.equal(await home.locator('img[src="assets/google-g.png"]').count(), 0);
    assert.equal(await home.getAttribute('data-wallpaper'), 'alpine-lake');
    await ui.evaluate(() => window.browser.openInternal('settings'));
    await engine.selectOption('google');
    await ui.waitForFunction(async () => (await window.browser.getLibrary()).settings.searchEngine === 'google');
    await ui.evaluate(() => window.browser.openInternal('home'));
    await home.getByRole('button', { name: 'Search', exact: true }).waitFor();

    // A full shortcut grid should scroll separately from Privacy activity.
    const shortcuts = Array.from({ length: 20 }, (_, index) => ({
      id: `layout-${index}`,
      title: `Site ${index + 1}`,
      url: `https://site-${index + 1}.example/`,
    }));
    await ui.evaluate((entries) => window.browser.updateStartPage({ shortcuts: entries }), shortcuts);
    await ui.waitForFunction(() => document.querySelectorAll('.start-shortcut').length === 20);
    await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((entry) => entry.webContents.getURL().endsWith('/index.html'));
      win.unmaximize();
      win.setSize(860, 555);
    });
    await ui.waitForFunction(() => window.innerHeight <= 565 && window.innerWidth <= 875);
    const compactLayout = await home.evaluate((root) => {
      const content = root.querySelector('.start-content');
      const privacy = root.querySelector('.privacy-stats-card');
      const icon = root.querySelector('.start-shortcut-icon');
      const before = privacy.getBoundingClientRect();
      content.scrollTop = content.scrollHeight;
      const after = privacy.getBoundingClientRect();
      return {
        scrolled: content.scrollTop > 0,
        privacyVisible: before.top >= content.getBoundingClientRect().bottom && before.bottom <= root.getBoundingClientRect().bottom,
        privacyStayedPut: before.top === after.top,
        iconIsCompact: icon.offsetHeight === icon.offsetWidth && icon.offsetHeight <= 56,
      };
    });
    assert.deepEqual(compactLayout, {
      scrolled: true, privacyVisible: true, privacyStayedPut: true, iconIsCompact: true,
    });
    await ui.evaluate(() => window.browser.updateStartPage({ shortcuts: [] }));
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows().find((entry) => entry.webContents.getURL().endsWith('/index.html')).maximize();
    });
    await ui.waitForFunction(() => document.querySelector('#window-maximize').getAttribute('aria-label') === 'Restore window');

    // 3. Open + new tab -> verify + stays after last tab even when first tab is active -> trigger hover card (>500ms) -> close it -> verify address bar is HTCLIENT
    await ui.click('#new-tab');
    await sleep(150);
    await ui.locator('.tab .tab-title').first().click();
    await sleep(150);
    const plusPos = await ui.evaluate(() => {
      const strip = document.querySelector('#tabs');
      const tabs = [...strip.querySelectorAll('.tab')];
      const plus = document.querySelector('#new-tab');
      const lastTab = tabs[tabs.length - 1];
      return {
        followsStrip: strip.nextElementSibling === plus,
        clickable: document.elementFromPoint(plus.getBoundingClientRect().left + 3,
          plus.getBoundingClientRect().top + 4)?.closest('button') === plus,
        plusLeft: Math.round(plus.getBoundingClientRect().left),
        lastTabRight: Math.round(lastTab.getBoundingClientRect().right),
        firstActive: tabs[0].classList.contains('active'),
      };
    });
    assert.equal(plusPos.firstActive, true);
    assert.equal(plusPos.clickable, true, 'New tab button edge must be clickable');
    assert.equal(plusPos.followsStrip, true, '#new-tab must stay after the last tab');
    assert.ok(plusPos.plusLeft >= plusPos.lastTabRight, `#new-tab (${plusPos.plusLeft}) must be right of last tab (${plusPos.lastTabRight})`);
    await ui.locator('.tab').last().locator('.tab-title').click();
    await ui.hover('.tab.active');
    await sleep(650);
    await ui.click('.tab.active .tab-close');
    await sleep(650);

    const barRegionCheck = await ui.evaluate(() => {
      const addr = document.querySelector('#address');
      const wrap = document.querySelector('.address-wrap');
      const card = document.querySelector('#tab-hover-card');
      const r = addr.getBoundingClientRect();
      return {
        dpr: window.devicePixelRatio,
        addrAppRegion: window.getComputedStyle(addr).webkitAppRegion,
        wrapAppRegion: window.getComputedStyle(wrap).webkitAppRegion,
        cardAppRegion: card ? window.getComputedStyle(card).webkitAppRegion : null,
        points: [0.15, 0.35, 0.55, 0.75, 0.9].map((f) => ({
          x: r.left + r.width * f,
          y: r.top + r.height / 2,
        })),
      };
    });
    assert.equal(barRegionCheck.addrAppRegion, 'no-drag');
    assert.equal(barRegionCheck.wrapAppRegion, 'no-drag');
    if (barRegionCheck.cardAppRegion !== null) {
      assert.equal(barRegionCheck.cardAppRegion, 'no-drag', '#tab-hover-card must never inherit -webkit-app-region: drag');
    }
    if (process.platform === 'win32') {
      const winInfo = await app.evaluate(({ BrowserWindow }) => {
        const w = BrowserWindow.getAllWindows()[0];
        return { hwnd: w.getNativeWindowHandle().readInt32LE(0), cb: w.getContentBounds() };
      });
      const psPts = barRegionCheck.points.map((p) => ({
        sx: Math.round((winInfo.cb.x + p.x) * barRegionCheck.dpr),
        sy: Math.round((winInfo.cb.y + p.y) * barRegionCheck.dpr),
      }));
      const htScript = `
Add-Type @'
using System;
using System.Runtime.InteropServices;
public class DinoNcHit {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
}
'@
[DinoNcHit]::SetProcessDPIAware() | Out-Null
$h = [IntPtr]${winInfo.hwnd}
$pts = '${JSON.stringify(psPts)}' | ConvertFrom-Json
foreach ($p in $pts) {
  $lp = (($p.sy -band 0xFFFF) -shl 16) -bor ($p.sx -band 0xFFFF)
  [DinoNcHit]::SendMessage($h, 0x0084, [IntPtr]::Zero, [IntPtr]$lp).ToInt32()
}`;
      const hits = execFileSync('powershell.exe', ['-NoProfile', '-Command', htScript], { encoding: 'utf8' })
        .trim()
        .split(/\r?\n/)
        .map((line) => Number(line.trim()));
      assert.deepEqual(hits, psPts.map(() => 1), `Address bar points must all hit-test as HTCLIENT (1), got ${JSON.stringify(hits)}`);
    }

    await ui.click('#address');
    await sleep(100);
    await ui.keyboard.type(`https://darksite.example:${httpsPort}/dark`);
    await ui.keyboard.press('Enter');
    await waitForPage(app, ['darksite.example', '/dark']);
    await waitForChromeColor(ui, 'rgb(22, 27, 38)');

    // 4. Site-reactive immersive chrome (dark site -> + -> close -> still reactive & #address focus transfers from WebContentsView)
    assert.equal(await ui.locator('body').evaluate((body) => body.classList.contains('site-reactive')), true);

    // Re-test + tab open & close while a WebContentsView web tab is underneath!
    await ui.click('#new-tab');
    await sleep(200);
    await ui.click('.tab.active .tab-close');
    await sleep(250);
    await ui.click('#address');
    await sleep(150);
    const chromeFocus = await app.evaluate(({ BrowserWindow, webContents }) => {
      const win = BrowserWindow.getAllWindows().find((entry) => entry.webContents.getURL().endsWith('/index.html'));
      return { focused: win.webContents.isFocused(), windowFocused: win.isFocused(),
        focusedContents: webContents.getFocusedWebContents()?.getURL(), windows: BrowserWindow.getAllWindows().map((entry) => entry.webContents.getURL()) };
    });
    assert.equal(chromeFocus.focused, true, `Clicking the address bar after closing a tab must transfer focus to browser chrome: ${JSON.stringify(chromeFocus)}`);
    await waitForChromeColor(ui, 'rgb(22, 27, 38)');
    await ui.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      function rgb(color) {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
        return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
      }
      const trace = { frames: [], running: true };
      window.chromeColorTrace = trace;
      function sample() {
        if (!trace.running) return;
        const css = (selector) => window.getComputedStyle(document.querySelector(selector));
        const colors = {
          toolbar: css('.toolbar').backgroundColor,
          strip: css('.tab-strip').backgroundColor,
          address: css('.address-wrap').backgroundColor,
          title: css('.tab.active .tab-title').color,
          activeTab: css('.tab.active').backgroundColor,
          bookmarks: css('.bookmarks-bar').backgroundColor,
        };
        trace.frames.push(Object.fromEntries(Object.entries(colors).map(([key, color]) => [key, rgb(color)])));
        requestAnimationFrame(sample);
      }
      sample();
    });
    await ui.keyboard.press('Control+a');
    await ui.keyboard.type(`https://lightsite.example:${httpsPort}/slow-light`);
    await ui.keyboard.press('Enter');
    await ui.waitForSelector('#reload[aria-label="Stop loading"]');
    assert.notEqual(await ui.locator('#reload svg path').getAttribute('d'), reloadPath);
    await sleep(230);
    assert.equal(await ui.locator('.toolbar').evaluate((toolbar) => window.getComputedStyle(toolbar).backgroundColor),
      'rgb(22, 27, 38)', 'A loading page must retain the previous palette');
    await waitForPage(app, ['lightsite.example', '/slow-light']);
    await waitForChromeColor(ui, 'rgb(255, 255, 255)');
    await ui.locator('.tab.active img.tab-favicon').waitFor();
    await ui.getByRole('button', { name: 'Reload page' }).waitFor();
    assert.equal(await ui.locator('#reload svg path').getAttribute('d'), reloadPath);
    const frames = await ui.evaluate(() => {
      window.chromeColorTrace.running = false;
      return window.chromeColorTrace.frames;
    });
    const intermediate = frames.filter(({ toolbar: [red] }) => red > 32 && red < 245);
    assert.ok(new Set(intermediate.map(({ toolbar: [red] }) => red)).size >= 4, 'Chrome must animate through distinct intermediate colors');
    const drift = frames.find(({ toolbar, activeTab, bookmarks }) =>
      // eslint-disable-next-line security/detect-object-injection -- Numeric array index, not a property name.
      toolbar.some((channel, index) => Math.abs(channel - activeTab[index]) > 2 || Math.abs(channel - bookmarks[index]) > 2));
    assert.equal(drift, undefined, 'The toolbar, bookmarks and active tab must stay in sync');
    const dip = frames.findIndex(({ toolbar: [red] }, index) => index > 0 && red < frames[index - 1].toolbar[0] - 1);
    assert.equal(dip, -1, `Adaptive chrome must not flash the base palette: ${JSON.stringify(frames.slice(Math.max(0, dip - 1), dip + 2))}`);
    assert.ok(intermediate.some(({ strip: [strip], address: [address] }) =>
      strip > 24 && strip < 230 && address > 62 && address < 222), 'Tab strip and address backgrounds must blend too');
    assert.deepEqual(frames.at(-1).title, [0, 0, 0], 'Active tab text must turn dark on white');
    const luminance = (rgb) => rgb.map((channel) => {
      const value = channel / 255;
      return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
    }).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722].at(index), 0);
    assert.ok(intermediate.every(({ toolbar, title }) => {
      const [dark, light] = [luminance(toolbar), luminance(title)].sort((a, b) => a - b);
      return (light + .05) / (dark + .05) >= 4.45;
    }), 'Tab titles must stay readable during the transition');

    // 4b. Chrome-style Bookmark Popover ("Bookmark added" -> Name, Folder type, Done, favicon on bar, Edit/Other bookmarks, Remove)
    await ui.click('#bookmark');
    await sleep(450);
    assert.equal(await ui.getAttribute('#bookmark', 'aria-expanded'), 'true');
    assert.equal(await ui.getAttribute('#bookmark', 'aria-pressed'), 'true');

    const bmPanelDump = await app.evaluate(({ webContents }) => {
      const tp = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('toolbar-panel.html'));
      if (!tp) return null;
      return tp.executeJavaScript(`({
        title: document.querySelector('.tp-title')?.textContent,
        nameValue: document.querySelector('#tp-bm-name')?.value,
        folders: [...document.querySelectorAll('#tp-bm-folder option')].map((o) => o.value),
        hasPreviewImg: Boolean(document.querySelector('.tp-bm-preview img')),
      })`);
    });
    assert.equal(bmPanelDump?.title, 'Bookmark added');
    assert.equal(bmPanelDump?.nameValue, 'Light Search');
    assert.deepEqual(bmPanelDump?.folders, ['bar', 'other', 'reading', 'quick']);
    assert.equal(bmPanelDump?.hasPreviewImg, true, 'Bookmark popover must display website favicon preview');

    await app.evaluate(async ({ webContents }) => {
      const tp = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('toolbar-panel.html'));
      await tp.executeJavaScript("document.querySelector('[data-tp-test=\"bm-done\"]').click()");
    });
    await sleep(300);
    assert.equal(await ui.getAttribute('#bookmark', 'aria-expanded'), 'false');

    const barStateAfterBookmark = await ui.evaluate(() => {
      const link = document.querySelector('#bookmarks-bar .bookmark-link');
      const img = link?.querySelector('img.bookmark-icon');
      return {
        hidden: document.querySelector('#bookmarks-bar').hidden,
        label: link?.querySelector('.bookmark-label')?.textContent,
        hasIcon: Boolean(img && img.src.startsWith('data:image/')),
      };
    });
    assert.equal(barStateAfterBookmark.hidden, false);
    assert.equal(barStateAfterBookmark.label, 'Light Search');
    assert.equal(barStateAfterBookmark.hasIcon, true, 'Bookmarks bar item must show website favicon');

    // Reopen bookmark popover -> switch folder to "Other bookmarks" -> bookmarks bar hides cleanly
    await ui.click('#bookmark');
    await sleep(400);
    await app.evaluate(async ({ webContents }) => {
      const tp = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('toolbar-panel.html'));
      await tp.executeJavaScript(`(() => {
        document.querySelector('#tp-bm-folder').value = 'other';
        document.querySelector('[data-tp-test="bm-done"]').click();
      })()`);
    });
    await sleep(300);
    assert.equal(await ui.evaluate(() => document.querySelector('#bookmarks-bar').hidden), true, 'Bookmarks in Other bookmarks must stay off the bar');

    // Reopen bookmark popover -> Remove deletes bookmark cleanly
    await ui.click('#bookmark');
    await sleep(400);
    await app.evaluate(async ({ webContents }) => {
      const tp = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('toolbar-panel.html'));
      await tp.executeJavaScript("document.querySelector('[data-tp-test=\"bm-remove\"]').click()");
    });
    await sleep(300);
    assert.equal(await ui.getAttribute('#bookmark', 'aria-pressed'), 'false');

    // Same-origin SPA navigation must preserve tab favicon
    await app.evaluate(async ({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('lightsite.example'));
      await wc.executeJavaScript("history.pushState({}, '', '/watch?v=spa')");
    });
    await sleep(300);
    const hasTabFaviconAfterSpa = await ui.evaluate(() => Boolean(document.querySelector('.tab.active img.tab-favicon')));
    assert.equal(hasTabFaviconAfterSpa, true, 'Same-origin SPA navigation must keep tab favicon intact');

    // 4c. Custom Extensions Popover & 3-Dot Browser Menu Popover (same intuitive floating panel UX + 2nd-click close)
    await ui.click('#extensions-button');
    await sleep(400);
    assert.equal(await ui.getAttribute('#extensions-button', 'aria-expanded'), 'true');
    const extDump = await app.evaluate(({ webContents }) => {
      const tp = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('toolbar-panel.html'));
      return tp?.executeJavaScript("({ title: document.querySelector('.tp-title')?.textContent, hasManage: Boolean(document.querySelector('[data-tp-test=\"ext-manage\"]')) })");
    });
    assert.equal(extDump?.title, 'Extensions');
    assert.equal(extDump?.hasManage, true);
    await ui.click('#extensions-button');
    await sleep(300);
    assert.equal(await ui.getAttribute('#extensions-button', 'aria-expanded'), 'false', 'Second click must close Extensions popover');

    await ui.click('#browser-menu-button');
    await sleep(400);
    assert.equal(await ui.getAttribute('#browser-menu-button', 'aria-expanded'), 'true');
    const menuDump = await app.evaluate(({ webContents }) => {
      const tp = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('toolbar-panel.html'));
      return tp?.executeJavaScript("({ hasZoom: Boolean(document.querySelector('.tp-zoom-row')), hasSettings: Boolean(document.querySelector('[data-tp-test=\"menu-settings\"]')), hasShields: Boolean(document.querySelector('[data-tp-test=\"menu-shields\"]')) })");
    });
    assert.equal(menuDump?.hasZoom, true);
    assert.equal(menuDump?.hasSettings, true);
    assert.equal(menuDump?.hasShields, true);
    await ui.click('#browser-menu-button');
    await sleep(300);
    assert.equal(await ui.getAttribute('#browser-menu-button', 'aria-expanded'), 'false', 'Second click must close Browser menu popover');

    // 5. Brave-style Interactive Shields Popover Panel (open, inspect, toggle, 2nd-click close)
    await ui.evaluate((u) => window.browser.navigate(u), `https://darksite.example:${httpsPort}/dark`);
    await waitForPage(app, ['darksite.example', '/dark']);
    await sleep(250);

    await ui.click('#shields-button');
    await sleep(400);
    const expandedOpen = await ui.getAttribute('#shields-button', 'aria-expanded');
    assert.equal(expandedOpen, 'true');

    const panelDump = await app.evaluate(({ webContents }) => {
      const sp = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('shields-panel.html'));
      if (!sp) return null;
      return sp.executeJavaScript(`({
        host: document.querySelector('.sp-host')?.textContent,
        blockedText: document.querySelector('.sp-blocked-text')?.textContent,
        hasScripts: Boolean(document.querySelector('[data-sp-test="sp-block-scripts"]')),
        hasFp: Boolean(document.querySelector('[data-sp-test="sp-fingerprint"]')),
        hasCookies: Boolean(document.querySelector('[data-sp-test="sp-cookies"]')),
        hasForget: Boolean(document.querySelector('[data-sp-test="sp-forget"]')),
        footerButtons: [...document.querySelectorAll('.sp-footer-btn')].map((b) => b.textContent),
      })`);
    });
    assert.equal(panelDump?.host, 'darksite.example');
    assert.equal(panelDump?.blockedText, 'trackers, ads, and more blocked');
    assert.equal(panelDump?.hasScripts, true);
    assert.equal(panelDump?.hasFp, true);
    assert.equal(panelDump?.hasCookies, true);
    assert.equal(panelDump?.hasForget, true);
    assert.deepEqual(panelDump?.footerButtons, ['Filter lists', 'Global Settings']);

    // Toggle "Block scripts" inside the floating Shields panel window -> reloads site cleanly with scripts blocked
    await app.evaluate(async ({ webContents }) => {
      const sp = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('shields-panel.html'));
      await sp.executeJavaScript("document.querySelector('[data-sp-test=\"sp-block-scripts\"]').click()");
    });
    await sleep(700);
    await waitForPage(app, ['darksite.example', '/dark']);
    const scriptRan = await app.evaluate(({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('darksite.example'));
      return wc.executeJavaScript('Boolean(window.__inlineActive)');
    });
    assert.equal(scriptRan, false, 'Toggling Block scripts in the Shields popover must block page scripts');

    // Second click on #shields-button closes the Shields popover cleanly
    const isExpandedBeforeClose = await ui.getAttribute('#shields-button', 'aria-expanded');
    if (isExpandedBeforeClose === 'false') {
      await ui.click('#shields-button');
      await sleep(300);
    }
    await ui.click('#shields-button');
    await sleep(300);
    assert.equal(await ui.getAttribute('#shields-button', 'aria-expanded'), 'false', 'Second click must close Shields popover');

    // 6. Settings sidebar tracks active scrolled section (Get started -> Privacy and security -> About)
    await ui.evaluate(() => window.browser.openInternal('settings'));
    await ui.waitForSelector('.settings-nav-link');
    await sleep(250);
    assert.equal(
      await ui.evaluate(() => document.querySelector('.settings-nav-link[aria-current="true"]')?.textContent?.trim()),
      'Get started',
    );
    await ui.evaluate(() => {
      const container = document.querySelector('#internal-page');
      const privacySec = document.querySelector('#settings-section-privacy');
      container.scrollTop = privacySec.offsetTop - 40;
    });
    await sleep(250);
    assert.equal(
      await ui.evaluate(() => document.querySelector('.settings-nav-link[aria-current="true"]')?.textContent?.trim()),
      'Privacy and security',
      'Scrolling to Privacy and security must move the active Settings sidebar indicator',
    );
    await ui.evaluate(() => {
      const container = document.querySelector('#internal-page');
      container.scrollTop = container.scrollHeight;
    });
    await sleep(250);
    assert.equal(
      await ui.evaluate(() => document.querySelector('.settings-nav-link[aria-current="true"]')?.textContent?.trim()),
      'About',
      'Scrolling to the bottom About section must highlight About in the left Settings sidebar',
    );

    // 6b. Two-finger trackpad horizontal swipe navigates back and forward via Chromium wheel events
    await ui.evaluate((u) => window.browser.navigate(u), `https://darksite.example:${httpsPort}/dark`);
    await sleep(600);
    await ui.evaluate((u) => window.browser.navigate(u), `https://lightsite.example:${httpsPort}/light`);
    await sleep(600);
    assert.ok((await ui.inputValue('#address')).includes('/light'));

    await app.evaluate(async ({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('/light'));
      for (let i = 0; i < 4; i += 1) {
        wc.sendInputEvent({ type: 'mouseWheel', x: 300, y: 300, deltaX: 40, deltaY: 0, canScroll: true });
        await new Promise((r) => setTimeout(r, 15));
      }
    });
    await sleep(600);
    assert.ok((await ui.inputValue('#address')).includes('/dark'), 'Two-finger swipe right (deltaX < 0) must navigate Back');

    await sleep(400);
    await app.evaluate(async ({ webContents }) => {
      const wc = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().includes('/dark'));
      for (let i = 0; i < 4; i += 1) {
        wc.sendInputEvent({ type: 'mouseWheel', x: 300, y: 300, deltaX: -40, deltaY: 0, canScroll: true });
        await new Promise((r) => setTimeout(r, 15));
      }
    });
    await sleep(600);
    assert.ok((await ui.inputValue('#address')).includes('/light'), 'Two-finger swipe left (deltaX > 0) must navigate Forward');

    // 7. CSS-sampled sites, ordinary-theme fallback and reduced motion.
    const baseChromeColor = await ui.locator('.browser-chrome').evaluate((chrome) => {
      const probe = document.createElement('span');
      probe.style.color = 'var(--bg-toolbar)';
      chrome.append(probe);
      const color = window.getComputedStyle(probe).color;
      probe.remove();
      return color;
    });
    await ui.evaluate((u) => window.browser.navigate(u), `https://lightsite.example:${httpsPort}/painted`);
    await waitForPage(app, ['lightsite.example', '/painted']);
    await waitForChromeColor(ui, 'rgb(82, 124, 86)');
    await ui.evaluate((u) => window.browser.navigate(u), `https://lightsite.example:${httpsPort}/unpainted`);
    await waitForPage(app, ['lightsite.example', '/unpainted']);
    await waitForChromeColor(ui, baseChromeColor);

    const plainTabId = await ui.locator('.tab.active').getAttribute('data-tab-id');
    await ui.evaluate((u) => window.browser.newTab(u), `https://darksite.example:${httpsPort}/dark`);
    await waitForPage(app, ['darksite.example', '/dark']);
    await waitForChromeColor(ui, 'rgb(22, 27, 38)');
    await ui.evaluate((id) => window.browser.switchTab(id), plainTabId);
    await ui.waitForFunction(() => document.querySelector('.browser-chrome').getAnimations()
      .some(({ transitionProperty }) => transitionProperty === '--chrome-paint'));
    await waitForChromeColor(ui, baseChromeColor);

    await ui.emulateMedia({ reducedMotion: 'reduce' });
    await ui.waitForSelector('body.reduce-motion');
    await ui.evaluate((u) => window.browser.navigate(u), `https://darksite.example:${httpsPort}/dark`);
    await waitForPage(app, ['darksite.example', '/dark']);
    await waitForChromeColor(ui, 'rgb(22, 27, 38)');
    assert.equal(await ui.locator('.browser-chrome').evaluate((chrome) =>
      chrome.getAnimations().some(({ transitionProperty }) => transitionProperty === '--chrome-paint')), false);

    await ui.evaluate(() => window.browser.newTab());
    const familiarSiteIcon = home.getByRole('button', { name: /^Light Search,/ }).first().locator('img');
    await familiarSiteIcon.waitFor();
    assert.match(await familiarSiteIcon.getAttribute('src'), /^data:image\//);

    // 8. Closing the only remaining tab must close the browser window
    while ((await ui.locator('.tab').count()) > 1) {
      await ui.click('.tab.active .tab-close');
      await sleep(150);
    }
    assert.equal(await ui.locator('.tab').count(), 1, 'Exactly one tab should remain before last-tab close check');
    const closePromise = app.waitForEvent('close', { timeout: 5000 });
    await ui.click('.tab.active .tab-close');
    await closePromise;

    console.log(`PASS UI/UX E2E (${PACKAGED ? 'packaged' : 'dev'}) — maximized startup, unified stats card, +/close address bar focus, adaptive site theme, Shields popover, and last-tab browser close verified.`);
  } finally {
    await app.close().catch(() => {});
    httpsSrv.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

runUiUxE2E().catch((err) => {
  console.error(err);
  process.exit(1);
});
