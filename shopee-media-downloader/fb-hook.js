// Runs in Facebook's own page world from the start. Facebook loads posts that appear while you
// scroll through GraphQL responses, so we read those responses and keep the progressive MP4 links
// (full videos with sound, SD and HD) in window.__smdFbVideos for the popup's scan.
(() => {
  const store = (window.__smdFbVideos = window.__smdFbVideos || {});

  function collect(text) {
    if (!text || text.indexOf("progressive_url") < 0) return;
    const re = /"progressive_urls":\[/g;
    let m;
    while ((m = re.exec(text))) {
      const tail = text.slice(m.index, m.index + 6000);
      const end = tail.indexOf("]");
      const arr = tail.slice(0, end);
      const urls = {};
      for (const u of arr.matchAll(/"progressive_url":"((?:[^"\\]|\\.)*)"[^}]*?"quality":"([A-Za-z0-9]+)"/g)) {
        try { urls[u[2].toUpperCase()] = JSON.parse('"' + u[1] + '"'); } catch (e) {}
      }
      const id = (tail.slice(end).match(/"id":"(\d{6,})"/) || [])[1] || ("v" + Object.keys(store).length);
      if (urls.HD || urls.SD) store[id] = { ...(store[id] || {}), ...urls, at: Date.now() };
    }
  }
  window.__smdFbCollect = collect;

  const of = window.fetch;
  window.fetch = async function (...args) {
    const res = await of.apply(this, args);
    try {
      const url = String(args[0]?.url || args[0] || "");
      if (/graphql|video|reel/i.test(url)) res.clone().text().then(collect).catch(() => {});
    } catch (e) {}
    return res;
  };
  const oo = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u) {
    if (/graphql|video|reel/i.test(String(u))) {
      this.addEventListener("load", () => {
        try { if (this.responseType === "" || this.responseType === "text") collect(this.responseText); } catch (e) {}
      });
    }
    return oo.apply(this, arguments);
  };
})();
