# Dino Glass Phase 0 decision

Use **adaptive color for browser controls over live web pages**. Use captured Compose content as the first candidate for actual blur and refraction on Dino-owned screens. The emulator rendered both Backdrop and Haze blur over the test WebView, but every WebView scroll run missed the frame-time target. Keep continuous WebView sampling out of production until hardware testing can qualify it.

## What ran

The standalone [glass probe](../spikes/glass-probe/README.md) ran on the Android 16 `Medium_Phone_API_36.1` emulator with hardware acceleration and a 1080 × 2400 display. It used light and dark pages, a long checkerboard page with a fixed header, an iframe, generated inline video, and a Compose control scene. The automated run captured 21 static cases, measured 10 scroll cases, compared four page layouts, and repeated the frozen modal for 100 open/close cycles. A separate emulator check entered and exited fullscreen video.

| Approach | Emulator result | Decision |
| --- | --- | --- |
| Kyant Backdrop over `AndroidView(WebView)` | Softened the color boundary under the toolbar while the adjacent page stayed sharp. The Compose control also blurred. | Evaluate first for grouped Compose controls, starting at half source resolution. Keep live WebView use experimental. |
| Haze Sources and Backdrop | Both softened the WebView and Compose boundaries, with identical sampled values in the light WebView case. | Keep Sources as a Compose blur candidate. The emulator exercised Backdrop's source fallback. Native same-window sampling requires SDK 37.2+ and a separate run. |
| `WebView.draw` strip | The light fixture produced an opaque 254 × 40 sample with three expected flat colors. The scrolling run used a 40 ms minimum capture interval. | Keep as a probe. Drawing the WebView into a software bitmap added work, and separately composited content still needs validation. |
| Window-region PixelCopy | An opaque 254 × 40 sample included 256 pixels from the toolbar's own magenta marker. | Drop this approach for live floating bars. Its input can contain the previous toolbar frame. |
| One frozen `WebView.draw` frame | All four fixtures produced nontransparent 270 × 568 snapshots with visible content. The video fixture's pixel count alone cannot establish which media pixels were captured. | Consider for ordinary web sheets after device checks. Clear the snapshot on dismissal and on tab or profile change. Use a tint for private tabs, fullscreen media, and unavailable sources. |
| Native dialog blur | `isCrossWindowBlurEnabled` returned true and the area behind the dialog blurred. | Consider for sheets where cross-window blur is enabled, with a tint when the system disables it. |
| Fullscreen video | The custom view reported both show and hide. Two fullscreen screenshots show the clip advancing. | Keep fullscreen video on its custom view and use a dimmed overlay or tint for controls. |

The frozen modal stress test recorded 152,063 KiB of process PSS before the 100 cycles and 150,775 KiB after. This gives one before-and-after memory check for the frozen path. Heap retention across rendering paths remains unmeasured.

## Scroll measurements

The probe collected Android `FrameMetrics` for each test activity. The table shows the 95th percentile for total frame duration and reported GPU duration, in milliseconds.

| Source | Method | Frames | Total p95 | GPU p95 |
| --- | --- | ---: | ---: | ---: |
| WebView | Tint baseline | 30 | 465.39 | 29.51 |
| WebView | Backdrop | 14 | 1,289.26 | 21.69 |
| WebView | Haze Sources | 15 | 897.61 | 29.69 |
| WebView | Haze Backdrop fallback | 17 | 907.38 | 25.31 |
| WebView | WebView.draw strip | 33 | 635.17 | 31.15 |
| WebView | PixelCopy strip | 30 | 497.78 | 23.67 |
| Compose | Tint baseline | 261 | 43.02 | 31.63 |
| Compose | Backdrop | 262 | 36.47 | 30.02 |
| Compose | Haze Sources | 263 | 35.61 | 30.88 |
| Compose | Haze Backdrop fallback | 260 | 44.36 | 30.53 |

All sampled frames exceeded 16.67 ms, including the tint baselines. The small, uneven WebView sample sizes and emulator load make differences between GPU percentiles unsuitable for checking the 4 ms incremental GPU budget. Use repeated, matched runs on real hardware for that measurement. Static captures establish that an approach can render on this emulator. Continuous footage and frame analysis are still needed to qualify flicker, tearing, and stale frames.

## Floating toolbar layout

The probe scrolled to the last line of a synthetic page. Its measured bottom edge was compared with the top of the bottom toolbar. Values are approximate physical pixels from the 1080 × 2400 emulator.

| Layout | Last line at end of scroll | Decision |
| --- | --- | --- |
| Full edge-to-edge without bottom clearance | 185 px below the toolbar's top | Content can be obscured. |
| Document-start bottom spacer | 41 px above the toolbar | The fixture passed. Avoid changing real page layout through a synthetic element. |
| Resize WebView after the toolbar settles | 185 px below before the resize, 20 px above after | Use the settled resize to keep the end of the page reachable. Test scroll anchoring and focus when the viewport changes. |
| Reserve the top bar only | 185 px below the toolbar's top | Top reservation can protect fixed headers. Pair it with bottom clearance. |

Reserve the top bar where it overlaps site navigation, and settle the bottom viewport clearance when the toolbar finishes moving. The animated transition should leave the WebView bounds stable until the final position. Validate keyboard, cutout, navigation-mode, and short-page behavior when this layout is integrated.

## Implementation checkpoint

- Derive an opaque web toolbar tint from the existing `WebTabs` site-color hint when `matchSiteColors` is enabled. Use theme and private-mode colors otherwise. Apply a contrast floor to text and icons and preserve a rim for the floating shape.
- Prototype optics on the start page, Settings and tab tray using a shared Compose source. Keep opaque controls available in reduced-glass conditions. Use theme tint as the initial fallback for web sheets and menus until their capture paths pass device testing.
- The probe compiled with Kotlin Compose 2.4.21 and Android SDK 37.2. The production build uses Kotlin Compose 2.2.10, which rejected the current rendering dependencies' Kotlin metadata in the probe. Validate a compatible dependency set or a production compiler upgrade before adding either library to the app.
- This pass covers the emulator. The spec's low-end, mid-range and flagship physical runs, older Android fallback behavior, native Haze Backdrop, protected video, and production performance budgets remain open. The emulator data does not establish readiness for live WebView glass.

Phase 0 ends at this report. Production implementation starts at Phase 1.
