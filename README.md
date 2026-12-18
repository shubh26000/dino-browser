<div align="center">
  <img src="assets/browser-icon.png" width="104" alt="Dino Browser icon">
  <h1>Dino Browser</h1>
  <p>A browser for Windows, Android and Apple Silicon Macs with a customizable start page, per-site privacy controls and a built-in equalizer.</p>
  <p>
    <a href="https://github.com/shubh26000/dino-browser/releases/latest"><strong>🖥️ Download for Windows</strong></a>
    ·
    <a href="#macos"><strong>🍎 macOS 2.0.6 preview</strong></a>
    ·
    <a href="https://github.com/shubh26000/dino-browser/releases/download/android-v0.6.14/Dino-Browser-Android-0.6.14-preview.apk"><strong>📱 Download Android 0.6.14 preview</strong></a>
  </p>
  <p>
    <a href="https://github.com/shubh26000/dino-browser/actions/workflows/ci.yml"><img src="https://github.com/shubh26000/dino-browser/actions/workflows/ci.yml/badge.svg?branch=main" alt="Windows CI status"></a>
    <a href="https://github.com/shubh26000/dino-browser/actions/workflows/android.yml"><img src="https://github.com/shubh26000/dino-browser/actions/workflows/android.yml/badge.svg?branch=main" alt="Android CI status"></a>
  </p>
  <p>
    <a href="#screenshots">📸 Screenshots</a> ·
    <a href="#install">Install</a> ·
    <a href="#windows">🖥️ Windows</a> ·
    <a href="#macos">🍎 macOS</a> ·
    <a href="#android">📱 Android</a> ·
    <a href="#build-and-test">🛠️ Build and test</a> ·
    <a href="#documentation">Docs</a>
  </p>
</div>

## Screenshots

<table>
  <thead>
    <tr>
      <th>🖥️ Windows 2.0.2</th>
      <th>📱 Android preview</th>
    </tr>
  </thead>
  <tbody>
    <tr><th colspan="2" align="left">🎨 Start page</th></tr>
    <tr>
      <td align="center" valign="top"><a href="docs/screenshots/windows-start-page.png"><img src="docs/screenshots/windows-start-page.png" width="660" alt="Dino Browser on Windows showing the Forest Falls start page, address bar, shortcuts, and privacy activity widget"></a></td>
      <td align="center" valign="top"><a href="android/docs/screenshots/dino-redwood-start.webp"><img src="android/docs/screenshots/dino-redwood-start.webp" width="190" alt="Dino for Android showing the Redwood Mist wallpaper, clock, shortcuts, and glass dock"></a></td>
    </tr>
    <tr><th colspan="2" align="left">⚙️ Settings</th></tr>
    <tr>
      <td align="center" valign="top"><a href="docs/screenshots/windows-settings.png"><img src="docs/screenshots/windows-settings.png" width="660" alt="Windows Settings showing searchable navigation, appearance themes, toolbar density, and accent colors"></a></td>
      <td align="center" valign="top"><a href="android/docs/screenshots/dino-glass-settings.png"><img src="android/docs/screenshots/dino-glass-settings.png" width="190" alt="Dino Glass Settings with direct access to Updates, search engine, and start-page customization"></a></td>
    </tr>
    <tr><th colspan="2" align="left">🎚️ Equalizer</th></tr>
    <tr>
      <td align="center" valign="top"><a href="docs/screenshots/windows-equalizer.png"><img src="docs/screenshots/windows-equalizer.png" width="660" alt="Windows Sound settings showing the ten-band equalizer, Rock preset, and frequency curve"></a></td>
      <td align="center" valign="top"><a href="android/docs/screenshots/dino-glass-sound.png"><img src="android/docs/screenshots/dino-glass-sound.png" width="190" alt="Dino Glass Sound panel showing the Rock equalizer curve, compare control, and frequency sliders"></a></td>
    </tr>
  </tbody>
</table>

Click a screenshot to view it at full size. [Windows wallpaper credits](assets/wallpapers/CREDITS.md) · [Android wallpaper credits](android/WALLPAPER_CREDITS.md).

## Install

