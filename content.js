(() => {
  if (window.__xAdFromHider) return;

  const marked = "[data-x-ad-from-hidden]";
  const tweets = 'article, [role="article"]';
  const hidden = new WeakMap();
  const pending = new Set();
  let scheduled = false;

  function isLabel(element) {
    return !element.childElementCount && /^ad from\s/i.test(element.textContent.trim());
  }

  function check(article) {
    const cell = article.closest("li[data-index]") ||
      article.closest('[data-testid="cellInnerDiv"]') ||
      article.closest('[role="article"]') || article;
    if (cell.matches(marked)) return;

    for (const element of article.querySelectorAll("*")) {
      if (!isLabel(element)) continue;
      hidden.set(cell, { label: element, display: cell.style.display });
      cell.setAttribute("data-x-ad-from-hidden", "");
      cell.style.display = "none";
      console.log("[x-ad-from-hider] hid: " + article.textContent.trim().slice(0, 60));
      return;
    }
  }

  function restoreIfRecycled(cell) {
    const previous = hidden.get(cell);
    if (!previous || (cell.contains(previous.label) && isLabel(previous.label))) return;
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

  window.__xAdFromHider = { scan };
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  scan();
})();
