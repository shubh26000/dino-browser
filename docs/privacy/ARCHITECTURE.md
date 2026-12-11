# Dino Browser Privacy Architecture

## 1. Request Pipeline (`privacy/request-pipeline.js`)

Electron's `session.webRequest` allows **one listener per event per session**. Dino Browser attaches a single shared pipeline (`attachSessionPipeline`) to:
- `session.defaultSession`
- Active browser partition (`browser-session`, or `persist:browser-session` when extensions are explicitly enabled)
- Each Private Window's ephemeral memory partition (`private-window-<uuid>`)

Every HTTP, HTTPS, `ws:`, and `wss:` request flows through fixed-order pure decision functions:

1. **`onBeforeRequest` (`runBeforeRequestSteps`):**
   - **Step 1 — Local URLhaus Malware Guard (`privacy/malware-guard.js`):** Matches hostname/parent labels against bundled `CC0` starter hosts (`privacy/lists/urlhaus-hosts.txt`) and optional downloaded `urlhaus_online` feed before any connection occurs. On `mainFrame`, cancels (`-20` handled explicitly) and presents an explicit local warning interstitial with a session-only bypass.
   - **Step 2 — Main-Frame Redirect Protections (`privacy/bounce-amp.js` & `shields.js`):**
     - Expanded query parameter stripping (`utm_*`, `fbclid`, `gclid`, `mc_eid`, etc.)
     - Bounce-tracking debouncing (`google.com/url`, `l.facebook.com/l.php`, `out.reddit.com`, `youtube.com/redirect`, `links.duckduckgo.com`, etc.)
     - De-AMP rewriting (`*.cdn.ampproject.org`, `www.google.*/amp/s/...`)
     - HTTPS-first main-frame upgrade (loop-guarded via per-tab `seenRedirectUrls` and `markNextNavigationInsecure`)
   - **Step 3 — Unified `@ghostery/adblocker` + `tldts` Engine (`privacy/filter-engine.js`):**
     - PSL-aware (`allowPrivateDomains: true` so multi-tenant hosts like `*.github.io` are treated as separate sites)
     - Port-normalized matching (`||accounts.google.com/gsi/`) across starter rules, social widget providers (respecting per-site SSO exemptions), YouTube rules (scoped to YouTube when enabled), validated custom rules, and optional downloaded lists
   - **Step 4 — Aggressive / Strict Subresource HTTPS Upgrade:** Upgrades remaining unblocked `http:` subresources (`script`, `stylesheet`, `image`, `font`, `media`, `xhr`, `subFrame`, `object`) with per-tab loop prevention.
2. **`onBeforeSendHeaders` (`runBeforeSendHeadersSteps`):**
   - Cancels speculative prefetch (`Sec-Purpose: prefetch/prerender`, `Purpose: prefetch`, `X-Moz: prefetch`)
   - Strips Electron/app branding from `User-Agent`
   - Aligns `Accept-Language` to primary locale
   - Strips `Cookie` headers for third-party requests (default `block_third_party`, or `block_all`), with narrow opt-in SSO exceptions when the user explicitly enables Google/Facebook/Twitter/LinkedIn login on a site
   - Injects `Sec-GPC: 1` (and `DNT: 1` if enabled)
   - Applies `Referer` trimming (`trim_cross_origin` trims to `origin/` and strips on HTTPS→HTTP downgrade; `strict` strips cross-origin)
3. **`onHeadersReceived` (`runHeadersReceivedSteps`):**
   - Strips `Set-Cookie` headers on blocked third-party / all-cookie responses
   - Adds `Content-Security-Policy: upgrade-insecure-requests;` on HTTPS frames when Strict/Aggressive HTTPS subresource upgrades are enabled
   - Adds `Content-Security-Policy: script-src 'none'; worker-src 'none';` when per-site or global **Block scripts** is active

## 2. Isolated Session Preload (`privacy/cosmetic-preload.js`)

Registered on active browser sessions via `session.registerPreloadScript({ id: 'dino-privacy-cosmetic-preload', type: 'frame' })` with `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`:
- Fetches per-frame policy synchronously via `ipcRenderer.sendSync('privacy:frame-bootstrap', url)` so pre-paint styles and main-world scripts run **before** any page `<script>`.
- Exposes **zero** Electron/Node APIs to the web page.
- Uses `contextBridge.executeInMainWorld({ func, args })` for:
  - `Navigator.prototype.languages`, `globalPrivacyControl`, and `doNotTrack`
  - **Partial JS Farbling** (`installFarblingInPage`): deterministic per-`(siteKey, SESSION_FARBLE_SECRET)` HMAC seed (Private Windows generate an isolated per-window `farbleSecret`) covering Canvas (`getImageData`, `toDataURL`, `toBlob`), WebGL (`readPixels`, `getParameter` in Strict), Audio (`getChannelData`, `AnalyserNode`), `Navigator` caps (`hardwareConcurrency`, `deviceMemory`, `plugins`/`mimeTypes` in Strict), and `Screen`/`measureText` in Strict
  - **Best-Effort YouTube Shields** (`installYouTubeShieldsInPage`): scoped to YouTube hosts when `youtubeAdBlocking` is enabled. Prunes ad payloads from `ytInitialPlayerResponse`, `ytInitialData`, `JSON.parse`, and `Response.prototype.json`. The player observer uses YouTube’s visible Skip Ad control and leaves the timeline, playback speed, mute state, and playback dialogs under YouTube’s control.
- Injects initial cosmetic CSS via `webFrame.insertCSS` and dynamically observes DOM & open `shadowRoot`s (`MutationObserver`).

## 3. UI Overlays, Storage & Persistence

- **Interactive Shields Popover (`shields-panel.html` / `shields-panel.js`):** A sandboxed child window above the opening window's active page. The main process derives the tab and settings from the panel's parent. Private site overrides live in the private controller and feed both its request pipeline and frame-preload policy.
- **Browser Store (`browser-store.js`):** All settings, site overrides, history, bookmarks, downloads, and local counters persist encrypted at rest with Windows DPAPI (`safeStorage`, fail-closed).
- **Private Windows (`privacy/private-window.js`):** Separate in-memory Chromium session partition per Private Window; zero history or last-session writes; storage/cache cleared when closed.
- **Forget Site on Close & Clear on Exit:** Clearing triggers `session.clearStorageData` + domain cookie removal (~2s grace delay on last tab leave/close, and synchronously flushed on `before-quit`).
- **Out of Scope:** **Tor windows** are intentionally excluded because Electron does not ship or isolate a Tor daemon/SOCKS circuit router.
