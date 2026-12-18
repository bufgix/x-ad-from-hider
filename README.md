# X Ad From Hider

Filters promoted entries from X and Twitter timelines and hides remaining rows with ad labels.

1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the folder containing `manifest.json`.
4. Reload any open X or Twitter tabs.

Run the local fixture with `npx --yes --package=jsdom -- node test/run.mjs`. Add `--offline` after `npx` if jsdom is cached.
