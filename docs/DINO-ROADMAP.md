# Dino cross-platform preview

Feature guide for Windows 2.0.10, Android preview 0.6.18 and Apple Silicon preview 2.0.9. See the [download table](../README.md) for release availability.

| Area | What to try | Limits |
| --- | --- | --- |
| Motion | Start a system back gesture on an Android web page, drag from either edge, then reverse direction. On desktop, use horizontal history navigation and watch for the ready indicator. | Android needs predictive gesture progress from the OS. The effect does not record page screenshots. |
| Shield | Try sharing a link containing tracking parameters. Check the prompt before saving an executable. | Filename and type checks cannot tell whether a download is safe. Desktop blocks disguised direction markers. Android warns before saving. |
| Glass | Check the edge feedback against light and dark pages, and the desktop tab search list in normal, reduced motion and high contrast modes. | The packaged app ran on Apple Silicon. Visual review on a physical Mac remains open. |
| Sound | Try Podcast and Night. In Sound settings transfer a named curve through a Dino JSON file. | A curve carries ten gains rounded to whole dB, within ±12 dB. Site rules, boost, processing and output devices stay local. |
| Productivity | Type `@tabs tea`, `@bookmarks tea` or `@history tea`. Use the duplicate filter in tab search on desktop or the tab board on Android. | Matching duplicates have identical URLs. Review before closing because forms and scroll positions can differ. `@github tea` and `@youtube tea` send searches to those sites. |
| Connect | Export encrypted bookmarks from a regular profile. Copy the .dinolinks file and import with the same passphrase in the destination profile. | Optional shared-folder sync exchanges additions during a session. No Dino account or server. Only titles and addresses are included. |

## Transfer checklist

1. Use the bookmark transfer controls in desktop profile settings or Android's backup controls. Choose a unique passphrase of at least eight characters. Keep it separate from the file.
2. Check the destination profile before importing. Import merges bookmarks and skips addresses already present. The desktop library limit is 500 bookmarks.
3. Verify a sample of titles and addresses before removing the original. A forgotten passphrase cannot be reset. A full Android backup is a different format.

## Automatic bookmark additions

1. Make an empty, dedicated folder in a service that already syncs files between your devices. Android needs a folder provider that supports listing, writing and renaming files. On desktop the folder must be available through the filesystem.
2. On desktop enter a passphrase under **Transfer bookmarks** and select **Sync shared folder**. On Android search Settings for **backup**, open **Manage and back up browser data**, and select **Sync shared folder**. Use the same folder and passphrase everywhere.
3. Dino merges encrypted batches by URL and writes any missing local bookmarks. It checks every 30 seconds during the session. Provider delays can increase delivery time. Select **Stop sync** on each device to disconnect. Reconnect manually after quitting. The passphrase is kept in memory during the session.
4. Every participant can read and add titles and URLs. Use a private folder and a strong unique passphrase. History, passwords, folders, sound settings and open tabs stay local. Renames and deletions do not propagate. Reconnecting can restore a removed bookmark. Stopping does not remove files from the folder.
5. Each batch has a separate file to avoid concurrent overwrites. At 128 files or if a provider cannot complete a write, stop all devices, verify the merged bookmarks, and reconnect using a fresh folder. Keep the old folder until everything has been checked.

## Preview validation

- [Apple Silicon](https://github.com/shubh26000/dino-browser/actions/runs/50756472964) verified the public download from 2.0.8, the disk image and the Open installer prompt. The test copied 2.0.9 into a temporary location and confirmed that preferences survived relaunch using a test Keychain.
- [Windows standalone](https://github.com/shubh26000/dino-browser/actions/runs/51031314893) downloaded 2.0.10 from GitHub while running 2.0.9 and installed it on exit. On relaunch, the test verified the saved note, all 50 tasks, bookmark, startup preference and open tab.
- Android 0.6.17 downloaded and verified 0.6.18 build 25 from GitHub. After confirmation, Play Protect requested a scan. We declined. The emulator retained build 24, two regular tabs and the test bookmark. The installation did not complete.
- Android 0.6.15 downloaded and verified the public 0.6.17 APK. Play Protect requested a scan on the emulator. We declined it, so the device stayed on 0.6.15.
- Desktop and Android exchanged test bookmark batches in both directions via an emulator folder and ADB.

## Android emulator results

The final debug APK passed 30 local data and browser unit tests and 21 Android instrumentation tests. The emulator suites covered 16 navigation cases, three private browsing and audio cases, and two updater regressions. The updater cases exercise staged version handling and feed retries. They do not install a public release.

The API 36.1 emulator reported a 120 Hz active render rate after the peak refresh setting was raised to 120 Hz. Dino requested 120 Hz for both the application and dialog windows. The emulator still recorded late frames during UI testing. This test checks refresh-rate selection and gesture behavior, without establishing sustained 120 fps. Browser lint reported zero errors, 36 warnings and five hints.

## Remaining device checks

- Verify back progress, cancellation, scrolling and reduced motion on a high-refresh Android phone. Measure frame times during rapid reversals.
- On a physical Mac, check trackpad direction, system contrast, Keychain prompts and native file pickers.
- Test cloud folder delivery on physical devices and confirm behavior at each platform's bookmark limit.
