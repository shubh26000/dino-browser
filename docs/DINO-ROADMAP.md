# Dino cross-platform preview

These changes are in the local development builds. They do not change the public release or the in-app updater.

| Area | What to try | Limits |
| --- | --- | --- |
| Motion | Start a system back gesture on an Android web page, drag from either edge, then reverse direction. On desktop, use horizontal history navigation and watch for the ready indicator. | Android needs predictive gesture progress from the OS. The effect does not record page screenshots. |
| Shield | Try sharing a link containing tracking parameters. Check the prompt before saving an executable. | Filename and type checks cannot tell whether a download is safe. Desktop blocks disguised direction markers. Android warns before saving. |
| Glass | Check the edge feedback against light and dark pages, and the desktop tab search list in normal, reduced motion and high contrast modes. | Native Mac appearance still needs a check on Apple Silicon. |
| Sound | Try Podcast and Night. In Sound settings transfer a named curve through a Dino JSON file. | A curve carries ten gains rounded to whole dB, within ±12 dB. Site rules, boost, processing and output devices stay local. |
| Productivity | Type `@tabs tea`, `@bookmarks tea` or `@history tea`. Use the duplicate filter in tab search on desktop or the tab board on Android. | Matching duplicates have identical URLs. Review before closing because forms and scroll positions can differ. `@github tea` and `@youtube tea` send searches to those sites. |
| Connect | Export encrypted bookmarks from a regular profile. Copy the .dinolinks file and import with the same passphrase in the destination profile. | Manual transfer only. No account, background sync or relay. Only titles and addresses are included. |

## Transfer checklist

1. Use the bookmark transfer controls in desktop profile settings or Android's backup controls. Choose a unique passphrase of at least eight characters. Keep it separate from the file.
2. Check the destination profile before importing. Import merges bookmarks and skips addresses already present. The desktop library limit is 500 bookmarks.
3. Verify a sample of titles and addresses before removing the original. A forgotten passphrase cannot be reset. A full Android backup is a different format.

## Remaining device checks

- Verify back progress, cancellation, scrolling and reduced motion on a high-refresh Android phone. Measure frame times during rapid reversals.
- Run the desktop smoke test on Apple Silicon and check trackpad direction, system contrast, Keychain prompts and native file pickers.
- Test real device-to-device file exchange in both directions and confirm behavior at each platform's bookmark limit.
