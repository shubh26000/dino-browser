<div align="center">
  <img src="assets/browser-icon.png" width="104" alt="Dino Browser icon">
  <h1>Dino Browser</h1>
  <p>A browser for Windows and Android with a customizable start page, per-site privacy controls, and a built-in equalizer.</p>
  <p>
    <a href="https://github.com/shubh26000/dino-browser/releases/latest"><strong>🖥️ Download for Windows</strong></a>
    ·
    <a href="https://github.com/shubh26000/dino-browser/releases/download/android-preview-v0.5.0/Dino-Browser-Android-0.5.0-debug.apk"><strong>📱 Download Android preview</strong></a>
  </p>
  <p>
    <a href="https://github.com/shubh26000/dino-browser/actions/workflows/ci.yml"><img src="https://github.com/shubh26000/dino-browser/actions/workflows/ci.yml/badge.svg?branch=main" alt="Windows CI status"></a>
    <a href="https://github.com/shubh26000/dino-browser/actions/workflows/android.yml"><img src="https://github.com/shubh26000/dino-browser/actions/workflows/android.yml/badge.svg?branch=main" alt="Android CI status"></a>
  </p>
  <p>
    <a href="#screenshots">📸 Screenshots</a> ·
    <a href="#install">Install</a> ·
    <a href="#features">Features</a> ·
    <a href="#build-and-test">🛠️ Build and test</a> ·
    <a href="#documentation">Docs</a>
  </p>
</div>

## Screenshots

<table>
  <thead>
    <tr>
      <th>🖥️ Windows 2.0.2</th>
      <th>📱 Android 0.5.0 preview</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td align="center" valign="top"><a href="docs/screenshots/windows-start-page.png"><img src="docs/screenshots/windows-start-page.png" width="660" alt="Dino Browser on Windows showing the Forest Falls start page, address bar, shortcuts, and privacy activity widget"></a></td>
      <td align="center" valign="top"><a href="docs/screenshots/android-start-page.png"><img src="docs/screenshots/android-start-page.png" width="190" alt="Dino Browser on Android showing the Forest Falls start page, shortcuts, Shields activity, and bottom navigation"></a></td>
    </tr>
  </tbody>
</table>

Click either screenshot to view it at full size. Both show the Forest Falls wallpaper by Basile Morin. [Photo credit and license](assets/wallpapers/CREDITS.md).

## Install

| Edition | Current download | Setup |
| --- | --- | --- |
| **Windows** · Electron and Chromium | [2.0.2 release](https://github.com/shubh26000/dino-browser/releases/tag/v2.0.2) | Run the `.exe` installer. In-app updates install when you restart or close Dino. |
| **Android** · Kotlin, Jetpack Compose, and Android WebView | [0.5.0 preview](https://github.com/shubh26000/dino-browser/releases/tag/android-preview-v0.5.0) · [SHA-256](https://github.com/shubh26000/dino-browser/releases/download/android-preview-v0.5.0/Dino-Browser-Android-0.5.0-debug.apk.sha256) | Install the debug APK manually on Android 8.0 or newer with an up-to-date Android System WebView. |

**Windows updates.** Open **Settings → About → Check for updates**. **Restart to update** saves your open tabs, installs the update, and reopens Dino. The first launch after a 2.0.2 update restores that session once.

<details>
<summary>Upgrading from Chromium Browser 1.0.1–1.0.5</summary>

Run [the Dino Browser 1.0.6 installer](https://github.com/shubh26000/dino-browser/releases/tag/v1.0.6) once to migrate your browser library from the old Chromium Browser profile. Then install the current Windows release.

</details>

## Features

| Feature | Windows | Android |
| --- | --- | --- |
| 🎨 **Start page** | Wallpapers, custom photos, shortcuts, notes, and adaptive toolbar colors | Wallpaper gallery, editable shortcuts, and recent-page and Shields widgets |
| 🗂️ **Tabs and navigation** | Pinned tabs, collapsible groups, session restore, and two-finger touchpad gestures | Tab groups, drag ordering, a tablet-width tab strip, and swipe calibration |
| 🎚️ **Sound** | Per-site 10-band EQ, speaker and headphone profiles, and hold-to-compare | 10-band EQ, JSON preset import and export, Android media controls, and fullscreen picture-in-picture |
| 🛡️ **Privacy** | Private windows, configurable Shields, and a browser library encrypted with Windows DPAPI | Isolated private WebView profiles, configurable Shields, and a library encrypted with Android Keystore |

Dino keeps bookmarks, history, and settings on the device in its encrypted browser library. Temporary site storage is the default on both editions. Supported media can use the equalizer, while protected streams and other unsupported playback keep their original audio. See the [Windows privacy notes](PRIVACY.md) and [Android privacy notes](android/PRIVACY.md) for platform-specific behavior.

### Where to find the controls

| | Windows | Android |
| --- | --- | --- |
| 🖼️ **Change the start page** | Open a new tab and choose **Wallpapers**. Use the **+** tile to add a shortcut. | Open a new tab and choose **Customize** to change the wallpaper, shortcuts, and widgets. |
| 👆 **Set up gestures** | Open **Settings → Gestures → Set up gestures** and try two swipes in each direction. | Open **Settings → Gestures → Run gesture setup** and swipe three times to get a distance recommendation. |
| 🎧 **Enable the equalizer** | Open **Sound** while a tab plays audio and choose **Use EQ on this site**. | Open **Menu → Sound** on a website and turn on the equalizer for that site. |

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

## Build and test

### Windows

The Windows app lives at the repository root. From PowerShell with Node.js 22 and npm:

```powershell
npm ci
node node_modules/electron/install.js
npm start
```

Run `npm run lint`, `npm test`, and `npm run check:theme-contrast` to check changes. Build a local installer with `npm run build:win -- --publish never`. The installer is written to `dist/`. See the [Windows QA checklist](MANUAL_QA.md).

### Android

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
| Android preview | `android-preview-v<version>` | Debug APK and checksum for manual installation. |
| Android production | `android-v<version>` | Signing credentials and production update delivery are pending. See the [Android release guide](android/README.md#releases). |

The Windows 2.0.2 installer is unsigned. See the [Windows release workflow](.github/workflows/release-windows.yml) for publisher verification on signed builds.

Windows 2.0.2 added tab groups, searchable Settings, and one-time site permissions. Windows 2.0.1 introduced silent updates. Patches 8–10 shipped together in Windows 1.0.9 with gesture, Sound, and start-page updates. The [release archive](https://github.com/shubh26000/dino-browser/releases) has the full history.

## Documentation

| Topic | Windows | Android |
| --- | --- | --- |
| Features and limitations | [Windows QA and compatibility](MANUAL_QA.md#current-electron-gaps) | [Android guide and known gaps](android/README.md#known-gaps) |
| Privacy | [Windows privacy notes](PRIVACY.md) | [Android privacy notes](android/PRIVACY.md) |
| Settings and controls | [Touchpad guide](docs/gestures/MANUAL_QA.md) · [Sound architecture](docs/audio/ARCHITECTURE.md) | [Settings reference](android/SETTINGS.md) |
| Wallpaper credits | [Windows wallpapers](assets/wallpapers/CREDITS.md) | [Android wallpapers](android/WALLPAPER_CREDITS.md) |

To report a bug, include the platform, Dino version, and steps to reproduce it in [GitHub Issues](https://github.com/shubh26000/dino-browser/issues).
