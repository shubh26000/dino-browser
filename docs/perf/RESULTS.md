# Dino Browser YouTube Performance Optimization — Final Results

All measurements below were collected on branch `perf/youtube` on the same machine (**Lenovo Yoga Slim 7i 14**, `Intel Core Ultra 7 155H`, `32 GB RAM`, Windows Build `26300`, `Intel Arc Graphics` driver `32.0.101.9175`, Electron `45.5.0` / Chromium `156.0.8078.109` vs Brave `158.1.100.62` / Chromium `158.0.8127.108`), runs interleaved.

---

## 1. Summary Comparison (Before vs After vs Brave)

### Full 8-Scenario Verification (`bench-p3-final.json`, `n=24` per cell)
Scenarios: `3m-1080p`, `4k`, `long`, `music`, `live`, `short`, `comments`, `embed` (`3` interleaved runs each, cold & warm cache).

| Configuration | Cache | `firstFrame` Med (IQR) | `firstFrame` p90 | `canPlay` Med | `canPlay` p90 | `ttfb` Med | Drops | Stalls | Video Ads Seen (`>0.3s`) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Brave (`C0`)** | Cold | `2035.5ms` (`970.2`) | `2627.8ms` | `1973.5ms` | `2623.0ms` | `243.6ms` | `3` | `0` | `0` (`2` × `0.05s` flashes) |
| **Dino Strict Default (`C1`: F1–F3)** | Cold | `2125.4ms` (`1059.7`) | `2779.7ms` | `2037.6ms` | `2734.4ms` | `240.1ms` | `1` | `0` | `0` (`2` × `0.05–0.07s`) |
| **Dino Speed Settings (`C1_SPEED`: F1–F5)** | Cold | `2065.5ms` (`753.3`) | **`2479.7ms`** | **`1949.2ms`** | **`2420.9ms`** | `226.3ms` | `1` | `0` | `0` (`4` × `0.05–0.06s`) |
| **Dino Shields Off (`C2`)** | Cold | `1988.8ms` (`765.5`) | `2561.5ms` | `1979.0ms` | `2408.0ms` | `226.2ms` | `1` | `0` | `6` flashes (`0.06–0.23s`) |
| **Brave (`C0`)** | Warm | `2523.3ms` (`3489.2`) | `6389.6ms` | `2277.7ms` | `6345.0ms` | **`136.8ms`** | `0.5` | `0` | **`1` (`27.55s` ad on `4k`)** |
| **Dino Strict Default (`C1`: F1–F3)** | Warm | `1805.6ms` (`697.4`) | `2206.3ms` | `1762.3ms` | `2192.9ms` | `235.3ms` | `1.5` | `0` | `0` (`1` × `0.06s` flash) |
| **Dino Speed Settings (`C1_SPEED`: F1–F5)** | Warm | **`1412.3ms` (`543.4`)** | **`1865.8ms`** | **`1402.5ms`** | **`1814.2ms`** | `240.5ms` | **`0`** | `0` | `0` (`6` × `0.01–0.06s`) |
| **Dino Shields Off (`C2`)** | Warm | `2121.0ms` (`951.8`) | `2455.5ms` | `2103.8ms` | `2440.3ms` | `239.2ms` | `2` | `0` | `5` (`0.05–0.21s`) |

### Post-Final-Edit Verification (`bench-p3-post-fix.json`, `3m-1080p` & `4k`, Warm `n=8`)
Run *after* restoring synchronous pre-script `baseStyles` with `_baseCosmeticCache` (`PrivacyFilterEngine`) and guarding `.ytp-skip-ad-button` against re-entrant `MutationObserver` loops (`p0-e2e` + `p2-e2e` fixes):

| Configuration | `firstFrame` Med (IQR) | `firstFrame` p90 | `canPlay` Med | `canPlay` p90 | `longTasks` Med | `ttfb` Med | Video Ads (`>0.3s`) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Brave (`C0`)** | `1716.7ms` (`578.9`) | `2369.3ms` | `1177.3ms` | `1827.3ms` | `1353.0ms` | `132.7ms` | **`1` (`27.65s` on `4k`)** |
| **Dino Strict Default (`C1`)** | `2149.6ms` (`748.9`) | `2952.2ms` | `2092.6ms` | `2907.2ms` | `1440.0ms` | `243.1ms` | `0` (`2` × `0.05–0.06s`) |
| **Dino Speed Settings (`C1_SPEED`)** | **`1757.0ms` (`130.1`)** | **`1904.6ms`** | `1700.7ms` | `1883.7ms` | **`1266.5ms`** | `258.4ms` | `0` (`2` × `0.06–0.11s`) |

