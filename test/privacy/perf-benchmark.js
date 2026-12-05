'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { PrivacyFilterEngine } = require('../../privacy/filter-engine');

function runPerfBenchmark() {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dino-perf-'));
  try {
    const engineCold = new PrivacyFilterEngine({ cacheDir });
    const coldMetrics = engineCold.initSync([], {});

    // Wait briefly for async cache write then benchmark warm load
    setTimeout(() => {
      const engineWarm = new PrivacyFilterEngine({ cacheDir });
      const warmMetrics = engineWarm.initSync([], {});

      const urls = [
        'https://doubleclick.net/ad.js',
        'https://www.googletagmanager.com/gtm.js',
        'https://cdn.example.org/app.js',
        'https://static.example.org/logo.png',
        'https://accounts.google.com/gsi/client',
      ];
      const policy = {
        shieldsActive: true,
        adsBlocking: true,
        trackersBlocking: true,
        youtubeAdBlocking: true,
      };

      const iterations = 2000;
      const t0 = performance.now();
      for (let i = 0; i < iterations; i += 1) {
        engineWarm.matchNetworkRequest({
          url: urls[i % urls.length],
          topLevelUrl: 'https://publisher.example/article',
          resourceType: 'script',
          policy,
        });
      }
      const matchTotalMs = performance.now() - t0;
      const avgMatchUs = (matchTotalMs * 1000) / iterations;
      const memMb = Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(1));

      console.log(JSON.stringify({
        coldParseMs: coldMetrics.parseMs,
        warmCacheLoadMs: warmMetrics.parseMs,
        warmFromCache: warmMetrics.fromCache,
        serializedKb: Number((warmMetrics.serializedBytes / 1024).toFixed(1)),
        iterations,
        totalMatchMs: Number(matchTotalMs.toFixed(2)),
        avgMatchMicroseconds: Number(avgMatchUs.toFixed(2)),
        processRssMb: memMb,
      }, null, 2));

      if (avgMatchUs > 500) {
        throw new Error(`Average request match exceeded 500us (${avgMatchUs.toFixed(2)}us)`);
      }
      fs.rmSync(cacheDir, { recursive: true, force: true });
    }, 150);
  } catch (error) {
    fs.rmSync(cacheDir, { recursive: true, force: true });
    throw error;
  }
}

runPerfBenchmark();
