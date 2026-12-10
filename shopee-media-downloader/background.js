importScripts("checkin.js", "update.js", "affiliate.js");

const COINS_URL = "https://shopee.co.th/shopee-coins";
const DEFAULT_SETTINGS = { enabled: true, times: ["08:00", "13:00", "20:00"], notifyAlready: true };

// ---------- Settings / storage helpers ----------
async function getSettings() {
  const { settings } = await chrome.storage.local.get("settings");
  return { ...DEFAULT_SETTINGS, ...(settings || {}) };
}
const todayKey = () => new Date().toLocaleDateString("sv-SE"); // YYYY-MM-DD local time

// ---------- Scheduler: check every 5 minutes which time slots are due ----------
function ensureAlarm() {
  chrome.alarms.create("checkin-tick", { delayInMinutes: 0.5, periodInMinutes: 5 });
}
chrome.runtime.onInstalled.addListener(() => {
  ensureAlarm();
  // After installing/updating, forget the old "new version" notice and check again right away
  chrome.storage.local.set({ update: null, updCheckedAt: 0 }).then(() => checkUpdate(true));
});
chrome.runtime.onStartup.addListener(ensureAlarm);
chrome.alarms.get("checkin-tick").then(a => { if (!a) ensureAlarm(); });
// alarm ทุก 5 นาทีเรียก checkUpdate() ด้วย แต่จะเช็กจริงทุก 6 ชม.
chrome.alarms.onAlarm.addListener(a => {
  if (a.name === "checkin-tick") { tick(); checkUpdate(); }
});

async function tick() {
  const s = await getSettings();
  if (!s.enabled) return;
  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  let { doneSlots = {} } = await chrome.storage.local.get("doneSlots");
  const due = s.times
    .map((t, i) => {
      const [h, m] = t.split(":").map(Number);
      return { at: h * 60 + m, key: `${todayKey()}#${i}#${t}` };
    })
    .filter(x => x.at <= mins && !doneSlots[x.key]);
  if (!due.length) return;

  // Browser opened late → one check covers all missed slots
  for (const k of Object.keys(doneSlots)) if (!k.startsWith(todayKey())) delete doneSlots[k];
  due.forEach(x => (doneSlots[x.key] = true));
  await chrome.storage.local.set({ doneSlots });
  await runCheckin("auto");
}

// ---------- Check-in run ----------
let running = null;

function waitForTabLoad(tabId, timeout = 45000) {
  return new Promise(resolve => {
    const done = () => { clearTimeout(t); chrome.tabs.onUpdated.removeListener(fn); resolve(); };
    const fn = (id, info) => { if (id === tabId && info.status === "complete") done(); };
    const t = setTimeout(done, timeout);
    chrome.tabs.onUpdated.addListener(fn);
  });
}

async function runCheckin(source) {
  if (running) return running;
  running = (async () => {
    let tab, result;
    try {
      tab = await chrome.tabs.create({ url: COINS_URL, active: false });
      await waitForTabLoad(tab.id);
      const t = await chrome.tabs.get(tab.id);
      if (/\/buyer\/login/.test(t.url || "")) {
        result = { status: "login" };
      } else {
        const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: checkinInPage });
        result = res?.result || { status: "error" };
      }
    } catch (e) {
      result = { status: "error", error: String(e?.message || e) };
    } finally {
      if (tab) setTimeout(() => chrome.tabs.remove(tab.id).catch(() => {}), 3000);
    }
    await report(result, source);
    return result;
  })();
  try { return await running; } finally { running = null; }
}

const TITLES = {
  claimed: "✅ รับ Shopee Coins แล้ว",
  already: "ℹ️ วันนี้รับ Coins ไปแล้ว",
  login: "⚠️ ต้องล็อกอิน Shopee",
  notfound: "⚠️ ไม่พบปุ่มเช็คอิน",
  error: "❌ เช็คอินไม่สำเร็จ"
};

function resultText(r) {
  const bal = r.after ?? r.before;
  switch (r.status) {
    case "claimed": {
      const gain = r.after != null && r.before != null ? ` +${(r.after - r.before).toFixed(2)}` : "";
      return `กดรับเหรียญสำเร็จ${gain}${bal != null ? ` • ยอดเหรียญ ${bal}` : ""}`;
    }
    case "already": return `วันนี้รับไปแล้ว${bal != null ? ` • ยอดเหรียญ ${bal}` : ""}`;
    case "login": return "Shopee ขอให้ล็อกอินก่อน เข้าสู่ระบบใน Chrome แล้วรอบถัดไปจะเช็คให้";
    case "notfound": return "หาปุ่มเช็คอินในหน้า Shopee Coins ไม่เจอ (หน้าเว็บอาจเปลี่ยน)";
    default: return r.error
      ? "เปิดหน้า Shopee Coins ไม่สำเร็จ (อินเทอร์เน็ตหลุดหรือหน้าเว็บโหลดไม่ขึ้น) จะลองใหม่รอบถัดไป"
      : "กดปุ่มแล้วแต่ยังไม่เห็นว่ารับสำเร็จ ลองเปิดหน้า Shopee Coins ดูเอง";
  }
}

