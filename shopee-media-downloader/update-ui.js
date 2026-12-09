// popup: แสดงเวอร์ชันปัจจุบัน + กล่องแจ้งเวอร์ชันใหม่
(() => {
  const $ = (id) => document.getElementById(id);
  const VER = chrome.runtime.getManifest().version;
  $("hdrVer").textContent = "v" + VER;
  $("uMine").textContent = VER;
  $("uCurrent").textContent = VER;

  const isNewer = (a, b) => {
    const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number);
    for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
    return false;
  };

  function show(upd) {
    if (upd && !isNewer(upd.version, VER)) upd = null; // already on this version or newer
    $("updateBanner").hidden = !upd;
    if (!upd) return;
    $("uLatest").textContent = upd.version;
    $("uNotes").textContent = upd.notes || "";
    $("uDownload").href = upd.zip;
  }

  chrome.storage.local.get("update").then(({ update }) => show(update));

  $("uCheck").addEventListener("click", async () => {
    $("uCheck").disabled = true;
    $("uStatus").textContent = "กำลังเช็ค…";
    const upd = await chrome.runtime.sendMessage({ cmd: "checkUpdate" });
    $("uCheck").disabled = false;
    show(upd);
    $("uStatus").textContent = upd
      ? `🔔 มีเวอร์ชันใหม่ ${upd.version}`
      : `ใช้เวอร์ชันล่าสุดอยู่แล้ว ✓ (${new Date().toLocaleString("th-TH", { hour12: false })})`;
  });
})();
