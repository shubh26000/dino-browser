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

## Next Step
- **Part 2:** Produce `docs/privacy/FEATURE_GAP.md`, `docs/privacy/THIRD_PARTY.md`, and `docs/privacy/DECISIONS_NEEDED.md`, then implement **Part 3 P0**.
