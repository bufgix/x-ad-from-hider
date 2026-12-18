# x-ad-from-hider

Chrome extension (Manifest V3, plain JS, no build step) that hides promoted tweets on x.com whose
card says "Ad from <site>".

## Git rules for agents

- Work on `main` and push straight to `origin main`. Do not open pull requests and do not make
  branches for PRs.
- Do not use the `pr` skill here; there is no PR body to write.
- Commit when a change is finished and its test passes (`node test/run.mjs`), then `git push`.
- Write short commit messages in English that say what changed.

## Testing

- Offline: `node test/run.mjs` runs `content.js` against `test/fixture.html`.
- Real X: load the folder unpacked in chrome://extensions, or inject `content.js` into an x.com
  page; it must work standalone (no `chrome.*` APIs) and be safe to inject twice.

## When it breaks

- Run `node test/run.mjs` with jsdom installed, or
  `npx --yes --package=jsdom -- node test/run.mjs`. The fixtures make no network calls.
  Add `--offline` after `npx` to use the npm cache only.
- Run `node scripts/live-check.mjs` with ego-browser logged in to X. It injects both scripts before
  reloading Home, samples the timeline across 40 scrolls and finishes its task space. A pass requires
  at least one network removal and zero visible ad rows. Check the scroll count too.
- Look first for `[x-ad-hider] layer 2 caught an ad: network layer missed it` in the page console.
  Inspect `window.__xAdHider.net` and `.dom` in the main world, or `data-x-ad-hider-net` and
  `data-x-ad-hider-dom` on the HTML element. Counts reset on navigation to a new document.
- Layer 1 (`network.js`) wraps fetch and XHR at document start for X/Twitter GraphQL paths,
  regardless of operation hash. It removes entries and module items with a `promoted-` entry ID
  or `promotedMetadata` on their own content. If removals are zero, check that the feed served ads,
  then look for a renamed field, new endpoint or a change in transport. Compare a trimmed response
  with `test/home-timeline.json`. Keep personal data and request credentials out of fixtures.
- Layer 2 (`content.js`) checks leaf text starting with “Ad from ”, nonempty `-promoted` labels
  referenced by `aria-labelledby`, and exact Ad, Promoted, Reklam or Sponsorlu badges outside
  the tweet's `-text` or legacy tweetText block. Check the accessible labels and the nearest
  `li[data-index]` if a row leaks. Update `test/fixture.html` and cover recycled rows before shipping.

## Popup, counter and switch

- `popup.html`, `popup.css` and `popup.js` show the stored total and enabled switch.
  Only the storage permission is used. The popup follows the system theme.
- `network.js` emits `x-ad-hider-network-count` after publishing its cumulative HTML counter.
  `content.js` combines new network removals with DOM catches and debounces reports for 250 ms.
  `background.js` serializes writes to `chrome.storage.local.total` across tabs and keeps report
  checkpoints in session storage to avoid recounting retries after a worker restart.
- `chrome.storage.local.enabled` defaults to true. Content scripts load it at document start,
  share it through `data-x-ad-hider-enabled` and follow storage changes. Turning off restores
  DOM-hidden rows. Both filters leave new responses and rows alone while disabled.
  Injected scripts work without Chrome APIs and default to enabled.
- Preview the real popup with stubbed storage by serving this repo locally
  (`python3 -m http.server 8765 --bind 127.0.0.1`) and opening
  `http://127.0.0.1:8765/test/popup-preview.html`. Add `?dark` or `?light` to force a theme.
  Run the offline suite for counter, switch, popup and filtering coverage.
