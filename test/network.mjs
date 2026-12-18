import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const home = read("home-timeline.json");
const source = read("../network.js");
const url = "https://api.x.com/graphql/hash/HomeTimeline";

export async function testNetwork(window) {
  const { document } = window;
  let response;
  window.fetch = async () => response;
  window.Response = Response;

  // Model the native getters and reuse the same instance across requests.
  window.XMLHttpRequest = class {
    open(method, path) { this.readyState = 1; this.responseType = ""; }
    get responseText() {
      if (this.responseType === "json") throw new Error("InvalidStateError");
      return this.body;
    }
    get response() { return this.body; }
  };
  window.eval(source);
  const wrapped = window.fetch;
  window.eval(source);
  assert.equal(window.fetch, wrapped);

  const entries = data => data.data.home.home_timeline_urt.instructions[0].entries;
  const verify = data => {
    const items = entries(data);
    assert.deepEqual(Array.from(items, e => e.entryId), ["tweet-101", "conversationthread-103"]);
    assert.deepEqual(Array.from(items[1].content.items, e => e.entryId), ["conversationthread-103-tweet-104"]);
  };
  const stats = window.__xAdHider;
  const headers = { "Content-Type": "application/json", "X-Test": "preserved" };
  response = new Response(home, { status: 201, statusText: "Created", headers });
  const result = await window.fetch(new Request(url));
  assert.equal(result.status, 201);
  assert.equal(result.statusText, "Created");
  assert.deepEqual([...result.headers], [...response.headers]);
  verify(await result.json());
  assert.equal(stats.net, 2);
  console.log("PASS HomeTimeline fetch preserves headers, status and normal module items");

  const module = { moduleItems: [
    { entryId: "promoted-trend-1" },
    { item: { itemContent: { promotedMetadata: {} } } },
    { entryId: "tweet-2", content: { promotedMetadata: {} } },
    { entryId: "tweet-3", content: { itemContent: { promotedMetadata: null } } },
  ] };
  response = Response.json({ instructions: [{ type: "TimelineAddToModule", ...module }] });
  const more = await window.fetch("/i/api/graphql/newHash/TweetDetail");
  assert.deepEqual((await more.json()).instructions[0].moduleItems, [module.moduleItems[3]]);
  assert.equal(stats.net, 5);
  console.log("PASS changed hash, operation and TimelineAddToModule");

  for (const [path, original] of [
    [url, new Response("<html>error</html>")],
    [url, new Response("invalid json", { headers })],
    [url, Response.json({ other: [null, 42, "promoted-tweet-123"] })],
    ["https://other.example/graphql/hash/HomeTimeline", Response.json(JSON.parse(home))],
    ["/i/api/other", Response.json(JSON.parse(home))],
  ]) {
    response = original;
    assert.equal(await window.fetch(path), original);
    assert.equal(original.bodyUsed, false);
  }
  assert.equal(stats.net, 5);
  console.log("PASS non-JSON, malformed, unrelated and unchanged responses pass through");

  const xhr = new window.XMLHttpRequest();
  xhr.open("POST", url);
  xhr.body = home;
  assert.equal(xhr.responseText, home);
  xhr.readyState = 4;
  verify(JSON.parse(xhr.responseText));
  assert.equal(xhr.response, xhr.responseText);
  assert.equal(stats.net, 7);
  xhr.open("GET", "/i/api/graphql/newHash/SearchTimeline");
  xhr.responseType = "json";
  xhr.body = JSON.parse(home);
  xhr.readyState = 4;
  verify(xhr.response);
  assert.equal(xhr.response, xhr.response);
  assert.throws(() => xhr.responseText, /InvalidStateError/);
  assert.equal(entries(xhr.body).length, 3);
  xhr.open("GET", "/other");
  xhr.body = home;
  xhr.readyState = 4;
  assert.equal(xhr.responseText, home);
  xhr.open("GET", url);
  xhr.body = "not JSON";
  xhr.readyState = 4;
  assert.equal(xhr.response, xhr.body);
  assert.equal(stats.net, 9);
  assert.equal(document.documentElement.dataset.xAdHiderNet, "9");
  console.log("PASS XHR text, JSON, reuse, malformed data and single-count reads");

  response = Response.json([[{ entryId: "promoted-tweet-7" }, { entryId: "tweet-8" }]]);
  const nested = await window.fetch("https://twitter.com/i/api/graphql/hash/UserTweets");
  assert.deepEqual(await nested.json(), [[{ entryId: "tweet-8" }]]);
  assert.equal(stats.net, 10);
  console.log("PASS entry arrays nested inside other arrays");

  document.documentElement.dataset.xAdHiderEnabled = "false";
  response = Response.json(JSON.parse(home));
  assert.equal(await window.fetch(url), response);
  xhr.open("GET", url);
  xhr.body = home;
  xhr.readyState = 4;
  assert.equal(xhr.responseText, home);
  document.documentElement.dataset.xAdHiderEnabled = "true";
  // A completed response read while off stays unchanged for later reads.
  assert.equal(xhr.responseText, home);
  assert.equal(stats.net, 10);
  console.log("PASS fetch and XHR bypass filtering when off");
}
