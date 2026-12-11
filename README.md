<div align="center">
  <img src="assets/browser-icon.png" alt="Dino Browser icon" width="112" />
  <h1>Dino Browser</h1>
  <p><strong>A lightweight browser for Windows and Android.</strong></p>
  <p>
    <img src="https://img.shields.io/badge/platform-Windows-0078D4?logo=windows&logoColor=white" alt="Platform: Windows" />
    <img src="https://img.shields.io/badge/platform-Android-3DDC84?logo=android&logoColor=white" alt="Platform: Android" />
    <img src="https://img.shields.io/badge/engine-Electron%20%2B%20Chromium-47848F?logo=electron&logoColor=white" alt="Electron and Chromium" />
  </p>
  <p><a href="https://github.com/shubh26000/dino-browser/releases/latest"><strong>Download for Windows</strong></a> · <a href="https://github.com/shubh26000/dino-browser/releases/tag/android-preview-v0.5.0"><strong>Download Android preview</strong></a></p>
  <p>
    <a href="#features">Features</a> ·
    <a href="#patch-history">Patch history</a> ·
    <a href="#install-and-update-on-windows">Install &amp; Update</a> ·
    <a href="#privacy-at-a-glance">Privacy</a> ·
    <a href="#known-limitations">Limitations</a>
  </p>
</div>

Dino Browser shares a customizable start page, per-site sound controls, and privacy features across its Windows and Android editions. Each app uses its platform’s browser engine, controls, and encrypted storage.

## Platforms

