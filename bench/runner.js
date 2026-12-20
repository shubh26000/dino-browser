/* global fetch */
'use strict';

const { execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const { WATCH_SCENARIOS, startEmbedServer } = require('./scenarios');
const { installYouTubeBenchProbe } = require('./metrics-script');
const { summarizeNumbers, formatStat } = require('./stats');

const REPO_ROOT = path.resolve(__dirname, '..');
const ELECTRON_EXE = path.join(REPO_ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const BRAVE_EXE = path.join(process.env.LOCALAPPDATA || '', 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe');
const CHROME_EXE = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const CONFIGS = {
  C0: { id: 'C0', name: 'Brave default Shields', browser: 'brave' },
  C1: { id: 'C1', name: 'Dino current build (default F1-F5)', browser: 'dino', settings: {} },
  C1_STRICT: {
    id: 'C1_STRICT',
    name: 'Dino strict zero-disk (persistentHttpCache=false, speculativePreconnect=false)',
    browser: 'dino',
    settings: { persistentHttpCache: false, speculativePreconnect: false },
    restartBeforeWarmup: true,
  },
  C2: { id: 'C2', name: 'Dino ALL Shields off', browser: 'dino', settings: { shieldsEnabled: false, shieldsMode: 'off' } },
  C3: { id: 'C3', name: 'Dino YT scriptlets off', browser: 'dino', settings: { youtubeAdBlocking: false } },
  C4: { id: 'C4', name: 'Dino cosmetic filtering off', browser: 'dino', settings: { cosmeticFiltering: false } },
  C5: { id: 'C5', name: 'Dino farbling off', browser: 'dino', settings: { fingerprintProtection: 'off' } },
  C6: { id: 'C6', name: 'Dino pipeline unregistered', browser: 'dino', noPipeline: true },
  C7: { id: 'C7', name: 'Chrome reference (no blocker)', browser: 'chrome' },
  C1_CACHE: {
    id: 'C1_CACHE',
    name: 'Dino F1-F3 + F4 (persistentHttpCache=true)',
    browser: 'dino',
    settings: { persistentHttpCache: true },
    restartBeforeWarmup: true,
  },
  C1_SPEED: {
    id: 'C1_SPEED',
    name: 'Dino F1-F5 (persistentHttpCache + speculativePreconnect)',
    browser: 'dino',
    settings: { persistentHttpCache: true, speculativePreconnect: true },
    restartBeforeWarmup: true,
  },
  H9: { id: 'H9', name: 'Dino OS DNS (dnsMode=off)', browser: 'dino', settings: { dnsMode: 'off' } },
};

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function parseArgs(argv) {
  const opts = {
    configs: ['C0', 'C1'],
    scenarios: WATCH_SCENARIOS.map((s) => s.id),
    caches: ['cold'],
    runs: 3,
    cooldownMs: 1200,
    timeoutMs: 25000,
    playSampleMs: 2500,
    artifactSlowMs: 0,
    captureArtifacts: false,
    outDir: path.join(REPO_ROOT, 'docs', 'perf', 'raw'),
    tag: new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19),
    includeInteractive: false,
  };
  for (const arg of argv) {
    if (arg.startsWith('--configs=')) opts.configs = arg.slice('--configs='.length).split(',').map((s) => s.trim()).filter(Boolean);
    else if (arg.startsWith('--scenarios=')) opts.scenarios = arg.slice('--scenarios='.length).split(',').map((s) => s.trim()).filter(Boolean);
    else if (arg.startsWith('--cache=')) opts.caches = arg.slice('--cache='.length).split(',').map((s) => s.trim()).filter(Boolean);
    else if (arg.startsWith('--runs=')) opts.runs = Math.max(1, Number(arg.slice('--runs='.length)) || 1);
    else if (arg.startsWith('--cooldown-ms=')) opts.cooldownMs = Math.max(0, Number(arg.slice('--cooldown-ms='.length)) || 0);
    else if (arg.startsWith('--timeout-ms=')) opts.timeoutMs = Math.max(5000, Number(arg.slice('--timeout-ms='.length)) || 25000);
    else if (arg.startsWith('--play-sample-ms=')) opts.playSampleMs = Math.max(500, Number(arg.slice('--play-sample-ms='.length)) || 2500);
    else if (arg.startsWith('--artifact-slow-ms=')) opts.artifactSlowMs = Number(arg.slice('--artifact-slow-ms='.length)) || 0;
    else if (arg === '--capture-artifacts') opts.captureArtifacts = true;
    else if (arg === '--interactive') opts.includeInteractive = true;
    else if (arg === '--quick') {
      opts.runs = 3;
      opts.scenarios = ['3m-1080p', '4k', 'music', 'comments'];
    } else if (arg.startsWith('--tag=')) opts.tag = arg.slice('--tag='.length).replace(/[^a-zA-Z0-9._-]/g, '-');
  }
  return opts;
}

function classifyRequestUrl(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host === 'googlevideo.com' || host.endsWith('.googlevideo.com')) return 'googlevideo';
    if (host === 'ytimg.com' || host.endsWith('.ytimg.com')) return 'ytimg';
    if (
      host.includes('doubleclick')
      || host.includes('googlesyndication')
      || host.includes('google-analytics')
      || host.includes('googleadservices')
      || host.includes('pagead')
      || url.includes('/pagead/')
      || url.includes('/ptracking')
      || url.includes('/api/stats/ads')
    ) {
      return 'adTracker';
    }
    if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be' || host.endsWith('.youtube-nocookie.com')) {
      return 'firstParty';
    }
  } catch {
    // Ignore malformed URL.
  }
  return 'other';
}

