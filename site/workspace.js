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

  function enableTitleEditing(app) {
    const title = document.querySelector("#jp-title h1");
    if (!title) return;

    title.parentElement.onclick = null;
    title.setAttribute("role", "button");
    title.tabIndex = 0;
    title.title = "노트북 이름 바꾸기";

    const input = document.createElement("input");
    input.type = "text";
    input.className = "notebook-title-input";
    input.setAttribute("aria-label", "노트북 이름");
    input.title = "Enter로 저장 · Esc로 취소";
    input.hidden = true;
    title.after(input);

    const toolbar = title.closest("#jp-top-bar");
    if (toolbar) {
      new ResizeObserver(() => {
        const height = Math.ceil(toolbar.getBoundingClientRect().height);
        document.documentElement.style.setProperty("--notebook-topbar-height", height + "px");
      }).observe(toolbar);
    }

    let context;
    function stopEditing(restoreFocus) {
      context = undefined;
      title.hidden = false;
      input.hidden = true;
      if (restoreFocus) title.focus();
    }

    function startEditing() {
      const current = app.shell.currentWidget?.context;
      if (!current?.path.endsWith(".ipynb")) return;
      context = current;
      input.value = context.path.split("/").pop().slice(0, -6);
      input.setCustomValidity("");
      input.hidden = false;
      title.hidden = true;
      input.select();
    }

    async function showHeader() {
      const header = "application:toggle-top";
      if (app.commands.hasCommand(header) && !app.commands.isToggled(header)) {
        await app.commands.execute(header);
      }
    }

    app.commands.addCommand("notebook-site:edit-title", {
      execute: async () => {
        await showHeader();
        startEditing();
      },
    });

    // The saved header preference is applied during startup, before the first paint.
    window.requestAnimationFrame(() => void showHeader());

    title.addEventListener("click", startEditing);
    title.addEventListener("keydown", event => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      event.stopPropagation();
      startEditing();
    });
    input.addEventListener("input", () => input.setCustomValidity(""));
    input.addEventListener("blur", () => {
      if (context && !input.readOnly) stopEditing(false);
    });
    input.addEventListener("keydown", async event => {
      if (event.isComposing || (event.key !== "Enter" && event.key !== "Escape")) return;
      event.preventDefault();
      event.stopPropagation();
      if (input.readOnly) return;
      if (event.key === "Escape") {
        stopEditing(true);
        return;
      }

      const notebook = context;
      const oldPath = notebook.path;
      const stem = input.value.trim().replace(/\.ipynb$/i, "").trim();
      if (!stem || /[<>:"/\\|?*\x00-\x1f]/.test(stem)) {
        input.setCustomValidity("이름을 입력해 주세요. 파일 이름에 사용할 수 없는 특수문자는 빼 주세요.");
        input.reportValidity();
        return;
      }

      const name = stem + ".ipynb";
      const parts = oldPath.split("/");
      if (parts.pop() === name) {
        stopEditing(true);
        return;
      }

      input.readOnly = true;
      try {
        const rename = async () => {
          const folder = await app.serviceManager.contents.get(parts.join("/"), { content: true });
          if (folder.content.some(file => file.name === name)) return "이 폴더에 같은 이름의 파일이 있습니다.";
          return app.commands.execute("notebook-site:rename-with-pc-backup", { path: oldPath, name });
        };
        const problem = navigator.locks
          ? await navigator.locks.request("notebook-rename", rename)
          : await rename();
        if (problem) {
          input.setCustomValidity(problem);
        } else {
          title.textContent = stem;
          const url = new URL(location.href);
          url.searchParams.set("path", notebook.path);
          history.replaceState(history.state, "", url);
          stopEditing(true);
        }
      } catch {
        input.setCustomValidity("노트북 이름을 바꾸지 못했습니다. 다시 시도해 주세요.");
      } finally {
        input.readOnly = false;
        if (!input.hidden) {
          input.focus();
          input.reportValidity();
        }
      }
    });
  }

  function enablePresentation(app) {
    const command = "notebook-site:presentation";
    const root = document.documentElement;
    const exit = document.createElement("button");
    exit.id = "notebook-presentation-exit";
    exit.type = "button";
    exit.textContent = "발표 종료";
    exit.hidden = true;
    document.body.append(exit);

    let notebook;
    let lastCodeIndex;
    let restoreTools;

    function revealActiveCell(content) {
      content.activate();
      if (content.activeCell) void content.scrollToCell(content.activeCell).catch(() => {});
    }

    function showCodeCell(reveal = false) {
      if (!notebook) return;
      const isCode = cell => cell?.model.type === "code";
      if (!isCode(notebook.activeCell)) {
        const index = notebook.activeCellIndex;
        const next = notebook.widgets.findIndex((cell, i) => i > index && isCode(cell));
        const previous = notebook.widgets.findLastIndex((cell, i) => i < index && isCode(cell));
        const forward = index >= lastCodeIndex;
        const target = next >= 0 && (forward || previous < 0) ? next : previous;
        if (target < 0) return;
        notebook.activeCellIndex = target;
        reveal = true;
      }
      lastCodeIndex = notebook.activeCellIndex;
      if (reveal) revealActiveCell(notebook);
    }

    function onActiveCellChanged() {
      window.requestAnimationFrame(() => showCodeCell());
    }

    function stopPresentation(restoreFocus) {
      if (!notebook) return;
      const previous = notebook;
      notebook = undefined;
      previous.activeCellChanged.disconnect(onActiveCellChanged);
      root.removeAttribute("data-notebook-presentation");
      exit.hidden = true;
      restoreTools();
      if (restoreFocus) window.requestAnimationFrame(() => {
        if (!notebook && previous === app.shell.currentWidget?.content) revealActiveCell(previous);
      });
    }

    exit.addEventListener("click", () => stopPresentation(true));
    app.commands.addCommand(command, {
      label: "발표 화면",
      isVisible: () => Boolean(app.shell.currentWidget?.context?.path.endsWith(".ipynb")),
      execute: () => {
        const panel = app.shell.currentWidget;
        const current = panel?.content;
        if (notebook || !current?.activeCellChanged) return;
        notebook = current;
        lastCodeIndex = notebook.activeCellIndex;
        notebook.activeCellChanged.connect(onActiveCellChanged);
        const showHeader = app.commands.isToggled("application:toggle-top");
        const tools = [app.shell.menu, panel.toolbar].filter(widget => !widget.isHidden);
        if (showHeader) app.shell.collapseTop();
        tools.forEach(widget => widget.hide());
        restoreTools = () => {
          if (showHeader) app.shell.expandTop();
          tools.forEach(widget => {
            if (!widget.isDisposed) widget.show();
          });
        };

        root.setAttribute("data-notebook-presentation", "");
        exit.hidden = false;
        window.requestAnimationFrame(() => {
          if (notebook === current) showCodeCell(true);
        });
      },
    });

    app.shell.currentChanged.connect(() => {
      if (notebook && notebook !== app.shell.currentWidget?.content) stopPresentation(false);
      app.commands.notifyCommandChanged(command);
    });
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
    void app.restored.then(() => {
      enableTitleEditing(app);
      if (document.body.dataset.notebook === "notebooks") enablePresentation(app);
    });
  }, 100);
})();
