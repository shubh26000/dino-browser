# Manual Touchpad QA on Windows

Run these checks on each supported input path: a Windows Precision Touchpad, a legacy driver that emits line scroll, and a driver configured to send Back/Forward or Alt+Arrow. Mark the laptop, driver and Windows version in each result. Physical runs on additional models are **UNVERIFIED**.

## Step 1: Record Real Hardware Traces (`spikes/record-gestures.js`)

Before tuning any physical thresholds, capture real traces on your touchpad so real deltas, cadence, and momentum tails can be replayed offline:

```powershell
node spikes/record-gestures.js "--out=$env:TEMP\dino-touchpad-trace.json"
node test/gestures/replay-capture.js "$env:TEMP\dino-touchpad-trace.json" --expect=back,forward,none
```

Follow the on-screen recorder prompts to perform and save each fixture (saved as JSON under your scratch/trace output path):
- Slow swipe right (Back) and slow swipe left (Forward)
- Fast horizontal flick (Back & Forward)
- Short twitch (release early, should cancel)
- Long drag across pad and retract > 25% (should cancel)
- Vertical two-finger page scroll with natural horizontal finger drift
- Momentum tail after lifting fingers
- Horizontal scroll inside a wide `overflow-x: auto` box
- Two-finger pinch-zoom (`ctrlKey`) and `Shift` + two-finger scroll
- Resting palm / typing while palm brushes the touchpad

Adjust `--expect` to match the sequence you recorded, or omit it for a report. Add `--legacy` for line input or `--mouse` for the isolated wheel option. Leave a pause between attempts. The report includes wheel decisions, Alt+Arrow, and Windows Back/Forward commands. The recorder writes to the path you choose and does not capture typed key values.

---

## Step 2: Owner Manual Acceptance Table (`npm start` or Packaged Installer)

Run Dino Browser on the Windows laptop under test (`npm start` with a fresh `--user-data-dir` or installed build) and verify every row:

| # | Scenario | Action | Expected Result | Status |
|---|---|---|---|---|
| M1 | Scenario S1 (Touchpad) | Start Page -> open Site A -> click link to Site B -> 2-finger swipe RIGHT twice -> swipe LEFT twice | Back goes Site B -> Site A -> Start Page (preview + edge wave follow fingers); Forward goes Start Page -> Site A -> Site B | UNVERIFIED |
| M2 | Scenario S2 (Typed URL -> Start Page) | New tab -> type URL to Site A -> 2-finger swipe RIGHT | Edge wave + card pull reveals Start Page and lands on Start Page (not disabled) | UNVERIFIED |
| M3 | Direction Polarity Toggle | Toggle Windows **Touchpad -> Scroll direction** (Down motion scrolls up/down), then swipe RIGHT and LEFT | Physical swipe RIGHT still goes **Back**; swipe LEFT still goes **Forward** | UNVERIFIED |
| M4 | Cancel / Retract | Start swiping RIGHT mid-screen (~30%), then pull fingers back LEFT past retraction threshold or lift early | Cancels smoothly with damped spring back to current page; URL does not change | UNVERIFIED |
| M5 | Dead-End Bounce | On a fresh tab with `canGoBack = false`, swipe RIGHT | Subtle 40 DIP dead-end rubber band + muted wave; releases back; zero navigation | UNVERIFIED |
| M6 | Fast Flick | Rapid short horizontal flick (>= 56 DIP) | Wave arrow pops at threshold crossing and commits Back/Forward smoothly | UNVERIFIED |
| M7 | Horizontal Scroller Guard | Swipe over a wide horizontal table/code block/carousel (`overflow-x: auto`) | Page container scrolls horizontally; browser **does not** navigate Back/Forward until hitting scroll boundary on a new swipe | UNVERIFIED |
| M8 | Canvas / Map / Video / Textbox | Swipe over a `<canvas>`, `<video>` scrub area, interactive map, `<input>`, or `<textarea>` | Browser **does not** accidentally navigate Back/Forward | UNVERIFIED |
| M9 | Vertical Scroll Drift | Fast vertical two-finger scroll with slight diagonal angle | Page scrolls vertically; browser locks out horizontal navigation | UNVERIFIED |
| M10 | Typing / Palm Guard | Type in an input and brush touchpad within `< 400 ms` | Browser **does not** swipe-navigate | UNVERIFIED |
| M11 | Pinch Zoom & Fullscreen | Pinch-zoom (`ctrl+wheel`) or enter HTML video fullscreen and swipe | No unintended navigation | UNVERIFIED |
| M12 | History Dropdown & Buttons | Long-press or right-click `#back` / `#forward`; click buttons; press `Alt+Left` / `Alt+Right`; press mouse Back/Forward buttons | All share exact history timeline including Start Page; single `animateButtonStep` slide when enabled | UNVERIFIED |
| M13 | Private Window Parity | Open `Ctrl+Shift+N` Private Window -> visit 2 pages -> swipe Back/Forward -> close Private Window | Gestures & snapshots work smoothly; all private snapshots purged on window close | UNVERIFIED |
| M14 | Guided setup | Open **Settings → Gestures → Set up gestures**. Try two swipes in each direction, cancel once, then repeat and apply. | The setup reports input type and recommends a preset. Cancel leaves preferences as they were. Applied preferences persist across restart. | Synthetic PASS; physical UNVERIFIED |
| M15 | Accessibility (Reduce Motion) | Enable Windows **Animation effects = Off** or Dino **Reduce effects = On** and swipe Back | Parallax/wave motion replaced by minimal edge indicator without jarring motion | UNVERIFIED |

## Additional compatibility checks

On the Dell that previously lost Back and Forward after a Google search, enter a query from the address bar, navigate to another results page, and test the toolbar, Alt+Left/Right, touchpad swipes, and mouse side buttons on the same history. Repeat across two YouTube watch pages, including a video scrub before the swipe. Run the same steps on the Yoga for comparison. The synthetic history regression covers in-page search navigation; it cannot exercise a physical driver.

| Input path | Expected behavior | Status |
| --- | --- | --- |
| Pixel deltas | Continuous animation with the default settings. | Synthetic PASS; other physical devices UNVERIFIED |
| Line deltas | Enable Legacy touchpad compatibility in Settings → Gestures. A multi-event horizontal swipe navigates. A single pulse, vertical drift, and horizontal scrolling inside a container do not. | Synthetic PASS; physical UNVERIFIED |
| Mouse wheel tilt | One isolated horizontal wheel step triggers history only when **Horizontal mouse wheel** is enabled. Verify scrolling in a wide table remains intact. | Synthetic PASS; physical UNVERIFIED |
| Driver sends Alt+Arrow or Windows Back/Forward | One history step with optional button-style animation. Any immediate duplicate wheel stream is ignored. | Synthetic PASS; physical UNVERIFIED |
| Driver provides no horizontal input | Toolbar buttons and Alt+Left/Right still work. Windows or vendor gesture settings may provide a command mapping. | Physical UNVERIFIED |

## Performance and hardware coverage

Run `npm run bench:gestures` with no other browser test running. The benchmark uses eight warmup swipes and 60 measured swipes on two loopback pages. It reports time from main-process input receipt to the first renderer animation callback, animation frame intervals, and main-process RSS samples. These figures do not include hardware input latency or display scanout.

For each physical run, record laptop or mouse model, Windows build, touchpad driver/version, display refresh rate, selected settings, and the failed scenario IDs. Use a Precision Touchpad, a legacy line-based driver, a driver set to emit navigation commands, and a mouse with both tilt and side buttons. Existing Yoga captures are covered by replay; live QA across these devices remains open.
