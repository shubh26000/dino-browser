# Dino Browser for Apple Silicon

This preview supports **arm64 Macs only**. It uses native macOS window controls, Command shortcuts and Keychain-backed profile encryption. Choose Clear, Balanced or Solid in Settings → Appearance → Liquid Glass.

## Keychain access after an update

The Apple Silicon preview uses ad hoc signatures. macOS may treat a new build as a different app and ask for access to Dino Browser Safe Storage. Confirm the app came from the expected release before approving the prompt. If access fails, unlock the login keychain and choose Restart Dino. Keep the previous app and your Keychain item intact if the problem persists.

The hosted upgrade test uses a fresh test credential authorized for the two verified builds. It checks that both releases can read the same encrypted data after authorization. It cannot predict whether a particular Mac will ask for approval.

## GitHub updates

On 2.0.5, install the latest preview manually. Starting with 2.0.6, Dino checks for newer Apple Silicon previews at startup and hourly. Turn off automatic checks in Settings → Privacy and security. Settings → About lets you check manually and open the verified installer. Quit Dino and drag the new app to Applications. Ad hoc builds cannot silently replace themselves.

Release maintainers should tag previews as `macos-vX.Y.Z-preview`, upload the matching DMG, ZIP and SHA256SUMS, then update `updates/macos-arm64.json` on main with the verified DMG version, byte count and SHA-256. Dino uses that fallback when the GitHub Releases API is unavailable.

Only a future Developer ID build should set `dinoSignedMac` in packaged metadata. It requires a signed and notarized ZIP plus a Squirrel.Mac JSON feed named `mac-arm64.json` on each compatible release. Test restart and quit installation with matching identities before shipping that channel.

## Try a verified build

1. Open the [macOS preview workflow](https://github.com/shubh26000/dino-browser/actions/workflows/macos-preview.yml?query=branch%3Afeature%2Fmacos-dino-motion) and choose a successful run on the preview branch.
2. Download the `mac-arm64-<commit>` artifact and extract the outer archive. Actions retains the files for 7 days. From the extracted directory, run `shasum -a 256 -c SHA256SUMS` to verify the DMG and ZIP.
3. The DMG contains the application and an Applications shortcut. The ZIP contains the same application. Choose one format.

These test builds use an ad hoc signature. macOS may block downloaded copies because they lack a Developer ID signature and notarization. Keep Gatekeeper enabled. You can build from a reviewed checkout on an Apple Silicon Mac using the commands below.

## Build and test

Use an arm64 Node.js 22 installation on macOS with Xcode command line tools.

```sh
npm ci
node node_modules/electron/install.js
npm test
npm run package:mac:preview
```

The build checks the executable architecture and code signature, then runs the packaged browser with a temporary profile. It exercises navigation, Command+[ history, Dock reopening, encrypted session and bookmark recovery, file downloads and private browsing history isolation. It creates and verifies a disk image and ZIP in `dist/mac-preview` and writes SHA256SUMS.

## Developer ID packaging

The public preview remains ad hoc signed. Publishing an Apple-notarized build requires
[Apple Developer Program membership](https://developer.apple.com/help/account/basics/about-your-developer-account)
and a [Developer ID Application certificate](https://developer.apple.com/help/account/certificates/create-developer-id-certificates)
with its private key in the build Mac's login Keychain. Use a trusted Apple Silicon Mac.
Run `xcrun notarytool store-credentials dino-notary` interactively to store the
notarization credentials in Keychain. Keep private keys and passwords out of Git.

After installing dependencies, run the following with the actual ten-character Team ID.
This command sends the signed app archive and signed disk image to Apple for review.

```sh
DINO_MAC_TEAM_ID=YOURTEAMID DINO_MAC_NOTARY_PROFILE=dino-notary npm run package:mac:preview
```

Both variables must be present together. With neither set, previews continue to
use ad hoc signing and no submissions occur. The Developer ID path enables hardened
runtime, verifies the team, certificate and timestamp, then runs the packaged tests.
After Apple accepts the app, the script staples its ticket and checks Gatekeeper.
It packages that app into a ZIP and disk image and separately signs, submits, staples
and checks the disk image. Publish only the top-level files from a successful
clean build. Confirm first launch and Keychain continuity on a separate Mac before
releasing. This path keeps manual DMG replacement until signed updates are tested.

## Checks for a stable release

- Check full screen, Retina scaling, trackpad direction and cancelled swipes on physical Apple Silicon hardware.
- Test microphone and camera consent, equalizer output and device switching with real equipment.
- Test Developer ID signing, hardened runtime and Apple notarization with live credentials. Verify a clean install, update and Keychain continuity before enabling automatic installation.
