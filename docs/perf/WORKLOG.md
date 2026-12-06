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

### 2026-12-06 — Phase 0 Baseline Complete
- Ran `C0` vs `C1` full 8-scenario matrix (`docs/perf/raw/bench-p0-c0-c1.json`, 160 runs), `C1..C7` A/B matrix (`docs/perf/raw/bench-p0-ab-matrix.json`, 168 runs), clean warm check (`bench-warm-check.json`), interactive benchmark (`interactive-baseline.json`), and artifact capture (`bench-p0-artifacts.json` with Chromium `netlog.json`, Perfetto `trace.json`, and `perf-probe.json`).
- Fixed `bench/runner.js` & `bench/interactive.js` Brave flags (`--disable-background-mode --disable-session-crashed-bubble --hide-crash-restore-bubble`) + process-tree cleanup (`killProfileProcesses`), preventing Brave background RSS leaks across warm runs.
- Documented complete results in `docs/perf/BASELINE.md`:
  - Cold cache (`n=40`): Dino (`1513.5ms`) already beat Brave (`2173.0ms`), zero video ads (`2/40` brief DOM flashes vs Brave `14/40` incl. `5/5` 27.5s `live` ads).
  - Clean warm cache (`bench-warm-check.json`, `bench-p0-artifacts.json`): Brave reaches `1159–1524ms` (`ttfb ~111–113ms`, `62–96` reqs), while Dino stays flat at `1689–2376ms` (`ttfb ~215–230ms`, `159–166` reqs).
  - `netlog.json` & `perf-probe` flagged: missing disk HTTP/code cache (`H4`), `cloudflare-dns.com` DoH (`46–152ms`) + `-105` `googlevideo` DNS errors (`H9`), `webRequest` + `persistStore` DPAPI churn (`6x` per load, `H3`), `cosmetic-preload.js` `sendSync` + DOM observer (`C4`/`C5` dropped warm to `1425.7ms`, `H6`/`H7`), and `inProcessGpu`/`angle=none` in `gpuInfo` (`H5`).
- **Next Step:** Run Phase 1 controlled A/B diagnosis experiments (`H1`–`H13`) and write `docs/perf/DIAGNOSIS.md` with Contribution Table.

### 2026-12-06 — Phase 1 Diagnosis Complete (`H1`–`H13`)
- Ran GPU/Media decoder & CDP JSON trace probes (`diag-h5-h6.js`, `diag-h5-av1-and-startup.js`), NetLog timing inspection (`netlog.json`), and controlled interleaved warm A/B experiments (`bench-p1-ab-warm.json`, `bench-p1-h4c-ab.json`).
- **Measured Top Bottlenecks (Contribution Table in `docs/perf/DIAGNOSIS.md`):**
  1. **`H4` (`~500–643ms`):** Ephemeral `'browser-session'` forces V8 JS re-parse (`1251ms` background + `841ms` eval) & re-fetches every restart; persistent HTTP/V8 cache *without* SW/cookie persistence (`H4C`) hit **`1351.2ms` warm median (`canPlay 1344.3ms`, `0` ads)**, whereas leaving YouTube `sw.js`+cookies across runs (`H4`) triggered `5.4–17.4s` H1 stalls on `4k`.
  2. **`H6` (`~437–643ms`):** Synchronous `getCosmetics` inside `sendSync('privacy:frame-bootstrap')` + broad DOM `MutationObserver` + `10–19` `getCosmetics` IPCs (`H6S`: `1615ms`, `canPlay 1445.7ms`).
  3. **`H3 + H10` (`~161–452ms`):** `persistStore()` DPAPI encryption + `updateViewBounds()` inside `persistAndSendLibrary()` (`H3D`: `1600.3ms`, `canPlay 1423.2ms`) + per-request `webRequest` URL/PSL matching across 6 filter engines (`C6`: `-161ms` warm / `-328ms` cold).
  4. **`H8` (`-73ms` TTFB, `-385ms` `canPlay`):** `disable-features=NetworkPrediction` + no YouTube `preconnect` (`ttfb 228.8 -> 155.6ms`).
  5. **`H9` (`-26ms` TTFB):** Cloudflare DoH lookups (`46–152ms`) + `-105` chunk errors vs OS DNS.
  6. **Rejected:** `H5` (`D3D11VideoDecoder` already active on VP9 & AV1), `H11` (0 YT redirects), `H12` (143 QUIC reqs active), `H13` (`FiltersEngine` load `1.2ms`, `cdpUpMs 331ms`), `H7` (`C3` no speedup + leaked ads).
