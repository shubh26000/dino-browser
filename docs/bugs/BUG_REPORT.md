# Dino Browser — Comprehensive Bug Audit Report

**Repository:** `https://github.com/shubh26000/dino-browser` (`main` at `b3db5ce`, audited on `bugs/audit`)  
**Environment:** Windows 11 (`10.0.26300`), Node `v26.13.0`, npm `11.20.0`, Electron `45.5.0` (Node `24.22.3`, Chromium `156.0.8078.109`), electron-builder `26.18.0`  
**Audit Date:** 5 December 2026

---

## Executive Summary by Severity & Area

| Severity | Count | Areas |
|---|---:|---|
| **S0** (Crash / Data loss / Security hole) | 2 | `main.js` (permissions), `extension-manager.js` |
| **S1** (Core feature broken / Privacy or data risk) | 6 | `main.js` (session restore, single-instance, downloads), `shields.js`, `keyboard-shortcuts.js`, `index.html`/`renderer.js` (a11y) |
| **S2** (Significant with workaround) | 9 | `shields.js`, `navigation.js`, `main.js` (view-source, fullscreen, zoom, deprecated APIs), `browser-store.js`, `styles.css` |
| **S3** (Minor) | 3 | `extension-manager.js`, `renderer.js`, `package-lock.json` |
| **S4** (Cosmetic) | 0 | — |
| **Total Confirmed** | **20** | All 20 confirmed & fixed (`Verified` in automated dev + packaged runs) |

---

## Phase 7 Fix & Verification Summary

All 20 confirmed bugs (`BUG-001` through `BUG-020`) have been fixed on branch `bugs/audit` with regression tests and verified on both dev (`electron.exe .`) and packaged (`dist/win-unpacked/Chromium Browser.exe`) builds:

- **Unit & `fast-check` property/fuzz tests (`npm test`):** 42 passed, 0 failed, 0 skipped.
- **Theme contrast verification (`npm run check:theme-contrast`):** 61 passed, 0 failed.
- **Static lint (`npm run lint`):** 0 errors (94 warnings), `git diff --check` clean.
- **Phase 3 Functional E2E (`test/e2e/phase3-functional.js`, dev & `--packaged`):** 19/19 passed on dev and 19/19 passed on `--packaged` (including zero Electron deprecation or `Render frame was disposed` stderr warnings).
- **Phase 4 Security E2E (`test/e2e/phase4-security.js`):** 10/10 passed.
- **Phase 5 Stress, Performance & Fault Injection (`test/e2e/phase5-stress-perf.js`):** Passed (`coldStartMs: 458`, `newTabLoadMs: 342`, `tabSwitchMs: 78`, `themeSwitch6xMs: 65`, `baselineProcesses: 4` -> `afterStressProcesses: 4`, `remainingWebViewsAfterClose: 0`, `mainRssMB: 132`, all 3 fault-injection checks passed).
- **Phase 6 Accessibility & Compatibility (`test/e2e/phase6-a11y-compat.js`):** Passed (`0` `axe-core` violation rules across all 8 internal pages; 720px layout `scrollWidth: 720`, `clientWidth: 720`, high-contrast & reduce-motion classes active).
- **Installer packaging (`npm run build:win -- --publish never`):** Built `dist/Chromium-Browser-Setup-1.0.5.exe` and `dist/win-unpacked/Chromium Browser.exe` cleanly.
- **CI Workflow:** Added Windows unit + lint + contrast + Playwright E2E workflow at `.github/workflows/ci.yml`.

---

## Top 10 Riskiest Areas

