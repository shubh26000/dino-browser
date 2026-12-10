# Android manual QA

Record the device, Android version, WebView version, build flavor, and pass or fail result for each run. Update the provider to WebView 110 or newer before browsing tests.

## Current build

- [ ] Clean install and first navigation on a Pixel, Samsung One UI, and a Xiaomi or Realme phone.
- [ ] Search, open two pages, reload, go backward and forward, and check long-press history in gesture navigation and three-button navigation.
- [ ] Save a folder bookmark, switch search engines and themes, enable session restore, force-stop, reopen, and verify that settings and tabs restore.
- [ ] Check default site-data clearing and the opt-in persistent setting with a test website account.
- [ ] Download a public file, open and share it, remove it, export a page archive, and print to PDF.
- [ ] Check phone portrait and landscape, a tablet, and a foldable in both postures. Try 200% font size and multiple keyboards.
- [ ] Check TalkBack focus and edit, submit, close, and navigation controls using a hardware keyboard and mouse.
- [ ] Open the Control Panel without changing the page viewport. Drag through Peek, Half, and Full, type an alias such as “sign out”, and confirm the correct Settings row opens.
- [ ] Move the address bar to the bottom, reorder controls and tiles, restart, and check the layout and tab-count badge.
- [ ] Check phone landscape and tablet panel placement. Try 200% font size, RTL, hardware keyboard focus, and system motion reduction.
- [ ] Toggle a site’s Shields policy, reload, inspect request counts, and reset the host’s overrides.
- [ ] Run the browser for two hours, record Android memory and battery usage, and repeat 100 tab open/close operations.

## Later release gates

- [ ] Prove regular and private cookie and storage isolation on each supported WebView profile implementation.
- [ ] Confirm a camera or microphone request can only be granted from the active secure top-level page.
- [ ] Compare Sound behavior on speakers, wired and Bluetooth headphones, USB, CORS-restricted pages, and protected media.
- [ ] Verify the APK’s signing identity, update from the previous signed release, check one-time session restore, and uninstall.
