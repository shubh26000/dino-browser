# Sound architecture

The Sound toolbar slot remains reserved. Its panel is an owned native window above the browser's page view. Opening or closing it leaves the page bounds intact. The popup loads a bundled document in an isolated, sandboxed renderer with a dedicated Sound bridge. Sound handlers verify the exact document, main frame and parent window. Closing the parent destroys the popup before the shell renderer is torn down.

## Routing and recovery

1. The main process sends bounded policy to the tracked tab's main frame. The renderer preload runs in its existing isolated sandbox. Site rules require an exact HTTP(S) origin. Regular site rules are encrypted with browser data, and private rules are held in memory.
2. The route requires global Enable EQ, a permitted site, an activated context in the running state, and one playing eligible element. Protected media, page-attached streams, silent elements, page-owned Web Audio and frames without the trusted bridge keep their existing path. CORS-mode media must also pass Chromium's stream capture controls.
3. An isolated parallel stream is observed while the page plays normally. If there is a usable audio track and a signal, Dino mutes the native element and opens a smoothed, bounded output gate. The route uses input headroom, ten bands, optional spatial processing, gain boost, compensated compression and a peak ceiling. A/B crossfades between the dry and processed branches of the verified stream.
4. A source change, seek, pause, ownership change, lost track, device change, disabled policy or non-running context disconnects the processed path and restores native output. If the media clock advances but the routed signal is silent for 1.5 seconds, Dino restores direct output and excludes that site. The Sound panel offers **Reload without EQ**. Capturing never requests a microphone or writes a recording.

| Safety requirement | Implementation or limit |
| --- | --- |
| Running context | Require a prior user activation and a running context before creating an active route. Compare and unsupported paths leave direct playback available. |
| Unsupported media | Main-frame media only. A capture failure, missing audio track, protected source, MediaStream source or incompatible CORS behavior uses direct playback. Detached and closed-shadow players may be undiscoverable. |
| Element source | No `createMediaElementSource()` is used for product routing. The controller owns at most one temporary stream route in the page. |
| Silence and ownership | Source lifecycle and track listeners restore direct sound. The watchdog is intentionally conservative and can exclude a site after prolonged natural silence. |
| Resource use | One context per page, one concurrent processed element and visualizer updates only for a visible selected Sound surface. The main process reconciles tab audibility about once per second. |
| Global off and private use | Live policy clears the route when disabled. Private rules do not persist beyond the window. Clear browsing data removes all audio site rules. |

## Capabilities and IPC

Destination channel count, sample rate and codec reports describe the Web Audio output and decoder. They do not identify Windows spatial audio, device names or licensed spatial formats. The available output layouts are bounded by the measured endpoint. For a verified 5.1 or 7.1 input and a matching output, the limiter uses one compressor per channel. Software virtual surround also requires the Headphones profile and AC power. Stereo width and crossfeed are separate.

An output-change notification invalidates the current context and restores direct sound immediately. After the device settles, the controller checks whether a new context and a verified signal are available for the same eligible playback. The context revision prevents a delayed resume from attaching to the old output.

Sound settings actions require the trusted shell or its Sound popup. A remembered origin has its own curve and profile, editable from Sound. The main process verifies the target origin and clamps the curve again when saving. The permanent Settings editor controls the regular Speakers and Headphones profiles. Web status comes from the registered tab's main frame. Accepted telemetry includes an allowlisted status code, bounded capability fields, 24 coarse numerical spectrum buckets and a quantized peak. Raw samples and page content stay inside the renderer. The diagnostics clipboard action includes no site addresses.

Selected files: [main manager](../../audio/manager.js), [DSP and page preload](../../audio/dsp.js), [configuration](../../audio/config.js), [Sound UI](../../audio/sound-ui.js), and [automated browser checks](../../test/audio/sound-e2e.js).