- **Next Step:** Phase 2 fixes (`F1`–`F10`) implemented cleanly one at a time, measured after each change, zero-privacy-cost fixes first, privacy-tradeoff settings documented in `PRIVACY.md` & `DECISIONS_NEEDED.md`.

### 2026-12-06 — Fix F1: Debounce Passive History/Title DPAPI Persistence & Remove `updateViewBounds()` Churn
- **Change (`main.js`):** Removed redundant `updateViewBounds()` inside `persistAndSendLibrary()` (compositor view bounds relayout was firing on every page title / visit save) and added trailing `scheduleLibrarySave()` (`1200ms`, flushed cleanly in `before-quit`) for `updateHistoryTitle` & `recordVisit` on `page-title-updated`, `did-stop-loading`, and `did-navigate-in-page`.
- **Verification (`bench-p2-f1.json`, `3m-1080p,4k`, `n=6` interleaved):**
  - `C1:warm`: `firstFrame 1488.9ms (IQR 182.5)` (`-563.1ms` vs `2052ms` P1 baseline), `canPlay 1280.5ms (IQR 188.0)` (`-662.8ms`), `metadata 1274.2ms`, vs `C0` Brave `firstFrame 2208.1ms`, `canPlay 2040.4ms`.
  - `C1:cold`: `firstFrame 1868.5ms (IQR 881.5)`, `canPlay 1836.8ms`, `0` video ads (`C0:cold` `2282.9ms`).
  - `npx eslint . --quiet`: 0 errors; `npm test`: `63/63` pass.
- **Next Step:** Implement & measure `F2` (`cosmetic-preload.js` + `frame-bootstrap` async cosmetics & scoped DOM observers) and `F3` (`webRequest` / `PrivacyFilterEngine` fast-path + policy/host LRU).

### 2026-12-06 — Fix F2: Non-Blocking Cosmetic Bootstrap & Scoped Observers
- **Changes (`main.js`, `privacy/cosmetic-preload.js`):**
  - Removed synchronous `privacyFilterEngine.getCosmetics()` from `ipcMain.on('privacy:frame-bootstrap')` (`frameBootstrapMs` dropped from `1.43–2.79ms` to **`0.30–0.56ms`**).
  - Kicked off an immediate async `ipcRenderer.invoke('privacy:get-cosmetics', { classes: [], ids: [] })` at document start so base element-hiding CSS inserts without blocking JS parse.
  - Added incremental `seenClasses`/`seenIds` + `WeakMap<ShadowRoot, Set<string>>` (`getCosmetics` IPC count dropped from `10–30` down to **`4–6`** per watch load, total main time `2.58–4.16ms`), switched document `MutationObserver` from `attributes` (`class`/`id`) + `childList` to `childList` only (`300ms` debounce), and scoped `checkAndSkipPlayerAds`'s `class` observer to `.html5-video-player`.
- **Verification (`bench-p2-f2.json`, `3m-1080p,4k`, `n=6` interleaved):**
  - `C1:cold`: **`firstFrame 1352.3ms (IQR 42.4)`** vs `C0:cold` `2027.7ms` (`-675.4ms` faster than Brave, `-516.2ms` vs `F1` cold `1868.5ms`).
  - `C1:warm`: `firstFrame 2019.9ms (IQR 166.3)` (vs `C0:warm` `1278.7ms`, remaining warm gap = `F3` `webRequest` + `F4` HTTP/V8 disk cache + `F5` NetworkPrediction/preconnect). Note: `1` brief `0.06s` DOM ad flash (`0s` video ads); `cold 4k r2` sat paused at `readyState=0` due to `autoplayPolicy: document-user-activation-required`.
  - `npx eslint . --quiet`: 0 errors; `npm test`: `63/63` pass.
- **Next Step:** Implement & measure `F3` (`webRequest` / `PrivacyFilterEngine` fast-path + policy LRU).

### 2026-12-06 — Fix F3: Fast-Path `webRequest` + Policy/Host LRU Caching
- **Changes (`privacy/policy-store.js`, `privacy/filter-engine.js`, `privacy/request-pipeline.js`):**
  - Added bounded `1024`-entry authority/hostname & `tldts` `siteKey` LRU caches with fast ASCII authority scanning (avoiding repeated `new URL()` & PSL parses).
  - Replaced repeated `new URL(url)` in `parseProtocol` (`3x`/req) and port-checking inside `matchNetworkRequest` with zero-allocation string prefix/authority checks.
  - Added per-request `requestPolicyCache` (`onBeforeRequest` -> `onBeforeSendHeaders` -> `onHeadersReceived`, cleaned on `onCompleted`/`onErrorOccurred`) so `getEffectiveSitePolicy` runs `1x` per request instead of `3x`.
