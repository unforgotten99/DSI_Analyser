/* DSI Analyzer — version & feature registry.
   Loaded as a classic <script> (browser, attaches to window.DSI) or required from Node (tests). */
(function (root, factory) {
  const mod = factory();
  if (typeof module === "object" && module.exports) module.exports = mod;
  else { root.DSI = root.DSI || {}; root.DSI.version = mod; }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const APP_VERSION = "2.0.0";
  const DB_SCHEMA_VERSION = 2;
  const BACKUP_FORMAT = "dsi-analyzer/cdc-backup";
  const BACKUP_FORMAT_VERSION = 1;

  const FEATURES = {
    pairedImport: { since: "2.0.0", desc: "DSI + CompBOM paired import & reconciliation" },
    dustCapSplit: { since: "2.0.0", desc: "Per-connector <node>_cap test-module rows" },
    tmMerge: { since: "2.0.0", desc: "Merge identical TM specifications (ignores cavity plugs)" },
    validationGate: { since: "2.0.0", desc: "Mandatory human validation before export" },
    cdcOrderForm: { since: "2.0.0", desc: "AA3118 Ver 6.0 Order Form export (C/F/G/H/J only)" },
    sampleBom: { since: "2.0.0", desc: "Part B warehouse sample list (3 samples / TM row)" },
    cdcBackup: { since: "2.0.0", desc: "Portable CDC backup .json (SharePoint-ready)" }
  };

  return { APP_VERSION, DB_SCHEMA_VERSION, BACKUP_FORMAT, BACKUP_FORMAT_VERSION, FEATURES };
});
