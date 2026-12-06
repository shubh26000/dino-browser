# Dino Browser vs Brave / Chrome — Phase 0 YouTube Performance Baseline

Recorded on branch `perf/youtube` (`9ad548e`, before any performance fixes).
All watch-page runs were logged out, interleaved (`C0, C1, ...`), viewport/window `1280x800`, muted audio, on AC power.

## Test Environment
- **Device:** Lenovo Yoga Slim 7i 14 (`Intel Core Ultra 7 155H`, 32 GB RAM)
- **OS:** Windows 10/11 Build `26300` (`26H2`, Home Single Language)
- **GPU:** `Intel(R) Arc(TM) Graphics`, Driver `32.0.101.9175`
- **Power Plan:** Balanced (AC plugged in, `BatteryStatus=2`)
- **Dino (`C1`..`C6`):** Electron `45.5.0` / Chromium `156.0.8078.109` (`partition: 'browser-session'`, UA `Chrome/156.0.8078.109`)
- **Brave (`C0`):** `158.1.100.62` / Chromium `158.0.8127.108` (default Shields)
- **Chrome (`C7`):** `158.0.8127.108` (no blocker, reference only)

---

## 1. Full 8-Scenario Comparison (`C0` Brave vs `C1` Dino, `n=40` per cell)
Source: `docs/perf/raw/bench-p0-c0-c1.json` (`8` scenarios × `5` interleaved runs each: `3m-1080p`, `4k`, `long`, `music`, `live`, `short`, `comments`, `embed`).

| Metric | Brave Cold (`C0`) Med (IQR) [p90] | Dino Cold (`C1`) Med (IQR) [p90] | Gap (`C1 - C0`) | Brave Warm (`C0`) Med (IQR) [p90] | Dino Warm (`C1`) Med (IQR) [p90] | Gap (`C1 - C0`) |
| --- | --- | --- | --- | --- | --- | --- |
| **Document TTFB** | `218.4ms` (`29.0`) | `214.0ms` (`23.6`) | `-4.4ms` (`-2.0%`) | `145.9ms` (`56.7`) | `214.8ms` (`19.7`) | **`+68.9ms` (`+47.2%`)** |
| **DOMContentLoaded** | `1582.0ms` (`1120.9`) | `1297.6ms` (`900.4`) | `-284.4ms` | `1600.5ms` (`630.2`) | `1480.3ms` (`808.8`) | `-120.2ms` |
| **Player Present** | `1581.5ms` (`1120.9`) | `1297.1ms` (`899.3`) | `-284.4ms` | `1599.5ms` (`630.2`) | `1479.3ms` (`808.1`) | `-120.2ms` |
| **loadedmetadata** | `1582.0ms` (`871.4`) | `1297.4ms` (`886.9`) | `-284.6ms` | `1736.1ms` (`1189.5`) | `1584.0ms` (`808.3`) | `-152.1ms` |
| **canplay (`>=3`)** | `2002.2ms` (`1013.4`) [`2750.0`] | `1502.5ms` (`966.0`) [`2391.8`] | `-499.7ms` | `1831.3ms` (`1386.4`) [`13227.9`*] | `1676.4ms` (`892.7`) [`2851.7`] | `-154.9ms`* |
| **first `playing`** | `2100.8ms` (`1056.9`) | `1297.1ms` (`880.5`) | `-803.7ms` | `1613.3ms` (`669.3`) | `1577.3ms` (`807.8`) | `-36.0ms`* |
| **First Rendered Frame (`rVFC`)** | `2173.0ms` (`1110.4`) [`2793.0`] | `1513.5ms` (`1005.7`) [`2396.8`] | `-659.5ms` | `2063.1ms` (`1123.7`) [`13219.7`*] | `1688.6ms` (`1027.6`) [`2858.6`] | `-374.5ms`* |
| **LCP** | `2082.0ms` (`1575.0`) | `2102.0ms` (`1307.0`) | `+20.0ms` | `2272.0ms` (`2560.0`) | `1916.0ms` (`1310.0`) | `-356.0ms` |
| **Total Requests** | `195.5` (`23.8`) | `158.0` (`15.0`) | `-37.5` | **`79.0`** (`24.5`) | **`159.0`** (`18.8`) | **`+80.0` (`2.01x`)** |
| **Total Transfer (`KB`)** | `5770 KB` (`925.5`) | `5805 KB` (`2690`) | `+35 KB` | **`2555.5 KB`** (`3858`) | **`5982.5 KB`** (`2320`) | **`+3427 KB` (`2.34x`)** |
| **Host: `firstParty` / `other`** | `40` / `120` | `26` / `108.5` | — | `33` / **`20`** | `26` / **`109.5`** | **`5.48x` `other` reqs** |
| **Blocked / Failed Reqs** | `2` | `7` | `+5` | `7.5` | `7.5` | `0` |
| **Stalls (`waiting`) / Dur** | `0` / `0ms` | `0` / `0ms` | `0` | `0` / `0ms` | `0` / `0ms` | `0` |
| **Dropped Frames (med)** | `4` (`IQR 4`) | `1` (`IQR 2.3`) | `-3` | `0` (`IQR 3`) | `2` (`IQR 2`) | `+2` |
| **Main-thread Long Tasks (count / total / max)** | `8` / `1546ms` / `562ms` | `7` / `1450.5ms` / `556.5ms` | `-95.5ms` | `7` / `1772.5ms` / `758.5ms` | `7` / `1540ms` / `579.5ms` | `-232.5ms` |
| **Process Working Set (med)** | `1405 MB` | `1786.5 MB` | `+381.5 MB` | `6385.8 MB`** | `1796.7 MB` | ** |
| **Ad-Detected Runs (`>0s` video ads)** | `14/40` (`5/5` `live` `27.5s` ads) | `2/40` (`0.15s`, `0.24s` flash; `0s` video ad) | Dino cleaner | `20/40` (`~0.06s` flashes) | **`0/40` (`0s`)** | Dino cleaner |

