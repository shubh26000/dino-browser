# Dino Browser for Android

Dino is a native Android browser built with Kotlin, Jetpack Compose, Material 3, Hilt, and Android System WebView. This standalone repository continues the [Windows Dino Browser](https://github.com/shubh26000/dino-browser) project with a mobile interface and Dino’s own artwork.

## Run on Windows

1. Open this repository in Android Studio.
2. Use JDK 21 and install Android SDK 37.2 and Build Tools 37.0.0 in SDK Manager.
3. Select the `githubDebug` or `playDebug` build variant in the **Build Variants** panel.
4. Run `app` on an Android 8.0 or newer device with WebView 110 or newer. The debug package ends in `.debug` so it can coexist with the earlier Dino preview.

```powershell
.\gradlew.bat :app:assembleGithubDebug :app:assemblePlayDebug
.\gradlew.bat ktlintCheck testDebugUnitTest :app:lintGithubDebug :app:lintPlayDebug
.\gradlew.bat :data:connectedDebugAndroidTest :app:connectedGithubDebugAndroidTest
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
| `tab-organization.js`, start page, and settings | The current tab grid, start page, and settings live in `feature-browser`. Dedicated modules follow with those phases. |
| `privacy/`, `audio/`, `navigation-gestures/`, desktop updater | Android equivalents are tracked in Known gaps below. |

## Phase status

| Phase | Files and behavior | Acceptance checks |
| --- | --- | --- |
| 1. Foundation | `app/build.gradle`, `DinoApplication.kt`, `core-ui/DinoTheme.kt`, and `data`. Android distribution flavors, Hilt bindings, ten theme choices, and a versioned AES-256-GCM library with atomic writes and backup recovery. | Palette contrast, existing-schema migration, authenticated ciphertext, backup recovery, and Android Keystore reopening. |
| 2. Browser essentials | `Navigation.kt`, `WebTabs.kt`, `BrowserScreen.kt`, `LibraryScreens.kt`, and `PageActions.kt`. Address editing, navigation, history, folder bookmarks, download list, page find, PDF print, archive export, source, sharing, and desktop user agent. | Windows URL vectors and a local Compose/WebView navigation test. Remaining Phase 2 scope is below. |
| 3–4. Tabs, start page, and settings | The browser already includes a responsive tab grid, pinning, Undo, opt-in URL session restoration, a clock and shortcuts, search engine choices, themes, and address bar placement. | Wider layouts, full tab organization, and advanced settings have additional acceptance criteria. |

## Known gaps

- Downloads use Android’s Download Manager for regular web URLs. Blob and data downloads, authenticated downloads, explicit pause and resume, and the full MediaStore workflow are still pending. Android 8 and 9 use app-scoped download storage.
- Omnibox suggestions come from local tabs, history, and bookmarks. Remote suggestions, one-time popup exceptions, persisted per-site desktop mode and zoom, and the in-app developer console are pending.
- Tab groups, drag ordering, thumbnails, tablet tab strip, wallpaper picker, editable shortcuts, and start-page widgets are pending. The current start page uses a native gradient.
- Shields uses bundled host rules, tracking-parameter cleanup, HTTPS upgrades and WebView’s third-party cookie policy. Remote filter lists, cosmetic filtering, per-cookie request counts and HTTP fallback prompts are pending. Camera and microphone requests are currently denied. Release builds require HTTPS.
- Private profile isolation, the full Sound equalizer, transient cache cleanup on disk, and page-level navigation gesture calibration remain pending. The current Sound control mutes a site on WebView providers that support it. Adaptive chrome uses the page’s declared theme color.
- Android extensions, default-browser role prompts, release signing, updater installation and session migration, and long-session testing are pending. The CI workflow currently uses an API 36 emulator. The API 26, 30, 34, and 37 matrix is pending.

## Releases

The releases are planned to use the `android-v<version>` tag series. The Gradle release tasks currently produce an unsigned GitHub APK and a Play bundle for build verification. Production signing, update metadata, and release publishing are pending. The development APK uses Android’s debug certificate and is suitable for emulator testing.

Before the first public APK, use Android Studio’s **Build > Generate Signed Bundle / APK** and **Create new** to generate a release keystore outside this repository. Choose a validity of at least 25 years, keep an encrypted backup offline, and store the passwords separately in a password manager. Record the signing certificate fingerprint and verify the public APK with `apksigner verify --print-certs`. Updates to an existing GitHub installation need its signing identity. For the Play flavor, use Play App Signing and protect the upload key. [Android signing guide](https://developer.android.com/studio/publish/app-signing)

Source code is MIT licensed. See [LICENSE](LICENSE), [PRIVACY.md](PRIVACY.md), and [MANUAL_QA.md](MANUAL_QA.md).

## Control Panel and Settings

Open the browser Menu for site controls, quick tiles, and searchable actions. Long-press Menu to open Settings directly. The toolbar and quick tiles can be edited under **Appearance**. Settings and command search use the same registry and accept links such as `dino://settings/shields/https-first`.

The current revision covers the registry entries in [SETTINGS.md](SETTINGS.md). Wallpaper controls, tab-group settings, private browsing, EQ, updater, advanced storage and diagnostics, and the full device screenshot matrix are still open.
