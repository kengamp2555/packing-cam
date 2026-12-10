// Content script on Google Flow: picks up a job from the extension (images + prompt),
// opens a new project, sets Video · Ingredients · aspect · x1, uploads the images as
// ingredients, types the prompt and (optionally) presses "Start generation".
(() => {
  if (window.top !== window) return;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const txt = (el) => (el?.innerText || el?.textContent || "").replace(/\s+/g, " ").trim();
  const visible = (el) => !!(el && el.getClientRects().length);

  // ---------- status overlay ----------
  let box;
  function log(msg, kind = "") {
    if (!box) {
      box = document.createElement("div");
      Object.assign(box.style, {
        position: "fixed", right: "16px", top: "70px", zIndex: 2147483647, width: "330px",
        background: "#1f2328", color: "#fff", font: "13px/1.5 sans-serif", padding: "10px 12px",
        borderRadius: "10px", boxShadow: "0 8px 24px rgba(0,0,0,.4)", maxHeight: "60vh", overflow: "auto"
      });
      box.innerHTML = '<b style="color:#fb923c">🎬 Shopee · Taobao Downloader → Flow</b><div id="smdLog"></div>';
      document.body.appendChild(box);
    }
    const line = document.createElement("div");
    line.textContent = msg;
    if (kind === "err") line.style.color = "#fca5a5";
    if (kind === "ok") line.style.color = "#86efac";
    box.querySelector("#smdLog").appendChild(line);
    console.log("[SMD→Flow]", msg);
  }

  async function waitFor(fn, timeout = 30000, step = 400) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const v = await fn();
      if (v) return v;
      await sleep(step);
    }
    return null;
  }

  const byText = (sel, re) => [...document.querySelectorAll(sel)].find(el => visible(el) && re.test(txt(el)));
  const promptBox = () => [...document.querySelectorAll('[role="textbox"][contenteditable="true"]')].find(visible);
  // The asset picker: a visible overlay with an "Upload media" button (an empty project has no "Asset list" yet)
  const pickerOpen = () => [...document.querySelectorAll('.cdk-overlay-pane, [role="dialog"]')]
    .find(p => visible(p) && [...p.querySelectorAll("button")].some(b => /Upload media/i.test(txt(b))))
    || [...document.querySelectorAll('[aria-label="Asset list"]')].find(visible);
  const assetOptions = () => [...document.querySelectorAll('[role="option"]')].filter(visible);
  const chipCount = () => document.querySelectorAll('[aria-label="Ingredient"]').length;

  function dataUrlToFile(img) {
    const [head, b64] = img.dataUrl.split(",");
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new File([arr], img.name, { type: img.type || head.slice(5, head.indexOf(";")) });
  }

  // ---------- steps ----------
  async function openProject() {
    if (promptBox()) return true;
    const btn = await waitFor(() => byText("button", /New project/i) ||
      document.querySelector('button[aria-label*="New project" i]'), 20000);
    if (!btn) throw new Error('หาปุ่ม "New project" ไม่เจอ');
    btn.click();
    log("สร้างโปรเจกต์ใหม่…");
    if (!(await waitFor(promptBox, 30000))) throw new Error("เปิดโปรเจกต์ใหม่ไม่สำเร็จ");
    await sleep(1500);
    return true;
  }

  const MODELS = {
    "veo-lite": { name: /Veo 3\.1\s*-?\s*Lite/i, label: "Veo 3.1 Lite", resolution: null },
    "omni-720": { name: /Omni/i, label: "Omni 1.2 Flash", resolution: "720p" },
    "omni-360": { name: /Omni/i, label: "Omni 1.2 Flash", resolution: "360p" }
  };

  async function chooseModel(model) {
    const m = MODELS[model];
    const btn = document.querySelector('[aria-label="Select model family"]');
    if (!m || !btn) { if (m) log("⚠️ หาตัวเลือกโมเดลไม่เจอ — ตรวจโมเดลเองก่อนเจน", "err"); return m; }
    if (!m.name.test(txt(btn))) {
      btn.click();
      const item = await waitFor(() => [...document.querySelectorAll('[role="menuitem"]')].find(e => visible(e) && m.name.test(txt(e))), 5000);
      if (item) { item.click(); await sleep(900); }
      else {
        document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        log(`⚠️ ไม่พบโมเดล ${m.label} ในบัญชีนี้ — ใช้โมเดลที่ตั้งอยู่แทน`, "err");
      }
    }
    return m;
  }

  async function setSettings(aspect, model, mode) {
    const trigger = await waitFor(() => document.querySelector('[aria-label="Settings trigger"]'), 10000);
    if (!trigger) { log("⚠️ หาปุ่มตั้งค่าไม่เจอ – ข้ามไป (ตรวจเองว่าเป็น Video · Ingredients)", "err"); return; }
    trigger.click();
    await sleep(800);
    const m = await chooseModel(model);
    const resolution = m?.resolution;
    const want = [/^\S*\s*Video$/i, mode === "frames" ? /Frames$/i : /Ingredients$/i, new RegExp(aspect.replace(":", "\\:") + "$"), /^x1$/i];
    for (const re of want) {
      const b = [...document.querySelectorAll('button[role="radio"]')].find(x => visible(x) && re.test(txt(x)));
      if (!b) { log(`⚠️ ไม่พบตัวเลือก ${re.source}`, "err"); continue; }
      if (b.getAttribute("aria-checked") !== "true") { b.click(); await sleep(500); }
    }
    // Resolution (360p / 720p …) — Shopee Video needs at least 540p
    if (resolution) {
      const r = [...document.querySelectorAll('button[role="radio"]')]
        .find(x => visible(x) && new RegExp("^" + resolution + "\\b", "i").test(txt(x)));
      if (r) { if (r.getAttribute("aria-checked") !== "true") { r.click(); await sleep(500); } }
      else log(`⚠️ ไม่มีตัวเลือก ${resolution} — ตรวจความละเอียดเองก่อนเจน`, "err");
    }
    const credits = (txt(document.body).match(/Generating will use (\d+) credits/i) || [])[1];
    if (credits) log(`เจน 1 คลิปใช้ ${credits} เครดิต`);
    const t = [...document.querySelectorAll('button[role="radio"][aria-checked="true"]')].filter(visible).map(txt);
    log("โมเดล: " + txt(document.querySelector('[aria-label="Select model family"]')).replace(/arrow_drop_down/, "").trim());
    log("ตั้งค่า: " + t.map(s => s.replace(/^\S+\s/, "").replace(/\s*info$/, "")).join(" · "));
    trigger.click(); // close the settings panel
    await sleep(500);
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await sleep(400);
  }

  // Which button opens the asset picker: the ingredients "+" (default) or the first-frame slot
  let pickerOpener = () => document.querySelector('[aria-label="Add ingredients to the prompt box"]');

  async function openPicker() {
    if (pickerOpen()) return true;
    const add = pickerOpener();
    if (!add) throw new Error("หาปุ่มเพิ่มรูปในช่อง prompt ไม่เจอ");
    add.click();
    return !!(await waitFor(pickerOpen, 8000));
  }

  // ---- Frames mode: the composer shows a first-frame slot ----
  function composer() {
    let c = promptBox();
    for (let i = 0; i < 8 && c && !c.querySelector('[aria-label="Start generation"]'); i++) c = c.parentElement;
    return c || document.body;
  }
  const composerImgs = () => composer().querySelectorAll("img").length;
  // Frames mode shows two slots in the composer: "Start" (first frame) and "End" (last frame),
  // each a .frame-trigger holding an empty-chip button until an image is set.
  const startTrigger = () => [...composer().querySelectorAll(".frame-trigger")].filter(visible)[0] || null;
  function firstFrameSlot() {
    const t = startTrigger();
    if (t) return t.querySelector("button") || t;
    const label = (b) => (b.getAttribute("aria-label") || "") + " " + txt(b);
    return [...composer().querySelectorAll("button")].filter(visible)
      .find(b => /^(Start|เริ่ม|เริ่มต้น|First frame|เฟรมแรก|ภาพแรก)$/i.test(label(b).trim())) || null;
  }
  const startHasImage = () => !!startTrigger()?.querySelector("img");

  async function setFirstFrame(img) {
    const slot = await waitFor(firstFrameSlot, 6000);
    if (!slot) return false;
    log("พบช่องภาพแรก (First frame) ✓");
    pickerOpener = firstFrameSlot;
    await uploadImages([img]);
    if (startHasImage()) { log("ใส่รูปสินค้าเป็นภาพแรกแล้ว ✓", "ok"); return true; }
    const base = img.name.replace(/\.\w+$/, "");
    await openPicker();
    const opt = await waitFor(() => assetOptions().find(o => txt(o).includes(base) && !/Uploading/i.test(txt(o))), 15000);
    if (!opt) return false;
    opt.click();
    let ok = await waitFor(startHasImage, 5000);
    if (!ok) {
      const btn = byText("button", /^(Add to prompt|Select|Use|Done|เลือก|ใช้)$/i);
      if (btn) { btn.click(); ok = await waitFor(startHasImage, 4000); }
    }
    if (pickerOpen()) document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    log(ok ? "ใส่รูปสินค้าเป็นภาพแรกแล้ว ✓" : "⚠️ ใส่ภาพแรกไม่สำเร็จ", ok ? "ok" : "err");
    return ok;
  }

  async function switchToIngredients() {
    const trigger = document.querySelector('[aria-label="Settings trigger"]');
    trigger?.click();
    await sleep(700);
    const b = [...document.querySelectorAll('button[role="radio"]')].find(x => visible(x) && /Ingredients$/i.test(txt(x)));
    if (b && b.getAttribute("aria-checked") !== "true") { b.click(); await sleep(500); }
    trigger?.click();
    await sleep(400);
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    pickerOpener = () => document.querySelector('[aria-label="Add ingredients to the prompt box"]');
  }

  async function uploadImages(images) {
    await openPicker();
    const up = await waitFor(() => byText("button", /Upload media/i), 8000);
    if (!up) throw new Error('หาปุ่ม "Upload media" ไม่เจอ');
    document.documentElement.dataset.smdBlockFile = "1";
    up.click();
    const input = await waitFor(() => document.querySelector('input[type="file"][data-smd-captured]') ||
      [...document.querySelectorAll('input[type="file"]')].pop(), 5000);
    document.documentElement.dataset.smdBlockFile = "0";
    if (!input) throw new Error("หาช่องอัปโหลดไฟล์ไม่เจอ");
    input.removeAttribute("data-smd-captured");
    const dt = new DataTransfer();
    images.forEach(img => dt.items.add(dataUrlToFile(img)));
    input.files = dt.files;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    log(`อัปโหลดรูป ${images.length} รูป… (รอ Flow ประมวลผล)`);

    // Wait until every file is listed and no longer shows "Uploading…"
    const names = images.map(i => i.name.replace(/\.\w+$/, ""));
    let reopened = 0;
    const ok = await waitFor(async () => {
      if (!pickerOpen() && reopened < 3) { reopened++; await openPicker(); }
      const opts = assetOptions().map(txt);
      return names.every(n => opts.some(o => o.includes(n) && !/Uploading|กำลังอัปโหลด/i.test(o)));
    }, 180000, 1500);
    if (!ok) throw new Error("อัปโหลดรูปไม่เสร็จภายใน 3 นาที");
    log("อัปโหลดรูปเสร็จ ✓", "ok");
  }

  async function addIngredients(images) {
    let added = 0;
    for (const img of images) {
      const base = img.name.replace(/\.\w+$/, "");
      await openPicker();
      const opt = await waitFor(() => assetOptions().find(o => txt(o).includes(base) && !/Uploading/i.test(txt(o))), 15000);
      if (!opt) { log(`⚠️ ไม่พบ ${img.name} ในรายการ`, "err"); continue; }
      const before = chipCount();
      opt.scrollIntoView({ block: "center" });
      opt.click();
      // Newer Flow adds the item as soon as it is clicked; older versions need "Add to prompt"
      let ok = await waitFor(() => chipCount() > before, 3000);
      if (!ok) {
        const addBtn = byText("button", /^Add to prompt$/i);
        if (addBtn) { addBtn.click(); ok = await waitFor(() => chipCount() > before, 4000); }
      }
      if (ok) added++;
      else log(`⚠️ ใส่ ${img.name} เป็น Ingredient ไม่สำเร็จ`, "err");
      await sleep(800);
    }
    if (pickerOpen()) document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    log(`ใส่รูปเป็น Ingredients ${added}/${images.length} รูป`, added === images.length ? "ok" : "err");
    return added;
  }

  async function typePrompt(prompt) {
    const tb = await waitFor(promptBox, 10000);
    if (!tb) throw new Error("หาช่องพิมพ์ prompt ไม่เจอ");
    tb.focus();
    document.execCommand("selectAll", false, null);
    document.execCommand("insertText", false, prompt);
    await sleep(500);
    if (!txt(tb).includes(prompt.replace(/\s+/g, " ").trim().slice(0, 30))) {
      // Fallback: paste event
      const dt = new DataTransfer();
      dt.setData("text/plain", prompt);
      tb.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
      await sleep(500);
    }
    const ok = txt(tb).includes(prompt.replace(/\s+/g, " ").trim().slice(0, 30));
    log(ok ? "ใส่ prompt แล้ว ✓" : "⚠️ ใส่ prompt ไม่สำเร็จ – กด Ctrl+V วางเองได้ (คัดลอกไว้ให้แล้ว)", ok ? "ok" : "err");
    if (!ok) navigator.clipboard?.writeText(prompt).catch(() => {});
    return ok;
  }

  async function generate() {
    const go = await waitFor(() => {
      const b = document.querySelector('[aria-label="Start generation"]');
      return b && !b.disabled && b.getAttribute("aria-disabled") !== "true" ? b : null;
    }, 30000);
    if (!go) { log('⚠️ ปุ่ม "Start generation" ยังกดไม่ได้ – ตรวจแล้วกดเอง', "err"); return; }
    go.click();
    log("🚀 เริ่มเจนวิดีโอแล้ว – รอสักครู่ วิดีโอจะขึ้นในโปรเจกต์นี้", "ok");
    log("เมื่อได้วิดีโอแล้ว เปิดดูให้ทั่วว่าโลโก้/ตัวอักษรบนสินค้าสะกดถูก ถ้าเพี้ยนให้เจนใหม่");
  }

  // ---------- run job ----------
  async function run(job) {
    log(`งาน: ${job.title || "สินค้า"} · รูป ${job.images.length} รูป`);
    try {
      await openProject();
      const mode = (job.mode || "frames").startsWith("frames") ? "frames" : "ingredients";
      await setSettings(job.aspect || "9:16", job.model || "veo-lite", mode);
      let added = 0;
      if (mode === "frames") {
        if (await setFirstFrame(job.images[0])) added = 1;
        else {
          log("⚠️ ใช้โหมดภาพแรกไม่ได้ — สลับไปใช้ Ingredients (prompt ยังเป็นแบบสมจริง)", "err");
          await switchToIngredients();
        }
      }
      if (!added) {
        await uploadImages(job.images);
        added = await addIngredients(job.images);
      }
      const typed = await typePrompt(job.prompt);
      if (job.autoGenerate && added > 0 && typed) await generate();
      else log('พร้อมแล้ว — ตรวจรูป + prompt แล้วกดปุ่ม → (Start generation) เอง', "ok");
    } catch (e) {
      log("❌ " + e.message + " — ทำต่อเองได้จากจุดนี้", "err");
    } finally {
      document.documentElement.dataset.smdBlockFile = "0";
    }
  }

  (async () => {
    const { flowJob } = await chrome.storage.local.get("flowJob");
    if (!flowJob || Date.now() - flowJob.at > 5 * 60 * 1000) return;
    await chrome.storage.local.remove("flowJob"); // claim it so other tabs don't repeat it
    await waitFor(() => document.body, 10000);
    await sleep(1500);
    run(flowJob);
  })();
})();

