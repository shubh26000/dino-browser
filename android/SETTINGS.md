# Dino Android Settings

Hold **Menu** to open Settings. The shortcut bar opens Updates (GitHub edition), Search engine and Customize. Choose **Modified** beside the title to review settings you changed. Private browsing hides the Updates and Customize shortcuts.

Open **Appearance** to adjust the glass preview. Drag toward the right for a denser frost. The new value applies when you release the slider. Reduce glass, high contrast and power or performance limits can keep controls solid. Use the section menu to jump between groups or reset a section.

Each row below corresponds to the standalone Android app’s `SettingsRegistry`. Settings, command search, and `dino://settings/<section>/<id>` use the same entries. Device preferences and host overrides are stored in the encrypted browser library. The schema preserves values from the 0.2.0 preview.

| ID | Default | Applied in |
| --- | --- | --- |
| `general/engine` | Google | BrowserScreen.submit, BrowserStart |
| `general/suggestions` | On | BrowserScreen.AddressBar suggestions |
| `general/address-display` | Off | BrowserScreen.AddressBar |
| `general/startup` | On | BrowserRepository.saveSession |
| `general/external-links` | On | BrowserScreen external intent effect |
| `start-page/clock` | On | BrowserStart |
| `start-page/clock-format` | Off | BrowserStart clock format |
| `start-page/date` | On | BrowserStart date |
| `start-page/seconds` | Off | BrowserStart clock ticker |
| `start-page/search-box` | On | BrowserStart |
| `start-page/shortcuts` | On | BrowserStart |
| `start-page/customize` | Action | Shortcut editor and widgets. Each new regular tab gets a landscape automatically. |
| `appearance/theme` | Dino | MainActivity.DinoTheme |
| `appearance/address-position` | Action | BrowserScreen scaffold |
| `appearance/toolbar` | Back, Forward, New tab, Tabs, Menu | PanelEditor and ControlToolbar |
| `appearance/panel-tiles` | Shields, Sound, HTTPS-first, Desktop, Match colors, Mute, Find, Bookmark | PanelEditor and BrowserControlPanel |
| `appearance/animations` | System | ControlPanel.OverlaySurface and ControlToolbar |
| `appearance/haptics` | On | ControlToolbar and panel tiles |
| `appearance/site-colors` | Action | BrowserScreen chrome blend |
| `appearance/system-bars` | On | BrowserScreen inset background |
| `appearance/hide-toolbar` | On | WebView scroll listener and BrowserScreen toolbar stack |
| `appearance/tab-layout` | Off | BrowserScreen.TabBoard |
| `appearance/default-zoom` | 100% | WebTabs.updateSite |
| `tabs/open-next` | Off | WebTabs.newTab |
| `tabs/confirm-close` | On | BrowserScreen close-other-tabs action |
| `tabs/block-popups` | On | WebTabs.onCreateWindow |
| `tabs/session-cap` | Read-only | WebTabs.session |
| `shields/enabled` | On | ShieldPolicy and WebTabs |
| `shields/ads-and-trackers` | On | WebTabs.shouldInterceptRequest |
| `shields/tracking-parameters` | On | ShieldRules.navigate |
| `shields/https-first` | On | ShieldRules.navigate |
| `shields/third-party-cookies` | On | WebTabs.applySite |
| `shields/keep-site-data` | Action | WebStartup.prepare and Exit |
| `shields/persistent-cache` | Action | WebTabs.applySite |
| `shields/filter-status` | Action | Import or fetch a hosts list or supported Adblock network rules |
| `shields/extensions` | Action | Review, install or disable local single-site extensions |
| `shields/custom-hosts` | On | ShieldRules uses the list after import |
| `shields/cosmetic` | Off | Hide common ad containers on pages |
| `shields/safe-browsing` | Off | WebView settings for regular tabs |
| `site-settings/desktop-default` | Off | WebTabs.applyAgent |
| `site-settings/permissions` | Action | Android app permission settings |
| `site-settings/ask-for-media` | Off | One-time prompt for the regular active HTTPS origin |
| `site-settings/manage` | Action | Site settings panel for saved hosts |
| `private/secure` | On | PrivateActivity screenshots and recents |
| `private/close-on-leave` | Off | PrivateActivity.onStop |
| `private/notification` | On | PrivateActivity, subject to Android permission |
| `private/notification-permission` | Action | Android notification settings |
| `sound/enabled` | On | EqualizerEngine master control, per-site processing starts off |
| `sound/crossfeed` | Off | Blend low frequencies between channels during EQ playback |
| `sound/width` | 100% | Set the stereo width from 0% (mono) to 150% |
| `sound/limiter` | On | Sound graph limiter |
| `sound/preamp` | 0 dB | Sound graph input gain |
| `sound/remember` | On | BrowserScreen per-site curve persistence |
| `sound/compare` | Hold | SoundPanel dry comparison |
| `sound/clear-curves` | Action | Clear saved curves after confirmation |
| `sound/profiles` | Action | Output curves and custom preset JSON transfer |
| `sound/background` | On | Pause HTML media when Dino leaves the foreground if turned off |
| `sound/media-controls` | Off | Android media session for regular tabs |
| `sound/pip` | On | Android fullscreen picture-in-picture |
| `gestures/swipe-panel` | On | ControlToolbar pointer handling |
| `gestures/swipe-tabs` | On | ControlToolbar pointer handling |
| `gestures/keyboard` | On | BrowserScreen hardware key handling |
| `gestures/page-navigation` | On | Two-finger history navigation |
| `gestures/invert` | Off | Reverse page swipe and horizontal wheel history |
| `gestures/distance` | 72 dp | Gesture distance threshold |
| `gestures/setup` | Action | Recommend a threshold from three practice swipes |
| `gestures/mouse-buttons` | On | Mouse back and forward buttons |
| `gestures/horizontal-wheel` | Off | Horizontal wheel history on pages that cannot scroll sideways |
| `gestures/pull-refresh` | Off | Pull down from the top of the page |
| `downloads/managed` | Off | Keep public downloads in Dino to pause, resume or save a copy |
| `downloads/ask-downloads` | Off | BrowserScreen onDownload |
| `downloads/notifications` | On | PageActions.startDownload |
| `downloads/open` | Action | LibraryScreens download list |
| `accessibility/pinch-zoom` | On | WebTabs.applySite |
| `storage/clear-history` | Action | LibraryScreens history confirmation |
| `storage/manage` | Action | StoragePanel cleanup, bookmark transfer, encrypted backup and reset |
| `storage/reset-settings` | Action | BrowserScreen confirmation and SettingsRegistry reset |
| `updates/check` | Action | GitHub flavor `DinoUpdater` status and installation screen |
| `updates/download-automatically` | On | GitHub flavor foreground update checks in release builds |
| `updates/wifi` | On | GitHub flavor automatic download network policy |
| `about/version` | Action | LibraryScreens version details |
| `about/diagnostics` | Action | Diagnostic viewer and local text export |
| `about/record-console` | Off | In-memory page console for regular tabs |

## Verification scope

- Unit checks exercise default values, keys, reset behavior, known deep links, search matching, toolbar layout validation, URL cleanup, and host allow rules.
- Android 16.1 emulator tests passed for back and forward navigation, bookmarking, tracking URL cleanup, shared Settings and tile state, and the command-search keyboard leaving the WebView viewport unchanged.
- The Android preview applies a bundled set of ad and tracker host rules, explicit per-host exceptions, tracking parameter cleanup, HTTPS upgrades, and WebView’s third-party cookie policy. The WebView cookie API exposes policy state. Dino displays that state in the Shields sheet.
- This revision includes phone bottom and landscape side panels and an end-aligned wide-screen panel below the toolbar. Per-device golden screenshots and performance measurements remain open.
