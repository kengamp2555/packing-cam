// ==UserScript==
// @name         LnwStore → POS : สแกนรหัส LnwShop (pids) เพื่อจับคู่ SKU
// @namespace    charoenstock-pos
// @version      1.0.0
// @description  เปิดจากปุ่ม "ดึงรหัส LnwShop (AO)" ในหน้า POS แล้วสคริปต์จะไล่เปิดหน้าแก้ไขสินค้าทีละชุด (เลข pids ตั้งแต่ START ถึง END) อ่าน "รหัสสินค้า" ของแต่ละสินค้า แล้วส่งกลับไปให้ POS จับคู่กับ SKU Seller (คอลัมน์ BI) และบันทึกลงคอลัมน์ AO
// @match        https://a.lnwstore.com/*/inventory/product/edit*
// @run-at       document-idle
// @grant        none
// @updateURL    https://kengamp2555.github.io/packing-cam/lnwstore-pos-pid.user.js
// @downloadURL  https://kengamp2555.github.io/packing-cam/lnwstore-pos-pid.user.js
// ==/UserScript==

/*
 * วิธีทำงาน
 *  - POS เปิดลิงก์ ?pids=<ชุดแรก 40 เลข>#pidscan=START-END&n=รหัสยืนยัน
 *  - สคริปต์อ่าน รหัสสินค้า (props.code) ของทุกสินค้าที่โหลดได้ในหน้า → สะสมไว้ในเบราว์เซอร์ → เปิดชุดถัดไป (ชุดละ 40 เลข) จนครบช่วง (มีปุ่มหยุด)
 *  - เลข pids ที่ไม่มีสินค้า จะถูกข้ามเอง (ไม่ต้องรอนาน)
 *  - ครบแล้วส่งข้อมูลกลับไปที่หน้า POS (postMessage) · POS จะจับคู่กับ SKU Seller แล้วบันทึกให้เอง
 *    (ถ้าแท็บ POS ปิดไปแล้ว กด "คัดลอกทั้งหมด" ไปวางที่ POS เองได้ · รูปแบบ: รหัส LnwShop [TAB] รหัสสินค้า)
 *  - ไม่ได้ส่งข้อมูลไปที่ไหนเอง และไม่แก้ข้อมูลใน LnwStore
 *
 * CODE_KEY: ชื่อช่อง "รหัสสินค้า" ใน LnwStore (ปกติ 'code') · ถ้าไม่ตรงกด "คัดลอกข้อมูลวินิจฉัย" ส่งมาปรับ
 */