1. **Session Permission Handling (`main.js`):** No `setPermissionRequestHandler` / `setPermissionCheckHandler`; sites silently receive `notifications`, `geolocation`, `microphone`, and `camera` permission grants (`BUG-001`).
2. **Extension Manifest Permission Review (`extension-manager.js`):** `content_scripts[].matches` (`<all_urls>`) is omitted during install review (`BUG-002`).
3. **Window Close vs Session Persistence (`main.js`):** `closed` clears `tabs` before `before-quit`, wiping `"Continue where you left off"` (`BUG-003`).
4. **Concurrent Instance Locking (`main.js`):** No `requestSingleInstanceLock()`, permitting two processes to race on DPAPI `browser-data.enc` (`BUG-004`).
5. **Downloads Lifecycle (`main.js`, `renderer.js`, `browser-store.js`):** Missing `will-download` handler and UI (`BUG-005`).
6. **Shields Host & Query Rules (`shields.js`):** `fc*`/`fd*` prefix false-positives (`fc2.com`, `fdic.gov`), trailing-dot bypass (`doubleclick.net.`), `%20` -> `+` query mutation, and `mainFrame` ignoring Shields-off (`BUG-006`, `BUG-009`, `BUG-010`, `BUG-012`).
7. **International Keyboard Shortcuts (`keyboard-shortcuts.js`):** Windows `AltGr` (`Ctrl+Alt`) triggers `Ctrl` shortcuts such as `Ctrl+W` (`BUG-007`).
8. **Tablist & Settings Accessibility (`index.html`, `renderer.js`, `styles.css`):** Critical `axe-core` violations (`aria-required-children` on `#tabs`, unlabeled `<select>` controls, serious contrast failure in `tab-search`) (`BUG-008`, `BUG-017`, `BUG-019`).
9. **Electron 45 API Compatibility (`main.js`, `browser-store.js`):** Synchronous `setVisualZoomLevelLimits` frame-disposed errors and deprecated `safeStorage` / `webContents` APIs (`BUG-015`, `BUG-016`).
10. **Fullscreen & Page Source Parity (`main.js`, `renderer.js`, `navigation.js`):** `F11` chrome stays 124px tall and `Ctrl+U` fails (`BUG-013`, `BUG-014`).

---

## Confirmed Bug Records

See machine-readable records in `docs/bugs/bugs.json`.

- **BUG-001 (S0)** — Auto-granted web permissions (`notifications`, `geolocation`, `microphone`, `camera`). Evidence: `docs/bugs/logs/phase3-results.json`, `phase1-electronegativity.csv`.
- **BUG-002 (S0)** — `content_scripts[].matches` (`<all_urls>`) hidden in extension permission review. Evidence: `docs/bugs/logs/phase2-fuzz.log`, `phase3-results.json`.
- **BUG-003 (S1)** — `"Continue where you left off"` loses all tabs on normal window close (`tabs.clear()` before `before-quit`). Evidence: `docs/bugs/logs/phase3-results.json`.
- **BUG-004 (S1)** — Missing `app.requestSingleInstanceLock()` allows concurrent profile corruption risk. Evidence: `docs/bugs/logs/phase3-results.json`.
- **BUG-005 (S1)** — Downloads management unimplemented (`will-download` missing; `Ctrl+J` & Settings stubs). Evidence: `docs/bugs/logs/phase3-results.json`.
- **BUG-006 (S1)** — `isLocalHost('fc2.com')` / `isLocalHost('fdic.gov')` returns `true`, skipping HTTPS-first. Evidence: `docs/bugs/logs/phase2-fuzz.log`.
- **BUG-007 (S1)** — Windows `AltGr` (`Ctrl+Alt`) triggers `Ctrl+...` shortcuts (`closeTab`, etc.). Evidence: `docs/bugs/logs/phase2-fuzz.log`.
- **BUG-008 (S1)** — Critical `axe-core` ARIA violations (`aria-required-children` on `#tabs`, `select-name` on 5 `<select>` elements). Evidence: `docs/bugs/logs/phase6-results.json`.
- **BUG-009 (S2)** — Trailing-dot FQDNs (`doubleclick.net.`) bypass Shields rules. Evidence: `docs/bugs/logs/phase2-fuzz.log`, `phase3-results.json`.
- **BUG-010 (S2)** — `cleanTrackingParameters` converts `%20` to `+` on unrelated query params. Evidence: Node CLI repro (`shields.js:63-70`).
- **BUG-011 (S2)** — `navigation.js` `SEARCH_ENGINES['toString']` returns `undefined`. Evidence: `docs/bugs/logs/phase2-fuzz.log`.
- **BUG-012 (S2)** — `evaluateRequest` runs URL cleaning and HTTPS-first on `mainFrame` even when Shields are disabled or site has an exception. Evidence: Node CLI repro (`shields.js:127-139`).
- **BUG-013 (S2)** — `Ctrl+U` view-source returns unsupported toast. Evidence: `docs/bugs/logs/phase3-results.json`.
- **BUG-014 (S2)** — `F11` fullscreen keeps 124px toolbar visible. Evidence: `docs/bugs/logs/phase3-results.json`.
- **BUG-015 (S2)** — `setVisualZoomLevelLimits` throws `Render frame was disposed` during `createTab()`. Evidence: `docs/bugs/logs/phase3-main.log`.
- **BUG-016 (S2)** — Deprecated Electron 45 `safeStorage` and `webContents` navigation methods emit warnings. Evidence: `docs/bugs/logs/phase0-dev.log`, `phase3-main.log`.
- **BUG-017 (S2)** — Serious `color-contrast` violation on `.entry-open` in `tab-search` (`Dino Night`). Evidence: `docs/bugs/logs/phase6-results.json`.
- **BUG-018 (S3)** — UTF-8 BOM in extension `manifest.json` throws `SyntaxError`. Evidence: `docs/bugs/logs/phase2-fuzz.log`.
- **BUG-019 (S3)** — `aria-allowed-role` on `<section role="img">` and missing `<h1>` on Start page. Evidence: `docs/bugs/logs/phase6-results.json`.
- **BUG-020 (S3)** — Missing IME `isComposing` guard on `addressInput` Enter, dead `changeSiteShields`, unnecessary `async`, and `cross-spawn` devDependency advisory. Evidence: `docs/bugs/logs/phase1-eslint.log`, `npm audit`.

