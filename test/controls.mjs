import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const home = read("home-timeline.json");
const url = "https://api.x.com/graphql/hash/HomeTimeline";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function testControls(JSDOM) {
  const listeners = [];
  const writes = [];
  const values = { total: 100, enabled: true };
  const checkpoints = {};
  function area(data, name) {
    return {
      get: async defaults => ({ ...defaults, ...data }),
      set: async update => {
        const changes = {};
        for (const [key, value] of Object.entries(update)) {
          changes[key] = { oldValue: data[key], newValue: value };
          data[key] = value;
        }
        if (name === "local") {
          writes.push(update);
          listeners.forEach(fn => fn(changes, name));
        }
      },
    };
  }
  const storage = {
    local: area(values, "local"),
    session: area(checkpoints, "session"),
    onChanged: { addListener: fn => listeners.push(fn) },
  };
  let receive;
  const sent = [];
  const runtime = {
    id: "test-extension",
    onMessage: { addListener: fn => { receive = fn; } },
    sendMessage: message => {
      sent.push(message);
      return new Promise(resolve => receive(message, { id: "test-extension" }, resolve));
    },
  };
  const chrome = { storage, runtime };
  runInNewContext(read("../background.js"), { chrome });
  const windows = [];
  function tab() {
    const { window } = new JSDOM("<main></main>", {
      url: "https://x.com/home", runScripts: "outside-only", pretendToBeVisual: true,
    });
    windows.push(window);
    window.chrome = chrome;
    window.Response = Response;
    window.fetch = async () => Response.json(JSON.parse(home));
    window.console.warn = () => {};
    window.eval(read("../network.js"));
    window.eval(read("../content.js"));
    return window;
  }
  async function frame(window) {
    await Promise.resolve();
    await new Promise(resolve => window.requestAnimationFrame(resolve));
  }
  try {
    const first = tab();
    await pause(0);
    const second = tab();
    await pause(0);
    const result = await first.fetch(url);
    assert.equal((await result.json()).data.home.home_timeline_urt.instructions[0].entries.length, 2);
    const ad = first.document.createElement("article");
    ad.innerHTML = "<span>Ad from example.com</span>";
    first.document.querySelector("main").append(ad);
    await frame(first);
    assert.equal(ad.style.display, "none");
    assert.equal(first.__xAdHider.net, 2);
    assert.equal(first.__xAdHider.dom, 1);
    assert.equal(sent.length, 0);
    // The fixed event reports cumulative totals. Replays must not add counts.
    first.document.dispatchEvent(new first.Event("x-ad-hider-network-count"));
    await second.fetch(url);
    await pause(350);
    assert.equal(values.total, 105);
    assert.equal(sent.length, 2);
    assert.equal(writes.filter(write => "total" in write).length, 2);
    assert.deepEqual(Object.keys(values).sort(), ["enabled", "total"]);
    assert.equal((await runtime.sendMessage(sent[0])).ok, true);
    assert.equal(values.total, 105);
    console.log("PASS both layer counts reach storage, debounced and deduplicated across tabs");

    await storage.local.set({ enabled: false });
    assert.equal(first.document.documentElement.dataset.xAdHiderEnabled, "false");
    assert.equal(second.document.documentElement.dataset.xAdHiderEnabled, "false");
    assert.equal(ad.style.display, "");
    const off = await first.fetch(url);
    assert.equal((await off.json()).data.home.home_timeline_urt.instructions[0].entries.length, 3);
    first.__xAdFromHider.scan();
    assert.equal(ad.style.display, "");
    const disabledTab = tab();
    await pause(0);
    const initial = await disabledTab.fetch(url);
    assert.equal((await initial.json()).data.home.home_timeline_urt.instructions[0].entries.length, 3);
    await pause(300);
    assert.equal(values.total, 105);
    console.log("PASS off switch restores rows and bypasses network and DOM in all tabs");

    await storage.local.set({ enabled: true });
    assert.equal(ad.style.display, "none");
    await first.fetch(url);
    await pause(350);
    assert.equal(values.total, 108);
    // Simulate a worker restart. Checkpoints survive suspension in session storage.
    runInNewContext(read("../background.js"), { chrome });
    assert.equal((await runtime.sendMessage(sent[0])).ok, true);
    assert.equal(values.total, 108);
    console.log("PASS reenable works without reload, worker restart keeps count checkpoints");

    const popup = new JSDOM(read("../popup.html"), { runScripts: "outside-only" }).window;
    windows.push(popup);
    popup.chrome = chrome;
    popup.eval(read("../popup.js"));
    await pause(0);
    assert.equal(popup.document.querySelector("#total").textContent, "108");
    const toggle = popup.document.querySelector("#enabled");
    assert.equal(toggle.checked, true);
    toggle.checked = false;
    toggle.dispatchEvent(new popup.Event("change"));
    await pause(0);
    assert.equal(values.enabled, false);
    assert.equal(first.document.documentElement.dataset.xAdHiderEnabled, "false");
    await storage.local.set({ total: 1284, enabled: true });
    assert.equal(popup.document.querySelector("#total").textContent, "1,284");
    assert.equal(toggle.checked, true);
    console.log("PASS real popup renders total, persists switch and follows storage updates");
  } finally {
    windows.forEach(window => window.close());
  }
}
