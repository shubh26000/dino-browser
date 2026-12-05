# Privacy Verification & Testing Guide

## Automated Test Suites

| Suite | Command | What It Verifies |
|---|---|---|
| **All Unit, Fuzz & Mutation Tests** | `npm test` | `62` Node tests across `browser-store.test.js`, `shields.test.js`, `navigation.test.js`, `keyboard-shortcuts.test.js`, `extension-manager.test.js`, `test/fuzz/*.test.js`, `test/privacy/p0-unit.test.js`, `p1-unit.test.js`, `p2-unit.test.js`, `p3-unit.test.js`, and `mutation-check.test.js` |
| **ESLint Security & Quality** | `npx eslint . --quiet` | `0` ESLint errors across main, preload, renderer, Shields panel, privacy modules, and tests |
| **Theme Contrast Verification** | `npm run check:theme-contrast` | `61/61` WCAG AA/AAA palette and accent contrast checks |
| **Engine Performance Benchmark** | `node test/privacy/perf-benchmark.js` | Cold parse, warm disk cache load, serialized cache size, RSS memory, and average per-request match latency (`< 500 µs` threshold) |
| **Part 1 Audit Probes** | `node test/privacy/part1-audit.js` / `part1-probe2.js` / `part1-probe3.js` | WebSocket blocking, Service Worker counters, HTTPS-first HTTP fallback (`-107` / `-102`), UA sanitization |
| **P0 Privacy E2E (Dev & Packaged)** | `node test/privacy/p0-e2e.js [--packaged]` | PSL `$third-party` (`github.io`), prefetch blocking, locale alignment, WebRTC ICE leak control, Secure DNS DoH config, Shadow DOM cosmetic hiding |
| **P1 Privacy E2E (Dev & Packaged)** | `node test/privacy/p1-e2e.js [--packaged]` | 3P storage partitioning, 3P `Cookie`/`Set-Cookie` stripping, Google SSO exemption, `Sec-GPC: 1` & `navigator.globalPrivacyControl`, cross-origin `Referer` trimming, Strict HTTPS subresource upgrade, bounce debouncing, De-AMP, per-site CSP script blocking (incl. iframes), cookie/social hiding, forget-on-close, offline list manager default |
| **P2 Privacy E2E (Dev & Packaged)** | `node test/privacy/p2-e2e.js [--packaged]` | YouTube ad fixture (inline `ytInitialPlayerResponse` pruning, SPA `fetch().json()`, `.ytd-ad-slot-renderer`, `.ytp-skip-ad-button` fallback, per-site toggle off), Canvas/WebGL farbling determinism & cross-origin divergence, Strict WebGL/plugin/hardware clamping, autoplay rejection (`NotAllowedError`), quiet permission denial, local URLhaus malware interstitial + explicit bypass |
| **P3 Privacy E2E (Dev & Packaged)** | `node test/privacy/p3-e2e.js [--packaged]` | Private Window session/history isolation & no-Tor disclosure, Site Data Viewer inspect/clear, Local Shields Breakage Reporter sanitization/clear |
| **UI / UX & Focus Regression E2E** | `node test/privacy/ui-ux-e2e.js [--packaged]` | Auto-maximized launch, unified Start Page Stats card, opening & closing `+` new tab keeping `#address` responsive & focused back from `WebContentsView`, site-reactive adaptive chrome contrast, Brave-style interactive Shields popover open/toggle/2nd-click close |
| **Core Functional, Security & A11y** | `node test/e2e/phase3-functional.js`, `phase4-security.js`, `phase6-a11y-compat.js` | 21 functional specs (incl. DPAPI encryption, ephemeral cookies, extension permission inspection), IPC/sandbox hardening, `0` axe-core violations across all 8 internal pages at `720x480` |

## Test Profile Hygiene

Every Playwright Electron launch creates an isolated temporary `--user-data-dir` under `os.tmpdir()` and deletes it inside `finally`, ensuring `%APPDATA%\dino-browser` is never touched during automated runs. Self-signed TLS certificates and `--host-resolver-rules` keep tests 100% deterministic and offline.
