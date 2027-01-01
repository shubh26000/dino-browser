# Dino Android privacy

Dino’s library keeps bookmarks, browsing history, preferences, and opted-in tab session URLs on the device. Dino encrypts the library and its recovery copy with an app-specific AES-256-GCM key in Android Keystore. Dino requests StrongBox when the device supports it. The library is stored in Android’s no-backup location.

Websites can store cookies and local data in Android System WebView. By default Dino removes cookies and Web Storage before the first page of a fresh Dino process and when you choose **Exit**. This signs you out of websites across full restarts. **Keep site data between sessions** changes that behavior. Shields blocks third-party cookies by default. Site exceptions and toolbar and panel preferences are stored in the encrypted library.

Shields evaluates its bundled ad and tracker host rules on-device and counts matching requests for the current page. It also removes common tracking keys from incoming URLs and applies the configured HTTPS upgrade policy.

Private windows use one isolated WebView profile per window. Private history, tabs and Sound changes stay outside Dino’s saved library. Dino clears the private profile on close and removes any remaining private profile registrations on a later process start. Android can block private-window screenshots and recent-app previews. Sites and network operators can still see the requests they receive.

Portable backups use a passphrase-derived encryption key and are written to a document you choose. Keep the passphrase to restore the file. The GitHub flavor contacts GitHub for Android update metadata and APKs. Its installer verifies the update against Dino’s existing signing certificate.

The browser sends submitted URLs and searches to the sites or search engine you choose. Web pages can load their own network resources. Page-source viewing requests the page from its site using that URL’s current cookies. Ordinary downloads use Android Download Manager by default. When you enable Dino’s pause and resume controls, Dino stores download addresses and progress metadata in your encrypted library. File contents stay in app-private storage until you remove them or reset the library. Saving a copy sends it to the destination you choose.

Dino rotates 40 bundled landscapes locally. Opening tabs does not contact a wallpaper service. Only the landscape order is saved, without tab IDs or URLs. Private tabs skip this preference. If you imported a personal wallpaper before 0.6.22, its app-private copy is no longer displayed and is removed when you reset Dino. Portable backups exclude that photo, managed downloads and local extensions. A site extension can change pages on its approved HTTPS site and make network requests. JavaScript extensions can read and transmit page contents, including form data. Install only trusted ZIPs. Private tabs do not run these extensions.

Dino adds no analytics or remote crash reporting. Google Safe Browsing and one-time camera and microphone prompts are off by default. When prompts are enabled, a regular tab can grant access only after site confirmation and applicable Android permission checks. A requested filter list is fetched from the supplied HTTPS URL. Local diagnostic exports omit page addresses, cookies, Console messages and history. See [the README](README.md#known-gaps) for known gaps.
