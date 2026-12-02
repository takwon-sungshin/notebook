(() => {
  const stateUrl = new URL("exam-mode.json", document.currentScript.src);
  const preview = new URL(window.location.href).searchParams.get("preview") === "exam";
  const storageKey = "notebook-exam-mode:" + stateUrl.pathname;
  const banner = document.createElement("header");
  banner.id = "exam-mode-banner";
  banner.setAttribute("aria-label", "화면 확인 코드");
  banner.hidden = true;
  const code = document.createElement("span");
  banner.append(code);
  document.body.prepend(banner);

  function show(state) {
    const active =
      state?.active === true &&
      typeof state.code === "string" &&
      /^[A-Z0-9]{4,8}$/.test(state.code);
    if (active) {
      code.textContent = (preview ? "예시 코드 " : "확인 코드 ") + state.code;
    }
    document.documentElement.toggleAttribute("data-exam-view", active);
    banner.hidden = !active;
  }

  if (preview) {
    show({ active: true, code: "P7K2" });
    return;
  }

  try {
    show(JSON.parse(localStorage.getItem(storageKey)));
  } catch {
    show(null);
  }

  let latestRequest = 0;
  async function refresh() {
    if (!navigator.onLine || document.hidden) return;
    const request = ++latestRequest;
    const url = new URL(stateUrl);
    url.searchParams.set("t", Date.now());
    try {
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) return;
      const state = await response.json();
      if (request !== latestRequest) return;
      show(state);
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // Keep the last mode visible if the connection drops.
    }
  }

  refresh();
  window.addEventListener("online", refresh);
  document.addEventListener("visibilitychange", refresh);
  window.setInterval(refresh, 30000);
})();
