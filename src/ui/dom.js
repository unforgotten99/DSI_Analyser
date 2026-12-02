/* DSI Analyzer — small DOM helpers (browser only). */
(function (root) {
  const esc = (v) => (v === null || v === undefined ? "" : String(v))
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

  const $ = (sel, el) => (el || document).querySelector(sel);
  const $$ = (sel, el) => Array.from((el || document).querySelectorAll(sel));

  function toast(msg, kind, ms) {
    const box = document.getElementById("toast");
    const t = document.createElement("div");
    t.className = `toast ${kind || ""}`;
    t.textContent = msg;
    box.appendChild(t);
    setTimeout(() => t.remove(), ms || (kind === "err" ? 7000 : 3500));
  }

  function download(data, fileName, mime) {
    const blob = data instanceof Blob ? data : new Blob([data], { type: mime || "application/octet-stream" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }

  const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

  /** Read a File as text. .dsi exports are Windows-1252; CSV/JSON are UTF-8. */
  function readText(file, encoding) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(r.error || new Error(`Could not read ${file.name}`));
      r.readAsText(file, encoding || "utf-8");
    });
  }

  function pn(v) { return v ? `<span class="pn">${esc(v)}</span>` : '<span class="muted">—</span>'; }

  function badge(text, kind) { return `<span class="badge b-${kind || "mute"}">${esc(text)}</span>`; }

  function debounce(fn, ms) {
    let t = null;
    return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  }

  /** Wire a drop zone + hidden file input. */
  function dropZone(el, accept, onFile) {
    const input = document.createElement("input");
    input.type = "file"; input.accept = accept; input.hidden = true;
    el.appendChild(input);
    el.addEventListener("click", (e) => { if (e.target !== input) input.click(); });
    input.addEventListener("change", () => { if (input.files[0]) onFile(input.files[0]); input.value = ""; });
    el.addEventListener("dragover", (e) => { e.preventDefault(); el.classList.add("over"); });
    el.addEventListener("dragleave", () => el.classList.remove("over"));
    el.addEventListener("drop", (e) => { e.preventDefault(); el.classList.remove("over"); if (e.dataTransfer.files[0]) onFile(e.dataTransfer.files[0]); });
  }

  root.DSI = root.DSI || {};
  root.DSI.dom = { esc, $, $$, toast, download, XLSX_MIME, readText, pn, badge, debounce, dropZone };
})(window);
