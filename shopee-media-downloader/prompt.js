// Builds a 10-second product video prompt for AI video tools
// (Veo, Kling, Sora, Runway, Hailuo, Pika …) from the scanned product info.

const SCENE_DURATIONS = { 1: [10], 2: [5, 5], 3: [3, 4, 3], 4: [2.5, 2.5, 2.5, 2.5], 5: [2, 2, 2, 2, 2] };
const SCENE_PLANS = {
  1: ["single"],
  2: ["hero", "use"],
  3: ["hero", "use", "closing"],
  4: ["hero", "detail", "use", "closing"],
  5: ["hero", "detail", "use", "benefit", "closing"]
};

const STYLES = {
  studio: {
    en: { set: "against a clean seamless studio backdrop with soft gradient lighting", life: "a minimal, tidy everyday setting", mood: "clean, modern, premium e-commerce" },
    th: { set: "บนฉากสตูดิโอพื้นหลังเรียบ ไล่เฉดสีนุ่ม แสงนุ่มนวล", life: "บรรยากาศใช้งานจริงที่เรียบง่ายและสะอาดตา", mood: "สะอาด ทันสมัย ดูพรีเมียมแบบโฆษณาอีคอมเมิร์ซ" }
  },
  home: {
    en: { set: "on a tabletop in a bright, modern home interior with natural window light", life: "a cozy, bright modern home", mood: "warm, friendly, lifestyle" },
    th: { set: "บนโต๊ะในบ้านสไตล์โมเดิร์น สว่าง แสงธรรมชาติจากหน้าต่าง", life: "บ้านที่อบอุ่นและสว่าง", mood: "อบอุ่น เป็นกันเอง แบบไลฟ์สไตล์" }
  },
  outdoor: {
    en: { set: "on a natural surface outdoors with soft golden-hour daylight", life: "a pleasant outdoor environment", mood: "fresh, energetic, active" },
    th: { set: "บนพื้นผิวธรรมชาติกลางแจ้ง แสงแดดอ่อนช่วงโกลเด้นอาวร์", life: "บรรยากาศกลางแจ้งที่สดชื่น", mood: "สดชื่น มีพลัง กระฉับกระเฉง" }
  },
  luxury: {
    en: { set: "on a dark premium surface with dramatic rim lighting and subtle reflections", life: "an elegant, upscale setting", mood: "luxurious, sleek, high-end" },
    th: { set: "บนพื้นผิวโทนเข้มหรูหรา แสงขอบ (rim light) ดราม่า มีเงาสะท้อนบางๆ", life: "บรรยากาศหรูหราและมีระดับ", mood: "หรูหรา เรียบเท่ ระดับไฮเอนด์" }
  }
};

const ASPECTS = {
  "9:16": { en: "vertical 9:16 (TikTok / Reels / Shopee Video)", th: "แนวตั้ง 9:16 (TikTok / Reels / Shopee Video)" },
  "1:1": { en: "square 1:1", th: "สี่เหลี่ยมจัตุรัส 1:1" },
  "16:9": { en: "horizontal 16:9", th: "แนวนอน 16:9" }
};

