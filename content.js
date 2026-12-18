(() => {
  if (window.__xAdFromHider) return;

  const marked = "[data-x-ad-from-hidden]";
  const hidden = new WeakMap();
  const pending = new Set();
  let scheduled = false;

  function isLabel(element) {
    return !element.childElementCount && /^ad from\s/i.test(element.textContent.trim());
  }

  function check(article) {
    const cell = article.closest('[data-testid="cellInnerDiv"]') || article;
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

  function scan(root = document) {
    // X can replace the tweet inside a hidden cell while scrolling.
    const cell = root.closest?.(marked);
    if (cell) {
      const previous = hidden.get(cell);
      if (!previous || (cell.contains(previous.label) && isLabel(previous.label))) return;
      cell.style.display = previous.display;
      cell.removeAttribute("data-x-ad-from-hidden");
      hidden.delete(cell);
      root = cell;
    }

    const article = root.closest?.("article");
    if (article) check(article);
    else root.querySelectorAll("article").forEach(check);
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
      const root = target?.closest(`article, ${marked}`);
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
