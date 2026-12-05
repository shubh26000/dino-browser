# Part 1 — Existing Privacy Audit Report (`PRIVACY_AUDIT.md`)

**Date:** 5 December 2026  
**Target:** Dino Browser (`1.0.6`, Electron `45.5.0`, Chromium `156.0.8078.109`, Windows 11 `10.0.26300`)  
**Evidence Logs:** `docs/privacy/logs/part1-audit-results.json`, `docs/privacy/logs/part1-clean-netlog.json`, `docs/privacy/logs/part1-packaged-18s-netlog.json`, plus outputs from `test/privacy/part1-audit.js`, `part1-probe2.js`, `part1-probe3.js`, and `part1-probe4-ext.js`.

---

## 1.2 Verification Matrix of Existing Privacy Features

| Area | Status | Observed Evidence |
|---|---|---|
| **Blocklist (HTTP/HTTPS subresources)** | **PARTIAL (PASS HTTP/S, FAIL WebSocket)** | Blocked `doubleclick.net` (`favicon`, `prefetch`, `img`, `iframe`, `media`, `script`, `fetch`, `xhr`, `beacon`), `sub.doubleclick.net`, `DOUBLECLICK.NET`, `doubleclick.net.`, `xn--bcher-kva.doubleclick.net`, `criteo.com`, `google-analytics.com` with 0 server hits; `notdoubleclick.net` allowed. **FAILED** on WebSocket `wss://doubleclick.net/r/ws` (`window.__matrix.ws === "opened"` — `BUG-P001`). |
| **Third-party / PSL detection** | **FAIL (Missing)** | `shields.js` has no Public Suffix List or first-party vs third-party detection (`matchesDomain` only checks exact/subdomain host equality on blocklist hosts). |
| **Exceptions & precedence** | **PASS** | Adding `firstparty.test` to `shieldExceptions` + reload allowed `doubleclick.net/page-script.js` (`hitsAfter` recorded hit; `#shields-button` gained `.shields-off` and badge reset to `0`). |
| **Custom hostname rules** | **PASS (Host-only)** | Validated strict host-only acceptance (`ads.test` accepted; wildcards `*.ads.test`, ReDoS `(a+)+$`, `bad..host`, >253 char hosts, >500 count lists rejected cleanly). |
| **HTTPS-first & HTTP fallback** | **FAIL (`BUG-P002`)** | Upgrades typed `http://` and skips `localhost`/private IP/`.local`, **but** clicking/invoking fallback when HTTPS refuses (`-102`) or fails TLS (`-107`) shows **zero** `"Open over HTTP (not secure)"` button (`sendState()` drops `canUseHttpFallback`) and `openHttpFallback()` upgrades back to `https://` in a loop. |
| **Tracking parameter cleanup** | **PASS (with known omissions)** | Preserved `?keep=a%20b` and `#frag1` / `#keephash` and stripped `utm_source`, `gclid`, `fbclid` on clicked links and `302` redirects. Uses a small 11-param + `utm_` list (`shields.js:20-32`). |
| **Counters & statistics** | **PARTIAL (`BUG-P003`)** | Reset on navigation and labelled `"Bandwidth saved · est."` (`50 KiB/req`) and `"Time saved · est."` (`100 ms/req`). **Missed Service Worker fetches** (`sw-only-ad` was blocked without incrementing tab badge `1` or `shieldsStats.ads: 1`). |
| **Session / partition coverage** | **PARTIAL** | `browser-session` and `persist:browser-session` share `onBeforeRequest` (`http://*/*`, `https://*/*` only); `defaultSession` (browser chrome) has permission policy only; private windows do not exist. |
| **Cookies & storage at rest** | **PASS** | Default `browser-session` cleared cookie (`""`), `localStorage` (`null`), `sessionStorage` (`null`), `IndexedDB` (`null`), and `CacheStorage` (`[]`) across quit/relaunch; 0 plaintext leaks across 113 profile files. |
| **Permissions** | **PASS** | Explicit deny-by-default `setPermissionCheckHandler` & `setPermissionRequestHandler` denied `notifications`, `geolocation`, `microphone`, `camera`, `midi`, `clipboard-read`, `getDisplayMedia`, `getUserMedia` (allowing `fullscreen` only for web content). |
| **Encryption at rest (DPAPI)** | **PASS** | `browser-data.enc` uses `ChromiumBrowserEncrypted:v1` + async Windows `safeStorage`; corrupted store fails closed and preserves file. |
| **User-Agent, CH & Languages** | **FAIL (`BUG-P004`)** | Sends `dino-browser/1.0.6 ... Electron/45.5.0` in both HTTP `User-Agent` and `navigator.userAgent` (disagrees with `navigator.userAgentData` brands `["Not:A-Brand","Chromium"]`), and `Accept-Language: en-US` mismatches `navigator.languages: ["en-US","en-IN","hi"]`. |
| **Browser-level network leaks** | **PARTIAL (`BUG-P005`)** | Dev idle net-log (`63 KB`): 0 external hosts. Packaged 18s net-log (`370 KB`): contacted `github.com` and `release-assets.githubusercontent.com` at 15s (`autoUpdater`), undisclosed in `PRIVACY.md`. Zero Google component/spellcheck/crashpad traffic observed. |
| **WebRTC IP leak check** | **PARTIAL** | `RTCPeerConnection` ICE candidate returned `*.local 63807 typ host` (mDNS obfuscation active; `getWebRTCIPHandlingPolicy()` still defaults to `'default'` instead of `'default_public_interface_only'`). |
| **Extensions (`chrome.webRequest`)** | **PARTIAL (`BUG-P005`)** | Extension background SW fetch (`doubleclick.net/ext-bg-ad`) was blocked by Shields. MV2 extension registering `chrome.webRequest` did not override Shields or cancel `/ok.js` (unsupported in Electron), contradicting `PRIVACY.md:37`'s conflict phrasing. `disableExtensionSupport` also omitted `clearAuthCache()`. |

