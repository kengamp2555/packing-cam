// ==UserScript==
// @name         POS → LnwStore : กรอก "รหัสสินค้า" ให้อัตโนมัติ
// @namespace    charoenstock-pos
// @version      1.0.0
// @description  เปิดลิงก์จากหน้า "เติม/แก้ข้อมูลสินค้า" ของระบบ POS แล้วสคริปต์นี้จะกรอกรหัสสินค้า (SKU) ลงช่องรหัสสินค้าของ LnwStore ให้ตรวจแล้วกดบันทึกเอง
// @match        https://a.lnwstore.com/*/inventory/product/edit*
// @run-at       document-idle
// @grant        none
// @updateURL    https://kengamp2555.github.io/packing-cam/lnwstore-pos-sku.user.js
// @downloadURL  https://kengamp2555.github.io/packing-cam/lnwstore-pos-sku.user.js
// ==/UserScript==

/*
 * วิธีทำงาน
 *  - POS ต่อท้ายลิงก์ด้วย  #sku=รหัสLnw:รหัสสินค้า,รหัสLnw:รหัสสินค้า   (ส่วนหลัง # ไม่ถูกส่งไปเซิร์ฟเวอร์)
 *  - สคริปต์รอให้หน้าโหลดสินค้าเสร็จ → เปิดหัวข้อแก้ไข "รหัสสินค้า" → กรอกให้ทุกตัว
 *  - แสดงแผงสรุปมุมขวาบน (รหัสเดิม → รหัสใหม่) ให้ตรวจแล้วกด "บันทึก"
 *  - ไม่ได้ส่งข้อมูลไปที่ไหนนอกจากหน้า LnwStore ที่คุณล็อกอินอยู่
 *
 * ตั้งค่า
 *  - FORCE_KEY: ถ้าสคริปต์หาชื่อช่อง "รหัสสินค้า" ของ LnwStore ไม่เจอ ให้ดูชื่อที่แผงแจ้ง (หัวข้อ "ชื่อช่องที่พบ") แล้วใส่ที่นี่
 *  - AUTO_SAVE = true → กรอกเสร็จแล้วกดบันทึกให้เอง (แนะนำให้ลองแบบ false ก่อน)
 */
