(() => {
  if (window.__xAdHider) return;

  let net = 0;
  window.__xAdHider = {
    get net() { return net; },
    get dom() { return Number(document.documentElement?.dataset.xAdHiderDom || 0); },
  };

  function publish() {
    if (document.documentElement) {
      document.documentElement.dataset.xAdHiderNet = String(net);
      document.dispatchEvent(new Event("x-ad-hider-network-count"));
    }
  }
  const enabled = () => document.documentElement?.dataset.xAdHiderEnabled !== "false";
  publish();
  if (!document.documentElement) document.addEventListener("DOMContentLoaded", publish, { once: true });

  function isGraphQL(input) {
    const url = new URL(input?.url ?? input, location.href);
    return url.protocol === "https:" && /^(api\.)?(x|twitter)\.com$/.test(url.hostname) &&
      /^\/(i\/api\/)?graphql(\/|$)/.test(url.pathname);
  }

  // Inspect only the entry's own content. A promoted child must not remove its module.
  function promoted(entry) {
    if (!entry || typeof entry !== "object") return false;
    if (typeof entry.entryId === "string" && entry.entryId.startsWith("promoted-")) return true;
    const item = entry.item;
    return [entry, entry.content, item, item?.content].some(part =>
      part?.promotedMetadata != null || part?.itemContent?.promotedMetadata != null);
  }

  function filterTimeline(text) {
    const data = JSON.parse(text);
    let removed = 0;
    function walk(value, key) {
      if (Array.isArray(value)) {
        const items = value.filter(item => {
          const candidate = typeof item?.entryId === "string" ||
            key === "entries" || key === "moduleItems" || key === "items";
          if (candidate && promoted(item)) {
            removed++;
            return false;
          }
          return true;
        });
        for (let i = 0; i < items.length; i++) items[i] = walk(items[i]);
        return items;
      }
      if (value && typeof value === "object") {
        for (const [name, child] of Object.entries(value)) {
          value[name] = walk(child, name);
        }
      }
      return value;
    }
    const filtered = walk(data);
    return removed ? { data: filtered, removed } : null;
  }

  const fetch = window.fetch;
  window.fetch = async function (...args) {
    const original = await fetch.apply(this, args);
    try {
      if (!enabled() || !isGraphQL(original.url || args[0])) return original;
      const type = original.headers.get("content-type");
      if (type && !type.includes("json")) return original;
      const result = filterTimeline(await original.clone().text());
      if (!result || !enabled()) return original;
      const response = new Response(JSON.stringify(result.data), {
        status: original.status,
        statusText: original.statusText,
        headers: original.headers,
      });
      for (const key of ["url", "redirected", "type"]) {
        Object.defineProperty(response, key, { value: original[key] });
      }
      net += result.removed;
      publish();
      return response;
    } catch {
      return original;
    }
  };

  // Lazy instance getters run even for listeners installed before open(). Read
  // through to the native getters until DONE and cache one result per request.
  const proto = window.XMLHttpRequest?.prototype;
  if (!proto) return;
  const open = proto.open;
  const nativeResponse = Object.getOwnPropertyDescriptor(proto, "response")?.get;
  const nativeText = Object.getOwnPropertyDescriptor(proto, "responseText")?.get;
  if (!nativeResponse || !nativeText) return;
  const wrapped = new WeakSet();
  proto.open = function (...args) {
    try {
      if (wrapped.has(this)) {
        delete this.response;
        delete this.responseText;
        wrapped.delete(this);
      }
      if (isGraphQL(args[1])) {
        let cached;
        const read = (getter) => {
          const raw = getter.call(this);
          if (this.readyState !== 4) return raw;
          if (cached !== undefined) return cached ?? raw;
          cached = null;
          if (!enabled()) return raw;
          try {
            const type = this.responseType;
            if (type !== "" && type !== "text" && type !== "json") return raw;
            const result = filterTimeline(type === "json" ? JSON.stringify(raw) : raw);
            if (result) {
              cached = type === "json" ? result.data : JSON.stringify(result.data);
              net += result.removed;
              publish();
            }
          } catch {
            return raw;
          }
          return cached ?? raw;
        };
        Object.defineProperties(this, {
          response: { configurable: true, get: () => read(nativeResponse) },
          responseText: { configurable: true, get: () => read(nativeText) },
        });
        wrapped.add(this);
      }
    } catch {
      // A page may already have wrapped an instance. Leave its request alone.
    }
    return open.apply(this, args);
  };
})();
