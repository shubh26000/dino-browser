/* global fetch, performance, location */
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawn } = require('node:child_process');
const { chromium } = require('playwright');
const { summarizeNumbers, formatStat } = require('./stats');

const REPO_ROOT = path.resolve(__dirname, '..');
const ELECTRON_EXE = path.join(REPO_ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const BRAVE_EXE = path.join(process.env.LOCALAPPDATA || '', 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe');

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForCdp(port, timeoutMs = 12000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) return await res.json();
    } catch {
      // Retry until ready.
    }
    await sleep(150);
  }
  throw new Error(`CDP timeout on port ${port}`);
}

async function runInteractiveTrial(browserKind, port) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), `dino-inter-${browserKind}-`));
  let proc;
  let browser;
  try {
    const exe = browserKind === 'dino' ? ELECTRON_EXE : BRAVE_EXE;
    const args = browserKind === 'dino'
      ? ['.', `--user-data-dir=${userDataDir}`, `--remote-debugging-port=${port}`, '--mute-audio']
      : [`--user-data-dir=${userDataDir}`, `--remote-debugging-port=${port}`, '--no-first-run', '--no-default-browser-check', '--disable-background-mode', '--disable-session-crashed-bubble', '--hide-crash-restore-bubble', '--window-size=1280,800', '--mute-audio', 'about:blank'];
    proc = spawn(exe, args, { cwd: REPO_ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    await waitForCdp(port);
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    const ctx = browser.contexts()[0];

    let page;
    if (browserKind === 'dino') {
      let uiPage;
      for (let i = 0; i < 40; i += 1) {
        uiPage = ctx.pages().find((p) => p.url().includes('index.html'));
        if (uiPage) break;
        await sleep(150);
      }
      await uiPage.waitForFunction(() => Boolean(window.browser));
      await uiPage.evaluate(() => window.browser.navigate('https://www.youtube.com/'));
      for (let i = 0; i < 60; i += 1) {
        page = ctx.pages().find((p) => p.url().includes('youtube.com'));
        if (page) break;
        await sleep(100);
      }
    } else {
      page = ctx.pages()[0];
      await page.goto('https://www.youtube.com/', { waitUntil: 'domcontentloaded' });
    }

    const tHome0 = Date.now();
    await page.waitForFunction(() => (
      document.querySelectorAll('ytd-rich-item-renderer img[src], ytd-video-renderer img[src]').length >= 3
      || Boolean(document.querySelector('ytd-feed-nudge-renderer, #contents ytd-feed-nudge-renderer'))
    ), { timeout: 15000 }).catch(() => {});
    const homeReadyMs = Date.now() - tHome0;

    // Search results page
    const tSearch0 = Date.now();
    await page.goto('https://www.youtube.com/results?search_query=lofi+beats', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelectorAll('ytd-video-renderer img[src]').length >= 3, { timeout: 15000 }).catch(() => {});
    const searchThumbMs = Date.now() - tSearch0;

    // SPA click first watch link from search results -> measure until video first frame (no ad)
    const clickedSpa = await page.evaluate(() => {
      const link = document.querySelector('ytd-video-renderer a#thumbnail[href*="/watch"], ytd-video-renderer a#video-title[href*="/watch"]');
      if (!link) return false;
      window.__spaClickAt = performance.now();
      link.click();
      return true;
    });
    let spaWatchMs = null;
    if (clickedSpa) {
      await page.waitForFunction(() => location.pathname.includes('/watch'), { timeout: 12000 }).catch(() => {});
      await page.waitForFunction(() => {
        const v = document.querySelector('video');
        return v && v.readyState >= 3 && !document.querySelector('.html5-video-player.ad-showing');
      }, { timeout: 20000 }).catch(() => {});
      spaWatchMs = await page.evaluate(() => {
        if (!window.__spaClickAt) return null;
        const v = document.querySelector('video');
        return v && v.readyState >= 3 ? Math.round(performance.now() - window.__spaClickAt) : null;
      });
    }

    // Fallback direct watch load if SPA didn't open
    if (spaWatchMs === null) {
      await page.goto('https://www.youtube.com/watch?v=M7lc1UVf-VE', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => {
        const v = document.querySelector('video');
        return v && v.readyState >= 3;
      }, { timeout: 15000 }).catch(() => {});
    }

    // Seek to 50% latency
    const seekMs = await page.evaluate(() => new Promise((resolve) => {
      const v = document.querySelector('video');
      if (!v || !Number.isFinite(v.duration) || v.duration < 10) return resolve(null);
      const t0 = performance.now();
      const onSeeked = () => {
        v.removeEventListener('seeked', onSeeked);
        if (typeof v.requestVideoFrameCallback === 'function') {
          v.requestVideoFrameCallback(() => resolve(Math.round(performance.now() - t0)));
        } else {
          resolve(Math.round(performance.now() - t0));
        }
      };
      v.addEventListener('seeked', onSeeked, { once: true });
      v.currentTime = v.duration * 0.5;
      setTimeout(() => resolve(null), 10000);
    }));

    // Quality switch latency (pick a non-auto resolution from player settings menu)
    const qualitySwitchMs = await page.evaluate(() => new Promise((resolve) => {
      const v = document.querySelector('video');
      const settingsBtn = document.querySelector('.ytp-settings-button');
      if (!v || !settingsBtn) return resolve(null);
      settingsBtn.click();
      setTimeout(() => {
        const items = [...document.querySelectorAll('.ytp-panel-menu .ytp-menuitem')];
        const qItem = items.find((el) => /quality/i.test(el.textContent || ''));
        if (!qItem) return resolve(null);
        qItem.click();
        setTimeout(() => {
          const opts = [...document.querySelectorAll('.ytp-quality-menu .ytp-menuitem')];
          const target = opts.find((el) => /360p|480p|720p/i.test(el.textContent || '') && el.getAttribute('aria-checked') !== 'true');
          if (!target) return resolve(null);
          const beforeW = v.videoWidth;
          const t0 = performance.now();
          target.click();
          const check = () => {
            if (v.readyState >= 3 && (v.videoWidth !== beforeW || performance.now() - t0 > 350)) {
              return resolve(Math.round(performance.now() - t0));
            }
            if (performance.now() - t0 > 8000) return resolve(null);
            setTimeout(check, 60);
          };
          setTimeout(check, 60);
        }, 120);
      }, 120);
    })).catch(() => null);

    return { browserKind, homeReadyMs, searchThumbMs, spaWatchMs, seekMs, qualitySwitchMs };
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (proc?.pid && process.platform === 'win32') {
      try {
        execFileSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore', timeout: 5000 });
      } catch {
        // Ignore already-exited tree.
      }
    } else if (proc) {
      proc.kill();
    }
    await sleep(300);
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Ignore transient Windows file locks on temp cleanup.
    }
  }
}

