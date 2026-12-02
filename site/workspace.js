(() => {
  async function createWorkspace(contents) {
    const root = await contents.get("", { content: true });
    const names = new Set(root.content.map(entry => entry.name));
    let number = 1;
    while (names.has("노트북 " + number)) number += 1;
    const workspace = "노트북 " + number;
    await contents.save(workspace, { type: "directory", format: "json", content: [] });
    try {
      return await contents.newUntitled({ path: workspace, type: "notebook" });
    } catch (error) {
      const folder = await contents.get(workspace, { content: true }).catch(() => null);
      if (folder?.content?.length === 0) await contents.delete(workspace).catch(() => {});
      throw error;
    }
  }

  const deadline = Date.now() + 30000;
  const timer = window.setInterval(() => {
    const app = window.jupyterapp;
    if (app || Date.now() > deadline) window.clearInterval(timer);
    if (!app) return;

    app.commands.addCommand("notebook-site:new-notebook", {
      label: "New Notebook",
      execute: async () => {
        const target = window.open("about:blank", "_blank");
        if (target) target.opener = null;
        const contents = app.serviceManager.contents;
        try {
          const notebook = navigator.locks
            ? await navigator.locks.request("notebook-create-workspace", () => createWorkspace(contents))
            : await createWorkspace(contents);
          const base = new URL(app.serviceManager.serverSettings.baseUrl, location.origin);
          const url = new URL("notebooks/", base);
          url.searchParams.set("path", notebook.path);
          if (new URLSearchParams(location.search).get("preview") === "exam") {
            url.searchParams.set("preview", "exam");
          }
          if (target && !target.closed) target.location.replace(url);
          else location.assign(url);
        } catch {
          target?.close();
          window.alert("새 노트북을 만들지 못했습니다. 다시 시도해 주세요.");
        }
      },
    });
  }, 100);
})();