function sceneText(key, lang, s) {
  const en = {
    single: `One continuous shot: start medium-wide with the product centered ${s.set}, slowly orbit about 90° around it while gently pushing in, end on a close-up that shows its key details and finish, then settle on a clean hero frame.`,
    hero: `Hero reveal — the product sits centered ${s.set}. The camera slowly pushes in with a gentle arc while a soft light sweep moves across it, revealing its shape and surface finish.`,
    detail: `Detail close-up — macro shot gliding slowly along the product, highlighting material texture, edges, buttons, labels and build quality, shallow depth of field.`,
    use: `In use — a person's hands naturally use the product for its intended purpose in ${s.life}. Smooth tracking shot, natural light, showing how easy and convenient it is to use.`,
    benefit: `Key benefit — show the product's main function in action, exactly as described in the product details. Smooth dynamic camera move, crisp focus on the product.`,
    closing: `Closing hero shot — the product back at center ${s.set}, slow turntable rotation, clean composition with empty space at the top for adding a title later.`
  };
  const th = {
    single: `ช็อตเดียวต่อเนื่อง: เริ่มมุมกว้างพอดี สินค้าอยู่กลางเฟรม${s.set} กล้องค่อยๆ หมุนรอบสินค้าประมาณ 90° พร้อมดันเข้าใกล้ จบที่ภาพโคลสอัปเห็นรายละเอียดและผิวสัมผัสของสินค้า แล้วนิ่งที่ภาพสินค้าสวยๆ`,
    hero: `เปิดตัวสินค้า — สินค้าวางอยู่กลางเฟรม${s.set} กล้องค่อยๆ ดันเข้าเป็นแนวโค้ง มีแสงนุ่มกวาดผ่านตัวสินค้า เผยรูปทรงและผิวสัมผัส`,
    detail: `โคลสอัปรายละเอียด — ภาพมาโครเลื่อนช้าๆ ไปตามตัวสินค้า เน้นเนื้อวัสดุ ขอบ ปุ่ม ฉลาก และงานประกอบ ฉากหลังเบลอ`,
    use: `ใช้งานจริง — มือของคนกำลังใช้สินค้าตามวัตถุประสงค์จริงอย่างเป็นธรรมชาติ ใน${s.life} กล้องเคลื่อนตามอย่างนุ่มนวล แสงธรรมชาติ ให้เห็นว่าใช้งานง่ายและสะดวก`,
    benefit: `จุดเด่น — แสดงฟังก์ชันหลักของสินค้าขณะทำงาน ตรงตามรายละเอียดสินค้า กล้องเคลื่อนไหวแบบมีพลังแต่ลื่นไหล โฟกัสคมชัดที่สินค้า`,
    closing: `ปิดท้าย — สินค้ากลับมาอยู่กลางเฟรม${s.set} หมุนช้าๆ บนแท่นหมุน จัดองค์ประกอบสะอาดตา เว้นพื้นที่ด้านบนไว้ใส่ข้อความภายหลัง`
  };
  return (lang === "th" ? th : en)[key];
}

function fmt(n) { return Number.isInteger(n) ? `${n}` : n.toFixed(1); }

// 🎯 "As real as possible": the uploaded photo is the first frame; only the camera moves.
function buildFaithfulPrompt(opt) {
  const len = Number(opt.length) || 8;
  const ar = ASPECTS[opt.aspect]?.[opt.lang] || opt.aspect;
  const title = (opt.title || "").replace(/\s+/g, " ").trim();
  if (opt.lang === "th") return [
    `ทำให้รูปสินค้านี้เคลื่อนไหว — ภาพแรกของวิดีโอต้องเป็นรูปที่อัปโหลดทุกประการ`,
    `สินค้า: "${title}"`,
    ``,
    `ช็อตเดียวต่อเนื่อง ${len} วินาที ${ar} ไม่มีการตัดฉาก`,
    `กล้องดันเข้าช้ามากและนุ่มนวล มีพารัลแลกซ์เล็กน้อย (ซูมไม่เกินประมาณ 10%) แสงสตูดิโอนุ่มกวาดผ่านสินค้าช้าๆ ให้เห็นผิววัสดุตามรูปจริง`,
    ``,
    `สินค้าต้องอยู่นิ่งและเหมือนเดิมทุกประการ: รูปทรง จำนวนชิ้น สี ความใส ชิ้นส่วน ฉลาก โลโก้ ตัวอักษร และตัวเลขขนาด ต้องตรงกับรูป ห้ามเพิ่ม ลบ สลับตำแหน่ง หรือเปลี่ยนชิ้นใดๆ ห้ามใส่ของลงในสินค้า ห้ามมีมือหรือคน ห้ามเพิ่มวัตถุใหม่ ห้ามเปลี่ยนพื้นหลังหรือฉาก`,
    `ตัวอักษรและกราฟิกที่มีอยู่ในรูปต้องคมชัดและไม่เปลี่ยน ห้ามสร้างตัวอักษรใหม่`,
    ``,
    `หลีกเลี่ยง: สินค้าบิดเบี้ยว ละลาย เปลี่ยนรูป ชิ้นส่วนเกินหรือหาย เปลี่ยนเป็นสินค้าประเภทอื่น ภาพกระพริบ การตัดฉาก`
  ].join("\n");
  return [
    `Animate this exact product photo. The first frame must be the uploaded image, unchanged.`,
    `Product: "${title}"`,
    ``,
    `One continuous ${len}-second shot, ${ar}, no cuts.`,
    `Very slow, smooth camera push-in with a slight parallax (no more than about 10% zoom). Soft studio light sweeps gently across the product to reveal its real material and finish, exactly as in the photo.`,
    ``,
    `The product stays perfectly still and identical: same shape, number of pieces, colors, transparency, parts, labels, logo, printed text and dimension marks as in the image. Do not add, remove, rearrange or replace anything. Do not put anything inside the product. No hands, no people, no new objects, no new background, no scene change.`,
    `Keep all existing text and graphics in the image sharp and unchanged; do not generate any new text.`,
    ``,
    `Avoid: morphing, melting, warping, extra or missing parts, turning it into a different kind of product, flicker, cuts.`
  ].join("\n");
}

