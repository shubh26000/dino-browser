# Dino Browser YouTube Performance Diagnosis (Phase 1: H1–H13)

All verdicts and millisecond estimates below are from controlled experiments, `perf-probe`, Chromium `netlog.json`, and CDP `Media` / `Tracing` captures on branch `perf/youtube` (Lenovo Yoga Slim 7i 14, Intel Core Ultra 7 155H, Windows Build `26300`).

---

## Contribution Table (Sorted by Measured Impact)

| Rank | Hypothesis | Short Cause | Verdict | Estimated Contribution to Warm Gap | Primary Evidence |
| --- | --- | --- | --- | --- | --- |
| 1 | **H4** | In-memory `'browser-session'` drops HTTP Disk Cache & V8 Code Cache on every restart (and keeping persistent SW/cookies triggers `4k` H1 stall!) | **CONFIRMED** | **`~500–643ms` `firstFrame`** (`-187.5ms` V8 long tasks) when persisting HTTP/V8 cache *without* SW/cookies (`H4C`) | `bench-p1-h4c-ab.json`, `bench-p1-ab-warm.json`, `netlog.json` |
| 2 | **H6** | `cosmetic-preload.js` synchronous `frame-bootstrap` + generic CSS injection + subtree `MutationObserver` + 10–30 async `getCosmetics` IPCs | **CONFIRMED** | **`~437–643ms` `firstFrame`** (`canPlay -498ms`, `meta -567ms`) | `C4` (`1425.7ms`), `H6S` (`1615.0ms`, `canPlay 1445.7ms`) vs `C1` (`2052ms`) |
| 3 | **H3 + H10** | Main-process `persistStore()` DPAPI writes (`5–6x`/load) + `updateViewBounds()` inside `persistAndSendLibrary()` + `sendState()` (`18–22x`/load) + synchronous `<all_urls>` `webRequest` URL/PSL matching (`~66–71ms` CPU) | **CONFIRMED** | **`~161–452ms` `firstFrame`** (`H3D`: `canPlay -520ms`; `C6`: `-328ms` cold / `-161ms` warm; `eventLoopDelay` `max 60.9ms`) | `H3D` (`1600.3ms`), `C6`, `perf-probe` |
| 4 | **H8** | `app.commandLine.appendSwitch('disable-features', 'NetworkPrediction')` + zero YouTube origin `preconnect` | **CONFIRMED** | **`~73ms` TTFB / `~385ms` `canPlay`** (`ttfb 228.8 -> 155.6ms`) | `H8` (`bench-p1-ab-warm.json`) |
| 5 | **H2** | Non-reduced UA (`Chrome/156.0.8078.109`) vs Chromium reduced UA (`Chrome/156.0.0.0` in Brave/Chrome) | **PARTIAL (minor/noise)** | **`~54–117ms` (`IQR 178`)** (`within noise band`) | `H2` (`1934.7ms`, `canPlay 1889.6ms`) |
| 6 | **H9** | Cloudflare Automatic DoH (`46–152ms` `cloudflare-dns.com`) + `googlevideo` `-105` `ERR_NAME_NOT_RESOLVED` failures | **PARTIAL (TTFB)** | **`~26ms` TTFB** (`228.8 -> 203.2ms`; `0ms` median `firstFrame` change alone) | `H9` (`bench-p1-ab-warm.json`), `netlog.json` |
| 7 | **H1** | YouTube server/player anti-adblock fixed delay | **REJECTED for `C1`; CONFIRMED when SW/cookies persist (`C0`/`H4`)** | **`0ms` in `C1`**; **`+4–15s` on `4k`/`long` when YouTube SW+cookies persist (`C0` `13s`, `C7` `16.6s`, `H4` `5.4–17.4s`)** | `H4` vs `H4C` (`5459..17467ms` -> `1133..1664ms`) |
| 8 | **H7** | `youtube-shields.js` JSON/fetch wrapper & property pruner | **REJECTED (or `<50ms` inside noise)** | **`~0–75ms` warm (`0` ads when kept)** | `C3` (`1993.9ms` warm vs `2069.3ms` `C1`, leaked `ads=6/4`) |
| 9 | **H5** | GPU / hardware video decode fallback | **REJECTED (`0ms`)** | **`0ms`** (Both Brave and Dino use **`D3D11VideoDecoder`**, `kIsPlatformVideoDecoder=true` on VP9 & AV1) | `diag-h5-h6.js`, `diag-h5-av1-and-startup.js` |
| 10 | **H11** | Tracking-param redirect / HTTPS-first double navigation | **REJECTED (`0ms`)** | **`0ms`** on direct YouTube `https://www.youtube.com/watch?v=...` | `shields.js:20-32`, `netlog.json` |
| 11 | **H12** | Protocol / QUIC disabled or Socket stall | **REJECTED (`0ms`)** | **`0ms`** (`QUIC` already active: `143` QUIC vs `28` H2 requests in NetLog) | `netlog.json` (`C1-3m-1080p-warm-r2`) |
| 12 | **H13** | Electron cold launch / `FiltersEngine` load blocking startup | **REJECTED (`0–143ms` launch diff)** | **`~0ms` per-navigation** (`cdpUpMs 331ms` vs Brave `342ms`; `FiltersEngine` parse `1.17–1.45ms`; `whenReady->window` `122–141ms`) | `diag-h5-av1-and-startup.js`, `perf-probe` |

