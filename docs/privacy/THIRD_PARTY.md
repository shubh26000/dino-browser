# Third-Party Libraries, Lists & License Audit (`THIRD_PARTY.md`)

**Date:** 5 December 2026  
**Purpose:** Record verified licenses and redistribution rules for every candidate privacy engine, PSL library, filter list, and scriptlet source before bundling in Dino Browser (`Hard Rule 6`).

| Component | Package / Repository | Verified License | Safe to Bundle Without Copyleft Contamination? | Notes & Source |
|---|---|---|---|---|
| **Adblocker core engine** | `@ghostery/adblocker` (npm) | **MPL-2.0** | **Yes** (file-level weak copyleft; avoid `@ghostery/adblocker-electron` helper which registers conflicting `webRequest` listeners) | Parses EasyList + uBO network/cosmetic/scriptlet syntax; supports `serialize()`/`deserialize()` disk cache (`github.com/ghostery/adblocker`). |
| **Alternative Rust adblocker** | `adblock-rs` (npm, Brave) | **MPL-2.0** | **Yes** (file-level weak copyleft), requires native `.node` prebuilds on Windows x64/arm64 | Fast Rust engine (`github.com/brave/adblock-rust`). |
| **Public Suffix List parser** | `tldts` (npm) | **MIT** | **Yes** | Fast `eTLD+1` / PSL parser used by `@ghostery/adblocker` (`github.com/remusao/tldts`). |
| **Malware host feed** | URLhaus (abuse.ch) | Provider terms apply | No dataset distributed with Dino | The release contains three test domains. Users can supply a local host file or configure a mirror for an optional cached list. [Provider information](https://urlhaus.abuse.ch/api/) |
| **General hosts blocklist** | `StevenBlack/hosts` | **MIT** | **Yes** | Curated unified adware/malware hosts (`github.com/StevenBlack/hosts`). |
| **Brave custom lists & clean-urls** | `brave/adblock-lists` | **MPL-2.0** | **Yes** | Contains `clean-urls.json`, `debounce.json`, and Brave first-party fixes (`github.com/brave/adblock-lists`). *(Careful: third-party imported submodules in Brave's list fetcher like EasyList/Fanboy retain their own GPL/CC BY-SA licenses!)* |
| **EasyList & EasyPrivacy** | `easylist/easylist` | **GPL-3.0 OR CC BY-SA 3.0** | **HOLD — Owner decision required** | Strong copyleft (`ShareAlike` / `GPL-3.0`) if bundled directly in distribution (`Stop Condition`). Optional runtime user download preserves choice. |
| **uBlock Origin filters & scriptlets** | `uBlockOrigin/uAssets` | **GPL-3.0** | **HOLD — Owner decision required** | Bundling `uAssets` or GPL scriptlets requires owner sign-off (`Stop Condition`). |
| **Peter Lowe's List** | `yoyo.org/adservers` | **Custom Non-Commercial / GPL** | **HOLD — Owner decision required** | Non-commercial clause conflicts with general redistribution unless approved. |
| **HaGeZi DNS Blocklists** | `hagezi/dns-blocklists` | **GPL-3.0** | **HOLD — Owner decision required** | Copyleft `GPL-3.0`. |
| **ClearURLs data** | `ClearURLs/Rules` | **LGPL-3.0** | Use **MPL-2.0** `brave/adblock-lists` (`clean-urls.json`) or in-house MIT rules instead | Avoid mixing LGPL rules when MPL-2.0/MIT alternatives exist. |
