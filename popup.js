(() => {
  const storage = globalThis.chrome?.storage;
  const total = document.querySelector("#total");
  const toggle = document.querySelector("#enabled");
  function render(values) {
    if ("total" in values) {
      const count = Number.isSafeInteger(values.total) && values.total >= 0 ? values.total : 0;
      total.textContent = new Intl.NumberFormat().format(count);
      total.style.fontSize = count >= 1e9 ? "32px" : "";
    }
    if ("enabled" in values) toggle.checked = values.enabled !== false;
  }
  storage?.onChanged?.addListener((changes, area) => {
    if (area !== "local") return;
    render(Object.fromEntries(Object.entries(changes).map(([key, value]) => [key, value.newValue])));
  });
  storage?.local?.get({ total: 0, enabled: true }).then(render).catch(() => {});
  toggle.addEventListener("change", async () => {
    const value = toggle.checked;
    try {
      await storage?.local?.set({ enabled: value });
    } catch {
      toggle.checked = !value;
    }
  });
})();
