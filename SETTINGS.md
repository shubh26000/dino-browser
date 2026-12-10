# Dino Android Settings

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
| `shields/filter-status` | Read-only | ShieldRules |
| `site-settings/desktop-default` | Off | WebTabs.applyAgent |
| `site-settings/permissions` | Read-only | WebTabs.onPermissionRequest |
| `gestures/swipe-panel` | On | ControlToolbar pointer handling |
| `gestures/swipe-tabs` | On | ControlToolbar pointer handling |
| `gestures/keyboard` | On | BrowserScreen hardware key handling |
| `downloads/ask-downloads` | Off | BrowserScreen onDownload |
| `downloads/notifications` | On | PageActions.startDownload |
| `downloads/open` | Action | LibraryScreens download list |
| `accessibility/pinch-zoom` | On | WebTabs.applySite |
| `storage/clear-history` | Action | LibraryScreens history confirmation |
| `storage/reset-settings` | Action | BrowserScreen confirmation and SettingsRegistry reset |
| `about/version` | Action | LibraryScreens version details |

## Verification scope

- Unit checks exercise default values, keys, reset behavior, known deep links, search matching, toolbar layout validation, URL cleanup, and host allow rules.
- Android 16.1 emulator tests passed for back and forward navigation, bookmarking, tracking URL cleanup, shared Settings and tile state, and the command-search keyboard leaving the WebView viewport unchanged.
- The Android preview applies a bundled set of ad and tracker host rules, explicit per-host exceptions, tracking parameter cleanup, HTTPS upgrades, and WebView’s third-party cookie policy. The WebView cookie API exposes policy state. Dino displays that state in the Shields sheet.
- This revision includes phone bottom and landscape side panels and an end-aligned wide-screen panel. The latter is aligned below the toolbar. Per-device golden screenshots, private-mode runtime coverage, and the performance budget measurements remain open.
