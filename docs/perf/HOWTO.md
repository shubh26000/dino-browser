# YouTube Performance Benchmark Harness (`bench/`)

## Prerequisites
- Windows laptop plugged into AC power, power mode set appropriately, VPN disabled, no competing heavy apps running.
- Brave installed at `%LOCALAPPDATA%\BraveSoftware\Brave-Browser\Application\brave.exe`.
- Chrome installed at `C:\Program Files\Google\Chrome\Application\chrome.exe`.
- Electron dependencies installed in repo (`npm install`).

## Commands

Run watch-page A/B comparisons (interleaved across configs per scenario, throwaway profiles):
```powershell
# Compare Brave (C0) vs Dino current (C1) across all 8 scenarios, cold + warm cache, 3 runs:
node bench/runner.js --configs=C0,C1 --cache=cold,warm --runs=3

# Full 10-run matrix across C0..C7:
node bench/runner.js --configs=C0,C1,C2,C3,C4,C5,C6,C7 --cache=cold,warm --runs=10

# Capture Electron netLog, Chromium trace, and slow-run screenshots:
node bench/runner.js --configs=C0,C1 --scenarios=3m-1080p,4k --runs=3 --capture-artifacts --artifact-slow-ms=2500
```

Run interactive YouTube UX flows (Home thumbnails, Home -> Watch SPA click, 50% Seek, Search):
```powershell
node bench/interactive.js --runs=3
```

## Configurations (`C0`–`C7`)
- `C0`: Brave default Shields
- `C1`: Dino current build (default privacy settings)
- `C2`: Dino ALL Shields off
- `C3`: Dino YouTube scriptlets off (`youtubeAdBlocking: false`), network blocking on
- `C4`: Dino cosmetic filtering off (`cosmeticFiltering: false`)
- `C5`: Dino fingerprint farbling off (`fingerprintProtection: 'off'`)
- `C6`: Dino privacy `webRequest` pipeline unregistered (`--perf-disable-pipeline`, test-only)
- `C7`: Chrome reference (no blocker)

## Output
- Raw trial JSON + artifacts are written to `docs/perf/raw/bench-<tag>.json` (never committed if noisy; raw logs kept out of `src`).
- Reports median + IQR for `ttfbMs`, `domContentLoadedMs`, `playerPresentMs`, `loadedMetadataMs`, `canPlayMs`, `firstPlayingMs`, `firstFrameMs`, `lcpMs`, `longTaskTotalMs`, `droppedFrames`, `totalRequests`, `totalBytesKb`, `blockedOrFailed`, `rssMb`, and `adsDetectedRuns` / `maxAdsSeenSec`.
