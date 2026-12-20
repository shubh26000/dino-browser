const fs = require('node:fs');
const fsPromises = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const axe = require('axe-core');
const { launchBrowser } = require('./harness');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function runPhase6() {
  const report = { axe: {}, layout: {}, migration: [] };
  const app = await launchBrowser({ logName: 'phase6-a11y' });

  try {
    const ui = app.uiPage;
    const surfaces = ['home', 'history', 'bookmarks', 'settings', 'shields', 'extensions', 'tab-search', 'downloads'];
    await ui.addScriptTag({ content: axe.source }).catch(async () => {
      await ui.evaluate((src) => {
        const fn = new Function(src);
        fn();
      }, axe.source);
    });
    for (const page of surfaces) {
      await ui.evaluate((p) => window.browser.openInternal(p), page);
      await sleep(300);
      const scan = await ui.evaluate(() => window.axe.run(document, {
        rules: { 'color-contrast': { enabled: true } },
      }));
      // eslint-disable-next-line security/detect-object-injection -- Fixture keys defined by the test.
      report.axe[page] = {
        violations: scan.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          description: v.description,
          nodes: v.nodes.length,
          targets: v.nodes.slice(0, 3).map((n) => n.target.join(' ')),
        })),
      };
      console.log(`[AXE] ${page}: ${scan.violations.length} violation rule(s)`);
    }

    // Test narrowest supported width (720x480) + high-contrast + reduce-motion
    await app.electronApp.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0];
      if (win.isMaximized()) win.unmaximize();
      win.setSize(720, 480);
    });
    await ui.evaluate(() => window.browser.updateSettings({ highContrast: true, reduceMotion: true }));
    await ui.evaluate(() => window.browser.openInternal('settings'));
    await sleep(300);
    const narrowOverflow = await ui.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      highContrastClass: document.body.classList.contains('high-contrast'),
      reduceMotionClass: document.body.classList.contains('reduce-motion'),
    }));
    report.layout.narrow720 = narrowOverflow;
    console.log('[LAYOUT 720px]', JSON.stringify(narrowOverflow));

    // Legacy JSON -> encrypted migration check (paths with spaces & non-ASCII)
    const unicodeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dino p6 ünicode 测试 '));
    try {
      const legacyJson = path.join(unicodeDir, 'browser-data.json');
      const encPath = path.join(unicodeDir, 'browser-data.enc');
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test harness fixture or artifact path.
      await fsPromises.writeFile(legacyJson, JSON.stringify({
        history: [{ id: 'h1', title: 'Old Visit', url: 'https://example.com/', visitedAt: 1000, visits: 1 }],
        bookmarks: [{ id: 'b1', title: 'Old Mark', url: 'https://example.com/', createdAt: 1000 }],
        settings: { searchEngine: 'google', theme: 'dark', ambient: true },
      }), 'utf8');
      const { BrowserStore } = require('../../browser-store');
      const enc = {
        isEncryptionAvailable: () => true,
        encryptString: (v) => Buffer.from(v, 'utf8'),
        decryptString: (b) => b.toString('utf8'),
      };
      const store = new BrowserStore(encPath, enc, legacyJson);
      const loaded = await store.load();
      report.migration.push({
        test: 'Legacy v1.0.x JSON migration in path with spaces & non-ASCII',
        status: loaded.bookmarks.length === 1 && loaded.history.length === 1 ? 'PASS' : 'FAIL',
      });
    } finally {
      await fsPromises.rm(unicodeDir, { recursive: true, force: true }).catch(() => {});
    }

    await fsPromises.writeFile(
      path.join(REPO_ROOT, 'docs', 'bugs', 'logs', 'phase6-results.json'),
      JSON.stringify(report, null, 2),
      'utf8',
    );
    const totalViolations = Object.values(report.axe).reduce((sum, entry) => sum + entry.violations.length, 0);
    if (totalViolations > 0) {
      throw new Error(`Expected 0 axe-core violations, found ${totalViolations}`);
    }
  } finally {
    await app.close();
  }
}

runPhase6().catch((err) => {
  console.error('PHASE 6 ERROR:', err);
  process.exit(1);
});
