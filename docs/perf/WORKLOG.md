# Dino Browser YouTube Performance Worklog

## Environment & Machine Baseline
- **Device:** Lenovo Yoga Slim 7i 14 (Intel Core Ultra 7 155H, 32 GB RAM)
- **OS:** Windows 10/11 (Build 26300, 26H2, Home Single Language)
- **Power Plan:** Balanced (AC plugged in, `BatteryStatus=2`)
- **GPU:** Intel(R) Arc(TM) Graphics, Driver `32.0.101.9175`
- **Dino Baseline Commit / Branch:** `perf/youtube` forked from `privacy/audit-and-features` (`665c122`), fresh clone at `C:\Users\SHUBHAM\.gemini\antigravity\scratch\dino-perf`
- **Dino Electron / Chromium:** Electron `45.5.0` / Chromium `156.0.8078.109`
- **Brave Target:** `158.1.100.62` / Chromium `158.0.8127.108` (`C:\Users\SHUBHAM\AppData\Local\BraveSoftware\Brave-Browser\Application\brave.exe`)
- **Chrome Reference:** `158.0.8127.108` (`C:\Program Files\Google\Chrome\Application\chrome.exe`)

## Log

### 2026-12-06 — Initial Setup & Discovery
- Verified CDP connectivity (`--remote-debugging-port`) for Dino (`WebContentsView` target exposed cleanly via `chromium.connectOverCDP`), Brave, and Chrome.
- Initial code inspection highlights to test via controlled Phase 0/Phase 1 experiments:
  1. `main.js:56`: `BROWSER_SESSION_PARTITION = 'browser-session'` (in-memory partition unless `extensionSupportEnabled` is true -> zero disk HTTP cache / V8 code cache across restarts).
  2. `main.js:3324`: `app.commandLine.appendSwitch('disable-features', 'NetworkPrediction')`.
  3. `privacy/cosmetic-preload.js:427`: synchronous IPC `ipcRenderer.sendSync('privacy:frame-bootstrap', url)` on every frame + `MutationObserver` on `document.documentElement` (`subtree: true`) for both `checkAndSkipPlayerAds` and `applyCosmetics`.
  4. `privacy/request-pipeline.js` + `privacy/filter-engine.js`: 4 global `<all_urls>` `webRequest` listeners running synchronous `new URL`, PSL lookups (`getEffectiveSitePolicy`, `getSiteKey`), `malwareGuard`, and up to 6 `FiltersEngine.match()` engines sequentially per subresource request (including `googlevideo.com` chunks).
- **Next Step:** Verify candidate YouTube scenario URLs, build Phase 0 harness under `bench/`, write `docs/perf/HOWTO.md`, and run `C0..C7` baseline matrix into `docs/perf/BASELINE.md`.
