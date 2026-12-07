# Sound performance notes

Run `npm run test:audio-offline` for DSP accuracy and `node test/audio/sound-e2e.js` for the audible capsule, dock geometry and frame intervals. Add `--packaged` to exercise a locally built unpacked package. The fixtures play quiet generated tones and use temporary profiles.

- The offline render measured a 0.144 dB worst-case response error across 180 points. The tested 2× boosted tone peaked at 0.8544 full scale, and static bypass had zero sample difference.
- A single-impulse render measured 6 ms of added digital delay through the flat, processed branch at 48 kHz relative to dry bypass. This measures the DSP chain without the capture stream, operating-system mixer or output device.
- Stereo width at zero produced balanced left/right output in the fixture. Crossfeed added a measurable right-channel signal from a left-only input; spatial Off produced zero right-channel output in the same setup.
- The final packaged Windows runs measured the capsule visibility change 320 ms after Electron's audibility event at the default scale, 322 ms at forced 100% and 318 ms at forced 200%. The test timestamps the class change inside the renderer. The 95th percentile frame interval was 16.8 ms in all three short samples and the largest observed interval was 16.9 ms.
- The isolated Phase 0 routing estimate was 10 ms context base latency and 40 ms output latency in interactive mode. Those numbers are neither added route delay nor physical lipsync. Audible interruption, integrated GPU performance under load, sustained idle cost, Bluetooth and wired A/V offset remain physical QA items.

The panel uses a chrome gradient and composited entrance. It avoids refraction or copying site images. Reduce Effects and Reduce Motion avoid the animated material, and forced colors use system outlines. A panel with no visible Sound surface does not request spectrum data. On battery, HRTF is disabled, the closed capsule uses static bars, and the open panel samples the spectrum more slowly.

A follow-up offline render preserved all channels through the limiter in both 5.1 and 7.1. The minimum expected-channel amplitude was 0.0250 in both layouts. Worst off-channel leakage was below 0.00000002 for the generated tones. Run `node test/audio/sound-e2e.js --packaged --measure-power` for five two-second CPU samples per mode. The battery policy in that run is simulated, and GPU-process CPU usage measures host CPU time.

| Packaged test on the local Windows host | Chrome renderer CPU median | Media renderer CPU median | GPU-process CPU median |
| --- | ---: | ---: | ---: |
| Direct playback, capsule visible | 0.065% | 0.067% | 0.309% |
| EQ with the dock open | 0.182% | 0.203% | 0.399% |
| EQ with dock closed and battery policy simulated | 0.071% | 0.190% | 0.315% |

In a separate eight-second Windows GPU counter sample on AC, the browser GPU process's busiest 3D engine had a median utilization of 5.82% during direct playback and 6.85% with EQ and the dock open. The host had one connected stereo output. These samples describe this machine and fixture. Physical battery, higher-resolution video load, and different graphics drivers remain unverified.