// ======================================================================
// 📤 Send a finished Flow video to Shopee Video (Seller Centre upload page)
// A floating button on Flow: open/play the video you want, press the button.
// ======================================================================
(() => {
  if (window.top !== window) return;
  const visible = (el) => !!(el && el.getClientRects().length);

  function pickVideo() {
    const vids = [...document.querySelectorAll("video")].filter(v => visible(v) && (v.currentSrc || v.src || v.querySelector("source")));
    if (!vids.length) return null;
    // Prefer a playing video, then the biggest one on screen
    const area = (v) => { const r = v.getBoundingClientRect(); return r.width * r.height; };
    return vids.find(v => !v.paused && area(v) > 20000) || vids.sort((a, b) => area(b) - area(a))[0];
  }

  async function blobToDataUrl(blob) {
    return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(blob); });
  }

  async function getVideoDataUrl(v) {
    const src = v.currentSrc || v.src || v.querySelector("source")?.src;
    // Flow serves videos from flow-content.google (signed links) — cross-origin, so the
    // background worker (which has host permission) does the fetch; try directly only for same-origin/blob.
    const sameOrigin = src.startsWith("blob:") || new URL(src, location.href).origin === location.origin;
    if (sameOrigin) try {
      const r = await fetch(src, { credentials: "include" });
      if (r.ok) {
        const b = await r.blob();
        if (b.size > 10000) return blobToDataUrl(b.type ? b : new Blob([b], { type: "video/mp4" }));
      }
    } catch (e) { /* CORS → let the background worker fetch it */ }
    const res = await chrome.runtime.sendMessage({ type: "fetchVideo", url: src });
    if (!res?.dataUrl) throw new Error(res?.error || "ดึงไฟล์วิดีโอไม่ได้");
    return res.dataUrl;
  }

  function addButton() {
    if (document.getElementById("smdToShopee") || !/\/project\//.test(location.pathname)) return;
    const b = document.createElement("button");
    b.id = "smdToShopee";
    b.textContent = "📤 ส่งวิดีโอไป Shopee Video";
    Object.assign(b.style, {
      position: "fixed", right: "16px", bottom: "90px", zIndex: 2147483646, background: "#ee4d2d", color: "#fff",
      border: "0", borderRadius: "22px", padding: "10px 16px", font: "600 13px sans-serif", cursor: "pointer",
      boxShadow: "0 6px 18px rgba(0,0,0,.4)"
    });
    b.title = "เปิด/เล่นวิดีโอที่ต้องการก่อน แล้วกดปุ่มนี้";
    b.onclick = async () => {
      const v = pickVideo();
      if (!v) { b.textContent = "⚠️ เปิดวิดีโอที่ต้องการก่อน แล้วกดอีกครั้ง"; setTimeout(() => (b.textContent = "📤 ส่งวิดีโอไป Shopee Video"), 3500); return; }
      if (v.duration && (v.duration < 3 || v.duration > 60)) {
        b.textContent = `⚠️ วิดีโอยาว ${Math.round(v.duration)} วินาที — Shopee รับ 3–60 วินาที`; return;
      }
      b.disabled = true;
      b.textContent = "⏳ กำลังดึงไฟล์วิดีโอ…";
      try {
        const dataUrl = await getVideoDataUrl(v);
        const { lastFlowTitle = "", lastCaption = "" } = await chrome.storage.local.get(["lastFlowTitle", "lastCaption"]);
        await chrome.storage.local.set({
          shopeeVideoJob: { at: Date.now(), dataUrl, name: `flow_video_${Date.now().toString(36)}.mp4`, title: lastFlowTitle, caption: lastCaption }
        });
        await chrome.runtime.sendMessage({ type: "openShopeeUpload" });
        b.textContent = "✅ เปิดหน้า Shopee Video แล้ว";
      } catch (e) {
        b.textContent = "❌ " + e.message;
      } finally {
        b.disabled = false;
        setTimeout(() => (b.textContent = "📤 ส่งวิดีโอไป Shopee Video"), 5000);
      }
    };
    document.body.appendChild(b);
  }
  setInterval(addButton, 2000);
})();
