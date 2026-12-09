// Content script on Seller Centre → Shopee Video upload page.
// Picks up a video sent from Google Flow, puts it in the upload box and pre-fills the caption.
// It never presses the publish button — you review and post it yourself.
(() => {
  if (window.top !== window) return;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const visible = (el) => !!(el && el.getClientRects().length);

  let box;
  function log(msg, kind = "") {
    if (!box) {
      box = document.createElement("div");
      Object.assign(box.style, {
        position: "fixed", right: "16px", bottom: "16px", zIndex: 2147483647, width: "320px",
        background: "#1f2328", color: "#fff", font: "13px/1.5 sans-serif", padding: "10px 12px",
        borderRadius: "10px", boxShadow: "0 8px 24px rgba(0,0,0,.35)"
      });
      box.innerHTML = '<b style="color:#fb923c">📤 Flow → Shopee Video</b><div class="l"></div>';
      document.body.appendChild(box);
    }
    const d = document.createElement("div");
    d.textContent = msg;
    if (kind === "ok") d.style.color = "#86efac";
    if (kind === "err") d.style.color = "#fca5a5";
    box.querySelector(".l").appendChild(d);
  }

  async function waitFor(fn, timeout = 30000) {
    const end = Date.now() + timeout;
    while (Date.now() < end) { const v = fn(); if (v) return v; await sleep(500); }
    return null;
  }

  function toFile(job) {
    const [head, b64] = job.dataUrl.split(",");
    const bin = atob(b64), arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new File([arr], job.name, { type: "video/mp4" });
  }

  function setText(el, text) {
    el.focus();
    if (el.isContentEditable) {
      document.execCommand("selectAll", false, null);
      document.execCommand("insertText", false, text);
    } else {
      const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value").set.call(el, text);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }

  async function run(job) {
    log("ได้รับวิดีโอจาก Google Flow แล้ว");
    const input = await waitFor(() => [...document.querySelectorAll('input[type="file"]')]
      .find(i => /mp4|video/i.test(i.accept || "")), 30000);
    if (!input) { log('❌ หาช่องอัปโหลดไม่เจอ — กด "เลือกวิดีโอ" แล้วเลือกไฟล์เอง', "err"); return; }
    const dt = new DataTransfer();
    dt.items.add(toFile(job));
    input.files = dt.files;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    log("ใส่ไฟล์วิดีโอแล้ว — รอ Shopee อัปโหลด…");

    // Caption / description field shows up after the upload starts
    const caption = job.caption ||
      ((job.title ? job.title.slice(0, 120) + " " : "") + "#shopee #shopeevideo #รีวิวสินค้า #ของมันต้องมี");
    const field = await waitFor(() => [...document.querySelectorAll('textarea, [contenteditable="true"], input[type="text"]')]
      .filter(visible)
      .find(el => /คำบรรยาย|คำอธิบาย|แคปชั่น|caption|description|เขียน|ชื่อ|title/i.test(
        (el.placeholder || el.getAttribute("aria-label") || el.getAttribute("data-placeholder") || "") +
        (el.closest("label, .form-item, [class*=form-item], [class*=FormItem]")?.innerText || "").slice(0, 60))), 60000);
    if (field) {
      if (!(field.value || field.innerText || "").trim()) setText(field, caption);
      log("ใส่แคปชั่นให้แล้ว ✓ (แก้ได้ตามต้องการ)", "ok");
    } else {
      navigator.clipboard?.writeText(caption).catch(() => {});
      log("⚠️ หาช่องแคปชั่นไม่เจอ — คัดลอกแคปชั่นไว้ให้แล้ว กด Ctrl/⌘+V วางเองได้", "err");
    }
    log("👉 ตรวจวิดีโอ แคปชั่น และเลือกสินค้าที่จะติด แล้วกดโพสต์เอง", "ok");
  }

  (async () => {
    const { shopeeVideoJob } = await chrome.storage.local.get("shopeeVideoJob");
    if (!shopeeVideoJob || Date.now() - shopeeVideoJob.at > 10 * 60 * 1000) return;
    await chrome.storage.local.remove("shopeeVideoJob");
    await sleep(1500);
    run(shopeeVideoJob);
  })();
})();
