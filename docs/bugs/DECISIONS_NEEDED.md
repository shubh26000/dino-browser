# Dino Browser — Decisions Needed From Owner

These items surfaced during the audit and are intentionally **not** changed unilaterally because they alter security/privacy guarantees, product scope, or require external credentials/certificates:

1. **Default website storage persistence:** Currently all cookies/storage are temporary (in-memory partition `browser-session`) unless local unpacked extensions are enabled (`persist:browser-session`). Switching to persistent-by-default would change the documented privacy promise in `PRIVACY.md` and `README.md`.
2. **Invalid HTTPS certificate bypass:** Self-signed or untrusted certificates fail closed with "The connection isn’t private" and no "Proceed anyway" bypass. Adding a bypass reduces security and requires an explicit owner decision.
3. **Windows Authenticode signing certificate:** The NSIS installer and `Chromium Browser.exe` are unsigned; configuring `CSC_LINK` / `CSC_KEY_PASSWORD` in GitHub Actions secrets is required to remove Windows SmartScreen warnings.
4. **Multi-window (`Ctrl+N`), Private window (`Ctrl+Shift+N`), and Password Manager scope:** Larger product roadmap features currently documented as unsupported.
5. **Public Suffix List (`psl` / `tldts`) for first-party vs third-party Shields:** Adding a PSL dependency or bundled list if strict eTLD+1 third-party-only blocking is desired for multi-part TLDs like `.co.uk`.
6. **Clean up `eslint.config.mjs` / audit devDependencies before release merge:** Decide whether to keep `eslint` + `playwright` + `fast-check` + `axe-core` in `package.json` `devDependencies` for the new CI workflow (recommended — excluded from `build.files`, zero runtime impact) or drop heavy scanners like `@doyensec/electronegativity` from `devDependencies`.
