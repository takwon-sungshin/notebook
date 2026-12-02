(() => {
  if (location.origin !== "https://takwon-sungshin.github.io" ||
      new URLSearchParams(location.search).get("preview") === "exam") {
    return;
  }

  const counter = new URL("https://takwon-sungshin.goatcounter.com/count");
  counter.searchParams.set("p", document.currentScript.dataset.page);
  // Count page opens even when classroom PCs share a public IP and browser version.
  counter.searchParams.set("ns", "1");
  fetch(counter, {
    mode: "no-cors",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    cache: "no-store",
    keepalive: true,
  }).catch(() => {});
})();
