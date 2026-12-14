// ==UserScript==
// @name         LnwStore → POS : เก็บลิงก์รูปสินค้า
// @namespace    charoenstock-pos
// @version      1.3.0
// @description  เปิดลิงก์จากปุ่ม "ดึงรูปจาก LnwShop" ในหน้า "เติมข้อมูลสินค้า" ของระบบ POS แล้วสคริปต์นี้จะอ่านลิงก์ "รูปเต็ม" ของสินค้า (ได้หลายรูป) จากหน้า LnwStore สะสมไว้ ให้กดคัดลอกไปวางใน POS
// @match        https://a.lnwstore.com/*/inventory/product/edit*
// @run-at       document-idle
// @grant        none
// @updateURL    https://kengamp2555.github.io/packing-cam/lnwstore-pos-img.user.js
// @downloadURL  https://kengamp2555.github.io/packing-cam/lnwstore-pos-img.user.js
// ==/UserScript==

/*
 * วิธีทำงาน
 *  - POS เปิดลิงก์หน้าแก้ไขสินค้า (ชุดละ 40 สินค้า) ต่อท้ายด้วย  #img
 *  - สคริปต์รออ่านสินค้าในหน้า แล้วหา "ลิงก์รูป" (…lnwfile.com…) ของแต่ละสินค้า (สูงสุด 8 รูป · รูปแรก = หน้าปก)
 *  - เลือก "รูปเต็ม" (เหมือนรูปที่เปิดจากปุ่ม ดูภาพ) ไม่เอารูปย่อ:
 *      1) ถ้าข้อมูลรูปมีลิงก์หลายขนาด เลือกลิงก์ที่เป็นรูปเต็มก่อน
 *      2) ถ้าเหลือแต่รูปย่อ (…/_resize/ขนาด/ขนาด/…) จะลองแปลงเป็นลิงก์รูปเต็ม แล้วทดสอบโหลดจริง
 *         ถ้าโหลดได้และไม่เล็กกว่ารูปย่อ จึงใช้ลิงก์รูปเต็ม · ถ้าไม่ได้ จะใช้รูปย่อเดิมและแจ้งในแผง
 *  - ถ้าข้อมูลสินค้ายังมีแค่รูปย่อรูปเดียว สคริปต์จะลองเปิดหัวข้อ "ภาพสินค้า" ของหน้าเอง เพื่อให้ได้รูปครบทุกรูป
 *  - สะสมไว้ในเบราว์เซอร์ (เปิดหลายลิงก์ต่อกันได้) · กด "คัดลอกทั้งหมด" แล้วนำไปวางที่ POS
 *  - โหมด "ทั้งหมด" (#imgall=รหัส,รหัส,…&n=รหัสรอบ): เก็บชุดแรก แล้วเปิดชุดถัดไปให้เองทีละ 40 สินค้าจนครบ (มีปุ่มหยุด)
 *    เมื่อครบ ส่งข้อมูลกลับไปหน้า POS ที่เปิดลิงก์มา (postMessage) ให้ POS บันทึกให้เอง · ถ้าส่งกลับไม่ได้ ยังกด "คัดลอกทั้งหมด" ได้
 *  - ไม่ได้ส่งข้อมูลไปที่ไหนเอง และไม่แก้ข้อมูลใน LnwStore
 *
 * ถ้าได้รูปไม่ถูกต้อง: กด "คัดลอกข้อมูลวินิจฉัย" ที่แผง แล้วส่งข้อความนั้นมาให้ปรับสคริปต์
 * IMAGE_KEY: ระบุชื่อช่องรูปเองได้ ถ้าสคริปต์เลือกผิดช่อง (เช่น 'images')
 */
