import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { delimiter } from "node:path";

// npx adds its temporary node_modules/.bin to PATH.
const require = createRequire(import.meta.url);
const { JSDOM } = require(require.resolve("jsdom", {
  paths: [process.cwd(), ...process.env.PATH.split(delimiter)],
}));
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const script = read("../content.js");
const { window } = new JSDOM(read("fixture.html"), {
  runScripts: "outside-only",
  pretendToBeVisual: true,
});
const { document } = window;
const logs = [];
window.console.log = (message) => logs.push(message);
const nextFrame = async () => {
  await Promise.resolve(); // Allow MutationObserver to queue its frame first.
  await new Promise(resolve => window.requestAnimationFrame(resolve));
};

try {
  const promoted = document.querySelector("#promoted");
  const normal = document.querySelector("#normal");
  const mention = document.querySelector("#mention");
  window.eval(script);
  assert.equal(promoted.style.display, "none");
  assert.ok(promoted.hasAttribute("data-x-ad-from-hidden"));
  assert.equal(normal.style.display, "");
  assert.equal(mention.style.display, "");
  assert.equal(document.querySelectorAll('[style*="display: none"]').length, 1);
  assert.deepEqual(logs, ["[x-ad-from-hider] hid: " + promoted.textContent.trim().slice(0, 60)]);
  console.log("PASS only the promoted cell was hidden and logged");

  const api = window.__xAdFromHider;
  window.eval(script);
  assert.equal(window.__xAdFromHider, api);
  api.scan();
  assert.equal(logs.length, 1);
  console.log("PASS repeat injection and scan");

  const extra = document.createElement("article");
  extra.innerHTML = "<span>  AD From\texample.org  </span>";
  document.querySelector("main").append(extra);
  await nextFrame();
  assert.equal(extra.style.display, "none");
  assert.equal(logs.length, 2);
  console.log("PASS new article without a cell and mixed-case label");

  const text = normal.querySelector('[data-testid="tweetText"]').firstChild;
  text.data = "Ad from another.example";
  await nextFrame();
  assert.equal(normal.style.display, "none");
  normal.innerHTML = "<article><div>Another normal post</div></article>";
  await nextFrame();
  assert.equal(normal.style.display, "");
  assert.ok(!normal.hasAttribute("data-x-ad-from-hidden"));
  assert.equal(logs.length, 3);
  console.log("PASS changed text and reused cell");
} finally {
  window.close();
}
