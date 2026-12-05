# Privacy & Release Decisions Needed From Owner (`DECISIONS_NEEDED.md`)

**Date:** 5 December 2026  
Items requiring explicit owner decision before shipping defaults or bundling copyleft-licensed external assets (`STOP AND ASK ONLY WHEN`):

1. **Bundling GPL-3.0 / CC BY-SA-3.0 filter lists & scriptlets (`EasyList`, `EasyPrivacy`, `uBlock Origin` filters/scriptlets):**
   - *Context:* `@ghostery/adblocker` (`MPL-2.0`), `tldts` (`MIT`), `StevenBlack/hosts` (`MIT`), `URLhaus` (`CC0`), and `brave/adblock-lists` (`MPL-2.0`) have permissive / weak-copyleft licenses safe to bundle directly. However, **EasyList / EasyPrivacy** (`GPL-3.0` / `CC BY-SA 3.0`) and **uBlock Origin `uAssets` / scriptlets** (`GPL-3.0`) are copyleft.
   - *Options:*
     - **A (Recommended):** Bundle `MIT`/`MPL-2.0`/`CC0` lists + our in-house scriptlets out of the box, AND allow optional user-enabled/runtime fetching of `EasyList`/`EasyPrivacy`/`uAssets` (or confirm copyleft compliance).
     - **B:** Approve bundling `EasyList`/`EasyPrivacy`/`uAssets` directly in Dino Browser (and adopt compatible GPL-3.0/CC BY-SA notices & license file).
2. **Remote filter list auto-updates on by default vs. opt-in:**
   - *Context:* Prompt requests daily ETag/If-Modified-Since updates; however, fetching remote lists reveals the user's IP address to GitHub/CDN/list mirrors (triggering the stop condition for `"remote list updates on by default"`).
   - *Options:* **Opt-in (OFF by default with prominent prompt/toggle)** vs. **ON by default (OPT-OUT)**.
3. **YouTube ad blocking ON by default vs. opt-in:**
   - *Context:* YouTube Terms of Service prohibit ad blocking, and aggressive scriptlets/player manipulation require ongoing maintenance.
   - *Options:* **Off by default (opt-in toggle in Shields)** vs. **On by default**.
4. **Google Safe Browsing API usage:**
   - *Context:* Local `URLhaus` (`CC0`) malware list works 100% offline with zero data sent. Full Safe Browsing hash-prefix checks require an API key and expose client IP to Google unless routed through a custom owner-operated proxy.
   - *Recommendation:* Keep `URLhaus` local malware blocking only (no Safe Browsing API).
5. **Tor window support:**
   - *Evaluation (`FEATURE_GAP.md`):* Out of scope for an Electron app without bundling/auditing a Tor daemon and Chromium-level DNS/UDP/fingerprint isolation. Confirm leaving Tor out of scope and keeping `PRIVACY.md` honest.
6. **Persistent sessions by default vs. temporary by default:**
   - *Context:* Currently temporary `browser-session` by default (except when unpacked extensions are enabled). Keeping temporary by default maximizes privacy unless you explicitly decide to switch to persistent-by-default + `"Forget this site when I close it"` (`P1 g`).