(function () {
  'use strict';
  var CODE_KEY = 'code';
  var FLAG = 'charoenstock_pos_pid_on', STORE = 'charoenstock_pos_pid_data', QKEY = 'charoenstock_pos_pid_queue';
  var PER = 40, STALE_MS = 5 * 60 * 1000, GAP_MS = 1200;
  var on = /[#&]pidscan\b/.test(location.hash || '');
  try { if (on) sessionStorage.setItem(FLAG, '1'); else on = sessionStorage.getItem(FLAG) === '1'; } catch (e) {}
  if (!on) return;

  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function load() { try { return JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch (e) { return {}; } }
  function save(o) { try { localStorage.setItem(STORE, JSON.stringify(o)); } catch (e) {} }
  function loadQ() { try { var q = JSON.parse(localStorage.getItem(QKEY) || 'null'); return q && q.active && Date.now() - (q.ts || 0) < STALE_MS ? q : null; } catch (e) { return null; } }
  function saveQ(q) { try { if (q) { q.ts = Date.now(); localStorage.setItem(QKEY, JSON.stringify(q)); } else localStorage.removeItem(QKEY); } catch (e) {} }
  function allText() { var d = load(); return Object.keys(d).map(function (k) { return k + '\t' + String(d[k]).replace(/[\t\r\n]+/g, ' '); }).join('\n'); }

  // เริ่มสแกน: #pidscan=START-END&n=… → คิว = เลขที่เหลือ (ชุดนี้ใช้ ?pids= แล้ว) · ล้างข้อมูลเก่า
  (function startScan() {
    var m = /[#&]pidscan=(\d+)-(\d+)/.exec(location.hash || ''); if (!m) return;
    var a = Math.min(+m[1], +m[2]), b = Math.max(+m[1], +m[2]);
    if (b - a > 20000) b = a + 20000;
    var cur = {}; ((/[?&]pids=([^&#]*)/.exec(location.search) || [])[1] || '').split(',').forEach(function (x) { cur[decodeURIComponent(x)] = 1; });
    var nm = /[#&]n=([A-Za-z0-9]{6,40})/.exec(location.hash || ''), rest = [];
    for (var i = a; i <= b; i++) if (!cur[String(i)]) rest.push(i);
    save({}); saveQ({ active: true, from: a, to: b, next: rest.length ? rest[0] : b + 1, total: b - a + 1, batches: 1 + Math.ceil(rest.length / PER), done: 1, n: nm ? nm[1] : '', empty: 0, failed: 0 });
    try { history.replaceState(null, '', location.pathname + location.search + '#pidscan'); } catch (e) {}
  })();

  var panel = document.createElement('div');
  panel.id = 'pos-pid-panel';
  panel.style.cssText = 'position:fixed;top:12px;right:12px;z-index:2147483647;width:340px;max-height:80vh;overflow:auto;background:#fff;border:2px solid #7a3fd1;border-radius:12px;box-shadow:0 8px 28px rgba(0,0,0,.25);padding:12px;font:13px/1.45 system-ui,sans-serif;color:#222';
  document.body.appendChild(panel);
  var diagText = '';
  function copyText(text, b, okMsg) {
    function done(ok) { b.textContent = ok ? okMsg : '⚠️ คัดลอกไม่ได้ — เลือกข้อความเองแล้วคัดลอก'; if (!ok) { var ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'width:100%;height:80px;margin-top:6px'; panel.appendChild(ta); ta.select(); } }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); }); else done(false);
  }
  function render(title, extra, color) {
    var n = Object.keys(load()).length;
    panel.style.borderColor = color || '#7a3fd1';
    panel.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center"><b>🔑 LnwStore → รหัส LnwShop</b><button id="pp-x" style="border:0;background:#eee;border-radius:6px;cursor:pointer">✕</button></div>' +
      '<div style="margin:6px 0;font-weight:700">' + title + '</div>' + (extra || '') +
      '<div style="margin-top:8px;padding-top:8px;border-top:1px solid #eee">สะสมไว้แล้ว <b>' + n + '</b> สินค้า' +
      '<button id="pp-copy" style="margin-top:6px;width:100%;border:0;border-radius:8px;background:#7a3fd1;color:#fff;font-weight:700;padding:9px;cursor:pointer"' + (n ? '' : ' disabled') + '>📋 คัดลอกทั้งหมด (' + n + ')</button>' +
      (diagText ? '<button id="pp-diag" style="margin-top:6px;width:100%;border:1px solid #ccc;border-radius:8px;background:#fff;padding:7px;cursor:pointer">🩺 คัดลอกข้อมูลวินิจฉัย</button>' : '') + '</div>';
    panel.querySelector('#pp-x').onclick = function () { panel.remove(); };
    panel.querySelector('#pp-copy').onclick = function () { copyText(allText(), this, '✅ คัดลอกแล้ว — ไปวางที่ POS'); };
    var dg = panel.querySelector('#pp-diag'); if (dg) dg.onclick = function () { copyText(diagText, this, '✅ คัดลอกข้อมูลวินิจฉัยแล้ว'); };
  }
  render('กำลังรอหน้า LnwStore โหลดสินค้า…', '', '#c77d1a');

  async function run() {
    var t0 = Date.now();
    while (Date.now() - t0 < 30000 && !(window.vm && window.vm.$store)) await sleep(300);
    var s = window.vm && window.vm.$store;
    if (!s) { render('❌ ไม่พบระบบหน้าเว็บของ LnwStore (ยังไม่ได้ล็อกอิน หรือหน้าเปลี่ยนรูปแบบ)', '', '#b42318'); return; }
    var st = s.state, q = loadQ();
    // รอโหลดเสร็จ · ถ้าชุดนี้ไม่มีสินค้าเลย (เลขว่าง) โหลดเสร็จแล้วรอสั้น ๆ แล้วไปต่อ
    t0 = Date.now();
    while (Date.now() - t0 < 60000 && st.is_loading) await sleep(300);
    var t1 = Date.now();
    while (Date.now() - t1 < 6000 && (!st.products || !Object.keys(st.products).length)) await sleep(300);
    await sleep(500);
    var ids = Object.keys(st.products || {}), d = load(), got = 0, noCode = [];
    ids.forEach(function (id) {
      var p = st.products[id], props = (p && p.props) || {}, c = props[CODE_KEY];
      if (c === undefined || c === null || String(c).trim() === '') { noCode.push(id); return; }
      d[id] = String(c).trim(); got++;
    });
    save(d);
    if (q) { if (!ids.length) q.empty = (q.empty || 0) + 1; saveQ(q); }
    var p0 = ids.length ? st.products[ids[0]] : null;
    diagText = 'POS-pid v1.0.0\ncode key: ' + CODE_KEY + '\nproducts in page: ' + ids.length + '\nprops keys: ' + Object.keys((p0 && p0.props) || {}).join(', ') + '\n' +
      ids.slice(0, 5).map(function (id) { var pr = (st.products[id] && st.products[id].props) || {}; return '# ' + id + ' name=' + pr.name + ' code=' + JSON.stringify(pr.code) + ' sku=' + JSON.stringify(pr.sku); }).join('\n');
    var extra = ids.length ? '' : '<div style="font-size:12px;color:#666">ชุดนี้ไม่มีสินค้า (เลขว่าง) — ข้าม</div>';
    if (noCode.length) extra += '<div style="font-size:12px;color:#c77d1a">สินค้าที่ไม่มี "รหัสสินค้า" ' + noCode.length + ' รายการ (รหัส Lnw: ' + esc(noCode.slice(0, 6).join(', ')) + (noCode.length > 6 ? '…' : '') + ')</div>';
    console.log('[POS-pid] page products', ids.length, 'with code', got);
    render(ids.length ? '✅ อ่านรหัสสินค้าได้ ' + got + '/' + ids.length + ' ในหน้านี้' : 'ไม่มีสินค้าในชุดนี้', extra, ids.length ? '#1b7f4a' : '#c77d1a');
    if (q) await chain(q);
  }
  async function chain(q) {
    var stopped = false;
    if (q.next > q.to) {
      q.active = false; saveQ(null);
      var n = Object.keys(load()).length, text = allText();
      var done = '🎉 สแกนครบ ' + q.from + '–' + q.to + ' · พบ ' + n + ' สินค้า' + (q.empty ? ' (ชุดว่าง ' + q.empty + ')' : '');
      if (q.n && window.opener && !window.opener.closed && text) {
        render(done, '<div id="pp-send" style="font-size:12px;color:#7a3fd1">📨 กำลังส่งข้อมูลกลับไปหน้า POS…</div>', '#1b7f4a');
        var acked = false;
        window.addEventListener('message', function (ev) {
          var d = ev.data; if (!d || d.type !== 'charoenstock-pid-ack' || d.nonce !== q.n) return;
          acked = true; var el = panel.querySelector('#pp-send');
          if (el) { el.style.color = d.ok ? '#1b7f4a' : '#b42318'; el.textContent = (d.ok ? '✅ POS บันทึกให้แล้ว: ' : '⚠️ POS บันทึกไม่สำเร็จ: ') + (d.msg || '') + (d.ok ? '' : ' — กด “คัดลอกทั้งหมด” ไปวางที่ POS เอง'); }
        });
        try { window.opener.postMessage({ type: 'charoenstock-pid', nonce: q.n, text: text }, '*'); } catch (e) {}
        await sleep(20000);
        if (!acked) { var el2 = panel.querySelector('#pp-send'); if (el2) { el2.style.color = '#b42318'; el2.textContent = '⚠️ POS ไม่ตอบกลับ (อาจปิดหน้าไปแล้ว) — กด “คัดลอกทั้งหมด” แล้วไปวางที่ POS'; } }
        return;
      }
      render(done, '<div style="font-size:12px;color:#555">กด “คัดลอกทั้งหมด” ด้านล่าง แล้วไปวางที่ POS</div>', '#1b7f4a');
      return;
    }
    var box = document.createElement('div'); box.style.cssText = 'margin-top:8px;padding:8px;border:1px dashed #7a3fd1;border-radius:8px;background:#f6f1fd';
    panel.insertBefore(box, panel.children[2] || null);
    box.innerHTML = '<div id="pp-prog"></div><button id="pp-stop" style="margin-top:6px;width:100%;border:1px solid #b42318;color:#b42318;background:#fff;border-radius:8px;padding:6px;cursor:pointer">⏹ หยุด</button>';
    box.querySelector('#pp-stop').onclick = function () { stopped = true; q.active = false; saveQ(null); box.innerHTML = '<b style="color:#b42318">หยุดแล้ว</b> — เก็บไว้ ' + Object.keys(load()).length + ' สินค้า · กด “คัดลอกทั้งหมด” ไปวางที่ POS ได้'; };
    var left = q.to - q.next + 1;
    box.querySelector('#pp-prog').innerHTML = '⏳ ชุดที่ ' + (q.done + 1) + '/' + q.batches + ' · เหลือเลข ' + left + ' · เปิดชุดถัดไปใน ' + (GAP_MS / 1000).toFixed(1) + ' วินาที…';
    await sleep(GAP_MS);
    if (stopped) return;
    var next = []; for (var i = q.next; i <= q.to && next.length < PER; i++) next.push(i);
    q.next = next[next.length - 1] + 1; q.done++; saveQ(q);
    location.href = location.origin + location.pathname + '?pids=' + next.join(',') + '#pidscan';
  }
  run().catch(function (e) {
    render('❌ เกิดข้อผิดพลาด: ' + esc(e && e.message ? e.message : e), '', '#b42318');
    var q = loadQ(); if (q) { q.failed = (q.failed || 0) + 1; chain(q); }
  });
})();