\* **Note on `C0` Warm Skew in `bench-p0-c0-c1.json`:** Two harness issues inflated `C0` warm in the `n=40` dataset:
1. Brave did not have `--disable-background-mode` / `--no-session-restore` and accumulated background tabs across restarts (`rssMb` grew from `1464 MB` on run 1 to `11789 MB` on run 5).
2. All `5/5` `C0:warm` runs of `4k` and `2/5` of `long` hit a `~13.0–13.4s` fixed delay (`meta ~13.1s`).

### Clean Warm Control Check (with `--disable-background-mode` & process-tree cleanup)
Sources: `docs/perf/raw/bench-warm-check.json` (`3m-1080p`, `n=2`) and `docs/perf/raw/bench-p0-artifacts.json` (`3m-1080p`, `4k`, `n=4`):
- **`bench-warm-check.json` (`3m-1080p`, warm):**
  - `C0` Brave: `firstFrame = 1524ms`, `ttfb = 113ms`, `reqs = 62`, `KB = 916 KB`
  - `C1` Dino: `firstFrame = 2170ms` (`+646ms`), `ttfb = 217ms` (`+104ms`), `reqs = 165`, `KB = 4806 KB`
- **`bench-p0-artifacts.json` (`3m-1080p` & `4k`, warm):**
  - `C0` Brave (`n=4`): `firstFrame = 1348.6ms (IQR 5643.9)` (`1159ms`, `1288.3ms`, `1408.9ms`, plus 1 `22.25s` unblocked ad on `4k`), `canPlay = 1337.5ms`, `ttfb = 111.0ms (IQR 6.6)`, `reqs = 94 (IQR 34)`
  - `C1` Dino (`n=4`): `firstFrame = 2169.7ms (IQR 412.4)`, `canPlay = 2106.5ms (IQR 371.5)`, **`ttfb = 230.3ms (IQR 56.7)` (`+119.3ms`)**, **`reqs = 165.5 (IQR 8.5)` (`+71.5` reqs)**, `adsRuns = 0` (`4k r1` stalled at `readyState=0`, `firstFrame=null` while `Perfetto` tracing was enabled).

**True Clean Warm Gap:** On warm cache without Brave ad/session-leak outliers, **Brave loads YouTube in `~1.16–1.41s` (`ttfb ~111–113ms`, `62–96` reqs), whereas Dino stays stuck at `~1.69–2.17s` (`ttfb ~215–230ms`, `159–166` reqs) — `+450ms` to `+820ms` slower (`+100ms` TTFB alone, ~`2x` HTTP requests, ~`2.3–5.2x` bytes).**

---

## 2. A/B Shield-Layer Matrix (`C1..C7`, `4` scenarios × `3` runs = `168` trials)
Source: `docs/perf/raw/bench-p0-ab-matrix.json` (`3m-1080p`, `4k`, `music`, `comments`, `n=12` per cell).

