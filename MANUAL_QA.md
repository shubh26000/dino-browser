# Manual QA checklist

## Self-updates (1.0.5+ packaged builds)

- [ ] On a disposable Windows profile, install the older build and make a higher
  version available through an isolated test feed with generated `latest.yml` metadata.
- [ ] Verify the packaged app checks for updates after startup and can also check
  from Settings → About; development runs should clearly report that updates
  require an installed build.
- [ ] Verify a current install reports up to date, and an offline or unavailable
  release reports a recoverable error without interrupting browsing.
- [ ] Confirm a newer installer downloads in the background and Settings → About
  reports download progress.
- [ ] Verify both install paths in separate runs. Click **Restart to update**
  after a completed download, then repeat by closing the browser normally.
  For a per-user install, verify that neither path shows the setup wizard.
  The restart path reopens Dino itself. The close path applies the update
  in the background for the next launch.
- [ ] Verify browser data, bookmarks, and the existing per-user install survive
  an in-app update. Test an interrupted download and retry after reconnecting.
- [ ] Confirm Windows SmartScreen/signing behavior for the current unsigned
  installer; configure Authenticode signing before treating releases as trusted.

## Run status

- [x] In the installed 1.0.3 app, open example.com and verify the Shields,
  Extensions, and three-dot menus appear above the active web page.
- [x] Install and launch the 1.0.4 app; the start page rendered successfully.
- [ ] On 1.0.4, verify the toast overlay and menu behavior over a live web page;
  this source review did not exercise those interactions.
- [ ] Complete interactive QA on Windows (dev `npm start` launches cleanly
  outside restricted Windows terminal sandboxes; see note below).
- [ ] Capture light, dark, high-contrast, compact, and 200% scale screenshots.
- [ ] Run a screen-reader pass (NVDA) and physical multi-DPI/IME checks.
- [ ] Record startup, new-tab, tab-switch, and Shields before/after measurements.

Automated verification (5 Dec 2026): 42 unit and fast-check fuzz tests pass,
61 contrast checks pass, ESLint (0 errors) passes, and Playwright + Electron
E2E, adversarial security, fault-injection, and axe-core accessibility suites
pass. Note: `npm start` inside a restricted Windows sandbox exits with
`0x80000003` (`STATUS_BREAKPOINT`) unless `--no-sandbox` is passed, and fresh
`npm ci` requires `node node_modules/electron/install.js` before first launch.
## Windows keyboard

- [ ] Ctrl+T, Ctrl+W, Ctrl+Shift+T create, close, and restore tabs.
- [ ] Ctrl+Tab, Ctrl+Shift+Tab, Ctrl+PgDn/PgUp, Ctrl+1–8, and Ctrl+9 switch tabs.
- [ ] Ctrl+Shift+A searches tabs and lists recently closed tabs.
- [ ] Ctrl+L, F6, and Alt+D focus the address bar; F6 cycles through browser chrome,
  bookmarks, and page; Shift+F6 cycles backward.
- [ ] Alt+Left/Right, F5, Ctrl+R, Ctrl+Shift+R, and Escape navigate, reload,
  hard-reload, and stop.
- [ ] Alt+Home opens the start page. Ctrl+Enter appends `.com`; Alt+Enter opens
  the address in a new tab.
- [ ] Ctrl+D and Ctrl+Shift+D bookmark the current page and all open web tabs.
- [ ] Ctrl+F, Ctrl+G, and Ctrl+Shift+G find text and move through matches.
- [ ] Ctrl+P, Ctrl+S, F12/Ctrl+Shift+I, Ctrl+Plus/Minus/0, F11, Ctrl+Shift+B,
  Ctrl+H, Ctrl+J, Ctrl+Shift+Delete, Ctrl+Shift+O, and Ctrl+, perform their
  documented actions.
- [ ] Ctrl+N and Ctrl+Shift+N clearly report that multiple and private windows
  are not supported. Ctrl+U opens a `view-source:` tab for HTTP/HTTPS pages.

## Pointer, touchpad, and tabs

- [ ] Middle-click closes a tab; middle-clicking the new-tab button opens a tab.
- [ ] Dragging a tab reorders it; scrolling over the tab strip scrolls its tab list.
- [ ] Double-clicking empty tab-strip space maximizes/restores the window.
- [ ] Right-clicking a tab offers new, reload, close, and close-other-tabs actions.
- [ ] Right-clicking a bookmark offers open and remove actions.
- [ ] Page context menus show safe link actions, text search/copy, editing actions,
  navigation, reload, and Inspect where applicable.
- [ ] Ctrl-click/Shift-click links, middle-click links, and two-finger back/forward
  behave acceptably on Windows touchpads.