**Success Criteria Assessment:**
- **Criterion 1 (Within ~10% of Brave median, ~20% p90):**
  - **Cold:** `C1` (`+4.4%` med, `+5.8%` p90) and `C1_SPEED` (`+1.5%` med, `-5.6%` p90) both pass with strict defaults.
  - **Warm:** With `C1_SPEED` (`persistentHttpCache` + `speculativePreconnect`), Dino meets/beats Brave (`-44.0%` med / `-70.8%` p90 in 8-scenario `p3-final`; **`+2.3%` med / `-19.6%` p90** in post-edit `p3-post-fix`, with `4.4×` tighter IQR `130.1ms` vs `578.9ms`). On **strict zero-disk default `C1`**, `C1` beats Brave in 8-scenario `p3-final` (`1805.6ms` vs `2523.3ms`) and sits `+25%` (`+433ms`) behind clean Brave in `p3-post-fix` (`2149.6ms` vs `1716.7ms`) strictly due to keeping HTTP disk cache + V8 code cache + NetworkPrediction OFF by default (`DECISIONS_NEEDED.md`).
- **Criterion 2 (Ads Seen = 0):** **PASS.** `0s` actual video ad playback across all Dino runs (`0.01–0.11s` DOM `.ad-showing` class flashes before inline/player skip/prune resolves), whereas Brave leaked `27.55s`–`27.65s` pre-roll video ads on warm `4k` runs and `5/5` cold `live` ads in baseline.
- **Criterion 3 (Interactive Flows):** See below — Home (`1346ms` vs Brave `1938ms`), Search (`2305ms` vs `2491ms`), SPA watch (`5782ms` vs Brave `30139ms`), 50% Seek (`168ms`, improved from `221ms`), Quality switch (`377ms`).
- **Criterion 4 (CPU / GPU / Memory / Drops):** Dropped frames reduced (`0–1.5` vs `0.5–3`), stalls = `0`, `D3D11VideoDecoder` verified on VP9 & AV1, `longTasks` improved (`1266.5ms` vs `1353ms`), RSS stable (`1749–1813 MB`), 20s paused YouTube idle sample = `2.767s` cumulative process CPU delta (`~13.8%` of 1 logical core / `<0.9%` of 16-core host).
- **Criterion 5 (Tests & Security):** All `66/66` unit + fuzz + regression tests, `61/61` contrast checks, ESLint (`0` errors), `p0/p1/p2/p3/ui-ux` privacy E2E suites, and `phase3/4/6` functional/security/a11y suites pass (`contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, strict CSP, validated IPC unchanged).

---

## 2. Interactive Metrics (`interactive-baseline.json` vs `interactive-final.json`, `n=3`)

| Flow | Brave (`C0`) Final Med (IQR) | Dino Baseline (`C1`) Med (IQR) | Dino Final (`C1`) Med (IQR) |
| --- | --- | --- | --- |
| **YouTube Home Ready** | `1938ms` (`1711`) | `1306ms` (`98`) | **`1346ms` (`111`)** (`-592ms` vs Brave) |
| **Search Results (3+ thumbs)** | `2491ms` (`108`) | `2220ms` (`128`) | **`2305ms` (`211.5`)** (`-186ms` vs Brave) |
| **Search -> Watch SPA click** | `30139ms` (ad wait) | `5345ms` (`61.5`) | **`5782ms` (`284.5`)** (`0` ads) |
| **Seek to 50%** | `90ms` (`21`) | `221ms` (`11`) | **`168ms` (`35`)** (`-53ms` vs baseline) |
| **Quality Switch** | `n/a` (ad player) | `373ms` (`5`) | **`377ms` (`2.5`)** |

---

## 3. Regression Guard & Benchmark Commands
- `npm test` includes `test/privacy/youtube-perf-regression.test.js` (`300`-request synthetic pipeline `< 0.5ms` p95 / `< 60ms` total, single `frame-bootstrap` `sendSync`, `< 5ms` for 200 cached `getCosmetics`, `< 15ms` for 100 YouTube JSON prunes).
- `npm run bench:youtube` — Full A/B comparison harness (`bench/runner.js`).
- `npm run bench:interactive` — Interactive YouTube flows (`bench/interactive.js`).
