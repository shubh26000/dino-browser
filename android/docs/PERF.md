# Dino Glass performance and verification

The rendering choice is based on the [Phase 0 emulator study](GLASS_DECISION.md). The browser uses adaptive tint over WebView. The collapsed dock can sample a tiny patch after scrolling settles, and eligible overlays sample one low-resolution frame on entry. The wallpaper and other selected Compose surfaces can use Backdrop or Haze.

## Runtime behavior

- Android 13 and newer can use Backdrop refraction on marked Compose sources. Android 12 uses Haze blur. Older devices use the tint and rim fallback. Reduce glass selects the opaque surface.
- JankStats drops one tier after eight janky frames in a two-second window. Battery Saver, moderate thermal pressure and high-contrast text request the opaque tier. Automatically reduced rendering stays reduced for the current browser activity, and the reason appears under Appearance.
- The start page shares one wallpaper source across at most three optical surfaces. Its clock is outside the captured source. Haze uses its reduced-cost profile. Web chrome holds the viewport size while the collapse decision settles.
- The contrast guard raises surface opacity until chosen light or dark text meets its WCAG contrast floor against both luminance extremes. It also applies to sites with a theme-color hint and private purple chrome.

## Reproduce the measurements

Run the profileable benchmark build on a connected Android device. The runner measures cold startup, opening Dino Menu, and opening and closing the tab tray. It uses its own benchmark app identity.

```powershell
.\gradlew.bat -PincludeBenchmarks :macrobenchmark:connectedBenchmarkAndroidTest
```

The Android GitHub Actions emulator job runs the same benchmarks with the emulator warning suppressed. Treat emulator results as smoke checks. [Android Macrobenchmark guide](https://developer.android.com/topic/performance/benchmarking/macrobenchmark-overview) · [Android JankStats guide](https://developer.android.com/topic/performance/jankstats)

## Earlier emulator baseline

Android 16.1 AVD, WebView 158, profileable GitHub benchmark build, five iterations per scenario.

| Scenario | Measurement | Result |
| --- | --- | ---: |
| Cold start | Time to initial display, median | 550.0 ms |
| Cold start | Time to initial display, range | 507.0–654.5 ms |
| Dino Menu | CPU frame duration, p95 | 52.8 ms |
| Dino Menu | Frame overrun, p95 | 115.4 ms |

The menu missed the emulator frame budget. This run contained no 0.5.0 baseline, GPU time comparison, or physical-device timing. The CPU duration excludes several costs that affect total frame time.

## 0.6.2 emulator smoke run

All three benchmarks completed on Android 16.1 with WebView 158. Each scenario used five iterations.

| Scenario | Median initial display | p95 CPU frame duration | p95 frame overrun |
| --- | ---: | ---: | ---: |
| Cold start | 368.0 ms | — | — |
| Dino Menu | — | 53.3 ms | 73.9 ms |
| Open and close the tab tray | — | 36.4 ms | 34.1 ms |

The 60 Hz target still needs validation on physical devices. Both emulator animation scenarios exceeded the frame budget.

## 120 Hz phone measurements against Android preview 0.6.22

A Galaxy S24 Ultra (SM-S928B, API 37) reported 120 Hz at 1440 × 3120 at each stage. In a separate offline, release-mode test app, the baseline and candidate each ran twice with the same photo order. Each run opened a new tab, showed the tab tray, returned and closed the tab five times, then opened Settings, returned, loaded a local document and scrolled it four times. The test invoked the shortcut handler and WebView flings inside its own activity. It excluded app launch.

| Android window frame duration (p95) | 0.6.22 | 0.6.23 candidate |
| --- | ---: | ---: |
| Tab transitions combined | 18.10 ms | 12.70 ms |
| Open new tab | 17.44 ms | 12.70 ms |
| Show tray | 38.07 ms | 30.98 ms |
| Return from tray | 17.72 ms | 12.28 ms |
| Close tab | 18.32 ms | 12.32 ms |
| Scroll local document | 11.89 ms | 11.85 ms |
| Open Settings | 48.07 ms | 49.59 ms |
| First local page load | 63.91 ms | 72.01 ms |
| All measured frames | 17.34 ms | 13.43 ms |

These are pooled nearest-rank percentiles of Android FrameMetrics TOTAL_DURATION. Rendering stages overlap, so duration alone cannot establish the presented frame rate. Comparing each frame to its own DEADLINE, 81 of 3,166 baseline frames and 81 of 3,164 candidate frames missed it. Both runs per build sampled one Settings entry and one page load each. Those small samples varied considerably. The results support a lower typical cost for tab transitions. They do not demonstrate locked 120 fps, smoother live YouTube playback or a lower overall missed-frame rate.

## Physical-device release gates

Run matched passes on low-end API 30, mid-range API 33–34, and a recent flagship. Compare cold start and memory to the 0.5.0 build and capture GPU traces before approving Tier 0 budgets. The targets are p95 frame time at or below 16.6 ms at 60 Hz, up to 4 ms added GPU time, up to 50 ms added cold start, and up to 40 MB added memory. Compare API 37.2 native Haze only if the app enables that path in a future build.

The spec's recorded iOS side-by-side review, hardware foldable postures, protected media, and full Settings screenshot matrix still require separate validation. See [manual QA](../MANUAL_QA.md).