// 🎯✨ Real + dynamic: starts on the real photo (so the product is anchored), then the flat photo
// becomes a 3D product shot with camera moves, light and a short demo of what it does.
function buildDynamicPrompt(opt) {
  const len = Number(opt.length) || 8;
  const ar = ASPECTS[opt.aspect]?.[opt.lang] || opt.aspect;
  const st = STYLES[opt.style || "studio"][opt.lang === "th" ? "th" : "en"];
  const title = (opt.title || "").replace(/\s+/g, " ").trim();
  const use = (opt.desc || "").replace(/\s+/g, " ").trim().slice(0, 160);
  const t = (x) => fmt(Math.round(len * x * 10) / 10);
  if (opt.lang === "th") return [
    `เริ่มจากรูปสินค้าที่อัปโหลดทุกประการ (ภาพแรกห้ามเปลี่ยน) แล้วทำให้มีชีวิตขึ้นมา`,
    `สินค้า: "${title}"`,
    use ? `การใช้งาน/จุดเด่น: ${use}` : "",
    ``,
    `วิดีโอโฆษณา ${len} วินาที ${ar} ช็อตเดียวต่อเนื่อง มีพลังแต่ลื่นไหล`,
    `0–${t(0.25)} วิ: ภาพนิ่งค่อยๆ มีมิติ กล้องดันเข้า สินค้ากลายเป็นวัตถุ 3 มิติจริง วาง${st.set} ข้อความและกราฟิกในรูปค่อยๆ จางหาย เหลือแต่สินค้าจริง`,
    `${t(0.25)}–${t(0.75)} วิ: กล้องหมุนเป็นแนวโค้งรอบสินค้าประมาณ 45° แสงกวาดผ่านผิววัสดุ เห็นเงาสะท้อนคมชัด แสดงจุดเด่นการใช้งานจริงสั้นๆ (เช่น มือหยิบใช้อย่างเป็นธรรมชาติ หรือใส่ของที่สินค้าออกแบบมาให้ใส่)`,
    `${t(0.75)}–${len} วิ: จบด้วยภาพโคลสอัปสินค้าแบบสโลว์โมชัน พื้นหลังสะอาด`,
    ``,
    `ความเหมือนของสินค้า (สำคัญที่สุด): รูปทรง สัดส่วน สี ความใส จำนวนชิ้น ชิ้นส่วน ขา/ข้อต่อ โลโก้ ต้องเหมือนในรูปตลอดทั้งคลิป ห้ามเปลี่ยนเป็นสินค้าประเภทอื่น ห้ามเพิ่มหรือตัดชิ้นส่วน มือและของที่ใส่ได้เฉพาะตอนสาธิตการใช้งาน`,
    `ห้ามสร้างตัวอักษรหรือคำบรรยายใหม่`,
    `หลีกเลี่ยง: สินค้าบิดเบี้ยว ละลาย ชิ้นส่วนเกิน นิ้วผิดรูป ภาพกระพริบ ตัดฉาก`
  ].filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n");
  return [
    `Start exactly on the uploaded product photo (first frame unchanged), then bring it to life.`,
    `Product: "${title}"`,
    use ? `What it is for / key feature: ${use}` : "",
    ``,
    `${len}-second commercial, ${ar}, one continuous shot, energetic but smooth.`,
    `0–${t(0.25)}s: the flat photo gains depth — the camera pushes in and the product becomes a real 3D object ${st.set}; any graphics and text from the photo fade away so only the real product remains.`,
    `${t(0.25)}–${t(0.75)}s: dynamic camera arc of about 45° around the product, a light sweep across its material with crisp reflections; briefly show its key feature in real use (for example a hand using it naturally, or it holding the items it is designed for).`,
    `${t(0.75)}–${len}s: end on a slow-motion hero close-up of the product on a clean background.`,
    ``,
    `PRODUCT FIDELITY (highest priority): shape, proportions, colors, transparency, number of pieces, parts, legs/connectors and logo stay exactly as in the photo for the whole clip. Never turn it into a different kind of product, never add or remove parts. Hands and contents appear only during the short use demo.`,
    `Do not generate any new text or captions.`,
    `Avoid: morphing, melting, extra parts, distorted fingers, flicker, cuts.`
  ].filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n");
}

