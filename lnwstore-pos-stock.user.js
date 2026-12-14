// ==UserScript==
// @name         POS → LnwStore : กรอก "ลด / เพิ่มสินค้าในคลัง" ให้อัตโนมัติ
// @namespace    charoenstock-pos
// @version      1.3.1
// @description  เปิดลิงก์งานตัดสต็อก (#pos=) หรือรับสินค้าเข้า (#add=) จากระบบ POS แล้วสคริปต์นี้จะกรอกจำนวนที่ต้องลด / เพิ่มให้ทุกสินค้าในหน้า "แก้ไขสินค้า (หลายรายการ)" ของ LnwStore · เหลือแค่ตรวจแล้วกดบันทึก
// @match        https://a.lnwstore.com/*/inventory/product/edit*
// @run-at       document-idle
// @grant        none
// @updateURL    https://kengamp2555.github.io/packing-cam/lnwstore-pos-stock.user.js
// @downloadURL  https://kengamp2555.github.io/packing-cam/lnwstore-pos-stock.user.js
// ==/UserScript==

/*
 * วิธีทำงาน
 *  - POS ต่อท้ายลิงก์ด้วย  #pos=รหัสสินค้า:จำนวน,รหัสสินค้า:จำนวน   (ลดสต็อก)  หรือ  #add=รหัสสินค้า:จำนวน,…  (เพิ่มสต็อก/รับสินค้าเข้า)
 *    ส่วนหลัง # ไม่ถูกส่งไปที่เซิร์ฟเวอร์ใดๆ
 *  - โหมดเพิ่ม (#add=): สคริปต์หาหัวข้อ "เพิ่มสินค้าในคลัง" เอง (ลองชื่อ stock_amount_add ฯลฯ และสแกนหัวข้อที่หน้ามี) ถ้าหาไม่เจอจะแสดงรายชื่อหัวข้อที่พบ
 *  - สคริปต์รอให้หน้าโหลดสินค้าเสร็จ → เปิดหัวข้อ "ลดสินค้าในคลัง" (stock_amount_withdraw) → ใส่จำนวนให้ทุกสินค้า
 *  - แสดงแผงสรุปมุมขวาบน ให้ตรวจแล้วกด "บันทึก" (ใช้ปุ่มบันทึกเดิมของ LnwStore ก็ได้)
 *  - ไม่ได้ส่งข้อมูลไปที่ไหนนอกจากหน้า LnwStore ที่คุณล็อกอินอยู่ และไม่ได้เก็บรหัสผ่านใดๆ
 *
 * ตั้งค่า
 *  - AUTO_SAVE = true  → กรอกเสร็จแล้วกดบันทึกให้เองทันที (แนะนำให้ลองแบบ false ให้มั่นใจก่อน)
 *
 * v1.3.1: กล่อง "ลิงก์นี้ไม่มีจำนวน" ย้ายไปกลางด้านล่าง (ไม่บังปุ่ม) แบบเล็ก และหายเองใน 6 วิ · เก็บสคริปต์ใน repo packing-cam (อัปเดตอัตโนมัติ)
 */
