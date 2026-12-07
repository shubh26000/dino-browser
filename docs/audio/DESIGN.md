# Dino Audio Lab design and Phase 0 evidence

Measured on 7 December 2026 in Electron **45.5.0**, Chromium **156.0.8078.109**, on Windows, from the local `feature/sound-equalizer` branch. The experiment used a separate profile, synthetic low-level tones, two loopback origins and no microphone. The browser's opt-in implementation is described in the [Sound architecture](ARCHITECTURE.md).

Run `node spikes/audio-feasibility.js` for local routing, frame and chrome probes. Add `--real` for passive inspection of a fixed set of public pages. Run `npm run test:audio-offline` for generated-signal rendering without an output device. [Recorded runtime observations](evidence/phase-0-results.json) · [Offline results](evidence/offline-dsp-results.json)

## A. Media compatibility

Here, “signal” means a measured analyser signal within the disposable fixture. It is neither a guarantee of audibility on a physical output nor a production support promise.

| Source or action | Observation | Production decision |
| --- | --- | --- |
| Same-origin WAV, detached `new Audio()`, late attached audio | Routed normalized RMS about 0.007 after 50% gain. Playback time advanced. | Candidate for further reversible-route testing. |
| Cross-origin with explicit CORS mode and a matching server header | Routed normalized RMS about 0.007. | Candidate only after the stream can be verified without interrupting direct playback. |
| Cross-origin without CORS; CORS header without the element's CORS mode | Direct no-CORS playback emitted an audibility event. Irreversible routing returned zero and logged a CORS warning. | Preserve direct playback. |
| Same-origin URL that redirects cross-origin; source changes after being routed | The redirect played on its media timeline and produced zero in the graph. Changing an already routed tone to no-CORS changed RMS from about 0.007 to 0. | Origin checks alone are insufficient. Avoid irreversible routing, even for apparently same-origin pages. |
| Blob-backed WAV and synthetic Opus in MSE | RMS about 0.007 and 0.009 respectively under lab routing. | Candidate, with source changes and track loss still to validate. |
| Synthetic video and picture-in-picture | Signal measured and the PiP window opened. | Real-site PiP control and hardware lip sync UNVERIFIED. |
| File URL | Generated `file:` audio produced a signal in the standalone lab. | This does not authorize local-file navigation or change Dino's URL permissions. |
| Same-origin and cross-origin iframes | Explicit test injection could measure each fixture. The normal session preload did not initialize in either child frame. | Leave frames without a verified runtime bridge alone. |
| Open and closed shadow roots | The lab could route an element when it owned its reference. A document-level selector could not see either nested element. | Coverage beyond ordinary discoverable elements depends on a safe discovery mechanism. |
| Muted, zero volume, 32 muted elements | No intentional routing. All 32 muted fixture elements reached playback state; the mute/zero cases emitted no audible event. | Preserve mute and never start a graph for these cases. |
| `srcObject` synthetic MediaStream | Direct playback reported audible. The routed analyser reported zero even though the timeline kept advancing and some audio was reported by the container. | Exclude calls and MediaStream-backed media. Live WebRTC call behavior UNVERIFIED. |
| Page-owned Web Audio | The page oscillator emitted audible output without an audio element. | Audio element processing will not cover this path. Do not patch arbitrary `AudioNode.connect` calls. |
| EME | `mediaKeys` could be set in the lab and a simulated encrypted event was observed; there was no decrypted protected stream. | Preserve direct playback. Real Widevine/EME and music-streaming behavior UNVERIFIED. |
| hls.js and public sites | The hls.js demo exposed one video and reported library support, but playback did not start. The public YouTube clip had a paused element. Shaka and MDN pages established no playing media; the direct MDN sample returned ERR_FAILED. | No real-site processing or audibility claim. |

## B. Injection

With sandboxing and context isolation on and Node integration off, the session preload executed a main-world marker before the first author script and observed the fixture's detached `new Audio()`. The isolated-world marker and Node globals were absent from the page. The laboratory main-world wrapper is page-owned and mutable. Use an isolated controller for any future integration and avoid patching arbitrary page-owned constructors unless coverage justifies the trade-off.

Zero child-frame preload reports were observed under Dino's security settings. Explicitly injecting into a test frame after its load does not establish a supported document-start bridge. The experimental `nodeIntegrationInSubFrames` option changes this boundary and is excluded.