(function () {
  'use strict';
  var IMAGE_KEY = '';
  var FLAG = 'charoenstock_pos_img_on', STORE = 'charoenstock_pos_img_data', QKEY = 'charoenstock_pos_img_queue';
  var PER = 40, STALE_MS = 10 * 60 * 1000;
  var on = /[#&]img(all=|\b)/.test(location.hash || '');
  try { if (on) sessionStorage.setItem(FLAG, '1'); else on = sessionStorage.getItem(FLAG) === '1'; } catch (e) {}
  if (!on) return;

  var URL_RE = /https?:\/\/[^\s"'<>\\]*lnwfile\.com\/[^\s"'<>\\]+/ig;
  var PRIORITY = ['image', 'images', 'picture', 'pictures', 'photo', 'photos', 'cover', 'thumbnail', 'thumb', 'img'];
  var MAX_IMAGES = 8;
  // รูปย่อของ LnwShop เช่น https://e.lnwfile.com/_/e/_resize/200/200/lj/77/xz.jpg  →  รูปเต็ม https://e.lnwfile.com/lj77xz.jpg
  var RESIZE_RE = /^(https?:\/\/[^\/]+)\/(?:.*\/)?_resize(?:_images)?\/\d+\/\d+\/(.+)$/i;
  var IMG_EDIT_KEYS = ['images', 'image', 'photos', 'pictures', 'gallery'];

  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function load() { try { return JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch (e) { return {}; } }
  function save(o) { try { localStorage.setItem(STORE, JSON.stringify(o)); } catch (e) {} }
  function loadQ() { try { var q = JSON.parse(localStorage.getItem(QKEY) || 'null'); return q && q.active && Date.now() - (q.ts || 0) < STALE_MS ? q : null; } catch (e) { return null; } }
  function saveQ(q) { try { if (q) { q.ts = Date.now(); localStorage.setItem(QKEY, JSON.stringify(q)); } else localStorage.removeItem(QKEY); } catch (e) {} }
  function allText() { var d = load(); return Object.keys(d).map(function (k) { return k + '\t' + [].concat(d[k]).join('\t'); }).join('\n'); }
  // เริ่มโหมดทั้งหมด: #imgall=รหัส,… → ชุดนี้ = รหัสใน ?pids= ที่เหลือเข้าคิว · ล้างของเก่าที่สะสมไว้
  (function startAll() {
    var m = /[#&]imgall=([^&]*)/.exec(location.hash || ''); if (!m) return;
    var all = []; try { all = decodeURIComponent(m[1]).split(',').map(function (x) { return x.trim(); }).filter(function (x) { return /^[A-Za-z0-9_.\-]+$/.test(x); }); } catch (e) {}
    var cur = {}; ((/[?&]pids=([^&#]*)/.exec(location.search) || [])[1] || '').split(',').forEach(function (x) { cur[decodeURIComponent(x)] = 1; });
    var rest = all.filter(function (x) { return !cur[x]; }), nm = /[#&]n=([A-Za-z0-9]{6,40})/.exec(location.hash || '');
    save({}); saveQ({ active: true, q: rest, total: all.length, batches: 1 + Math.ceil(rest.length / PER), done: 1, n: nm ? nm[1] : '' });
    try { history.replaceState(null, '', location.pathname + location.search + '#img'); } catch (e) {}
  })();

  // ---------- หาลิงก์รูปทั้งหมดพร้อมตำแหน่ง (path) ในข้อมูลสินค้า ----------
  function collect(v, path, depth, budget, out) {
    if (budget.n-- <= 0 || depth > 5 || v == null) return;
    if (typeof v === 'string') { var re = new RegExp(URL_RE.source, 'ig'), m; while ((m = re.exec(v))) out.push({ path: path, url: m[0] }); return; }
    if (Array.isArray(v)) { v.forEach(function (x, i) { collect(x, path + '.' + i, depth + 1, budget, out); }); return; }
    if (typeof v === 'object') Object.keys(v).forEach(function (k) { collect(v[k], path ? path + '.' + k : k, depth + 1, budget, out); });
  }
  // ให้คะแนนลิงก์: ยิ่งสูงยิ่งน่าจะเป็นรูปเต็ม
  function score(e) {
    var k = e.path.split('.').pop().toLowerCase(), s = 0;
    if (/orig|full|large|big|raw|source|master|src|file|path|url|link/.test(k)) s += 3;
    if (/thumb|small|mini|tiny|preview|icon|medium|resize|^s_|^tn/.test(k)) s -= 3;
    if (RESIZE_RE.test(e.url)) s -= 5;
    return s;
  }
  function deriveOriginal(u) {
    var m = RESIZE_RE.exec(u); if (!m) return '';
    var rest = m[2], dot = rest.lastIndexOf('.'); if (dot < 0) return '';
    return m[1] + '/' + rest.slice(0, dot).replace(/\//g, '') + rest.slice(dot);
  }
  // ทดสอบโหลดรูปจริง (ใส่ window.__posImgProbe เพื่อทดสอบในเครื่องได้)
  function probe(url) {
    if (typeof window.__posImgProbe === 'function') return window.__posImgProbe(url);
    return new Promise(function (resolve) {
      var im = new Image(), done = false;
      function fin(v) { if (!done) { done = true; resolve(v); } }
      im.onload = function () { fin({ ok: true, w: im.naturalWidth, h: im.naturalHeight }); };
      im.onerror = function () { fin({ ok: false, w: 0, h: 0 }); };
      setTimeout(function () { fin({ ok: false, w: 0, h: 0 }); }, 8000);
      im.src = url;
    });
  }
  function entriesOf(p) {
    var props = p && p.props ? p.props : {}, keys = Object.keys(props);
    var order = (IMAGE_KEY ? [IMAGE_KEY] : []).concat(PRIORITY.filter(function (k) { return keys.indexOf(k) >= 0; }));
    var all = [], key = '';
    for (var i = 0; i < order.length && !all.length; i++) { collect(props[order[i]], order[i], 0, { n: 400 }, all); if (all.length) key = order[i]; }
    // ช่องรูปที่เปิดเพิ่มภายหลังอาจอยู่ใน edits หรือที่อื่นของสินค้า
    var extra = [];
    if (p && p.edits) extra.push(['edits', p.edits]);
    if (p) Object.keys(p).forEach(function (k) { if (k !== 'props' && k !== 'edits') extra.push([k, p[k]]); });
    var gallery = [];
    extra.forEach(function (e) { collect(e[1], e[0], 0, { n: 400 }, gallery); });
    if (gallery.length > all.length) { all = gallery; key = 'edits/' + (gallery[0].path.split('.')[0]); }
    for (var j = 0; j < keys.length && !all.length; j++) { collect(props[keys[j]], keys[j], 0, { n: 400 }, all); if (all.length) key = keys[j]; }
    return { entries: all, key: key };
  }
  function totalUrls(st) {
    var n = 0; Object.keys(st.products || {}).forEach(function (id) { n += entriesOf(st.products[id]).entries.length; });
    return n;
  }
  // ถ้ายังมีแค่รูปย่อรูปเดียว ลองเปิดหัวข้อรูปภาพของหน้า (เหมือนเลือกคอลัมน์ "ภาพสินค้า") แล้วดูว่ามีรูปเพิ่มไหม
  async function openImageKey(s, st) {
    var ids = Object.keys(st.products || {}), before = totalUrls(st), tried = [];
    if (ids.length && before > ids.length) return { key: '(มีรูปครบแล้ว)', tried: tried };
    for (var i = 0; i < IMG_EDIT_KEYS.length; i++) {
      var k = IMG_EDIT_KEYS[i]; tried.push(k);
      try {
        if ((st.edit_keys || []).indexOf(k) < 0) await s.dispatch('set_edit_keys', (st.edit_keys || []).concat([k]));
        var t0 = Date.now();
        while (Date.now() - t0 < 4000 && (st.is_loading || !(st.loaded_edit_keys && st.loaded_edit_keys[k]))) await sleep(300);
        await sleep(400);
      } catch (e) { continue; }
      if (totalUrls(st) > before) return { key: k, tried: tried };
    }
    return { key: '', tried: tried };
  }
  // เลือกรูปต่อ "ภาพ" (กลุ่มเดียวกัน = ออบเจ็กต์รูปเดียวกัน) แล้วลองแปลงรูปย่อเป็นรูปเต็ม
  async function resolveImages(p) {
    var r = entriesOf(p), groups = {}, order = [];
    r.entries.forEach(function (e) {
      var seg = e.path.split('.'), g = /^\d+$/.test(seg[seg.length - 1]) ? e.path : (seg.slice(0, -1).join('.') || e.path);
      if (!groups[g]) { groups[g] = []; order.push(g); }
      groups[g].push(e);
    });
    var urls = [], notes = { derived: 0, kept: 0, thumb: 0 };
    for (var i = 0; i < order.length && urls.length < MAX_IMAGES; i++) {
      var list = groups[order[i]].slice().sort(function (a, b) { return score(b) - score(a); }), best = list[0].url;
      if (RESIZE_RE.test(best)) {
        var cand = deriveOriginal(best), ok = false;
        if (cand) {
          var a = await probe(cand), b = await probe(best);
          ok = a.ok && a.w >= (b.ok ? b.w : 0);
        }
        if (ok) { best = cand; notes.derived++; } else { notes.kept++; }
        if (RESIZE_RE.test(best)) notes.thumb++;
      }
      if (urls.indexOf(best) < 0) urls.push(best);
    }
    return { urls: urls, key: r.key, notes: notes, entries: r.entries };
  }

  var panel = document.createElement('div');
  panel.id = 'pos-img-panel';
  panel.style.cssText = 'position:fixed;top:12px;right:12px;z-index:2147483647;width:340px;max-height:80vh;overflow:auto;background:#fff;border:2px solid #1b6bd1;border-radius:12px;box-shadow:0 8px 28px rgba(0,0,0,.25);padding:12px;font:13px/1.45 system-ui,sans-serif;color:#222';
  document.body.appendChild(panel);
  var diagText = '';
  function render(title, extra, color) {
    var n = Object.keys(load()).length;
    panel.style.borderColor = color || '#1b6bd1';
    panel.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center"><b>🖼 LnwStore → รูปสินค้า</b><button id="pi-x" style="border:0;background:#eee;border-radius:6px;cursor:pointer">✕</button></div>' +
      '<div style="margin:6px 0;font-weight:700">' + title + '</div>' + (extra || '') +
      '<div style="margin-top:8px;padding-top:8px;border-top:1px solid #eee">สะสมไว้แล้ว <b>' + n + '</b> สินค้า' +
      '<button id="pi-copy" style="margin-top:6px;width:100%;border:0;border-radius:8px;background:#1b6bd1;color:#fff;font-weight:700;padding:9px;cursor:pointer"' + (n ? '' : ' disabled') + '>📋 คัดลอกทั้งหมด (' + n + ')</button>' +
      '<button id="pi-clear" style="margin-top:6px;width:100%;border:1px solid #ccc;border-radius:8px;background:#fff;padding:7px;cursor:pointer">🗑 ล้างที่สะสมไว้</button>' +
      (diagText ? '<button id="pi-diag" style="margin-top:6px;width:100%;border:1px solid #ccc;border-radius:8px;background:#fff;padding:7px;cursor:pointer">🩺 คัดลอกข้อมูลวินิจฉัย (ส่งให้ผู้พัฒนา)</button>' : '') +
      '<div style="color:#666;font-size:11px;margin-top:6px">เปิดลิงก์ถัดไปจาก POS ได้เลย แล้วค่อยคัดลอกทีเดียว → กลับไปวางในกล่อง “ดึงรูปจาก LnwShop” ในหน้าเติมข้อมูลสินค้า</div></div>';
    panel.querySelector('#pi-x').onclick = function () { panel.remove(); };
    panel.querySelector('#pi-clear').onclick = function () { if (confirm('ล้างรูปที่สะสมไว้ทั้งหมด?')) { save({}); render(title, extra, color); } };
    function copyText(text, b, okMsg) {
      function done(ok) { b.textContent = ok ? okMsg : '⚠️ คัดลอกไม่ได้ — เลือกข้อความด้านล่างแล้วคัดลอกเอง'; if (!ok) { var ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'width:100%;height:120px;margin-top:6px'; b.parentNode.appendChild(ta); ta.select(); } }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); }); else done(false);
    }
    panel.querySelector('#pi-copy').onclick = function () {
      var d = load();
      copyText(Object.keys(d).map(function (k) { return k + '\t' + [].concat(d[k]).join('\t'); }).join('\n'), this, '✅ คัดลอกแล้ว — ไปวางที่ POS');
    };
    var dg = panel.querySelector('#pi-diag'); if (dg) dg.onclick = function () { copyText(diagText, this, '✅ คัดลอกข้อมูลวินิจฉัยแล้ว'); };
  }
  render('กำลังรอหน้า LnwStore โหลดสินค้า…', '', '#c77d1a');

  async function run() {
    var t0 = Date.now();
    while (Date.now() - t0 < 30000 && !(window.vm && window.vm.$store)) await sleep(300);
    var s = window.vm && window.vm.$store;
    if (!s) { render('❌ ไม่พบระบบหน้าเว็บของ LnwStore (ยังไม่ได้ล็อกอิน หรือหน้าเปลี่ยนรูปแบบ)', '', '#b42318'); return; }
    var st = s.state;
    t0 = Date.now();
    while (Date.now() - t0 < 60000 && (st.is_loading || !st.products || !Object.keys(st.products).length)) await sleep(400);
    await sleep(800);
    var opened = await openImageKey(s, st);
    var ids = Object.keys(st.products || {}), d = load(), found = 0, miss = [], keyCount = {}, tot = { derived: 0, kept: 0, thumb: 0 }, first = null, diag = [];
    render('กำลังตรวจรูปเต็ม… (' + ids.length + ' สินค้า)', '', '#c77d1a');
    for (var i = 0; i < ids.length; i++) {
      var r = await resolveImages(st.products[ids[i]]);
      if (r.urls.length) { d[ids[i]] = r.urls; found++; keyCount[r.key] = (keyCount[r.key] || 0) + 1; if (!first) first = r.urls; } else miss.push(ids[i]);
      tot.derived += r.notes.derived; tot.kept += r.notes.kept; tot.thumb += r.notes.thumb;
      if (diag.length < 3) diag.push('# สินค้า ' + ids[i] + ' เลือก: ' + r.urls.join(' | ') + '\n' + r.entries.map(function (e) { return e.path + ' = ' + e.url; }).join('\n'));
    }
    save(d);
    var keys = ids.length && st.products[ids[0]].props ? Object.keys(st.products[ids[0]].props) : [];
    var p0 = ids.length ? st.products[ids[0]] : null;
    diagText = 'POS-img v1.3.0\nprops keys: ' + keys.join(', ') + '\nedit_keys: ' + (st.edit_keys || []).join(', ') + '\nloaded_edit_keys: ' + Object.keys(st.loaded_edit_keys || {}).join(', ') + '\nproduct keys: ' + (p0 ? Object.keys(p0).join(', ') : '') + '\nedits keys: ' + (p0 && p0.edits ? Object.keys(p0.edits).join(', ') : '') + '\nopen image key: ' + (opened.key || '(ไม่พบ)') + ' (ลอง ' + opened.tried.join(',') + ')\n\n' + diag.join('\n\n');
    var extra = '<div style="font-size:12px;color:#555">ช่องที่ใช้: ' + esc(Object.keys(keyCount).join(', ') || '-') + (opened.key ? ' · เปิดหัวข้อรูป: ' + esc(opened.key) : '') + '</div>';
    if (tot.derived) extra += '<div style="font-size:12px;color:#1b7f4a">แปลงรูปย่อเป็นรูปเต็มสำเร็จ ' + tot.derived + ' รูป</div>';
    if (tot.thumb) extra += '<div style="margin-top:4px;font-size:12px;color:#b42318">⚠️ ยังเป็นรูปย่อ ' + tot.thumb + ' รูป (แปลงเป็นรูปเต็มไม่ได้) — กด “คัดลอกข้อมูลวินิจฉัย” แล้วส่งให้ผู้พัฒนา</div>';
    if (first) extra += '<div id="pi-prev" style="display:flex;gap:4px;flex-wrap:wrap;margin-top:6px">' + first.slice(0, 4).map(function (u) { return '<a href="' + esc(u) + '" target="_blank" rel="noopener" title="เปิดดูรูป"><img src="' + esc(u) + '" style="width:64px;height:64px;object-fit:contain;background:#f1f1f1;border-radius:6px"></a>'; }).join('') + '</div><div style="font-size:11px;color:#666">ตัวอย่างรูปของสินค้าแรก — คลิกเพื่อเปิดดูขนาดจริง</div>';
    if (miss.length) extra += '<div style="margin-top:6px;font-size:12px;color:#b42318">ไม่พบรูป ' + miss.length + ' สินค้า (รหัส Lnw: ' + esc(miss.slice(0, 8).join(', ')) + (miss.length > 8 ? '…' : '') + ')</div>';
    if (!found) extra += '<div style="margin-top:6px;font-size:11px;color:#555;word-break:break-all"><b>props ที่พบ</b>: ' + esc(keys.join(', ')) + '</div>';
    console.log('[POS-img] found', found, 'missing', miss, 'notes', tot);
    var q = loadQ(); if (q) { q.missed = (q.missed || 0) + miss.length; q.thumb = (q.thumb || 0) + tot.thumb; saveQ(q); }
    render(found ? '✅ เก็บรูปได้ ' + found + '/' + ids.length + ' สินค้าในหน้านี้' : '⚠️ ไม่พบลิงก์รูปในหน้านี้', extra, found && !tot.thumb ? '#1b7f4a' : '#c77d1a');
    if (q) await chain(q);
  }
  // โหมดทั้งหมด: นับถอยหลังแล้วเปิดชุดถัดไปในแท็บนี้ (กดหยุดได้) · ครบแล้วส่งกลับไปหน้า POS
  async function chain(q) {
    var stopped = false, n = Object.keys(load()).length;
    if (!q.q.length) {
      q.active = false; saveQ(null);
      var done = '🎉 ครบทุกชุดแล้ว · เก็บรูปได้ ' + n + ' สินค้า' + (q.missed ? ' (ไม่พบรูป ' + q.missed + ')' : '') + (q.thumb ? ' · ยังเป็นรูปย่อ ' + q.thumb + ' รูป' : ''), text = allText();
      if (q.n && window.opener && !window.opener.closed && text) {
        render(done, '<div id="pi-send" style="font-size:12px;color:#1b6bd1">📨 กำลังส่งข้อมูลกลับไปหน้า POS…</div>', '#1b7f4a');
        var acked = false;
        window.addEventListener('message', function (ev) {
          var d = ev.data; if (!d || d.type !== 'charoenstock-img-ack' || d.nonce !== q.n) return;
          acked = true; var el = panel.querySelector('#pi-send');
          if (el) { el.style.color = d.ok ? '#1b7f4a' : '#b42318'; el.textContent = (d.ok ? '✅ POS บันทึกให้แล้ว: ' : '⚠️ POS บันทึกไม่สำเร็จ: ') + (d.msg || '') + (d.ok ? '' : ' — คัดลอกไปวางเองได้'); }
        });
        try { window.opener.postMessage({ type: 'charoenstock-img', nonce: q.n, text: text }, '*'); } catch (e) {}
        await sleep(60000);
        if (!acked) { var el2 = panel.querySelector('#pi-send'); if (el2) { el2.style.color = '#b42318'; el2.textContent = '⚠️ POS ไม่ตอบกลับ (อาจปิดหน้าไปแล้ว) — กด “คัดลอกทั้งหมด” แล้วไปวางที่ POS เอง'; } }
        return;
      }
      render(done, '<div style="font-size:12px;color:#555">กด “คัดลอกทั้งหมด” ด้านล่าง แล้วไปวางที่ POS</div>', '#1b7f4a');
      return;
    }
    var box = document.createElement('div'); box.style.cssText = 'margin-top:8px;padding:8px;border:1px dashed #1b6bd1;border-radius:8px;background:#f2f7fd';
    panel.insertBefore(box, panel.children[2] || null);
    box.innerHTML = '<div id="pi-prog"></div><button id="pi-stop" style="margin-top:6px;width:100%;border:1px solid #b42318;color:#b42318;background:#fff;border-radius:8px;padding:6px;cursor:pointer">⏹ หยุด</button>';
    box.querySelector('#pi-stop').onclick = function () { stopped = true; q.active = false; saveQ(null); box.innerHTML = '<b style="color:#b42318">หยุดแล้ว</b> — เก็บไว้ ' + Object.keys(load()).length + ' สินค้า (ยังไม่ครบ) · คัดลอกที่มีอยู่ได้ หรือกดปุ่มในหน้า POS เพื่อเริ่มใหม่'; };
    for (var sec = 2; sec > 0 && !stopped; sec--) { box.querySelector('#pi-prog').innerHTML = '⏳ ชุดที่ ' + (q.done + 1) + '/' + q.batches + ' · เหลือ ' + q.q.length + ' สินค้า · เปิดชุดถัดไปใน ' + sec + ' วิ'; await sleep(1000); }
    if (stopped) return;
    var next = q.q.slice(0, PER); q.q = q.q.slice(PER); q.done++; saveQ(q);
    location.href = location.origin + location.pathname + '?pids=' + next.map(encodeURIComponent).join(',') + '#img';
  }
  run().catch(function (e) {
    render('❌ เกิดข้อผิดพลาด: ' + esc(e && e.message ? e.message : e), '', '#b42318');
    var q = loadQ(); if (q) { q.missed = (q.missed || 0) + 1; chain(q); }
  });
})();
