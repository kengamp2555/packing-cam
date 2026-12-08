// Shopee Coins check-in panel in the popup
(() => {
  const $ = (id) => document.getElementById(id);
  const DEFAULTS = { enabled: true, times: ["08:00", "13:00", "20:00"], notifyAlready: true };
  const ICON = { claimed: "✅", already: "ℹ️", login: "⚠️", notfound: "⚠️", error: "❌" };
  let prev = null; // which views were visible before opening the coins panel

  async function load() {
    const { settings, lastResult, log = [] } = await chrome.storage.local.get(["settings", "lastResult", "log"]);
    const s = { ...DEFAULTS, ...(settings || {}) };
    $("cEnabled").checked = s.enabled;
    $("cNotifyAlready").checked = s.notifyAlready;
    s.times.forEach((t, i) => ($("cT" + i).value = t));
    $("cLast").textContent = lastResult
      ? `${ICON[lastResult.status] || ""} ${lastResult.text}\n(${lastResult.time})`
      : "ยังไม่เคยเช็คอิน";
    $("cLast").style.whiteSpace = "pre-line";
    $("cLog").innerHTML = "";
    log.slice(0, 15).forEach(l => {
      const li = document.createElement("li");
      li.innerHTML = `<span></span><br>`;
      li.querySelector("span").textContent = `${l.time}${l.source === "manual" ? " (กดเอง)" : ""}`;
      li.append(`${ICON[l.status] || ""} ${l.text}`);
      $("cLog").appendChild(li);
    });
  }

  async function save() {
    const times = [0, 1, 2].map(i => $("cT" + i).value || DEFAULTS.times[i]);
    await chrome.storage.local.set({
      settings: { enabled: $("cEnabled").checked, notifyAlready: $("cNotifyAlready").checked, times }
    });
  }

  function open() {
    prev = { status: $("status").hidden, main: $("main").hidden };
    $("status").hidden = true;
    $("main").hidden = true;
    $("coinsPanel").hidden = false;
    load();
  }

  function close() {
    $("coinsPanel").hidden = true;
    if (prev) { $("status").hidden = prev.status; $("main").hidden = prev.main; }
  }

  $("coinsBtn").addEventListener("click", () => ($("coinsPanel").hidden ? open() : close()));
  $("coinsBack").addEventListener("click", close);
  ["cEnabled", "cNotifyAlready", "cT0", "cT1", "cT2"].forEach(id => $(id).addEventListener("change", save));

  $("cNow").addEventListener("click", async () => {
    const btn = $("cNow");
    btn.disabled = true;
    btn.textContent = "กำลังเปิดหน้า Shopee Coins…";
    try {
      await chrome.runtime.sendMessage({ type: "checkinNow" });
    } finally {
      btn.disabled = false;
      btn.textContent = "เช็คอินตอนนี้";
      load();
    }
  });
})();
