# Sound worklog

## Phase 0 · 7 December 2026

- Created the fresh local `feature/sound-equalizer` clone from `ddc6611` outside OneDrive. Reused the installed Electron 45.5.0 dependencies. All experiments use disposable profiles.
- Ran the standalone Windows Electron lab on generated media from two loopback origins. Confirmed the CORS zeroes condition even after an apparently same-origin redirect or source replacement. Confirmed the second-source error, suspended context behavior, and main-frame-only preload coverage under the current security flags.
- Tested parallel capture as a separate method. The cross-origin request was rejected before changing element mute, and a controlled source replacement restored direct playback via `emptied` in 1 ms of script time. Gap-free acoustic output remains unverified.
- Probed public MDN, YouTube, hls.js and Shaka examples without routing them. The hls.js library reported support, but no protected, call or streaming audio playback was established. The browser build still uses its original audio path.
- Captured toolbar/title strip and chrome panel variants. Reserved slot kept address width fixed. The panel ended 6 DIP above the native page boundary. Recorded the shell's rAF intervals and output context estimates in the design report.

## Offline foundation · 7 December 2026

- Added bounded EQ settings, ten filters, 14 named presets, headroom, smoothed ramps, dry bypass and the post-boost limiter in a standalone test module.
- Corrected compressor makeup gain after it caused a 0.78 dB response error. The rerun measured a 0.144 dB maximum error across 180 points, 0.8544 full-scale peak on the tested hot input, and zero bypass sample difference.
- Added simulated channel and spatial-status coverage and a Windows CI step for offline rendering before wiring the graph into browser playback.

## Live integration · 7 December 2026

- **Phase 1:** Added the verified-signal handoff, reversible route, watchdog and per-site policy. Added the full EQ editor, profiles, bounded text import and export, smoothed A/B and post-boost limiting. Global EQ starts off and routing also needs explicit origin opt-in.
- **Phase 2:** Added stereo width, headphone crossfeed, HRTF for verified multichannel sources and endpoint-limited output choices. Simulated unknown, stereo, 5.1 and 7.1, and system spatial reporting remains Unknown on the current machine. The Windows Sound shortcut is fixed to the Sound settings URI.
- **Phases 3 and 4:** Added a reserved, audibility-driven toolbar button and chrome dock, transient compare, spectrum and level display, context menu, configurable hotkey, theme styling and reduced-effects behavior. Found a clipping issue in the first dock and updated the chrome's reserved height before refreshing visual evidence.
- **Phase 5:** Added encrypted site rules and remembered curves, a full Sound settings section, site data clearing, diagnostics and per-window private rules. The browser does not request audio input or transfer samples.
- **Phase 6:** Added normalization tests, state-machine property tests, offline frequency and stereo checks, and browser E2E exercises for source fallbacks, routing and persisted preferences. Real Bluetooth, spatial-device, latency and protected-service checks remain open on hardware.

## Windows build and verification · 7 December 2026

- Created the unpacked Windows x64 package locally. The packaged Sound suite passed at the default scale and forced 100% and 200%. The dock ended 3 DIP above the native page at each scale, and the reserved capsule did not shift the address field. Recorded theme, reduced-effects, forced-colors and narrow-window [screenshots](evidence/live).
- Tested live opt-in, global and per-site bypass, hold to compare, same-origin blob, CORS and no-CORS switches, simulated protected and MediaStream sources, watchdog recovery, independent remembered curve editing, encrypted rule storage, browsing-data clearing and private-window isolation on generated media. System spatial audio, physical surround, audible handoff quality and real-site playback are still unverified.
- The unit and fuzz suite passed 103 tests. The offline DSP passed 180 frequency checks, limiter, bypass, stereo and 6 ms digital latency checks. Theme contrast passed 61 checks. The accessibility suite reported zero axe violations across eight surfaces. Navigation, gestures and private-window regressions passed.
- Functional, security, P0–P3 privacy and privacy performance suites passed. The P0/P1 harnesses now wait for the first active tab before navigating. The separate UI/UX suite failed its address-bar focus assertion after closing a tab on both this branch and the pre-Sound baseline (`ddc6611`).

## Windows follow-up · 7 December 2026

- Corrected the address-bar smoke test to select the browser window by its shell URL. The previous first-window lookup could select a transient overlay. The packaged suite verified that clicking the address bar returns focus and accepts a typed URL after closing the active tab.
- Reproduced stale search history after Chromium evicted older entries. Dino now rebases retained entries so Back, Forward and history menus agree with the loaded document. The packaged test covers 55 same-document search updates, a replacement URL, and real button clicks. Google showed a challenge during the live spot check, so live results and the reported Dell setup remain unverified.
- Fixed channel loss at the surround limiter and verified 5.1 and 7.1 with generated tones. A simulated output-change test verified immediate direct playback and safe EQ recovery. Battery mode now leaves the closed capsule static and keeps the audible route active. Packaged CPU samples are in [Sound performance notes](PERF.md).
- Windows reported AC power and battery saver off. A separate read-only default output query returned 128 available spatial objects. Physical surround, Bluetooth and wired A/V sync, and live protected-service playback remain open. [Windows spatial capability API](https://learn.microsoft.com/en-us/windows/win32/api/spatialaudioclient/nf-spatialaudioclient-ispatialaudioclient-getmaxdynamicobjectcount)