---

## 1.3 Online Sanity Checks

Not executed against external third-party fingerprint/ad-test sites during this local-fixture pass (kept deterministic and offline-first; live compatibility & YouTube verification will be logged with exact URLs/dates in Part 3).

---

## Confirmed Part 1 Bugs (`BUG-P###`)

### `BUG-P001` (S1) — WebSocket (`ws://` / `wss://`) tracker connections bypass Shields
- **Steps to Reproduce:** Navigate to `/matrix` opening `new WebSocket('wss://doubleclick.net:<port>/r/ws')`.
- **Expected:** Connection cancelled by Shields (`ws.onerror`).
- **Actual:** `window.__matrix.ws === "opened"`.
- **Evidence:** `part1-audit.js` output (`matrix.inPage.matrix.ws = "opened"`).
- **Root Cause:** `main.js:360` passes `{ urls: ['http://*/*', 'https://*/*'] }` to `webRequest.onBeforeRequest`, excluding `ws://` and `wss://`.
- **Fix:** Switch filter to `{ urls: ['<all_urls>'] }` and handle `http:`, `https:`, `ws:`, `wss:` in `shields.js`.

### `BUG-P002` (S1) — HTTPS-first "Open over HTTP (not secure)" fallback button missing and fallback loops back to HTTPS
- **Steps to Reproduce:** Navigate to `http://http-fallback.test:<closedPort>/page` (`ERR_CONNECTION_REFUSED`, `-102`) or plain HTTP port (`-107`). Call `window.browser.openHttpFallback()`.
- **Expected:** Error page renders `"Open over HTTP (not secure)"` button and clicking it loads `http://http-fallback.test:...`.
- **Actual:** `buttons: ["Reload"]` (no fallback button rendered) and calling `openHttpFallback()` left `address === "https://http-fallback.test:61708/page"`.
- **Evidence:** `part1-probe2.js` output (`errUi.buttons = ["Reload"]`, `afterFallback.address = "https://..."`).
- **Root Cause:** (1) `sendState()` (`main.js:557`) sends `activeTab?.error` directly without `canUseHttpFallback: Boolean(tab.pendingHttpFallback)` (unlike `getTabState()`); (2) `did-fail-load` only flags `-102` (not `-107` SSL protocol error on HTTP-only ports); (3) `onBeforeRequest` (`main.js:369`) ignores `tab.markNextNavigationInsecure` / `tab.insecureFallback`, immediately re-upgrading `http://` to `https://`.
- **Fix:** Include `canUseHttpFallback` in `sendState()`, handle `-107` TLS protocol errors alongside `-102` (keeping `-200..-299` cert errors fail-closed), and bypass `httpsFirst` in `onBeforeRequest` when `tab.markNextNavigationInsecure` or matching `tab.insecureFallbackHost` is active.

### `BUG-P003` (S1) — Service Worker blocked requests are excluded from Shields counters & stats
- **Steps to Reproduce:** Open `/page` with a Service Worker calling `fetch('https://doubleclick.net:<port>/sw-only-ad')` plus one page `<script>` to `doubleclick.net`.
- **Expected:** Both blocked requests are counted (`badge: "2"`, `shieldsStats.ads: 2`).
- **Actual:** `sw-only-ad` was blocked on the wire, yet `badge: "1"` and `shieldsStats.ads: 1`.
- **Evidence:** `part1-probe3.js` output.
- **Root Cause:** `main.js:362-390` skips `store.recordBlockedRequest` and tab updates whenever `tabsByWebContentsId.get(details.webContentsId)` is `undefined` (true for Service Workers).
- **Fix:** Record `store.recordBlockedRequest` even when `tab` is `undefined`, and attribute tab counts to open tab(s) matching `initiatorOrigin || referrer`.