(function () {
  'use strict';
  var AUTO_SAVE = false;
  var FORCE_KEY = '';                                   // เช่น 'code'
  var CANDIDATE_KEYS = ['code', 'sku', 'product_code', 'productcode', 'barcode'];
  var SS_KEY = 'charoenstock_pos_sku_plan';

  function parsePlan() {
    var m = /[#&]sku=([^&]+)/.exec(location.hash || '');
    var raw = m ? m[1] : '';
    try {
      if (raw) sessionStorage.setItem(SS_KEY, raw); else raw = sessionStorage.getItem(SS_KEY) || '';
    } catch (e) {}
    var plan = {}, order = [];
    raw.split(',').forEach(function (pair) {
      var i = pair.indexOf(':'); if (i < 0) return;
      var pid, code;
      try { pid = decodeURIComponent(pair.slice(0, i)).trim(); code = decodeURIComponent(pair.slice(i + 1)).trim(); } catch (e) { return; }
      if (/^[A-Za-z0-9_.\-]+$/.test(pid) && code) { if (!(pid in plan)) order.push(pid); plan[pid] = code; }
    });
    return { plan: plan, pids: order };
  }

  var parsed = parsePlan(), plan = parsed.plan, pids = parsed.pids;
  if (!pids.length) { console.log('[POS-sku] no #sku= plan in URL'); return; }
  console.log('[POS-sku] plan', plan);

  // เปิดมาโดยไม่มี ?pids= (เช่น ล็อกอินใหม่แล้วระบบตัดพารามิเตอร์ทิ้ง) → พาไปหน้าที่ถูกต้อง 1 ครั้ง
  if (!/[?&]pids=/.test(location.search)) {
    var again = 'charoenstock_pos_sku_redirected', tried = false;
    try { tried = sessionStorage.getItem(again) === '1'; sessionStorage.setItem(again, '1'); } catch (e) {}
    if (!tried) {
      location.replace(location.origin + location.pathname.replace(/\/?$/, '/') + '?pids=' + pids.join(',') + '#sku=' + pids.map(function (k) { return encodeURIComponent(k) + ':' + encodeURIComponent(plan[k]); }).join(','));
      return;
    }
  } else { try { sessionStorage.removeItem('charoenstock_pos_sku_redirected'); } catch (e) {} }

  var panel = document.createElement('div');
  panel.id = 'pos-sku-panel';
  panel.style.cssText = 'position:fixed;top:12px;right:12px;z-index:2147483647;width:360px;max-height:80vh;overflow:auto;background:#fff;border:2px solid #1b7f4a;border-radius:12px;box-shadow:0 8px 28px rgba(0,0,0,.25);padding:10px 12px;font:13px/1.5 Tahoma,Arial,sans-serif;color:#222';
  document.body.appendChild(panel);
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function render(title, rows, footerHtml, color) {
    panel.style.borderColor = color || '#1b7f4a';
    panel.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:14px">🏷 POS → รหัสสินค้า</b><button id="pos-close" style="border:0;background:none;font-size:18px;cursor:pointer">✕</button></div>' +
      '<div style="margin:6px 0;font-weight:700">' + title + '</div>' +
      (rows && rows.length ? '<table style="width:100%;border-collapse:collapse">' + rows.map(function (r) {
        return '<tr style="border-top:1px solid #eee;' + (r.bad ? 'background:#fdecea;' : '') + '"><td style="padding:4px 2px">' + esc(r.name) + '<div style="color:#777;font-size:11px">รหัส Lnw ' + esc(r.pid) + '</div></td><td style="padding:4px 2px;text-align:right;white-space:nowrap"><b>' + esc(r.code) + '</b><div style="color:#777;font-size:11px">' + esc(r.note) + '</div></td></tr>';
      }).join('') + '</table>' : '') + (footerHtml || '');
    var c = panel.querySelector('#pos-close'); if (c) c.onclick = function () { panel.remove(); };
  }
  render('กำลังรอหน้า LnwStore โหลดสินค้า…', [], '', '#c77d1a');

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function store() { return window.vm && window.vm.$store ? window.vm.$store : null; }
  async function waitFor(cond, timeoutMs, stepMs) {
    var t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) { try { if (cond()) return true; } catch (e) {} await sleep(stepMs || 300); }
    return false;
  }

  async function run() {
    await waitFor(function () { return store(); }, 30000);
    var s = store();
    if (!s) { render('❌ ไม่พบระบบหน้าเว็บของ LnwStore (หน้าอาจเปลี่ยนรูปแบบ หรือยังไม่ได้ล็อกอิน) — กรอกรหัสเองตามรายการ', pids.map(function (p) { return { pid: p, code: plan[p], name: '', note: '', bad: false }; }), '', '#c62828'); return; }
    var st = s.state;
    await waitFor(function () { return !st.is_loading && st.products && pids.every(function (p) { return st.products[p]; }); }, 60000);
    var firstP = st.products && st.products[pids[0]];
    var propKeys = firstP && firstP.props ? Object.keys(firstP.props) : [];
    var editKey = FORCE_KEY || '';
    if (!editKey) { for (var i = 0; i < CANDIDATE_KEYS.length && !editKey; i++) if (propKeys.indexOf(CANDIDATE_KEYS[i]) >= 0) editKey = CANDIDATE_KEYS[i]; }

    // เปิดหัวข้อแก้ไข (ถ้ายังไม่เปิด) แล้วรอโหลด · ถ้ายังไม่รู้ชื่อช่อง ลองไล่ตามรายชื่อที่คาดไว้
    async function openKey(k) {
      if ((st.edit_keys || []).indexOf(k) < 0) {
        await s.dispatch('set_edit_keys', (st.edit_keys || []).concat([k]));
        try { if (window.__lnw__ && window.__lnw__.box && window.__lnw__.box.hide) window.__lnw__.box.hide(); } catch (e) {}
      }
      return waitFor(function () { return !st.is_loading && st.loaded_edit_keys && st.loaded_edit_keys[k]; }, 15000);
    }
    var opened = false;
    if (editKey) opened = await openKey(editKey);
    else {
      for (var j = 0; j < CANDIDATE_KEYS.length && !opened; j++) { if (await openKey(CANDIDATE_KEYS[j])) { opened = true; editKey = CANDIDATE_KEYS[j]; } }
    }
    console.log('[POS-sku] editKey=' + editKey + ' opened=' + opened + ' propKeys:', propKeys, 'edit_keys:', st.edit_keys);
    if (!editKey || !opened) {
      render('❌ หาช่อง "รหัสสินค้า" ของ LnwStore ไม่เจอ — กรอกเองตามรายการ หรือส่งข้อความด้านล่างให้ผู้ดูแลระบบ',
        pids.map(function (p) { return { pid: p, code: plan[p], name: (st.products && st.products[p] && st.products[p].props && st.products[p].props.name) || '', note: '', bad: false }; }),
        '<div style="margin-top:8px;font-size:11px;color:#555;word-break:break-all"><b>ชื่อช่องที่พบ</b> props: ' + esc(propKeys.join(', ')) + '<br>edit_keys: ' + esc((st.edit_keys || []).join(', ')) + '</div>', '#c62828');
      return;
    }

    var rows = [], okCount = 0;
    for (var n = 0; n < pids.length; n++) {
      var pid = pids[n], code = plan[pid], p = st.products && st.products[pid];
      var row = { pid: pid, code: code, name: '', ok: false, bad: false, note: '' };
      if (!p) { row.note = 'ไม่พบสินค้านี้ในหน้า'; row.bad = true; rows.push(row); continue; }
      row.name = (p.props && p.props.name) || '';
      try { if (typeof window.can_edit === 'function' && !window.can_edit(p, editKey, st)) { row.note = 'สินค้านี้แก้รหัสในหน้านี้ไม่ได้'; row.bad = true; rows.push(row); continue; } } catch (e) {}
      var old = p.props ? p.props[editKey] : undefined;
      await s.dispatch('set_edit', { product_id: p.id, edit_key: editKey, value: code });
      var now = st.products[pid] && st.products[pid].edits ? st.products[pid].edits[editKey] : undefined;
      row.ok = String(now) === String(code);
      row.note = (old !== undefined && old !== null && String(old) !== '') ? (String(old) === code ? 'เหมือนเดิม' : 'เดิม ' + old) : 'เดิม: ว่าง';
      if (!row.ok) { row.note += ' · กรอกไม่สำเร็จ'; row.bad = true; } else okCount++;
      rows.push(row);
    }
    var allOk = okCount === pids.length && !rows.some(function (r) { return r.bad; });
    var footer = '<div style="margin-top:8px;color:#555;font-size:12px">ตรวจรหัสในตาราง LnwStore แล้วกดบันทึก · ช่องที่ใช้: <b>' + esc(editKey) + '</b></div>' +
      '<button id="pos-save" style="margin-top:8px;width:100%;border:0;border-radius:8px;background:#1b7f4a;color:#fff;font-weight:700;padding:9px;cursor:pointer">💾 บันทึกรหัสสินค้า</button>';
    render(allOk ? '✅ กรอกครบ ' + okCount + ' รายการแล้ว' : '⚠️ กรอกได้ ' + okCount + '/' + pids.length + ' รายการ — ตรวจรายการสีแดง', rows, footer, allOk ? '#1b7f4a' : '#c77d1a');
    var btn = panel.querySelector('#pos-save');
    if (btn) btn.onclick = function () {
      if (okCount < pids.length && !confirm('มีบางรายการกรอกไม่สำเร็จ ต้องการบันทึกเฉพาะที่กรอกแล้วใช่ไหม?')) return;
      try { window.vm.save_edit(); btn.textContent = 'ส่งคำสั่งบันทึกแล้ว — ดูข้อความยืนยันของ LnwStore'; btn.disabled = true; }
      catch (e) { alert('กดบันทึกอัตโนมัติไม่ได้ — กดปุ่ม “บันทึก” ของ LnwStore เอง'); }
    };
    if (AUTO_SAVE && allOk && btn) btn.click();
  }

  run().catch(function (e) {
    render('❌ เกิดข้อผิดพลาด: ' + esc(e && e.message ? e.message : e) + ' — กรอกเองตามรายการ', pids.map(function (p) { return { pid: p, code: plan[p], name: '', note: '', bad: false }; }), '', '#c62828');
  });
})();
