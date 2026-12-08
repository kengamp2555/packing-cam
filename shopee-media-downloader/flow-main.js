// Runs in the page's own JS world on Google Flow. While the extension is uploading
// (html[data-smd-block-file="1"]), Flow's call to open the native file dialog is swallowed
// and the file input is marked so flow.js can hand it the product images directly.
(() => {
  const orig = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () {
    if (this.type === "file" && document.documentElement.dataset.smdBlockFile === "1") {
      this.setAttribute("data-smd-captured", "1");
      if (!this.isConnected) { this.style.display = "none"; document.body.appendChild(this); }
      return;
    }
    return orig.call(this);
  };
})();