| Edition | Source and build | Download |
| --- | --- | --- |
| Windows | Repository root · Electron and Chromium · [Build from source](#build-the-installer-from-source-developers) | [Windows 2.0.2 installer](https://github.com/shubh26000/dino-browser/releases/latest) |
| Android | [`android/`](android/) · Kotlin, Jetpack Compose, and Android WebView · [Build and run](android/README.md#build-and-run) | [Android 0.5.0 preview APK](https://github.com/shubh26000/dino-browser/releases/tag/android-preview-v0.5.0) |

Both editions ship through this repository’s Releases page. Windows tags use `v<version>`. Android preview tags use `android-preview-v<version>`, and signed Android release tags use `android-v<version>`.

## Windows at a glance

| | |
|---|---|
| **Platform** | Windows desktop |
| **App identity** | **Dino Browser** (`Dino Browser.exe`) |
| **Built with** | Electron and its bundled Chromium engine |
| **Windows installer** | [Latest GitHub release](https://github.com/shubh26000/dino-browser/releases/latest) |
| **Source on `main`** | 2.0.2 |
| **Data storage** | Browser library encrypted with Windows DPAPI; website storage is temporary by default |
| **Project status** | Early build; see the [manual QA checklist](MANUAL_QA.md) for verification status and known gaps |

## Features

| **Browse your way** | **Make the start page yours** |
|---|---|
| Tabs, address/search bar, back and forward, reload and stop, downloads manager (`Ctrl+J`), page source (`Ctrl+U`), page find, zoom, print, save page, and DevTools. | A built-in wallpaper gallery, custom photos, shortcuts, a clock, and optional widgets for bookmarks, recent pages, tasks, and notes. |

| **Keep control** | **Use the keyboard** |
|---|---|
| Temporary website sessions by default, encrypted history and bookmarks, per-site Shields controls, and clear privacy settings. | Familiar shortcuts for tabs, navigation, bookmarks, history, search, focus, and display controls. |

### Selected shortcuts

| Action | Shortcut |
|---|---|
| Focus the address bar | Ctrl+L or Alt+D |
| Back / forward history | Alt+Left / Alt+Right, 2-finger swipe right/left, or long-press Back/Forward |
| New / close / restore a tab | Ctrl+T / Ctrl+W / Ctrl+Shift+T |
| Move between tabs | Ctrl+Tab / Ctrl+Shift+Tab |
| Search open and recent tabs | Ctrl+Shift+A |
| Find in page | Ctrl+F; next/previous match: Ctrl+G / Ctrl+Shift+G |
| Bookmark this page | Ctrl+D |
| Open history / bookmarks | Ctrl+H / Ctrl+Shift+O |
| Reload / hard reload / stop | F5 or Ctrl+R / Ctrl+Shift+R / Escape |
| Zoom in / out / reset | Ctrl++ / Ctrl+- / Ctrl+0 |
| Toggle full screen | F11 |

### Start page and adaptive colors

Open **Wallpapers** on the start page to choose a built-in photo, a gradient, or your own image. Use **Settings** to change the default search engine. The start-page search shows the Google mark when Google is selected. See the [wallpaper credits](assets/wallpapers/CREDITS.md).

As you visit sites or switch tabs, the tab strip, toolbar, and address bar blend into the new site palette together. Reduce Motion applies the palette immediately. Sites without a usable color use your browser theme.

### Tabs and Settings

In 2.0.2, right-click a website tab to pin it or add it to a group. Click the group name to collapse or expand the group. Right-click the name to rename it. Pinned and grouped tabs reopen on startup. **Continue where you left off** also restores other tabs. Dino saves up to 20 tabs and prioritizes the active tab and pins. Private-window groups and pins last for that window's session.

Settings keeps search and section navigation within reach as you scroll. Search can find individual options such as Bing and Equalizer. The **Gestures** section contains touchpad setup and mouse controls.

### Touchpad navigation

Open **Settings → Gestures → Set up gestures** in 2.0.2 and try two swipes in each direction. In 2.0.1, find setup under **Appearance**. Dino measures the input and recommends a sensitivity. If it sees line-based scroll, setup can also recommend **Legacy touchpad compatibility**. Settings are saved when you choose **Apply recommendation**.

**Horizontal mouse wheel** is a separate option, off by default. Dedicated mouse Back and Forward buttons and Alt+Left/Right always use the same browser history. Drivers report scroll units or navigation commands. Multiple wheel events from a mouse can resemble a touchpad swipe.

### Sound

The Sound toolbar button appears while a tab plays audio. In 2.0.2, its floating panel sits above the page and keeps the page at its original size. Open **Settings → Sound** or press **Alt+Shift+S** to access the 10-band curve, presets, speaker and headphone profiles, and **Hold to compare**. Choose **Use EQ on this site** to start processing supported audio, or **Remember curve for this site** to keep a separate curve. Site exclusions and remembered curves are encrypted and cleared by **Clear browsing data**.

Eligible media uses a reversible audio route. Protected streams, calls, unsupported frames and page-owned Web Audio keep their original playback. Stereo width and headphone crossfeed use software processing. Virtual surround and output layouts depend on verified capabilities. The browser links to Windows Sound settings for system spatial audio.

## Privacy at a glance

- **Encrypted browser library:** History, bookmarks, settings, extension metadata, and start-page preferences use Windows DPAPI encryption. The app is designed to fail closed if encryption is unavailable.
- **Temporary site data by default:** Cookies and website storage are kept for the current run, so sites may sign out when the browser closes.
- **Extensions change that choice:** Local extension support requires a persistent session and retains cookies and site data between launches. Turning extension support off clears that profile.
- **No saved website passwords:** Password saving is not implemented.
- **Local Shields:** A small bundled set of ad and analytics hosts can be blocked. You can turn Shields off, add site exceptions, or add hostname rules.
- **Optional filter updates:** Remote filter lists are off by default. Search queries go to your selected search engine.
- **Camera and microphone in 2.0.2:** A secure top-level page in the active tab can request access. **Block** is the default, and **Allow once** expires when you reload or leave the page.

Read [PRIVACY.md](PRIVACY.md) for details, including what Shields does not protect against. Downloaded files and wallpaper image files themselves are not encrypted by the browser.

## Install and update on Windows

### First-time setup

1. Download the Windows setup executable from the [latest Dino Browser release](https://github.com/shubh26000/dino-browser/releases/latest).
2. Double-click the downloaded `.exe` and follow the Windows setup wizard. The default per-user installation works without administrator rights or a terminal.
3. Launch **Dino Browser** from the Desktop shortcut or Start Menu.

> **Upgrading from older Chromium Browser builds (`1.0.1`–`1.0.5`):** Because `1.0.6` completes the product rename from *Chromium Browser* to *Dino Browser*, download and run `Dino-Browser-Setup-1.0.6.exe` once. On first launch, Dino Browser automatically migrates your encrypted local library (`browser-data.enc`) if a previous `chromium-desktop-browser` profile exists.

### Automatic updates

Dino Browser checks for updates after startup and hourly while open. You can also go to **Settings → About → Check for updates**. Downloads run in the background.

- **Restart to update** saves your session, installs the downloaded update silently, and reopens Dino.
- **Close the last Dino window** to let a downloaded update install in the background. Your next launch uses the updated version.

You can upgrade from 2.0.0 through **Settings → About** using the same steps.

Starting with 2.0.2, the updater restores the saved session once when it opens the new version, then returns to your usual startup preference.

### Build the installer from source (developers)

1. Install [Node.js](https://nodejs.org/) and npm.
2. Open PowerShell in the project folder.
3. Run:
   - `npm ci`
   - `node node_modules/electron/install.js`
   - `npm run build:win`

### Windows release signing

The Windows installers for 2.0.1 and 2.0.2 are unsigned. For later versions, the [release workflow](.github/workflows/release-windows.yml) requires a configured publisher credential and verifies the app, installer, and updater publisher. Local development builds use `npm run build:win -- --publish never`.

## Patch history

### Patch 2.0.2 · Settings, tabs, and site permissions

- Redesigned Settings with pinned search, a dedicated Gestures section, and searchable Sound controls.
- Added pinned tabs, named collapsible groups, and startup restoration.
- Added page-scoped camera and microphone prompts for secure sites.
- Fixed Sound panel layering and teardown, private-window menu routing, and Back and Forward history regressions.
- Added post-update session restoration and release checks for signature, installer, and update behavior.

### Patch 2.0.1 · Silent Windows updates

- In-app updates apply without a setup wizard when you restart or close Dino.
- **Restart to update** saves your browser session before handing off to the installer.
- The 2.0.1 installer supports silent upgrades initiated by Dino Browser 2.0.0.

[Dino Browser 2.0.1 release and Windows download](https://github.com/shubh26000/dino-browser/releases/tag/v2.0.1)

### Patch 2.0 — 2.0.0

- **Privacy activity:** The Start Page keeps the privacy panel visible while shortcuts and widgets scroll above it.
- **Shortcuts:** Compact icon tiles show cached site favicons and retain their labels, editing controls, and keyboard shortcuts.
- **Toolbar:** A redrawn reload arrow still switches to Stop during navigation.

[Dino Browser 1.0.9](https://github.com/shubh26000/dino-browser/releases/tag/v1.0.9) bundled Patches 8–10 in one Windows installer and in-app update.

### Patch 10 — Start page and adaptive colors

Redesigned the start page around search, shortcuts, and a wallpaper gallery. Moved search-engine selection into Settings. Smoothed site-driven chrome colors across navigation and tab switches, and fixed a timing issue that could discard colors sampled from website stylesheets.

### Patch 9 — Sound equalizer

Added an opt-in, per-site 10-band equalizer with presets, speaker and headphone profiles, and a hold-to-compare control. Eligible playback recovers after audio output changes and preserves decoded surround channels. See the [Sound architecture notes](docs/audio/ARCHITECTURE.md) for compatibility and routing details.

### Patch 8 — Windows navigation gestures

Refined two-finger back and forward swipes, added setup for precision and legacy touchpad input, and kept horizontal mouse-wheel gestures optional. The edge feedback tracks the swipe and eases out when it ends. Back and Forward stay aligned with Chromium history during search and in-page navigation.

### Patch 7.5 — `1.0.8` ([`v1.0.8`](https://github.com/shubh26000/dino-browser/releases/tag/v1.0.8))
*Two-finger trackpad back/forward swipe gestures across standard and Private Windows.*

- Added Windows Precision Touchpad two-finger horizontal swipe navigation (right-swipe Back, left-swipe Forward) with a frosted/accent edge chevron overlay, `overscroll-behavior-x` respect, and horizontal scroll-container boundary protection, plus `browser-backward`/`browser-forward` `app-command` support across normal and Private Windows.

### Patch 7 — `1.0.7` ([`v1.0.7`](https://github.com/shubh26000/dino-browser/releases/tag/v1.0.7))
*Brave-parity Privacy Shields, UI/UX polish, YouTube playback performance (`F1`–`F5`), background auto-updates, and tab/bookmark favicon reliability.*

- **Privacy & Shields architecture (`P0`–`P3`):** Unified `webRequest` + cosmetic pipeline (`@ghostery/adblocker` + `tldts` PSL), third-party cookie blocking (`block_third_party` / `block_all`), bounce tracking & De-AMP rewriting, `Sec-GPC: 1` & referrer trimming, per-site script blocking, Best-effort YouTube ad pruning & fallback skipping, deterministic per-site farbling, offline URLhaus malware interstitials, Private Windows (`Ctrl+Shift+N`), Site Data Viewer, Clear-on-Exit controls, and local host-only Breakage Reporter.
- **YouTube loading & playback optimization (`perf/youtube` `F1`–`F5`):** Debounced DPAPI writes, cached incremental cosmetic selectors, fast-path `webRequest` and `policy-store` lookups, HTTP/V8 bytecode disk cache (`persistentHttpCache`) with ephemeral site-storage wipe, and navigation-scoped YouTube `preconnect` (`speculativePreconnect`), plus reproducible cross-browser benchmark scripts under `bench/`.
- **UI/UX polish, favicons & auto-updates:** Blended active tab strip, adaptive site-theme text contrast (`check:theme-contrast`), floating Shields / Chrome-style Bookmark / Extensions / Browser Menu popovers, Start Page unified stats card, synced Settings sidebar highlight, `+` button placement after tabs, closing the window when closing the last tab, PNG-preferred favicon decoding with SPA retention and same-site bookmark icon backfill, plus hourly background update downloads with silent auto-install on browser exit.

### Patch 6 — `1.0.6` ([`v1.0.6`](https://github.com/shubh26000/dino-browser/releases/tag/v1.0.6))
*Full **Dino Browser** rebrand, GUI Windows installer, Downloads manager, and 20-bug audit (`BUG-001`–`BUG-020`).*

- **App & installer branding:** Renamed the packaged executable (`Dino Browser.exe`), Start Menu & Desktop shortcuts, window title, About view, and installer artifact (`Dino-Browser-Setup-1.0.6.exe`) from *Chromium Browser* to **Dino Browser**, with automatic one-time migration of prior `browser-data.enc` profiles.
- **Interactive Windows setup wizard:** Switched the NSIS installer to a full setup wizard (`oneClick: false`, configurable install path, per-user by default) so end users can install directly from the downloaded `.exe` without a terminal.
- **Security & privacy fixes:** Added deny-by-default session permission handlers (`BUG-001`); surfaced `content_scripts[].matches` and optional extension permissions during review (`BUG-002`) with UTF-8 BOM manifest support (`BUG-018`); fixed Shields IPv6 ULA prefix false positives (`fc2.com`, `fdic.gov`, `BUG-006`), trailing-dot FQDN bypasses (`BUG-009`), raw query encoding preservation (`BUG-010`), and respecting Shields-off/site exceptions on `mainFrame` (`BUG-012`).
- **Core features & stability:** Implemented the Downloads manager (`Ctrl+J` + Settings → Downloads, `BUG-005`), safe `view-source:` for HTTP/HTTPS (`Ctrl+U`, `BUG-013`), F11 fullscreen top-edge auto-hiding chrome (`BUG-014`), session persistence for `"Continue where you left off"` on window close (`BUG-003`), single-instance lock with second-launch focus/URL handoff (`BUG-004`), Windows AltGr (`Ctrl+Alt`) shortcut protection (`BUG-007`), and prototype-safe search-engine lookup (`BUG-011`).
- **Electron 45, accessibility & CI:** Migrated to `safeStorage.*Async` (`{ result }` unwrap) and `webContents.navigationHistory` (`BUG-016`), deferred `setVisualZoomLevelLimits` to `did-finish-load` (`BUG-015`), resolved all `axe-core` critical/serious/contrast ARIA violations across all 8 internal pages (`BUG-008`, `BUG-017`, `BUG-019`), added an IME `isComposing` Enter guard and devDependency audit fixes (`BUG-020`), and added the `fast-check` + Playwright E2E suite and Windows CI workflow (`.github/workflows/ci.yml`).

### Patch 5 — `1.0.5` ([`v1.0.5`](https://github.com/shubh26000/dino-browser/releases/tag/v1.0.5))
*In-app Windows self-updater and automated GitHub release workflow.*

- Added `electron-updater` background update checks, download progress reporting in **Settings → About**, and explicit **Restart to update** activation.
- Added `.github/workflows/release-windows.yml` to build and publish NSIS installer assets automatically on `v*` tags.
- Merged the redesigned `ui/redesign` branch into `main` and reconciled README release documentation.

### Patch 4 — `1.0.4`
*Dino Browser UI redesign, Start Page customization, and native overlay status toasts.*

- Built the semantic theme and token system (`tokens.css`) with light, dark, Aurora, Ember, Dino Green, and High-Contrast themes plus automated `check:theme-contrast` verification.
- Redesigned the Start Page with live customization drawers, local wallpapers, configurable shortcuts, weekly Shields chart, tasks, and notes widgets.
- Polished Settings navigation, search filtering, unified destructive confirmation dialogs with explicit focus handling, and native overlay toast notifications above web pages (`toast.js`).

### Patch 3 — `1.0.3`
*Native popup layering over live web pages and repository documentation.*

- Moved browser menu, Shields, and Extensions panels out of clipped DOM overlays into native overlay layers so menus appear cleanly above active `WebContentsView` surfaces.
- Documented the Dino Browser repository, privacy model, and manual verification checklist.

### Patch 2 — `1.0.2`
*Website navigation rendering fix.*

- Fixed `setBackgroundColor` being called on `WebContents` instead of its containing `WebContentsView`, unblocking live website rendering across tabs.

### Patch 1 — `1.0.1`
*Initial desktop browser foundation.*

- Built the core Electron + Chromium frameless browser shell with custom tab strip, omnibox search/navigation, DPAPI-encrypted bookmarks/history/settings (`browser-store.js`), temporary site sessions, starter Shields blocking (`shields.js`), keyboard shortcuts (`keyboard-shortcuts.js`), and local unpacked extension support (`extension-manager.js`).

## Develop and check

From the project folder:

- **Start the app:** npm start
- **Run automated tests:** npm test
- **Build the Windows installer:** npm run build:win

Interactive Windows checks are tracked in [MANUAL_QA.md](MANUAL_QA.md). The checklist includes keyboard and pointer workflows, accessibility, display scaling, privacy behavior, navigation failures, and performance checks.

## Known limitations

This is an early Electron browser build, and it does not implement every Chromium feature.

- Private Windows use an isolated temporary session. The browser does not offer multiple regular windows.
- Site permission prompts in 2.0.2 cover camera and microphone. The tab strip is horizontal and each tab stays in its original window.
- Extensions are experimental and limited to user-selected unpacked Manifest V2/V3 folders. There is no Chrome Web Store, CRX, extension action popup, or full Chrome extension API support.
- Shields includes cosmetic filtering, optional remote lists and custom ABP-style rules. Coverage and compatibility vary by site.
- Start-page bandwidth and time savings are estimates, not measurements.
- Automatic updates require an installed, packaged build and a published GitHub release; `npm start` development runs do not update.

See [MANUAL_QA.md](MANUAL_QA.md) for the broader gap list and outstanding manual checks.

## Project files

- [Privacy notes](PRIVACY.md)
- [Manual QA checklist](MANUAL_QA.md)
- [Gesture navigation architecture](docs/gestures/ARCHITECTURE.md) and [Touchpad manual QA](docs/gestures/MANUAL_QA.md)
- [Build and source](https://github.com/shubh26000/dino-browser)

---

<div align="center">
  <sub>Built for Windows · Electron + Chromium</sub>
</div>