(function () {
  'use strict';
  var AUTO_SAVE = false;
  var MODE = /[#&]add=/.test(location.hash || '') ? 'add' : (/[#&]pos=/.test(location.hash || '') ? 'pos' : (function () { try { return sessionStorage.getItem('charoenstock_pos_stock_mode') === 'add' ? 'add' : 'pos'; } catch (e) { return 'pos'; } })());
  try { sessionStorage.setItem('charoenstock_pos_stock_mode', MODE); } catch (e) {}
  var IS_ADD = MODE === 'add';
  var EDIT_KEY = 'stock_amount_withdraw'; // ลดสินค้าในคลัง (โหมดเพิ่มจะหาหัวข้อ "เพิ่มสินค้าในคลัง" เองตอนรัน)
  var ADD_KEYS = ['stock_amount_add', 'stock_amount_deposit', 'stock_amount_increase', 'stock_amount_plus', 'stock_amount_insert', 'stock_amount_receive'];
  var SS_KEY = IS_ADD ? 'charoenstock_pos_stock_plan_add' : 'charoenstock_pos_stock_plan';
  // รหัสอ้างอิงจาก POS (&n=...) ใช้ส่งผลกลับให้ POS ยืนยันเองหลังบันทึกเพิ่ม Stock สำเร็จ
  var NONCE = (function () { var m = /[#&]n=([\w-]+)/.exec(location.hash || ''); try { if (m) sessionStorage.setItem('charoenstock_pos_stock_nonce', m[1]); return m ? m[1] : (sessionStorage.getItem('charoenstock_pos_stock_nonce') || ''); } catch (e) { return m ? m[1] : ''; } })();
  var TITLE = IS_ADD ? '🛒 POS → เพิ่มสต็อก' : '🛒 POS → ลดสต็อก';

  function parsePlan() {
    var m = (IS_ADD ? /[#&]add=([^&]+)/ : /[#&]pos=([^&]+)/).exec(location.hash || '');
    var raw = m ? decodeURIComponent(m[1]) : '';
    try {
      if (raw) sessionStorage.setItem(SS_KEY, raw); else raw = sessionStorage.getItem(SS_KEY) || '';
    } catch (e) {}
    var plan = {};
    raw.split(',').forEach(function (pair) {
      var p = pair.split(':');
      var pid = String(p[0] || '').trim(), qty = Math.floor(Number(p[1]));
      if (/^\d+$/.test(pid) && qty > 0) plan[pid] = (plan[pid] || 0) + qty;
    });
    return plan;
  }

  var plan = parsePlan();
  var pids = Object.keys(plan);
  if (!pids.length) {
    // เปิดหน้าแก้สินค้าเอง (ไม่มี #pos=) → แจ้งสั้นๆ กลางด้านล่าง แล้วหายเอง ไม่บังปุ่มของ LnwStore / ปุ่มสคริปต์อื่นมุมขวาล่าง
    if (/[?&]pids=/.test(location.search)) {
      var hint = document.createElement('div');
      hint.style.cssText = 'position:fixed;bottom:12px;left:50%;transform:translateX(-50%);z-index:2147483646;max-width:420px;background:#fff8e1;border:1px solid #c77d1a;border-radius:8px;padding:5px 10px;font:12px/1.4 Tahoma,Arial,sans-serif;color:#111;box-shadow:0 3px 10px rgba(0,0,0,.15);opacity:.92;transition:opacity .6s';
      hint.innerHTML = '🛒 สคริปต์ POS พร้อม · ลิงก์นี้ไม่มีจำนวนจาก POS (#pos=) จึงไม่กรอกให้ <button style="margin-left:6px;border:0;background:#eee;border-radius:5px;padding:0 6px;cursor:pointer">ปิด</button>';
      hint.querySelector('button').onclick = function () { hint.remove(); };
      document.body.appendChild(hint);
      setTimeout(function () { hint.style.opacity = '0'; setTimeout(function () { hint.remove(); }, 700); }, 6000);
    }
    console.log('[POS-stock] no #pos= plan in URL');
    return;
  }
  console.log('[POS-stock] plan', plan);

  // หน้าเปิดมาโดยไม่มี ?pids= (เช่น ล็อกอินใหม่แล้วระบบตัดพารามิเตอร์ทิ้ง) → เติมให้เองจากแผนที่จำไว้ แล้วโหลดหน้าใหม่ 1 ครั้ง
  if (!/[?&]pids=/.test(location.search)) {
    var again = 'charoenstock_pos_stock_redirected';
    var tried = false; try { tried = sessionStorage.getItem(again) === '1'; sessionStorage.setItem(again, '1'); } catch (e) {}
    if (!tried) {
      location.replace(location.origin + location.pathname.replace(/\/?$/, '/') + '?pids=' + pids.join(',') + (IS_ADD ? '#add=' : '#pos=') + pids.map(function (k) { return k + ':' + plan[k]; }).join(',') + (NONCE ? '&n=' + NONCE : ''));
      return;
    }
  } else { try { sessionStorage.removeItem('charoenstock_pos_stock_redirected'); } catch (e) {} }

  // ---------- แผงสรุป ----------
  var panel = document.createElement('div');
  panel.id = 'pos-stock-panel';
  panel.style.cssText = 'position:fixed;top:12px;right:12px;z-index:2147483647;width:340px;max-height:80vh;overflow:auto;background:#fff;border:2px solid #1b7f4a;border-radius:12px;box-shadow:0 8px 28px rgba(0,0,0,.25);font:13px/1.5 Tahoma,Arial,sans-serif;color:#111;padding:12px';
  document.body.appendChild(panel);
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function render(title, rows, footerHtml, color) {
    panel.style.borderColor = color || '#1b7f4a';
    panel.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:14px">' + TITLE + '</b><button id="pos-close" style="border:0;background:#eee;border-radius:6px;padding:2px 8px;cursor:pointer">ปิด</button></div>' +
      '<div style="margin:6px 0;font-weight:700">' + title + '</div>' +
      (rows && rows.length ? '<table style="width:100%;border-collapse:collapse">' + rows.map(function (r) {
        return '<tr style="border-top:1px solid #eee;' + (r.bad ? 'background:#fdecea;' : '') + '"><td style="padding:4px 2px">' + esc(r.name) + '<div style="color:#777;font-size:11px">รหัส ' + esc(r.pid) + (r.note ? ' · ' + esc(r.note) : '') + '</div></td><td style="text-align:right;padding:4px 2px;white-space:nowrap"><b>−' + r.qty + '</b> ' + (r.ok ? '✅' : '⚠️') + '</td></tr>';
      }).join('') + '</table>' : '') + (footerHtml || '');
    var c = panel.querySelector('#pos-close'); if (c) c.onclick = function () { panel.remove(); };
  }
  render('กำลังรอหน้า LnwStore โหลดสินค้า…', [], '', '#c77d1a');

  // ---------- ช่วยเหลือ ----------
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function store() { return window.vm && window.vm.$store ? window.vm.$store : null; }
  async function waitFor(cond, timeoutMs, stepMs) {
    var t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) { try { if (cond()) return true; } catch (e) {} await sleep(stepMs || 300); }
    return false;
  }

  // โหมดเพิ่ม Stock: หลังกดบันทึก รอให้ LnwShop อัปเดตคงเหลือตามที่คาด แล้วส่งผลกลับไปให้ POS (หน้าที่เปิดลิงก์มา) ยืนยันให้เอง
  function setStatus(html, color) {
    var b = panel.querySelector('#pos-status');
    if (!b) { b = document.createElement('div'); b.id = 'pos-status'; b.style.cssText = 'margin-top:8px;padding:6px 8px;border-radius:8px;font-size:12.5px;font-weight:700'; panel.appendChild(b); }
    b.style.background = color === 'red' ? '#fdecea' : color === 'green' ? '#e6f6ec' : '#fff8e1'; b.style.color = color === 'red' ? '#b3261e' : color === 'green' ? '#17663a' : '#8a5a00'; b.innerHTML = html;
  }
  function watchSave(okRows) {
    var s = store(), st = s && s.state, t0 = Date.now();
    if (!st || !okRows.length) return;
    setStatus('⏳ รอ LnwShop บันทึกและอัปเดตคงเหลือ…');
    var timer = setInterval(function () {
      var saved = okRows.every(function (r) { var p = st.products && st.products[r.pid]; var b = p && p.props ? Number(p.props.balance) : NaN; return r.before !== null && Number.isFinite(b) && b === (IS_ADD ? r.before + r.qty : r.before - r.qty); });
      if (saved && !st.is_loading) { clearInterval(timer); finishSave('saved', okRows); }
      else if (Date.now() - t0 > 25000) { clearInterval(timer); finishSave('unverified', okRows); }
    }, 500);
  }
  function balsOf(okRows) {
    var o = {}, s = store(), st = s && s.state;
    okRows.forEach(function (r) { var p = st && st.products && st.products[r.pid]; var b = p && p.props ? Number(p.props.balance) : NaN; if (Number.isFinite(b)) o[r.pid] = b; });
    return o;
  }
  function finishSave(status, okRows) {
    var ok = status === 'saved';
    if (!NONCE || !window.opener) {
      // บอกสาเหตุให้ชัด: 1) ลิงก์ไม่มี &n= (ไฟล์ POS เก่า/ลิงก์เก่า)  2) LnwShop ตัดการเชื่อมกลับหน้า POS (window.opener ว่าง)
      var why = !NONCE ? 'สาเหตุ: ลิงก์ที่เปิดไม่มีรหัสอ้างอิง (&n=) → อัปโหลด POS เวอร์ชันล่าสุด แล้วกดปุ่มลิงก์ใหม่จาก POS' : 'สาเหตุ: เบราว์เซอร์/LnwShop ตัดการเชื่อมกลับไปหน้า POS (window.opener ว่าง)';
      console.log('[POS-stock] no handshake · nonce=' + (NONCE || '(none)') + ' · opener=' + (window.opener ? 'yes' : 'null') + ' · crossOriginIsolated=' + window.crossOriginIsolated);
      setStatus((ok ? '✅ LnwShop บันทึกแล้ว' : '⚠️ ยังยืนยันผลการบันทึกไม่ได้ (ตรวจข้อความของ LnwStore)') + ' · ไม่พบหน้า POS ที่เปิดลิงก์มา → กลับไปกด “✔ ยืนยันว่าเพิ่ม Stock แล้ว” ใน POS เอง<div style="font-weight:400;font-size:11.5px;margin-top:3px">' + why + '</div>', ok ? 'green' : 'red'); return;
    }
    var acked = false;
    window.addEventListener('message', function (ev) {
      var d = ev.data; if (!d || d.type !== 'charoenstock-stockadd-ack' || d.nonce !== NONCE) return;
      acked = true; setStatus((d.ok ? '✔ ' : '⚠️ ') + esc(d.text || ''), d.ok ? 'green' : 'red');
    });
    try { window.opener.postMessage({ type: 'charoenstock-stockadd', nonce: NONCE, status: status, pids: okRows.map(function (r) { return r.pid; }), bals: balsOf(okRows), mode: MODE }, '*'); } catch (e) {}
    setStatus((ok ? '✅ LnwShop บันทึกแล้ว · ' : '⚠️ ยังยืนยันผลการบันทึกไม่ได้ · ') + 'ส่งผลกลับไปที่ POS…', ok ? 'green' : 'red');
    setTimeout(function () { if (!acked) setStatus('⚠️ POS ไม่ตอบกลับ (หน้า POS อาจถูกปิด/รีเฟรช) → กลับไปกด “✔ ยืนยันว่าเพิ่ม Stock แล้ว” ใน POS เอง', 'red'); }, 10000);
  }

  async function run() {
    // รอระบบหน้าเว็บพร้อม แล้วเปิดหัวข้อ "ลดสินค้าในคลัง" ก่อน (เบราว์เซอร์ใหม่ยังไม่มีหัวข้อที่เลือกไว้ → หน้าจะเด้งให้เลือกข้อมูล)
    await waitFor(function () { return store(); }, 30000);
    var s = store();
    console.log('[POS-stock] store=' + !!s);
    if (!s) { render('❌ ไม่พบระบบหน้าเว็บของ LnwStore (หน้าอาจเปลี่ยนรูปแบบ หรือยังไม่ได้ล็อกอิน) — ใช้วิธีกรอกเองตามรายการด้านล่าง', pids.map(function (p) { return { pid: p, name: '', qty: plan[p], ok: false }; }), '', '#b3261e'); return; }
    var st = s.state;
    await waitFor(function () { return !st.is_loading; }, 30000);
    if (IS_ADD) {
      // หาหัวข้อ "เพิ่มสินค้าในคลัง": ลองชื่อที่น่าจะเป็น + ชื่อ stock_amount_* ที่สแกนเจอในหน้า (ไม่เอาที่เป็นการลด)
      var found = {}, seen = [], nodes = 0;
      (function scan(o, d) {
        if (!o || typeof o !== 'object' || d > 4 || nodes > 30000 || seen.indexOf(o) >= 0) return; seen.push(o); nodes++;
        var ks = []; try { ks = Object.keys(o); } catch (e) { return; }
        ks.forEach(function (k) { if (/^stock_amount/.test(k)) found[k] = 1; var v; try { v = o[k]; } catch (e) { return; } if (typeof v === 'string' && /^stock_amount_[a-z_]+$/.test(v)) found[v] = 1; else if (v && typeof v === 'object') scan(v, d + 1); });
      })(st, 0);
      var cands = ADD_KEYS.slice();
      Object.keys(found).forEach(function (k) { if (!/withdraw|reduce|decrease|minus|remove/.test(k) && cands.indexOf(k) < 0) cands.push(k); });
      var chosen = '';
      for (var ci = 0; ci < cands.length && !chosen; ci++) {
        var ck = cands[ci];
        if ((st.edit_keys || []).indexOf(ck) < 0) await s.dispatch('set_edit_keys', (st.edit_keys || []).concat([ck]));
        try { if (window.__lnw__ && window.__lnw__.box && window.__lnw__.box.hide) window.__lnw__.box.hide(); } catch (e) {}
        if (await waitFor(function () { return !st.is_loading && st.loaded_edit_keys && st.loaded_edit_keys[ck]; }, 6000)) chosen = ck;
        else { try { await s.dispatch('set_edit_keys', (st.edit_keys || []).filter(function (x) { return x !== ck; })); } catch (e) {} }
      }
      console.log('[POS-stock] add candidates', cands, 'chosen', chosen, 'found', Object.keys(found));
      if (!chosen) { render('❌ หาหัวข้อ "เพิ่มสินค้าในคลัง" ในหน้านี้ไม่เจอ · กรอกเองตามรายการ<br><span style="font-size:11px;color:#777">หัวข้อ stock ที่พบ: ' + esc(Object.keys(found).join(', ') || 'ไม่พบ') + ' (ส่งข้อความนี้ให้ผู้พัฒนาได้)</span>', pids.map(function (pp) { return { pid: pp, name: '', qty: plan[pp], note: 'เพิ่ม ' + plan[pp], bad: false }; }), '', '#c62828'); return; }
      EDIT_KEY = chosen;
    }
    if ((st.edit_keys || []).indexOf(EDIT_KEY) < 0) {
      await s.dispatch('set_edit_keys', (st.edit_keys || []).concat([EDIT_KEY]));
      try { if (window.__lnw__ && window.__lnw__.box && window.__lnw__.box.hide) window.__lnw__.box.hide(); } catch (e) {} // ปิดหน้าต่าง "เลือกข้อมูลที่ต้องการแก้ไข"
    }
    var ready = await waitFor(function () {
      return !st.is_loading && st.loaded_edit_keys && st.loaded_edit_keys[EDIT_KEY] && pids.every(function (p) { return st.products && st.products[p]; });
    }, 60000);
    console.log('[POS-stock] ready=' + ready + ' products:', Object.keys(st.products || {}), 'edit_keys:', st.edit_keys);

    var rows = [], okCount = 0;
    for (var i = 0; i < pids.length; i++) {
      var pid = pids[i], qty = plan[pid], p = st.products && st.products[pid];
      var row = { pid: pid, qty: qty, name: '', ok: false, bad: false, note: '', before: null };
      if (!p) { row.note = 'ไม่พบสินค้านี้ในหน้า'; row.bad = true; rows.push(row); continue; }
      row.name = (p.props && p.props.name) || '';
      try {
        if (typeof window.can_edit === 'function' && !window.can_edit(p, EDIT_KEY, st)) { row.note = 'สินค้านี้แก้สต็อกในหน้านี้ไม่ได้ (มีแบบสินค้า/เซต)'; row.bad = true; rows.push(row); continue; }
      } catch (e) {}
      await s.dispatch('set_edit', { product_id: p.id, edit_key: EDIT_KEY, value: qty });
      var now = st.products[pid] && st.products[pid].edits ? st.products[pid].edits[EDIT_KEY] : undefined;
      row.ok = Number(now) === qty;
      var bal = p.props && Number(p.props.balance); row.before = Number.isFinite(bal) ? bal : null;
      if (Number.isFinite(bal)) { if (IS_ADD) row.note = 'คงเหลือ ' + bal + ' → ' + (bal + qty); else { row.note = 'คงเหลือ ' + bal + ' → ' + (bal - qty); if (qty > bal) { row.bad = true; row.note += ' (ลดเกินคงเหลือ!)'; } } }
      if (!row.ok) { row.note = (row.note ? row.note + ' · ' : '') + 'กรอกไม่สำเร็จ'; row.bad = true; } else okCount++;
      rows.push(row);
    }

    var allOk = okCount === pids.length && !rows.some(function (r) { return r.bad; });
    var footer = '<div style="margin-top:8px;color:#555;font-size:12px">ตรวจจำนวนในตาราง LnwStore แล้วกดบันทึก · บันทึกเสร็จ ' + (IS_ADD ? 'POS จะยืนยันว่าเพิ่ม Stock แล้วให้เอง (ถ้าหน้า POS ที่เปิดลิงก์มายังเปิดค้างอยู่) ไม่งั้นกด “✔ ยืนยันว่าเพิ่ม Stock แล้ว” ในใบสั่งซื้อของ POS' : '“✔ ตัดสต็อกแล้ว” ใน POS') + '</div>' +
      '<button id="pos-save" style="margin-top:8px;width:100%;border:0;border-radius:8px;background:#1b7f4a;color:#fff;font-weight:700;padding:9px;cursor:pointer">💾 บันทึก' + (IS_ADD ? 'เพิ่ม' : 'ลด') + 'สต็อก (' + okCount + ' รายการ)</button>';
    render(allOk ? '✅ กรอกให้ครบ ' + okCount + ' รายการแล้ว' : '⚠️ กรอกได้ ' + okCount + '/' + pids.length + ' รายการ — ตรวจแถวสีแดง', rows, footer, allOk ? '#1b7f4a' : '#b3261e');
    var btn = panel.querySelector('#pos-save');
    if (btn) btn.onclick = function () {
      if (okCount < pids.length && !confirm('มีบางรายการกรอกไม่สำเร็จ ต้องการบันทึกเฉพาะที่กรอกแล้วใช่ไหม?')) return;
      try { window.vm.save_edit(); if (IS_ADD || NONCE) watchSave(rows.filter(function (r) { return r.ok; })); btn.textContent = 'ส่งคำสั่งบันทึกแล้ว — ดูข้อความยืนยันของ LnwStore'; btn.disabled = true; sessionStorage.removeItem(SS_KEY); }
      catch (e) { alert('กดบันทึกอัตโนมัติไม่ได้ — กดปุ่ม “บันทึก” ของ LnwStore เอง'); }
    };
    if (AUTO_SAVE && allOk && btn) btn.click();
  }

  run().catch(function (e) {
    render('❌ เกิดข้อผิดพลาด: ' + esc(e && e.message ? e.message : e) + ' — กรอกเองตามรายการ', pids.map(function (p) { return { pid: p, name: '', qty: plan[p], ok: false }; }), '', '#b3261e');
  });
})();
