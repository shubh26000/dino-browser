# Dino Browser for Linux

This x86-64 preview is based on the 2.0.9 desktop code. It is available as a GitHub Actions artifact. The GitHub updater accepts published Linux preview releases. Workflow artifacts do not appear in the updater.

## Install a preview

Sign in to GitHub, select a successful [Linux preview run](https://github.com/shubh26000/dino-browser/actions?query=branch%3Afeature%2Flinux-preview), and download the **dino-linux-x64** artifact. Extract it and check the files from that directory.

```sh
sha256sum -c SHA256SUMS
```

Both files should report OK. The hashes check file integrity. These preview packages are unsigned.

### Ubuntu and Debian

Install the Debian package for desktop integration. It registers Dino as an available HTTP and HTTPS handler. You can choose the default browser in desktop settings.

```sh
sudo apt install ./Dino-Browser-2.0.9-linux-amd64-preview.deb
dino-browser
```

To uninstall the package, close Dino and run `sudo apt remove dino-browser`. Your profile remains on disk.

### Portable AppImage

```sh
chmod +x Dino-Browser-2.0.9-linux-x86_64-preview.AppImage
./Dino-Browser-2.0.9-linux-x86_64-preview.AppImage
```

If FUSE is unavailable, try `APPIMAGE_EXTRACT_AND_RUN=1 ./Dino-Browser-2.0.9-linux-x86_64-preview.AppImage`. If your system restricts Chromium sandboxing, use the Debian package on Ubuntu. Keep sandboxing enabled and run Dino as a regular desktop user.

## Profiles and updates

- Unlock GNOME Keyring or KDE Wallet in your desktop session. Dino uses [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage) for the browser library and rejects the basic text fallback. Keep your existing keyring and profile when updating.
- Both packages use the same local profile. The AppImage does not carry your browsing data to a different computer.
- **Coming from Linux 2.0.8?** Close Dino and install 2.0.9 manually once. The older build has no updater.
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

Packages appear under `dist/`. The [workflow](../.github/workflows/linux-preview.yml) checks the installed Debian package on Ubuntu 24.04 and the AppImage in extract-and-run mode on Ubuntu 22.04. The desktop tests cover X11 under Xvfb and native Wayland under Weston and KDE Plasma 5 with KWin. Wayland jobs unset `DISPLAY` and request Chromium’s Wayland backend. Each session has an isolated D-Bus and a disposable GNOME Keyring or KDE Wallet. Tests open a local web page, check sandbox and sound settings, save a bookmark and verify it after restarting.

The X11 jobs build a newer test-only package. Playwright supplies simulated GitHub metadata and the package bytes in the running browser. For Debian the test captures the installer handoff and installs the verified package with apt on the disposable runner. For AppImage the test closes the browser and checks the replacement. Both jobs launch the upgraded browser and check saved settings. The test package is never published. Live release delivery requires a newer GitHub preview.

FUSE mounting, hardware acceleration, physical displays and distributions beyond the test matrix still need device testing.
