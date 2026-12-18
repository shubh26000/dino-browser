# Android manual QA

Record the device, Android version, WebView version, build flavor, and pass or fail result for each run. Update the provider to WebView 110 or newer before browsing tests.

## Dino Glass QA

On the Android 16.1 emulator with WebView 158, the browser suite checked navigation and bookmarks, menu-to-Settings deep links, Compact layout, wallpaper and group persistence, Forget, private profile isolation, and measured audio output. Captured-pixel contrast and Android Keystore reopening passed in separate instrumented suites. See [benchmark results](docs/PERF.md).

The 0.6.2 debug build passed 11 instrumented tests. The scroll fixture exercised the sampled dock, frozen menu backdrop, stable page viewport, and Reduce glass fallback. The tab fixture checked both transition directions, confirmed that the same WebView reattached, and verified that Motion Off skipped the transform. The audio fixture uses the Sound dialog to switch to the dry signal and restore the measured equalizer gain.

- Open **Settings → Appearance → Browser layout** and switch through Classic, Bottom, and Compact. Open the tab tray from the Compact chip and confirm that long-pressing the address capsule flips its position.
- Scroll a long web page with fixed headers, open Dino Menu, and confirm that the page viewport stays stable while the menu appears. Expand collapsed controls and scroll to the last line in every layout.
- Pin, hide, and reorder menu actions. Turn Smart order on, invoke a few actions, and reset the menu. Verify that private browsing adds no usage counts.
- Add a shortcut from the start page. Search the tab tray, select several tabs, group them, and bookmark them. Open the Private tray and return to Regular.
- Try Standard and Aggressive Shields on a local test page. Block scripts on one host and open a different host. Confirm the latter can still run scripts. Use Forget on the test host and check that closed tabs, history, cookies and storage for a different site remain available.
- Compare light, dark and Private surfaces over bright wallpaper and saturated backgrounds. Set text to 200%, test RTL and keyboard focus, and run the layout on a tablet and a foldable. In a debug build, search for **Glass catalog** to exercise the four rendering tiers.
- Enable Battery Saver, Reduce glass and system Remove animations separately. Confirm that the controls stay readable and Appearance explains an automatic downgrade.
- Play a local tone and compare wet and dry Sound paths. Enter fullscreen video, let the browser actions hide, and reopen them. Check GitHub Updates, file downloads and Android permission prompts.

## 0.5.0 emulator checks

- On Android 16.1 with WebView 158, selected a wallpaper in the gallery and created a tab group that saved with the session.
- Added a shortcut and verified it rendered alongside the start-page Shields widget. Saved a diagnostics report and checked that it omitted page addresses.
- Exercised the tablet-width tab strip using a temporary display-density override. Recorded three touchscreen samples and applied the recommended gesture distance.
- Played a local audio fixture, observed the Android media session enter Playing and Paused, and confirmed fullscreen video entered a pinned picture-in-picture window.
- Selected the headphone curve and round-tripped a synthetic ten-band JSON preset through Android’s file picker. Real wired and Bluetooth routes still need physical-device coverage.
- Imported a two-domain hosts list and verified an authenticated same-origin fixture downloaded with the original name and bytes.
- Camera and microphone origin policy is covered by automated policy checks. A hardware camera or microphone grant and real recording remain device checks.

## 0.4.0 emulator results

- Android 16.1, GitHub debug. Five connected tests passed, covering navigation, command search, private cookies and local storage, measured equalizer output, and Android Keystore storage.
- Verified the 0.4.0 to 0.4.1 debug update through Dino and Android Package Installer. The installed version was rejected, the newer same-signer APK was accepted, and an open page was restored on the first launch only with regular restore disabled.
- Created and restored a passphrase-encrypted local backup, cleared synthetic browsing history through the category and time-range dialog, and verified that an imported HTML bookmark preserved its title and URL when exported.
- The configured GitHub endpoint had no Android release. GitHub release APK packaging and Play bundle packaging passed locally. Signing with a production key and public update delivery remain release checks.

## Current build

- [ ] Clean install and first navigation on a Pixel, Samsung One UI, and a Xiaomi or Realme phone.
- [ ] Search, open two pages, reload, go backward and forward, and check long-press history in gesture navigation and three-button navigation.
- [ ] Save a folder bookmark, switch search engines and themes, enable session restore, force-stop, reopen, and verify that settings and tabs restore.
- [ ] Check default site-data clearing and the opt-in persistent setting with a test website account.
- [ ] Download a public file, open and share it, remove it, export a page archive, and print to PDF.
- [ ] Check phone portrait and landscape, a tablet, and a foldable in both postures. Try 200% font size and multiple keyboards.
- [ ] Check TalkBack focus and edit, submit, close, and navigation controls using a hardware keyboard and mouse.
- [ ] Open the Control Panel without changing the page viewport. Drag through Peek, Half, and Full, type an alias such as “sign out”, and confirm the correct Settings row opens.
- [ ] Move the address bar to the bottom, reorder controls and tiles, restart, and check the layout and tab-count badge.
- [ ] Check phone landscape and tablet panel placement. Try 200% font size, RTL, hardware keyboard focus, and system motion reduction.
- [ ] Toggle a site’s Shields policy, reload, inspect request counts, and reset the host’s overrides.
- [ ] Open a private window, check the screenshot block, set a cookie, and close all private tabs. Open another private window and confirm that the cookie is gone and regular sign-in survives.
- [ ] Play a same-origin audio test tone, enable EQ, boost the matching band, and compare the original signal. Check that original playback keeps working on an unsupported stream.
- [ ] Export HTML bookmarks, import them, save an encrypted backup, then restore it using the correct passphrase. Confirm that a wrong passphrase leaves the library unchanged.
- [ ] Open Updates in the GitHub flavor, import a newer same-signer test APK, then confirm Android’s installation flow and the first-launch session restore. Check the older APK and Play flavor separately.
- [ ] Run the browser for two hours, record Android memory and battery usage, and repeat 100 tab open/close operations.

## Later release gates

- [ ] Prove regular and private cookie and storage isolation on each supported WebView profile implementation.
- [ ] Verify camera and microphone behavior across WebView providers. Both are currently blocked.
- [ ] Compare Sound behavior on speakers, wired and Bluetooth headphones, USB, CORS-restricted pages, and protected media.
- [ ] Verify the APK’s signing identity, update from the previous signed release, check one-time session restore, and uninstall.
