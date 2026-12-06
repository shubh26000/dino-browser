# Decisions Needed: Privacy vs Speed Trade-offs

All zero-privacy-cost optimizations (**F1** debounced passive DPAPI writes & compositor bounds cleanup, **F2** non-blocking cosmetic bootstrap & player-scoped observers, **F3** `webRequest` + `PrivacyFilterEngine` fast-path & policy/host LRU caching) are already active by default with zero privacy or security weakening.

The remaining optimizations involve explicit privacy trade-offs and are therefore implemented as **opt-in Settings (`false` / strict privacy by default)** under **Settings → Privacy and security**. Owner sign-off is needed on whether to keep them opt-in (`false`) or enable any of them by default:

---

## 1. `persistentHttpCache` — Disk HTTP & V8 Script Code Cache (Cookies/SW Wiped)
- **Setting:** `persistentHttpCache` (`"Keep HTTP & script cache across restarts"`)
- **Current Default:** `false` (strict zero-disk-cache `'browser-session'`).
- **How It Works When `true`:** Stores Chromium's HTTP `Cache` and V8 `Code Cache` in `'persist:browser-session'`, while explicitly running `clearStorageData({ storages: ['cookies', 'filesystem', 'indexdb', 'localstorage', 'serviceworkers', 'cachestorage', 'websql'] })` at startup and exit whenever `extensionSupportEnabled` is `false`.
- **Measured Speed Gain:**
  - In `bench-p2-f4.json` (`3m-1080p` + `4k`, `n=8` warm restarts): median `firstFrameMs` dropped from **`1967.5ms`** (`C1` strict default) to **`1180.6ms`** (**`-786.9ms` / `-40.0%`**, `4k` loads **`996–1264ms`**), `canPlay` dropped to **`1172.6ms`**, and main-thread V8 `longTasks` dropped from `1291ms` to `1150ms` (`0` video ads).
  - Importantly, keeping YouTube `sw.js` + cookies *unwiped* (`H4` / Brave `C0` / Chrome `C7`) triggered `5–17s` H1 stalls on `4k`; wiping site storage & Service Workers while keeping HTTP + Code Cache eliminated those stalls completely.
- **Privacy Trade-off:** Persists HTTP cached subresources and cache metadata (`Cache/`, `Code Cache/`) on disk between restarts, which carries standard browser cache-probing / local disk forensic footprint even when cookies and site storage are cleared.
- **Decision Needed:** Keep **`false` by default** (maximum zero-disk privacy) or switch default to **`true`** (HTTP/V8 disk cache only; cookies/SW/storage still cleared on exit)?

---

## 2. `speculativePreconnect` — Chromium `NetworkPrediction` & Asset Suborigin Preconnect
- **Setting:** `speculativePreconnect` (`"Allow network prediction & preconnect"`)
- **Current Default:** `false` (`disable-features=NetworkPrediction` active).
- **How It Works When `true`:** Stops appending `disable-features=NetworkPrediction` (on next launch) and opens `1` preconnect socket each to `https://i.ytimg.com` and `https://www.gstatic.com` on `did-navigate` after YouTube document headers arrive (never on app startup).
- **Measured Speed Gain:**
  - Enabling `NetworkPrediction` + YouTube `preconnect` cut YouTube TTFB by **`-73.2ms`** (`228.8ms -> 155.6ms` in `H8`, approaching Brave's `127–145ms`) and `canPlay` by **`-385.1ms`**, without competing against initial `www.youtube.com` HTML TTFB when deferred to `did-navigate`.
- **Privacy Trade-off:** Allows Chromium's network predictor and navigation-time preconnects to resolve/open sockets slightly before individual asset tags are parsed, trading minimal speculative connection timing metadata.
- **Decision Needed:** Keep **`false` by default** or enable **`true` by default**?

---

## 3. `dnsMode` — Cloudflare Automatic DoH vs OS System DNS
- **Setting:** `dnsMode` (`'automatic'` Cloudflare DoH vs `'off'` OS DNS)
- **Current Default:** `'automatic'` (`dnsProvider: 'cloudflare'`).
- **Measured Speed Gain:**
  - NetLog showed `cloudflare-dns.com` DoH lookups taking `46–152ms` and `-105 ERR_NAME_NOT_RESOLVED` failures on `rr*googlevideo.com` CDN hosts. Switching to `'off'` (OS DNS) shaved **`-25.6ms` median TTFB** (`228.8ms -> 203.2ms`), with negligible standalone `firstFrame` impact (`2054.6ms` vs `2052.0ms`).
- **Privacy Trade-off:** `'off'` sends plaintext/OS DNS queries to the ISP/router DNS resolver instead of encrypting over HTTPS to Cloudflare.
- **Recommendation / Decision Needed:** Keep **`'automatic'` (DoH)** by default (small `~26ms` TTFB cost is outweighed by encrypted DNS privacy; users on slow DoH networks can already switch in Settings).
