# Privacy & Release Decisions — Owner Sign-Off (`DECISIONS_NEEDED.md`)

**Date:** 5 December 2026  
**Status:** Resolved by owner:

1. **Copyleft filter lists & scriptlets (`EasyList`, `EasyPrivacy`, `uAssets`):**
   - **Decision:** Bundle only `MPL-2.0` / `MIT` / `CC0` / in-house rules & scriptlets out of the box; allow **optional user-enabled download** of `EasyList`, `EasyPrivacy`, and `uAssets` at runtime (`opt-in`).
2. **Remote filter-list automatic updates:**
   - **Decision:** **Off by default** (opt-in toggle in Settings → Shields; UI and `PRIVACY.md` disclose that fetching updates reveals the user's IP to the list host/CDN and offer a mirror setting).
3. **YouTube ad blocking:**
   - **Decision:** **On by default in Standard mode** (toggleable per-site and globally in Shields).
4. **Malware protection, Session persistence, and Tor window scope:**
   - **Decision:** Use **offline `URLhaus` (`CC0`)** local malware blocking only (no Safe Browsing API calls); keep **website storage temporary by default** (`browser-session`); confirm **Tor window is out of scope** for Electron and document clearly in `PRIVACY.md`.
