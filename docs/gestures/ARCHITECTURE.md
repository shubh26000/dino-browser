# Two-Finger Swipe & Unified History Architecture

## Overview
Dino Browser's navigation and two-finger trackpad swipe subsystem unifies every history entry point—toolbar Back/Forward buttons, long-press/right-click history dropdowns, `Alt+ArrowLeft`/`Alt+ArrowRight`, mouse `app-command` (`browser-backward`/`browser-forward`), context-menu items, `Alt+Home`, 2-finger trackpad swipes, Reopen Closed Tab (`Ctrl+Shift+T`), and Continue-where-you-left-off session restore—behind a single main-process state model (`NavigationService`) paired with an isolated physics-driven UI animation stage.

## Module Map

| Layer | File | Responsibility |
|---|---|---|
| Unified History State | [navigation-gestures/navigation-service.js](../../navigation-gestures/navigation-service.js) | Single source of truth for per-tab `timeline` (`internal` Start Page + `web` entries) synchronized with Chromium `webContents.navigationHistory`. |
| Gesture State Machine | [navigation-gestures/gesture-recognizer.js](../../navigation-gestures/gesture-recognizer.js) | Pure deterministic 9-state recognizer (`IDLE`, `PENDING`, `TRACKING_BACK`, `TRACKING_FORWARD`, `DEAD_END`, `COMMITTING`, `CANCELLING`, `COOLDOWN`, `IGNORED`) with exponential smoothing, dynamic thresholds, and 9 accidental-touch guards. |
| Snapshot Memory Cache | [navigation-gestures/snapshot-store.js](../../navigation-gestures/snapshot-store.js) | In-memory LRU raster cache (50 MB / 180 entries max, 0.5x JPEG `q=80`). No snapshots are written to disk, and visible `<input type="password">` suppresses capture. |
| Physics & Curves | [navigation-gestures/gesture-physics.js](../../navigation-gestures/gesture-physics.js) | Time-based visual tracking, edge-wave geometry, and a continuous release curve from the last painted position. |
| Web Content Preload | [privacy/gesture-preload.js](../../privacy/gesture-preload.js) | Minimal isolated frame preload (`contextIsolation: true`, `sandbox: true`, zero `sendSync`, zero exposed globals) reading `WheelEvent` consumption (`composedPath()`, `overflow-x` scroll boundaries, `overscroll-behavior-x`, interactive tags, typing/IME/mousedown guards) and sending `requestAnimationFrame`-coalesced async `gesture:wheel-event` IPC. |
| Main Orchestrator | [navigation-gestures/gesture-controller.js](../../navigation-gestures/gesture-controller.js) | Applies window and tab guards, drives recognition and animation, and runs the trusted settings pad without navigating history. |
| Input and Calibration | [wheel-input.js](../../navigation-gestures/wheel-input.js), [gesture-calibration.js](../../navigation-gestures/gesture-calibration.js) | Separates continuous swipe input from opt-in isolated wheel steps. Replays four test-pad gestures through the same recognition presets before offering a preference update. |
| UI Animation Stage | [gesture-stage.js](../../gesture-stage.js), [index.html](../../index.html), [styles.css](../../styles.css) | Renders the edge wave, shadow, and chevron in a click-through overlay above the live web view or in the trusted Start Page shell. |
| Preferences & Persistence | [browser-store.js](../../browser-store.js), [renderer.js](../../renderer.js) | Encrypted input preferences, guided setup with explicit Apply, Start Page wheel capture, and multi-entry session restore. |

## End-to-End Swipe Pipeline

1. **Input Capture (`privacy/gesture-preload.js` & `renderer.js`)**
   - On HTTP/HTTPS pages and subframes, `gesture-preload.js` runs capture-phase and bubble-phase passive `wheel` listeners.
   - Before sending, it checks `isHorizontalSwipeAllowedAtTarget()` (blocking active horizontal scrollers, `overscroll-behavior-x: none|contain`, `canvas`/`video`/`audio`/`input`/`textarea`/`select`/scrollable Shadow DOM hosts) and attaches passive typing (`< 400 ms`), IME (`isComposing`), `mouseDown`, `fullscreenElement`, and `hasVisiblePasswordField()` flags.
   - Events in the same frame and direction coalesce cleanly via `requestAnimationFrame` into an async `gesture:wheel-event` IPC message (`main.js` validates finite bounds and clamps payloads in `sanitizeWheelSample()`).
   - On the internal Start Page (`#internal-page`), `renderer.js` sends trusted wheel events over `browser:gesture-wheel` so swiping Forward returns from Start Page back to Site A.

2. **Context Guards & Recognition (`GestureController` & `GestureRecognizer`)**
   - `GestureController.handleWheelEvent()` checks window focus, modal/panel/Find-bar state, tab-switch (`250 ms`) and resize (`300 ms`) suppression windows, HTML fullscreen, and DevTools focus.
   - Direction is natural-scroll-independent (`dx < 0` in DOM scroll coords pulls page right -> `back`; `dx > 0` pulls page left -> `forward`).
   - Axis lock and commit distances use the calibrated presets in the recognizer. See [the state machine](STATE_MACHINE.md).
   - The recognizer cancels if a swipe retracts past 25% of peak travel or ends below the commit threshold. It can release promptly on a recognized inertia tail.
   - Post-commit `500 ms` cooldown suppresses both duplicate wheel triggers and driver-injected `Alt+ArrowLeft/Right` double triggers (`shouldSuppressShortcut()`).

3. **Compositor Stage & Reveal (`gesture-stage.js` & `GestureController`)**
   - While tracking web content, a transparent, click-through child window displays the indicator above the live WebContentsView. The indicator follows coalesced input on display frames, and tracking sends small numeric payloads.
   - On commit, the shared navigation service moves to the target. The indicator fades from its last painted geometry, and the native overlay remains available for the full fade regardless of page load timing.
   - OS `prefers-reduced-motion` or Dino's **Reduce effects** setting uses a static directional indicator with a short fade and skips button-step transitions.

## Security & Privacy Invariants

- Web content runs with `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, and zero globals injected by `gesture-preload.js`.
- Every IPC payload from web views or UI is validated for sender, finite ranges, enums, and active-tab ownership in `main.js`.
- `SnapshotStore` keeps bitmaps in memory only (`maxTotalBytes = 50 MB`, `maxEntries = 180`), suppresses capture on pages with visible password inputs, and purges on tab close, history prune, Clear Browsing Data, Private Window close, and app quit.

## References
- [Phase 0 Navigation Audit](./00_navigation_audit.md)
- [Phase 1 Spikes & Architecture Design](./DESIGN.md)
- [Gesture State Machine Spec](./STATE_MACHINE.md)
- [Manual Touchpad QA & Trace Recording](./MANUAL_QA.md)
- [Implementation Worklog](./WORKLOG.md)
