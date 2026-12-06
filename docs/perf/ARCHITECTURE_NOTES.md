# Dino Browser Performance Architecture Notes

This document summarizes the Electron 45 / Chromium 156 architectural findings discovered while optimizing YouTube loading and playback in Dino Browser (all security invariants — `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, strict CSP, and validated IPC — unchanged).

---

## 1. Main-Process DPAPI Persistence & Compositor `setBounds()` Contention (`F1`)
- **Finding:** Passive page-load events (`page-title-updated`, `did-stop-loading`, `did-navigate-in-page`) called `persistAndSendLibrary()` synchronously during YouTube startup (`5–6` calls per watch load). Each call triggered synchronous `safeStorage.encryptString()` DPAPI encryption + disk write, full library/history IPC serialization, and `activeTab.view.setBounds(...)` inside `persistAndSendLibrary()`, pushing main-process event-loop delay to `max 60.9ms` (`p99 25.6ms`) and delaying `webRequest` callbacks.
- **Design (`main.js`):**
  - Removed `updateViewBounds()` from `persistAndSendLibrary()`; bounds recalculation remains strictly at resize, fullscreen, toolbar, tab-switch, error-view, and explicit settings call sites.
  - Coalesced passive history/title saves behind a `1200ms` trailing `scheduleLibrarySave()` timer (flushed cleanly on `before-quit`), keeping user mutations (`bookmarks`, `settings`, `extensions`) immediate.

---

## 2. Cosmetic Preload & Scoped YouTube Ad Observer (`F2`)
- **Finding:** `cosmetic-preload.js` previously ran:
  1. Uncached `PrivacyFilterEngine.getCosmetics()` across `6` `@ghostery/adblocker` engines inside `privacy:frame-bootstrap` (`sendSync`),
  2. A document-wide `MutationObserver` (`attributes: true, attributeFilter: ['class', 'id']`, `subtree: true`) scanning Polymer DOM & ShadowRoots via `querySelectorAll('[class],[id]')` every `120ms` (`10–30` `privacy:get-cosmetics` IPCs per load, even when no new classes/IDs appeared), and
  3. A second document-wide `MutationObserver` in `checkAndSkipPlayerAds` firing on every class change anywhere on YouTube.
- **Design (`privacy/cosmetic-preload.js`, `privacy/filter-engine.js`, `main.js`):**
  - Kept `baseStyles` synchronous in `privacy:frame-bootstrap` (required so static element-hiding rules like `.ad-banner` hide elements before first `<script>` execution) while caching `isInitialBootstrap` results per `(hostname, policyFlags)` in `PrivacyFilterEngine._baseCosmeticCache` (cleared on `initSync`).
  - Added incremental `seenClasses` / `seenIds` tracking + `WeakMap<ShadowRoot, Set<string>>` so dynamic `privacy:get-cosmetics` IPCs only fire when new unseen classes/IDs appear (`4–6` calls total, `2.5–4.2ms` total main CPU), switched the document cosmetic `MutationObserver` to `childList: true` (`300ms` debounce), and scoped `checkAndSkipPlayerAds` to observe `.html5-video-player` once mounted.
  - Guarded `.ytp-skip-ad-button` auto-clicking behind `adShowing` + a `250ms` cooldown and called initial skip check *before* attaching `playerObserver`, preventing a re-entrant `MutationObserver -> click() -> classList.remove('ad-showing')` microtask loop.

---

## 3. Single-Pipeline `webRequest` & Policy/PSL Fast Paths (`F3`)
- **Finding:** Every subresource request (including `googlevideo.com` chunks and `ytimg.com` thumbnails) passed through `onBeforeRequest`, `onBeforeSendHeaders`, and `onHeadersReceived`, re-parsing `new URL()`, running `tldts.getDomain()` twice, checking ports with `new URL()`, and rebuilding `getEffectiveSitePolicy()` 3× per request (`~66–71ms` main CPU per watch load).
- **Design (`privacy/policy-store.js`, `privacy/filter-engine.js`, `privacy/request-pipeline.js`):**
  - Added fast ASCII authority slicing (`extractAuthorityFast`) + bounded `1024`-entry `hostCache` and `siteKeyCache`.
  - Replaced repeated `new URL()` calls in `parseProtocol` (`startsWith('https://' | 'http://' | 'wss://' | 'ws://')`) and port checks in `matchNetworkRequest` with string boundary checks.
  - Added per-request `requestPolicyCache` keyed by `details.id` (populated in `onBeforeRequest`, reused in `onBeforeSendHeaders` & `onHeadersReceived`, cleaned up on `onCompleted` / `onErrorOccurred`). Synthetic 300-request pipeline overhead dropped to `13.91ms` total (`p50 = 0.022ms`, `p95 = 0.100ms`).

---

## 4. Session Partitioning: Ephemeral Storage vs HTTP/V8 Disk Cache (`F4`) & H1 Discovery
- **Finding:** Dino's default `'browser-session'` partition wiped HTTP cache & V8 bytecode caches on exit, causing YouTube warm restarts to re-download `~160` resources (`~6.0 MB`) and re-parse `~1.25s` of background JS. However, naively persisting everything (`persist:browser-session` without clearing YouTube's `sw.js` + cookies) triggered **YouTube H1 5.4–17.4s stalls** on `4k` (observed equally in Brave `C0` `13–18s` and Chrome `C7` `16.6s`).
- **Design (`main.js`, `browser-store.js`, `renderer.js`):**
  - Kept strict `'browser-session'` (`persistentHttpCache: false`) by default.
  - Added opt-in **`persistentHttpCache`** (`Settings → Privacy and security`), which uses `'persist:browser-session'` to retain Chromium's HTTP `Cache` and V8 `Code Cache` while wiping `EPHEMERAL_STORAGES` (`cookies`, `filesystem`, `indexdb`, `localstorage`, `serviceworkers`, `cachestorage`, `websql`) at startup and `before-quit` whenever `extensionSupportEnabled` is `false`. This yields ~1.18–1.76s warm playback without session tracking or `sw.js` `4k` stalls.

---

## 5. `NetworkPrediction`, Preconnect, and Hardware Decode (`F5`, `H5`)
- **Hardware Video Decode (`H5`):** CDP `Media.enable` verified **`D3D11VideoDecoder`** (`kIsPlatformVideoDecoder=true`) and `OpusAudioDecoder` are already active on Intel Arc Graphics for both VP9 and AV1 in Dino (matching Brave). (`app.getGPUInfo('basic')` simply omits ANGLE fields before compositor init.)
- **Prediction & Preconnect (`F5`):** Added opt-in **`speculativePreconnect`** (`false` by default; `perf-net-prediction.flag`) to stop appending `disable-features=NetworkPrediction` and preconnect `1` socket each to `i.ytimg.com` and `www.gstatic.com` on `did-navigate` after YouTube response headers arrive (avoiding the `+59ms` TTFB socket contention measured when 9 sockets were opened prematurely during `did-start-navigation`).
