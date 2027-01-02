<div align="center">
  <img src="docs/screenshots/dino-browser-banner.png" width="100%" alt="Dino Browser for Windows, macOS and Android. Windows and Android start pages with forest wallpapers.">
  <p><strong>Dino Browser for Windows, Android, macOS and Linux</strong><br>
  Customize your start page, set privacy rules per site and tune audio with a ten-band equalizer.</p>
  <p><a href="https://apps.microsoft.com/detail/9NK7PGR9XBSZ"><strong>Get Dino Browser on the Microsoft Store</strong></a><br>
  Free public preview for Windows · Published by Shubham Pandey</p>
</div>

https://github.com/user-attachments/assets/d3bede36-a025-45cc-85af-5656c748615e

<div align="center">
  <p>
    <strong>Dino Browser in 60 seconds</strong> ·
    <a href="https://github.com/shubh26000/dino-browser/releases/download/dino-browser-film/Dino-Browser-60s.mp4">Download MP4 (1080p)</a> ·
    <a href="https://github.com/shubh26000/dino-browser/releases/download/dino-browser-film/dino-browser-60s.srt">English subtitles</a>
  </p>
  <p>
    <a href="#install">Downloads</a> ·
    <a href="#screenshots">Screenshots</a> ·
    <a href="#windows">Windows</a> ·
    <a href="#macos">macOS</a> ·
    <a href="#android">Android</a> ·
    <a href="#linux">Linux</a> ·
    <a href="#build-and-test">Build</a> ·
    <a href="#documentation">Docs</a>
  </p>
</div>

## Install

