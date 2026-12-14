# packing-cam repo (PUBLIC · GitHub Pages: https://kengamp2555.github.io/packing-cam/)
KengAmp electronics shop tools. Talk to the owner in Thai. Backends (Apps Script) live in `kengamp2555/apps-script` — see its CLAUDE.md for the shop context and working rules.

**Public repo: never commit secrets, tokens, passwords, sheet IDs that grant access, or `.clasprc.json`.**

## Contents
- `index.html` — Packing Cam UI (cost/profit, noCost list, recost, refresh queue).
- `cstore/` — C-Store storefront (`index.html`, 3-level category nav) and `admin.html` (packs, priceCol, poster address).
- `photo/` — product photo tool.
- `chathub-ext/` — Chrome extension "KengAmp ผู้ช่วยร้าน" for Chat Hub (Lazada mtop / Shopee webchat in-page send, LINE OA tab, wrong-room guard, Lazada mark-read `mtop.lazada.im.web.seller.session.read`).
  Release: bump `manifest.json` + `version.json` (same version, notes) → rebuild `chathub-connector.zip` → push. The extension checks version.json and notifies.
- `shopee-media-downloader/` — separate extension (own version.json/zip).
- `taobao-momo.user.js` — Tampermonkey: Taobao/Momo → Import Tracker; on Shopee buyer site: add-shop/product panel, review helper (stars, text compose, untick show-name for every product), first image/video download (settings via Tampermonkey menu 📁 folder / 🖼️ which items, incl. `longest`). Bump `@version` every change.
- `shopee-autoexport.user.js` — Tampermonkey: Shopee export + LnwShop add-product presets (`lnwPreset`).
- `lnwstore-pos-*.user.js` — LnwShop ↔ POS helpers (`-stock` #pos=/#add= fill stock · `-sync` price/stock/weight → POS · `-add` new product · `-img` image links → POS · `-sku` #sku= fill product code · `-pid` #pidscan LnwShop ids → POS). Bump `@version` every change.

## Not in this repo
- Label extension "ฉลาก Lazada/Shopee 1 หน้า" (lz-label, latest 0.7.4) — owner keeps the zip; ask for the current zip before editing.
