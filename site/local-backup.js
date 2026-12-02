(() => {
  const supported = typeof window.showDirectoryPicker === "function";
  const bar = document.createElement("div");
  bar.id = "notebook-backup";
  bar.hidden = true;

  const action = document.createElement("button");
  action.type = "button";
  action.textContent = supported ? "내 PC 폴더 연결" : "내 PC에 저장";

  const status = document.createElement("span");
  status.setAttribute("role", "status");
  bar.append(action, status);
  document.body.append(bar);

  let app;
  let context;
  let folder;

  const filesRail = document.createElement("div");
  filesRail.id = "notebook-files-rail";
  filesRail.hidden = true;
  const filesToggle = document.createElement("button");
  filesToggle.type = "button";
  filesToggle.textContent = "파일";
  filesToggle.setAttribute("aria-controls", "notebook-files");
  filesToggle.setAttribute("aria-expanded", "false");
  filesRail.append(filesToggle);

  const filesPanel = document.createElement("aside");
  filesPanel.id = "notebook-files";
  filesPanel.hidden = true;
  filesPanel.setAttribute("aria-label", "노트북 파일");
  filesPanel.innerHTML = `
    <header>
      <h2>파일</h2>
      <button type="button" aria-label="파일 패널 닫기">×</button>
    </header>
    <div class="notebook-file-drop">
      <p>파일을 여기로 끌어다 놓으세요.</p>
      <button type="button">내 PC에서 파일 추가</button>
      <input type="file" multiple hidden>
    </div>
    <p class="notebook-file-status" role="status" hidden></p>
    <ul aria-label="노트북 폴더 파일 목록"></ul>
    <button type="button" id="notebook-copy-path" hidden>경로 복사</button>
  `;
  const closeFiles = filesPanel.querySelector("header button");
  const addFiles = filesPanel.querySelector(".notebook-file-drop button");
  const input = filesPanel.querySelector("input");
  const fileStatus = filesPanel.querySelector(".notebook-file-status");
  const fileList = filesPanel.querySelector("ul");
  const copyPath = filesPanel.querySelector("#notebook-copy-path");
  document.body.append(filesRail, filesPanel);

  function notebookFolder(documentContext) {
    return documentContext.path.split("/").slice(0, -1).join("/");
  }

  function fileMessage(message) {
    fileStatus.textContent = message;
    fileStatus.hidden = !message;
  }

  let pathTarget;

  function hidePathMenu(restoreFocus = false) {
    if (restoreFocus) pathTarget?.focus({ preventScroll: true });
    pathTarget = undefined;
    copyPath.hidden = true;
  }

  function openPathMenu(event) {
    const target = event.target.closest("button[data-path]");
    if (!target) return;
    event.preventDefault();
    event.stopPropagation();
    pathTarget = target;
    copyPath.hidden = false;
    const rect = target.getBoundingClientRect();
    const x = event.type === "contextmenu" ? event.clientX || rect.left : rect.left;
    const y = event.type === "contextmenu" ? event.clientY || rect.bottom : rect.bottom;
    copyPath.style.left = Math.max(0, Math.min(x, window.innerWidth - copyPath.offsetWidth - 4)) + "px";
    copyPath.style.top = Math.max(0, Math.min(y, window.innerHeight - copyPath.offsetHeight - 4)) + "px";
    copyPath.focus({ preventScroll: true });
  }

  fileList.addEventListener("contextmenu", openPathMenu);
  fileList.addEventListener("click", openPathMenu);
  document.addEventListener("pointerdown", event => {
    if (!copyPath.contains(event.target)) hidePathMenu();
  });
  filesPanel.addEventListener("scroll", () => hidePathMenu());

  copyPath.addEventListener("click", async () => {
    const name = pathTarget?.dataset.path;
    if (!name) return;
    hidePathMenu(true);
    fileMessage("");
    try {
      await navigator.clipboard.writeText(name);
      fileMessage("경로를 복사했습니다.");
    } catch {
      fileMessage("이 경로를 직접 복사하세요. " + name);
    }
  });

  async function listFiles() {
    const documentContext = context;
    if (filesPanel.hidden || !documentContext) return;
    const folderPath = notebookFolder(documentContext);
    try {
      const folderModel = await app.serviceManager.contents.get(folderPath, { content: true });
      if (context !== documentContext || notebookFolder(context) !== folderPath) return;
      const entries = folderModel.content.map(file => {
        const item = document.createElement("li");
        item.textContent = file.name + (file.type === "directory" ? "/" : "");
        item.title = item.textContent;
        if (file.type === "notebook" && file.path !== documentContext.path) {
          const link = document.createElement("a");
          const url = new URL(location.href);
          url.searchParams.set("path", file.path);
          url.hash = "";
          link.href = url;
          link.target = "_blank";
          link.rel = "noopener";
          link.textContent = file.name;
          link.addEventListener("click", event => {
            if (event.detail > 1) event.preventDefault();
          });
          item.replaceChildren(link);
        } else if (file.type === "file") {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "notebook-data-file";
          button.dataset.path = file.name;
          button.textContent = file.name;
          item.title = file.name + " · 오른쪽 클릭으로 경로 복사";
          item.replaceChildren(button);
        }
        return item;
      });
      hidePathMenu();
      fileList.replaceChildren(...entries);
    } catch {
      fileMessage("파일 목록을 불러오지 못했습니다.");
    }
  }

  function readFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(",", 2)[1] ?? "");
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }

  async function importFiles(selected, folderPath) {
    const contents = app.serviceManager.contents;
    const folderModel = await contents.get(folderPath, { content: true });
    const used = new Set(folderModel.content.map(entry => entry.name));
    const renamed = [];
    const failed = [];
    for (const file of selected) {
      let name = file.name;
      const dot = name.lastIndexOf(".");
      const stem = dot > 0 ? name.slice(0, dot) : name;
      const extension = dot > 0 ? name.slice(dot) : "";
      for (let i = 2; used.has(name); i += 1) {
        name = stem + " (" + i + ")" + extension;
      }
      try {
        const notebook = extension.toLowerCase() === ".ipynb";
        await contents.save(folderPath ? folderPath + "/" + name : name, {
          name,
          type: notebook ? "notebook" : "file",
          format: notebook ? "json" : "base64",
          content: notebook ? JSON.parse(await file.text()) : await readFile(file),
        });
        used.add(name);
        if (name !== file.name) renamed.push(name);
      } catch {
        failed.push(file.name);
      }
    }
    const added = selected.length - failed.length;
    fileMessage([
      added ? added + "개 파일 추가됨" : "",
      renamed.length ? "같은 이름이 있어 " + renamed.join(", ") + "(으)로 추가했습니다." : "",
      failed.length ? "추가하지 못한 파일: " + failed.join(", ") : "",
    ].filter(Boolean).join(" · "));
  }

  function showFilePanel(open) {
    if (filesPanel.hidden === !open) return;
    if (!open) hidePathMenu();
    filesPanel.hidden = !open;
    filesToggle.setAttribute("aria-expanded", String(open));
    if (open) void listFiles();
  }

  filesToggle.addEventListener("click", () => showFilePanel(filesPanel.hidden));
  closeFiles.addEventListener("click", () => {
    showFilePanel(false);
    filesToggle.focus();
  });
  filesPanel.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      event.stopPropagation();
      if (copyPath.hidden) closeFiles.click();
      else hidePathMenu(true);
    }
  });

  async function uploadFiles(files) {
    const selected = Array.from(files);
    if (!selected.length || !context || addFiles.disabled) return;
    const folderPath = notebookFolder(context);
    addFiles.disabled = true;
    fileMessage("파일을 추가하는 중…");
    try {
      if (navigator.locks) {
        await navigator.locks.request("notebook-file-upload:" + folderPath,
          () => importFiles(selected, folderPath));
      } else {
        await importFiles(selected, folderPath);
      }
      await listFiles();
    } catch {
      fileMessage("파일을 추가하지 못했습니다.");
    } finally {
      addFiles.disabled = false;
    }
  }

  addFiles.addEventListener("click", () => input.click());
  input.addEventListener("change", () => {
    void uploadFiles(input.files);
    input.value = "";
  });

  function isFileDrag(event) {
    return !!context && event.dataTransfer?.types.includes("Files");
  }

  window.addEventListener("dragover", event => {
    if (!isFileDrag(event) || event.defaultPrevented) return;
    event.preventDefault();
    const overRail = filesRail.contains(event.target);
    if (overRail) showFilePanel(true);
    const canDrop = (overRail || filesPanel.contains(event.target)) && !addFiles.disabled;
    event.dataTransfer.dropEffect = canDrop ? "copy" : "none";
    filesPanel.toggleAttribute("data-dragging", canDrop);
  });

  window.addEventListener("dragleave", event => {
    if (!event.relatedTarget || !filesPanel.contains(event.relatedTarget)) {
      filesPanel.removeAttribute("data-dragging");
    }
  });

  window.addEventListener("drop", event => {
    if (!isFileDrag(event) || event.defaultPrevented) return;
    event.preventDefault();
    filesPanel.removeAttribute("data-dragging");
    if (filesPanel.contains(event.target) || filesRail.contains(event.target)) {
      showFilePanel(true);
      void uploadFiles(event.dataTransfer.files);
    }
  });

  const database = supported ? new Promise((resolve, reject) => {
    const request = indexedDB.open("Python Notebook Backup", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("locations");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }) : null;
  database?.catch(() => {});

  async function storage(key, value, previousKey) {
    const db = await database;
    return new Promise((resolve, reject) => {
      const writing = value !== undefined;
      const tx = db.transaction("locations", writing ? "readwrite" : "readonly");
      const store = tx.objectStore("locations");
      const request = writing ? store.put(value, key) : store.get(key);
      if (previousKey) store.delete(previousKey);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  }

  function show(message) {
    status.textContent = message;
  }

  function saved(directory, file, time) {
    const clock = new Date(time).toLocaleTimeString("ko-KR", {
      hour: "2-digit", minute: "2-digit", hour12: false,
    });
    show(directory.name + " 폴더 · " + file.name + " · " + clock + " 저장");
  }

  // Record the handle we create, so pre-existing files in the chosen folder are untouched.
  async function newBackup(directory, filename) {
    const stem = filename.slice(0, -6);
    for (let i = 1; ; i += 1) {
      const name = i === 1 ? filename : stem + " (" + i + ").ipynb";
      try {
        await directory.getFileHandle(name);
      } catch (error) {
        if (error.name === "NotFoundError") return directory.getFileHandle(name, { create: true });
        if (error.name !== "TypeMismatchError") throw error;
      }
    }
  }

  async function backup(documentContext) {
    if (!supported || documentContext !== context || !documentContext.path.endsWith(".ipynb")) return;
    const path = documentContext.path;
    const key = "notebook:" + path;
    const current = () => context === documentContext && context.path === path;
    try {
      // Serialize file allocation and writes across tabs on this site.
      await navigator.locks.request("notebook-local-backup", async () => {
        const directory = await storage("folder");
        if (!directory || !current()) return;
        folder = directory;
        if (await directory.queryPermission({ mode: "readwrite" }) !== "granted") {
          if (current()) show(directory.name + " 폴더의 쓰기 권한이 필요합니다.");
          return;
        }
        const model = await app.serviceManager.contents.get(path, { content: true });
        if (model.type !== "notebook" || !model.content || !current()) return;
        let record = await storage(key);
        if (!record || !(await directory.isSameEntry(record.directory))) {
          const file = await newBackup(directory, path.split("/").at(-1));
          record = { directory, file };
          await storage(key, record);
        }
        try {
          await record.file.getFile();
        } catch (error) {
          if (error.name !== "NotFoundError") throw error;
          record.file = await newBackup(directory, path.split("/").at(-1));
          await storage(key, record);
        }
        const stream = await record.file.createWritable();
        try {
          await stream.write(JSON.stringify(model.content, null, 1) + "\n");
          await stream.close();
        } catch (error) {
          await stream.abort().catch(() => {});
          throw error;
        }
        record.time = Date.now();
        await storage(key, record);
        if (current()) saved(directory, record.file, record.time);
      });
    } catch {
      if (current()) show("PC 사본 저장에 실패했습니다. 브라우저에 저장된 파일은 File → Download로 받을 수 있습니다.");
    }
  }

  async function renameNotebook(notebook, name) {
    const dirty = notebook.model.dirty;
    const rename = async () => {
      if (dirty) await notebook.save();
      await notebook.rename(name);
    };
    if (!supported) return rename();

    const oldPath = notebook.path;
    const parts = oldPath.split("/");
    const oldName = parts.pop();
    const newPath = [...parts, name].join("/");
    const oldKey = "notebook:" + oldPath;
    const newKey = "notebook:" + newPath;
    let renamedBackup = false;

    const problem = await navigator.locks.request("notebook-local-backup", async () => {
      const directory = await storage("folder");
      const record = directory && await storage(oldKey);
      if (!record || !(await directory.isSameEntry(record.directory))) return rename();
      const file = record.file;

      if (await directory.queryPermission({ mode: "readwrite" }) !== "granted") {
        return "연결한 PC 폴더에 쓰기 권한이 필요합니다.";
      }
      try {
        await file.getFile();
      } catch (error) {
        if (error.name === "NotFoundError") return rename();
        throw error;
      }

      const pcName = file.name;
      if (pcName !== name) {
        try {
          await directory.getFileHandle(name);
          return "연결한 PC 폴더에 같은 이름의 파일이 있습니다.";
        } catch (error) {
          if (error.name === "TypeMismatchError") return "연결한 PC 폴더에 같은 이름의 항목이 있습니다.";
          if (error.name !== "NotFoundError") throw error;
        }
        if (typeof file.move !== "function") return "이 브라우저에서는 PC 사본의 이름을 바꿀 수 없습니다.";
      }

      await rename();
      try {
        if (pcName !== name) await file.move(name);
        await storage(newKey, record, oldKey);
        renamedBackup = true;
      } catch {
        if (file.name !== pcName) await file.move(pcName);
        await notebook.rename(oldName);
        return "PC 사본의 이름을 바꾸지 못했습니다. 노트북 이름을 유지했습니다.";
      }
    });

    if (renamedBackup) {
      void restoreStatus();
      if (dirty) void backup(notebook);
    }
    return problem;
  }

  function onSave(sender, state) {
    if (state === "completed") void backup(sender);
  }

  async function restoreStatus() {
    const documentContext = context;
    const path = documentContext?.path;
    const directory = folder;
    if (!documentContext) return;
    if (!supported) {
      show("브라우저에 자동 저장 · 이 브라우저는 PC 폴더 연결을 지원하지 않습니다.");
      return;
    }
    if (!directory) {
      show("브라우저에 자동 저장");
      return;
    }
    const current = () => context === documentContext && context.path === path && folder === directory;
    try {
      const permission = await directory.queryPermission({ mode: "readwrite" });
      const record = await storage("notebook:" + path);
      const sameFolder = record && await directory.isSameEntry(record.directory);
      if (!current()) return;
      if (permission !== "granted") {
        show(directory.name + " 폴더의 쓰기 권한이 필요합니다.");
        return;
      }
      if (sameFolder && record.time) {
        try {
          await record.file.getFile();
          if (current()) saved(directory, record.file, record.time);
          return;
        } catch (error) {
          if (error.name !== "NotFoundError") throw error;
        }
      }
      if (current()) show(directory.name + " 폴더 · 다음 저장부터 PC에 사본 저장");
    } catch {
      if (current()) show("내 PC 폴더를 다시 연결하세요.");
    }
  }

  function downloadNotebook(documentContext) {
    const notebook = documentContext.model.toJSON();
    const file = new Blob([JSON.stringify(notebook, null, 1) + "\n"], { type: "application/json" });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = documentContext.path.split("/").at(-1);
    document.body.append(link);
    try {
      link.click();
    } finally {
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    }
  }

  async function saveToPC() {
    const documentContext = context;
    if (!documentContext || action.disabled) return;
    action.disabled = true;
    try {
      if (supported) {
        const selected = await window.showDirectoryPicker({ id: "python-notebook-backup", mode: "readwrite" });
        await navigator.locks.request("notebook-local-backup", () => storage("folder", selected));
        folder = selected;
        await documentContext.save();
      } else {
        downloadNotebook(documentContext);
      }
    } catch (error) {
      if (error.name !== "AbortError") {
        show(supported ? "PC 사본을 저장할 폴더를 선택할 수 없습니다." : "내 PC에 저장하지 못했습니다.");
      }
    } finally {
      action.disabled = false;
    }
  }

  function bindNotebook() {
    const next = app.shell.currentWidget?.context;
    if (context === next) return;
    context?.saveState.disconnect(onSave);
    context?.pathChanged.disconnect(restoreStatus);
    context?.pathChanged.disconnect(listFiles);
    context = next?.path.endsWith(".ipynb") ? next : undefined;
    bar.hidden = !context;
    filesRail.hidden = !context;
    if (!context) showFilePanel(false);
    const documentContext = context;
    action.disabled = !!documentContext && !documentContext.isReady;
    if (action.disabled) {
      documentContext.ready.then(() => {
        if (context === documentContext) action.disabled = false;
      }).catch(() => {});
    }
    context?.saveState.connect(onSave);
    context?.pathChanged.connect(restoreStatus);
    context?.pathChanged.connect(listFiles);
    void listFiles();
    void restoreStatus();
  }

  action.addEventListener("click", saveToPC);

  const deadline = Date.now() + 30000;
  const timer = window.setInterval(async () => {
    app = window.jupyterapp;
    if (app || Date.now() > deadline) window.clearInterval(timer);
    if (!app) return;
    app.commands.addCommand("notebook-site:rename-with-pc-backup", {
      execute: ({ path, name }) => {
        const notebook = app.shell.currentWidget?.context;
        if (notebook?.path !== path) throw new Error("The active notebook has changed.");
        return renameNotebook(notebook, name);
      },
    });
    await app.restored;
    if (supported) folder = await storage("folder").catch(() => undefined);
    app.shell.currentChanged.connect(bindNotebook);
    bindNotebook();
  }, 100);
})();
