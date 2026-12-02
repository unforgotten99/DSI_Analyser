/* DSI Analyzer — part-number & value normalisation helpers (pure). */
(function (root, factory) {
  const mod = factory();
  if (typeof module === "object" && module.exports) module.exports = mod;
  else { root.DSI = root.DSI || {}; root.DSI.pn = mod; }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  /** Trim; map empty / "-" / "nan" / "none" / "null" to null. */
  function cleanVal(v) {
    if (v === null || v === undefined) return null;
    const s = String(v).trim();
    if (!s || ["-", "nan", "none", "null", "nat"].includes(s.toLowerCase())) return null;
    return s;
  }

  /** Leoni legacy "NA123456" -> "P123456". */
  function normalizeLeoniPN(pn) {
    const s = cleanVal(pn);
    if (!s) return null;
    if (/^NA\d{6,}$/i.test(s)) return "P" + s.slice(2);
    return s;
  }

  /** True when the value looks like a Leoni SAP (P/4) number. Used for validation flags only. */
  function isLeoniSAPPN(pn) {
    const s = cleanVal(pn);
    return !!s && /^(P\d{6,}|NA\d{6,})$/i.test(s);
  }

  /** Upper-cased key for map lookups; null for empty. */
  function pnKey(pn) {
    const s = cleanVal(pn);
    return s ? s.toUpperCase() : null;
  }

  /** Parse "1.0", "2", "6.0E-4", "2,5" -> number; null when not numeric. */
  function parseQty(v) {
    const s = cleanVal(v);
    if (!s) return null;
    const n = Number(s.replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }

  /** Default short harness reference used in CDC col F "(ref: …)": last 3 digits ("24565116" -> "116"). */
  function shortHarnessRef(ref) {
    const s = cleanVal(ref);
    if (!s) return "";
    const digits = s.match(/(\d+)/);
    if (!digits) return s;
    return digits[1].length > 3 ? digits[1].slice(-3) : digits[1];
  }

  /** "Leoni, Customer, Supplier" joined, skipping blanks & duplicates. */
  function joinRefs(...refs) {
    const out = [];
    refs.forEach((r) => { const s = cleanVal(r); if (s && !out.includes(s)) out.push(s); });
    return out.join(", ");
  }

  /** Natural compare for cavity numbers ("2" < "10", "A1" < "B1"). */
  function comparePins(a, b) {
    const na = Number(a), nb = Number(b);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
    return String(a).localeCompare(String(b), undefined, { numeric: true });
  }

  function isoDate(d) {
    const x = d || new Date(), p = (n) => String(n).padStart(2, "0");
    return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`;
  }

  function isoDateTime(d) {
    const x = d || new Date(), p = (n) => String(n).padStart(2, "0");
    return `${isoDate(x)} ${p(x.getHours())}:${p(x.getMinutes())}:${p(x.getSeconds())}`;
  }

  return { cleanVal, normalizeLeoniPN, isLeoniSAPPN, pnKey, parseQty, shortHarnessRef, joinRefs, comparePins, isoDate, isoDateTime };
});
