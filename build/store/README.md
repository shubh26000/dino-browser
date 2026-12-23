# Dino Browser for Microsoft Store

## Prepare an x64 desktop package

Use Windows, the project Node.js toolchain and MakeAppx from the Windows SDK. Run `npm ci` in the repository root. Set `MAKEAPPX_EXE` to the x64 MakeAppx.exe path if the SDK cache is absent.

`npm run build:store -- --test` creates a local validation MSIX, unpacks it, launches the extracted app with a disposable profile, checks the update UI and captures two screenshots. This smoke test does not exercise Windows registration, signed installation or Store servicing. Never submit the TEST-ONLY file.

## Submit a build

1. Reserve Dino Browser as an MSIX app in [Partner Center](https://partner.microsoft.com/en-us/dashboard/apps-and-games). Copy the following exact values into environment variables.

   | Variable | Partner Center field |
   | --- | --- |
   | DINO_STORE_DISPLAY_NAME | Reserved app name |
   | DINO_STORE_IDENTITY | Package/Identity/Name |
   | DINO_STORE_PUBLISHER | Package/Identity/Publisher including CN= |
   | DINO_STORE_PUBLISHER_NAME | Package/Properties/PublisherDisplayName |

2. Review [Store browser requirements under 10.2.1](https://learn.microsoft.com/en-us/windows/apps/publish/store-policies). Compare Chromium in the [Electron release feed](https://releases.electronjs.org/releases.json) with the [Windows stable channel](https://chromiumdash.appspot.com/fetch_releases?channel=Stable&platform=Windows&num=1). Check outstanding security updates. Pin a compatible stable Electron in config.js for general release. The current test pin is a beta.
3. Run `npm test`, `npm run lint` and `node test/e2e/settings.js`. Run `npm run build:store` for stable or explicitly select `npm run build:store -- --preview` for a prerelease runtime. The package uses the desktop version with a zero fourth component. Increment the version before each subsequent submission.
4. Review the screenshots in `dist/store/listing`, privacy disclosure, age rating, markets and rights to included content. Ensure the public privacy URL includes Store-specific changes. Upload the matching unsigned MSIX from `dist/store` to Partner Center for Microsoft signing.
5. Verify a signed installation including HTTP and HTTPS activation, default-app selection, Shields, bookmarks, downloads, private windows, audio, update servicing and uninstall. Check coexistence with the standalone build.

## Draft listing · English (United States)

**Dino Browser**

Browse with per-site privacy controls, touchpad gestures and a start page you can personalize.

Set up a new tab with your favorite shortcuts and a landscape wallpaper. See which requests Shields blocked, adjust protections for individual sites and choose your preferred search engine. Import bookmarks from an exported file and decide whether Dino should reopen your tabs next time.

Swipe to navigate with a compatible touchpad. Use keyboard shortcuts, switch to a high-contrast theme or tune supported media with the built-in equalizer. Some protected streams cannot be processed.

This edition keeps a separate local profile from standalone Dino Browser installations. Microsoft Store manages app updates.

Suggested category and price are Productivity and Free.

[Support](https://github.com/shubh26000/dino-browser/issues) · [Privacy policy](https://github.com/shubh26000/dino-browser/blob/main/PRIVACY.md)

## Certification notes

Dino Browser is a Win32 desktop application built on Electron and Chromium. It uses runFullTrust to launch the desktop browser and its renderer, network and GPU processes, manage a local profile, and read and write user-selected files including bookmarks and downloads. It registers HTTP and HTTPS handlers for user-selected link handling. It does not change the default browser automatically.

No Dino account is required. Open a new tab, enter an HTTPS address, open Shields, then open Settings and select About to check the Store update notice. The Store build disables the standalone GitHub installer and updater.
