# Dino Browser macOS roadmap

Dino will share its Electron browser engine, tabs, start page, Settings, and Shields across Windows and macOS. The first target is an Apple Silicon preview for development and testing.

| Milestone | Work | Acceptance |
|---|---|---|
| **1. Apple Silicon preview** | Add an ad hoc-signed `.app` build and macOS CI. Use native title bars and the application menu, adapt Command shortcuts, restore the browser from the Dock, and use Electron's existing encrypted storage through macOS Keychain. Keep GitHub self-updates disabled in the Mac preview. | On macOS, the packaged app launches, navigates a local site, recognizes Command+[, and restores its saved tabs and bookmarks after closing the window or quitting. The Windows build and updater pass their existing checks. |
| **2. Mac browser interactions** | Verify keyboard navigation, full-screen behavior, trackpad direction and cancellation, private windows, downloads, and system light and dark mode. Update Settings labels and help text for Mac conventions. | Exercise the same history on real Apple Silicon hardware through the toolbar, Command shortcuts, and trackpad swipes. Verify no accidental navigation while scrolling or dragging. |
| **3. Sound, permissions, and Intel** | Test output switching, microphone and camera consent, and audio device behavior on a Mac. Replace Windows-specific Sound controls. Build and smoke-test Intel separately before announcing support for it. | Supported media plays, EQ changes are audible, blocking site access displays the right result, and packaged builds work on both architectures. |
| **4. Public distribution** | Configure a Developer ID Application certificate, hardened-runtime entitlements, and Apple notarization. Publish an installer DMG plus the signed ZIP and Mac update metadata. Verify first install, a real update, and continued Keychain access across builds. | Gatekeeper accepts a clean install, the updater verifies the publisher and restores the session, and GitHub exposes the right assets for each operating system. |

## Test the first milestone

Run on an Apple Silicon Mac from the project checkout.

```sh
npm ci
npm run build:mac:preview -- --arm64
node test/e2e/macos-preview.js 'dist/mac-preview/mac-arm64/Dino Browser.app/Contents/MacOS/Dino Browser'
```

The macOS Actions job builds and runs that same smoke test. It saves the preview ZIP as a CI artifact after verification. Real trackpad, Retina scaling, and hardware audio still require a Mac. Public distribution requires Apple signing and notarization credentials.

- [GitHub-hosted macOS runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)
- [Electron Keychain storage](https://www.electronjs.org/docs/latest/api/safe-storage)
- [Apple signing and notarization](https://developer.apple.com/developer-id/)
