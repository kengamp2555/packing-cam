// 📱 Caption + hashtags for posting a Shopee Video from the phone app
// (affiliate posts with another shop's product are made in the app).
function buildCaption(title, desc) {
  const clean = (t) => (t || "")
    .replace(/[\[【(（][^\]】)）]*[\]】)）]/g, " ")          // [โค้ดลด] (เลือกสูตร) …
    .replace(/ใหม่!?|new!?|พร้อมส่ง|ส่งฟรี|ลดราคา|🔥|⚡|✨/gi, " ")
    .replace(/\s+/g, " ").trim();
  const shorten = (t, n) => {
    if (t.length <= n) return t;
    const cut = t.slice(0, n);
    const sp = cut.lastIndexOf(" ");
    return (sp > n * 0.6 ? cut.slice(0, sp) : cut).trim() + "…";
  };

  const name = shorten(clean(title), 80);
  // One short benefit line from the description (first sentence-ish chunk, without repeating the name)
  let benefit = clean(desc).replace(clean(title), "").split(/[.!?\n•]|\s{2,}/).map(s => s.trim())
    .find(s => s.length >= 12) || "";
  // Drop the words it shares with the start of the name ("เจลอาบน้ำ ลักส์ สปาร์คกลิ้ง โกลว์…" → "โกลว์…")
  const nameWords = clean(title).split(" "), bw = benefit.split(" ");
  let k = 0;
  while (k < bw.length && k < nameWords.length && bw[k] === nameWords[k]) k++;
  benefit = shorten(bw.slice(k).join(" "), 80);
  if (benefit.length < 8) benefit = "";

  // Brand-like words from the title (Latin words, not sizes/codes) → hashtags
  const brands = [...new Set((title || "").match(/[A-Za-z][A-Za-z'&-]{2,}/g) || [])]
    .filter(w => !/^(new|set|pcs|pack|size|free|shopee|ml|kg|cm|mm|official|store|mall|and|the|for|with)$/i.test(w))
    .slice(0, 2)
    .map(w => "#" + w.replace(/[^A-Za-z0-9]/g, ""));

  const tags = [...brands, "#ShopeeVideo", "#รีวิวสินค้า", "#ของดีบอกต่อ", "#ช้อปปี้"];
  const lines = [`✨ ${name}`];
  if (benefit) lines.push(`👉 ${benefit}`);
  lines.push("🛒 กดตะกร้าในคลิปได้เลย", "", tags.join(" "));
  return lines.join("\n");
}
