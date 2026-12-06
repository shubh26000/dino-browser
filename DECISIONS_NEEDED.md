# Performance vs Privacy Decisions Needed

All zero-privacy-cost optimizations (`F1` debounced history persistence & bounds relayout removal, `F2` async cosmetic bootstrap & scoped observers, `F3` fast-path `webRequest` & policy/host LRU caching) are enabled by default and pass all security/privacy tests.

Three remaining performance levers carry measurable privacy trade-offs. Per project rules, all three remain at their strict defaults (**OFF** / **Automatic DoH**) until you approve enabling any of them by default.

---

## 1. Keep HTTP & V8 Script Cache on Disk (`persistentHttpCache`)
- **Current Default:** `false` (strict zero-disk-footprint in-memory `browser-session`).
- **Measured Impact (YouTube warm cache across restarts):**
  - `bench-p2-f4.json` (`n=8`): `firstFrame` **`1967.5ms` -> `1180.6ms` (`-786.9ms` / `-40.0%`)**, `canPlay` **`1931.2ms` -> `1172.6ms`**, `longTasks` **`1291ms` -> `1150ms`**, `4k` loads **`996–1264ms`**.
  - `bench-p2-f5.json` (`n=8`): `firstFrame` **`1781.7ms` -> `1579.8ms` (`-201.9ms`)**, `longTasks` **`1290ms` -> `1183.5ms`**.
  - Matches Brave's warm speed (`1496–2321ms`) while avoiding Brave's `4k` `5.2–18.0s` stalls.
- **How Cookies/Tracking Are Protected Even When ON:**
  - Dino explicitly runs `clearStorageData({ storages: ['cookies', 'filesystem', 'indexdb', 'localstorage', 'serviceworkers', 'cachestorage', 'websql'] })` on startup and `before-quit` (unless unpacked extensions are enabled). Neither cookies nor YouTube's `sw.js` Service Worker survive restarts.
- **Remaining Privacy Cost:**
  - Chromium HTTP `Cache/` and `Code Cache/` files exist on disk until cleared (`Clear cached files on exit` or `Clear browsing data`), exposing standard disk-cache presence / cache-timing side-channel surface if local disk is inspected or queried cross-site (though partitioned by Network Isolation Key in Chromium).
- **Recommendation:** **Enable `persistentHttpCache: true` by default** while preserving ephemeral cookies/ServiceWorkers/DOM storage (`clearStorageData` on startup & quit), keeping `Clear cached files on exit` one click away in Settings.

---

## 2. Allow Network Prediction & Navigation Preconnect (`speculativePreconnect`)
- **Current Default:** `false` (`--disable-features=NetworkPrediction`, zero preconnects).
- **Measured Impact:**
  - `bench-p1-ab-warm.json` (`H8`): `ttfb` **`228.8ms` -> `155.6ms` (`-73.2ms`)**, `canPlay` **`1943.3ms` -> `1558.2ms` (`-385.1ms`)**.
  - `bench-p2-f5.json` (`C1_SPEED` = `F4+F5`): `firstFrame` **`1533.7ms`** (`-46ms` over `C1_CACHE`).
- **Privacy Cost:**
  - Removes `--disable-features=NetworkPrediction` (uses local non-sensitive `perf-net-prediction.flag`) and triggers `preconnect` (`1` socket each) to `i.ytimg.com` and `www.gstatic.com` after `did-navigate` begins for a user-initiated YouTube load. No requests fire at startup or before user navigation, though DNS/TLS sockets open slightly earlier for assets on the active page.
- **Recommendation:** Keep **OFF by default** for maximum strictness, or enable **ON** (`true`) if you want TTFB parity with Brave (`~130–155ms`).

---

## 3. Secure DNS Mode Default (`dnsMode`: `'automatic'` Cloudflare DoH vs `'off'` System DNS)
- **Current Default:** `'automatic'` (`cloudflare-dns.com`).
- **Measured Impact (`bench-p1-ab-warm.json` + NetLog):**
  - System DNS (`'off'`) lowered median YouTube TTFB by **`-25.6ms`** (`228.8ms -> 203.2ms`), with negligible standalone `firstFrame` change (`2054.6ms` vs `2052.0ms`).
  - NetLog showed `cloudflare-dns.com` DNS jobs taking `46–152ms` and sporadic `-105 ERR_NAME_NOT_RESOLVED` failures on `googlevideo.com` CDN shards during Cloudflare DoH automatic resolution.
- **Privacy Cost:**
  - Switching default to `'off'` stops encrypting DNS queries via Cloudflare DoH, sending plaintext/ISP-configured DNS lookups instead.
- **Recommendation:** Keep `'automatic'` Cloudflare DoH by default (`privacy first`), and document `'off'` in Settings for networks where Cloudflare DoH adds latency.
