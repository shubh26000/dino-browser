# Web Compatibility Matrix (Verified on Local Fixtures)

This document records how Dino Browser's P0–P3 privacy protections interact with real web application patterns and how per-site Shields overrides resolve intentional breakage.

## Compatibility Scenarios Tested

| Web Scenario | Default Mode (`standard`) | Breakage Risk & Mitigation | Automated Verification |
|---|---|---|---|
| **Single Sign-On (Google / Facebook OAuth)** | Third-party login widgets (`accounts.google.com/gsi`, `facebook.com/plugins`, `dialog/oauth`) blocked cleanly; 3P cookies stripped | Enable **"Allow Google Sign-In on this site"** / **"Allow Facebook embeds on this site"** in Shields overrides; both script fetch and scoped SSO auth cookies are exempted on that site only | `test/privacy/p1-unit.test.js`, `test/privacy/p1-e2e.js` |
| **Third-Party Payment / Storage Iframes** | Chromium storage partitioning isolates 3P `localStorage` per top-level site while allowing same-origin iframe interaction | Compatible out of the box without blocking storage APIs | `test/privacy/p1-e2e.js` |
| **WebRTC Calls / ICE Leak Control** | `default_public_interface_only` blocks local/LAN interface leaks while permitting public TURN/STUN | `disable_non_proxied_udp` available in Settings for stricter environments (`0` ICE candidates confirmed in E2E) | `test/privacy/p0-e2e.js` |
| **Legacy HTTP Subresources on HTTPS Pages** | `Standard` upgrades `mainFrame`; `Strict` / `Aggressive` injects `Content-Security-Policy: upgrade-insecure-requests;` + `onBeforeRequest` upgrades | Prevents Chromium `MixedContentChecker` silent script breakage when legacy pages link `http://` scripts on TLS hosts | `test/privacy/p1-e2e.js` |
| **HTTP-Only Servers (`-102` / `-107`)** | Upgrades `mainFrame` to HTTPS; shows explicit `"Open over HTTP (not secure)"` fallback button (never bypasses bad certs) | Per-navigation insecure session flag prevents infinite re-upgrade loop | `test/privacy/part1-probe2.js` |
| **SPAs, Dynamic DOM Ads & Shadow DOM** | `MutationObserver` + `webFrame.insertCSS` + shadow-root style injection hides dynamic elements and avoids main-world globals | Per-site **"Block scripts"** (`script-src 'none'; worker-src 'none';`) disabled by default; toggleable per site in Shields popover | `test/privacy/p0-e2e.js`, `test/privacy/p1-e2e.js` |
| **YouTube Player & SPA Navigation Ads** | MIT network/cosmetic rules + pre-head JSON pruning (`ytInitialPlayerResponse`, `JSON.parse`, `Response.json`) + in-player skip fallback (**ON in Standard mode**) | Best-effort; YouTube changes frequently. Toggle **"Block YouTube ads"** per site or globally in Shields if playback breaks | `test/privacy/p2-unit.test.js`, `test/privacy/p2-e2e.js` |
| **Canvas / WebGL / Audio Fingerprinting** | **Partial JS-level farbling** deterministic per `(origin, sessionSecret)` so same-origin reloads render identically (`toDataURL`, `getImageData`) | Set Shields **Fingerprinting** to `Off` per site if a graphic editor or WebGL game requires exact pixel readback | `test/privacy/p2-e2e.js` |
| **Local Development (`localhost`, `127.0.0.1`, `[::1]`)** | Automatically exempt from HTTPS-first / subresource upgrades | Keeps local dev servers working cleanly | `shields.test.js`, `test/privacy/mutation-check.test.js` |

## Limitations & Known Breakage Paths

- Enabling **Block scripts** (`Content-Security-Policy: script-src 'none'; worker-src 'none';`) blocks all inline/external JS, workers, and child frame scripts; modern SPAs require scripts enabled.
- Live YouTube anti-adblock scripts evolve continuously and are not covered by a static fixture test; treat YouTube blocking as best-effort.
- Private Windows isolate cookies/storage in memory and avoid recording History, but do **not** route traffic over Tor or hide client IP addresses.
