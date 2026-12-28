# Dino Browser Privacy Policy & Technical Disclosures

This page covers Dino Browser for Windows, Linux and the update behavior of the [macOS preview for Apple Silicon](https://github.com/shubh26000/dino-browser/blob/macos-v2.0.6-preview/PRIVACY.md). See the [Android privacy policy](android/PRIVACY.md) for the mobile app.

The Linux preview stores its encrypted library using Electron safeStorage and a desktop keyring. Dino refuses to open the library with the basic text fallback. Starting with Linux 2.0.9, Dino checks GitHub after 15 seconds and hourly by default. It queries `api.github.com` and downloads matching preview packages from `github.com` and `release-assets.githubusercontent.com`. GitHub sees your IP address and a Dino Linux user agent. Dino checks the installed version locally and sends no browsing data with these requests. Turn off **Check for updates automatically** under **Settings → Privacy and security** to stop scheduled checks. Filter lists have separate controls.

The Microsoft Store edition uses a separate local profile. Microsoft Store handles its application updates. On Windows, only the standalone installer uses the GitHub updater.

**Mac preview updates** · Starting with 2.0.6, the Apple Silicon preview checks GitHub at startup and hourly by default. It downloads newer Mac previews for manual installation. GitHub receives your IP address when Dino contacts api.github.com, raw.githubusercontent.com (fallback metadata), github.com and release-assets.githubusercontent.com. Disable automatic app update checks in Settings → Privacy and security. See the [Mac preview privacy notes](https://github.com/shubh26000/dino-browser/blob/macos-v2.0.6-preview/PRIVACY.md).

---

## 1. Complete Outbound Endpoint Table

Dino Browser performs **no background telemetry, analytics, or crash-report uploads**. Network connections initiated by the browser itself (outside pages you visit or unpacked extensions you install) are strictly limited to the table below:

| Feature / Trigger | Remote Endpoint(s) | Default State | Data Exposed & User Control |
|---|---|---|---|
| **App Auto-Updater** (standalone Windows installer only) | `github.com`, `release-assets.githubusercontent.com` | **ON** (15s after startup, then every 1 hour) | Checks GitHub Releases metadata (`Dino Browser` version & IP address visible to GitHub), downloads updates in the background, and auto-installs on restart or exit. Can be turned **OFF** in Settings → Privacy and security → **Check for updates automatically**. |
| **Secure DNS (DoH)** | `cloudflare-dns.com` (default) or `dns.quad9.net` or user custom HTTPS URL | **Automatic** (opportunistic DoH via `app.configureHostResolver`) | DNS hostname queries encrypted over HTTPS; your IP & queried hostnames are visible to the selected DoH provider. Set **Secure DNS (DoH)** to **Off** or **Custom** in Settings → Privacy and security. |
| **Speculative Network Prediction & Preconnect** (`speculativePreconnect`) | `i.ytimg.com`, `www.gstatic.com` (after YouTube navigation headers arrive) & Chromium `NetworkPrediction` | **ON by default** (navigation-scoped preconnect) | Zero unsolicited startup connections. Opens `1` socket each to `i.ytimg.com` and `www.gstatic.com` only after `did-navigate` headers arrive for a YouTube URL, and enables Chromium `NetworkPrediction` (`~73 ms` TTFB / `~385 ms` `canPlay` savings). Turn **OFF** in Settings → Privacy and security (**Allow network prediction & preconnect**) to disable. |
| **Address-Bar / Start-Page Search** | `google.com`, `bing.com`, or `duckduckgo.com` | Only when you submit a search | Typed search query + IP sent only on submit. **Search suggestions are never fetched** as you type. |
| **Optional Remote Filter Lists** (`EasyList`, `EasyPrivacy`, `EasyList Cookie Notices`, `URLhaus`) | `easylist.to`, `secure.fanboy.co.nz`, or your configured HTTPS mirror (required for URLhaus refreshes) | **OFF by default** | Zero requests unless you opt in under `Shields` → **Filter lists and updates**. When enabled/updated manually, list hosts see your IP address; SHA-256 verification and `ETag` conditional fetches are supported, along with a custom HTTPS mirror URL. |

---

## 2. Protections Active & Verified

- **Unified Single-Pipeline Blocking (`HTTP`, `HTTPS`, `ws:`, `wss:`, Service Workers):**
  - Powered by `@ghostery/adblocker` (`MPL-2.0`) and `tldts` (`MIT`, Public Suffix List with private domains such as `*.github.io` treated as distinct sites) plus bundled permissive starter, social widget, cookie-notice, and YouTube MIT rules (`privacy/lists/`).
  - Supports ABP/uBlock filter syntax for custom rules (`Shields` → **Custom Adblock filter rules**) and serialized disk caching.
- **Cosmetic Element Hiding:**
  - Pre-paint CSS injection (`webFrame.insertCSS`) + DOM and open `shadowRoot` `MutationObserver` hiding inside a sandboxed session preload with zero Node or Electron APIs exposed to web pages.
- **Cross-Site Cookie & Storage Protections:**
  - Third-party `Cookie` and `Set-Cookie` headers are stripped by default (`Block third-party cookies`; configurable per-site or globally to `Block all` or `Allow`), with scoped SSO exceptions only when you explicitly enable social login (`Allow Google Sign-In`, `Allow Facebook`, `Allow Twitter/X`, `Allow LinkedIn`) for a site.
  - Chromium third-party storage partitioning (`localStorage` isolated across top-level sites) verified active.
  - **Forget this site when I close it** (`forgetOnClose` per-site or `forgetSitesOnClose` global): clears site cookies and storage ~2 seconds after the last tab for that site closes or navigates away, and flushes on exit.
- **HTTPS-First & Subresource Upgrades:**
  - Upgrades `http:` top-level navigations (`Standard`), skipping local development hosts (`localhost`, `127.0.0.1`, `[::1]`). Certificate errors are never silently bypassed; refused TLS connections offer an explicit `"Open over HTTP (not secure)"` fallback button.
  - `Strict` HTTPS level / `Aggressive` Shields mode injects `Content-Security-Policy: upgrade-insecure-requests;` on HTTPS frames and upgrades remaining `http:` subresources in `onBeforeRequest`.
- **Bounce-Tracking, De-AMP & Tracking Query Stripping:**
  - Strips common tracking parameters (`utm_*`, `fbclid`, `gclid`, `dclid`, `msclkid`, `mc_eid`, etc.), bypasses known redirect wrappers (`google.com/url`, `l.facebook.com`, `out.reddit.com`, `youtube.com/redirect`, `links.duckduckgo.com`), and rewrites Google AMP cache/viewer URLs (`*.cdn.ampproject.org`, `google.*/amp/s/...`) to canonical URLs before fetching, with per-tab loop guards.
- **Global Privacy Control (GPC), Do Not Track & Referrer Trimming:**
  - Sends `Sec-GPC: 1` and sets `navigator.globalPrivacyControl = true` by default; optional `DNT: 1` / `navigator.doNotTrack = '1'` is OFF by default.
  - Trims cross-origin `Referer` headers to `origin/` (and strips them completely on HTTPS→HTTP downgrades); `Strict` mode strips cross-origin referrers entirely.
- **Per-Site Script Blocking & Autoplay/Permissions:**
  - Per-site or global **Block scripts** injects `Content-Security-Policy: script-src 'none'; worker-src 'none';` on documents and subframes.
  - Unprompted media playback requires a user gesture (`autoplayPolicy: 'document-user-activation-required'`).
  - A secure top-level page in the active tab can request access to the camera or microphone. **Block** is the default choice. **Allow once** lasts for that page and is reset when it reloads or navigates. Decisions are kept in memory. Background tabs and embedded frames cannot prompt.
  - Notifications, geolocation, MIDI, and clipboard requests are denied. Denied permissions in regular tabs appear in the Shields popover details.
- **Malware host blocking:**
  - Dino ships with an offline [HaGeZi TIF mini snapshot](privacy/shared/NOTICE.md). New installations check hostnames locally. The snapshot changes with the app build and can become outdated. In Shields, use **Import malware host list** to load a trusted local text file. Dino stores a normalized copy of the hostnames in the profile. **Remove imported list** deletes that copy. Checks run locally. An enabled URLhaus cache from an earlier version remains usable offline. Refreshes require a configured HTTPS mirror and either a manual update or opt-in automatic updates. Failed or unusable downloads preserve the previous list. Settings shows the number of unique public hostnames loaded. The three bundled test domains are excluded from that count.
- **Best-Effort YouTube Ad Blocking (ON by default in Standard mode):**
  - Combines MIT network/cosmetic rules, main-world pre-head pruning of player/feed ad objects (`ytInitialPlayerResponse`, `ytInitialData`, `JSON.parse`, `Response.prototype.json`), and an in-player `.ad-showing` skip/mute/accelerate fallback. Toggleable per-site and globally in Shields.
  - *Honest caveat:* YouTube changes anti-adblock and ad delivery mechanisms frequently; blocking is **best-effort**, not guaranteed on every live video forever.
- **Fingerprinting Protection / "Farbling" (Partial Protection):**
  - Deterministic per-`(siteKey, sessionSecret)` HMAC-seeded JavaScript API randomization (`Standard` / `Strict` / `Off`) across Canvas (`getImageData`, `toDataURL`, `toBlob`), WebGL (`readPixels` and `Strict` renderer/vendor normalization), Audio (`getChannelData`, `AnalyserNode`), `Navigator` hardware/plugin clamping, and `Strict` screen/font metrics rounding, plus `Accept-Language`/`navigator.languages` alignment and WebRTC IP handling (`default_public_interface_only` by default; `disable_non_proxied_udp` available).
  - *Honest caveat:* JavaScript API farbling is **partial protection** against browser fingerprinting, not full network or fingerprint anonymity.
- **Local Data Encryption, Temporary Storage & Private Windows:**
  - History, bookmarks, settings, site overrides, and local Shields counters are encrypted at rest with Windows DPAPI or the Linux desktop keyring (`safeStorage`, fail-closed). Passwords are not stored.
  - **In-Memory Swipe Navigation Previews (`swipeShowPreview`, ON by default):** Downscaled page screenshots for back/forward swipe transitions are held **only in RAM** (never written to disk or logs), capped under `50 MB` LRU, skipped on web pages with embedded frames or detected visible or focused password inputs, and purged automatically when a tab closes, a history entry is discarded, browsing data is cleared, a Private Window closes, or the app exits. Turn **OFF** in Settings → Appearance (**Show page preview while swiping**) to use themed placeholder cards only.
  - **HTTP & Script Disk Cache with Ephemeral Site Storage (`persistentHttpCache`, ON by default):** Stores Chromium HTTP responses and compiled V8 bytecode caches on disk (`persist:browser-session`) across restarts while wiping cookies, Service Workers, LocalStorage, IndexedDB, CacheStorage, and FileSystem at startup and exit unless unpacked extension support (`extensionSupportEnabled`) is enabled. Turn **OFF** (**Keep HTTP & script cache across restarts**) or enable **Clear cached files on exit** in Settings → Privacy and security to clear all disk cache (`browser-session`).
  - **Network Prediction & Navigation Preconnect (`speculativePreconnect`, ON by default):** Allows Chromium network prediction and opens `1` preconnect socket each to `i.ytimg.com` and `www.gstatic.com` on `did-navigate` after YouTube headers arrive (zero unsolicited startup connections). Turn **OFF** in Settings → Privacy and security (adds `--disable-features=NetworkPrediction` on restart).
  - **Private Windows (`Ctrl+Shift+N`):** Each window uses a separate in-memory partition and farbling secret. Visited pages are excluded from saved history and session restore. Site-specific Shields changes made in the private popup expire when the window closes. The bookmark star explicitly saves a page to the shared bookmark library.
  - **Local Shields Breakage Reporter:** Saves host-only breakage reports locally (`<userData>/breakage-reports.json`) with zero query parameters/paths and zero network upload.
  - **Start-Page Stats Caveat:** `Bandwidth saved (est.)` (`50 KiB` × blocked count) and `Time saved (est.)` (`100 ms` × blocked count) are heuristic local estimates, not measured byte/time savings.

---

### Sound processing

Sound processing is off by default and requires the site to be allowed. Supported audio remains in its page renderer. Dino does not request microphone access, record media or send audio over the network. When the Sound interface is visible, the renderer can send 24 coarse frequency levels and a quantized peak to the browser UI. Diagnostics copied by the user contain capabilities and routing status, without site addresses or device names.

The regular profile stores exact allowed or excluded origins and any remembered curves in the existing encrypted browser data. **Clear browsing data** removes all saved audio site rules. Private-window rules live in memory for that window. An unsupported source or a detected silent route restores direct playback.

## 3. Out of Scope / Not Implemented

- **Tor Windows / Onion Routing:** Explicitly **not implemented** and out of scope; bundling or managing a Tor daemon and circuit isolation is outside Electron's browser runtime. Private Windows do **not** hide your IP address from websites, your ISP, or DoH/search providers.
- **Native Chrome Safe Browsing Cloud Lookups:** Intentionally excluded to avoid leaking URL prefixes/hashes to third-party servers.
- **Sync Accounts, Cloud Telemetry, & Autofill/Password Manager:** Not implemented; all user data remains local.

## Security tools in this test build

- The offline safety list uses hostname matches including subdomains. The desktop Malware Protection control and Android Shields control these checks. WebView Safe Browsing remains a separate option.
- Page notices check headings, password form destinations and a limited portion of text pasted into websites. These checks run on the device. Dino does not collect submitted passwords or send clipboard contents to a server. The website can still see what you paste into it.
- The security checkup holds up to 20 permission decisions in memory. Private requests are excluded. Android keeps seven days of aggregate block counts separately from browsing history. Clear activity in Security checkup to remove these counts and the permission log.
- Link review decodes selected images locally and does not follow links. Vault stores encrypted text in an isolated local browser profile. Its data stays separate from ordinary browsing data. Export a backup before removing the app. No recovery key is held by Dino.
