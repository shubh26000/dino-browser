# Phase 1: Static Analysis and Targeted Code Review Findings

**Target:** `shubh26000/dino-browser` (`bugs/audit` at `b3db5ce`)  
**Tools executed:**
- `tsc --allowJs --checkJs --noEmit` (`docs/bugs/logs/phase1-tsc.log`, exit code 2, 240 lines of diagnostics)
- `eslint` v10.16.0 with `eslint-plugin-security` (`docs/bugs/logs/phase1-eslint.log`, exit code 0, 0 errors / 62 warnings)
- `@doyensec/electronegativity` v1.10.3 on `dist\win-unpacked\resources\app.asar` (`docs/bugs/logs/phase1-electronegativity.csv`, 8 findings)
- `madge` v8.0.0 `--circular` (`docs/bugs/logs/phase1-madge.log`, 0 circular dependencies)
- `npm audit` (baseline lockfile: 13 devDependency vulnerabilities — 1 critical, 1 high, 11 moderate; 0 production vulnerabilities)

---

## CONFIRMED (Observed in Phase 0 / Phase 1 Tool Output)

1. **Deprecated `safeStorage.isEncryptionAvailable` API on Electron 45.5.0**
   - **Location:** `browser-store.js:209-210`, `browser-store.js:545-546`
   - **Evidence:** Directly observed in `docs/bugs/logs/phase0-dev.log` and `docs/bugs/logs/phase0-packaged.log`:
     `(electron) 'safeStorage.isEncryptionAvailable' is deprecated and will be removed. Please use 'safeStorage.isAsyncEncryptionAvailable' instead.`

2. **Dead unused function `changeSiteShields` in `renderer.js`**
   - **Location:** `renderer.js:1451`
   - **Evidence:** Directly observed in `docs/bugs/logs/phase1-eslint.log`: `'changeSiteShields' is defined but never used (no-unused-vars)`.

3. **Empty `catch` blocks swallowing errors**
   - **Location:** `main.js:682` (`try { navigationProtocol = new URL(navigationUrl).protocol; } catch {}`) and `renderer.js:734` (`catch {}`).
   - **Evidence:** Directly observed in `docs/bugs/logs/phase1-eslint.log` (`no-empty`).

4. **Unnecessary `async` without `await` on `browser:remove-extension`**
   - **Location:** `main.js:1481`
   - **Evidence:** Directly observed in `docs/bugs/logs/phase1-eslint.log` (`require-await`).

5. **Dev dependency supply-chain advisories in `package-lock.json`**
   - **Location:** `package-lock.json` (`electron-builder` transitive tree: `cross-spawn@7.0.6` critical, `tar@7.5.24` high, `glob`/`minimatch` moderate)
   - **Evidence:** Directly observed in Phase 0 `npm ci` / `npm audit` output (0 vulnerabilities in runtime dependencies; 13 in devDependencies).

6. **Sandboxed Electron launch crash (`0x80000003`) & lazy binary download**
   - **Location:** Electron 45.5.0 packaging/runtime environment
   - **Evidence:** `docs/bugs/logs/phase0-sandbox.log` (`cliStatus: 2147483651`, `rawVersionHex: "0x80000003"`, `noSandboxVersionStatus: 0`). Fresh `npm ci` leaves `node_modules/electron/dist/electron.exe` absent until `install.js` runs.

---

## SUSPECTED (Hypotheses from Static/Manual Review — Must Reproduce in Phases 2–5)

### `main.js`
- **S-MAIN-01 (High / Data loss):** `"Continue where you left off"` (`lastSession`) saves 0 tabs when closing the window normally. `browserWindow.on('closed')` (`main.js:1692`) calls `tabs.clear()` before `window-all-closed` triggers `app.quit()`, so `app.on('before-quit')` (`main.js:1785`) iterates an empty `tabs` Map and overwrites `lastSession.tabs` with `[]`.
- **S-MAIN-02 (Critical / Security):** Missing `setPermissionRequestHandler` and `setPermissionCheckHandler` on `BROWSER_SESSION_PARTITION` / `persist:browser-session` / default session (flagged by Electronegativity `PERMISSION_REQUEST_HANDLER_GLOBAL_CHECK`). Web pages may silently receive permissions (geolocation, notifications, clipboard, media, etc.) without user consent.
- **S-MAIN-03 (High / Data integrity):** Missing `app.requestSingleInstanceLock()` and `second-instance` handler. Launching a second instance writes concurrently to the same `userData/browser-data.enc` and session partition.
- **S-MAIN-04 (High / Functionality):** Missing `will-download` handler. Clicking any download link/attachment has no download tracking, save path control, or progress UI (`Ctrl+J` renders a static placeholder).
- **S-MAIN-05 (Medium / Stability):** `setVisualZoomLevelLimits(1, 3)` (`main.js:615`) is called immediately inside `createTab()` before the initial render frame settles, risking `Render frame was disposed before WebFrameMain could be accessed`.
- **S-MAIN-06 (Medium / Functionality):** Error-page Reload (`main.js:1351`) calls `tab.view.webContents.reload()`. When an initial navigation fails before committing (e.g., DNS failure on a new tab), `webContents.getURL()` is empty, so Reload fails to retry `tab.error.url`.
- **S-MAIN-07 (Medium / Resource leak):** `closeTab()` (`main.js:834`) removes the tab from `tabs` and deletes it before calling `tab.view.webContents.close()`. A page with a `beforeunload` dialog/preventDefault may keep the `WebContents` alive as an orphaned zombie process after the tab disappears from the UI.
- **S-MAIN-08 (Medium / Compatibility):** Deprecated `webContents.canGoBack()` / `webContents.canGoForward()` used instead of `webContents.navigationHistory` in Electron 45 (`main.js:1680, 1683, ...`).
- **S-MAIN-09 (Medium / Functionality):** HTTP Basic Auth (`login` event) not handled; `viewSource` (`Ctrl+U`) and `fullscreen` auto-hiding chrome unimplemented; `disable-extension-support` (`main.js:1500`) does not call `clearAuthCache()`.
- **S-MAIN-10 (Low / Hardening):** `toastWindow` (`main.js:429`) lacks explicit `setWindowOpenHandler` and `will-navigate` guards (though `setIgnoreMouseEvents(true)` and strict CSP mitigate it).