### `BUG-P004` (S1) — Electron and app tokens exposed in `User-Agent`, plus `navigator.languages` / `Accept-Language` mismatch
- **Steps to Reproduce:** Inspect request headers and `navigator` properties on `/matrix`.
- **Expected:** Standard Chromium `User-Agent` matching `navigator.userAgentData` without `dino-browser/1.0.6` or `Electron/45.5.0`.
- **Actual:** Sent `"... dino-browser/1.0.6 Chrome/156.0.8078.109 Electron/45.5.0 Safari/537.36"` while `uaData.brands` omitted Electron; `navigator.languages` exposed `["en-US","en-IN","hi"]` vs HTTP `Accept-Language: en-US`.
- **Evidence:** `part1-audit.js` `matrix.firstPartyHeaders` & `navInfo`.
- **Root Cause:** Default Electron `app.userAgentFallback` includes app name and Electron version.
- **Fix (in Part 1 for UA; further CH/language policy in Part 3 P0c):** Strip app and `Electron/...` tokens cleanly on `app.userAgentFallback` and active sessions at startup.

### `BUG-P005` (S1 — Claim Accuracy / Security Cleanup) — Undisclosed GitHub updater outbound endpoint & inaccurate `PRIVACY.md` claims + missing `clearAuthCache()`
- **Steps to Reproduce:** Capture 18s packaged net-log (`part1-packaged-18s-netlog.json`) and test `chrome.webRequest` in `part1-probe4-ext.js`.
- **Expected:** Every outbound endpoint and actual mechanism matches `PRIVACY.md`.
- **Actual:** Packaged app connects to `github.com` and `release-assets.githubusercontent.com` at 15s (not mentioned in `PRIVACY.md`); `PRIVACY.md:10` says "before a typed URL is opened" though links/redirects are cleaned; `PRIVACY.md:37` describes `chrome.webRequest` precedence though `chrome.webRequest` is unsupported/no-op in Electron; `disableExtensionSupport` omits `clearAuthCache()`.
- **Evidence:** `task-904` packaged net-log (`github.com`, `release-assets.githubusercontent.com`), `part1-audit.js` `trackingParams`, `part1-probe4-ext.js`, `main.js:1747`.
- **Fix:** Update `PRIVACY.md` honestly now (and again after Part 3), and add `await extensionSession.clearAuthCache()` to `disableExtensionSupport`.

---

## Outbound Connection Table (Verified via Clean-Profile Net-Log)

| Destination Host | Initiator | Trigger & Timing | Purpose | Documented / Control Plan |
|---|---|---|---|---|
| `github.com` | `electron-updater` | Packaged builds only: 15s after launch & every 6h | Check `releases.atom` / `latest` / `latest.yml` for app updates | Document in `PRIVACY.md`; add auto-update opt-out setting in Part 3 |
| `release-assets.githubusercontent.com` | `electron-updater` | Packaged builds only when update exists or `latest.yml` redirects | Download signed SHA-512 release metadata / installer | Document in `PRIVACY.md` alongside GitHub Releases |
| Selected search engine (`google.com` / `bing.com` / `duckduckgo.com`) | Address bar navigation | Only on explicit user search / empty-tab Home | Web search queries | Documented in `PRIVACY.md` |

---

## Part 1 Post-Fix Verification

All 5 Part 1 bugs (`BUG-P001`–`BUG-P005`) were fixed before starting Part 3:

- **BUG-P001 (`shields.js`, `main.js`):** Updated `webRequest.onBeforeRequest` to `{ urls: ['<all_urls>'] }` covering `http:`, `https:`, `ws:`, and `wss:`. Verified `ws: "blocked"` and `wsHits: []` in `test/privacy/part1-audit.js` + `shields.test.js`.
- **BUG-P002 (`main.js`):** Added `canUseHttpFallback` to `sendState()`, expanded fallback eligibility to `-102` and `-107` (keeping `-200..-299` cert errors fail-closed), and respected `tab.markNextNavigationInsecure` / `tab.insecureFallbackHost` in `onBeforeRequest`. Verified `"Open over HTTP (not secure)"` renders and `openHttpFallback()` loads `http://...` in `part1-audit.js` and `part1-probe2.js`.
- **BUG-P003 (`main.js`):** Attributed Service Worker blocked requests (`webContentsId === undefined`) by origin (`findTabByOrigin`) and always recorded `store.recordBlockedRequest()`. Verified `beforeEx.badge: "2"` and `shieldsStats.ads: 2` in `part1-probe3.js`.
- **BUG-P004 (`shields.js`, `main.js`):** Added `sanitizeUserAgentString()` stripping `dino-browser/...` and `Electron/...` from `app.userAgentFallback` and active sessions. Verified both HTTP `User-Agent` and `navigator.userAgent` match `Chrome/156.0.8078.109` with no Electron/app tokens.
- **BUG-P005 (`PRIVACY.md`, `main.js`):** Disclosed `github.com` / `release-assets.githubusercontent.com` update checks, clarified URL cleaning scope and `session.webRequest` behavior, and added `clearAuthCache()` in `disableExtensionSupport`.
- **Unit & Fuzz Tests (`npm test`):** `43` passed, `0` failed, `0` skipped; `npm run lint`: `0` errors (`145` warnings).
