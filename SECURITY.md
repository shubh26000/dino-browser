# Dino Browser security

## Reporting a security issue

Use [GitHub private vulnerability reporting](https://github.com/shubh26000/dino-browser/security/advisories/new) when available. If GitHub does not offer it, ask the maintainer for a private channel in a public issue without sharing technical details. Never post a profile, password, private key, cookie, vault backup or a real browsing history. Include the operating system, Dino version, distribution channel, engine version and affected feature. Test with disposable data.

## Where protections apply

| Feature | Windows, Apple Silicon and Linux | Android |
| --- | --- | --- |
| Local domain checks | Controlled by Malware Protection | Follows Shields for the site |
| Link review | Shields → Security checkup → Review QR or link | Settings → Security checkup → Review QR or link |
| Vault | Isolated local session with a passphrase | Dedicated WebView profile with device verification where configured, plus a passphrase |
| Sensitive browsing | After one minute unfocused, protected windows close or lock if a session passphrase is set | Protected browsing ends when leaving the activity |
| Recent permissions | Up to 20 local decisions, cleared when you quit | Up to 20 media decisions for this browser session |
| Weekly report | Existing start page counters | Seven daily totals without addresses |

Use your browser's own controls to open these tools. In-page notices are advisory. A website can imitate or hide a notice. Checks for deceptive spelling, suspicious commands, support scams and risky downloads will miss some cases. A link preview cannot identify a destination hidden behind a redirect.

Protected browsing is an isolated session for sensitive tasks. It may break sites requiring third-party cookies, pop-ups, downloads or device permissions. Close private windows and lock Vault from a desktop browser tab with Ctrl+Shift+Q or Command+Shift+Q. On Android use the private window's close action. Ending a session can discard unfinished work.

Select the Private or Protected badge on desktop to set a passphrase for that window. It locks immediately, when the operating system signals a screen lock, and after one minute in the background. Closing the unlock prompt ends the session. This is a screen lock, not encryption of a running browser process. On Android, turn on **Lock private tabs when leaving** to require device verification when you return. If device verification is unavailable, the session ends.

Vault is a separate encrypted notebook. Only text you save there is covered. It does not automatically move existing bookmarks, browsing history or saved browser data. Save before switching apps. Backups are encrypted text, and losing the passphrase means losing access. Desktop capture protection is best effort. macOS can request Touch ID on supported devices. The Android security tools require a WebView provider with isolated profiles.

## Build and distribution

- Review upstream changes before replacing the bundled threat snapshot or QR decoder. Preserve their notices and licenses. Update the integrity tests only after checking the new upstream content. Threat data ages between builds.
- Keep release credentials outside the repository. Keep the existing preview certificate separate from production. A GitHub attestation records build provenance. It does not provide an operating-system signature or Play Protect clearance.
- The Linux preview workflow verifies both packaged files after the native tests. On a matching preview tag push it also attests those exact files and `SHA256SUMS`. Use the packages from that tagged run. Verify each with `gh attestation verify FILE --repo shubh26000/dino-browser --signer-workflow shubh26000/dino-browser/.github/workflows/linux-preview.yml` and check the expected tag and commit. Ordinary test branches do not create attestations.
- A Store install stays on the Store channel. On GitHub, verify the publisher, platform, version and release notes before installing. Keep operating system protections enabled. If an installer is blocked, stop and report the exact version and channel.
- Run desktop tests with `npm test` and `node test/e2e/security-suite.js`. Android tests include the vault, address warnings, update checks and profile isolation. Use an emulator with an empty profile for tests.