Sources: [Electron 45.5.0 session API](https://raw.githubusercontent.com/electron/electron/v45.5.0/docs/api/session.md) · [Context bridge](https://raw.githubusercontent.com/electron/electron/v45.5.0/docs/api/context-bridge.md) · [WebPreferences](https://raw.githubusercontent.com/electron/electron/v45.5.0/docs/api/structures/web-preferences.md)

## C. Route selection and recovery

An unactivated context remained suspended during a 420 ms resume attempt. The fixture entered a running context only with an activated evaluation. A second source for the same element threw `InvalidStateError`. Browser warnings arrived after silence was already present, so a warning or silence watchdog cannot make an irreversible hook safe.

The second path, a parallel in-page `captureStream()` analysis, returned RMS around 0.014 both before and after muting the original fixture. A no-CORS source rejected capture with `SecurityError`. A follow-up experiment started a processed output only after seeing a signal, then changed the source. Again the audio was generated by the lab. The `emptied` handler disconnected the processed output and reset direct mute after **1 ms** of JavaScript time. The direct element advanced again. This does not establish gap-free acoustic playback. Site mute changes, capture track loss, suspend/resume, DRM changes, double output and real hardware still need tests before this path can be used on websites.

Sources: [Web Audio cross-origin rule](https://www.w3.org/TR/webaudio-1.1/#MediaElementAudioSourceNode-security) · [Media Capture from DOM Elements](https://w3c.github.io/mediacapture-fromelement/)

## D. Capabilities and system spatial audio

This endpoint reported **2 maximum channels at 48 kHz**. AC-3 and E-AC-3 were unsupported in both MSE and the queried media capability. AAC and Opus returned the same support result with `spatialRendering` true and false. That result does not identify a system spatial mode. A `devicechange` event API was present; a physical device change was not performed.

The separate capability model has simulated unknown, stereo, 5.1, 7.1 and system spatial on/off cases. Unknown never becomes a claim about the driver or a licensed format. The browser should leave surround off by default. An optional Windows endpoint probe needs a separate owner decision and signing plan.

Source: [Windows Spatial Audio endpoint API](https://learn.microsoft.com/en-us/windows/win32/coreaudio/render-spatial-sound-using-spatial-audio-objects)

## E. Latency, CPU and sound detection

`audio-state-changed` reported the event's `audible` flag and matched `isCurrentlyAudible()` in the measured direct and routed fixtures. First true events occurred **121 ms** into the warm direct no-CORS fixture and **310 ms** in the cold direct WAV fixture, measured from JavaScript invocation, which includes startup and load time. These are not onset-to-capsule measurements. A 300 ms debounce could exceed 500 ms when measured from initial play invocation on cold loads.

Context estimates were **10 ms base / 40 ms output** for interactive and balanced and **20 ms base / 48 ms output** for the playback hint. Short renderer CPU samples were about **0.12%** for ten filters, **0.12%** with the analyser, and **0.74%** with one HRTF panner. These are snapshots, not steady-state or battery budgets. Added wired/Bluetooth A/V offset, physical sound quality and battery-saver behavior are UNVERIFIED.

Source: [Electron 45.5.0 WebContents audio events](https://raw.githubusercontent.com/electron/electron/v45.5.0/docs/api/web-contents.md#event-audio-state-changed)

## F. Capsule placement and material

The prototype compares fixed title-strip and toolbar slots. There is no always-visible browsing sidebar in the current chrome to use as the third placement. The toolbar slot is the preferred starting point because it stays next to playback controls without competing with window buttons. Address width stayed **814.19 DIP** when either slot changed visibility. The expanded panel ended at **304 DIP** and the native page started at **310 DIP**. In this concept, expansion takes chrome space and reflows the viewport. It does not draw over the page.

Short rAF runs gave **16.6–16.7 ms medians** for gradient, backdrop blur and solid variants. The gradient run hit a **33.2 ms** gap, so it did not demonstrate zero drops. These are shell frame samples, not GPU utilization traces. Prefer a chrome-only accent gradient with a solid Reduce Effects mode. Page snapshot refraction was excluded from this prototype because it would require copying page pixels and a frame-by-frame rendering cost that remains unmeasured.

[Title strip](evidence/audio-title-strip.png) · [Toolbar](evidence/audio-toolbar.png) · [Panel](evidence/audio-chrome-panel.png) · [Reduce Effects](evidence/audio-reduce-effects.png)

## Offline DSP foundation

The standalone DSP module has 14 presets, ten configurable bands, optional automatic headroom, smoothed settings, unity dry bypass, and a post-boost compressor and peak ceiling. It is not registered with browser pages. Initial testing identified the compressor's built-in makeup gain as a response error. The lab uses a predictable compressor knee and compensates that makeup gain before the final ceiling.

In 180 quiet tests of 14 presets and four generated curves, worst error against the configured filter response was **0.144 dB**. The tested hot 2×-boost tone peaked at **0.8544** full scale. Static bypass had **zero sample error** and a smoothed 120 Hz change had a maximum adjacent sample step of **0.00333**. These figures do not prove artifact-free A/B switching, complete click safety or a live page processing path.