---

## Detailed Hypothesis Findings

### H1. YouTube-Imposed Delay for Ad-Blocker Sessions — `REJECTED (C1)` / `CONFIRMED when SW+Cookies persist (H4, C0)`
- **Tests:** Compared `C1` (Shields on) vs `C2` (All Shields off) vs `C3` (YT scriptlets off), Brave `C0`, Chrome `C7`, and `H4` (persist cookies + `sw.js`) vs `H4C` (cookies + `sw.js` cleared, HTTP/code cache kept).
- **Numbers:**
  - `C1` cold (`1513.5ms`) & warm (`1688.6–2052ms`) did **not** exhibit any 5s/13s stall (`adsRuns = 0` warm).
  - By contrast, `H4` (`persist:browser-session` retaining `Service Worker` + YouTube session cookies) hit **`5359ms`, `5458ms`, `5611ms`, `5770ms`, `14118ms`, `17393ms`, `17467ms`** on `4k` across `p1-ab-warm`, `p1-h4-diag`, and `p1-h4c-ab`. Brave `C0` warm (`p0-c0-c1`) hit **`12994–13449ms`** on `5/5` `4k` and `2/5` `long` runs, and Chrome `C7` warm hit `16.6s` (`p90`).
  - NetLog (`H4-4k-warm-r1`) showed decoy `googlevideo` (`expire=3237646051`, `518ms`), `pagead/lvz`, `sw.js` (`4602ms`), then **12.5 seconds of player silence** until `qoe` (`10912ms`) and real `videoplayback` (`17139ms`).
  - Wiping `ServiceWorker` & cookies (`H4C`) immediately eliminated the stall on `4k` (`1133ms`, `1307ms`, `1664ms`).
- **Implication:** Persisting HTTP `Cache` + `Code Cache` across restarts MUST NOT persist YouTube session cookies/ServiceWorkers unless user-configured, OR we must guarantee `ServiceWorker` / site storage stays ephemeral when private/ephemeral mode is active while keeping HTTP disk `Cache` + V8 `Code Cache` intact!

### H2. User-Agent & Client Hints — `PARTIAL` (`~54–117ms`, within IQR noise)
- `C1` sends `Chrome/156.0.8078.109` (`uaBrands: Not:A-Brand: 8, Chromium: 156`), already stripping `Electron/...`.
- Testing reduced UA `Chrome/156.0.0.0` (`H2`) yielded `firstFrame=1934.7ms` (`-117.3ms` vs `C1` `2052ms`, `IQR 178ms`), `canPlay=1889.6ms` (`-53.7ms`). Keeping Chrome-like reduced UA is low-risk and worth testing in combination later, though not the main cause.

### H3 & H10. `webRequest` + DPAPI Store Writes + Compositor `setBounds` Churn — `CONFIRMED` (`~161–452ms`)
- **Tests:** `C6` (pipeline unregistered) + `H3D` (debounce `persistStore()` + remove `updateViewBounds()` inside `persistAndSendLibrary()`) + `perf-probe` instrumentation.
- **Numbers:**
  - Every watch load triggered `18–22` `sendState()` calls, `6–7` `sendLibrary()` calls, and **`5–6` synchronous DPAPI `safeStorage.encryptString` + file writes** (`persistStore`), plus `activeTab.view.setBounds(...)` inside `persistAndSendLibrary()` (`main.js:842`) on every `page-title-updated`, `did-stop-loading`, and `did-navigate-in-page`.
  - Removing sync DPAPI churn + `updateViewBounds()` (`H3D`) dropped warm median `firstFrame` from `2052.0ms` to **`1600.3ms` (`-451.7ms`)** and `canPlay` from `1943.3ms` to **`1423.2ms` (`-520.1ms`)**.
  - Unregistering `webRequest` (`C6`) saved `-328.6ms` cold / `-161.1ms` warm (`perf-probe`: `onBeforeRequest` `48–50ms` total / `max 3.6ms`, `onBeforeSendHeaders` `11–12ms`, `onHeadersReceived` `8–11ms` across ~`198–206` requests because `matchNetworkRequest` parses `new URL`, calls `tldts` twice, and checks up to `6` filter engines sequentially per `googlevideo` chunk).