async function report(r, source) {
  const text = resultText(r);
  const entry = { time: new Date().toLocaleString("th-TH", { hour12: false }), status: r.status, text, source };
  const { log = [] } = await chrome.storage.local.get("log");
  log.unshift(entry);
  await chrome.storage.local.set({ log: log.slice(0, 50), lastResult: entry });

  const s = await getSettings();
  if (r.status === "already" && !s.notifyAlready && source === "auto") return;
  chrome.notifications.create({
    type: "basic",
    iconUrl: "icon128.png",
    title: TITLES[r.status] || "Shopee Coins",
    message: text,
    priority: 1
  });
}

// ---------- Messages from the popup ----------
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "download") {
    (async () => {
      let ok = 0, fail = 0;
      for (const item of msg.items) {
        try {
          await chrome.downloads.download({
            url: item.url, filename: item.filename, conflictAction: "uniquify", saveAs: false
          });
          ok++;
        } catch (e) {
          console.warn("Download failed", item.url, e);
          fail++;
        }
        await new Promise(r => setTimeout(r, 150)); // be gentle with the CDN
      }
      sendResponse({ ok, fail });
    })();
    return true;
  }
  if (msg?.type === "fetchVideo") {
    fetch(msg.url, { credentials: "include" })
      .then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.blob(); })
      .then(b => blobToDataUrl(b.type ? b : new Blob([b], { type: "video/mp4" })))
      .then(dataUrl => sendResponse({ dataUrl }), e => sendResponse({ error: String(e?.message || e) }));
    return true;
  }
  if (msg?.type === "openShopeeUpload") {
    chrome.tabs.create({ url: "https://seller.shopee.co.th/creator-center/video-upload/upload", active: true })
      .then(() => sendResponse({ ok: true }));
    return true;
  }
  if (msg?.type === "affLink") {
    makeAffiliateLink(msg.url, msg.subId).then(sendResponse, e => sendResponse({ error: String(e?.message || e) }));
    return true;
  }
  if (msg?.type === "sendToFlow") {
    sendToFlow(msg).then(sendResponse, e => sendResponse({ ok: false, error: String(e?.message || e) }));
    return true;
  }
  if (msg?.cmd === "checkUpdate") {
    checkUpdate(true).then(r => sendResponse(r));
    return true;
  }
  if (msg?.type === "checkinNow") {
    runCheckin("manual").then(r => sendResponse({ ...r, text: resultText(r) }));
    return true;
  }
});

// ---------- 🎬 Send images + prompt to Google Flow ----------
// Images are fetched here (host permission → no CORS issue), stored as a job, and flow.js
// (content script on flow.google.com) picks the job up and drives the page.
async function blobToDataUrl(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return `data:${blob.type || "image/jpeg"};base64,${btoa(bin)}`;
}

async function sendToFlow(msg) {
  const stamp = Date.now().toString(36);
  const images = [];
  for (let i = 0; i < msg.images.length; i++) {
    const res = await fetch(msg.images[i]);
    if (!res.ok) throw new Error(`โหลดรูปที่ ${i + 1} ไม่ได้ (HTTP ${res.status})`);
    const blob = await res.blob();
    const ext = /png/.test(blob.type) ? "png" : /webp/.test(blob.type) ? "webp" : "jpg";
    images.push({ name: `product_${stamp}_${i + 1}.${ext}`, type: blob.type || "image/jpeg", dataUrl: await blobToDataUrl(blob) });
  }
  await chrome.storage.local.set({ lastFlowTitle: msg.title || "" });
  await chrome.storage.local.set({
    flowJob: {
      at: Date.now(), images, prompt: msg.prompt, aspect: msg.aspect, model: msg.model || "veo-lite", mode: msg.mode || "frames-dynamic",
      autoGenerate: !!msg.autoGenerate, title: msg.title || ""
    }
  });
  await chrome.tabs.create({ url: "https://flow.google.com/", active: true });
  return { ok: true };
}

// ---------- 🔗 Shopee Affiliate link ----------
// Opens "ลิงก์ที่กำหนดเอง" in a background tab, lets affiliateLinkInPage() fill it in, then closes the tab.
function cleanShopeeUrl(url) {
  const m = /-i\.(\d+)\.(\d+)/.exec(url) || /\/product\/(\d+)\/(\d+)/.exec(url);
  return m ? `https://shopee.co.th/product/${m[1]}/${m[2]}` : url.split("?")[0];
}

async function makeAffiliateLink(url, subId) {
  const clean = cleanShopeeUrl(url);
  const { affCache = {} } = await chrome.storage.local.get("affCache");
  if (!subId && affCache[clean]) return { link: affCache[clean], url: clean, cached: true };

  const tab = await chrome.tabs.create({ url: "https://affiliate.shopee.co.th/offer/custom_link", active: false });
  try {
    await waitForTabLoad(tab.id, 30000);
    const [res] = await chrome.scripting.executeScript({
      target: { tabId: tab.id }, func: affiliateLinkInPage, args: [clean, subId || ""]
    });
    const r = res?.result || { error: "ไม่ได้ผลลัพธ์" };
    if (r.error === "login") r.error = "ต้องล็อกอิน Shopee Affiliate ใน Chrome ก่อน (affiliate.shopee.co.th)";
    if (r.link) {
      affCache[clean] = r.link;
      const keys = Object.keys(affCache);
      if (keys.length > 300) keys.slice(0, keys.length - 300).forEach(k => delete affCache[k]);
      await chrome.storage.local.set({ affCache, lastAff: { url: clean, link: r.link, at: Date.now() } });
    }
    return { ...r, url: clean };
  } finally {
    chrome.tabs.remove(tab.id).catch(() => {});
  }
}
