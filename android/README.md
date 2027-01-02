# Dino Browser for Android

Dino for Android is built with Kotlin, Jetpack Compose, Material 3, Hilt, and Android System WebView. Looking for the desktop browser? See [Windows](../README.md#windows) or the [macOS preview for Apple Silicon](../README.md#macos).

## Dino Glass 0.6.24 · build 31

> [!WARNING]
> **Android 0.6.24 preview** · This APK uses the original development certificate. A user reported that Play Protect found an earlier preview safe on their phone. That result applies only to the APK they scanned. Android may request another scan or block installation. Keep Play Protect enabled and stop if it warns you. [Release notes](https://github.com/shubh26000/dino-browser/releases/tag/android-v0.6.24)

### Settings and Liquid Glass

Hold **Menu** to open Settings. The shortcut bar puts **Updates**, **Search engine** and **Customize** within one tap in the GitHub preview. **Modified** shows how many preferences you changed. Search stays at the top as you scroll.

Open **Appearance** to try the new glass preview. Drag left for clearer glass or right for more frost. Release to save. The slider now changes the tint across its full range while protecting text contrast. **Reduce glass** keeps surfaces solid. [Settings guide](SETTINGS.md) · [Preview the glass controls](docs/screenshots/dino-glass-appearance.png)

### 0.6.23 · Smoother tabs on high-refresh displays

Dino prepares the current tab’s thumbnail after Home settles. The wallpaper fades in on one layer, and the tab tray opens without a second full-screen fade. Animated toolbar colors no longer cause the entire browser window to recompose on each frame.

On a Galaxy S24 Ultra at 120 Hz, the 95th-percentile frame duration for tab transitions fell from 18.1 ms to 12.7 ms in two runs per build. Scrolling on a local page changed little. Both builds missed about 2.6% of frame deadlines overall. [Measurements and limitations](docs/PERF.md#120-hz-phone-measurements-against-android-preview-0622)

### Highlights from 0.6.22

- **A new view for each tab** · Dino cycles through [40 landscapes](WALLPAPER_CREDITS.md) on the device, skipping photos already in open tabs. The order survives a restart. Private tabs stay plain. Automatic rotation replaces the gallery, photo import and pinned wallpaper settings, including on upgrade.
- **Back to Home** · Leaving a video for Home pauses playback and drops its page preview. The tab switcher shows the tab’s landscape. Pull down on a page to see the new refresh indicator when pull-to-refresh is enabled in Gestures.
- **Tab controls** · Ctrl+T and Ctrl+W work from Home. Holding either shortcut no longer repeats it. Reopening Settings uses the current screen. Dino limits rapid tab creation to 12 tabs in three seconds.

### Highlights from 0.6.21

- **Security checkup** · Open Settings to review recent media permissions and seven days of aggregate blocks. Local address checks use the [bundled threat snapshot](../privacy/shared/NOTICE.md).
- **Vault and QR review** · Save encrypted notes and links with a passphrase, or inspect a QR image locally. These tools need WebView profile support. Vault cannot recover a forgotten passphrase.
- **Protected browsing** · Start an isolated HTTPS session that ends when you leave it. Requires WebView profiles and document-start scripts. Regular private tabs can ask for your screen lock when you return.

### Highlights from 0.6.20

- **Downloads** · Switch on **Pause and resume in Dino** under **Settings → Downloads**. Open **Downloads** to pause, resume, retry, save a copy or remove the stored file. If the app closes, resume manually. A server that lacks byte ranges or a strong ETag requires a fresh transfer.
- **Filter lists** · Import up to 1 MiB from a file or HTTPS URL. Alongside hostnames, Shields accepts rules like `||example.org^`, `||example.org/ads/$script,third-party` and `@@||example.org/ads/help/`. Paths are prefixes. Exceptions apply only to your custom list. Unsupported patterns are skipped.
- **Site extensions** · Search Settings for **Site extensions**. Import a trusted ZIP with a Manifest V3 `manifest.json` at its root and one `content_scripts` entry matching one HTTPS origin, for example `https://example.org/*`. Use local CSS and optionally JavaScript with `"world": "MAIN"`. Dino runs these on the top page at DOM ready. Review site access before installation and reload the page after changes. Private tabs exclude extensions. Scripts can read and change page contents. Store extensions, background workers and browser APIs are unsupported.
- **Updates** · Open windows share installation status. One window handles each Android confirmation request.

### Highlights from 0.6.19

- **Settings** now puts Updates, Search engine, Customize start page and Modified at the top. Hold the menu button to get there directly.
- **New tabs** open with a brief light sweep. The menu button animates into a black Dino mark. Reduced motion skips these effects.
- **Notes & tasks** lives on the regular start page. Use Save to store a note and up to 50 checklist items in the encrypted local library.
- **Tab actions → Recently closed** restores an individual page from up to ten entries in the current session. Clearing browsing history removes closed tabs in the selected time range. On a keyboard, try Ctrl+Shift+A, Ctrl+Shift+T and Ctrl+Tab.
- **Settings → Sound** adds headphone crossfeed and a stereo width slider for supported EQ playback. Set width to 0 for mono or 100 for original stereo.

### Highlights from 0.6.18

- **Tab recovery** discards an abandoned update snapshot when browsing continues. A successful installation can still restore regular tabs once.
- **Navigation** shows the start page label and icon on Home tabs and closes unfinished address edits when an incoming link opens. Repeated visits with long titles no longer duplicate consecutive history entries.
- **Bookmarks** support addresses up to 8,192 characters in encrypted Android transfers. HTML import and export share a 16 MiB limit. For larger files, use encrypted transfer.

### Highlights from 0.6.17

- **Back gestures** show how far you have dragged on devices with predictive back. Reverse direction to stay on the page.
- **Tab search** filters duplicate addresses. Search open tabs with `@tabs`, saved pages with `@bookmarks` and past visits with `@history`.
- **Bookmarks and Sound** support encrypted bookmark transfer and portable EQ curves. See the [cross-platform guide](../docs/DINO-ROADMAP.md) for shared folder setup and limits.

### Highlights from 0.6.15

- **Tab gestures** let you swipe left or right to close a card. Short drags spring back. Undo shows the tab title. After closing the last regular tab, tap **+** to open a new page.
- **Updates** require Android confirmation. If Android reports a blocked installation or verification failure, Dino discards the staged file and waits for a newer build.

- **Bookmarks** opens and filters without forcing a second layout while the list is being drawn. Removing a bookmark from the toolbar also removes its old recovery copy.
- **Tab cleanup** skips empty Home tabs in the reopen list. Undo stays tied to the page you closed. Closing a group or forgetting a site avoids loading suspended pages just to close them.
- **Library recovery** keeps a readable copy if a save fails after restoring from backup.

### Highlights from 0.6.14

- **Bookmarks** shows the site name and address together. Search by title, address, or folder. Tap **Newest** to sort A–Z, or use a bookmark’s menu to open it in a new tab.
- **Tabs** highlights the current page. Use the layout button beside the tab count to switch between preview cards and a compact list.
- Closing several tabs now leaves one timed **Undo** prompt for the last page. The equalizer releases detached players and closes its audio context when switched off or when you leave the page.

### Previous preview changes

- Shields filters YouTube player ad data and sponsored placements and skips ads when YouTube provides a working Skip button. Some ads may still appear.
- Settings glass panels no longer show rectangular shadows or hard edges behind the rows. Glass intensity and reduced-glass settings still apply.

- The upgrade restores old saved zoom values to 100% and keeps zoom choices you make after the upgrade.
- **Settings** puts Updates, search engine, and start-page customization at the top. Hold the search engine icon in the address bar to change engines there.
- Browser panels request high refresh rates on supported displays. Tab preview capture waits for the page to settle, and Settings scrolling has a frame-timing benchmark.

- Page zoom scales the whole website so larger text stays aligned with buttons and fields. When a page is zoomed, Dino Menu offers **Reset page zoom to 100%**.
- Start-page and browser dialogs configure their windows on Android’s UI thread to avoid a crash when opening them.

- Every regular tab gets a landscape. The clock and shortcuts sit above it. Use **Customize** to change the start-page controls.
- The bottom controls float above websites in Classic, Bottom, and Compact layouts. The page stays the same size while the dock expands, collapses, or opens the menu.
- The glass toolbar and dock ease into site colors as pages appear. The loading line fits inside the toolbar, and the current tab can carry its site color into the tab tray.
- **Settings → Appearance → Animations** offers System, Reduced, and Off. **Glass intensity** previews changes, and **Reduce glass** switches to solid surfaces.

## Browser controls and features

- **Browser controls.** Classic uses a slim bottom dock with Home, Bookmarks, Search, Tabs, and Menu. Tap Bookmarks on a website to save it, or long-press to open the library. Choose Classic, Bottom, or Compact under **Settings → Appearance**.
- **Dino Menu.** The floating glass panel groups common actions and keeps Back, Forward, Share, and Reload in its footer. The search button, **Quick controls**, and **More actions** open the rest.
- **Tabs and start page.** Pages animate to and from their tab cards. Each card has a menu for pinning, grouping, and selecting. **Customize** also controls the clock, shortcuts, and privacy activity.
- **Shields.** Choose Standard, Aggressive, or Off, block scripts on a specific site, or use **Forget this site** on supported WebView versions to clear site storage, cache, cookies and history.
- **Settings.** Browse four clusters, use the search field, or customize the quick settings. Set **Glass intensity** or **Reduce glass** in Appearance or Dino Menu.

The collapsed dock samples the page after scrolling settles. The expanded dock follows the site tint. Dino Menu, Shields, and Sound use a single frozen, low-resolution backdrop while open. The start page uses glass over Compose content. Rendering quality steps down with sustained jank, Battery Saver, thermal pressure, or **Reduce glass**. See the [feasibility decision](docs/GLASS_DECISION.md) and [performance notes](docs/PERF.md).

<table>
  <tr>
    <th>Start page</th>
    <th>Dino Menu</th>
    <th>Settings</th>
    <th>Tab tray</th>
  </tr>
  <tr>
    <td><a href="docs/screenshots/dino-redwood-start.webp"><img src="docs/screenshots/dino-redwood-start.webp" width="185" alt="Dino start page with Redwood Mist, a large clock, shortcuts, and the glass dock"></a></td>
    <td><a href="docs/screenshots/dino-glass-menu.png"><img src="docs/screenshots/dino-glass-menu.png" width="185" alt="Dino Menu showing the action list and fixed page controls"></a></td>
    <td><a href="docs/screenshots/dino-glass-settings.png"><img src="docs/screenshots/dino-glass-settings.png" width="185" alt="Dino Settings with Updates, search engine, and start-page shortcuts above the category cards"></a></td>
    <td><a href="docs/screenshots/dino-glass-tabs.png"><img src="docs/screenshots/dino-glass-tabs.png" width="185" alt="Dino tab tray showing Regular and Private, tab search and tab actions"></a></td>
  </tr>
</table>

[Bookmarks](docs/screenshots/dino-glass-bookmarks.png) · [Compact tab list](docs/screenshots/dino-glass-tab-list.png) · [Landscape credits](WALLPAPER_CREDITS.md) · [Sound panel screenshot](docs/screenshots/dino-glass-sound.png) · [Phase-by-phase status and open checks](docs/DINO_GLASS.md) · [Material Symbols Rounded license](core-ui/src/main/assets/licenses/material-symbols.txt)

## Download the public Android preview

[**Download 0.6.24 · build 31**](https://github.com/shubh26000/dino-browser/releases/download/android-v0.6.24/Dino-Browser-Android-0.6.24-build31-preview.apk) · [Release notes](https://github.com/shubh26000/dino-browser/releases/tag/android-v0.6.24) · [SHA-256](https://github.com/shubh26000/dino-browser/releases/download/android-v0.6.24/Dino-Browser-Android-0.6.24-build31-preview.apk.sha256) · [Previous release](https://github.com/shubh26000/dino-browser/releases/tag/android-v0.6.23)

On 0.6.23, open **Settings → Updates → Check for updates**. Build 31 uses the same package and preview certificate as 0.6.23 with debugging disabled. Android 8.0 or newer is required.

**Updating from 0.6.23** · Choose **Restart to update**, accept Android’s update confirmation and reopen Dino. Check for 0.6.24 (31) in app information. If Android blocks the install, keep device protections enabled. [Manual QA](MANUAL_QA.md)

[Verified on Android 15](https://github.com/shubh26000/dino-browser/actions/runs/53309482449) · Dino 0.6.23 downloaded build 31 from the public feed. Android installed it in place and the installed APK matched the published SHA-256. The bookmark and open tab survived relaunch. The test emulator has no Play Protect.

## Build and run

1. Open the `android/` folder in Android Studio.
2. Use JDK 21 and install Android SDK 37.2 and Build Tools 37.0.0 in SDK Manager.
3. Select the `githubDebug` or `playDebug` build variant in the **Build Variants** panel.
4. Run `app` on an Android 8.0 or newer device with WebView 110 or newer. The debug package ends in `.debug`.

```powershell
cd android
.\gradlew.bat :app:assembleGithubDebug :app:assemblePlayDebug
.\gradlew.bat ktlintCheck testDebugUnitTest :app:lintGithubDebug :app:lintPlayDebug
.\gradlew.bat :data:connectedDebugAndroidTest :core-glass:connectedDebugAndroidTest :app:connectedGithubDebugAndroidTest
```

Debug APKs are under `app/build/outputs/apk/github/debug/` and `app/build/outputs/apk/play/debug/`. The connected tests require a running emulator or USB device with a supported WebView. They use loopback fixtures enabled only in debug builds.

The local build passed Kotlin style checks, Android lint for both flavors, unit tests, and the browser and Keystore device tests on the Android 16.1 emulator with WebView 158.

## Windows-to-Android map

| Windows source | Android implementation |
| --- | --- |
| `tokens.css`, theme contrast checker | `core-ui` palettes, spacing, shape, icon, and contrast tests |
| `browser-store.js` | `data` browser library, validators, migration, and Android Keystore encryption |
| `navigation.js`, `navigation.test.js` | `feature-browser` address parser and ported navigation vectors |
| `main.js`, renderer UI and site views | `app` entry point and `feature-browser` Compose screens and WebView controller |
| `tab-organization.js`, start page, and settings | `feature-browser` includes tab groups and reordering, automatic wallpaper rotation and shortcut customization, and a searchable Settings registry. |
| `privacy/`, `audio/`, desktop updater | Isolated WebView profiles, the native Sound panel with a Web Audio graph, and a GitHub APK updater powered by Android Package Installer. |

## Phase status

| Phase | Files and behavior | Acceptance checks |
| --- | --- | --- |
| 1. Foundation | `app/build.gradle`, `DinoApplication.kt`, `core-ui/DinoTheme.kt`, and `data`. Android distribution flavors, Hilt bindings, ten theme choices, and a versioned AES-256-GCM library with atomic writes and backup recovery. | Palette contrast, existing-schema migration, authenticated ciphertext, backup recovery, and Android Keystore reopening. |
| 2. Browser essentials | `Navigation.kt`, `WebTabs.kt`, `BrowserScreen.kt`, `LibraryScreens.kt`, and `PageActions.kt`. Address editing, navigation, history, folder bookmarks, download list, page find, PDF print, archive export, source, sharing, and desktop user agent. | Windows URL vectors and a local Compose/WebView navigation test. Remaining Phase 2 scope is below. |
| 3–4. Tabs, start page, and settings | The browser already includes a responsive tab grid, pinning, Undo, opt-in URL session restoration, a clock and shortcuts, search engine choices, themes, and address bar placement. | Wider layouts, full tab organization, and advanced settings have additional acceptance criteria. |
| 0.4.0 Android revision | Private windows, ten-band per-site Sound, GitHub APK updates, site overrides, and portable encrypted backups. | Connected WebView tests cover private isolation and measured audio, with unit tests for portable backups and the library codec. |

## New in 0.4.0

- Open **New private tab** from Menu. Private windows use isolated WebView profiles, avoid adding pages to Dino history, and block screenshots by default. Private mode requires WebView support for both isolated profiles and browsing-data deletion.
- Open **Sound** on a page that is playing media. Enable EQ for that site, select a preset or adjust ten bands, and use Compare to hear the original balance. The signal meter follows the processed audio. Media that WebView cannot capture, including protected streams, keeps its original playback.
- Open **Settings → Data and storage** to clear selected categories, transfer HTML bookmarks, or create and restore an offline passphrase-encrypted backup. Reopen Dino after restoring a backup. **Site settings → All sites** shows stored overrides and lets you edit or reset them.
- In the GitHub flavor, use **Settings → Updates** to check for a release or choose a local APK. Dino verifies the version, package, installed signer and Android compatibility. Release downloads also have a SHA-256 and size check. Android can request installation permission or confirmation. Dino restores regular tabs once on the first launch after the update.

## New in 0.5.0

- Use **Customize** on the start page to add or edit shortcuts and toggle the Shields and recent-page widgets. [Landscape sources and credits](WALLPAPER_CREDITS.md)
- Use **Group** on a tab card to create a group or move the tab into an existing one. Long-press and drag to reorder tabs within a group. Wide layouts show a tab strip, and regular tab cards show previews after switching away.
- **Settings → Gestures** adds a practice area that recommends a swipe distance, plus page history gestures, mouse navigation and optional pull to refresh.
- **Settings → Sound** adds speaker and headphone curves, custom preset JSON transfer, Android media controls, a background playback switch and fullscreen picture-in-picture.
- **Settings → Site settings** opens Android permissions and can enable one-time camera and microphone prompts for the active HTTPS site. **Shields** can import a hosts file, fetch a custom list by HTTPS, hide known ad containers, and opt into WebView Safe Browsing.
- **Settings → About → Diagnostics** shows runtime information and can save a local report. The optional live console stays in memory. **Data and storage** shows estimates for the encrypted library and its records.
- Same-origin signed-in GET downloads use the Android document picker. Dino sends cookies only to the same origin, including on redirects.

## Known gaps

- Android Download Manager remains the default. The new Dino controls handle ordinary web downloads while Dino runs. Signed-in same-origin downloads use the document picker. Blob, data and POST-backed downloads and full MediaStore integration remain open.
- Omnibox suggestions stay on the device. Remote suggestions, one-time popup exceptions and full desktop extension APIs remain outside this preview.
- Shields supports a subset of Adblock network rules. Full EasyList syntax, per-cookie request counts and HTTP fallback remain open. Release builds require HTTPS.
- Device-specific calibration, the physical-device matrix, TalkBack, output switching on real Bluetooth devices, wide-layout screenshot coverage, and long-session tests remain open.

## Releases

Public Android previews starting with 0.6.3 use the installed updater’s Android tag format. Each release includes an APK, its checksum and `latest.json`. The 0.6.3 release on the original Android-only repository brings older installs onto the unified GitHub feed.

For 0.6.24 build 31, run `./gradlew :app:assembleGithubPreview` from `android/`. This variant disables debugging, uses the release network policy and retains the preview package suffix and development signing configuration. Only a build signed with the original preview key can upgrade existing previews. Never distribute a CI runner’s locally signed test APK as an update.

Public previews are published separately from the production workflow. Attach the original-key preview APK, its SHA-256 file and matching `latest.json` to a public `android-v<version>` release. The Android updater skips drafts and GitHub prereleases. Keep the desktop release selected as Latest.

The production [Android release workflow](../.github/workflows/android-release.yml) uses `android-v<version>` and publishes a signed GitHub APK, Play app bundle, SHA-256 file, and `latest.json` for the updater. Set `DINO_ANDROID_KEYSTORE_BASE64`, `DINO_ANDROID_STORE_PASSWORD`, `DINO_ANDROID_KEY_PASSWORD`, and `DINO_ANDROID_KEY_ALIAS` as GitHub Actions secrets before tagging a release. The Android updater reads public Android release tags from the shared repository and checks the APK against the app’s installed signing certificate. The development APK uses a debug certificate and the `.debug` package. The Play flavor leaves APK installation to Play.

Before the first production APK, use Android Studio’s **Build > Generate Signed Bundle / APK** and **Create new** to generate a release keystore outside this repository. Choose a validity of at least 25 years, keep an encrypted backup offline, and store the passwords separately in a password manager. Record the signing certificate fingerprint and verify the public APK with `apksigner verify --print-certs`. Updates to an existing GitHub installation need its signing identity. For the Play flavor, use Play App Signing and protect the upload key. [Android signing guide](https://developer.android.com/studio/publish/app-signing)

Source code is MIT licensed. See [LICENSE](LICENSE), [PRIVACY.md](PRIVACY.md), and [MANUAL_QA.md](MANUAL_QA.md).

## Dino Menu and Settings

Open the browser Menu for site controls, quick tiles, and searchable actions. Long-press Menu to open Settings directly. The toolbar and quick tiles can be edited under **Appearance**. Settings and command search use the same registry and accept links such as `dino://settings/shields/https-first`.

See [SETTINGS.md](SETTINGS.md) for each setting, its default, and where it takes effect.
