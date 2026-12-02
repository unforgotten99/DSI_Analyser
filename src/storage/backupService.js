/* DSI Analyzer — CDC backup records (SharePoint-ready .json) & Master DB archive. Pure (no DOM / IndexedDB). */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("../config/version.js"), require("../utils/pn.js"));
  else { root.DSI = root.DSI || {}; root.DSI.backupService = factory(root.DSI.version, root.DSI.pn); }
})(typeof globalThis !== "undefined" ? globalThis : this, function (V, PN) {
  const MASTER_FORMAT = "dsi-analyzer/master-db";

  function newCdcId(harnessShortRef, d) {
    const x = d || new Date(), p = (n) => String(n).padStart(2, "0");
    const stamp = `${x.getFullYear()}${p(x.getMonth() + 1)}${p(x.getDate())}-${p(x.getHours())}${p(x.getMinutes())}${p(x.getSeconds())}`;
    return `CDC-${stamp}${harnessShortRef ? "-" + String(harnessShortRef).replace(/[^\w-]/g, "") : ""}`;
  }

  /**
   * Build an immutable backup record.
   * @param {object} p { cdc_id, revision, session, model, rows, sampleBom, kind }
   */
  function buildBackup(p) {
    const s = p.session, h = s.header || {};
    const selected = s.selected || [];
    return {
      format: V.BACKUP_FORMAT, format_version: V.BACKUP_FORMAT_VERSION,
      backup_id: `${p.cdc_id}-r${p.revision || 1}`, cdc_id: p.cdc_id, revision: p.revision || 1, kind: p.kind || "CDC_EXPORT",
      app_version: V.APP_VERSION, created_at: new Date().toISOString(),
      user_name: h.user_name || "", project: h.project || "", harness_ref: h.harness_ref || "",
      design_pn: p.model.harness.design_pn, design_rev: p.model.harness.design_rev,
      source_dsi_filename: s.dsiName || "", source_bom_filename: s.bomName || "",
      header: h, short_ref: s.shortRef || "",
      selected_connector_nodes: selected,
      excluded_nodes: p.model.connectors.filter((c) => !selected.includes(c.node_id)).map((c) => c.node_id),
      validation_changes_log: s.changeLog || [],
      part_a_rows: p.rows,
      part_b_components: p.sampleBom ? { complete: p.sampleBom.complete, issues: p.sampleBom.issues, perRow: p.sampleBom.perRow, picking: p.sampleBom.picking } : null,
      session_state: {
        selected, connEdits: s.connEdits || {}, accEdits: s.accEdits || {}, rowEdits: s.rowEdits || {},
        validations: s.validations || {}, cavityAssignments: s.cavityAssignments || {}, qtyPerConnector: s.qtyPerConnector
      },
      inputs: { dsi_text: s.dsiText || null, bom_text: s.bomText || null }
    };
  }

  function backupFileName(rec) {
    const safe = (v) => String(v || "").replace(/[^\w.-]+/g, "_").slice(0, 40);
    return `CDC_Backup_${safe(rec.project)}_${safe(rec.harness_ref)}_${safe(rec.backup_id)}_${safe(rec.user_name)}.json`;
  }

  /** Validate an imported .json. Accepts a single backup, an array of backups, or a master-db archive. */
  function parseImport(text) {
    let data;
    try { data = JSON.parse(text); } catch (e) { throw new Error("Not a valid JSON file."); }
    if (data && data.format === MASTER_FORMAT) return { kind: "master", master: data.master, backups: data.backups || [] };
    const list = Array.isArray(data) ? data : [data];
    list.forEach((b, i) => {
      if (!b || b.format !== V.BACKUP_FORMAT) throw new Error(`Item ${i + 1} is not a DSI Analyzer CDC backup.`);
      if (!b.backup_id || !b.cdc_id || !Array.isArray(b.part_a_rows)) throw new Error(`Backup ${b.backup_id || i + 1} is incomplete.`);
    });
    return { kind: "backups", backups: list };
  }

  function buildMasterArchive(master, backups) {
    return { format: MASTER_FORMAT, app_version: V.APP_VERSION, exported_at: new Date().toISOString(), master, backups: backups || [] };
  }

  /** Merge an imported Master DB into the local one. Local entries win unless overwrite is true. */
  function mergeMaster(local, incoming, overwrite) {
    const out = JSON.parse(JSON.stringify(local));
    ["acc_rules", "catalog", "cap_rules", "connector_overrides"].forEach((k) => {
      Object.entries((incoming && incoming[k]) || {}).forEach(([key, v]) => { if (overwrite || out[k][key] === undefined) out[k][key] = v; });
    });
    return out;
  }

  return { newCdcId, buildBackup, backupFileName, parseImport, buildMasterArchive, mergeMaster, MASTER_FORMAT, isoDate: PN.isoDate };
});