### H4. Ephemeral In-Memory Session Cache (`'browser-session'`) — `CONFIRMED` (`~500–643ms` when isolated cleanly from SW/cookies)
- **Tests:** `H4` (`persist:browser-session`) vs `H4C` (disk HTTP `Cache` + V8 `Code Cache` persisted, cookies/SW/IndexedDB cleared) vs `C1` vs `C0`.
- **Numbers:**
  - CDP Trace showed Dino re-parsing JS (`v8.parseOnBackgroundParsing = 1250.9ms`, `EvaluateScript = 841.2ms`, `ServiceWorker V8.CompileCode = 279.5ms`) on every start.
  - Under `H4`, `3m-1080p` dropped to `1079–1244ms` (`reqs 51–57`, `783–844 KB` transferred, faster than Brave!), while `H4C` (clean HTTP/V8 cache, zero `4k` SW stall) dropped overall warm median (`3m-1080p` + `4k`) to **`1351.2ms` (`-642.5ms` vs `C1` `1993.7ms`)**, `canPlay` **`1344.3ms`**, and reduced main-thread `longTasks` from `1327ms` to **`1139.5ms`** and `4k` transfer bytes from `7.6 MB` to `3.9 MB` (`-49%`).

### H5. GPU / Hardware Decode — `REJECTED` (`0ms`)
- CDP `Media.enable` on both VP9 (`LXb3EKWsInQ`) and AV1 (`M7lc1UVf-VE`) confirmed Dino uses **`D3D11VideoDecoder`** (`kIsPlatformVideoDecoder=true`) and `OpusAudioDecoder`, identical to Brave (`C0`). (`app.getGPUInfo('basic')` simply lacks ANGLE fields that populate in `complete` / live compositor.)

### H6 & H7. `cosmetic-preload.js` & `youtube-shields.js` — `H6 CONFIRMED (~437–643ms)`, `H7 REJECTED`
- Turning cosmetic filtering off (`C4`) dropped warm `firstFrame` from `2069.3ms` to **`1425.7ms` (`-643.6ms`)**.
- Skipping synchronous `getCosmetics()` inside `ipcRenderer.sendSync('privacy:frame-bootstrap')` (`H6S`) dropped warm `firstFrame` from `2052.0ms` to **`1615.0ms` (`-437.0ms`)**, `canPlay` to **`1445.7ms` (`-497.6ms`)**, and `loadedMetadata` to **`1372.7ms` (`-567.0ms`)**.
- Remaining overhead in `cosmetic-preload.js`: `applyCosmetics` injects ~250 generic rules on startup and runs `MutationObserver(scheduleScan)` across `document.documentElement` (`subtree: true` + ShadowDOM walk), issuing **`10–19` `privacy:get-cosmetics` IPCs per watch load**, while `checkAndSkipPlayerAds` ALSO attaches a separate `document.documentElement` `subtree: true` `MutationObserver` with `attributes: true, attributeFilter: ['class']`.

### H8. Disabled `NetworkPrediction` & Missing `preconnect` — `CONFIRMED` (`~73ms` TTFB / `~385ms` `canPlay`)
- `main.js` disables Chromium `NetworkPrediction`. Re-enabling prediction + calling `session.preconnect` on `youtube.com`, `i.ytimg.com`, `gstatic.com`, `fonts.gstatic.com` (`H8`) cut Dino median TTFB from `228.8ms` down to **`155.6ms` (`-73.2ms` — matching Brave's `145.3ms`)** and `canPlay` to **`1558.2ms` (`-385.1ms`)**.

### H9. Cloudflare Automatic DoH vs OS DNS — `PARTIAL` (`~26ms` TTFB)
- NetLog showed `cloudflare-dns.com` DNS jobs taking `46–152ms` (`103ms` on `googlevideo.com`) and `-105 ERR_NAME_NOT_RESOLVED` failures on `rr4---sn-hgn7rnls` / `rr2---sn-hgn7ynek` chunks. Switching to OS DNS (`dnsMode: 'off'`) lowered median TTFB by `25.6ms` (`228.8 -> 203.2ms`), with negligible standalone `firstFrame` delta (`2054.6ms`).

### H11, H12, H13 — `REJECTED` (`0ms` gap contributors)
- **H11:** Direct watch URLs trigger zero `mainFrame` query-param redirects (`TRACKING_PARAMETERS` excludes `v`, `t`, `list`).
- **H12:** NetLog proves QUIC (`143` reqs) and HTTP/2 (`28` reqs) are active in Dino.
- **H13:** Dino `cdpUpMs = 331ms` (vs Brave `342ms`), `loadStoreMs = 73–95ms`, `FiltersEngine` serialized load = `1.17–1.45ms`.
