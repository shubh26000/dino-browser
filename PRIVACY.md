# Dino Android privacy

Dino’s library keeps bookmarks, browsing history, preferences, and opted-in tab session URLs on the device. Dino encrypts the library and its recovery copy with an app-specific AES-256-GCM key in Android Keystore. Dino requests StrongBox when the device supports it. The library is stored in Android’s no-backup location.

Websites can store cookies and local data in Android System WebView. By default Dino removes cookies and Web Storage before the first page of a fresh Dino process and when you choose **Exit**. This signs you out of websites across full restarts. **Keep site data between sessions** changes that behavior. Shields blocks third-party cookies by default. Site exceptions and toolbar and panel preferences are stored in the encrypted library.

Shields evaluates its bundled ad and tracker host rules on-device and counts matching requests for the current page. It also removes common tracking keys from incoming URLs and applies the configured HTTPS upgrade policy.

The browser sends submitted URLs and searches to the sites or search engine you choose. Web pages can load their own network resources. Page-source viewing requests the page from its site using that URL’s current cookies. Ordinary downloads use Android Download Manager, and exports go to the document location or app you choose.

Dino adds no analytics or remote crash reporting. The preview starts with Google Safe Browsing disabled and denies camera and microphone requests. The privacy and isolation work planned for future builds is listed in [the README](README.md#known-gaps).
