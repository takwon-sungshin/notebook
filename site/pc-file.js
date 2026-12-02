(() => {
  const deadline = Date.now() + 30000;
  const timer = window.setInterval(() => {
    if (Date.now() > deadline) {
      window.clearInterval(timer);
      return;
    }
    const app = window.jupyterapp;
    if (!app) return;

    const fileBrowser = Array.from(app.shell.widgets("main"))
      .flatMap(widget => Array.from(widget.widgets ?? []))
      .find(widget => widget.id === "filebrowser");
    const uploader = Array.from(fileBrowser?.toolbar.children() ?? [])
      .find(widget => widget.filesUploaded);
    const button = uploader?.node.querySelector("jp-button");
    const label = button?.querySelector(".jp-ToolbarButtonComponent-label");
    if (!label) return;
    window.clearInterval(timer);

    button.setAttribute("aria-label", "내 PC 파일 열기");
    button.title = "내 PC에서 노트북 또는 데이터 파일 선택";
    label.textContent = "내 PC 파일 열기";

    const trashButton = document.createElement("button");
    trashButton.type = "button";
    trashButton.className = "notebook-trash-toolbar";
    trashButton.textContent = "휴지통";
    trashButton.addEventListener("click", () => void window.notebookTrash.open(app, () => fileBrowser.model.refresh()));
    fileBrowser.toolbar.node.append(trashButton);

    const originalDelete = fileBrowser.listing.delete.bind(fileBrowser.listing);
    fileBrowser.listing.delete = async () => {
      const selected = Array.from(fileBrowser.selectedItems());
      if (!selected.length) return;
      if (selected.every(file => file.type === "directory")) return originalDelete();
      if (selected.some(file => file.type === "directory")) {
        window.alert("휴지통에 옮길 파일만 선택해 주세요.");
        return;
      }

      const summary = selected.length === 1 ? "“" + selected[0].name + "” 파일" : "선택한 파일 " + selected.length + "개";
      if (!window.confirm(summary + "을 휴지통으로 옮길까요?")) return;
      const failed = [];
      for (const file of selected) {
        const move = () => window.notebookTrash.move(app, file.path,
          path => app.commands.execute("docmanager:delete-file", { path }));
        try {
          if (file.type === "notebook" && navigator.locks) {
            await navigator.locks.request("notebook-site:open:" + file.path, { ifAvailable: true }, async lock => {
              if (!lock) throw new Error("열려 있는 노트북을 닫고 다시 시도해 주세요.");
              await move();
            });
          } else {
            await move();
          }
        } catch (error) {
          failed.push(file.name + " · " + (error.message || "휴지통으로 옮기지 못했습니다."));
        }
      }
      await fileBrowser.model.refresh();
      if (failed.length) window.alert(failed.join("\n"));
    };

    uploader.filesUploaded.connect((_sender, files) => {
      if (files.length !== 1 || files[0].type !== "notebook") return;
      const base = new URL(app.serviceManager.serverSettings.baseUrl, location.origin);
      const notebook = new URL("notebooks/", base);
      notebook.searchParams.set("path", files[0].path);
      if (new URLSearchParams(location.search).get("preview") === "exam") {
        notebook.searchParams.set("preview", "exam");
      }
      location.assign(notebook);
    });
  }, 100);
})();
