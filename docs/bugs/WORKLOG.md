# Dino Browser Bug Audit Worklog

## Environment & Baseline (Phase 0)

- **Repository:** `https://github.com/shubh26000/dino-browser.git`
- **Audit checkout path:** `C:\Users\SHUBHAM\.gemini\antigravity\scratch\dino-bugs` (outside OneDrive; chosen inside Antigravity's workspace scratch root so both sandboxed file tools and unsandboxed Electron runs operate cleanly without touching `C:\Users\SHUBHAM\OneDrive\Desktop\chromium-browser` or the user's real `AppData\Roaming\chromium-desktop-browser` profile).
- **Audit branch:** `bugs/audit` branched from `main` at `b3db5ce70fd1d5aa94a9afae03b65dc8b71285d7`.
- **OS:** Microsoft Windows 11 Home Single Language (`10.0.26300 N/A Build 26300`)
- **Node.js (host):** `v26.13.0`
- **npm:** `11.20.0`
- **Electron:** `45.5.0` (Node `24.22.3`, Chromium `156.0.8078.109`)
- **electron-builder:** `26.18.0` (`26.18.1` resolved in `package-lock.json`)
- **Baseline unit tests (`npm test`):** 33 passed, 0 failed, 0 skipped (222.4 ms).
- **Baseline contrast check (`npm run check:theme-contrast`):** 61 passed, 0 failed.
- **Dev launch diagnosis (`npm start`):**
  - Fresh `npm ci` does not populate `node_modules/electron/dist/electron.exe` (Electron 45.5.0 downloads lazily via `install-electron` / `node node_modules/electron/install.js`).
  - Inside a restricted Windows terminal sandbox, `electron.exe` exits with `2147483651` (`0x80000003` / `STATUS_BREAKPOINT`) with empty stdout/stderr (`docs/bugs/logs/phase0-sandbox.log`), while `--no-sandbox --version` exits `0` (`v45.5.0`).
  - Outside the sandbox (`BypassSandbox: true`), `electron.exe . --user-data-dir=<temp> --enable-logging --trace-warnings` launches and stays running cleanly; stderr emits `(electron) 'safeStorage.isEncryptionAvailable' is deprecated and will be removed. Please use 'safeStorage.isAsyncEncryptionAvailable' instead.` (`docs/bugs/logs/phase0-dev.log`).

- **Packaged build & smoke launch:** `npm run build:win -- --publish never` succeeded (`dist/Chromium-Browser-Setup-1.0.5.exe`, `dist/Chromium-Browser-Setup-1.0.5.exe.blockmap`, `dist/latest.yml`). `dist/win-unpacked/Chromium Browser.exe` with throwaway `--user-data-dir` launched and stayed alive 4s (`docs/bugs/logs/phase0-packaged.log`), emitting the same `safeStorage.isEncryptionAvailable` deprecation warning.

## Assumptions Recorded

1. All Electron launches during testing use throwaway `--user-data-dir` paths under `%TEMP%` or `brain/.../scratch/` so the owner's installed app and profile are never touched.
2. Diagnostic wrapper / test rig harnesses live under `test/` or `docs/bugs/` without weakening production app behavior or security checks.
3. Static analysis & test dependencies (`eslint`, `eslint-plugin-security`, `typescript`, `madge`, `fast-check`, `playwright`, `@axe-core/playwright`, `@doyensec/electronegativity`) are installed as `devDependencies` and excluded from `package.json` `build.files`.

## Phase 0 Summary
- Bugs found: 0 confirmed yet (noted Electron 45 `safeStorage.isEncryptionAvailable` deprecation warning + sandboxed launch exit `0x80000003`; will log confirmed findings in Phase 1/7).
- Bugs fixed/verified: 0 (baseline phase).
- Tests added: 0 (baseline 33/33 unit + 61/61 contrast).
- Unverified: interactive behaviors, static analysis, fuzz/E2E (upcoming Phases 1–6).

## Phase 1 Summary
- Completed static analysis (`tsc --checkJs`, `eslint` + `eslint-plugin-security`, Electronegativity, `madge`, `npm audit`) and targeted review of all source files; outputs saved in `docs/bugs/logs/phase1-*.log` and `docs/bugs/01_static_and_review_findings.md`.
- Confirmed static/log findings: 6 (Electron 45 `safeStorage.isEncryptionAvailable` deprecation, sandbox `0x80000003`, unused `changeSiteShields`, 2 empty `catch` blocks, unnecessary `async` in `main.js:1481`, 13 devDependency advisories).
- Suspected bug hypotheses queued for reproduction in Phases 2–5: 21 across `main.js`, `shields.js`, `extension-manager.js`, `keyboard-shortcuts.js`, `navigation.js`, `renderer.js`.
- Bugs fixed/verified: 0 (audit/repro phase).
- Tests added: 0.
- Unverified: All 21 suspected runtime/security/functional hypotheses.