| Platform | Download | Before you install |
| :--- | :--- | :--- |
| 🖥️ **Windows · Store** | [**Microsoft Store preview**](https://apps.microsoft.com/detail/9NK7PGR9XBSZ) | Microsoft Store handles installation and updates. |
| 🖥️ **Windows · GitHub** | [**2.0.13 · EXE**](https://github.com/shubh26000/dino-browser/releases/download/v2.0.13/Dino-Browser-Setup-2.0.13.exe) | The standalone installer is unsigned. [Release notes](https://github.com/shubh26000/dino-browser/releases/tag/v2.0.13) |
| 🍎 **macOS** | [**2.0.19 · DMG**](https://github.com/shubh26000/dino-browser/releases/download/macos-v2.0.19-preview/Dino-Browser-2.0.19-macOS-arm64-preview.dmg) · [ZIP](https://github.com/shubh26000/dino-browser/releases/download/macos-v2.0.19-preview/Dino-Browser-2.0.19-macOS-arm64-preview.zip) | Apple Silicon, macOS 13+. Ad hoc preview, no notarization. [SHA-256](https://github.com/shubh26000/dino-browser/releases/download/macos-v2.0.19-preview/SHA256SUMS) |
| 📱 **Android** | [**0.6.24 · APK**](https://github.com/shubh26000/dino-browser/releases/download/android-v0.6.24/Dino-Browser-Android-0.6.24-build31-preview.apk) | Android 8.0+. [Build 31 · Play Protect notice](https://github.com/shubh26000/dino-browser/releases/tag/android-v0.6.24) · [SHA-256](https://github.com/shubh26000/dino-browser/releases/download/android-v0.6.24/Dino-Browser-Android-0.6.24-build31-preview.apk.sha256) |
| 🐧 **Linux** | [**2.0.13 · DEB**](https://github.com/shubh26000/dino-browser/releases/download/linux-v2.0.13-preview/Dino-Browser-2.0.13-linux-amd64-preview.deb) · [AppImage](https://github.com/shubh26000/dino-browser/releases/download/linux-v2.0.13-preview/Dino-Browser-2.0.13-linux-x86_64-preview.AppImage) | x86-64 preview, unsigned. [SHA-256](https://github.com/shubh26000/dino-browser/releases/download/linux-v2.0.13-preview/SHA256SUMS) · [Installation and updates](#linux) |

> [!WARNING]
> **Android 0.6.24 preview** · This APK uses the original development certificate. A user reported that Play Protect found an earlier preview safe on their phone. That result applies only to the APK they scanned. Android may request another scan or block installation. Keep Play Protect enabled and stop if it warns you. [Release notes](https://github.com/shubh26000/dino-browser/releases/tag/android-v0.6.24)
>
> **macOS** · Gatekeeper may block this ad hoc preview. Keep Gatekeeper enabled.

## What's new

### 🛡️ A security checkup on every platform

Open **Shields → Security checkup** on desktop or **Settings → Security checkup** on Android. Review recent permissions and see which protections are turned off.

| To do this | Choose |
| --- | --- |
| Check the destination of a link or QR image before visiting it | **Review QR or link** decodes the image locally and shows the actual host. |
| Keep a sensitive note or link separate from regular browsing | **Vault** encrypts the entries you save. Back up the encrypted text and keep the passphrase safe. There is no password recovery. |
| Browse with tighter controls | **Protected window** on desktop or **Protected browsing** on Android isolates a session, requires HTTPS and restricts device access and downloads. |

Dino now checks addresses against a bundled list of 130,602 domains. The list ages between builds, and warnings can miss scams. [Protection limits and reporting](SECURITY.md) · [Data sources](privacy/shared/NOTICE.md)

### Updating from the previous version

For desktop builds from GitHub, open **Settings → About → Check for updates**. Keep your current installation and profile while the update downloads.

| Installed version | How to finish the update | Upgrade test |
| :--- | :--- | :--- |
| Windows 2.0.12 from GitHub | Restart Dino or close it after the download finishes. | [2.0.13 · Windows](https://github.com/shubh26000/dino-browser/actions/runs/53115260813) |
| Android 0.6.23 | Open **Settings → Updates → Check for updates**, choose **Restart to update** when ready and confirm in Android. | [0.6.24 · Android 15 emulator](https://github.com/shubh26000/dino-browser/actions/runs/53309482449) |
| macOS 2.0.18 | Choose **Open installer**, quit Dino and replace the app in Applications. macOS may ask for Keychain access again. | [2.0.19 · Apple Silicon](https://github.com/shubh26000/dino-browser/actions/runs/53278036919) |
| Linux 2.0.12 | Restart or quit the AppImage. For the DEB, approve the update in your package manager. | [2.0.13 · Ubuntu](https://github.com/shubh26000/dino-browser/actions/runs/52708983058) |

**Microsoft Store** installations use a separate profile and receive updates from Microsoft. Open **Microsoft Store → Library** to check for updates. Availability can differ from GitHub.

### More ways to use Dino

- **Find a page faster.** Type `@tabs`, `@bookmarks` or `@history` followed by a search term. Use `@github` or `@youtube` to search those sites.
- **Take your sound with you.** Try Podcast or Night, then export a named ten-band EQ curve to another device.
- **Share new bookmarks.** Connect a private shared folder to sync encrypted titles and URLs during a session. Reconnect after quitting. Deletions stay local, so removed links can return.

[Explore gestures, download warnings and bookmark setup](docs/DINO-ROADMAP.md)

## Screenshots

[Windows and Android](#windows-and-android) · [macOS](#macos-liquid-glass) · [Linux](#linux-on-kde-plasma) · Select any screenshot to open it at full size.

### Windows and Android

**Windows 2.0.2** on the left and **Android preview** on the right.

<table>
  <tr><th colspan="2">🌲 Start page</th></tr>
  <tr>
    <td width="78%" align="center"><a href="docs/screenshots/windows-start-page.png"><img src="docs/screenshots/windows-start-page.png" width="660" alt="Windows start page with shortcuts above the search bar and privacy activity below"></a></td>
    <td width="22%" align="center"><a href="android/docs/screenshots/dino-redwood-start.webp"><img src="android/docs/screenshots/dino-redwood-start.webp" width="180" alt="Android Redwood Mist start page with floating dock"></a></td>
  </tr>
  <tr><th colspan="2">⚙️ Settings</th></tr>
  <tr>
    <td width="78%" align="center"><a href="docs/screenshots/windows-settings.png"><img src="docs/screenshots/windows-settings.png" width="660" alt="Windows appearance settings with theme previews and accent colors"></a></td>
    <td width="22%" align="center"><a href="android/docs/screenshots/dino-glass-settings.png"><img src="android/docs/screenshots/dino-glass-settings.png" width="180" alt="Android glass settings with quick access to updates and search"></a></td>
  </tr>
  <tr><th colspan="2">🎧 Equalizer</th></tr>
  <tr>
    <td width="78%" align="center"><a href="docs/screenshots/windows-equalizer.png"><img src="docs/screenshots/windows-equalizer.png" width="660" alt="Windows ten-band equalizer with Rock preset and response curve"></a></td>
    <td width="22%" align="center"><a href="android/docs/screenshots/dino-glass-sound.png"><img src="android/docs/screenshots/dino-glass-sound.png" width="180" alt="Android Sound controls with comparison button and equalizer sliders"></a></td>
  </tr>
</table>

### macOS Liquid Glass

[Captured on Apple Silicon](https://github.com/shubh26000/dino-browser/actions/runs/50346925147) with **Dino 2.0.6**, the **Dino Night** theme and **Clear** glass. The Alpine Lake wallpaper shows through the search bar and privacy panel.

<table>
  <tr><th colspan="2">🏔️ Start page · Alpine Lake</th></tr>
  <tr><td colspan="2"><a href="docs/screenshots/macos-start-page.png"><img src="docs/screenshots/macos-start-page.png" width="100%" alt="Dino on macOS with translucent search and privacy controls over Alpine Lake"></a></td></tr>
  <tr><th width="50%">⚙️ Appearance · Clear glass</th><th width="50%">🎧 Equalizer · Rock preset</th></tr>
  <tr>
    <td><a href="docs/screenshots/macos-settings.png"><img src="docs/screenshots/macos-settings.png" width="100%" alt="Mac Appearance settings with Dino Night selected and Liquid Glass set to Clear"></a></td>
    <td><a href="docs/screenshots/macos-equalizer.png"><img src="docs/screenshots/macos-equalizer.png" width="100%" alt="Mac Sound settings with the Rock response curve, ten frequency sliders and comparison controls"></a></td>
  </tr>
</table>

### Linux on KDE Plasma

Dino 2.0.9 running on Ubuntu 24.04 with native Wayland and KDE Wallet.

[![Dino Browser on KDE Plasma with the Forest Falls wallpaper, search bar and privacy activity](docs/screenshots/linux-kde-start.png)](docs/screenshots/linux-kde-start.png)

[Desktop wallpaper credits](assets/wallpapers/CREDITS.md) · [Android wallpaper credits](android/WALLPAPER_CREDITS.md)

## Windows

Dino runs on Electron and Chromium. Try **Settings → Gestures → Set up gestures** to calibrate two-finger navigation, then open a favorite song and select **Sound → Use EQ on this site**.

| Feature | What you can do |
| :--- | :--- |
| 🎨 Appearance | Pick a wallpaper, gradient or photo. Arrange shortcuts and widgets, then let the toolbar match each site’s colors. |
| 🗂️ Tabs | Pin and group pages, collapse groups and restore your session. Navigate with swipe gestures, mouse side buttons or the keyboard. |
| 🎚️ Sound | Save a ten-band curve per site. Compare it with the original audio, switch output profiles, or try night mode and headphone crossfeed. |
| 🛡️ Privacy | Adjust Shields per site, open isolated private windows and grant one-time media permissions on secure sites. Windows DPAPI protects your local library. |
| 🧰 Tools | Search bookmarks and history, manage downloads, print pages and inspect source. Local unpacked extensions are experimental. |

### Keeping your place on Windows

- **Settings** · Press `Ctrl+,` or open Settings from the menu to return to the same tab in that window. Private windows keep their own Settings tab and Sound controls.
- **Session restore** · Dino loads the selected page first. Other restored tabs wait until you select them. Reopening a tab in a collapsed group expands the group so you can see it.
- **Quick Notes and tasks** · Choose the Cards layout on the start page. Dino saves edits to Quick Notes when you close the last tab. At 50 tasks, remove one to make room for another.
- **Tabs** · Press `Ctrl+Shift+A` and choose **Restore** beside the page you want. Press `Ctrl+Shift+T` to reopen the most recently closed tab. Tab search keeps your query and duplicate filter when other tabs change.
- **History** · Clearing the last hour removes visits and entries in Recently closed from that hour. Older closed tabs remain available. Clearing all time empties the list.

If unexpected windows appear, [local window diagnostics](PRIVACY.md#local-window-diagnostics) can help trace what happened. The files stay on your PC and exclude URLs, page titles and typed keys.

<details>
<summary><strong>See the Windows menu animation</strong></summary>

Open the three-dot menu to see the black Dino logo. Press <kbd>Esc</kbd> or click the button again to bring back the dots. With reduced motion enabled, the icon switches instantly.

<img src="docs/screenshots/windows-menu.gif" alt="The three dots turn into a black Dino head inside a pale circle while the browser menu is open." width="300">

</details>

### Which Windows edition should I install?

- **Microsoft Store** · Open [Dino Browser - Private Browsing](https://apps.microsoft.com/detail/9NK7PGR9XBSZ) and select **Get**. The Store manages updates on its own schedule.
- **GitHub** · Open **Settings → About → Check for updates** or let Dino download updates in the background. When the download finishes, choose **Restart to update** or close the browser normally. Dino restores your session when you reopen it.

The two editions use [separate local profiles](PRIVACY.md). If you switch editions, your bookmarks, history and settings won’t appear automatically.

<details>
<summary><strong>Keyboard shortcuts</strong></summary>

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

<details>
<summary><strong>Windows patch history · 1.0.1 to 2.0.13</strong></summary>

| Patch | Highlights |
| --- | --- |
| [2.0.13](https://github.com/shubh26000/dino-browser/releases/tag/v2.0.13) | Settings reuses its tab and the new-tab button stays put. Dino limits bursts of tabs and windows, restores background pages on demand and releases audio and gesture resources when you close tabs. [Windows tests](https://github.com/shubh26000/dino-browser/actions/runs/53114549807) |
| [2.0.12](https://github.com/shubh26000/dino-browser/releases/tag/v2.0.12) | Adds Security checkup, encrypted Vault, protected sessions, link review, an offline threat list and warnings when extension permissions expand. |
| [2.0.11](https://github.com/shubh26000/dino-browser/releases/tag/v2.0.11) | New tabs open with a subtle sweep and a different landscape. Each tab keeps its photo for the session. Pick a wallpaper in **Customize** to pin it, or turn **Shuffle photos on new tabs** back on. The three dots ease into the black Dino logo and back. |
| [2.0.10](https://github.com/shubh26000/dino-browser/releases/tag/v2.0.10) | Protects Quick Notes and full task lists, fixes tab restoration and timed history clearing, keeps tab filters and bookmark folders selected, and refreshes privacy controls after a reset. [Verified automatic upgrade from 2.0.9](https://github.com/shubh26000/dino-browser/actions/runs/51031314893). |
| [2.0.9](https://github.com/shubh26000/dino-browser/releases/tag/v2.0.9) | The three dots turn into a black Dino logo while the menu is open. The [automatic upgrade from 2.0.8](https://github.com/shubh26000/dino-browser/actions/runs/50886656356) preserved bookmarks, settings and the open tab. |
| [2.0.8](https://github.com/shubh26000/dino-browser/releases/tag/v2.0.8) | Adds history gesture feedback, download warnings and encrypted bookmark sharing. [Automatic upgrade from 2.0.7](https://github.com/shubh26000/dino-browser/actions/runs/50756639986) preserved the profile and session. |
| [2.0.7](https://github.com/shubh26000/dino-browser/releases/tag/v2.0.7) | Improves desktop data handling and search matching. Standalone GitHub installs can update from 2.0.6 on restart or exit. [Upgrade test](https://github.com/shubh26000/dino-browser/actions/runs/50630198067) |
| [2.0.6](https://github.com/shubh26000/dino-browser/releases/tag/v2.0.6) | Numeric searches, selected text and pasted URLs now open as intended. Equivalent bookmarks stay together. Clearing a time range preserves older visits recorded by this version. [Upgrade test from 2.0.5](https://github.com/shubh26000/dino-browser/actions/runs/50527048071) |
| [2.0.5](https://github.com/shubh26000/dino-browser/releases/tag/v2.0.5) | Restores the correct page in long sessions. Clearing the cache keeps saved equalizer settings. Clearing finished downloads keeps active transfers during network interruptions. |
| [2.0.4](https://github.com/shubh26000/dino-browser/releases/tag/v2.0.4) | Shields, Extensions, the browser menu, and bookmark panels open at their final size and stay anchored under their buttons. Panels also reopen faster after dismissal. |
| [2.0.3](https://github.com/shubh26000/dino-browser/releases/tag/v2.0.3) | Smoother tab and menu motion, wallpaper crossfades, and improved site-color transitions with Reduce motion support. Fixes Settings → About navigation, equalizer contrast, and YouTube Shields hiding playback notices. |
| [2.0.2](https://github.com/shubh26000/dino-browser/releases/tag/v2.0.2) | Searchable Settings, tab grouping and restoration, one-time site permissions, and improved Sound panel and navigation behavior. |
| [2.0.1](https://github.com/shubh26000/dino-browser/releases/tag/v2.0.1) | Silent updates on restart or exit and session handoff during upgrades. |
| [2.0.0](https://github.com/shubh26000/dino-browser/releases/tag/v2.0.0) | Compact shortcut tiles, improved start-page privacy layout, and a redrawn reload button. |
| [1.0.9](https://github.com/shubh26000/dino-browser/releases/tag/v1.0.9) | Patches 8–10 combined gesture calibration, per-site Sound controls, and the wallpaper-focused start page with smoother site colors. |
| 1.0.1–1.0.8 | The desktop browser foundation, Dino rebrand, Windows installer and updater, Shields expansion, and precision touchpad navigation. |

</details>

<details>
<summary><strong>Migrating from Chromium Browser 1.0.1–1.0.5</strong></summary>

Run [the Dino Browser 1.0.6 installer](https://github.com/shubh26000/dino-browser/releases/tag/v1.0.6) once to migrate your browser library from the old Chromium Browser profile. Then install the current Windows release.

</details>

## macOS

The [Apple Silicon preview](https://github.com/shubh26000/dino-browser/releases/tag/macos-v2.0.19-preview) supports M1 and newer Macs. It uses native window controls, Command shortcuts and Keychain-backed profile encryption. Reopen Dino from the Dock to return to your session.

[Download the 2.0.19 DMG](https://github.com/shubh26000/dino-browser/releases/download/macos-v2.0.19-preview/Dino-Browser-2.0.19-macOS-arm64-preview.dmg) · [View screenshots](#macos-liquid-glass) · [Browse the Mac source](https://github.com/shubh26000/dino-browser/tree/macos-v2.0.19-preview)

**New in 2.0.19** · Videos fill the screen on the current desktop. Exit the video to return to your previous window size or stay in browser full screen if it was already on. The green button zooms in place. Press **Control + Command + F** for browser full screen.

The equalizer and toolbar menus check that their window is still active before opening. In [Apple Silicon playback tests](https://github.com/shubh26000/dino-browser/actions/runs/53276741749), Dino opened Settings, played a local video, exited full screen, used the equalizer and navigated to another page. macOS reported zero desktop switches.

<details>
<summary><strong>Investigating unexpected tabs or windows</strong></summary>

The [2.0.19 test suite](https://github.com/shubh26000/dino-browser/actions/runs/53276741749) covers repeated launches, rapid tab creation, private windows, closing tabs during page loads and memory use after closing windows.

In Finder, choose **Go → Go to Folder** and enter `~/Library/Application Support/dino-browser/`. Look for `window-events.json` and `window-events.previous.json`. Each file keeps up to 256 events so you can distinguish clicks, shortcuts, page requests, incoming links session restores and full-screen transitions.

The logs stay on your Mac. They record timestamps, process IDs, event categories, regular tab counts and combined window counts. They exclude URLs, titles, typed keys and private tab details. Quit Dino before deleting the files.

</details>

If an older preview keeps opening tabs or windows, quit it and install the DMG directly. Keep your existing profile and Keychain item.

### What you can do on Mac

| Feature | Try it |
| :--- | :--- |
| 🏞️ New tabs | Press ⌘T for a fresh landscape. Each open tab remembers its photo. Choose **Wallpapers** to pin a favorite or turn shuffling back on. |
| 🦖 Menu and motion | The three dots ease into a black Dino logo. **Reduce motion** skips the animation and new-tab sweep. |
| 🗂️ Tabs and bookmarks | Pin and group tabs, swipe back and forward, or press ⇧⌘A to find duplicates and restore a specific page. Import bookmarks or transfer encrypted links. |
| 🎛️ Sound | Press ⌥⇧S to adjust ten EQ bands and compare presets. Changes in a private window last until you close it. |
| 🛡️ Privacy | Open a private window with ⇧⌘N. Press ⇧⌘⌫ there to clear its data. Clearing history or site data from a regular window resets audio site rules across windows. |
| ✍️ Start page | Switch to the Cards layout for Quick Notes and tasks. Your last edit survives closing the final tab. |
| 🧰 Tools | Use ⌘Y for history and ⌘J for downloads. Find text, print, save pages, view source or load an experimental unpacked extension. |

**Liquid Glass** · Open **Settings → Appearance** and choose how much of the background shows through the toolbar, start page and Settings.

| Clear | Balanced | Solid |
| :--- | :--- | :--- |
| More of the background shows through. | The default adds a stronger tint for readability. | Opaque surfaces keep the focus on the controls. |

High contrast and reduced effects override glass.

**Session restore** · Dino restores up to 20 tabs, prioritizing the active tab and pinned tabs. With **Clear browsing history on exit** enabled, restored tabs start at their current page without earlier Back or Forward entries.

**Installing and updating**

1. Open the DMG and drag Dino Browser into Applications, or extract the ZIP and move the app there. Both contain the same build. The preview lacks Apple Developer ID signing and notarization.
2. If you have **2.0.5**, install **2.0.19** manually. Starting with 2.0.6, Dino checks GitHub shortly after launch and hourly, then verifies downloaded DMGs by size and SHA-256.
3. From **2.0.6 through 2.0.18**, open **Settings → About**, check for updates and choose **Open installer**. Quit Dino, drag the app into Applications and choose **Replace**. To disable background checks, go to **Settings → Privacy and security**.

If you see “No update available” immediately after publication, try again in a few minutes. GitHub’s release list and update feed may refresh at different times.

The [2.0.18 → 2.0.19 upgrade test](https://github.com/shubh26000/dino-browser/actions/runs/53278036919) used a disposable Keychain authorized for both builds. Dino 2.0.18 downloaded the public DMG, verified it and opened the installer. The test copied the new app into place and confirmed that 2.0.19 could read encrypted data, shortcuts, Quick Notes and appearance settings.

After an ad hoc update, macOS may ask for Keychain access. Check the app identity before granting access. If your profile stays locked, unlock the login keychain and restart Dino. Keep the previous app and Keychain item until you verify your data.

<details>
<summary><strong>Mac preview history and test results</strong></summary>

- [**2.0.19**](https://github.com/shubh26000/dino-browser/releases/tag/macos-v2.0.19-preview) fixes stalled video full-screen exits and keeps playback on the current desktop. The green button zooms in place. [Apple Silicon tests](https://github.com/shubh26000/dino-browser/actions/runs/53276741749) · [Upgrade from 2.0.18](https://github.com/shubh26000/dino-browser/actions/runs/53278036919)
- [**2.0.18**](https://github.com/shubh26000/dino-browser/releases/tag/macos-v2.0.18-preview) clears canceled startup links, delivers links received during a window close once, keeps early private shortcuts in front and expands groups when reopening a tab. [Apple Silicon stress tests](https://github.com/shubh26000/dino-browser/actions/runs/53025081822) · [Upgrade from 2.0.17](https://github.com/shubh26000/dino-browser/actions/runs/53026613866)
- [**2.0.17**](https://github.com/shubh26000/dino-browser/releases/tag/macos-v2.0.17-preview) fixes link handling, tab restoration, group collapse and equalizer memory retention. Adds local window diagnostics. [Apple Silicon stress tests](https://github.com/shubh26000/dino-browser/actions/runs/53020165382) · [Upgrade from 2.0.16](https://github.com/shubh26000/dino-browser/actions/runs/53021425250)
- [**2.0.16**](https://github.com/shubh26000/dino-browser/releases/tag/macos-v2.0.16-preview) releases hidden pages when their last navigation route disappears, frees closed Settings controls and keeps private site clearing, EQ changes and zoom in the right window. [Apple Silicon stress tests](https://github.com/shubh26000/dino-browser/actions/runs/52915766706) · [Upgrade from 2.0.15](https://github.com/shubh26000/dino-browser/actions/runs/52964807852/attempts/2)
- [**2.0.15**](https://github.com/shubh26000/dino-browser/releases/tag/macos-v2.0.15-preview) fixes shortcut loss, private-window commands and startup load for older sessions. Bookmark All leaves your collection unchanged if the new links would take you over 500 bookmarks. Empty reopen attempts no longer block new tabs. The updater checks stale release lists and keeps verified installers available after a failed recheck. [Apple Silicon stress tests](https://github.com/shubh26000/dino-browser/actions/runs/52793398440) · [Upgrade from 2.0.14](https://github.com/shubh26000/dino-browser/actions/runs/52795131902)
- [**2.0.14**](https://github.com/shubh26000/dino-browser/releases/tag/macos-v2.0.14-preview) fixes two memory leaks. Switching start tabs reuses one shortcut dialog. Closing private windows releases their request handlers, and Dino clears each in-memory session before reuse. [Apple Silicon stress tests](https://github.com/shubh26000/dino-browser/actions/runs/52787435904) · [Upgrade from 2.0.13](https://github.com/shubh26000/dino-browser/actions/runs/52789084705)
- [**2.0.13**](https://github.com/shubh26000/dino-browser/releases/tag/macos-v2.0.13-preview) limits rapid tab and window creation, loads restored background pages on demand and keeps the new-tab button in place. Settings reuses its tab. Browser fullscreen keeps the toolbar visible, and the Sound panel can enable EQ for the current site in one click. [Apple Silicon tests](https://github.com/shubh26000/dino-browser/actions/runs/52778057654) · [Upgrade from 2.0.12](https://github.com/shubh26000/dino-browser/actions/runs/52779412130)
- [**2.0.12**](https://github.com/shubh26000/dino-browser/releases/tag/macos-v2.0.12-preview) adds Security checkup, local QR review, Vault and protected windows. Use **⌘⇧Q** from a Dino tab to close private sessions and lock Vault.
- [**2.0.11**](https://github.com/shubh26000/dino-browser/releases/tag/macos-v2.0.11-preview) brings the Windows 2.0.10 and 2.0.11 changes to Apple Silicon, including per-tab photo rotation, the black Dino menu, Quick Notes recovery and fixes for tab restoration, privacy controls and bookmark folders. [Apple Silicon build and tests](https://github.com/shubh26000/dino-browser/actions/runs/51666772285) · [Upgrade test from 2.0.9](https://github.com/shubh26000/dino-browser/actions/runs/51667818223)
- [**2.0.9**](https://github.com/shubh26000/dino-browser/releases/tag/macos-v2.0.9-preview) adds gesture feedback, duplicate tab filtering and portable EQ curves. [Apple Silicon upgrade test from 2.0.8](https://github.com/shubh26000/dino-browser/actions/runs/50756472964)
- [**2.0.8**](https://github.com/shubh26000/dino-browser/releases/tag/macos-v2.0.8-preview) checks Keychain access before opening the encrypted profile and offers a restart if access fails.
- [**2.0.7**](https://github.com/shubh26000/dino-browser/releases/tag/macos-v2.0.7-preview) checks all GitHub release pages and includes the desktop search, bookmark and history fixes. [Apple Silicon build and tests](https://github.com/shubh26000/dino-browser/actions/runs/50526882473)
- **2.0.6** added Liquid Glass, automatic GitHub downloads and integrity checks. The [Mac build](https://github.com/shubh26000/dino-browser/actions/runs/50279653103) passed 115 unit tests and packaged checks, including rejection of a modified disk image.
- [**2.0.5**](https://github.com/shubh26000/dino-browser/releases/tag/macos-v2.0.5-preview) introduced the Apple Silicon preview with Dock reopening, private windows and encrypted session recovery.

</details>

## Android

The floating dock sits over the website, so the page keeps its size when the controls shrink. Choose **Classic**, **Bottom** or **Compact** in Settings.

<table>
  <tr><th>Bookmarks</th><th>Tab grid</th><th>Tab list</th></tr>
  <tr>
    <td><a href="android/docs/screenshots/dino-glass-bookmarks.png"><img src="android/docs/screenshots/dino-glass-bookmarks.png" width="205" alt="Saved sites sorted by newest with title and domain"></a></td>
    <td><a href="android/docs/screenshots/dino-glass-tabs.png"><img src="android/docs/screenshots/dino-glass-tabs.png" width="205" alt="Tab previews with the active tab outlined in mint"></a></td>
    <td><a href="android/docs/screenshots/dino-glass-tab-list.png"><img src="android/docs/screenshots/dino-glass-tab-list.png" width="205" alt="Compact tab list with the current page marked"></a></td>
  </tr>
</table>

| Feature | Try it |
| :--- | :--- |
| 🌲 Start page | Every regular tab gets its own landscape from [40 offline photos](android/WALLPAPER_CREDITS.md). Dino remembers the order across restarts. Use **Customize** for shortcuts and widgets. |
| 🔖 Bookmarks | Hold the bookmark icon to open saved pages. Search by title, URL or folder, sort alphabetically or by date, and open a result in a new tab. |
| 🗂️ Tabs | Switch between a preview grid and a compact list. Search, pin, group, reorder or reopen tabs. Calibrate swipes in **Settings → Gestures**. |
| 🎧 Sound | Open **Menu → Sound** to compare presets, adjust ten bands, watch the output meter and save profiles per site. Export custom presets as JSON. |
| 🛡️ Privacy | Use Shields lists, remove tracking parameters and control media permissions. Private tabs use isolated WebView profiles on supported devices. Android Keystore protects your library key. |
| 📚 Data | Transfer bookmarks as HTML, make encrypted backups, manage downloads and archive pages. |

**Updates** · Open **Settings → Updates** to check for the latest public preview. Android asks you to confirm installation. See the [Android installation guide](android/README.md#download-the-public-android-preview).

The [Android 15 upgrade test](https://github.com/shubh26000/dino-browser/actions/runs/53309482449) started with 0.6.23, downloaded 0.6.24 through Dino and installed build 31 with Android’s package installer. The installed APK matched the public SHA-256. A bookmark and an open tab survived the upgrade. This emulator has no Play Protect. [All Android checks](https://github.com/shubh26000/dino-browser/actions/runs/53308443907)

**New in [0.6.24](https://github.com/shubh26000/dino-browser/releases/tag/android-v0.6.24)** · Hold **Menu** to reach Updates, Search engine and Customize in one row. **Modified** shows your changes. Under **Appearance**, drag the live preview slider from clear to frosted and release to save. [View the glass controls](android/docs/screenshots/dino-glass-appearance.png) · [Settings guide](android/SETTINGS.md)

**Tab performance in [0.6.23](https://github.com/shubh26000/dino-browser/releases/tag/android-v0.6.23)** · Dino draws fewer overlapping layers when you open or close a tab. In offline tests on a Galaxy S24 Ultra at 120 Hz, the 95th percentile frame duration for tab transitions fell from **18.1 ms to 12.7 ms**. Both versions missed about 2.6% of frame deadlines overall. [See the measurements](android/docs/PERF.md#120-hz-phone-measurements-against-android-preview-0622)

**Security checkup** · Open **Settings → Security checkup** to see a week of blocked requests, inspect a QR code, open Vault or start protected browsing. Enable **Lock private tabs when leaving** to ask for device verification when you return. [WebView requirements](android/README.md#dino-glass-0624--build-31)

Protected media and streams that WebView cannot capture keep their original audio. Supported videos can use picture-in-picture.

<details>
<summary><strong>Android patch history · 0.2.0 to 0.6.24</strong></summary>

| Build | Highlights |
| --- | --- |
| [0.6.24 · build 31](https://github.com/shubh26000/dino-browser/releases/tag/android-v0.6.24) | Redesigns Settings with pinned search and compact shortcuts. Fixes the glass slider’s unresponsive lower range and previews the actual theme. |
| [0.6.23 · build 30](https://github.com/shubh26000/dino-browser/releases/tag/android-v0.6.23) | Prepares tab previews after Home settles, simplifies wallpaper fades and avoids redrawing the whole window as toolbar colors change. |
| [0.6.22 · build 29](https://github.com/shubh26000/dino-browser/releases/tag/android-v0.6.22) | Clears stale tab previews, smooths reloads and replaces pinned wallpapers with automatic offline rotation. Limits rapid tab creation and fixes keyboard shortcuts on Home. |
| [0.6.21 · build 28](https://github.com/shubh26000/dino-browser/releases/tag/android-v0.6.21) | Adds local threat checks, private tab locking, encrypted Vault, QR review and a seven-day activity chart. |
| [0.6.20 · build 27](https://github.com/shubh26000/dino-browser/releases/tag/android-v0.6.20) | Adds personal wallpapers, site extensions, more Shields rules and resumable downloads. Shares installer status across windows and handles each confirmation once. |
| [0.6.19 · build 26](https://github.com/shubh26000/dino-browser/releases/tag/android-v0.6.19) | Adds per-tab wallpapers, new-tab and menu animation, local notes and tasks, tab recovery, keyboard shortcuts, stereo controls and faster Settings access. |
| [0.6.18 · build 25](https://github.com/shubh26000/dino-browser/releases/tag/android-v0.6.18) | Fixes tab recovery, Home card labels, incoming links, history duplicates, and encrypted and HTML bookmark imports. |
| [0.6.17 · build 24](https://github.com/shubh26000/dino-browser/releases/tag/android-v0.6.17) | Adds back gesture feedback, search shortcuts and encrypted bookmark transfer. The updater skips the unreleased 0.6.16. Play Protect may prevent installation. |
| [0.6.15 · build 22](https://github.com/shubh26000/dino-browser/releases/tag/android-v0.6.15) | Swipe to close tabs, named Undo, bookmark search fixes and safer library recovery. |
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

</details>

## Linux

[**2.0.13 preview**](https://github.com/shubh26000/dino-browser/releases/tag/linux-v2.0.13-preview) · [Installation guide](https://github.com/shubh26000/dino-browser/blob/linux-v2.0.13-preview/docs/Linux.md) · [Source](https://github.com/shubh26000/dino-browser/tree/linux-v2.0.13-preview) · [Ubuntu tests](https://github.com/shubh26000/dino-browser/actions/runs/52535096679)

Dino brings per-site Shields, private windows, tab search and the ten-band equalizer to x86-64 desktops. Unlock GNOME Keyring or KDE Wallet so Dino can open its encrypted profile.

**New in 2.0.13** · Inspect suspicious links locally, review permissions in **Shields → Security checkup** and lock a private window from its badge. Press **Ctrl+Shift+Q** from a browser tab to close private sessions and lock Vault. Save any edits first.

Choose **Sound → Spatial and output → Open system sound settings** to reach your desktop mixer on supported Linux desktops.

**Updating from 2.0.12?** Open **Settings → About → Check for updates**. Dino verifies the size and SHA-256 digest of the matching package. Keep your profile and keyring in place.

| Choose a package | Install | Update |
| --- | --- | --- |
| [Debian / Ubuntu](https://github.com/shubh26000/dino-browser/releases/download/linux-v2.0.13-preview/Dino-Browser-2.0.13-linux-amd64-preview.deb) | Open the DEB with your package manager for desktop integration. | Select **Open installer**, approve the system prompt and reopen Dino. |
| [Portable AppImage](https://github.com/shubh26000/dino-browser/releases/download/linux-v2.0.13-preview/Dino-Browser-2.0.13-linux-x86_64-preview.AppImage) | Save it in a folder you own, mark it executable and run it as a regular user. | Choose **Restart to update** or quit normally and reopen the same file. Its name stays the same. Check **About** for 2.0.13. |

**If the AppImage closes without reopening**, launch the same file again. Versions before 2.0.11 may need this step on FUSE. No second download is needed. Automatic checks run shortly after startup and hourly. The 2.0.8 test build needs a one-time manual install.

[Live 2.0.12 → 2.0.13 upgrade checks](https://github.com/shubh26000/dino-browser/actions/runs/52708983058) cover the public packages, Quick Notes, pinned wallpapers and settings after relaunch. The Debian test captures the installer handoff and runs apt on the verified file. The AppImage tests cover restart and normal exit with FUSE and in extraction mode.

[Desktop tests](https://github.com/shubh26000/dino-browser/actions/runs/52535096679) covered X11 and native Wayland on KDE Plasma and Weston. Hosted runners verified software rendering. Physical GPU acceleration remains unverified.

## Build and test

[![Windows CI](https://github.com/shubh26000/dino-browser/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/shubh26000/dino-browser/actions/workflows/ci.yml) [![Android CI](https://github.com/shubh26000/dino-browser/actions/workflows/android.yml/badge.svg?branch=main)](https://github.com/shubh26000/dino-browser/actions/workflows/android.yml) [![Apple Silicon CI](https://github.com/shubh26000/dino-browser/actions/workflows/macos-preview.yml/badge.svg?branch=feature%2Fmacos-preview)](https://github.com/shubh26000/dino-browser/actions/workflows/macos-preview.yml)

<details>
<summary><strong>Windows · Electron and Chromium</strong></summary>

The Windows app lives at the repository root. Use PowerShell with Node.js 22 and npm.

```powershell
npm ci
node node_modules/electron/install.js
npm start
```

Run `npm run lint`, `npm test`, and `npm run check:theme-contrast` to check changes. Build a local installer with `npm run build:win -- --publish never`. The installer is written to `dist/`. See the [Windows QA checklist](MANUAL_QA.md).

</details>

<details>
<summary><strong>macOS · Apple Silicon</strong></summary>

Use the [Mac preview source](https://github.com/shubh26000/dino-browser/tree/macos-v2.0.19-preview) with arm64 Node.js 22 and Xcode command line tools. Run these commands from that checkout.

```sh
npm ci
node node_modules/electron/install.js
npm test
npm run package:mac:preview
```

The DMG, ZIP and checksums appear in `dist/mac-preview/`. See the [Mac build and hardware testing guide](https://github.com/shubh26000/dino-browser/blob/macos-v2.0.19-preview/docs/macos/ROADMAP.md).

</details>

<details>
<summary><strong>Linux · x86-64</strong></summary>

Use the [Linux preview source](https://github.com/shubh26000/dino-browser/tree/linux-v2.0.13-preview) with Node.js 22 on Linux. The DEB and AppImage are written to `dist/`.

```sh
npm ci
node node_modules/electron/install.js
npm run lint && npm test
npm run build:linux
```

</details>

<details>
<summary><strong>Android · Kotlin, Jetpack Compose and WebView</strong></summary>

Open [`android/`](android/) in Android Studio. Use JDK 21, Android SDK 37.2, and Build Tools 37.0.0. Select the `githubDebug` variant to run the preview on a device or emulator.

```powershell
cd android
.\gradlew.bat :app:assembleGithubDebug
.\gradlew.bat ktlintCheck testDebugUnitTest :app:lintGithubDebug :app:lintPlayDebug
.\gradlew.bat :data:connectedDebugAndroidTest :app:connectedGithubDebugAndroidTest
```

Run the connected tests with an emulator or Android device attached. The GitHub debug APK is written to `android/app/build/outputs/apk/github/debug/` relative to the repository root. See the [Android build guide](android/README.md#build-and-run) and [emulator QA checklist](android/MANUAL_QA.md).

</details>

## Releases

<details>
<summary><strong>Release channels and update delivery</strong></summary>

| Channel | Tag | Notes |
| --- | --- | --- |
| Windows Store preview | [Microsoft Store](https://apps.microsoft.com/detail/9NK7PGR9XBSZ) | Microsoft Store manages updates independently of GitHub releases. |
| Windows standalone | `v<version>` | The shared repository’s [latest release](https://github.com/shubh26000/dino-browser/releases/latest) serves the Windows installer and in-app updater. |
| macOS preview | `macos-v2.0.19-preview` | Apple Silicon DMG and ZIP with SHA-256 checksums. Automatic checks and verified downloads, with manual installation. |
| Linux preview | `linux-v2.0.13-preview` | GitHub delivers verified downloads for AppImage and Debian installations. |
| Android preview | `android-v0.6.24` | Build 31 disables debugging and keeps the preview signing certificate. The updater verifies the APK before handing it to Android for confirmation. |
| Android production | `android-v<version>` | Signing credentials and production update delivery are pending. See the [Android release guide](android/README.md#releases). |

</details>

[All releases](https://github.com/shubh26000/dino-browser/releases) · [Windows release workflow](.github/workflows/release-windows.yml) · [Android release guide](android/README.md#releases)

## Documentation

| Platform | Guides | Privacy |
| :--- | :--- | :--- |
| Windows | [Compatibility](MANUAL_QA.md) · [Gestures](docs/gestures/MANUAL_QA.md) · [Sound](docs/audio/ARCHITECTURE.md) | [Windows privacy](PRIVACY.md) |
| macOS | [Build and testing](https://github.com/shubh26000/dino-browser/blob/macos-v2.0.19-preview/docs/macos/ROADMAP.md) · [Source](https://github.com/shubh26000/dino-browser/tree/macos-v2.0.19-preview) | [Mac privacy](https://github.com/shubh26000/dino-browser/blob/macos-v2.0.19-preview/PRIVACY.md) |
| Linux | [Install, update and build](https://github.com/shubh26000/dino-browser/blob/linux-v2.0.13-preview/docs/Linux.md) · [Source](https://github.com/shubh26000/dino-browser/tree/linux-v2.0.13-preview) | [Linux privacy](https://github.com/shubh26000/dino-browser/blob/linux-v2.0.13-preview/PRIVACY.md) |
| Android | [Settings](android/SETTINGS.md) · [Known limitations](android/README.md#known-gaps) · [Testing](android/MANUAL_QA.md) | [Android privacy](android/PRIVACY.md) |

[Report a bug](https://github.com/shubh26000/dino-browser/issues) with your platform, Dino version and steps to reproduce it.

<div align="center"><a href="#install">↑ Back to downloads</a></div>
