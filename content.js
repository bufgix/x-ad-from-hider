(() => {
  if (window.__xAdFromHider) return;

  const marked = "[data-x-ad-from-hidden]";
  const tweets = 'article, [role="article"]';
  const hidden = new WeakMap();
  const pending = new Set();
  let scheduled = false;

  let dom = 0;
  document.documentElement.dataset.xAdHiderDom = "0";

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
    const cell = rowFor(article);
    if (cell.matches(marked) || !isAd(article)) return;
    hidden.set(cell, { article, display: cell.style.display });
    cell.setAttribute("data-x-ad-from-hidden", "");
    cell.style.display = "none";
    document.documentElement.dataset.xAdHiderDom = String(++dom);
    console.warn("[x-ad-hider] layer 2 caught an ad: network layer missed it");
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
      const root = target && (target.closest(marked) || outerTweet(target));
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
  observer.observe(document.body, {
    childList: true, subtree: true, characterData: true,
    attributeFilter: ["aria-labelledby", "id", "role", "data-index", "data-testid"],
  });
  scan();
})();