- [ ] Pinch zoom works between 100% and 300%; touch long-press opens the page menu.
- [ ] Dragging links/files onto tabs, dragging tabs between windows, and tab groups
  are documented as unsupported.

## Accessibility and display

- [ ] Every toolbar button and tab has a useful accessible name, state, and role.
- [ ] The full browser can be operated without a mouse; focus order remains visible
  and logical across toolbar, bookmarks, dialogs, and page content.
- [ ] High Contrast and Reduce Motion settings persist and apply immediately.
- [ ] Verify Dino Browser opens **maximized** automatically on launch, with tabs and the address bar immediately accessible.
- [ ] Click `+` to open a New Tab, close it with `×` (both from Home and from an open website tab), click the address bar, and verify you can immediately type and navigate without focus getting stuck in the previous `WebContentsView`.
- [ ] Verify the New Tab start page displays **one unified Stats card** (`Trackers & ads blocked`, `Bandwidth saved (est.)`, `Time saved (est.)` + 7-day chart).
- [ ] Open a light site and a dark site with `<meta name="theme-color">` and verify the toolbar and active tab smoothly adapt with crisp readable text contrast (and revert cleanly on `New tab`).
- [ ] Click the **Shields** toolbar button to open the interactive Brave-style Shields popover panel; verify site toggle, blocked counter pill, **Block scripts**, **Block fingerprinting**, **Cookie policy**, **Forget me when I close this site**, **Block YouTube ads**, **Filter lists**, **Global Settings**, **Save local breakage report**, and that a **second click** closes the panel cleanly.
- [ ] Open a **Private Window** (`Ctrl+Shift+N` or Browser menu → *New private window*); verify the purple Private theme badge and honest non-Tor notice, verify cookies and history do not leak to the standard window, and close it cleanly.
- [ ] Optional live check (manual, subject to network/bot checks): open a public video on `youtube.com` with Shields **Standard** (`youtubeAdBlocking` ON) and verify `ytd-ad-slot-renderer` banners are hidden and pre-roll/player ads are skipped/mitigated best-effort without breaking playback; toggle `Block YouTube ads` OFF in Shields and verify the override takes effect after reload.
- [ ] Check all 8 internal pages (`home`, `history`, `bookmarks`, `settings`, `shields`, `extensions`, `tab-search`, `downloads`) across themes and `720px` width.

## Persistence, privacy, and errors

- [ ] Default startup opens the start page. "Continue where you left off" restores
  up to 20 HTTP/HTTPS tabs and the selected web tab.
- [ ] Default website cookies, Service Workers, IndexedDB, LocalStorage, and CacheStorage remain ephemeral (cleared at startup and exit unless extension support is enabled), while **Keep HTTP & script cache across restarts** (`persistentHttpCache`, ON by default) and **Allow network prediction & preconnect** (`speculativePreconnect`, ON by default) can both be toggled OFF in Settings → Privacy and security.
- [ ] Disabling `persistentHttpCache` and `extensionSupportEnabled` clears cookies, site data, auth cache, and HTTP cache before returning to the memory-only `browser-session`.
- [ ] History, bookmarks, settings, site overrides, and extension metadata remain
  encrypted with Windows DPAPI.
- [ ] Clear-data checkbox, **Clear on exit** toggles, **Forget this site when I close it**,
  and **Manage cookies & site data** per-site clearing preserve bookmarks and settings while clearing selected origins/cookies.
- [ ] Check offline navigation, DNS failure, connection reset, certificate failure,
  local URLhaus malware interstitial + explicit bypass, blocked requests, crashed tabs, and HTTP-first fallback.
- [ ] Verify no hidden telemetry calls exist in `--log-net-log`; outbound connections match `PRIVACY.md` Section 1.

## Performance and security

- [ ] Run `node test/privacy/perf-benchmark.js` and record cold parse, warm cache deserialize, and match latency.
- [ ] Review Electron sandbox, context isolation, CSP, safe navigation allowlists, isolated `cosmetic-preload.js`, `shields-panel` IPC checks, and DPAPI storage after each code change.

## Sound

- Follow the [Sound hardware checklist](docs/audio/MANUAL_QA.md) for speaker, headphone, Bluetooth and protected-stream checks.
- Run `npm run test:audio-offline` and `node test/audio/sound-e2e.js` for generated-signal and browser regressions.

## Current Electron gaps

Tor network windows (explicitly out of scope in Electron), cloud Safe Browsing APIs, native Chrome per-site permission grant prompts (permissions stay denied quietly except page fullscreen), tab groups, vertical tabs, extension action popups, cross-window tab movement, and browser sync are not implemented. The extension manager is limited to unpacked local folders and Electron's supported extension APIs.
