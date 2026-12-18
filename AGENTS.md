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
