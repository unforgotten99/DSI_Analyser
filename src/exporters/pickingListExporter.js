/* DSI Analyzer — Part B warehouse picking list export (.xlsx with 2 sheets, and .csv). Pure. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./xlsxWriter.js"), require("../config/version.js"));
  else { root.DSI = root.DSI || {}; root.DSI.pickingListExporter = factory(root.DSI.xlsxWriter, root.DSI.version); }
})(typeof globalThis !== "undefined" ? globalThis : this, function (X, V) {
  const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="3"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font><font><b/><sz val="13"/><name val="Arial"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDAE1FF"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFC2C6D8"/></left><right style="thin"><color rgb="FFC2C6D8"/></right><top style="thin"><color rgb="FFC2C6D8"/></top><bottom style="thin"><color rgb="FFC2C6D8"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="6">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

  const PICK_HEAD = ["Category", "Leoni P/N", "Customer P/N", "Supplier P/N", "Qty to pick", "Unit", "CompBOM group", "Harness BOM qty", "Used by TM"];
  const pickCells = (p) => [p.category, p.leoni_pn, p.customer_pn, p.supplier_pn, p.qty, p.unit || "Each", p.bom_group, p.harness_bom_qty, p.used_by.join(" ; ")];

  const refs = (r) => (r ? [r.leoni_pn, r.customer_pn, r.supplier_pn].filter(Boolean).join(" / ") : "—");

  function traceHeader(meta) {
    return [["CDC ID", meta.cdc_id], ["Project", meta.project], ["Harness Ref", meta.harness_ref], ["Issued By", meta.user_name], ["Date", meta.date], ["Samples per TM", meta.samples_per_spec], ["App version", V.APP_VERSION]];
  }

  function tableSheet(name, meta, title, head, body, widths, warnCol) {
    const rows = [];
    let r = 1;
    rows.push({ r: r++, ht: 20, cells: { 0: { v: title, s: 1 } } });
    traceHeader(meta).forEach(([k, v]) => rows.push({ r: r++, cells: { 0: { v: k, s: 2 }, 1: { v: v === undefined ? "" : v } } }));
    r++;
    const headRow = r++;
    rows.push({ r: headRow, ht: 30, cells: Object.fromEntries(head.map((h, i) => [i, { v: h, s: 3 }])) });
    body.forEach((cells) => {
      const warn = warnCol !== undefined && cells.warn;
      rows.push({ r: r++, cells: Object.fromEntries(cells.values.map((v, i) => [i, { v, s: warn ? 5 : 4, n: typeof v === "number" }])) });
    });
    return { name, cols: widths, rows, view: `<pane ySplit="${headRow}" topLeftCell="A${headRow + 1}" activePane="bottomLeft" state="frozen"/>` };
  }

  /** @returns {Uint8Array} */
  function buildPickingXlsx(sampleBom, meta) {
    const m = Object.assign({ samples_per_spec: sampleBom.samples_per_spec }, meta);
    const pick = tableSheet("Picking List", m, "Warehouse Sample Picking List", PICK_HEAD,
      sampleBom.picking.map((p) => ({ values: pickCells(p) })), [12, 14, 16, 20, 11, 8, 16, 14, 40]);
    const brHead = ["TM", "Type", "Ways", "Samples", "Housing / Cap P/N", "Hybrid", "Terminal P/N", "Seal P/N", "Cavities / sample", "Qty", "Source", "Accessories (× samples)", "Open issues"];
    const body = [];
    sampleBom.perRow.forEach((r) => {
      const accTxt = r.accessories.map((a) => `${a.type}: ${a.leoni_pn} × ${a.qty}`).join("\n");
      const lines = r.pairs.length ? r.pairs : [null];
      lines.forEach((p, i) => body.push({
        warn: r.issues.length > 0,
        values: [i ? "" : r.tm_name, i ? "" : (r.row_type === "CAP" ? "Dust Cap" : "Connector"), i ? "" : (r.ways || ""), i ? "" : sampleBom.samples_per_spec,
          i ? "" : `${refs(r.housing)} × ${r.housing.qty}`, i ? "" : (r.is_hybrid ? "HYBRID" : ""),
          p ? refs(p.terminal) : "", p ? refs(p.seal) : "", p ? p.cavities : "", p ? p.qty : "", p ? p.source : "",
          i ? "" : accTxt, i ? "" : r.issues.join("\n")]
      }));
    });
    const br = tableSheet("Per TM Breakdown", m, "Per-Connector Sample Breakdown", brHead, body, [22, 10, 6, 8, 34, 9, 30, 30, 10, 8, 9, 34, 30], 12);
    return X.buildXlsx({ stylesXml: STYLES, meta: { title: `Sample picking ${m.cdc_id || ""}`, creator: m.user_name || "", keywords: `cdc_id=${m.cdc_id || ""}` }, sheets: [pick, br] });
  }

  function csvCell(v) {
    const s = v === null || v === undefined ? "" : String(v);
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  /** Semicolon CSV (Excel-friendly in EU locales) with traceability header. */
  function buildPickingCsv(sampleBom, meta) {
    const m = Object.assign({ samples_per_spec: sampleBom.samples_per_spec }, meta);
    const lines = traceHeader(m).map(([k, v]) => `${csvCell(k)};${csvCell(v)}`);
    lines.push("", PICK_HEAD.map(csvCell).join(";"));
    sampleBom.picking.forEach((p) => lines.push(pickCells(p).map(csvCell).join(";")));
    return "﻿" + lines.join("\r\n") + "\r\n";
  }

  return { buildPickingXlsx, buildPickingCsv };
});