- **Verification:**
  - Synthetic `300`-request pipeline micro-bench: `totalMs = 13.91ms`, `p50 = 0.0221ms`, **`p95 = 0.0995ms` (< `0.2ms` target)**.
  - Real Electron `perf-probe` (`bench-p2-f3.json`): `onBeforeSendHeaders` total dropped `-35%` (`6.9–8.3ms`), `onHeadersReceived` dropped `-55%` (`4.1–4.9ms`, `p95 = 0.046–0.053ms`), `onBeforeRequest` `p50 = 0.080–0.098ms`.
  - Interleaved YouTube (`3m-1080p,4k`, `n=6`): `C1:cold` `2005.9ms` vs `C0:cold` `2016.0ms` (`0` video ads), `C1:warm` `2090.2ms` (`ttfb 235.2ms`, `158` reqs) vs `C0:warm` `1496.2ms` (`ttfb 128.0ms`, `86.5` reqs). Remaining gap = persistent HTTP/V8 disk cache (`F4`) + network prediction/preconnect (`F5`).
  - `npx eslint . --quiet`: 0 errors; `npm test`: `63/63` pass.
- **Next Step:** Implement privacy-configurable `F4` (Persistent HTTP & V8 Code Cache, keeping cookies/ServiceWorkers/DOM storage wiped when strict ephemeral or `clearCookiesOnExit`) and `F5` (`NetworkPrediction` + YouTube `preconnect`), document trade-offs in `PRIVACY.md` & `DECISIONS_NEEDED.md`, expose settings in Settings UI & `browser-store.js`, and benchmark both Strict Default and Speed-Settings configurations against Brave (`C0`).

### 2026-12-06 — Fix F4: Opt-In Persistent HTTP & V8 Code Cache (`persistentHttpCache`)
- **Changes (`browser-store.js`, `main.js`, `renderer.js`, `bench/runner.js`):**
  - Added boolean setting `persistentHttpCache` (default `false` to preserve strict zero-disk-cache default pending `DECISIONS_NEEDED.md` approval) and exposed it in Settings → Privacy and security.
  - When `persistentHttpCache: true` and `extensionSupportEnabled: false`, uses `'persist:browser-session'` so Chromium's HTTP Disk Cache & V8 Code Cache survive restarts, while explicitly running `clearStorageData()` on startup & `before-quit` so cookies, Service Workers (`sw.js`), LocalStorage, and IndexedDB stay 100% ephemeral across restarts (avoiding both cross-session tracking and the `4k` `5–17s` H1 SW/cookie stall).
- **Verification (`bench-p2-f4.json`, `3m-1080p,4k`, `warm`, `n=8` interleaved):**
  - `C0:warm` (Brave): `firstFrame 3807.3ms` (`3m-1080p`: `2087–2439ms`, `4k`: `5.2–17.2s` H1 stalls; `ttfb 127.1ms`, `longTasks 1756ms`, `0.05–0.07s` DOM flashes).
  - `C1:warm` (Dino Strict Default): `firstFrame 1967.5ms (IQR 270.0)`, `canPlay 1931.2ms`, `ttfb 242.8ms`, `longTasks 1291ms`, `0` video ads (`0.05–0.06s` DOM flashes).
  - `C1_CACHE:warm` (`persistentHttpCache: true`): **`firstFrame 1180.6ms (IQR 637.9)` (`4k`: `996–1264ms`!), `canPlay 1172.6ms`, `metadata 1110.0ms`, `longTasks 1150ms`, `0` video ads (`0.03–0.06s` DOM flashes) — `-786.9ms` (`-40%`) faster than `C1`, beating clean Brave (`~2.1s`) by `~900ms` even before `F5` TTFB optimization!**
  - `npx eslint . --quiet`: 0 errors; `npm test`: `63/63` pass.
- **Next Step:** Implement & measure `F5` (`speculativePreconnect` setting + scoped YouTube preconnect + `NetworkPrediction` flag).