function buildVideoPrompt(opt) {
  if (opt.faithful === "dynamic") return buildDynamicPrompt(opt);
  if (opt.faithful) return buildFaithfulPrompt(opt);
  const { title, desc, scenes, style, aspect, lang, refFile, perScene } = opt;
  const len = Number(opt.length) || 10; // total seconds (Google Flow / Veo = 8)
  const s = STYLES[style][lang];
  const ar = ASPECTS[aspect][lang];
  const durs = SCENE_DURATIONS[scenes].map(x => Math.round(x * len / 10 * 10) / 10);
  const plan = SCENE_PLANS[scenes];
  const shortDesc = (desc || "").replace(/\s+/g, " ").trim().slice(0, 300);
  const ref = opt.forFlow
    ? (lang === "th" ? "รูปสินค้าที่แนบเป็น Ingredients ทุกรูป" : "all attached ingredient images")
    : refFile || (lang === "th" ? "รูปสินค้าที่แนบ" : "the attached product photo");

  const T = lang === "th" ? {
    product: `สินค้า: "${title}"`,
    ctx: shortDesc ? `ข้อมูลสินค้า: ${shortDesc}` : "",
    ref: opt.forFlow ? "ใช้รูปที่แนบเป็น Ingredients ทุกรูปเป็นสินค้าตัวจริง (เป็นสินค้าเดียวกันคนละมุม/รสชาติ)" : `ใช้รูปอ้างอิง (${ref}) เป็นสินค้าตัวจริง`,
    format: (n, d) => `วิดีโอโฆษณาสินค้าความยาว ${d} วินาที ${ar} ${n > 1 ? `แบ่ง ${n} ฉาก ตัดต่อเปลี่ยนฉากอย่างลื่นไหล` : "ช็อตเดียวต่อเนื่อง"} ภาพแบบภาพยนตร์ คมชัดสูง กล้องเคลื่อนไหวนุ่มนวล อารมณ์: ${s.mood} ทำให้สินค้าดูน่าสนใจและน่าใช้งาน`,
    sceneLabel: (i, a, b) => `ฉากที่ ${i} (${a}–${b} วินาที):`,
    realism: "ความสมจริงของสินค้า (สำคัญที่สุด): สินค้าต้องเหมือนรูปอ้างอิงทุกประการ — รูปทรง สัดส่วน ขนาด สี วัสดุ โลโก้ ตัวอักษร ลวดลาย และบรรจุภัณฑ์ต้องตรงกับต้นฉบับ ห้ามออกแบบใหม่ ห้ามเพิ่มหรือตัดชิ้นส่วน ห้ามเปลี่ยนสี ขนาดสินค้าเทียบกับมือและสิ่งของรอบข้างต้องสมจริง สินค้าต้องคงรูปเดิมตลอดทั้งวิดีโอ",
    avoid: "หลีกเลี่ยง: สินค้าบิดเบี้ยว ละลาย หรือเปลี่ยนรูปทรง, โลโก้หรือตัวอักษรเพี้ยน, มือหรือนิ้วผิดรูป, สินค้าซ้ำหลายชิ้น, สีเพี้ยน, ภาพกระตุก, ลายน้ำ, ข้อความหรือซับไตเติลที่ไม่ได้สั่ง",
    textGuard: "ตัวอักษรในวิดีโอ: ห้ามสร้างข้อความ ตัวอักษร คำบรรยาย ซับไตเติล หรือป้ายใดๆ ขึ้นมาใหม่ ตัวอักษรที่ปรากฏได้มีเฉพาะฉลาก/โลโก้ที่พิมพ์อยู่บนสินค้าจริง และต้องสะกดเหมือนรูปอ้างอิงทุกตัว ถ้าไม่แน่ใจให้ถ่ายมุมที่ไม่เห็นตัวอักษร",
    audio: "เสียง: ดนตรีประกอบจังหวะสนุก ทันสมัย ไม่มีเสียงพากย์ (ใส่ข้อความ/ราคาภายหลังตอนตัดต่อ)",
    perHead: (i, n, d) => `===== ฉากที่ ${i}/${n} (${d} วินาที) =====`
  } : {
    product: `Product: "${title}"`,
    ctx: shortDesc ? `Product details (for context): ${shortDesc}` : "",
    ref: opt.forFlow ? "Use all attached ingredient images as the exact product reference (they show the same product from different angles/flavors)." : `Use the reference image (${ref}) as the exact product.`,
    format: (n, d) => `${d}-second commercial product video, ${ar}, ${n > 1 ? `${n} scenes with smooth cuts/transitions` : "one continuous shot"}, cinematic, high detail, smooth stabilized camera motion. Mood: ${s.mood}. Make the product look attractive, desirable and easy to use.`,
    sceneLabel: (i, a, b) => `Scene ${i} (${a}–${b}s):`,
    realism: "PRODUCT FIDELITY (highest priority): the product must look exactly like the reference image — same shape, proportions, size, colors, materials, logo, printed text, patterns and packaging. Do not redesign, add or remove parts, or change colors. Keep realistic scale relative to hands and surroundings. The product stays consistent and unchanged in every frame.",
    avoid: "Avoid: product deformation, morphing or melting, warped logos or garbled text, extra or distorted fingers, duplicate products, color shifts, flicker, watermarks, unrequested captions or text.",
    textGuard: "ON-SCREEN TEXT: do not generate any new text, letters, captions, subtitles or signs. The only lettering allowed is the label/logo printed on the real product, spelled exactly as in the reference images; if unsure, keep the label out of focus or turned away rather than inventing letters.",
    audio: "Audio: upbeat modern background music, no voiceover (add text/price later in editing).",
    perHead: (i, n, d) => `===== Scene ${i}/${n} (${d}s) =====`
  };

  if (perScene && scenes > 1) {
    return plan.map((key, i) => [
      T.perHead(i + 1, scenes, fmt(durs[i])),
      T.product,
      T.ref,
      T.format(1, fmt(durs[i])),
      sceneText(key, lang, s),
      T.realism,
      T.avoid,
      T.textGuard
    ].join("\n")).join("\n\n");
  }

  let t = 0;
  const sceneLines = plan.map((key, i) => {
    const a = fmt(t); t += durs[i];
    return `${T.sceneLabel(i + 1, a, fmt(t))} ${sceneText(key, lang, s)}`;
  });

  return [
    T.product,
    T.ctx,
    T.ref,
    "",
    T.format(scenes, len),
    "",
    ...sceneLines,
    "",
    T.realism,
    "",
    T.avoid,
    "",
    T.textGuard,
    "",
    T.audio
  ].filter((l, i, arr) => !(l === "" && arr[i - 1] === "")).filter(l => l !== undefined).join("\n").replace(/\n{3,}/g, "\n\n");
}
