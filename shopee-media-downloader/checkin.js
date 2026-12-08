// Runs inside the Shopee Coins page (injected by the background worker). Must be self-contained.
// Returns { status: "claimed" | "already" | "login" | "notfound" | "error", before, after }
async function checkinInPage() {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const visible = (el) => !!(el && el.getClientRects().length);
  const txt = (el) => (el.innerText || "").replace(/\s+/g, " ").trim();
  const ALREADY_RE = /พรุ่งนี้|tomorrow|เช็คอินแล้ว|checked[\s-]?in|รับแล้ว|claimed/i;
  const CLAIM_RE = /รับ|เช็คอิน|check[\s-]?in|claim/i;
  const DAY_RE = /(วันที่|Day)\s*\d/;

  if (/\/buyer\/login/.test(location.pathname)) return { status: "login" };

  function findClaimButton(card) {
    const cands = [...card.querySelectorAll("button, [role=button], a, div, span")]
      .filter(el => visible(el))
      .filter(el => {
        const t = txt(el);
        return t.length > 0 && t.length < 60 && CLAIM_RE.test(t) && !ALREADY_RE.test(t) && !DAY_RE.test(t);
      });
    const leaf = cands.find(el => !cands.some(o => o !== el && el.contains(o)));
    return leaf ? (leaf.closest("button, [role=button], a") || leaf) : null;
  }

  function hasAlready(card) {
    return [...card.querySelectorAll("*")].some(el =>
      !el.children.length && txt(el).length < 80 && ALREADY_RE.test(txt(el)));
  }

  // Check-in card = smallest box containing "วันที่ 2" … "วันที่ 7", grown to include its button
  function findCard() {
    let best = null;
    for (const el of document.querySelectorAll("div, section")) {
      const t = el.innerText || "";
      if (/(วันที่|Day)\s*2/.test(t) && /(วันที่|Day)\s*7/.test(t)) {
        if (!best || t.length < (best.innerText || "").length) best = el;
      }
    }
    let card = best;
    for (let i = 0; card && i < 4; i++) {
      if (findClaimButton(card) || hasAlready(card)) return card;
      card = card.parentElement;
    }
    return best;
  }

  function readBalance() {
    let best = null, size = 0;
    for (const el of document.querySelectorAll("div, span, p, strong")) {
      if (el.children.length) continue;
      const t = txt(el);
      if (!/^\d{1,3}(,\d{3})*(\.\d+)?$/.test(t) || !visible(el)) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize) || 0;
      if (fs > size) { size = fs; best = t; }
    }
    return best ? parseFloat(best.replace(/,/g, "")) : null;
  }

  function clickLikeUser(el) {
    el.scrollIntoView({ block: "center" });
    const opts = { bubbles: true, cancelable: true, view: window };
    ["pointerdown", "mousedown", "pointerup", "mouseup"].forEach(t =>
      el.dispatchEvent(new (t.startsWith("pointer") ? PointerEvent : MouseEvent)(t, opts)));
    el.click();
  }

  let card = null;
  for (let i = 0; i < 30 && !card; i++) { card = findCard(); if (!card) await sleep(1000); }
  await sleep(1500);
  card = findCard();
  if (!card) return { status: "notfound" };

  const before = readBalance();
  const btn = findClaimButton(card);
  if (!btn) return { status: hasAlready(card) ? "already" : "notfound", before };

  clickLikeUser(btn);
  for (let i = 0; i < 10; i++) {
    await sleep(1000);
    if (hasAlready(findCard() || card)) break;
  }
  const after = readBalance();
  const ok = hasAlready(findCard() || card) || (after != null && before != null && after > before);
  return { status: ok ? "claimed" : "error", before, after };
}
