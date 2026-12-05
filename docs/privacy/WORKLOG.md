# Dino Browser Privacy Audit & Feature Worklog

## Setup & Baseline

- **Audit checkout path:** `C:\Users\SHUBHAM\.gemini\antigravity\scratch\dino-privacy` (fresh clone outside OneDrive; branch `privacy/audit-and-features` created from local `dino-bugs` `main` `34ba93a` with `origin` pointed at `https://github.com/shubh26000/dino-browser.git`).
- **Electron / Chromium / Node:** Electron `45.5.0` (bundled Node `24.22.3`, Chromium `156.0.8078.109`), host Node `v26.13.0`, Windows 11 `10.0.26300`.
- **Assumptions Recorded:**
  1. Every Electron run uses a throwaway `--user-data-dir` and test-only flags (`--host-resolver-rules`, local TLS cert fixtures) so the owner's real profile (`%APPDATA%\dino-browser`) is never touched.
  2. No changes are pushed to GitHub (`origin`) in this pass.
  3. All claims in `PRIVACY.md`, `README.md`, `MANUAL_QA.md`, and in-app UI are treated as unverified until reproduced on both dev and packaged builds against local fixture servers and net-log captures.

## Part 1 Summary (Audit & Critical Privacy Fixes)

- Completed Part 1.1 inventory (`docs/privacy/claims.md`) and Part 1.2 live Electron 45 audit (`test/privacy/part1-audit.js`, `part1-probe2.js`, `part1-probe3.js`, `part1-probe4-ext.js`) plus 18s packaged net-log capture (`docs/privacy/logs/part1-packaged-18s-netlog.json`).
- Found & fixed 5 confirmed bugs (`BUG-P001`–`BUG-P005`):
  - `BUG-P001` (`S1`): WebSocket `ws://`/`wss://` tracker bypass (`<all_urls>` filter + `ws:`/`wss:` handling).
  - `BUG-P002` (`S1`): Broken HTTPS-first `"Open over HTTP (not secure)"` fallback button (`sendState()`) and infinite re-upgrade loop (`onBeforeRequest`).
  - `BUG-P003` (`S1`): Service Worker blocked requests omitted from per-tab & global counters (`findTabByOrigin` + unconditional stats recording).
  - `BUG-P004` (`S1`): `User-Agent` exposed `dino-browser/1.0.6` and `Electron/45.5.0` (`sanitizeUserAgentString()` on `app.userAgentFallback` and sessions).
  - `BUG-P005` (`S1`): Undisclosed `github.com`/`release-assets.githubusercontent.com` `autoUpdater` calls and inaccurate `chrome.webRequest`/typed-URL claims in `PRIVACY.md`; added `clearAuthCache()` to `disableExtensionSupport`.
- Post-fix verification: `npm test` (`43/43` pass), `npm run lint` (`0` errors), `part1-audit.js`, `part1-probe2.js`, and `part1-probe3.js` all exited `0`.

## Part 2 & Part 3 P0 Summary (Brave Gap Analysis, License Audit & Foundation)

- **Part 2 (`docs/privacy/FEATURE_GAP.md`, `THIRD_PARTY.md`, `DECISIONS_NEEDED.md`):** Benchmarked Brave's documented Shields architecture against Dino Browser and verified licenses (`@ghostery/adblocker` MPL-2.0, `tldts` MIT, `URLhaus` CC0, `StevenBlack` MIT, `brave/adblock-lists` MPL-2.0 vs copyleft GPL-3.0/CC BY-SA 3.0 `EasyList`/`EasyPrivacy`/`uAssets`).
- **Part 3 P0 Implemented (`privacy/`):**
  - `privacy/policy-store.js` + `browser-store.js`: Encrypted per-site override + mode (`standard` / `aggressive` / `off`), WebRTC IP policy, Secure DNS (DoH), prefetch blocking, locale alignment, and auto-update opt-out settings (`siteOverride > globalDefault > modeDefault`).
  - `privacy/filter-engine.js`: `@ghostery/adblocker` (`MPL-2.0`) + `tldts` (`MIT`, `allowPrivateDomains: true`) with serialized disk caching (~`1.14 ms` cache load, ~`0.004 ms` avg match), resource-type awareness, PSL `$third-party` detection, and generic/shadow-DOM cosmetic selectors (`privacy/lists/starter-rules.txt`).
  - `privacy/request-pipeline.js`: Single `session.webRequest` pipeline attached to `defaultSession` and active browser partition(s) covering `onBeforeRequest`, `onBeforeSendHeaders`, `onHeadersReceived`, and `onCompleted` with fail-open `try/catch` guards.
  - `privacy/cosmetic-preload.js`: Minimal sandboxed session preload registered via `session.registerPreloadScript` (`type: 'frame'`) applying `Accept-Language`/`navigator.languages` alignment before `<head>` scripts and cosmetic CSS + `MutationObserver` + Shadow DOM hiding with zero exposed Node/Electron APIs.
  - WebRTC IP handling (`default_public_interface_only` default, `disable_non_proxied_udp` verified -> `0` ICE candidates), `--disable-features=NetworkPrediction` + prefetch cancellation, and `app.configureHostResolver` Secure DNS (`automatic`/`cloudflare`/`quad9`/`custom`/`off`), exposed in Settings → **Shields** & **Privacy and security** and Shields toolbar menu.