| Edition | Current download | Setup |
| --- | --- | --- |
| **Windows** · Electron and Chromium | [2.0.5 release](https://github.com/shubh26000/dino-browser/releases/tag/v2.0.5) | Run the `.exe` installer. In-app updates install when you restart or close Dino. |
| **macOS** · Apple Silicon only | [2.0.6 preview DMG](https://github.com/shubh26000/dino-browser/releases/download/macos-v2.0.6-preview/Dino-Browser-2.0.6-macOS-arm64-preview.dmg) · [ZIP](https://github.com/shubh26000/dino-browser/releases/download/macos-v2.0.6-preview/Dino-Browser-2.0.6-macOS-arm64-preview.zip) · [SHA-256](https://github.com/shubh26000/dino-browser/releases/download/macos-v2.0.6-preview/SHA256SUMS) | macOS 13 or later. [Read the signing and installation notes](#macos) before downloading. |
| **Android** · Kotlin, Jetpack Compose, and Android WebView | [0.6.14 preview](https://github.com/shubh26000/dino-browser/releases/tag/android-v0.6.14) · [SHA-256](https://github.com/shubh26000/dino-browser/releases/download/android-v0.6.14/Dino-Browser-Android-0.6.14-preview.apk.sha256) | Android 8.0 or newer. Preview 0.6.15 is on hold following a Play Protect warning. Keep Play Protect enabled. |

**Windows updates.** Dino checks for updates in the background when **Check for updates automatically** is enabled in **Settings → Privacy and security**. You can also check immediately under **Settings → About**. When an update is ready, close Dino or choose **Restart to update**. Dino saves your open tabs and restores them on the first launch after the update.

<details>
<summary>Upgrading from Chromium Browser 1.0.1–1.0.5</summary>

Run [the Dino Browser 1.0.6 installer](https://github.com/shubh26000/dino-browser/releases/tag/v1.0.6) once to migrate your browser library from the old Chromium Browser profile. Then install the current Windows release.

</details>

## Windows

Dino for Windows uses Electron and Chromium. Settings puts search and a section sidebar within reach while you scroll.

- 🎨 **Start page and appearance.** Choose a gallery wallpaper, gradient, or your own photo from **Wallpapers**. Add shortcuts with the **+** tile, pin useful widgets, and choose themes, accent colors, or adaptive toolbar colors.
- 🗂️ **Tabs and navigation.** Pin tabs, organize them into collapsible groups, and pick up where you left off. **Settings → Gestures → Set up gestures** calibrates two-finger Back and Forward swipes. Mouse side buttons, optional horizontal-wheel navigation, and keyboard shortcuts use the same history.
- 🎧 **Sound.** Open **Sound** during playback and choose **Use EQ on this site**. Adjust the ten bands, pick a preset or output profile, and hold to compare with the original signal. The desktop editor also provides volume boost, night mode, headphone crossfeed, and output controls for supported media.
- 🛡️ **Privacy and permissions.** Use isolated private windows, configurable Shields, site exceptions, and one-time camera and microphone prompts for secure sites. Bookmarks, history, and settings are stored locally using Windows DPAPI encryption.
- 📚 **Browsing tools.** Manage bookmarks, history, and downloads, find text on a page, zoom, save and print pages, view source, or open developer tools. Experimental extension support accepts local unpacked folders. The packaged app can install published updates on restart or exit.

<details>
<summary>Windows keyboard shortcuts</summary>

| Action | Shortcut |
| --- | --- |
| Focus the address bar | `Ctrl+L` or `Alt+D` |
| New, close, or reopen a tab | `Ctrl+T`, `Ctrl+W`, or `Ctrl+Shift+T` |
| Search open and recent tabs | `Ctrl+Shift+A` |
| Back or forward | `Alt+Left` or `Alt+Right` |
| Find in page | `Ctrl+F` |
| Bookmark this page | `Ctrl+D` |
| Open downloads | `Ctrl+J` |
| Open Sound controls | `Alt+Shift+S` |

</details>

### Windows patch history

| Patch | Highlights |
| --- | --- |
| [2.0.5](https://github.com/shubh26000/dino-browser/releases/tag/v2.0.5) | Restores the correct page in long sessions. Clearing the cache keeps saved equalizer settings. Clearing finished downloads keeps active transfers during network interruptions. |
| [2.0.4](https://github.com/shubh26000/dino-browser/releases/tag/v2.0.4) | Shields, Extensions, the browser menu, and bookmark panels open at their final size and stay anchored under their buttons. Panels also reopen faster after dismissal. |
| [2.0.3](https://github.com/shubh26000/dino-browser/releases/tag/v2.0.3) | Smoother tab and menu motion, wallpaper crossfades, and improved site-color transitions with Reduce motion support. Fixes Settings → About navigation, equalizer contrast, and YouTube Shields hiding playback notices. |
| [2.0.2](https://github.com/shubh26000/dino-browser/releases/tag/v2.0.2) | Searchable Settings, tab grouping and restoration, one-time site permissions, and improved Sound panel and navigation behavior. |
| [2.0.1](https://github.com/shubh26000/dino-browser/releases/tag/v2.0.1) | Silent updates on restart or exit and session handoff during upgrades. |
| [2.0.0](https://github.com/shubh26000/dino-browser/releases/tag/v2.0.0) | Compact shortcut tiles, improved start-page privacy layout, and a redrawn reload button. |
| [1.0.9](https://github.com/shubh26000/dino-browser/releases/tag/v1.0.9) | Patches 8–10 combined gesture calibration, per-site Sound controls, and the wallpaper-focused start page with smoother site colors. |
| 1.0.1–1.0.8 | The desktop browser foundation, Dino rebrand, Windows installer and updater, Shields expansion, and precision touchpad navigation. |

## macOS

The [2.0.6 preview](https://github.com/shubh26000/dino-browser/releases/tag/macos-v2.0.6-preview) runs on **Apple Silicon Macs (M1 or newer) with macOS 13 or later**. It includes native window controls, Command shortcuts, Dock reopening and Keychain-backed profile encryption.

> [!IMPORTANT]
> This preview is ad hoc signed. It lacks an Apple Developer ID signature and notarization, so Gatekeeper may block it. Keep macOS security protections enabled.

Open the DMG and drag Dino Browser into Applications, or extract the ZIP and move the app there. Both downloads contain the same app.

**Updating from 2.0.5** requires a manual install. Starting with 2.0.6, Dino checks GitHub shortly after launch and hourly, then downloads newer Apple Silicon DMGs and verifies their size and SHA-256. Choose **Settings → About → Open installer**, quit Dino and drag the new app into Applications. You can turn off background checks in **Settings → Privacy and security**. Ad hoc previews require this final installation step.

**Liquid Glass** brings macOS vibrancy to the toolbar and translucent surfaces to the start page and Settings. Choose **Clear**, **Balanced** or **Solid** in **Settings → Appearance**. High contrast and reduced effects take priority.

The [Apple Silicon build](https://github.com/shubh26000/dino-browser/actions/runs/50279653103) passed 115 unit tests and packaged checks for navigation, session and bookmark recovery, downloads and private browsing. See the [Mac build guide](https://github.com/shubh26000/dino-browser/blob/macos-v2.0.6-preview/docs/macos/ROADMAP.md) for source builds and remaining hardware checks.

## Android

Dino for Android uses Kotlin, Jetpack Compose, and Android WebView. Classic, Bottom, and Compact layouts float their bottom controls over the page, so opening the menu or collapsing the dock keeps the page at the same size. See the [Android guide](android/README.md#dino-glass-0614-preview) for screenshots and update instructions.

<table>
  <tr><th>Bookmarks</th><th>Tab grid</th><th>Tab list</th></tr>
  <tr>
    <td><a href="android/docs/screenshots/dino-glass-bookmarks.png"><img src="android/docs/screenshots/dino-glass-bookmarks.png" width="205" alt="Saved sites sorted by newest with title and domain"></a></td>
    <td><a href="android/docs/screenshots/dino-glass-tabs.png"><img src="android/docs/screenshots/dino-glass-tabs.png" width="205" alt="Tab previews with the active tab outlined in mint"></a></td>
    <td><a href="android/docs/screenshots/dino-glass-tab-list.png"><img src="android/docs/screenshots/dino-glass-tab-list.png" width="205" alt="Compact tab list with the current page marked"></a></td>
  </tr>
</table>

- 🎨 **Start page and appearance.** Redwood Mist is the default wallpaper on fresh installs and upgrades from the stock Desert Dusk layout. Open **Customize** for the wallpaper gallery, clock, shortcuts, and widgets. Website colors can tint the address bar and dock with a smooth transition.
- 🔖 **Bookmarks.** Hold the bookmark icon on a website to browse saved pages. Search by title, address, or folder, sort by newest or A–Z, and open a saved site in a new tab from its menu.
- 🗂️ **Tabs and navigation.** Switch between preview cards and a compact list, search open tabs, and spot the current page by its highlighted border. Pin, group, reorder, and reopen tabs. **Settings → Gestures → Run gesture setup** recommends a swipe distance after three practice swipes.
- 🎧 **Sound.** Open **Menu → Sound** on a website to enable the per-site ten-band equalizer. Use presets, speaker and headphone profiles, a live output meter, and hold-to-compare. Custom presets support JSON transfer. Supported media can use Android playback controls and fullscreen picture-in-picture.
- 🛡️ **Privacy and permissions.** Private tabs use isolated WebView profiles on supported devices. Shields supports host lists and tracking-parameter cleanup, and regular secure sites can request camera or microphone access when prompts are enabled. The local browser library uses an Android Keystore-backed key.
- 📚 **Browsing and data tools.** Manage history, bookmarks, and downloads, find text on a page, switch to the desktop site, and print, share, or archive pages. Settings includes per-site overrides, HTML bookmark transfer, encrypted backups, diagnostics, and same-origin signed-in downloads.

Temporary site storage is the default on both editions. Protected media and streams that WebView cannot capture keep their original playback. [Windows privacy notes](PRIVACY.md) · [Android privacy notes](android/PRIVACY.md).

### Android patch history

| Build | Highlights |
| --- | --- |
| 0.6.15 · on hold | Google Play Protect blocked installation during the in-app upgrade test. The release is paused while we investigate. Keep Play Protect enabled. |
| [0.6.14 preview](https://github.com/shubh26000/dino-browser/releases/tag/android-v0.6.14) | Search and sort bookmarks, open saved sites in new tabs, and switch between tab previews and a compact list. Fixes queued Undo prompts and equalizer cleanup. |
| [0.6.13 preview](https://github.com/shubh26000/dino-browser/releases/tag/android-v0.6.13) | Shields filters YouTube player ad data and sponsored placements. Settings keeps its rounded glass panels while removing rectangular rendering artifacts. |
| [0.6.12 preview](https://github.com/shubh26000/dino-browser/releases/tag/android-v0.6.12) | Restores normal website zoom on upgrade, brings common Settings actions forward, adds a long-press search engine picker, and smooths browser panels and tab transitions. |
| [0.6.11 preview](https://github.com/shubh26000/dino-browser/releases/tag/android-v0.6.11) | Page zoom preserves website layouts, Dino Menu can reset an enlarged site to 100%, and browser dialogs stay on Android’s UI thread. |
| [0.6.10 preview](https://github.com/shubh26000/dino-browser/releases/tag/android-v0.6.10) | Redwood Mist start page with a larger clock and compact shortcuts, a floating dock that preserves page height, and smoother site colors and loading progress. |
| [0.6.7 preview](https://github.com/shubh26000/dino-browser/releases/tag/android-v0.6.7) | Liquid glass in Android Settings, frosted detail panels, and light, dark, and reduced-glass appearances. |
| 0.6.6 source preview | Tab preview transitions, drag-responsive sheets, smoother dock, Settings and wallpaper motion, and Reduced Motion and Off controls. Includes the wallpaper gallery, glass intensity fixes, and high-refresh support from local preview 0.6.5. |
| [0.6.4 preview](https://github.com/shubh26000/dino-browser/releases/tag/android-v0.6.4) | Wallpaper-first start page, slim dock with Search, frosted popover menu, and simpler Settings and tab cards. |
| [0.6.3 preview](https://github.com/shubh26000/dino-browser/releases/tag/android-v0.6.3) | Full-width bottom dock, action-first Dino Menu, icon shortcuts, and in-app updating from the public Android preview. |
| 0.6.2 development build | Dino Glass refresh, collapsing browser dock, frosted website overlays, tab card transitions, and searchable grouped Settings. |
| [0.5.0 preview](https://github.com/shubh26000/dino-browser/releases/tag/android-preview-v0.5.0) | Public debug preview with wallpaper selection, tab groups, gesture calibration, Sound profiles, picture-in-picture, filter lists, and diagnostics. |
| 0.4.0 development build | Isolated private profiles, per-site equalizer, APK updater flow, site overrides, HTML bookmark transfer, and encrypted backups. |
| 0.3.0 development build | Bottom Control Panel, searchable Settings and command actions, customizable controls, and site-level Shields. |
| 0.2.0 development build | Native browser, Android WebView navigation, tab grid, downloads, bookmarks, and an encrypted local library. |

## Build and test

### Build for Windows

The Windows app lives at the repository root. From PowerShell with Node.js 22 and npm:

```powershell
npm ci
node node_modules/electron/install.js
npm start
```

Run `npm run lint`, `npm test`, and `npm run check:theme-contrast` to check changes. Build a local installer with `npm run build:win -- --publish never`. The installer is written to `dist/`. See the [Windows QA checklist](MANUAL_QA.md).

### Build for Android

Open [`android/`](android/) in Android Studio. Use JDK 21, Android SDK 37.2, and Build Tools 37.0.0. Select the `githubDebug` variant to run the preview on a device or emulator.

```powershell
cd android
.\gradlew.bat :app:assembleGithubDebug
.\gradlew.bat ktlintCheck testDebugUnitTest :app:lintGithubDebug :app:lintPlayDebug
.\gradlew.bat :data:connectedDebugAndroidTest :app:connectedGithubDebugAndroidTest
```

Run the connected tests with an emulator or Android device attached. The GitHub debug APK is written to `android/app/build/outputs/apk/github/debug/` relative to the repository root. See the [Android build guide](android/README.md#build-and-run) and [emulator QA checklist](android/MANUAL_QA.md).

## Releases

| Channel | Tag | Notes |
| --- | --- | --- |
| Windows | `v<version>` | The shared repository’s [latest release](https://github.com/shubh26000/dino-browser/releases/latest) serves the Windows installer and in-app updater. |
| macOS preview | `macos-v2.0.6-preview` | Apple Silicon DMG and ZIP with SHA-256 checksums. Automatic checks and verified downloads, with manual installation. |
| Android preview | `android-v0.6.14` | The APK uses the existing debug preview certificate. The checksum and update manifest support in-app upgrades. |
| Android production | `android-v<version>` | Signing credentials and production update delivery are pending. See the [Android release guide](android/README.md#releases). |

The Windows 2.0.5 installer is unsigned. See the [Windows release workflow](.github/workflows/release-windows.yml) for publisher verification on signed builds.

Browse all published builds in the [release archive](https://github.com/shubh26000/dino-browser/releases).

## Documentation

| Topic | Windows | Android |
| --- | --- | --- |
| Features and limitations | [Windows QA and compatibility](MANUAL_QA.md#current-electron-gaps) | [Android guide and known gaps](android/README.md#known-gaps) |
| Privacy | [Windows privacy notes](PRIVACY.md) | [Android privacy notes](android/PRIVACY.md) |
| Settings and controls | [Touchpad guide](docs/gestures/MANUAL_QA.md) · [Sound architecture](docs/audio/ARCHITECTURE.md) | [Settings reference](android/SETTINGS.md) |
| Wallpaper credits | [Windows wallpapers](assets/wallpapers/CREDITS.md) | [Android wallpapers](android/WALLPAPER_CREDITS.md) |

To report a bug, include the platform, Dino version, and steps to reproduce it in [GitHub Issues](https://github.com/shubh26000/dino-browser/issues).
