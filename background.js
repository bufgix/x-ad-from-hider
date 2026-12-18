(() => {
  const api = globalThis.chrome;
  if (!api?.runtime?.onMessage || !api.storage?.local) return;
  let queue = Promise.resolve();

  // One writer prevents two X tabs overwriting each other's accumulated total.
  api.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== api.runtime.id || message?.type !== "x-ad-hider-count" ||
        typeof message.session !== "string" ||
        !Number.isSafeInteger(message.count) || message.count < 0) return;
    const task = queue.then(async () => {
      const key = "count:" + message.session;
      const [values, checkpoint] = await Promise.all([
        api.storage.local.get({ total: 0 }),
        api.storage.session.get({ [key]: 0 }),
      ]);
      const delta = Math.max(0, message.count - checkpoint[key]);
      if (delta) {
        await api.storage.local.set({ total: values.total + delta });
        await api.storage.session.set({ [key]: message.count });
      }
    });
    queue = task.catch(() => {});
    task.then(() => respond({ ok: true }), () => respond({ ok: false }));
    return true;
  });
})();
