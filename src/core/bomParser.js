/* DSI Analyzer — CompBOM (.csv) parser (pure).
 * Semicolon-delimited; header: Design Name;Design Revision;Design PartNumber;PartNumber;Group Name;Unit;Quantity;
 * Every row ends with ";" and some rows carry an unexpected trailing value — anything past "Quantity" is ignored.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("../utils/pn.js"));
  else { root.DSI = root.DSI || {}; root.DSI.bomParser = factory(root.DSI.pn); }
})(typeof globalThis !== "undefined" ? globalThis : this, function (PN) {
  const { cleanVal, pnKey, parseQty } = PN;

  const REQUIRED = ["Design Name", "Design Revision", "Design PartNumber", "PartNumber", "Group Name", "Unit", "Quantity"];

  function splitLine(line, delim) {
    const out = []; let cur = "", inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') { if (inQ && line[i + 1] === '"') { cur += '"'; i++; } else inQ = !inQ; }
      else if (ch === delim && !inQ) { out.push(cur); cur = ""; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  }

  /**
   * @param {string} text raw CSV
   * @returns {{header:{design_name,design_rev,design_pn}, rows:Array, byPN:Object<string,{part_number,group_name,unit,quantity,rows}>, warnings:string[]}}
   */
  function parseBom(text) {
    if (typeof text !== "string" || !text.trim()) throw new Error("CompBOM file is empty.");
    const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
    const delim = lines[0].includes(";") ? ";" : ",";
    const head = splitLine(lines[0], delim).map((h) => h.trim());
    const idx = {};
    REQUIRED.forEach((h) => { idx[h] = head.findIndex((x) => x.toLowerCase() === h.toLowerCase()); });
    const missing = REQUIRED.filter((h) => idx[h] < 0);
    if (missing.length) throw new Error(`CompBOM is missing column(s): ${missing.join(", ")}`);

    const rows = [], byPN = {}, warnings = [];
    let extraColRows = 0;
    for (let i = 1; i < lines.length; i++) {
      const cells = splitLine(lines[i], delim);
      const get = (h) => cleanVal(cells[idx[h]]);
      const pn = get("PartNumber");
      if (!pn) continue;
      const lastIdx = Math.max(...Object.values(idx));
      if (cells.slice(lastIdx + 1).some((c) => cleanVal(c))) extraColRows++;
      const row = {
        design_name: get("Design Name"), design_rev: get("Design Revision"), design_pn: get("Design PartNumber"),
        part_number: pn, group_name: get("Group Name") || "Other", unit: get("Unit"), quantity: parseQty(get("Quantity")),
        source_row: i + 1
      };
      rows.push(row);
      const k = pnKey(pn);
      if (!byPN[k]) byPN[k] = { part_number: pn, group_name: row.group_name, unit: row.unit, quantity: 0, rows: [] };
      byPN[k].quantity += row.quantity || 0;
      byPN[k].rows.push(row.source_row);
    }
    if (!rows.length) throw new Error("CompBOM contains no part rows.");
    if (extraColRows) warnings.push(`${extraColRows} row(s) had unexpected trailing column values — ignored.`);

    const first = rows[0];
    return {
      header: { design_name: first.design_name, design_rev: first.design_rev, design_pn: first.design_pn },
      rows, byPN, warnings
    };
  }

  return { parseBom };
});
