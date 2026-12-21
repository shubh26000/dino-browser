# Dino Browser for Linux

This x86-64 preview is based on the 2.0.8 desktop code. It is available as a GitHub Actions artifact. There is no public Linux release, package repository or automatic Linux updater.

## Install a preview

Sign in to GitHub, select a successful [Linux preview run](https://github.com/shubh26000/dino-browser/actions?query=branch%3Afeature%2Flinux-preview), and download the **dino-linux-x64** artifact. Extract it and check the files from that directory.

```sh
sha256sum -c SHA256SUMS
```

Both files should report OK. The hashes check file integrity. These preview packages are unsigned.

### Ubuntu and Debian

Install the Debian package for desktop integration. It registers Dino as an available HTTP and HTTPS handler. You can choose the default browser in desktop settings.

```sh
sudo apt install ./Dino-Browser-2.0.8-linux-amd64-preview.deb
dino-browser
```

To uninstall the package, close Dino and run `sudo apt remove dino-browser`. Your profile remains on disk.

### Portable AppImage

```sh
chmod +x Dino-Browser-2.0.8-linux-x86_64-preview.AppImage
./Dino-Browser-2.0.8-linux-x86_64-preview.AppImage
```

If FUSE is unavailable, try `APPIMAGE_EXTRACT_AND_RUN=1 ./Dino-Browser-2.0.8-linux-x86_64-preview.AppImage`. If your system restricts Chromium sandboxing, use the Debian package on Ubuntu. Keep sandboxing enabled and run Dino as a regular desktop user.

## Profiles and updates

- Unlock GNOME Keyring or KDE Wallet in your desktop session. Dino uses [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage) for the browser library and rejects the basic text fallback. Keep your existing keyring and profile when updating.
- Both packages use the same local profile. The AppImage does not carry your browsing data to a different computer.
- Close Dino before installing a newer package or replacing the AppImage. The Windows updater stays off on Linux.

## Build and test

Use Linux x86-64 with Node.js 22 and npm. From the repository root run

```sh
npm ci
node node_modules/electron/install.js
npm run lint
npm test
npm run build:linux
```

Packages appear under `dist/`. The [workflow](../.github/workflows/linux-preview.yml) checks the installed Debian package on Ubuntu 24.04 and the AppImage in extract-and-run mode on Ubuntu 22.04. The tests use Xvfb, a temporary D-Bus session and a disposable GNOME keyring. They check a local web page, sandbox settings, encrypted bookmark persistence across a restart and the Linux settings UI. Native Wayland, KDE Wallet, FUSE mounting, hardware video playback and other distributions still need device testing.