## Phase 2 Summary
- Built reusable test rig:
  - `test/e2e/self-signed-cert.js` (pure-Node RSA-2048 X.509 certificate generator for HTTPS/cert-error tests)
  - `test/e2e/fixture-server.js` (HTTP + HTTPS local fixture server covering slow/hanging/reset/redirect/status/download/popup/dialog/fullscreen/permissions/hostile/XSS/Shields/WebSocket endpoints)
  - `test/e2e/harness.js` (Playwright `_electron.launch` wrapper with throwaway `--user-data-dir`, main+renderer log collector, failure screenshots, `getAppMetrics()` sampler)
  - `test/fuzz/property.test.js` (`fast-check` fuzz/property tests)
- Fuzz run (`docs/bugs/logs/phase2-fuzz.log`): 1 passed (`browser-store`), 4 failed — reproducing real bugs in `navigation.js` (`SEARCH_ENGINES['toString']` -> `undefined`), `shields.js` (`isLocalHost('fc2.com') === true`, trailing-dot bypass), `extension-manager.js` (BOM crash + missing `content_scripts` permissions), and `keyboard-shortcuts.js` (AltGr `Ctrl+Alt` triggering `closeTab` etc.).
- Test rig smoke test: `RIG_SMOKE_OK` (5 processes sampled, active `WebContentsView` verified).

## Phases 3–6 Summary
- **Phase 3 (`docs/bugs/logs/phase3-results.json`):** Executed 18 functional E2E checks against local HTTP/HTTPS fixture server:
  - 9 PASS (typed URL/SPA/back, 4-hop redirect, redirect loop error page, Stop on hang, Reload on fresh-tab error page, self-signed cert rejected as "The connection isn’t private", `window.open` new tab, `beforeunload` tab close without zombie `WebContents`, encrypted `browser-data.enc` + temporary cookies cleared on quit).
  - 9 FAIL (no single-instance lock, `"Continue where you left off"` loses all tabs on window close, missing permission handler auto-grants notifications/geo/mic/camera, trailing-dot FQDN bypasses Shields, Downloads stub, `Ctrl+U` view-source stub, F11 fullscreen toolbar stays 124px, extension `content_scripts` hidden from permission review).
- **Phase 4 (`docs/bugs/logs/phase4-results.json`):** 10/10 security checks PASS (UI XSS/HTML injection escaped across tabs/history/bookmarks, contextIsolation/sandbox intact, `file://`/`browser://` iframes blocked, dangerous omnibox schemes treated as search, IPC abuse rejected without prototype pollution, 50x `pushState` flood handled). Minor hardening note: RTL override (`\u202e`) in page titles renders verbatim in tab titles.
- **Phase 5 (`docs/bugs/logs/phase5-results.json`):** Cold start `516 ms`, new tab `167 ms`, tab switch `75 ms`, 6x theme switch `66 ms`, store 2000-visit record `37 ms` / 1000-entry save `2 ms`; 30-tab stress loop returned to `4` processes (`0` leaked webviews, `132 MB` main RSS); fault injection (renderer crash recovery, missing wallpaper, corrupted `browser-data.enc` fail-closed preservation) all PASS. *(Note: 2-hour continuous soak was NOT run; 30-tab burst + process/memory check executed instead.)*
- **Phase 6 (`docs/bugs/logs/phase6-results.json`):** `axe-core` accessibility scan executed across all 8 internal surfaces (found 1–3 violation rules per page); 720px narrow width (`scrollWidth === clientWidth === 720`) + high-contrast + reduce-motion PASS; legacy JSON migration in spaces + non-ASCII path PASS. *(Note: Windows 10 VM, physical NVDA screen reader, CJK/Indic IME physical keyboard, and multi-monitor mixed-DPI hardware were not exercised directly.)*

## Next Step

- Phase 7: Compile complete `docs/bugs/BUG_REPORT.md`, `docs/bugs/bugs.json`, and `docs/bugs/DECISIONS_NEEDED.md`; then fix confirmed S0 → S1 → S2 (and clean S3/S4) bugs with regression tests and verify on both dev and packaged builds, plus add Windows CI workflow.
