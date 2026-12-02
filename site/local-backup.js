(() => {
  const supported = typeof window.showDirectoryPicker === "function";
  const sourceSupported = typeof window.showOpenFilePicker === "function";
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
      <div class="notebook-file-header-actions">
        <button type="button" class="notebook-trash-button">휴지통</button>
        <button type="button" aria-label="파일 패널 닫기">×</button>
      </div>
    </header>
    <section class="notebook-source" aria-label="PC 원본" hidden>
      <button type="button" data-source-choose>PC 원본 연결</button>
      <p data-source-name hidden></p>
    </section>
    <div class="notebook-file-drop">
      <p>파일을 여기로 끌어다 놓으세요.</p>
      <button type="button">내 PC에서 파일 추가</button>
      <input type="file" multiple hidden>
    </div>
    <p class="notebook-file-status" role="status" hidden></p>
    <ul aria-label="노트북 폴더 파일 목록"></ul>
    <div id="notebook-file-menu" hidden>
      <button type="button" id="notebook-copy-path">경로 복사</button>
      <button type="button" id="notebook-rename-file">이름 바꾸기</button>
      <button type="button" id="notebook-delete-file">삭제</button>
    </div>
  `;
  const closeFiles = filesPanel.querySelector('[aria-label="파일 패널 닫기"]');
  const trashButton = filesPanel.querySelector(".notebook-trash-button");
  const sourcePanel = filesPanel.querySelector(".notebook-source");
  const chooseSource = sourcePanel.querySelector("[data-source-choose]");
  const sourceName = sourcePanel.querySelector("[data-source-name]");
  sourcePanel.hidden = !sourceSupported;
  const addFiles = filesPanel.querySelector(".notebook-file-drop button");
  const input = filesPanel.querySelector("input");
  const fileStatus = filesPanel.querySelector(".notebook-file-status");
  const fileList = filesPanel.querySelector("ul");
  const fileMenu = filesPanel.querySelector("#notebook-file-menu");
  const copyPath = fileMenu.querySelector("#notebook-copy-path");
  const renameFile = fileMenu.querySelector("#notebook-rename-file");
  const deleteFile = fileMenu.querySelector("#notebook-delete-file");
  document.body.append(filesRail, filesPanel);

  function notebookFolder(documentContext) {
    return documentContext.path.split("/").slice(0, -1).join("/");
  }

  function fileMessage(message) {
    fileStatus.textContent = message;
    fileStatus.hidden = !message;
  }

  let fileTarget;
  let notebookLock;

  function notebookLockName(path) {
    return "notebook-site:open:" + path;
  }

  function trackOpenNotebook() {
    notebookLock?.controller.abort();
    notebookLock = undefined;
    if (!context || !navigator.locks) return;
    const controller = new AbortController();
    const { signal } = controller;
    const done = navigator.locks.request(notebookLockName(context.path), { mode: "shared", signal }, () => {
      if (signal.aborted) return;
      return new Promise(resolve => signal.addEventListener("abort", resolve, { once: true }));
    }).catch(() => {});
    notebookLock = { controller, done };
  }

  function hideFileMenu(restoreFocus = false) {
    if (restoreFocus && fileTarget) {
      (fileTarget.querySelector("a, button") ?? fileTarget).focus({ preventScroll: true });
    }
    fileTarget = undefined;
    fileMenu.hidden = true;
  }

  function openFileMenu(event) {
    const target = event.target.closest("li[data-path]");
    if (!target || (event.type === "click" && !event.target.closest(".notebook-data-file"))) return;
    event.preventDefault();
    event.stopPropagation();
    fileTarget = target;
    copyPath.hidden = target.dataset.type !== "file";
    renameFile.hidden = target.dataset.path !== context?.path
      || !app.commands.hasCommand("notebook-site:edit-title");
    fileMenu.hidden = false;
    const rect = target.getBoundingClientRect();
    const x = event.type === "contextmenu" ? event.clientX || rect.left : rect.left;
    const y = event.type === "contextmenu" ? event.clientY || rect.bottom : rect.bottom;
    fileMenu.style.left = Math.max(0, Math.min(x, window.innerWidth - fileMenu.offsetWidth - 4)) + "px";
    fileMenu.style.top = Math.max(0, Math.min(y, window.innerHeight - fileMenu.offsetHeight - 4)) + "px";
    fileMenu.querySelector("button:not([hidden])").focus({ preventScroll: true });
  }

  fileList.addEventListener("contextmenu", openFileMenu);
  fileList.addEventListener("click", openFileMenu);
  document.addEventListener("pointerdown", event => {
    if (!fileMenu.contains(event.target)) hideFileMenu();
  });
  filesPanel.addEventListener("scroll", () => hideFileMenu());

  copyPath.addEventListener("click", async () => {
    const name = fileTarget?.dataset.name;
    if (!name) return;
    hideFileMenu(true);
    fileMessage("");
    try {
      await navigator.clipboard.writeText(name);
      fileMessage("경로를 복사했습니다.");
    } catch {
      fileMessage("이 경로를 직접 복사하세요. " + name);
    }
  });

  renameFile.addEventListener("click", async () => {
    showFilePanel(false);
    try {
      await app.commands.execute("notebook-site:edit-title");
    } catch {
      fileMessage("이름 입력란을 열지 못했습니다.");
    }
  });

  trashButton.addEventListener("click", () => void window.notebookTrash.open(app, listFiles));

  deleteFile.addEventListener("click", async () => {
    if (!fileTarget) return;
    const { path, name, type } = fileTarget.dataset;
    hideFileMenu(true);
    const activeNotebook = context?.path === path ? app.shell.currentWidget : null;
    const confirmMessage = "“" + name + "” 파일을 휴지통으로 옮길까요?"
      + (activeNotebook ? "\n이 탭은 파일 목록으로 돌아갑니다." : "");
    if (!window.confirm(confirmMessage)) return;

    const base = new URL(app.serviceManager.serverSettings.baseUrl, location.origin);
    const remove = async () => {
      const draft = activeNotebook?.context.isReady ? activeNotebook.context.model.toJSON() : undefined;
      await window.notebookTrash.move(app, path, async apiPath => {
        const deleteDocument = () => app.commands.execute("docmanager:delete-file", { path: apiPath });
        if (type === "notebook" && supported && navigator.locks) {
          await navigator.locks.request("notebook-local-backup", async () => {
            const key = "notebook:" + path;
            const record = await storage(key).catch(() => undefined);
            if (record) await storage(key, null);
            try {
              await deleteDocument();
            } catch (error) {
              if (record) await storage(key, record);
              throw error;
            }
          });
        } else {
          await deleteDocument();
        }
      }, draft);
      if (activeNotebook) {
        if (!activeNotebook.isDisposed) activeNotebook.dispose();
        const tree = new URL("tree/", base);
        if (new URL(location.href).searchParams.get("preview") === "exam") {
          tree.searchParams.set("preview", "exam");
        }
        location.assign(tree);
      } else {
        await listFiles();
        fileMessage("휴지통으로 옮겼습니다.");
      }
    };

    fileMessage("");
    try {
      if (activeNotebook && notebookLock) {
        notebookLock.controller.abort();
        await notebookLock.done;
      }
      if (type === "notebook" && navigator.locks) {
        await navigator.locks.request(notebookLockName(path), { ifAvailable: true }, async lock => {
          if (!lock) {
            fileMessage("다른 탭에 열려 있는 노트북입니다. 그 탭을 닫은 뒤 다시 삭제하세요.");
            return;
          }
          await remove();
        });
      } else {
        await remove();
      }
    } catch (error) {
      fileMessage(error.message || "휴지통으로 옮기지 못했습니다.");
    } finally {
      if (activeNotebook && !activeNotebook.isDisposed) trackOpenNotebook();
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
        if (file.type !== "directory") {
          item.dataset.path = file.path;
          item.dataset.name = file.name;
          item.dataset.type = file.type;
        }
        if (file.type === "notebook" && file.path === documentContext.path) {
          item.tabIndex = 0;
        }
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
          button.textContent = file.name;
          item.title = file.name + " · 오른쪽 클릭으로 파일 메뉴 열기";
          item.replaceChildren(button);
        }
        return item;
      });
      hideFileMenu();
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
    if (!open) hideFileMenu();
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
      if (fileMenu.hidden) closeFiles.click();
      else hideFileMenu(true);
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

  const database = (supported || sourceSupported) ? new Promise((resolve, reject) => {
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
      let request;
      if (value === null) request = store.delete(key);
      else if (writing) request = store.put(value, key);
      else request = store.get(key);
      if (previousKey) store.delete(previousKey);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  }

  const reloadSourceCommand = "notebook-site:reload-pc-source";
  let sourceLink;
  let sourceBusy = false;

  function sourceKey(path) {
    return "source:" + path;
  }

  function updateSourceControls() {
    chooseSource.disabled = sourceBusy || !context?.isReady;
    chooseSource.textContent = sourceLink ? "원본 변경" : "PC 원본 연결";
    sourceName.hidden = !sourceLink;
    sourceName.textContent = sourceLink?.file.name ?? "";
    app.commands.notifyCommandChanged(reloadSourceCommand);
  }

  async function restoreSource() {
    if (!sourceSupported) return;
    const notebook = context;
    const path = notebook?.path;
    sourceLink = undefined;
    updateSourceControls();
    if (!notebook) return;
    try {
      await notebook.ready;
      const record = await storage(sourceKey(path));
      if (context !== notebook || context.path !== path) return;
      if (record && record.created === notebook.contentsModel?.created) sourceLink = record;
      updateSourceControls();
    } catch {
      updateSourceControls();
    }
  }

  function writtenCells(notebook) {
    const cells = notebook.cells.map(cell => [
      cell.cell_type,
      Array.isArray(cell.source) ? cell.source.join("") : cell.source,
      cell.attachments ?? null,
    ]);
    // Running the last cell can append an empty code cell.
    while (cells.length) {
      const [type, text, attachments] = cells.at(-1);
      if (type !== "code" || text?.trim() || attachments) break;
      cells.pop();
    }
    return cells;
  }

  async function digest(text) {
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
  }

  function sourceMessage(message) {
    fileMessage(message);
    if (filesPanel.hidden && message) show(message);
  }

  async function readSource(connect) {
    const notebook = context;
    if (sourceBusy || !notebook?.isReady || (!connect && !sourceLink)) return;

    const path = notebook.path;
    const active = () => context === notebook && !notebook.isDisposed && notebook.path === path;
    const previousLink = connect ? undefined : sourceLink;
    sourceBusy = true;
    updateSourceControls();
    sourceMessage("");
    try {
      let handle = previousLink?.file;
      if (connect) {
        [handle] = await window.showOpenFilePicker({
          id: "python-notebook-source",
          types: [{ description: "Jupyter 노트북", accept: { "application/json": [".ipynb"] } }],
          excludeAcceptAllOption: true,
        });
        const backupRecord = supported && await storage("notebook:" + path);
        if (backupRecord && await handle.isSameEntry(backupRecord.file)) {
          sourceMessage("이 파일은 웹 자동저장 사본입니다. PC에서 편집하는 원본을 선택하세요.");
          return;
        }
      } else if (await handle.requestPermission({ mode: "read" }) !== "granted") {
        sourceMessage("PC 원본을 읽으려면 브라우저에서 접근을 허용하세요.");
        return;
      }

      const text = await (await handle.getFile()).text();
      let imported;
      try {
        imported = JSON.parse(text);
      } catch {
        sourceMessage("올바른 .ipynb 파일을 읽지 못했습니다.");
        return;
      }
      function validCell(cell) {
        if (!["code", "markdown", "raw"].includes(cell?.cell_type)) return false;
        return typeof cell.source === "string" ||
          (Array.isArray(cell.source) && cell.source.every(line => typeof line === "string"));
      }
      if (imported?.nbformat !== 4 || !Array.isArray(imported.cells) || !imported.cells.every(validCell)) {
        sourceMessage("올바른 .ipynb 파일을 읽지 못했습니다.");
        return;
      }
      const incoming = JSON.stringify(writtenCells(imported));
      const sourceHash = await digest(text);
      if (!active()) return;

      const current = notebook.model.toJSON();
      const currentCells = writtenCells(current);
      const currentCode = JSON.stringify(currentCells);
      const browserHash = await digest(currentCode);
      if (!active()) return;
      if (currentCode !== JSON.stringify(writtenCells(notebook.model.toJSON()))) {
        sourceMessage("웹 노트북에 편집이 진행 중입니다. 작업을 마친 뒤 다시 불러오세요.");
        return;
      }
      if (previousLink?.sourceHash === sourceHash && previousLink.browserHash === browserHash) {
        sourceMessage("이미 최신 버전입니다.");
        return;
      }

      const hasEdits = previousLink
        ? previousLink.browserHash !== browserHash
        : currentCells.some(([, value, attachments]) => value?.trim() || attachments);
      if (hasEdits && currentCode !== incoming && !window.confirm(
        "웹 노트북의 코드 또는 메모를 “" + handle.name + "”의 내용으로 바꿀까요?"
      )) return;

      const wasDirty = notebook.model.dirty;
      let loadedCode;
      try {
        notebook.model.fromJSON(imported);
        loadedCode = JSON.stringify(writtenCells(notebook.model.toJSON()));
        await notebook.save();
      } catch (error) {
        if (active()) {
          notebook.model.fromJSON(current);
          notebook.model.dirty = wasDirty;
        }
        throw error;
      }
      const loadedHash = await digest(loadedCode);
      if (!active()) return;
      sourceLink = {
        file: handle,
        created: notebook.contentsModel?.created,
        sourceHash,
        browserHash: loadedHash,
      };
      try {
        await storage(sourceKey(path), sourceLink);
        sourceMessage(connect ? "PC 원본을 연결하고 불러왔습니다." : "PC 원본의 최신 버전을 불러왔습니다.");
      } catch {
        sourceMessage("불러왔습니다. 이 브라우저에 파일 연결을 기억하지 못했습니다.");
      }
    } catch (error) {
      if (error.name === "AbortError") return;
      if (error.name === "NotFoundError") sourceMessage("PC 원본을 찾을 수 없습니다. 원본을 다시 선택하세요.");
      else sourceMessage("PC 원본을 불러오지 못했습니다. 파일을 확인하고 다시 시도하세요.");
    } finally {
      sourceBusy = false;
      updateSourceControls();
    }
  }

  chooseSource.addEventListener("click", () => void readSource(true));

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
    const oldPath = notebook.path;
    const problem = await renameWithBackup(notebook, name);
    if (!problem && sourceSupported && notebook.path !== oldPath) {
      try {
        const record = await storage(sourceKey(oldPath));
        if (record && record.created === notebook.contentsModel?.created) {
          await storage(sourceKey(notebook.path), record, sourceKey(oldPath));
        }
      } catch {
        fileMessage("이름을 바꿨습니다. PC 원본을 다시 연결하세요.");
      }
      await restoreSource();
    }
    return problem;
  }

  async function renameWithBackup(notebook, name) {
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
    context?.pathChanged.disconnect(trackOpenNotebook);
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
    context?.pathChanged.connect(trackOpenNotebook);
    trackOpenNotebook();
    void listFiles();
    void restoreStatus();
    void restoreSource();
  }

  action.addEventListener("click", saveToPC);

  const deadline = Date.now() + 30000;
  const timer = window.setInterval(async () => {
    app = window.jupyterapp;
    if (app || Date.now() > deadline) window.clearInterval(timer);
    if (!app) return;
    app.commands.addCommand(reloadSourceCommand, {
      label: "최신 버전 불러오기",
      isVisible: () => Boolean(sourceLink),
      isEnabled: () => Boolean(sourceLink && context?.isReady && !sourceBusy),
      execute: () => readSource(false),
    });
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
