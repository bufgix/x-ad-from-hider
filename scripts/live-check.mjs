import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const space = "x-ad-from-hider live check";
const source = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const network = source("network.js");
const dom = source("content.js");

// Run the same detector as the extension in an isolated world. Only counts
// cross into the page. Keep evidence even if scrolling recycles a missed row.
function installProbe() {
  const seen = new Set();
  document.addEventListener("x-ad-hider-sample", () => {
    for (const row of window.__xAdFromHider.adRows()) {
      if (!row.getClientRects().length || !row.checkVisibility({ visibilityProperty: true })) continue;
      const tweet = row.matches("[data-href]") ? row : row.querySelector("[data-href]");
      seen.add(tweet?.dataset.href || row);
    }
    document.documentElement.dataset.xAdHiderVisible = String(seen.size);
  });
}

// Executed by ego-browser nodejs, whose working directory differs from ours.
async function drive(name, mainSource, isolatedSource) {
  const existing = (await listTaskSpaces()).find(s => s.name === name);
  const task = existing ? await useTaskSpace(name) : await createTaskSpace(name);
  const page = task.page("p1");
  await page.goto("https://x.com/home");
  await page.cdp("Page.addScriptToEvaluateOnNewDocument", { source: mainSource });
  await page.cdp("Page.addScriptToEvaluateOnNewDocument", {
    source: isolatedSource, worldName: "x-ad-hider-check",
  });
  await page.reload();
  await page.waitForFunction(() =>
    location.pathname === "/home" && window.__xAdHider &&
    document.documentElement.hasAttribute("data-x-ad-hider-dom") &&
    document.querySelector('article, [role="article"]') !== null,
    undefined, { timeout: 20000 });

  let moved = 0;
  for (let i = 0; i <= 40; i++) {
    const advanced = await page.evaluate(async scroll => {
      let parent = document.querySelector('article, [role="article"]').parentElement;
      while (parent && !(parent.scrollHeight > parent.clientHeight &&
             /^(auto|scroll)$/.test(getComputedStyle(parent).overflowY))) {
        parent = parent.parentElement;
      }
      const scroller = parent || document.scrollingElement;
      const before = scroller.scrollTop;
      if (scroll) scroller.scrollBy({ top: innerHeight * 0.9, behavior: "instant" });
      // Let the virtual list render and the mutation observer finish its frame.
      for (let frame = 0; frame < 4; frame++) {
        await new Promise(resolve => requestAnimationFrame(resolve));
      }
      document.dispatchEvent(new Event("x-ad-hider-sample"));
      return scroller.scrollTop > before;
    }, i > 0);
    if (advanced) moved++;
  }

  const counts = await page.evaluate(() => ({
    net: window.__xAdHider.net,
    dom: window.__xAdHider.dom,
    visible: Number(document.documentElement.dataset.xAdHiderVisible),
  }));
  if (!Number.isFinite(counts.visible) || !moved) throw Error("Could not sample the scrolling timeline");
  console.log("X_AD_RESULT " + JSON.stringify({ ...counts, moved }));
}

const guard = 'if (window === top && location.hostname === "x.com")';
const args = [
  space,
  `${guard} { ${network} }`,
  `${guard} document.addEventListener("DOMContentLoaded", () => {
    ${dom}
    (${installProbe})();
  }, { once: true });`,
];
export function liveCheck(execute = spawnSync) {
  function round(script) {
    const result = execute("ego-browser", ["nodejs"], { input: script, encoding: "utf8" });
    if (result.error) throw result.error;
    // ego-browser can send console.log and task state to stderr even on success.
    const output = [result.stdout, result.stderr].join("\n").trim();
    if (result.status !== 0) throw Error(output || "ego-browser failed");
    return output;
  }

  const output = round(`const runCheck = ${drive};
await runCheck(...${JSON.stringify(args)});`);
  const match = output.match(/^X_AD_RESULT (.+)$/m);
  if (!match) throw Error(output || "No live-check result");
  const finished = round(`const task = await useTaskSpace(${JSON.stringify(space)});
await task.finish({ keep: [] });`);
  const { net, dom: caught, visible, moved } = JSON.parse(match[1]);
  console.log(`Scrolls advanced: ${moved}/40`);
  console.log(`Layer 1 promoted entries removed: ${net}`);
  console.log(`Layer 2 ads caught: ${caught}`);
  console.log(`Ad rows still visible: ${visible}`);
  console.log(finished);
  const passed = visible === 0 && net > 0;
  console.log(passed ? "PASS" : "FAIL");
  return passed;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!liveCheck()) process.exitCode = 1;
}
