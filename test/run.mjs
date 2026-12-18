import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { delimiter } from "node:path";
import { testNetwork } from "./network.mjs";
import { testControls } from "./controls.mjs";

// npx adds its temporary node_modules/.bin to PATH.
const require = createRequire(import.meta.url);
const { JSDOM } = require(require.resolve("jsdom", {
  paths: [process.cwd(), ...process.env.PATH.split(delimiter)],
}));
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const script = read("../content.js");
const { window } = new JSDOM(read("fixture.html"), {
  url: "https://x.com/home",
  runScripts: "outside-only",
  pretendToBeVisual: true,
});
const { document } = window;
const logs = [];
window.console.warn = (message) => logs.push(message);
const nextFrame = async () => {
  await Promise.resolve(); // Allow MutationObserver to queue its frame first.
  await new Promise(resolve => window.requestAnimationFrame(resolve));
};

try {
  await testNetwork(window);
  const promoted = document.querySelector("#promoted");
  const normal = document.querySelector("#normal");
  const mention = document.querySelector("#mention");
  const row = document.querySelector("li[data-index]");
  const tweet = row.querySelector('[role="article"]');
  const warning = "[unpromoted] layer 2 caught an ad: network layer missed it";
  window.eval(script);
  assert.equal(promoted.style.display, "none");
  assert.ok(promoted.hasAttribute("data-x-ad-from-hidden"));
  assert.equal(normal.style.display, "");
  assert.equal(mention.style.display, "");
  assert.equal(logs[0], warning);
  console.log("PASS legacy cell hidden, normal and mid-sentence tweets visible");

  assert.equal(row.style.display, "none", "hide the entire li[data-index]");
  assert.ok(row.hasAttribute("data-x-ad-from-hidden"));
  assert.equal(tweet.style.display, "");
  assert.equal(tweet.querySelector("article").style.display, "");
  assert.equal(document.querySelectorAll('[style*="display: none"]').length, 2);
  assert.deepEqual(logs, [warning, warning]);
  assert.equal(window.__xAdHider.dom, 2);
  assert.equal(window.__xAdFromHider.adRows().size, 2);
  console.log("PASS indexed row hidden, nested tweet logged once");

  const api = window.__xAdFromHider;
  window.eval(script);
  assert.equal(window.__xAdFromHider, api);
  api.scan();
  assert.equal(logs.length, 2);
  console.log("PASS repeat injection and scan");

  row.dataset.index = "8";
  row.innerHTML = '<div role="article"><article role="none"><div>Normal post</div></article></div>';
  await nextFrame();
  assert.equal(row.style.display, "flex");
  assert.ok(!row.hasAttribute("data-x-ad-from-hidden"));
  assert.equal(logs.length, 2);
  console.log("PASS recycled list item restored to its original display");

  const roleOnly = document.createElement("div");
  roleOnly.setAttribute("role", "article");
  roleOnly.innerHTML = "<div>Ad from example.org</div>";
  document.querySelector("main").append(roleOnly);
  await nextFrame();
  assert.equal(roleOnly.style.display, "none");
  assert.equal(logs.length, 3);
  console.log("PASS role-only article fallback");

  const extra = document.createElement("article");
  extra.innerHTML = "<span>  AD From\texample.org  </span>";
  document.querySelector("main").append(extra);
  await nextFrame();
  assert.equal(extra.style.display, "none");
  assert.equal(logs.length, 4);
  console.log("PASS new article without a cell and mixed-case label");

  const text = normal.querySelector('[data-testid="tweetText"]').firstChild;
  text.data = "Ad from another.example";
  await nextFrame();
  assert.equal(normal.style.display, "none");
  normal.innerHTML = "<article><div>Another normal post</div></article>";
  await nextFrame();
  assert.equal(normal.style.display, "");
  assert.ok(!normal.hasAttribute("data-x-ad-from-hidden"));
  assert.equal(logs.length, 5);
  console.log("PASS changed text and reused cell");

  const list = row.parentElement;
  row.replaceChildren(tweet);
  await nextFrame();
  assert.equal(row.style.display, "none");
  assert.equal(logs.length, 6);
  list.remove();
  await nextFrame();
  tweet.querySelector("a").remove();
  document.querySelector("main").append(list);
  await nextFrame();
  assert.equal(row.style.display, "flex");
  assert.ok(!row.hasAttribute("data-x-ad-from-hidden"));
  assert.equal(logs.length, 6);
  console.log("PASS recycled row restored after offscreen attachment removal");

  tweet.setAttribute("aria-labelledby", "_r_7_-text badge-promoted");
  const badge = document.createElement("div");
  badge.id = "badge-promoted";
  badge.textContent = " ";
  tweet.append(badge);
  await nextFrame();
  assert.equal(row.style.display, "flex");
  badge.innerHTML = "<span>Paid placement</span>";
  await nextFrame();
  assert.equal(row.style.display, "none");
  tweet.setAttribute("aria-labelledby", "_r_7_-text");
  await nextFrame();
  assert.equal(row.style.display, "flex");
  console.log("PASS nonempty aria promotion label and removal of its reference");

  const body = tweet.querySelector('[id$="-text"]');
  for (const label of ["Ad", "Promoted", "Reklam", "Sponsorlu"]) {
    body.innerHTML = `<span>${label}</span>`;
    mention.querySelector('[data-testid="tweetText"]').textContent = label;
    badge.textContent = label + " example";
    await nextFrame();
    assert.equal(row.style.display, "flex");
    assert.equal(mention.style.display, "");
    badge.textContent = label;
    await nextFrame();
    assert.equal(row.style.display, "none");
  }
  assert.equal(logs.length, 11);
  assert.equal(window.__xAdHider.dom, logs.length);
  assert.equal(document.documentElement.dataset.xAdHiderDom, "11");
  console.log("PASS English and Turkish badges outside tweet text, counters and warnings");
} finally {
  window.close();
}
await testControls(JSDOM);
