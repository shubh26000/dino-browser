# Dino Glass implementation status

| Phase | Work delivered |
| --- | --- |
| 0. Feasibility | Standalone probe and emulator results comparing Backdrop, Haze, capture options and viewport layouts. [Decision](GLASS_DECISION.md) |
| 1. System | Core glass module, Backdrop and Haze adapters, contrast guard, JankStats governor, Material Symbols Rounded, reusable controls, debug catalog and captured-pixel tests. |
| 2. Browser chrome | Classic, Bottom and Compact layouts, a wide tab strip, host capsule, address suggestions, navigation progress, and a glass dock that compacts when scrolling settles. |
| 3. Menu and Shields | Animated floating Dino Menu, search across actions and Settings, quick tiles, pinning, optional local smart order, site overrides, and a frozen page backdrop for Menu, Shields, and Sound. |
| 4. Tabs and start page | Regular and Private entry points, tab search, multi-select actions, groups, animated tab cards and page transitions, direct shortcut addition, and the wallpaper library with glass controls. |
| 5. Settings | Thirteen registry-driven groups, quick settings, setup checkup, live previews, bottom search, section anchors, row resets, and layout-specific navigation. |
| 6. Secondary surfaces | Glass settings pickers, confirmation dialogs, Sound and Shields sheets, permission confirmation, find controls, download status in Dino Menu, snackbars and fullscreen browser controls. |
| 7. Verification | Unit tests, emulator UI and captured-pixel tests, a profileable benchmark variant and CI steps, README screenshots, and the [manual QA checklist](../MANUAL_QA.md). |

## Decisions and open criteria

Live refraction uses Compose sources. The collapsed dock samples a 6 × 6 patch of the active WebView after at least 170 ms of scroll idle. Menu, Shields, and Sound share a single frozen source, at most 24 × 42 pixels, for the duration of the overlay. Each sample adjusts the tint while retaining the worst-case contrast floor. Private tabs, unavailable samples, and the solid quality tier use the tinted fallback. Continuous WebView refraction, per-element live luminance readback on Compose sources, and a half-resolution cap for the Backdrop renderer remain open.

The menu uses a transform from its trigger and the segmented controls have a sliding selection lens. The tab tray uses an in-memory page thumbnail for the page-to-card transition while the browser keeps a single WebView for each open tab. New tabs expand from the add control when its bounds are available. Tab cards animate insertion, removal, and placement, and the transforms respect Android's animation setting and Dino's motion preference. Private tabs use a plain transition surface. Foldable hinge layout and the full Settings screenshot matrix remain open. The debug catalog covers photo, solid, checker and noise backgrounds, three themes, RTL and large text.

Aggressive Shields blocks known trackers and third-party scripts or frames when WebView exposes their type or the request matches the script extensions. WebView can hide metadata for some subresources. Per-site script blocking is the stronger option when needed. Forget is available where Android WebView exposes per-site data deletion.

Production runtime performance is still to be qualified on real hardware. [Benchmark observations and release gates](PERF.md)
