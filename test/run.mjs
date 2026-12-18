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
  const row = document.querySelector("li[data-index]");
  const tweet = row.querySelector('[role="article"]');
  const logFor = (article) => "[x-ad-from-hider] hid: " + article.textContent.trim().slice(0, 60);
  window.eval(script);
  assert.equal(promoted.style.display, "none");
  assert.ok(promoted.hasAttribute("data-x-ad-from-hidden"));
  assert.equal(normal.style.display, "");
  assert.equal(mention.style.display, "");
  assert.equal(logs[0], logFor(promoted.querySelector("article")));
  console.log("PASS legacy cell hidden, normal and mid-sentence tweets visible");

  assert.equal(row.style.display, "none", "hide the entire li[data-index]");
  assert.ok(row.hasAttribute("data-x-ad-from-hidden"));
  assert.equal(tweet.style.display, "");
  assert.equal(tweet.querySelector("article").style.display, "");
  assert.equal(document.querySelectorAll('[style*="display: none"]').length, 2);
  assert.deepEqual(logs, [logFor(promoted.querySelector("article")), logFor(tweet)]);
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
} finally {
  window.close();
}