async function waitForCdp(port, timeoutMs = 12000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) return await res.json();
    } catch {
      // Retry until browser binds CDP.
    }
    await sleep(150);
  }
  throw new Error(`Timed out waiting for CDP on port ${port}`);
}

function killProcessTree(proc) {
  if (!proc || !proc.pid) return;
  if (process.platform === 'win32') {
    try {
      execFileSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore', timeout: 5000 });
      return;
    } catch {
      // Fall back to proc.kill if process already exited.
    }
  }
  try {
    proc.kill();
  } catch {
    // Already exited.
  }
}

function waitForProcessExit(proc, timeoutMs = 3500) {
  if (!proc || proc.exitCode !== null || proc.killed) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      killProcessTree(proc);
      resolve();
    }, timeoutMs);
    proc.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

function killProfileProcesses(userDataDir) {
  if (process.platform !== 'win32' || !userDataDir) return;
  try {
    const escaped = userDataDir.replace(/\\/g, '\\\\').replace(/'/g, "''");
    const script = `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${escaped}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`;
    execFileSync('powershell.exe', ['-NoProfile', '-Command', script], { stdio: 'ignore', timeout: 5000 });
  } catch {
    // Best-effort cleanup of lingering background helpers.
  }
}

function safeRmDir(dirPath) {
  try {
    fs.rmSync(dirPath, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    // Non-fatal Windows temp handle lag.
  }
}

function sampleProcessTreeMemoryMb(rootPid) {
  if (process.platform !== 'win32' || !rootPid) return null;
  try {
    const script = `$p=Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -eq ${rootPid} -or $_.ParentProcessId -eq ${rootPid} }; ($p | Measure-Object -Property WorkingSetSize -Sum).Sum`;
    const raw = execFileSync('powershell.exe', ['-NoProfile', '-Command', script], { encoding: 'utf8', timeout: 4000 }).trim();
    const bytes = Number(raw);
    return Number.isFinite(bytes) && bytes > 0 ? Number((bytes / (1024 * 1024)).toFixed(1)) : null;
  } catch {
    return null;
  }
}

async function launchBrowserInstance(cfg, { userDataDir, port, probeDir, captureNetLog, captureTrace }) {
  if (cfg.browser === 'dino') {
    const args = ['.', `--user-data-dir=${userDataDir}`, `--remote-debugging-port=${port}`, '--mute-audio'];
    if (probeDir) args.push(`--perf-probe=${probeDir}`);
    if (cfg.noPipeline) args.push('--perf-disable-pipeline');
    if (captureNetLog) args.push('--perf-netlog');
    if (captureTrace) args.push('--perf-trace');
    if (Array.isArray(cfg.extraArgs)) args.push(...cfg.extraArgs);
    const proc = spawn(ELECTRON_EXE, args, { cwd: REPO_ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    const ver = await waitForCdp(port);
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    const ctx = browser.contexts()[0];
    let uiPage = null;
    for (let i = 0; i < 40; i += 1) {
      uiPage = ctx.pages().find((p) => p.url().includes('index.html'));
      if (uiPage) break;
      await sleep(150);
    }
    if (!uiPage) throw new Error('Dino UI page did not appear');
    await uiPage.waitForFunction(() => Boolean(window.browser));
    await uiPage.setViewportSize({ width: 1280, height: 800 }).catch(() => {});
    if (cfg.settings && Object.keys(cfg.settings).length > 0) {
      await uiPage.evaluate((patch) => window.browser.updateSettings(patch), cfg.settings);
    }
    return {
      proc,
      browser,
      ctx,
      uiPage,
      version: ver.Browser,
      async openTarget(url) {
        await uiPage.evaluate((target) => window.browser.navigate(target), url);
        let page = null;
        for (let i = 0; i < 60; i += 1) {
          page = ctx.pages().find((p) => !p.url().includes('index.html') && !p.url().includes('panel.html') && !p.url().includes('toast.html') && p.url() !== 'about:blank');
          if (page) break;
          await sleep(100);
        }
        if (!page) throw new Error('Dino web tab page did not appear');
        return page;
      },
      async close() {
        let probeSnapshot = null;
        if (probeDir) {
          probeSnapshot = await uiPage.evaluate(() => window.browser.perfGetSnapshot()).catch(() => null);
          await uiPage.evaluate(() => window.browser.perfStopArtifacts()).catch(() => {});
        }
        await uiPage.evaluate(() => window.browser.closeWindow()).catch(() => {});
        await browser.close().catch(() => {});
        await waitForProcessExit(proc, 4000);
        return probeSnapshot;
      },
    };
  }

  const exe = cfg.browser === 'brave' ? BRAVE_EXE : CHROME_EXE;
  const args = [
    `--user-data-dir=${userDataDir}`,
    `--remote-debugging-port=${port}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-mode',
    '--disable-session-crashed-bubble',
    '--hide-crash-restore-bubble',
    '--window-size=1280,800',
    '--mute-audio',
    'about:blank',
  ];
  const proc = spawn(exe, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  const ver = await waitForCdp(port);
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const ctx = browser.contexts()[0];
  const page = ctx.pages()[0] || await ctx.newPage();
  await page.setViewportSize({ width: 1280, height: 800 }).catch(() => {});
  return {
    proc,
    browser,
    ctx,
    uiPage: null,
    version: ver.Browser,
    async openTarget(url, attachPageListeners) {
      if (attachPageListeners) await attachPageListeners(page);
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
      return page;
    },
    async close() {
      try {
        const browserCdp = await browser.newBrowserCDPSession();
        await browserCdp.send('Browser.close').catch(() => {});
      } catch {
        // Ignore if CDP already closed.
      }
      await browser.close().catch(() => {});
      await waitForProcessExit(proc, 4000);
      killProfileProcesses(userDataDir);
      return null;
    },
  };
}

async function attachCdpNetworkTracker(ctx, page, netStats) {
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  const reqClassById = new Map();
  cdp.on('Network.requestWillBeSent', (ev) => {
    const cls = classifyRequestUrl(ev.request?.url || '');
    reqClassById.set(ev.requestId, cls);
    netStats.totalRequests += 1;
    // eslint-disable-next-line security/detect-object-injection -- Named measurement from the local benchmark.
    netStats.byClass[cls] = (netStats.byClass[cls] || 0) + 1;
  });
  cdp.on('Network.loadingFinished', (ev) => {
    netStats.totalBytes += ev.encodedDataLength || 0;
  });
  cdp.on('Network.loadingFailed', () => {
    netStats.blockedOrFailed += 1;
  });
  return cdp;
}

async function runSingleTrial({ cfg, scenario, cacheMode, runIndex, opts, port, artifactRoot }) {
  const isWarm = cacheMode === 'warm';
  const profileDir = isWarm
    ? path.join(os.tmpdir(), `dino-bench-warm-${cfg.id}`)
    : fs.mkdtempSync(path.join(os.tmpdir(), `dino-bench-cold-${cfg.id}-`));
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Local benchmark input or output path.
  fs.mkdirSync(profileDir, { recursive: true });
  const probeDir = cfg.browser === 'dino' ? path.join(artifactRoot, `${cfg.id}-${scenario.id}-${cacheMode}-r${runIndex}`) : null;
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Local benchmark input or output path.
  if (probeDir) fs.mkdirSync(probeDir, { recursive: true });

  const netStats = {
    totalRequests: 0,
    totalBytes: 0,
    blockedOrFailed: 0,
    byClass: { firstParty: 0, googlevideo: 0, ytimg: 0, adTracker: 0, other: 0 },
  };

  let instance;
  let metrics = null;
  let probeSnapshot = null;
  let rssMb = null;
  let error = null;
  let cdpTracingActive = false;
  let mainCdp = null;

  try {
    instance = await launchBrowserInstance(cfg, {
      userDataDir: profileDir,
      port,
      probeDir,
      captureNetLog: opts.captureArtifacts,
      captureTrace: opts.captureArtifacts && cfg.browser === 'dino',
    });

    // Inject identical probe across all pages in context
    await instance.ctx.addInitScript(installYouTubeBenchProbe);

    let targetPage;
    if (cfg.browser === 'dino') {
      // Listen for new WebContentsView page BEFORE navigating so CDP Network attaches immediately
      const pagePromise = new Promise((resolve) => {
        const handler = (p) => {
          if (!p.url().includes('index.html')) {
            instance.ctx.off('page', handler);
            resolve(p);
          }
        };
        instance.ctx.on('page', handler);
      });
      await instance.uiPage.evaluate((u) => window.browser.navigate(u), scenario.url);
      targetPage = await Promise.race([
        pagePromise,
        (async () => {
          for (let i = 0; i < 60; i += 1) {
            const found = instance.ctx.pages().find((p) => !p.url().includes('index.html') && !p.url().includes('panel.html') && !p.url().includes('toast.html') && p.url() !== 'about:blank');
            if (found) return found;
            await sleep(80);
          }
          throw new Error('Timed out finding Dino tab WebContentsView');
        })(),
      ]);
      mainCdp = await attachCdpNetworkTracker(instance.ctx, targetPage, netStats);
      await targetPage.addInitScript(installYouTubeBenchProbe).catch(() => {});
      await targetPage.evaluate(installYouTubeBenchProbe).catch(() => {});
    } else {
      targetPage = await instance.openTarget(scenario.url, async (p) => {
        mainCdp = await attachCdpNetworkTracker(instance.ctx, p, netStats);
        if (opts.captureArtifacts) {
          await mainCdp.send('Tracing.start', { categories: 'devtools.timeline,blink,v8,media,netlog' }).catch(() => {});
          cdpTracingActive = true;
        }
      });
    }

    // For embed scenarios, target the YouTube iframe for video metrics
    const measureFrame = scenario.isEmbed
      ? await (async () => {
        const deadline = Date.now() + 12000;
        while (Date.now() < deadline) {
          const f = targetPage.frames().find((fr) => fr.url().includes('youtube.com/embed'));
          if (f) return f;
          await sleep(150);
        }
        return targetPage.mainFrame();
      })()
      : targetPage.mainFrame();

    // Ensure paused players (e.g. Shorts / Live / autoplay-blocked tabs) start once metadata is ready
    const deadline = Date.now() + opts.timeoutMs;
    let nudgedPlay = false;
    while (Date.now() < deadline) {
      const probe = await measureFrame.evaluate(() => (window.__dinoBenchRead ? window.__dinoBenchRead() : null)).catch(() => null);
      if (probe && probe.firstFrameMs !== null && !probe.adsDetected) break;
      if (probe && !nudgedPlay && probe.readyState >= 1 && probe.paused) {
        nudgedPlay = true;
        await measureFrame.evaluate(() => {
          const btn = document.querySelector('.ytp-large-play-button, .ytp-play-button');
          btn?.click?.();
          const v = document.querySelector('video');
          if (v) {
            v.muted = true;
            v.play?.().catch?.(() => {});
          }
        }).catch(() => {});
      }
      if (probe && probe.firstFrameMs !== null && probe.adsSeenSeconds >= 0 && Date.now() > deadline - 3000) break;
      await sleep(200);
    }

    // Hold playback briefly to gather droppedFrames + stalls + codec stats
    await sleep(opts.playSampleMs);
    metrics = await measureFrame.evaluate(() => (window.__dinoBenchRead ? window.__dinoBenchRead() : null)).catch(() => null);

    if (metrics?.adsDetected || (opts.artifactSlowMs > 0 && (metrics?.firstFrameMs || 0) >= opts.artifactSlowMs)) {
      const shotPath = path.join(artifactRoot, `${cfg.id}-${scenario.id}-${cacheMode}-r${runIndex}.png`);
      await targetPage.screenshot({ path: shotPath }).catch(() => {});
      if (metrics) metrics.screenshotPath = shotPath;
    }

    if (cdpTracingActive && mainCdp) {
      await mainCdp.send('Tracing.end').catch(() => {});
    }

    rssMb = sampleProcessTreeMemoryMb(instance.proc.pid);
    probeSnapshot = await instance.close();
  } catch (err) {
    error = err.message;
    if (instance) {
      await instance.close().catch(() => {});
    }
  } finally {
    if (!isWarm) {
      safeRmDir(profileDir);
    }
  }

  return {
    config: cfg.id,
    browserVersion: instance?.version || null,
    scenario: scenario.id,
    cacheMode,
    runIndex,
    error,
    metrics,
    netStats,
    rssMb,
    probeSnapshot,
  };
}

async function runBench() {
  const opts = parseArgs(process.argv.slice(2));
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Local benchmark input or output path.
  fs.mkdirSync(opts.outDir, { recursive: true });
  const artifactRoot = path.join(opts.outDir, `artifacts-${opts.tag}`);
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Local benchmark input or output path.
  fs.mkdirSync(artifactRoot, { recursive: true });

  const embedSrv = await startEmbedServer();
  const scenarios = WATCH_SCENARIOS
    .filter((s) => opts.scenarios.includes(s.id))
    .map((s) => (s.isEmbed ? { ...s, url: embedSrv.url } : s));
  const cfgs = opts.configs.map((id) => Object.getOwnPropertyDescriptor(CONFIGS, id)?.value).filter(Boolean);

  console.log(`Starting bench tag=${opts.tag} configs=${cfgs.map((c) => c.id).join(',')} caches=${opts.caches.join(',')} scenarios=${scenarios.map((s) => s.id).join(',')} runs=${opts.runs}`);

  const results = [];
  let portCounter = 19300;

  try {
    for (const cacheMode of opts.caches) {
      if (cacheMode === 'warm') {
        for (const cfg of cfgs) {
          fs.rmSync(path.join(os.tmpdir(), `dino-bench-warm-${cfg.id}`), { recursive: true, force: true });
        }
        // Single warmup pass per config on first scenario so persistent disk HTTP/code cache populates
        for (const cfg of cfgs) {
          if (cfg.restartBeforeWarmup) {
            const warmDir = path.join(os.tmpdir(), `dino-bench-warm-${cfg.id}`);
            // eslint-disable-next-line security/detect-non-literal-fs-filename -- Local benchmark input or output path.
            fs.mkdirSync(warmDir, { recursive: true });
            const seedInst = await launchBrowserInstance(cfg, { userDataDir: warmDir, port: portCounter++ });
            await seedInst.close();
          }
          console.log(`[warmup] ${cfg.id} -> ${scenarios[0].id}`);
          await runSingleTrial({ cfg, scenario: scenarios[0], cacheMode: 'warm', runIndex: 0, opts, port: portCounter++, artifactRoot });
          await sleep(opts.cooldownMs);
        }
      }

      for (let r = 1; r <= opts.runs; r += 1) {
        for (const scenario of scenarios) {
          for (const cfg of cfgs) {
            console.log(`[run ${r}/${opts.runs}] ${cfg.id} | ${cacheMode} | ${scenario.id}`);
            const trial = await runSingleTrial({ cfg, scenario, cacheMode, runIndex: r, opts, port: portCounter++, artifactRoot });
            results.push(trial);
            const m = trial.metrics;
            console.log(
              `  -> firstFrame=${m?.firstFrameMs ?? 'null'}ms canPlay=${m?.canPlayMs ?? 'null'}ms ttfb=${m?.ttfbMs ?? 'null'}ms reqs=${trial.netStats.totalRequests} blocked=${trial.netStats.blockedOrFailed} ads=${m?.adsDetected ? `${m.adsSeenSeconds}s` : '0'} rss=${trial.rssMb ?? '?'}MB${trial.error ? ` ERR=${trial.error}` : ''}`,
            );
            if (opts.cooldownMs > 0) await sleep(opts.cooldownMs);
          }
        }
      }
    }
  } finally {
    await embedSrv.close();
  }

  // Build summary per (config, cacheMode)
  const summary = {};
  for (const cfg of cfgs) {
    for (const cacheMode of opts.caches) {
      const subset = results.filter((t) => t.config === cfg.id && t.cacheMode === cacheMode && t.metrics);
      const key = `${cfg.id}:${cacheMode}`;
      // eslint-disable-next-line security/detect-object-injection -- Named measurement from the local benchmark.
      summary[key] = {
        config: cfg.id,
        name: cfg.name,
        cacheMode,
        n: subset.length,
        ttfbMs: summarizeNumbers(subset.map((t) => t.metrics.ttfbMs)),
        domContentLoadedMs: summarizeNumbers(subset.map((t) => t.metrics.domContentLoadedMs)),
        playerPresentMs: summarizeNumbers(subset.map((t) => t.metrics.playerPresentMs)),
        loadedMetadataMs: summarizeNumbers(subset.map((t) => t.metrics.loadedMetadataMs)),
        canPlayMs: summarizeNumbers(subset.map((t) => t.metrics.canPlayMs)),
        firstPlayingMs: summarizeNumbers(subset.map((t) => t.metrics.firstPlayingMs)),
        firstFrameMs: summarizeNumbers(subset.map((t) => t.metrics.firstFrameMs)),
        lcpMs: summarizeNumbers(subset.map((t) => t.metrics.lcpMs)),
        longTaskTotalMs: summarizeNumbers(subset.map((t) => t.metrics.longTaskTotalMs)),
        droppedFrames: summarizeNumbers(subset.map((t) => t.metrics.droppedFrames)),
        totalRequests: summarizeNumbers(subset.map((t) => t.netStats.totalRequests)),
        totalBytesKb: summarizeNumbers(subset.map((t) => Math.round(t.netStats.totalBytes / 1024))),
        blockedOrFailed: summarizeNumbers(subset.map((t) => t.netStats.blockedOrFailed)),
        rssMb: summarizeNumbers(subset.map((t) => t.rssMb)),
        adsDetectedRuns: subset.filter((t) => t.metrics.adsDetected).length,
        maxAdsSeenSec: Math.max(0, ...subset.map((t) => t.metrics.adsSeenSeconds || 0)),
      };
    }
  }

  const outJsonPath = path.join(opts.outDir, `bench-${opts.tag}.json`);
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Local benchmark input or output path.
  fs.writeFileSync(outJsonPath, JSON.stringify({ tag: opts.tag, opts, summary, results }, null, 2));
  console.log(`\nSaved raw JSON -> ${outJsonPath}`);
  console.log('\n=== MEDIAN (IQR) SUMMARY ===');
  for (const [k, s] of Object.entries(summary)) {
    console.log(
      `${k.padEnd(10)} n=${s.n} | firstFrame=${formatStat(s.firstFrameMs)} | canPlay=${formatStat(s.canPlayMs)} | metadata=${formatStat(s.loadedMetadataMs)} | ttfb=${formatStat(s.ttfbMs)} | longTasks=${formatStat(s.longTaskTotalMs)} | reqs=${formatStat(s.totalRequests, '')} | adsRuns=${s.adsDetectedRuns}`,
    );
  }
}

runBench().catch((err) => {
  console.error(err);
  process.exit(1);
});