async function main() {
  const runs = Math.max(1, Number(process.argv.find((a) => a.startsWith('--runs='))?.slice(7)) || 3);
  const rows = [];
  let port = 19600;
  for (let i = 0; i < runs; i += 1) {
    for (const kind of ['brave', 'dino']) {
      console.log(`[interactive ${i + 1}/${runs}] ${kind}`);
      const res = await runInteractiveTrial(kind, port++);
      console.log(' ', JSON.stringify(res));
      rows.push(res);
      await sleep(1000);
    }
  }
  for (const kind of ['brave', 'dino']) {
    const sub = rows.filter((r) => r.browserKind === kind);
    console.log(
      `${kind.padEnd(6)} | home=${formatStat(summarizeNumbers(sub.map((r) => r.homeReadyMs)))} | search=${formatStat(summarizeNumbers(sub.map((r) => r.searchThumbMs)))} | spaWatch=${formatStat(summarizeNumbers(sub.map((r) => r.spaWatchMs)))} | seek=${formatStat(summarizeNumbers(sub.map((r) => r.seekMs)))} | quality=${formatStat(summarizeNumbers(sub.map((r) => r.qualitySwitchMs)))}`,
    );
  }
  const tagArg = process.argv.find((a) => a.startsWith('--tag='))?.slice(6) || 'baseline';
  const outPath = path.join(REPO_ROOT, 'docs', 'perf', 'raw', `interactive-${tagArg}.json`);
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Local benchmark input or output path.
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Local benchmark input or output path.
  fs.writeFileSync(outPath, JSON.stringify({ rows }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