### 2026-12-06 — Fix F5: Opt-In `speculativePreconnect` & Scoped Storage Wipe + Privacy Documentation
- **Changes (`browser-store.js`, `main.js`, `renderer.js`, `PRIVACY.md`, `DECISIONS_NEEDED.md`, `bench/runner.js`):**
  - Added boolean setting `speculativePreconnect` (default `false`) and exposed it in Settings → Privacy and security, backed by non-sensitive `perf-net-prediction.flag` for Chromium `NetworkPrediction` and lightweight post-header `preconnect` (`numSockets: 1` for `i.ytimg.com` & `www.gstatic.com` on `did-navigate` to YouTube).
  - Scoped `persistentHttpCache` startup/exit wiping explicitly to `EPHEMERAL_STORAGES` (`cookies`, `filesystem`, `indexdb`, `localstorage`, `serviceworkers`, `cachestorage`, `websql`), preserving `Cache`, `Code Cache`, and `shadercache`.
  - Removed remaining temporary `PERF_AB_UA_REDUCED` diagnostic flag (`H2`).
  - Documented privacy trade-offs and measured deltas in `PRIVACY.md` and `DECISIONS_NEEDED.md`.
- **Verification (`bench-p2-f5.json`, `bench-p2-f5-fix.json`):**
  - Eliminated initial 9-socket `did-start-navigation` TTFB contention (`ttfb` recovered `290.3ms -> 255.3ms`); `C1_CACHE` (`1579.8ms`) and `C1_SPEED` (`1533.7ms / 2097.2ms`) both stayed consistently faster than strict baseline (`1781.7ms / 2360.7ms`) and Brave (`2321.4ms` with `4k` H1 outliers).
  - `npx eslint . --quiet`: 0 errors; `npm test`: `63/63` pass.
- **Next Step:** Phase 3 — add CI synthetic perf regression test + `bench:youtube` script, run full 8-scenario verification (`C0`, `C1`, `C1_SPEED`, `C2`, cold+warm) + interactive + E2E privacy/security suites, and publish `docs/perf/RESULTS.md`, `docs/perf/ARCHITECTURE_NOTES.md`, and `MANUAL_QA.md`.

### 2026-12-06 — Phase 3 Complete: Verification, E2E Cosmetic Fix & Final Documentation
- Ran full 8-scenario verification (`bench-p3-final.json`, `n=24` per cell, 192 interleaved trials) and interactive suite (`interactive-final.json`).
- Ran `p0-e2e.js` through `p3-e2e.js` and `ui-ux-e2e.js` — caught and fixed two regressions:
  1. Restored synchronous pre-script `baseStyles` in `privacy:frame-bootstrap` backed by `PrivacyFilterEngine._baseCosmeticCache` (`256`-entry cache, cleared on `initSync`) so `.ad-banner` hides before inline `<script>` execution (`P0_E2E_PASS`).
  2. Fixed `.ytp-skip-ad-button` re-entrant `MutationObserver` microtask loop in `privacy/cosmetic-preload.js` by gating skip clicks behind `adShowing` + `250ms` cooldown and invoking `checkAndSkipPlayerAds()` prior to `playerObserver.observe(...)` (`PASS P2 E2E`).
- Re-verified post-final-edit YouTube performance (`bench-p3-post-fix.json`, `n=8` warm): `C1_SPEED` achieved `firstFrame 1757.0ms (IQR 130.1, p90 1904.6ms)` vs Brave `C0` `1716.7ms (IQR 578.9, p90 2369.3ms)` with `0s` video ads (Brave leaked `27.65s` on `4k`).
- Verified all automated suites after final edit: ESLint (`0` errors), `check:theme-contrast` (`61/61`), `npm test` (`66/66` incl. `youtube-perf-regression.test.js`), `p0/p1/p2/p3/ui-ux` E2E, `phase3/4/6` E2E, and 20s idle CPU sample (`2.767s` total process CPU delta over `20s`).
- Published `docs/perf/RESULTS.md`, `docs/perf/ARCHITECTURE_NOTES.md`, and updated `MANUAL_QA.md`.

### 2026-12-06 — Balanced Defaults Enabled (`persistentHttpCache: true`, `speculativePreconnect: true`, `dnsMode: 'automatic'`)
- Switched `persistentHttpCache` and `speculativePreconnect` defaults to `true` in `browser-store.js` (and flipped pre-ready `NetworkPrediction` sentinel to `disable-net-prediction.flag` in `main.js`) so out-of-the-box Dino Browser achieves full warm-cache speed (`~1.41–1.76s` median, `-19.6%` p90 vs Brave) while keeping cookies, Service Workers, LocalStorage, IndexedDB, CacheStorage, and DoH encrypted privacy intact. Users can still disable either setting in Settings → Privacy and security.
- Updated `PRIVACY.md`, `DECISIONS_NEEDED.md`, `MANUAL_QA.md`, `docs/perf/RESULTS.md`, and `docs/perf/ARCHITECTURE_NOTES.md`.
- Verified ESLint (`0` errors), `check:theme-contrast` (`61/61`), `npm test` (`66/66`), and all 8 Electron E2E suites (`p0/p1/p2/p3/ui-ux` + `phase3/4/6`).

