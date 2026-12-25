# Dino Browser for Linux

[Dino Browser 2.0.12](https://github.com/shubh26000/dino-browser/releases/tag/linux-v2.0.12-preview) is available for x86-64 Linux. Choose the [Debian package](https://github.com/shubh26000/dino-browser/releases/download/linux-v2.0.12-preview/Dino-Browser-2.0.12-linux-amd64-preview.deb) or the [portable AppImage](https://github.com/shubh26000/dino-browser/releases/download/linux-v2.0.12-preview/Dino-Browser-2.0.12-linux-x86_64-preview.AppImage).

## Changes in 2.0.12

Press **Ctrl+T** for a new photo and a brief sweep of light. Each tab keeps its own photo. Choose a favorite in **Customize** to pin it, or turn **Shuffle photos on new tabs** back on. Reduced motion skips the sweep and the new black Dino menu transition.

Open **Sound → Spatial and output → Open system sound settings** to reach the desktop mixer. Dino looks for GNOME, KDE Plasma, Cinnamon or MATE controls and can also use PulseAudio Volume Control.

## Changes in 2.0.11

On Linux, Dino now starts the replacement AppImage from outside the old FUSE mount. This keeps the restart helper available after the old browser exits and releases its profile lock.

**Updating from 2.0.10 or 2.0.9?** The older browser controls this last restart. Once the download finishes, quit Dino normally and reopen the same AppImage. If you choose **Restart to update** and no window appears, open the same file yourself. Check **Settings → About** for 2.0.12. The filename does not change.

## Changes in 2.0.10

- Open multiple web links from your desktop in one go. Links arriving while the profile unlocks wait for session restoration. Restarting Dino no longer replays the original launch links.
- **Settings → About** identifies your package and shows download progress. The last step checks the installer before reporting completion. On supported desktops you can also follow progress from the launcher.
- If GitHub goes offline after a Debian download, Dino rechecks the file before offering it again during the same session. If your package manager fails to open, look for the verified file in your file manager.
- The tab switcher restores the selected recently closed tab and keeps your search and duplicate filter as tabs change. Clearing recent history also clears recent closures for that time range.
- Bookmark edits keep the selected folder in view. Resetting settings updates the controls immediately. Quick notes keep the latest edit on close, and a full task list asks you to make room before adding a task.

## Install a preview

Save [SHA256SUMS](https://github.com/shubh26000/dino-browser/releases/download/linux-v2.0.12-preview/SHA256SUMS) beside the package you downloaded. In that directory run

```sh
sha256sum --ignore-missing -c SHA256SUMS
```

Check that your package reports OK. The hashes check file integrity. These preview packages are unsigned.

### Ubuntu and Debian

Install the Debian package for desktop integration. It registers Dino as an available HTTP and HTTPS handler. You can choose the default browser in desktop settings.

```sh
sudo apt install ./Dino-Browser-2.0.12-linux-amd64-preview.deb
dino-browser
```

To uninstall the package, close Dino and run `sudo apt remove dino-browser`. Your profile remains on disk.

### Portable AppImage

```sh
chmod +x Dino-Browser-2.0.12-linux-x86_64-preview.AppImage
./Dino-Browser-2.0.12-linux-x86_64-preview.AppImage
```

If FUSE is unavailable, try `APPIMAGE_EXTRACT_AND_RUN=1 ./Dino-Browser-2.0.12-linux-x86_64-preview.AppImage`. If your system restricts Chromium sandboxing, use the Debian package on Ubuntu. Keep sandboxing enabled and run Dino as a regular desktop user.

## Profiles and updates

- Unlock GNOME Keyring or KDE Wallet in your desktop session. Dino uses [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage) for the browser library and rejects the basic text fallback. Keep your existing keyring and profile when updating.
- Both packages use the same local profile. The AppImage does not carry your browsing data to a different computer.
- **Coming from Linux 2.0.8?** Close Dino and install 2.0.12 manually once. The older build has no updater.
- **Check for updates** in Settings → About. Automatic checks start 15 seconds after opening Dino and repeat hourly. Turn them off in Settings → Privacy and security. Matching downloads go into the profile’s `LinuxUpdates` directory.
- **AppImage** · Use a local, user-owned file in a writable directory. Choose **Restart to update** or quit normally. After saving the profile, Dino verifies a copy on the same filesystem and replaces the AppImage in place. The filename stays the same. See Settings → About for the installed version.
- **Debian** · Choose **Open installer**, authorize the upgrade in the system package manager and reopen Dino. If the installer cannot open, Dino shows the downloaded file in your file manager. You can also install the verified package using `sudo apt install ./filename.deb` from that directory.

### GitHub release format

The updater reads `shubh26000/dino-browser` releases and picks the highest newer version matching `linux-vX.Y.Z-preview`. Prereleases are eligible. Drafts, CI artifacts and releases for other platforms are ignored. Each release needs the exact `Dino-Browser-X.Y.Z-linux-amd64-preview.deb` and `Dino-Browser-X.Y.Z-linux-x86_64-preview.AppImage` assets. Use a Linux prerelease and keep the Windows latest release unchanged.

Dino checks the expected URL, size and SHA-256 digest supplied by GitHub for the selected asset. These checks rely on the repository and GitHub. The packages have no independent signing certificate.

## Build and test

Use Linux x86-64 with Node.js 22 and npm. From the repository root run

```sh
npm ci
node node_modules/electron/install.js
npm run lint
npm test
npm run build:linux
```

Packages appear under `dist/`. The [workflow](../.github/workflows/linux-preview.yml) checks the installed Debian package on Ubuntu 24.04 and the AppImage in both FUSE and extract-and-run modes on Ubuntu 22.04. The desktop tests cover X11 under Xvfb and native Wayland under Weston and KDE Plasma 5 with KWin. Wayland jobs unset `DISPLAY` and request Chromium’s Wayland backend. Each session has an isolated D-Bus and a disposable GNOME Keyring or KDE Wallet. Tests open a local web page, check sandbox and sound settings, save a bookmark and verify it after restarting.

The X11 jobs check note persistence, task limits, settings reset, bookmark folders, tab selection, duplicate filters and timed history clearing. They build a newer test-only package from the next patch number. Playwright supplies simulated GitHub metadata and the package bytes in the running browser. For Debian the test captures the installer handoff and installs the verified package with apt on the disposable runner. For AppImage the test closes the browser and checks the replacement. Both jobs launch the upgraded browser and check saved settings. The test package is never published.

[Earlier FUSE tests](https://github.com/shubh26000/dino-browser/actions/runs/51565899502) cover the original 2.0.9 upgrade to 2.0.10 and the restart fix in a test build. The hosted runners check page animation and rendering in software. A physical GPU, physical displays and other distributions still need device testing.
