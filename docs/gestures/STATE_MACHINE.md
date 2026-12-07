# Gesture Recognizer State Machine (`Phase 3`)

Pure, deterministic state machine implemented in [`navigation-gestures/gesture-recognizer.js`](../../navigation-gestures/gesture-recognizer.js) with zero Electron/DOM dependencies.

## States

- **`IDLE`**: Resting state waiting for a fresh gesture stream (`gap >= 150 ms`).
- **`PENDING`**: Accumulating initial movement before `axisLockDistance` (`16 DIP`) to classify horizontal swipe vs scroll.
- **`TRACKING_BACK`**: Overscroll past the left scroll edge (`dx < 0`, pulling page content rightward) when `canGoBack === true`.
- **`TRACKING_FORWARD`**: Overscroll past the right scroll edge (`dx > 0`, pulling page content leftward) when `canGoForward === true`.
- **`DEAD_END`**: Edge resistance rubber-band (capped at `40 DIP`, never commits) when `canGoBack === false` / `canGoForward === false`.
- **`COMMITTING`**: Swipe released past `commitDistance` (`clamp(0.22 * viewWidth, 140, 320)` scaled by sensitivity) or flick velocity (`>= 1.2 DIP/ms` with `>= 56 DIP` travel).
- **`CANCELLING`**: Released below threshold, retracted `> 25%` from peak travel, vertical drift exceeded limits, history invalidated mid-swipe, or dead-end released.
- **`COOLDOWN`**: `500 ms` post-commit safety window preventing double-triggers from inertia or driver `Alt+Arrow` duplicates.
- **`IGNORED`**: Latched for the remainder of the active gesture stream whenever any guard rejects the gesture (until a `150 ms` gap resets to `IDLE`).

## State Transition Table

| Current State | Trigger / Condition | Next State | Output Action |
|---|---|---|---|
| `IDLE` | Wheel event (`gap >= 150 ms`), no context/page/momentum guard blocked | `PENDING` | `none` |
| `IDLE` | Context guard, typing `< 400 ms`, `ctrl`/`shift`/`alt`/`meta`, `pageConsumed`, `defaultPrevented`, or `momentumPhase !== 'none'` | `IGNORED` | `ignore` |
| `PENDING` | Vertical accumulation reaches `axisLockDistance` OR `|pendingDx| < axisRatio * |pendingDy|` | `IGNORED` | `ignore` (`vertical-scroll` / `diagonal-scroll`) |
| `PENDING` | `|pendingDx| >= 16 DIP` AND `|pendingDx| >= axisRatio * |pendingDy|` AND target direction can navigate | `TRACKING_BACK` / `TRACKING_FORWARD` | `start` |
| `PENDING` | Same horizontal axis lock, target direction has NO history (`!canGoBack` / `!canGoForward`) | `DEAD_END` | `start` (`deadEnd: true`) |
| `PENDING` | Idle `>= 120 ms` below `16 DIP` (twitch) | `IDLE` | `none` (`twitch`) |
| `TRACKING_*` | Wheel delta updates filtered travel (`alpha = 0.35`) without violating vertical drift / retraction | `TRACKING_*` | `update` |
| `TRACKING_*` | Retracted `> 25%` from `maxTravel`, or vertical drift `>= 3` events, or guard/history invalidated | `CANCELLING` | `cancel` |
| `TRACKING_*` | Released (`phase: 'ended'` or `120 ms` idle) with `travel >= commitDistance` OR flick (`travel >= 56 && v >= threshold`) | `COMMITTING` (`cooldownUntil = t + 500 ms`) | `commit` |
| `TRACKING_*` | Released below commit & flick thresholds | `CANCELLING` | `cancel` (`below-threshold`) |
| `DEAD_END` | Pull clamped to `<= 40 DIP`; release / idle | `CANCELLING` | `cancel` (`dead-end`) |
| `COMMITTING` / `CANCELLING` | Animation ends (`t >= animationUntil`) | `COOLDOWN` or `IDLE` | `none` |
| `COOLDOWN` | `t >= cooldownUntil` | `IDLE` | `none` |
| `IGNORED` | Same continuous wheel stream (`gap < 150 ms`) | `IGNORED` | `none` |
| `IGNORED` | Fresh gap (`>= 150 ms`) | `IDLE` | `none` |

## Sensitivity Presets

| Preset | `commitScale` | `axisRatio` | `flickVelocity` (DIP/ms) |
|---|---|---|---|
| `low` | `1.25×` | `2.6` | `1.45` |
| `normal` | `1.00×` | `2.2` | `1.20` |
| `high` | `0.78×` | `1.85` | `0.95` |
