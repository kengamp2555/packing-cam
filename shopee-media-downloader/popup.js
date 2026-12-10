// ---------- Runs inside the product page: Shopee / Taobao / Tmall (must be self-contained) ----------
function scanShopeePage() {
  // ---------- Facebook (runs in the page's own world so it can read what fb-hook.js collected) ----------
  if (/(^|\.)facebook\.com$/.test(location.hostname)) {
    const html = document.documentElement.innerHTML;
    try { window.__smdFbCollect && window.__smdFbCollect(html); } catch (e) {}
    const store = window.__smdFbVideos || {};
    // Fallback parse of the page HTML if the hook isn't there (e.g. right after installing)
    if (!Object.keys(store).length) {
      for (const m of html.matchAll(/"progressive_url":"((?:[^"\\]|\\.)*)"[^}]*?"quality":"([A-Za-z0-9]+)"/g)) {
        try { const u = JSON.parse('"' + m[1] + '"'); store["p" + Object.keys(store).length] = { [m[2].toUpperCase()]: u }; } catch (e) {}
      }
    }
    // Put videos whose id appears on screen first (the post you're looking at), then newest
    const onScreen = (id) => {
      const el = document.querySelector(`a[href*="${id}"], [data-video-id="${id}"]`);
      if (!el) return 1e9;
      const r = el.getBoundingClientRect();
      return Math.abs(r.top + r.height / 2 - innerHeight / 2);
    };
    const videos = Object.entries(store)
      .sort((a, b) => onScreen(a[0]) - onScreen(b[0]) || (b[1].at || 0) - (a[1].at || 0))
      .map(([, v]) => v.HD || v.SD)
      .filter(Boolean);

    const images = [];
    const seen = new Set();
    document.querySelectorAll("img").forEach(img => {
      const src = img.currentSrc || img.src || "";
      if (!/scontent[^/]*\.fbcdn\.net|fbcdn\.net\/v\//.test(src)) return;
      if (/static\.xx\.fbcdn|emoji|rsrc\.php/.test(src)) return;
      const key = (src.split("?")[0].split("/").pop() || src);
      if (seen.has(key)) return;
      seen.add(key);
      images.push(src);
    });

    const title = (document.querySelector('[role="dialog"] h2, [role="main"] h1, [role="main"] h2')?.innerText
      || document.title).replace(/^\(\d+\+?\)\s*/, "").replace(/\s*\|\s*Facebook$/i, "").trim();
    const stamp = new Date().toLocaleString("sv-SE").slice(0, 16).replace(/[: ]/g, "-");
    return { site: "Facebook", title: /^facebook$/i.test(title) || !title ? "Facebook " + stamp : title,
             desc: "", url: location.href, images, videos };
  }

  const host = location.hostname;
  const site = /taobao\.com$/.test(host) ? "Taobao" : /tmall\.(com|hk)$/.test(host) ? "Tmall" : "Shopee";
  const images = new Map(); // key -> full-res url
  const videos = new Map(); // path -> url

  // Shopee image CDN: down-xx.img.susercontent.com/file/<id>[_tn][@resize...]  or cf.shopee.xx/file/<id>
  const shopeeImgRe = /https?:\/\/((?:[a-z0-9-]+\.)*(?:susercontent\.com|shopee\.[a-z.]+))\/file\/([A-Za-z0-9_-]+)/gi;
  // Taobao/Tmall image CDN: img.alicdn.com/imgextra/.../O1CN01xxx_!!123.jpg[_q50.jpg_.webp | _60x60q90.jpg]
  const aliImgRe = /(?:https?:)?\/\/((?:img|gw|gd\d|g-search\d?|img\d?)\.alicdn\.com)\/((?:imgextra|bao\/uploaded)\/[^"'\s?)\\<>]+?\.(?:jpe?g|png|gif|webp))/gi;
  // Videos (.mp4) — Shopee: *.vod.susercontent.com, Taobao: cloud.video.taobao.com / *.alicdn.com
  const vidRe = /(?:https?:)?\/\/[^"'\s\\)<>]+?\.mp4(?:\?[^"'\s\\)<>]*)?/gi;
  const vidHostRe = site === "Shopee" ? /susercontent|shopee/i : /taobao|alicdn|tmall|alibaba/i;

  const addText = (text) => {
    if (!text) return;
    text = text.replace(/\\u002F/gi, "/").replace(/\\\//g, "/").replace(/&amp;/g, "&");
    if (site === "Shopee") {
      for (const m of text.matchAll(shopeeImgRe)) {
        const id = m[2].replace(/_tn$/, "");
        if (id.length < 16) continue; // skip short non-media paths
        if (!images.has(id)) images.set(id, `https://${m[1]}/file/${id}`);
      }
    } else {
      for (const m of text.matchAll(aliImgRe)) {
        const path = m[2];
        if (/\/tps\/|\/tfs\//.test(path)) continue; // site icons / UI sprites
        const key = path.split("/").pop();
        if (!images.has(key)) images.set(key, `https://img.alicdn.com/${path}`);
      }
    }
    for (const m of text.matchAll(vidRe)) {
      let url = m[0];
      if (url.startsWith("//")) url = "https:" + url;
      if (!vidHostRe.test(url)) continue;
      try {
        const key = new URL(url).pathname;
        if (!videos.has(key)) videos.set(key, url);
      } catch {}
    }
  };

  // 1) Elements in DOM order (gallery comes first on product pages)
  document.querySelectorAll("img, source, video, [style*='background']").forEach(el => {
    addText([el.currentSrc, el.src, el.getAttribute("srcset"), el.getAttribute("data-src"),
             el.getAttribute("data-ks-lazyload"), el.getAttribute("poster"), el.getAttribute("style")]
             .filter(Boolean).join(" "));
  });
  // 2) Everything already loaded by the page (catches played videos)
  performance.getEntriesByType("resource").forEach(e => addText(e.name));
  // 3) Raw HTML / inline JSON
  addText(document.documentElement.innerHTML);

  const cleanTitle = document.title
    .replace(/\s*\|\s*Shopee.*$/i, "")
    .replace(/\s*[-–|]\s*(淘宝网|淘寶網|tmall\.com天猫|天猫|Tmall).*$/i, "");
  const h1 = document.querySelector("h1")?.innerText?.trim();
  const title = (h1 && h1.length > 4 ? h1 : cleanTitle).trim();

  // Product description: find a description heading and take the text after it
  let desc = "";
  const heads = [...document.querySelectorAll("h2, h3, div, span")].filter(el =>
    el.children.length === 0 &&
    /^(รายละเอียดสินค้า|product description|宝贝详情|商品详情|图文详情|参数信息)$/i.test(el.textContent.trim()));
  for (const h of heads) {
    let box = h.parentElement;
    for (let i = 0; i < 3 && box && box.innerText.trim().length < 40; i++) box = box.parentElement;
    const text = (box?.innerText || "").replace(h.textContent, "").trim();
    if (text.length > 20) { desc = text.slice(0, 600); break; }
  }
  if (!desc) desc = document.querySelector('meta[name="description"]')?.content || "";

  return { site, title, desc, url: location.href, images: [...images.values()], videos: [...videos.values()] };
}

// ---------- Popup logic ----------
const $ = (id) => document.getElementById(id);
let data = { images: [], videos: [], title: "" };
let tab = "images";
const selected = { images: new Set(), videos: new Set() };

function imgExt(url) {
  const m = /\.(jpe?g|png|gif|webp)$/i.exec(url.split("?")[0]);
  return m ? m[1].toLowerCase().replace("jpeg", "jpg") : "jpg";
}

function sanitize(name) {
  return (name || "shopee")
    .replace(/[\\/:*?"<>|~\x00-\x1f]/g, "_")
    .replace(/\s+/g, " ").trim().slice(0, 80)
    .replace(/[. ]+$/, "") || "shopee";
}

// Image size: { area, side } (zeros if it fails or takes too long)
function measureImage(url) {
  return new Promise(resolve => {
    const img = new Image();
    const t = setTimeout(() => resolve({ area: 0, side: 0 }), 10000);
    img.onload = () => {
      clearTimeout(t);
      resolve({ area: img.naturalWidth * img.naturalHeight,
                side: Math.max(img.naturalWidth, img.naturalHeight) });
    };
    img.onerror = () => { clearTimeout(t); resolve({ area: 0, side: 0 }); };
    img.src = url;
  });
}

// Video duration in seconds (0 if it fails or takes too long)
function measureVideo(url) {
  return new Promise(resolve => {
    const v = document.createElement("video");
    const t = setTimeout(() => { v.src = ""; resolve(0); }, 15000);
    v.preload = "metadata";
    v.muted = true;
    v.onloadedmetadata = () => {
      clearTimeout(t);
      resolve(isFinite(v.duration) ? v.duration : 0);
      v.src = "";
    };
    v.onerror = () => { clearTimeout(t); resolve(0); };
    v.src = url;
  });
}

function pickMax(list, scores) {
  let best = null, max = -1;
  list.forEach((u, i) => { if (scores[i] > max) { max = scores[i]; best = u; } });
  return best;
}

// Measurements are cached so switching modes doesn't reload files
const cache = { img: new Map(), vid: new Map() };
const imgInfo = (u) => { if (!cache.img.has(u)) cache.img.set(u, measureImage(u)); return cache.img.get(u); };
const vidInfo = (u) => { if (!cache.vid.has(u)) cache.vid.set(u, measureVideo(u)); return cache.vid.get(u); };

// mode: "largest" = largest image + longest video, "first" = first image + first video, "none"
async function computePick(mode) {
  if (mode === "none") return { images: null, videos: null };
  if (mode === "best") {
    const btn = $("download");
    const best = await pickBestImages(data.images, 3, (d, n) => (btn.textContent = `กำลังวิเคราะห์รูป ${d}/${n}…`));
    data.bestRank = best;
    return { images: best, videos: data.videos[0] || null };
  }
  if (mode === "first") {
    let img = null;
    for (const u of data.images) {
      const info = await imgInfo(u);
      // skip icons/logos when "hide small" is on
      if (!$("hideSmall").checked || info.side >= 300) { img = u; break; }
    }
    return { images: img, videos: data.videos[0] || null };
  }
  const [imgs, durs] = await Promise.all([
    Promise.all(data.images.map(imgInfo)),
    Promise.all(data.videos.map(vidInfo))
  ]);
  return {
    images: pickMax(data.images, imgs.map(i => i.area)),
    videos: pickMax(data.videos, durs)
  };
}

async function applyMode() {
  const mode = $("mode").value;
  try { localStorage.setItem("pickMode", mode); } catch {}
  const btn = $("download");
  btn.disabled = true;
  btn.textContent = "กำลังเลือกไฟล์…";
  const pick = await computePick(mode);
  if (mode !== "best") data.bestRank = null;
  const asArr = (x) => (Array.isArray(x) ? x : x ? [x] : []);
  selected.images = new Set(asArr(pick.images));
  selected.videos = new Set(asArr(pick.videos));
  $("selectAll").checked = false;
  btn.innerHTML = `ดาวน์โหลดที่เลือก (<span id="selCount">0</span>)`;
  render();
}

async function scan() {
  $("status").hidden = false;
  $("main").hidden = true;
  $("status").textContent = "กำลังสแกนหน้านี้…";

  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!activeTab?.url || !/(shopee\.|taobao\.com|tmall\.(com|hk)|facebook\.com)/i.test(new URL(activeTab.url).hostname)) {
    $("status").textContent = "กรุณาเปิดหน้าสินค้าใน Shopee, Taobao, Tmall หรือโพสต์ใน Facebook ก่อน แล้วกดไอคอนส่วนขยายอีกครั้ง\n\nหรือกด 🪙 Coins ด้านบน เพื่อตั้งค่าเช็คอินรับเหรียญอัตโนมัติ";
    return;
  }
  try {
    const [res] = await chrome.scripting.executeScript({
      target: { tabId: activeTab.id }, func: scanShopeePage,
      world: /facebook\.com/i.test(new URL(activeTab.url).hostname) ? "MAIN" : "ISOLATED"
    });
    data = res.result;
  } catch (e) {
    $("status").textContent = "สแกนไม่สำเร็จ: " + e.message;
    return;
  }
  cache.img.clear();
  cache.vid.clear();
  $("status").textContent = `พบรูป ${data.images.length} รูป, วิดีโอ ${data.videos.length} คลิป — กำลังเลือกไฟล์…`;
  await applyMode();
  $("title").textContent = data.title;
  showAffRow();
  showCaption();
  $("imgCount").textContent = data.images.length;
  $("vidCount").textContent = data.videos.length;
  if ($("coinsPanel").hidden) {
    $("status").hidden = true;
    $("main").hidden = false;
  }
  render();
  if (!$("promptPanel").hidden) updatePrompt();
}

function render() {
  const grid = $("grid");
  grid.innerHTML = "";
  const list = data[tab];
  $("smallWrap").style.visibility = tab === "images" ? "visible" : "hidden";

  if (!list.length) {
    grid.innerHTML = `<div class="empty">${tab === "videos"
      ? "ไม่พบวิดีโอ — ลองกดเล่นวิดีโอในหน้าสินค้าก่อน แล้วกด “สแกนใหม่”"
      : "ไม่พบรูปภาพ"}</div>`;
  }

  list.forEach(url => {
    const div = document.createElement("div");
    div.className = "item";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    const dim = document.createElement("div");
    dim.className = "dim";

    let media;
    if (tab === "images") {
      media = document.createElement("img");
      media.loading = "lazy";
      media.src = url;
      media.onload = () => {
        dim.textContent = `${media.naturalWidth}×${media.naturalHeight}`;
        div.dataset.small = Math.max(media.naturalWidth, media.naturalHeight) < 300 ? "1" : "";
        applySmallFilter(div);
      };
    } else {
      media = document.createElement("video");
      media.src = url;
      media.muted = true;
      media.preload = "metadata";
      media.onloadedmetadata = () => {
        dim.textContent = `${Math.round(media.duration)} วินาที`;
      };
      div.addEventListener("mouseenter", () => media.play().catch(() => {}));
      div.addEventListener("mouseleave", () => media.pause());
    }

    const sync = () => {
      const on = selected[tab].has(url);
      cb.checked = on;
      div.classList.toggle("selected", on);
    };
    div.addEventListener("click", () => {
      selected[tab].has(url) ? selected[tab].delete(url) : selected[tab].add(url);
      sync(); updateCount();
    });
    div.append(media, cb, dim);
    const rank = tab === "images" && data.bestRank ? data.bestRank.indexOf(url) : -1;
    if (rank >= 0) {
      const b = document.createElement("div");
      b.className = "rank";
      b.textContent = "★" + (rank + 1);
      div.appendChild(b);
    }
    div.dataset.url = url;
    sync();
    grid.appendChild(div);
  });
  updateCount();
}

function applySmallFilter(div) {
  const hide = $("hideSmall").checked && div.dataset.small === "1";
  div.classList.toggle("hidden", hide);
  if (hide) selected.images.delete(div.dataset.url);
  else if ($("selectAll").checked && div.dataset.small === "1") selected.images.add(div.dataset.url);
  div.classList.toggle("selected", selected.images.has(div.dataset.url));
  div.querySelector("input").checked = selected.images.has(div.dataset.url);
  updateCount();
}

function updateCount() {
  const n = selected.images.size + selected.videos.size;
  $("selCount").textContent = n;
  $("download").disabled = n === 0;
}

$("hideSmall").addEventListener("change", () => {
  if (tab === "images") document.querySelectorAll(".item").forEach(applySmallFilter);
});

$("selectAll").addEventListener("change", (e) => {
  const visible = [...document.querySelectorAll(".item:not(.hidden)")].map(d => d.dataset.url);
  selected[tab] = e.target.checked ? new Set(visible) : new Set();
  render();
});

document.querySelectorAll(".tabs button").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tabs button").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    showTab(btn.dataset.tab);
  });
});

function showTab(name) {
  document.querySelectorAll(".tabs button").forEach(b =>
    b.classList.toggle("active", b.dataset.tab === name));
  const isPrompt = name === "prompt";
  $("promptPanel").hidden = !isPrompt;
  $("mediaPanel").hidden = isPrompt;
  if (isPrompt) { updatePrompt(); return; }
  tab = name;
  render();
}

// ---------- Video prompt ----------
let refFile = ""; // filename of the reference image from the last download

function promptOptions() {
  return {
    title: data.title,
    desc: data.desc,
    scenes: Number($("pScenes").value),
    style: $("pStyle").value,
    aspect: $("pAspect").value,
    length: $("pTarget").value === "flow" && $("flowModel").value === "veo-lite" ? 8 : 10,
    forFlow: $("pTarget").value === "flow",
    faithful: $("pTarget").value !== "flow" ? false
      : $("flowMode").value === "frames-dynamic" ? "dynamic"
      : $("flowMode").value === "frames",
    lang: $("pLang").value,
    perScene: $("pPerScene").checked,
    refFile
  };
}

function updatePrompt() {
  $("pOut").value = buildVideoPrompt(promptOptions());
  $("pRef").textContent = refFile || "รูปที่ใหญ่หรือชัดที่สุด";
  try { localStorage.setItem("promptOpts", JSON.stringify(promptOptions())); } catch {}
}

try {
  const saved = JSON.parse(localStorage.getItem("promptOpts") || "{}");
  if (saved.scenes) $("pScenes").value = String(saved.scenes);
  if (saved.style) $("pStyle").value = saved.style;
  if (saved.aspect) $("pAspect").value = saved.aspect;
  if (saved.lang) $("pLang").value = saved.lang;
  if (saved.forFlow === false) $("pTarget").value = "other";
  $("pPerScene").checked = !!saved.perScene;
} catch {}

["pScenes", "pStyle", "pAspect", "pLang", "pPerScene", "pTarget"].forEach(id =>
  $(id).addEventListener("change", updatePrompt));

$("pCopy").addEventListener("click", async () => {
  await navigator.clipboard.writeText($("pOut").value);
  $("pCopy").textContent = "คัดลอกแล้ว ✓";
  setTimeout(() => ($("pCopy").textContent = "คัดลอก"), 1500);
});

$("pSave").addEventListener("click", async () => {
  const folder = (data.site || "Shopee") + "/" + sanitize(data.title);
  const url = "data:text/plain;charset=utf-8," + encodeURIComponent("﻿" + $("pOut").value);
  const scenes = $("pScenes").value;
  await chrome.runtime.sendMessage({
    type: "download",
    items: [{ url, filename: `${folder}/prompt_video_10s_${scenes}scenes.txt` }]
  });
  $("pSave").textContent = "บันทึกแล้ว ✓";
  setTimeout(() => ($("pSave").textContent = "บันทึก .txt"), 1500);
});

$("scan").addEventListener("click", scan);
try { $("mode").value = localStorage.getItem("pickMode") || "largest"; } catch {}
$("mode").addEventListener("change", applyMode);

$("download").addEventListener("click", async () => {
  const folder = (data.site || "Shopee") + "/" + sanitize(data.title);
  const items = [];
  data.images.filter(u => selected.images.has(u)).forEach((url, i) =>
    items.push({ url, filename: `${folder}/image_${String(i + 1).padStart(2, "0")}.${imgExt(url)}` }));
  data.videos.filter(u => selected.videos.has(u)).forEach((url, i) =>
    items.push({ url, filename: `${folder}/video_${String(i + 1).padStart(2, "0")}.mp4` }));

  const btn = $("download");
  btn.disabled = true;
  btn.textContent = `กำลังดาวน์โหลด ${items.length} ไฟล์…`;
  const res = await chrome.runtime.sendMessage({ type: "download", items });
  btn.innerHTML = `เสร็จแล้ว ✓ ${res.ok} ไฟล์${res.fail ? ` (ล้มเหลว ${res.fail})` : ""}`;
  setTimeout(() => {
    btn.innerHTML = `ดาวน์โหลดที่เลือก (<span id="selCount">0</span>)`;
    updateCount();
  }, 2500);

  // After downloading, jump to the video prompt using the first downloaded image as reference
  const firstImg = items.find(it => /\/image_\d+\./.test(it.filename));
  refFile = firstImg ? firstImg.filename.split("/").pop() : "";
  setTimeout(() => showTab("prompt"), 800);
});

scan();


// ---------- ⭐ best images button ----------
$("bestBtn").addEventListener("click", () => {
  $("mode").value = "best";
  showTab("images");
  applyMode();
});

// ---------- 🎬 Send to Google Flow ----------
async function imagesForFlow() {
  let imgs = data.images.filter(u => selected.images.has(u));
  if (data.bestRank) imgs.sort((a, b) => {
    const ra = data.bestRank.indexOf(a), rb = data.bestRank.indexOf(b);
    return (ra < 0 ? 99 : ra) - (rb < 0 ? 99 : rb);
  });
  if (!imgs.length) {
    $("flowStatus").textContent = "ยังไม่ได้เลือกรูป — กำลังเลือกรูปดีที่สุดให้…";
    imgs = await pickBestImages(data.images, 3);
    data.bestRank = imgs;
    imgs.forEach(u => selected.images.add(u));
  }
  // First-frame mode uses only the single best picture
  return imgs.slice(0, $("flowMode").value.startsWith("frames") ? 1 : 3);
}

$("flowSend").addEventListener("click", async () => {
  const btn = $("flowSend");
  btn.disabled = true;
  try {
    if ($("pTarget").value !== "flow") { $("pTarget").value = "flow"; updatePrompt(); }
    const images = await imagesForFlow();
    if (!images.length) { $("flowStatus").textContent = "⚠️ ไม่พบรูปสินค้าที่ใช้ได้"; return; }
    const aspect = $("pAspect").value === "16:9" ? "16:9" : "9:16";
    $("flowStatus").textContent = `กำลังส่งรูป ${images.length} รูป + prompt ไป Google Flow…`;
    const res = await chrome.runtime.sendMessage({
      type: "sendToFlow",
      images,
      title: data.title,
      prompt: $("pOut").value,
      aspect,
      model: $("flowModel").value,
      mode: $("flowMode").value,
      autoGenerate: $("flowAuto").checked
    });
    $("flowStatus").textContent = res?.ok
      ? `✅ เปิด Google Flow แล้ว — ดูความคืบหน้าที่แท็บนั้น${$("pAspect").value === "1:1" ? " (Flow ไม่มี 1:1 จึงใช้ 9:16)" : ""}`
      : "❌ " + (res?.error || "ส่งไม่สำเร็จ");
  } finally {
    btn.disabled = false;
  }
});
try { $("flowAuto").checked = localStorage.getItem("flowAuto") !== "0"; } catch {}
$("flowAuto").addEventListener("change", () => { try { localStorage.setItem("flowAuto", $("flowAuto").checked ? "1" : "0"); } catch {} });


// ---------- 🔗 Shopee Affiliate link ----------
function showAffiliate(link) {
  $("affOut").hidden = false;
  $("affShare").hidden = false;
  $("affLink").value = link;
  const u = encodeURIComponent(link), t = encodeURIComponent(data.title || "");
  $("shFb").href = `https://www.facebook.com/sharer/sharer.php?u=${u}`;
  $("shLine").href = `https://social-plugins.line.me/lineit/share?url=${u}`;
  $("shX").href = `https://twitter.com/intent/tweet?url=${u}&text=${t}`;
}

async function showAffRow() {
  const isShopee = data.site === "Shopee";
  $("affRow").hidden = !isShopee;
  $("affOut").hidden = $("affShare").hidden = true;
  $("affMsg").textContent = "";
  if (!isShopee) return;
  // Show a link made earlier for this product, if any
  const m = /-i\.(\d+)\.(\d+)/.exec(data.url) || /\/product\/(\d+)\/(\d+)/.exec(data.url);
  const key = m ? `https://shopee.co.th/product/${m[1]}/${m[2]}` : data.url.split("?")[0];
  const { affCache = {} } = await chrome.storage.local.get("affCache");
  if (affCache[key]) showAffiliate(affCache[key]);
}

$("affBtn").addEventListener("click", async () => {
  const btn = $("affBtn");
  btn.disabled = true;
  $("affMsg").textContent = "กำลังสร้างลิงก์ผ่าน Shopee Affiliate… (ประมาณ 5–10 วินาที)";
  try {
    const r = await chrome.runtime.sendMessage({ type: "affLink", url: data.url });
    if (r?.link) {
      showAffiliate(r.link);
      await navigator.clipboard.writeText(r.link).catch(() => {});
      $("affMsg").textContent = r.cached ? "✅ ลิงก์เดิมของสินค้านี้ — คัดลอกแล้ว" : "✅ สร้างลิงก์แล้ว — คัดลอกให้แล้ว วางโพสต์ได้เลย";
    } else {
      $("affMsg").textContent = "❌ " + (r?.error || "สร้างลิงก์ไม่สำเร็จ");
    }
  } finally {
    btn.disabled = false;
  }
});

$("affCopy").addEventListener("click", async () => {
  await navigator.clipboard.writeText($("affLink").value);
  $("affCopy").textContent = "คัดลอกแล้ว ✓";
  setTimeout(() => ($("affCopy").textContent = "คัดลอก"), 1500);
});

try { $("flowModel").value = localStorage.getItem("flowModel") || "veo-lite"; } catch {}
$("flowModel").addEventListener("change", () => {
  try { localStorage.setItem("flowModel", $("flowModel").value); } catch {}
  updatePrompt(); // Veo Lite = 8 s, Omni = 10 s
});

// ---------- 📱 Caption for the Shopee app (Universal Clipboard → iPhone/iPad) ----------
function updateCapLen() { $("capLen").textContent = `(${[...$("capText").value].length} ตัวอักษร)`; }
async function saveCaption() { await chrome.storage.local.set({ lastCaption: $("capText").value, lastFlowTitle: data.title || "" }); }

function showCaption() {
  $("capRow").hidden = data.site !== "Shopee";
  if ($("capRow").hidden) return;
  $("capText").value = buildCaption(data.title, data.desc);
  updateCapLen();
  saveCaption();
}

$("capText").addEventListener("input", () => { updateCapLen(); saveCaption(); });
$("capReset").addEventListener("click", showCaption);
$("capCopy").addEventListener("click", async () => {
  await navigator.clipboard.writeText($("capText").value);
  await saveCaption();
  $("capCopy").textContent = "✅ คัดลอกแล้ว — ไปกดวางบน iPhone/iPad ได้เลย";
  setTimeout(() => ($("capCopy").textContent = "📋 คัดลอก → ไปวางบน iPhone/iPad"), 3000);
});

try {
  // v1.12: move everyone once to the new "real + dynamic" default
  if (localStorage.getItem("flowModeV") !== "2") { localStorage.setItem("flowMode", "frames-dynamic"); localStorage.setItem("flowModeV", "2"); }
  $("flowMode").value = localStorage.getItem("flowMode") || "frames-dynamic";
} catch {}
$("flowMode").addEventListener("change", () => {
  try { localStorage.setItem("flowMode", $("flowMode").value); } catch {}
  $("pScenes").disabled = $("flowMode").value.startsWith("frames") && $("pTarget").value === "flow";
  updatePrompt();
});
$("pScenes").disabled = $("flowMode").value.startsWith("frames") && $("pTarget").value === "flow";
$("pTarget").addEventListener("change", () => {
  $("pScenes").disabled = $("flowMode").value.startsWith("frames") && $("pTarget").value === "flow";
});
