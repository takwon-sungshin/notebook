(() => {
  let database;
  let dialog;

  function openDatabase() {
    if (!database) {
      database = new Promise((resolve, reject) => {
        const request = indexedDB.open("Python Notebook Trash", 1);
        request.onupgradeneeded = () => request.result.createObjectStore("files");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    }
    return database;
  }

  async function trashStore(mode, operation) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("files", mode);
      const request = operation(tx.objectStore("files"));
      tx.oncomplete = () => resolve(request?.result);
      tx.onabort = () => reject(tx.error);
    });
  }

  function apiPath(path) {
    return path.replaceAll("%", "%25");
  }

  function folderOf(path) {
    return path.split("/").slice(0, -1).join("/");
  }

  function changeTrash(operation) {
    return navigator.locks ? navigator.locks.request("notebook-site:trash", operation) : operation();
  }

  function inFolder(path, operation) {
    const lock = "notebook-file-upload:" + folderOf(path);
    return navigator.locks
      ? navigator.locks.request(lock, () => changeTrash(operation))
      : operation();
  }

  async function move(app, path, remove, draft) {
    return inFolder(path, async () => {
      if (!path.includes("/")) {
        const base = new URL(app.serviceManager.serverSettings.baseUrl, location.origin);
        const response = await fetch(new URL("api/contents/all.json", base));
        if (!response.ok) throw new Error("기본 제공 파일인지 확인할 수 없습니다.");
        const index = await response.json();
        if (index.content.some(file => file.path === path)) {
          throw new Error("사이트에서 기본으로 제공하는 파일입니다.");
        }
      }

      const contents = app.serviceManager.contents;
      const file = await contents.get(apiPath(path), { content: true });
      if (file.path !== path || file.type === "directory") {
        throw new Error("휴지통으로 옮길 파일을 찾을 수 없습니다.");
      }
      const key = [Date.now(), path, crypto.randomUUID()];
      const archived = {
        name: file.name,
        type: file.type,
        format: draft ? "json" : file.format,
        content: draft ?? file.content,
      };
      try {
        await trashStore("readwrite", store => store.add(archived, key));
      } catch {
        throw new Error("휴지통에 보관할 수 없습니다. 파일은 삭제되지 않았습니다.");
      }

      try {
        await remove(apiPath(path));
      } catch (error) {
        const original = await contents.get(apiPath(path), { content: false }).catch(() => undefined);
        if (original?.path === path) await trashStore("readwrite", store => store.delete(key)).catch(() => {});
        throw error;
      }
    });
  }

  async function restore(app, key) {
    return inFolder(key[1], async () => {
      const file = await trashStore("readonly", store => store.get(key));
      if (!file) return "";
      const folder = folderOf(key[1]);
      const contents = app.serviceManager.contents;
      let listing;
      try {
        listing = await contents.get(apiPath(folder), { content: true });
      } catch (error) {
        if (error.response?.status !== 404) throw error;
      }
      if (listing && listing.type !== "directory") throw new Error("원래 폴더를 열 수 없습니다.");

      const names = new Set(listing?.content.map(item => item.name));
      const dot = file.name.lastIndexOf(".");
      const stem = dot > 0 ? file.name.slice(0, dot) : file.name;
      const extension = dot > 0 ? file.name.slice(dot) : "";
      let name = file.name;
      for (let i = 1; names.has(name); i += 1) {
        const suffix = i === 1 ? " (복원)" : " (복원 " + i + ")";
        name = stem + suffix + extension;
      }
      const path = folder ? folder + "/" + name : name;
      await contents.save(apiPath(path), { ...file, name });
      await trashStore("readwrite", store => store.delete(key));
      return name;
    });
  }

  async function open(app, refresh) {
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.className = "notebook-trash-dialog";
      dialog.setAttribute("aria-labelledby", "notebook-trash-title");
      dialog.innerHTML = `
        <header>
          <h2 id="notebook-trash-title">휴지통</h2>
          <form method="dialog">
            <button type="button" class="notebook-trash-empty" disabled>비우기</button>
            <button type="submit" autofocus>닫기</button>
          </form>
        </header>
        <p role="status"></p>
        <ul aria-label="휴지통 파일"></ul>
      `;
      document.body.append(dialog);
    }

    const list = dialog.querySelector("ul");
    const status = dialog.querySelector("[role=status]");
    const emptyButton = dialog.querySelector(".notebook-trash-empty");
    let keys = [];
    async function render(message = "") {
      status.textContent = message;
      emptyButton.disabled = true;
      try {
        keys = await trashStore("readonly", store => store.getAllKeys());
        emptyButton.disabled = keys.length === 0;
        const rows = keys.reverse().map(key => {
          const [deleted, path] = key;
          const name = path.split("/").pop();
          const item = document.createElement("li");
          const details = document.createElement("div");
          const label = document.createElement("strong");
          label.textContent = name;
          const location = document.createElement("small");
          location.textContent = (folderOf(path) || "시작 파일 목록") + " · " + new Date(deleted).toLocaleString("ko-KR");
          details.append(label, location);
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = "복원";
          button.setAttribute("aria-label", name + " 복원");
          button.addEventListener("click", async () => {
            button.disabled = true;
            try {
              const restored = await restore(app, key);
              await render(restored ? "“" + restored + "” 파일을 복원했습니다." : "이미 복원된 파일입니다.");
              await refresh();
            } catch {
              status.textContent = "파일을 복원하지 못했습니다. 휴지통에서 다시 시도하세요.";
            } finally {
              button.disabled = false;
            }
          });
          item.append(details, button);
          return item;
        });
        list.replaceChildren(...rows);
        if (!rows.length && !message) status.textContent = "휴지통이 비어 있습니다.";
      } catch {
        status.textContent = "휴지통을 열지 못했습니다.";
      }
    }
    emptyButton.onclick = async () => {
      const files = keys;
      if (!files.length || !window.confirm(
        "휴지통에 표시된 파일 " + files.length + "개를 영구 삭제할까요?\n삭제하면 복원할 수 없습니다."
      )) return;
      emptyButton.disabled = true;
      try {
        await changeTrash(() => trashStore("readwrite", store => {
          for (const key of files) store.delete(key);
        }));
        await render("휴지통 파일을 영구 삭제했습니다.");
      } catch {
        await render("휴지통을 비우지 못했습니다. 다시 시도해 주세요.");
      }
    };

    list.replaceChildren();
    dialog.showModal();
    await render();
  }

  window.notebookTrash = { move, open };
})();