### `shields.js`
- **S-SHIELD-01 (High / Correctness):** `isLocalHost()` (`shields.js:80-81`) checks `host.startsWith('fc') || host.startsWith('fd')` for IPv6 ULA without requiring `:`, so public domains starting with `fc` or `fd` (e.g., `fc2.com`, `fdic.gov`) are misclassified as local hosts and skipped by HTTPS-first!
- **S-SHIELD-02 (Medium / Security bypass):** `matchesDomain()` (`shields.js:42-46`) does not strip trailing dots on FQDNs (e.g., `doubleclick.net.`), allowing trailing-dot tracker URLs to bypass blocking and site-exception matching.
- **S-SHIELD-03 (Medium / Functionality):** HTTPS-first creates an infinite redirect loop if an HTTP site redirects `https://...` back to `http://...`.
- **S-SHIELD-04 (Medium / Compatibility):** `cleanTrackingParameters()` (`shields.js:53-71`) re-serializes all query parameters through `URLSearchParams`, potentially mutating encoding (`%20` vs `+`) on unrelated signed/OAuth parameters.
- **S-SHIELD-05 (Low / Accuracy):** `isMainFrame` runs URL cleaning and HTTPS-first even when `shieldsEnabled === false` or the site is in `shieldExceptions`; no Public Suffix List check for first-party vs third-party distinction.

### `extension-manager.js`
- **S-EXT-01 (High / Security):** `inspectUnpackedExtension()` (`extension-manager.js:38-56`) only reads `manifest.permissions` and `manifest.host_permissions`. MV2/MV3 extensions declaring `content_scripts[].matches` (e.g., `<all_urls>`), `optional_permissions`, or `optional_host_permissions` display `"No manifest permissions requested"` during install confirmation.
- **S-EXT-02 (Low / Compatibility):** UTF-8 BOM in `manifest.json` causes `JSON.parse` to throw.

### `keyboard-shortcuts.js`
- **S-KEY-01 (High / Usability & Data loss):** `resolveBrowserShortcut()` (`keyboard-shortcuts.js:17`) checks `if (!control) return null;` without rejecting `alt === true` (`Ctrl+Alt`). On Windows international layouts (German, French, Polish, Spanish, etc.), **AltGr** sets both `control` and `alt`, causing typing `@`, `{`, `[`, `]`, `}` to trigger destructive shortcuts (`Ctrl+W`, `Ctrl+Q`, `Ctrl+0`, `Ctrl+1..9`, etc.).
- **S-KEY-02 (Low / Compatibility):** `Ctrl++` on US keyboard without Shift produces `key: '='` (`keyboard-shortcuts.js:41` only maps `'='` when `shift` is true!).

### `navigation.js`
- **S-NAV-01 (Medium / Prototype lookup):** `SEARCH_ENGINES[searchEngine]` (`navigation.js:17, 48`) does not use `Object.hasOwn` / `Map`. Passing `'toString'` or `'constructor'` returns `Object.prototype` functions and produces `"undefined<query>"`.
- **S-NAV-02 (Low / Edge case):** Inputs like `"node.js"` or `"example.c"` or `"http:/example.com"` or URLs with userinfo (`https://trusted.com@evil.com`) need table-driven fuzz verification.

### `renderer.js`
- **S-UI-01 (Medium / Usability):** `addressInput` `keydown` (`renderer.js:2886`) does not check `event.isComposing`, so pressing Enter to confirm an IME candidate submits navigation prematurely.
- **S-UI-02 (Medium / Stability & A11y):** `renderTabs()` (`renderer.js:249`) calls `tabsElement.replaceChildren()` on every title/loading update, dropping keyboard focus from tab buttons and rebuilding all tab DOM nodes.
- **S-UI-03 (Low / Usability):** Adding a To-do item (`renderer.js:884`) calls `renderStartPageContent()`, re-rendering the start page and dropping focus from the To-do input.

---

## FALSE POSITIVE / HARDENING NOTES

- **FP-01 (`eslint-plugin-security` `detect-unsafe-regex` in `browser-store.js:100,106`):** Bounded IPv4 octet (`{3}`) and hostname label regexes; linear-time, no backtracking risk.
- **FP-02 (`eslint-plugin-security` `detect-non-literal-fs-filename` & `detect-object-injection`):** Most flagged sites use validated keys/paths (`Set`/`RegExp` checked) or test temp files; `navigation.js` `SEARCH_ENGINES` noted separately in `S-NAV-01`.
- **FP-03 (Electronegativity `REMOTE_MODULE_JS_CHECK`):** Electron 45 has no `@electron/remote` or `enableRemoteModule`.
- **FP-04 (Electronegativity `CSP_GLOBAL_CHECK` on `index.html` / `toast.html`):** `img-src 'self' data: file:` in `index.html` is intentional for user-chosen local wallpapers; `script-src 'self'` and `object-src 'none'` are strong.
- **FP-05 (Madge circular dependency check):** 0 circular dependencies across all 10 source files.
