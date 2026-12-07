# Swipe navigation worklog

## Phase 0 · 7 December 2026

- Fresh local clone from the clean 1.0.8 checkout. Branch `feature/swipe-navigation`. The Gemini prototype remains in its own checkout.
- Windows Electron 45.5.0, temporary profile, loopback-only fixture. Reproduced S1 and S2. Site A had Chromium index 0 after the direct visit and after going Back from B.
- Toolbar state, native history entries, Alt+Left, synthetic mouse Back and wheel input were checked. The result is a baseline for later regression tests.
- Phase 1 should review the existing prototype spikes and hardware trace as prior evidence, then rerun the experiments relevant to the architecture. Record the difference between synthetic evidence and physical-device QA.

## Phase 1 · 7 December 2026

- Reran two Electron spike scripts. Disabling Dino's existing swipe handler corrected a false positive for native Chromium overscroll. The renderer exposed pixel deltas and the main process event objects lacked them.
- Recorded fresh measurements for capture, frame timing and local Back latency. Reviewed the existing 2,048-event Yoga capture without copying the raw trace onto the working branch.
- Added a local fixture recorder with explicit output and no typed character values. The recorder's live hardware use remains UNVERIFIED.

## Phase 2 · 7 December 2026

- Integrated the existing Gemini navigation service locally, with a virtual Start Page entry, shared toolbar, keyboard, mouse, swipe and dropdown routing, and full tab history for close/reopen and session restore. Included the service in the installed package's file list.
- `npm test` passed 72 tests. The Windows Electron navigation E2E passed S1/S2, a real target-blank link, a 302 redirect, a 20-site chain, history menus, a slow in-flight load, 50 rapid history actions, close/reopen and session restore.
- The test now waits for Chromium's restored page to finish loading before asserting the next in-flight request. Navigation issued during restoration itself still needs separate coverage.

## Phase 3 · 7 December 2026

- Integrated the deterministic recognizer and transition documentation. Kept the prototype thresholds tuned against prior Yoga input and its inertia tail.
- Six recognizer tests passed, including 150 generated streams and 826 sanitized hardware wheel samples. The replay fixture contains only allowlisted numeric and boolean fields with rebased timestamps. The original recording, raw key events and recorder logs are outside this branch.

## Phases 4–6 and Windows input compatibility · 7 December 2026

- Integrated the click-through wave and preview overlay, the in-memory preview cache and the Appearance settings. The live view stays visible throughout the swipe. Preview capture checks the current entry and uses an isolated world to skip embedded-frame pages and visible or focused password inputs.
- Precise pixel deltas work by default. The optional **Legacy touchpad compatibility** setting accepts bounded line deltas and uses the same guard state machine. Platform Back/Forward commands and Alt+Arrow share history and suppress a duplicate wheel stream. The line setting stays opt-in because a horizontal mouse wheel can generate the same events.
- Source checks passed: 84 automated tests, ESLint, 61 contrast checks, and the Windows functional, security, accessibility, privacy, UI, navigation and gesture suites. Packaged navigation passed after fixing late parked-view events that could move the virtual Start Page's cursor.
- The synthetic development gesture run recorded 11 frames with a 16.6 ms median and 16.8 ms maximum interval in its sample. The test exercised the cache cap with 500 inserts. This does not establish input-to-pixel latency, sustained RSS, physical feel or coverage across laptop drivers.
- Both packaged Windows gesture and navigation suites passed. The packaged animation sample recorded 11 frames with 16.7 ms median and maximum intervals. The Windows build is local and unpacked. Physical cross-device QA remains open and the manual checklist distinguishes pixel, line and mapped command inputs.

## Guided setup, mouse controls and compatibility validation · 7 December 2026

- **Set up gestures** measures two trials in each direction without navigating away from Settings. It recommends the least sensitive preset that recognized every measured swipe and can suggest legacy line input. Preference changes require Apply. The pad also recognizes mapped Back and Forward commands.
- **Horizontal mouse wheel** is independent of continuous touchpad swipes and defaults off. Isolated wheel steps require permission from that setting. Dedicated mouse history buttons still use the platform command path. Multiple events can look alike across devices, so this does not identify hardware models.
- Device matrix tests cover precise pixels, legacy lines, isolated mouse tilt, keyboard and platform commands, vertical drift, a scroll container, pinch, page cancellation, and typing. The existing Yoga fixture still replays. New fixtures can be collected and checked with the recorder and replay commands in the manual QA guide.
- The overlay now warms on an idle web page and skips redundant window geometry updates. Tracking updates are coalesced to one per animation frame. The 60-swipe development run after eight warmups measured 2 ms median and 3 ms p95 from main-process input to the first renderer callback. Animation frame intervals had a 16.8 ms p95 and 16.9 ms maximum. Sampled main-process RSS ranged from 148.8 to 185.4 MiB and ended at 158.5 MiB. These figures apply to the loopback benchmark and one Windows environment. Physical input latency and broader hardware coverage remain unverified.
- Source verification passed 92 automated tests, lint, and 61 contrast checks. The local Windows build was created with publishing disabled. Packaged navigation and gesture tests passed, and Axe reported zero violations on the eight tested internal pages.