- **Verification after final P0 edit:**
  - `npm test`: `47/47` pass (`0` fail, `0` skipped); `npm run check:theme-contrast`: `61/61` pass; `npm run lint`: `0` errors.
  - `node test/privacy/p0-e2e.js` & `--packaged`: both exited `0` (`P0_E2E_PASS`).

## Part 3 P1 Summary (Core Brave-Class Protections)

- **Owner Policy Confirmed (`docs/privacy/DECISIONS_NEEDED.md`):**
  - Bundled filter/scriptlet lists strictly permissive (`MIT`/`CC0-1.0`); copyleft lists (`EasyList`, `EasyPrivacy`, `EasyList Cookie Notices`) are opt-in runtime downloads.
  - Remote filter list updates default **OFF** (`listUpdatesEnabled: false`).
  - YouTube ad blocking defaults **ON in Standard mode** (`youtubeAdBlocking: true`, toggleable per-site & globally — scheduled for P2).
  - Malware protection offline via `URLhaus` (`CC0`); no Safe Browsing API calls; temporary storage kept default; Tor window documented out-of-scope.
- **P1 Implemented:**
  - Third-party storage partitioning verified active at runtime in Electron `45.5.0` / Chromium `156` across isolated origins (`site-a.example` vs `site-b.example` third-party `localStorage` isolation).
  - Third-party `Cookie` / `Set-Cookie` header blocking (`block_third_party` default, `block_all`, `allow`) with narrow opt-in SSO origin exemptions when per-site social login is explicitly enabled.
  - **Forget this site when I close it** (`forgetSitesOnClose` / per-site `forgetOnClose`): 2s grace-period cleanup calling `clearStorageData` across storages and eTLD+1 cookies on last-tab close/leave and `before-quit`.
  - Strict / Aggressive HTTPS subresource upgrade (`onBeforeRequest` + `Content-Security-Policy: upgrade-insecure-requests;` on HTTPS frames so active `<script src="http://...">` upgrades cleanly instead of silent mixed-content breakage).
  - Bounce-tracking debouncing (`google.com/url`, `l.facebook.com`, `out.reddit.com`, `youtube.com/redirect`, `links.duckduckgo.com`, etc.), De-AMP (`cdn.ampproject.org`, `google.com/amp/s/...`), and expanded query param stripping (`privacy/bounce-amp.js`) with per-tab redirect loop guards.
  - Global Privacy Control (`Sec-GPC: 1` + main-world `navigator.globalPrivacyControl = true`), optional `DNT: 1`, and cross-origin `Referer` trimming (`trim_cross_origin` -> `origin/`, strip on HTTPS->HTTP downgrade; `strict` strip).
  - Per-site CSP Script Blocking (`blockScripts` -> `script-src 'none'; worker-src 'none';` on `mainFrame` & `subFrame`).
  - Social widgets (`privacy/lists/social-widgets.txt` port-normalized matching) & Cookie Consent Banners (`privacy/lists/cookie-notices.txt`) with per-site toggles and Shields UI controls.
  - Offline-by-default Filter Lists Manager (`privacy/lists-manager.js`) supporting `ETag`/`If-Modified-Since` 304, atomic swaps, SHA-256 verification, last-known-good preservation, custom mirror URL, and validated custom ABP rules.
  - Also fixed `browser:new-tab` IPC handler in `main.js` returning `undefined` instead of the created tab ID.
