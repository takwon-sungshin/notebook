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