### 2026-12-06 — Fix F5: Opt-In `NetworkPrediction` & Post-Header Preconnect + Docs
- **Changes (`browser-store.js`, `main.js`, `renderer.js`, `bench/runner.js`, `PRIVACY.md`, `DECISIONS_NEEDED.md`):**
  - Added opt-in `speculativePreconnect` setting (default `false`; removes `disable-features=NetworkPrediction` via `perf-net-prediction.flag` on restart and preconnects `1` socket each to `i.ytimg.com` and `www.gstatic.com` after `did-navigate` headers arrive).
  - Scoped `persistentHttpCache` startup/exit cleanup to `EPHEMERAL_STORAGES` (`cookies`, `filesystem`, `indexdb`, `localstorage`, `serviceworkers`, `cachestorage`, `websql`) so Chromium `shadercache`, HTTP `Cache`, and `Code Cache` remain intact.
  - Benchmark lesson (`bench-p2-f5.json` -> `bench-p2-f5-fix.json`): firing `3` sockets × `3` origins during `did-start-navigation` competed with `www.youtube.com` HTML TTFB (`290.3ms`), whereas moving `1`-socket preconnect to `did-navigate` eliminated TTFB contention (`255.3ms`) and kept `C1_SPEED` (`2097.2ms`, `metadata 1763.8ms`) faster than `C1` (`2360.7ms`, `metadata 2249.1ms`); in `bench-p2-f5.json` (`n=8`), `C1_SPEED` median was `1533.7ms` vs `C1_CACHE` `1579.8ms` vs `C1` `1781.7ms` vs `C0` `2321.4ms`.
  - Documented both opt-in settings in `PRIVACY.md` and `DECISIONS_NEEDED.md`.
- **Next Step:** Execute Phase 3: write regression tests & synthetic CI benchmark (`300` requests `< 0.2ms` p95, `0` `sendSync` regressions), add `bench:youtube` to `package.json`, run full Phase 3 verification (`C0`, `C1`, `C1_SPEED`, `C2` across all 8 scenarios cold+warm + interactive bench), and write `RESULTS.md`, `ARCHITECTURE_NOTES.md`, and `MANUAL_QA.md`.

### 2026-12-06 — Fix F5 & Privacy Trade-off Documentation
- **Changes (`browser-store.js`, `main.js`, `renderer.js`, `PRIVACY.md`, `DECISIONS_NEEDED.md`):**
  - Added opt-in `speculativePreconnect` setting (default `false`) synced to local `perf-net-prediction.flag` for Chromium `NetworkPrediction` plus lightweight post-header `preconnect` (`numSockets: 1` to `i.ytimg.com` and `www.gstatic.com` on YouTube `did-navigate`, after moving initial 9-socket preconnect out of `did-start-navigation` where it raced document TTFB).
  - Scoped `persistentHttpCache` cleanup to explicit `EPHEMERAL_STORAGES` (`cookies`, `filesystem`, `indexdb`, `localstorage`, `serviceworkers`, `cachestorage`, `websql`) so `shadercache`/`Cache`/`Code Cache` stay intact.
  - Updated `PRIVACY.md` and created `DECISIONS_NEEDED.md` with exact benchmark deltas and privacy trade-offs for `persistentHttpCache`, `speculativePreconnect`, and `dnsMode`.
- **Verification:** `bench-p2-f5.json` (`n=8`): `C1_SPEED` `1533.7ms` vs `C1_CACHE` `1579.8ms` vs `C1` `1781.7ms` vs `C0` `2321.4ms`; `bench-p2-f5-fix.json` (`n=6`, post-header `did-navigate` preconnect): `ttfb` dropped `-35ms` (`290.3ms -> 255.3ms`), `C1_CACHE` `2039.4ms` / `C1_SPEED` `2097.2ms` vs `C1` `2360.7ms`. `npx eslint . --quiet` 0 errors, `npm test` `63/63` pass.
- **Next Step:** Phase 3: Add CI synthetic perf regression test (`test/privacy/youtube-perf-regression.test.js`) + `bench:youtube` npm script, run full 8-scenario Phase 3 verification (`C0`, `C1`, `C1_SPEED`, `C2`, cold+warm) + interactive & idle CPU verification + Electron E2E privacy/UI suites, and write `docs/perf/RESULTS.md`, `docs/perf/ARCHITECTURE_NOTES.md`, and update `MANUAL_QA.md`.
