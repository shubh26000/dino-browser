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

## Phase 7 Summary (Fixes, Regression Tests, Packaged Build & Final Verification)

- **Bugs fixed & verified:** All 20 confirmed bugs (`BUG-001`..`BUG-020`) are marked `"Verified"` in `docs/bugs/bugs.json`.
  - `9c763be`: `BUG-001` (deny-by-default session permission handlers)
  - `855b9d7`: `BUG-002`, `BUG-018` (`content_scripts` / `optional_permissions` surfacing + manifest UTF-8 BOM strip)
  - `0ad719e`: `BUG-003`, `BUG-004` (`lastSession` snapshot before `tabs.clear()` + `requestSingleInstanceLock()`)
  - `c7f9414`: `BUG-006`, `BUG-009`, `BUG-010`, `BUG-011`, `BUG-012` (Shields IPv6 ULA prefix guard, trailing-dot normalization, raw query preservation, Shields-off/exception respect on `mainFrame`, `Object.hasOwn` lookup in `navigation.js`)
  - `60a6507`: `BUG-007` (Windows AltGr `Ctrl+Alt` guard in `keyboard-shortcuts.js`)
  - `f9180a7` + `42ef482`: `BUG-005`, `BUG-013`, `BUG-014`, `BUG-015`, `BUG-016` (Downloads manager + UI, `view-source:` for HTTP/HTTPS, F11 fullscreen auto-hiding chrome, `did-finish-load` zoom timing, Electron 45 `safeStorage.*Async` `{ result }` unwrap & `navigationHistory` APIs)
  - `06d0f7f`: `BUG-008`, `BUG-017`, `BUG-019`, `BUG-020` (`axe-core` ARIA/contrast/heading fixes, IME `isComposing` Enter guard, lint/dead-code cleanup, `npm audit fix` removing `cross-spawn` critical dev advisory)
- **Final Verification Matrix (run after final production & test-rig edits):**
  - `npm test`: 42 passed, 0 failed, 0 skipped (unit + `fast-check` fuzz suites).
  - `npm run check:theme-contrast`: 61 passed, 0 failed.
  - `npm run lint`: 0 errors (94 warnings); `git diff --check`: clean.
  - `npm run build:win -- --publish never`: exited 0; built `dist/Chromium-Browser-Setup-1.0.5.exe` and `dist/win-unpacked/Chromium Browser.exe` from commit `42ef482`.
  - `node test/e2e/phase3-functional.js`: 19/19 passed (exit 0).
  - `node test/e2e/phase3-functional.js --packaged`: 19/19 passed against `dist/win-unpacked/Chromium Browser.exe` (exit 0).
  - `node test/e2e/phase4-security.js`: 10/10 passed (exit 0).
  - `node test/e2e/phase5-stress-perf.js`: passed (exit 0; `coldStartMs: 458`, `newTabLoadMs: 342`, `tabSwitchMs: 78`, `themeSwitch6xMs: 65`, `baselineProcesses: 4` -> `afterStressProcesses: 4`, `remainingWebViewsAfterClose: 0`, `mainRssMB: 132`, all 3 fault injections passed).
  - `node test/e2e/phase6-a11y-compat.js`: passed (exit 0; `0` `axe-core` violation rules across all 8 internal pages; 720px layout clean).
- **Remaining Unverified / Manual-Only Items:** Windows 10 VM, physical NVDA screen reader walkthrough, physical CJK/Indic IME composition hardware, multi-monitor mixed-DPI scaling, 2-hour continuous soak, and running the NSIS installer live over the owner's v1.0.4/v1.0.5 installation (`MANUAL_QA.md` covers manual checks; `docs/bugs/DECISIONS_NEEDED.md` lists 6 owner sign-off items).
- **Branch State:** All audit and verification work lives cleanly on local branch `bugs/audit` in `C:\Users\SHUBHAM\.gemini\antigravity\scratch\dino-bugs` (no changes pushed to `origin` or made to the owner's real profile).

## Patch 6 (`1.0.6` / `v1.0.6`) Release & Rebrand Summary

- **Rebrand & installer:** Switched `package.json` (`name: "dino-browser"`, `version: "1.0.6"`, `appId: "com.shubh26000.dinobrowser"`, `productName: "Dino Browser"`, `artifactName: "Dino-Browser-Setup-${version}.${ext}"`, NSIS `oneClick: false` interactive wizard with `allowToChangeInstallationDirectory: true` and `"Dino Browser"` shortcuts), `index.html`, `main.js` (plus one-time `chromium-desktop-browser/browser-data.enc` migration when default `userData` is used), `renderer.js`, `.github/workflows/release-windows.yml`, `test/e2e/harness.js`, and `test/e2e/phase3-functional.js`.
- **Test fixture fix:** Fixed non-minimal DER integer padding (`0x00` prefix) in `test/e2e/self-signed-cert.js` (`TLS_CONTEXT_OK 40/40`).
- **Verification on `1.0.6`:** `npm test` (42/42), `npm run check:theme-contrast` (61/61), `npm run lint` (`0` errors, `98` warnings), `npm run build:win -- --publish never` (built `dist/Dino-Browser-Setup-1.0.6.exe`), Phase 3 dev (19/19), Phase 3 `--packaged` (19/19), Phase 4 (10/10), Phase 5, and Phase 6 (`0` `axe-core` violations across 8 pages) all exited `0`.
- **Installed locally:** Uninstalled legacy `Chromium Browser` and installed `Dino-Browser-Setup-1.0.6.exe` to `C:\Users\SHUBHAM\AppData\Local\Programs\Dino Browser\Dino Browser.exe` with Desktop & Start Menu shortcuts; verified Settings → About reports `Dino Browser 1.0.6 · Electron 45.5.0 · Chromium 156.0.8078.109`.
