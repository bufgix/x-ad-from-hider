# X Ad From Hider

Hides tweets on X and Twitter when a text label starts with “Ad from ”, ignoring case.

1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the folder containing `manifest.json`.
4. Reload any open X or Twitter tabs.

Run the local fixture with `npx --yes --package=jsdom -- node test/run.mjs`. Add `--offline` after `npx` if jsdom is cached.
