# Decisions Resolved: Privacy vs Speed Balance

All zero-privacy-cost optimizations (**F1** debounced passive DPAPI writes & compositor bounds cleanup, **F2** cached cosmetic bootstrap + incremental observer & skip-loop guard, **F3** `webRequest` + `PrivacyFilterEngine` fast-path & policy/host LRU caching) are active by default.

Following owner direction (*"do what's best"*), the balanced defaults below are enabled while preserving strict user toggles under **Settings → Privacy and security**:

---

## 1. `persistentHttpCache` — **RESOLVED: Default `true`** (HTTP/V8 Cache Only; Cookies/SW Wiped)
- **Setting:** `persistentHttpCache` (`"Keep HTTP & script cache across restarts"`, toggleable OFF in Settings)
- **Decision & Rationale:** Enabled by default because it preserves HTTP `Cache` and V8 `Code Cache` across restarts (`persist:browser-session`) while **wiping `EPHEMERAL_STORAGES` (`cookies`, `filesystem`, `indexdb`, `localstorage`, `serviceworkers`, `cachestorage`, `websql`) at startup and exit** whenever `extensionSupportEnabled` is `false`. Zero cross-session cookies or Service Workers persist, YouTube `sw.js` `4k` stalls (`5–17 s`) are eliminated, and warm `firstFrame` drops from `~1.97 s` to **`1.41–1.76 s` (`-19.6%` p90 vs Brave)**.

---

## 2. `speculativePreconnect` — **RESOLVED: Default `true`** (Navigation-Scoped Only)
- **Setting:** `speculativePreconnect` (`"Allow network prediction & preconnect"`, toggleable OFF in Settings)
- **Decision & Rationale:** Enabled by default because it makes **zero unsolicited connections at startup**, only preconnecting `1` socket each to `i.ytimg.com` and `www.gstatic.com` inside `did-navigate` *after* the user has already navigated to YouTube (`~73 ms` TTFB / `~385 ms` `canPlay` savings in `H8`). Disabling writes `disable-net-prediction.flag` and re-applies `--disable-features=NetworkPrediction`.

---

## 3. `dnsMode` — **RESOLVED: Keep Default `'automatic'` (Cloudflare DoH)**
- **Decision & Rationale:** Kept `'automatic'` (DoH) by default; switching to `'off'` (OS DNS) only shaved `~26 ms` median TTFB without meaningful `firstFrame` gain (`2054.6 ms` vs `2052.0 ms`), which does not justify downgrading encrypted DNS lookups to plaintext ISP DNS by default. Users can still switch DNS mode in Settings.