- **Verification after final P1 edit:**
  - `npm test`: `51/51` pass (`0` fail, `0` skipped); `npm run lint`: `0` errors; `npm run check:theme-contrast`: `61/61` pass.
  - `node test/privacy/p1-e2e.js` (dev) & `--packaged`: both exited `0` (`PASS P1 E2E`).
  - `node test/e2e/phase6-a11y-compat.js`: `0` axe-core violations across 8 internal pages, `0` horizontal overflow at 720px.

## Part 3 P2 Summary (YouTube Ad Blocking, Farbling, Offline URLhaus Malware Guard, Autoplay)

- **P2 Implemented:**
  - **YouTube Ad Blocking (`privacy/youtube-shields.js`, `privacy/lists/youtube-rules.txt`, `privacy/cosmetic-preload.js`):** MIT in-house network & cosmetic rules scoped to YouTube (`youtube.com`, `youtu.be`, `youtube-nocookie.com`) plus synchronous pre-head main-world scriptlet pruning `adPlacements`, `playerAds`, `adSlots`, `adBreakHeartbeatParams`, and promoted feed renderers on `ytInitialPlayerResponse`, `ytInitialData`, `JSON.parse`, and `Response.prototype.json`, plus in-player mute/fast-forward/skip fallback and enforcement overlay hiding (ON by default in Standard mode; toggleable per-site & globally).
  - **Fingerprinting Protection v1 "Farbling" (`privacy/farbling.js`, `privacy/cosmetic-preload.js`):** Ephemeral per-session CSPRNG secret (`SESSION_FARBLE_SECRET`) combined with HMAC-SHA256 `(siteKey)` seed so Canvas (`getImageData`, `toDataURL`, `toBlob`), WebGL (`readPixels` + `UNMASKED_*` normalization in Strict), Audio (`getChannelData`, `AnalyserNode`), `Navigator` (`hardwareConcurrency`, `deviceMemory`, `plugins`/`mimeTypes` in Strict), `Screen` rounding in Strict, and `measureText` in Strict are deterministic across reloads on an origin while differing across origins and sessions. Clearly labelled partial JS-level mitigation, not Tor-level anonymity.
  - **Offline URLhaus Malware Protection (`privacy/malware-guard.js`, `privacy/lists/urlhaus-hosts.txt`):** Local host matching (supporting both ABP `||host^` and `/etc/hosts` syntax from bundled starter rules + opt-in cached `urlhaus_online` feed) at Step 1 of `request-pipeline.js` before any remote connection, rendering a dedicated `"Dangerous site blocked locally"` interstitial with explicit `"Proceed anyway (not recommended)"` bypass (`ERR_DINO_LOCAL_MALWARE_BLOCK`; handled `-20 ERR_BLOCKED_BY_CLIENT` & `did-start-loading` ordering cleanly).
  - **Autoplay Blocking & Quiet Permissions:** Per-tab `WebContentsView` `webPreferences.autoplayPolicy: 'document-user-activation-required'` (Electron 45 enum verified in `electron.d.ts` because Chromium `--autoplay-policy=document-user-gesture-required` CLI switch exits with `-36861`) plus quiet tracking of denied site permissions in Shields menu.
- **Verification after final P2 edit:**
  - `npm test`: `55/55` pass (`0` fail, `0` skipped); `npm run lint`: `0` errors; `npm run check:theme-contrast`: `61/61` pass.
  - `node test/privacy/p2-e2e.js` (dev): exited `0` (`PASS P2 E2E`).

## Next Step
- Address latest owner UI/UX & bug requests: Brave-style intuitive interactive Shields popover panel, fix address-bar unresponsive bug after opening and closing `+` new tab, launch maximized/full-screen workspace cleanly, combine start-page stats (`Blocked`, `Bandwidth saved (est.)`, `Time saved (est.)`) under one clean frosted card, and add site-reactive immersive browser chrome theme colors — then complete Part 3 P3 (Private windows, clear-on-exit & storage viewer, local breakage reporter, `COMPATIBILITY.md`, CI/perf/mutation checks) and Part 4 docs.
