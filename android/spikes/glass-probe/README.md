# Dino Glass Phase 0 probe

This standalone Android application compares rendering approaches using generated pages and a Compose control scene. The app ID is `com.shubh26000.dinobrowser.glassprobe`. The project is outside the production Android Gradle build.

## Build and run

Use JDK 21, Android SDK 37.2 and the repository's wrapper. Run these commands from `android/`.

```powershell
.\gradlew.bat -p spikes/glass-probe :assembleDebug
.\spikes\glass-probe\run-probe.ps1 -Serial emulator-5556 -Adb "$env:ANDROID_HOME\platform-tools\adb.exe"
```

Pass `-Suite static`, `scroll`, `layout`, or `cycles` to run one group. The runner installs the probe, restarts its activity between cases, and saves screenshots and device logs to `build/evidence` under this project.

For a manual pass, start an individual method and fixture and use the controls on screen.

```powershell
adb -s emulator-5556 shell am start -W -S -n com.shubh26000.dinobrowser.glassprobe/.ProbeActivity --es method Backdrop --es fixture video
```

The video fixture is a moving pattern generated inside the page. **Open test video fullscreen** exercises the WebChromeClient custom view. The top-right probe control opens the frozen frame or window-blur dialog, depending on the selected method.

| Method | Source |
| --- | --- |
| Baseline | Tint over WebView or Compose |
| Backdrop | Kyant Backdrop with a captured layer |
| HazeSources | Haze with explicit captured sources |
| HazeBackdrop | Haze with earlier window pixels when supported and a captured-source fallback |
| DrawStrip | Software WebView draw at one-quarter scale, sampled up to every 40 ms while scrolling |
| CopyStrip | PixelCopy of a window region. A magenta marker detects when the region captures the probe's own toolbar |
| Frozen | One quarter-scale capture of the WebView viewport per opening |
| WindowBlur | A native dialog that checks the current cross-window blur capability |

See [research](../../docs/RESEARCH.md) and [the emulator decision](../../docs/GLASS_DECISION.md).
