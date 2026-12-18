(() => {
  if (window.__xAdFromHider) return;

  const marked = "[data-x-ad-from-hidden]";
  const tweets = 'article, [role="article"]';
  const hidden = new WeakMap();
  const pending = new Set();
  let scheduled = false;

  let dom = 0;
  let enabled = true;
  let seenNet = 0;
  let count = 0;
  let timer;
  let sending = false;
  let acknowledged = 0;
  const api = globalThis.chrome;
  const storage = api?.storage;
  const session = crypto.randomUUID();

  function publishState() {
    if (!document.documentElement) return;
    document.documentElement.dataset.xAdHiderDom = String(dom);
    document.documentElement.dataset.xAdHiderEnabled = String(enabled);
  }

  function addCount(delta) {
    count += delta;
    if (api?.runtime?.sendMessage && delta > 0) {
      clearTimeout(timer);
      timer = setTimeout(flushCount, 250);
    }
  }

  async function flushCount() {
    clearTimeout(timer);
    if (!api?.runtime?.sendMessage || sending || count <= acknowledged) return;
    sending = true;
    const snapshot = count;
    try {
      const reply = await api.runtime.sendMessage({ type: "x-ad-hider-count", session, count: snapshot });
      if (reply?.ok) acknowledged = snapshot;
    } catch {
      // Extension reloads may invalidate this tab's context.
    } finally {
      sending = false;
      if (count > snapshot) timer = setTimeout(flushCount, 250);
    }
  }

  function receiveNetworkCount() {
    const value = Number(document.documentElement?.dataset.xAdHiderNet || 0);
    if (Number.isSafeInteger(value) && value > seenNet) {
      addCount(value - seenNet);
      seenNet = value;
    }
  }
  document.addEventListener("x-ad-hider-network-count", receiveNetworkCount);
  window.addEventListener("pagehide", flushCount);

  function setEnabled(value) {
    enabled = value !== false;
    publishState();
    if (enabled) scan();
    else {
      for (const cell of document.querySelectorAll(marked)) {
        const previous = hidden.get(cell);
        if (!previous) continue;
        cell.style.display = previous.display;
        cell.removeAttribute("data-x-ad-from-hidden");
        hidden.delete(cell);
      }
    }
  }
  // Pause while loading the saved switch so an already disabled extension
  // cannot hide the first response of a newly opened tab.
  if (storage?.local) enabled = false;
  publishState();
  storage?.onChanged?.addListener((changes, area) => {
    if (area === "local" && changes.enabled) setEnabled(changes.enabled.newValue);
  });
  storage?.local?.get({ enabled: true }).then(values => setEnabled(values.enabled))
    .catch(() => setEnabled(true));
  receiveNetworkCount();

  function isAd(article) {
    const ids = (article.getAttribute("aria-labelledby") || "").split(/\s+/);
    const textParts = [];
    for (const id of ids) {
      if (!id) continue;
      const part = document.getElementById(id);
      if (!part || !article.contains(part)) continue;
      if (id.endsWith("-promoted") && part.textContent.trim()) return true;
      if (id.endsWith("-text")) textParts.push(part);
    }
    for (const element of article.querySelectorAll("*")) {
      if (element.childElementCount) continue;
      const text = element.textContent.trim();
      if (/^ad from\s/i.test(text)) return true;
      if (/^(Ad|Promoted|Reklam|Sponsorlu)$/.test(text) &&
          !element.closest('[data-testid="tweetText"]') &&
          !textParts.some(part => part.contains(element))) return true;
    }
    return false;
  }

  function rowFor(article) {
    return article.closest("li[data-index]") ||
      article.closest('[data-testid="cellInnerDiv"]') ||
      article.closest('[role="article"]') || article;
  }

  function check(article) {
    if (!enabled) return;
    const cell = rowFor(article);
    if (cell.matches(marked) || !isAd(article)) return;
    hidden.set(cell, { article, display: cell.style.display });
    cell.setAttribute("data-x-ad-from-hidden", "");
    cell.style.display = "none";
    document.documentElement.dataset.xAdHiderDom = String(++dom);
    addCount(1);
    console.warn("[unpromoted] layer 2 caught an ad: network layer missed it");
  }

  function restoreIfRecycled(cell) {
    const previous = hidden.get(cell);
    if (!previous || (cell.contains(previous.article) && isAd(previous.article))) return;
    cell.style.display = previous.display;
    cell.removeAttribute("data-x-ad-from-hidden");
    hidden.delete(cell);
  }

  // X wraps its inner <article role="none"> in a role="article" element.
  function outerTweet(element) {
    let tweet = element.closest?.(tweets);
    let parent = tweet?.parentElement?.closest(tweets);
    while (parent) {
      tweet = parent;
      parent = tweet.parentElement?.closest(tweets);
    }
    return tweet;
  }

  function scan(root = document) {
    if (!enabled) return;
    const cell = root.closest?.(marked);
    if (cell) {
      restoreIfRecycled(cell);
      if (cell.matches(marked)) return;
      root = cell;
    }

    const article = outerTweet(root);
    if (article) return check(article);

    // A whole batch of recycled rows can also be reattached at once.
    root.querySelectorAll(marked).forEach(restoreIfRecycled);
    for (const tweet of root.querySelectorAll(tweets)) {
      if (!tweet.parentElement.closest(tweets)) check(tweet);
    }
  }

  function flush() {
    scheduled = false;
    for (const root of pending) {
      if (root.isConnected) scan(root);
    }
    pending.clear();
  }

  const observer = new MutationObserver((changes) => {
    for (const change of changes) {
      const target = change.type === "characterData" ? change.target.parentElement : change.target;
      const root = target?.nodeType === Node.ELEMENT_NODE &&
        (target.closest(marked) || outerTweet(target));
      if (root) pending.add(root);
      else {
        for (const node of change.addedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE) pending.add(node);
        }
      }
    }
    if (pending.size && !scheduled) {
      scheduled = true;
      requestAnimationFrame(flush);
    }
  });

  // The live check uses exactly the same signals without triggering a scan.
  function adRows() {
    const rows = new Set();
    for (const tweet of document.querySelectorAll(tweets)) {
      if (!tweet.parentElement.closest(tweets) && isAd(tweet)) rows.add(rowFor(tweet));
    }
    return rows;
  }

  window.__xAdFromHider = { scan, adRows };
  observer.observe(document, {
    childList: true, subtree: true, characterData: true,
    attributeFilter: ["aria-labelledby", "id", "role", "data-index", "data-testid"],
  });
  if (!document.documentElement) {
    const ready = new MutationObserver(() => {
      if (!document.documentElement) return;
      publishState();
      ready.disconnect();
    });
    ready.observe(document, { childList: true });
  }
  document.addEventListener("DOMContentLoaded", receiveNetworkCount, { once: true });
  scan();
})();
