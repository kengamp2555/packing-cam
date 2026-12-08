// ⭐ Pick the images that work best as video references (runs in the popup).
// A good reference = clear product shot: big enough, clean/plain background, not an
// infographic full of text, and not a near-duplicate of another pick.

async function analyzeImage(url) {
  try {
    const blob = await (await fetch(url)).blob();
    const bmp = await createImageBitmap(blob);
    const W = bmp.width, H = bmp.height;
    const S = 96;
    const c = new OffscreenCanvas(S, S);
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(bmp, 0, 0, S, S);
    const px = g.getImageData(0, 0, S, S).data;
    const gray = new Float32Array(S * S);
    for (let i = 0; i < S * S; i++) gray[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];

    // 1) Border uniformity: plain studio/white backgrounds have low variation around the edges
    const B = 6, border = [];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++)
      if (x < B || y < B || x >= S - B || y >= S - B) border.push(gray[y * S + x]);
    const mean = border.reduce((a, b) => a + b, 0) / border.length;
    const bgStd = Math.sqrt(border.reduce((a, b) => a + (b - mean) ** 2, 0) / border.length);

    // 2) "Busyness": share of strong edges — text-heavy banners/infographics score high
    let strong = 0, n = 0;
    for (let y = 1; y < S - 1; y++) for (let x = 1; x < S - 1; x++) {
      const i = y * S + x;
      const gx = gray[i + 1] - gray[i - 1], gy = gray[i + S] - gray[i - S];
      if (Math.abs(gx) + Math.abs(gy) > 70) strong++;
      n++;
    }
    const strongFrac = strong / n;

    // 3) dHash (9x8) to drop near-duplicates
    const hc = new OffscreenCanvas(9, 8), hg = hc.getContext("2d", { willReadFrequently: true });
    hg.drawImage(bmp, 0, 0, 9, 8);
    const hp = hg.getImageData(0, 0, 9, 8).data;
    let hash = "";
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const a = hp[(y * 9 + x) * 4] + hp[(y * 9 + x) * 4 + 1] + hp[(y * 9 + x) * 4 + 2];
      const b = hp[(y * 9 + x + 1) * 4] + hp[(y * 9 + x + 1) * 4 + 1] + hp[(y * 9 + x + 1) * 4 + 2];
      hash += a > b ? "1" : "0";
    }
    // 4) average colour of the centre (where the product usually is)
    let cr = 0, cg = 0, cb = 0, cn = 0;
    for (let y = S / 4; y < S * 3 / 4; y++) for (let x = S / 4; x < S * 3 / 4; x++) {
      const i = (y * S + x) * 4; cr += px[i]; cg += px[i + 1]; cb += px[i + 2]; cn++;
    }
    const center = [cr / cn, cg / cn, cb / cn];
    bmp.close?.();

    const side = Math.min(W, H);
    const res = Math.min(side, 1000) / 1000;
    const clean = 1 - Math.min(bgStd / 45, 1);
    const calm = 1 - Math.min(strongFrac / 0.22, 1);
    const ratio = Math.max(W / H, H / W);
    const score = side < 300 ? -1 : 0.25 * res + 0.4 * clean + 0.35 * calm - (ratio > 1.9 ? 0.3 : 0);
    return { url, W, H, score, hash, clean, calm, center, ratio: W / H };
  } catch (e) {
    return { url, W: 0, H: 0, score: -1, hash: "" };
  }
}

function hamming(a, b) {
  let d = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++;
  return d;
}

// Near-copy = similar structure AND similar centre colour AND similar shape
function isDuplicate(a, b) {
  if (!a.hash || !b.hash) return false;
  const colorDiff = Math.hypot(a.center[0] - b.center[0], a.center[1] - b.center[1], a.center[2] - b.center[2]);
  return hamming(a.hash, b.hash) <= 8 && colorDiff < 25 && Math.abs(a.ratio - b.ratio) < 0.1;
}

// Returns up to n urls, best first
async function pickBestImages(urls, n = 3, onProgress) {
  const list = urls.slice(0, 40);
  const results = [];
  let done = 0;
  await Promise.all(list.map(async u => {
    results.push(await analyzeImage(u));
    onProgress?.(++done, list.length);
  }));
  results.sort((a, b) => b.score - a.score);
  const chosen = [];
  for (const r of results) {
    if (r.score < 0) continue;
    if (chosen.some(c => isDuplicate(c, r))) continue;
    chosen.push(r);
    if (chosen.length >= n) break;
  }
  return chosen.map(c => c.url);
}
