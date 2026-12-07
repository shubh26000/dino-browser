# Phase 0: Navigation audit

Baseline: Dino Browser 1.0.8, commit `1a683b5`, Windows, Electron 45.5.0. The test uses a temporary browser profile and two loopback pages.

## History entry points

| Entry point | Baseline implementation |
| --- | --- |
| Toolbar Back and Forward | `renderer.js` reads the enabled state sent by `main.js` and invokes `browser:back` or `browser:forward` via `preload.js`. Only web tabs expose Chromium history. There is no history list on right-click or long press. |
| Alt+Left / Alt+Right | `keyboard-shortcuts.js` maps the keys. `main.js` handles them on the shell and tab WebContents. Private Windows have a parallel shortcut path. |
| Mouse Back and Forward | Main and Private Windows handle the Windows `app-command` event independently. |
| Web page context menu | Main process uses the web tab's Chromium history for both enabled state and activation. |
| Two-finger swipe | `privacy/cosmetic-preload.js` handles wheel input over web content. The main process resolves the sender's active web tab and uses Chromium history. |
| Page history API, redirects and SPA transitions | Chromium owns each web tab's history. The shell updates URL and tab state through navigation events, including in-page events. |
| Omnibox, search and shortcuts | `navigateActiveTab()` converts an internal tab into a web tab under the same tab ID. It loads the destination in a new WebContentsView. |
| Home, Settings and other internal pages | The start page is shell DOM. Explicit home commands create a new internal tab. Find is scoped to the active WebContents and does not create entries. |
| Links opening a new tab and startup URL arguments | The new web tab starts at the supplied URL, as expected. A link-opened tab should still have no Start Page entry after the fix. |
| Restore session or reopen a closed tab | Both store a URL and recreate the view. They lose the web history stack, its active index and the Start Page. |

The Start Page has no tab WebContentsView and is displayed by the shell renderer. Typing a URL overwrites the internal tab record and creates a web view whose first history entry is the URL. At that point Chromium has nothing earlier to navigate to.

## Reproduction

Run `node test/gestures/navigation-baseline.js` at the Phase 0 commit. The script asserts the current defect so successful execution means the failure was reproduced.

| Scenario | Observed |
| --- | --- |
| S2: Start Page → A using the omnibox | The Start Page is hidden. Back is disabled and Chromium reports index 0 with entries `[/a]`. |
| S1: Start Page → A → B → toolbar Back | At A, Chromium reports index 0 with `[/a, /b]`. Back is disabled and Forward returns to B. |
| S1: attempt Back again from A | Alt+Left, a synthetic Windows mouse command and synthetic horizontal wheel samples leave A displayed. The physical touchpad has not been tested by this script. |

| ID | Finding |
| --- | --- |
| BUG-N001 | The Start Page is absent from tab history, blocking S1 and S2. |
| BUG-N002 | Chrome actions, private-window actions and web content consult separate paths, with no shared model for internal entries. |
| BUG-N003 | Closing a tab or restarting loses everything except the active website URL. |
| BUG-N004 | Back and Forward have no history list. |
| BUG-N005 | Home opens a new internal tab instead of adding a history entry to the current tab. |
| BUG-N006 | The released swipe path only works on web content and only against Chromium's entries. |

Electron 45.5.0 was confirmed from the running process and the installed package. The shipped API declarations and the runtime confirm indexed navigation and an ordered Chromium entry list. Electron documents restoring entries before the first load. The choice between an internal document and virtual entries belongs to Phase 1. [Electron NavigationHistory](https://www.electronjs.org/docs/latest/api/navigation-history)
