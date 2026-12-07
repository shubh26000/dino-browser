# Physical audio checks

Record the laptop model, Windows build, output type and channel setup for each run. Keep test volume low. The lab uses generated local tones with optional passive public-page inspection. In the local browser build, open **Settings → Sound**, enable EQ, then allow only the site under test. Use **Copy diagnostics** in Sound to attach the bounded capability report to your results. It contains no browsing addresses.

| Check | Procedure | Expected result / status |
| --- | --- | --- |
| Context starts suspended | Run the isolated lab with no user input, then replay the activated test. | The first graph remains suspended and direct playback is untouched. Lab verified. |
| CORS and source replacement | Compare direct, hooked lab fixture, and reversible lab fixture logs. | Direct playback advances after handoff and the processed gain returns to zero. Script timing verified; audible interruption UNVERIFIED. |
| Stereo and surround | Repeat with laptop speakers, wired headphones, a 5.1/7.1 endpoint, then change output while playing. Record the report for each. | Six and eight distinct channels passed the offline limiter test. A simulated device change restored direct sound and resumed EQ after rechecking. Physical reconfiguration remains UNVERIFIED. |
| Video time alignment | Play a flash/beep reference clip in an eligible tab. Film the same screen and speaker together with an external camera, once with EQ bypassed and once with it applied. Repeat three times on wired and Bluetooth. | Difference relative to bypass stays within 40 ms. Physical A/V correlation UNVERIFIED. |
| Background video, PiP, music, podcast | Start a supported page with playback muted and then unmute, visit another tab, open PiP, and stop playback. | Capsule follows the audible tab without shifting controls. Playback stays audible and the panel remains outside video controls. Real-site integration UNVERIFIED. |
| Protected audio and call | Play on an already-authorized streaming service and join a test call without granting any permissions to the audio feature. | Direct playback remains available. No processing patch, microphone permission, or graph redirection. UNVERIFIED on live services. |
| Reduce Effects, narrow window and scaling | Open the Sound dock with Reduce Effects, Windows high contrast, a narrow viewport and 100/150/200% scaling. | Clear focus, readable controls and no overlap with page content. The local automation covers default scale, Chromium's forced 100% and 200% scales, a narrow window and forced-colors emulation. Independent OS/display verification is open. |
| Load and power | Repeat playback and opening/closing the panel on AC and battery saver while recording sustained CPU/GPU and frame gaps. | While on battery, the capsule stays visible with static bars and the open panel uses a slower spectrum. Simulated battery behavior can be checked in the Sound E2E. Physical power and GPU budgets remain UNVERIFIED. |

| Laptop and Windows build | Output and channels | Windows spatial state | Scenario | Bypass vs EQ A/V offset | Result |
| --- | --- | --- | --- | --- | --- |
|  | Laptop speakers |  |  |  |  |
|  | Wired headphones |  |  |  |  |
|  | Bluetooth |  |  |  |  |
|  | 5.1 or 7.1 endpoint |  |  |  |  |