| Config | Description | Cold `firstFrame` Med (IQR) | Cold `canPlay` | Cold `ttfb` | Cold `reqs` / `adsRuns` | Warm `firstFrame` Med (IQR) | Warm `canPlay` | Warm `ttfb` | Warm `reqs` / `adsRuns` |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **`C1`** | Dino current build | `2120.9ms` (`740.7`) | `2058.8ms` | `221.1ms` | `166` / `0` | `2069.3ms` (`646.3`) | `2038.1ms` | `206.4ms` | `165` / `0` |
| **`C2`** | Dino ALL Shields off | `1442.8ms` (`694.0`) | `1332.4ms` | `213.4ms` | `173.5` / `3` | `1990.8ms` (`836.1`) | `1693.6ms` | `207.3ms` | `173` / `6` |
| **`C3`** | Dino YT scriptlets off | `2079.5ms` (`899.3`) | `1919.4ms` | `212.8ms` | `166` / `6` | `1993.9ms` (`818.2`) | `1983.4ms` | `210.1ms` | `164.5` / `4` |
| **`C4`** | Dino cosmetic filtering off | `2067.3ms` (`964.3`) | `2044.4ms` | `211.9ms` | `171` / `0` | **`1425.7ms` (`744.0`)** | `1411.3ms` | `205.6ms` | `166.5` / `0` |
| **`C5`** | Dino farbling off | `1982.9ms` (`725.5`) | `1880.5ms` | `213.0ms` | `167.5` / `0` | **`1425.9ms` (`689.8`)** | `1409.0ms` | `201.0ms` | `162` / `0` |
| **`C6`** | Dino pipeline unregistered | `1792.3ms` (`855.2`) | `1711.7ms` | `202.5ms` | `170.5` / `0` | `1908.2ms` (`816.5`) | `1875.3ms` | `204.7ms` | `166.5` / `0` |
| **`C7`** | Chrome (no blocker, ref) | `1698.7ms` (`925.5`) | `1590.4ms` | `346.6ms` | `194.5` / `3` | **`1419.4ms` (`375.5`)** | `1399.9ms` | `286.7ms` | `98.5` (`1879KB`) / `3` (`27.2s` ad on 4k r3) |

---

## 3. Interactive Benchmarks (`Brave` vs `Dino`, `n=3`)
Source: `docs/perf/raw/interactive-baseline.json` (`bench/interactive.js`).

| Action | Brave (`C0`) Med (IQR) | Dino (`C1`) Med (IQR) | Notes |
| --- | --- | --- | --- |
| **YouTube Home Ready** | `896ms` (`413.5`) | `1306ms` (`98`) | Dino `+410ms` slower |
| **Search Results (3+ thumbs)** | `2521ms` (`159`) | `2220ms` (`128`) | Dino `-301ms` faster |
| **Search -> Watch SPA click** | `30142ms`* (`77`) | **`5345ms` (`61.5`)** | \*Brave hit unskipped ad on search result (`ad-showing` wait) |
| **Seek to 50% (`seeked`+`rVFC`)** | `88ms` (`235`) | `221ms` (`11`) | Brave faster when cached (`78-88ms` vs `214-236ms`) |
| **Quality Switch (360p/720p)** | `n/a` (ad player) | `373ms` (`5`) | Clean switch in Dino |

---

## 4. Key Immediate Takeaways Entering Phase 1
1. **Dino loses the entire Warm Cache advantage (`C1` warm = `C1` cold):** In-memory `partition: 'browser-session'` forces ~`160` HTTP requests (`~5.9 MB`) and misses V8 script code caching on every restart, unlike Brave/Chrome (`62–98` reqs, `~916–2555 KB`, `~111–145ms` TTFB).
2. **`cosmetic-preload.js` & `farbling` / `cosmetic` IPC+DOM overhead (`C4`, `C5`):** Disabling either cosmetic filtering or farbling dropped warm median `firstFrame` from `2069.3ms` down to `1425.7ms` (`-643.6ms`).
3. **`webRequest` + DPAPI store persistence overhead (`C6`):** Unregistering `webRequest` saved `~328ms` cold / `~161ms` warm; `perf-probe` measured `~66–71ms` per load in `onBeforeRequest`/`onBeforeSendHeaders`/`onHeadersReceived` plus `5–6` synchronous `safeStorage.encryptString` store writes and `18–22` `sendState` IPC broadcasts per page load (`eventLoopDelayMs` `max 59.57ms`, `p99 25.59ms`).
4. **GPU Hardware vs In-Process / ANGLE:** `app.getGPUInfo('basic')` reported `inProcessGpu: true`, `glImplementationParts: "(gl=none,angle=none)"`, `directComposition: false`, `supportsOverlays: false` — must verify `getGPUInfo('complete')` and actual media decoder in Phase 1 (`H5`).
5. **Cloudflare DoH & `-105` `ERR_NAME_NOT_RESOLVED`:** `netlog.json` showed `cloudflare-dns.com` lookups taking `46–152ms` and `googlevideo.com` CDN host resolution failures (`-105`) — must A/B system DNS vs Automatic DoH in Phase 1 (`H9`).