---

## SUSPECTED Items (Not Yet Reproduced / Require Manual Hardware or Extended Scenarios)

- **SUSP-01:** `httpsFirst` infinite redirect loop if an external HTTP server forcibly redirects `https://` back to `http://` (`shields.js` does not track per-navigation downgrade bounce count).
- **SUSP-02:** `renderTabs()` full DOM rebuild (`tabsElement.replaceChildren()`) may drop keyboard focus when tab loading/title changes while navigating the tab strip via `ArrowLeft`/`ArrowRight`.
- **SUSP-03:** Adding a To-do item on Start page re-renders the start page and may drop input focus from `.todo-form input`.
- **SUSP-04:** `disable-extension-support` (`main.js:1500`) clears storage and cache on `persist:browser-session` without calling `clearAuthCache()`.
- **SUSP-05:** Physical Windows 10, multi-monitor mixed-DPI, physical CJK/Indic IME hardware, NVDA screen reader, 2-hour continuous soak, and Windows NSIS installer upgrade from v1.0.4 → v1.0.5 over the owner's real environment remain unexecuted in this automated pass.

---

## Test Coverage Gaps & Prioritized Fix Plan

1. **S0 Fixes (Immediate):** `BUG-001` (session permissions deny-by-default), `BUG-002` (extension `content_scripts` & `optional_permissions` review).
2. **S1 Fixes (Immediate):** `BUG-003` (save `lastSession` before clearing tabs), `BUG-004` (`requestSingleInstanceLock`), `BUG-005` (Downloads manager), `BUG-006` (`isLocalHost` IPv6 prefix fix), `BUG-007` (`AltGr` guard), `BUG-008` (`aria-required-children` & `<select>` labels).
3. **S2 Fixes (Next):** `BUG-009`..`BUG-017` (Shields trailing-dot / query preservation / off-respect, `navigation.js` `Object.hasOwn`, `view-source`, fullscreen auto-hide, zoom timing, Electron 45 API updates, contrast fix).
4. **S3 Fixes & CI (Final):** `BUG-018`..`BUG-020` (BOM strip, minor a11y, IME `isComposing`, lint cleanup, `npm audit fix`, and `.github/workflows/ci.yml` for Windows unit + E2E + lint).
