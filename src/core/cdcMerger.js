/* DSI Analyzer — Part A: selection, dust-cap split, TM-spec merging & CDC cell formatting (pure).
 *
 * buildTmRows(model, state) -> TM rows, deterministic for a given input.
 *   state = {
 *     selected:   [node_id, ...]                       connectors that need a test module
 *     connEdits:  { [node_id]: {leoni_pn, customer_pn, supplier_pn, ways} }
 *     accEdits:   { [accessory_id]: {include, is_dust_cap, type, leoni_pn, customer_pn, supplier_pn, qty} }
 *     rowEdits:   { [row_key]: {tm_qty, tm_name, leoni_pn, customer_pn, supplier_pn, ways} }
 *     qtyPerConnector: number (default constants.DEFAULT_TM_QTY_PER_CONNECTOR)
 *   }
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("../utils/pn.js"), require("../config/constants.js"));
  else { root.DSI = root.DSI || {}; root.DSI.cdcMerger = factory(root.DSI.pn, root.DSI.constants); }
})(typeof globalThis !== "undefined" ? globalThis : this, function (PN, C) {
  const { pnKey, joinRefs, cleanVal } = PN;
  const NAME_SEP = " / ";

  /** Connector after applying per-connector and per-accessory user edits. */
  function effectiveConnector(conn, state) {
    const ce = (state.connEdits || {})[conn.node_id] || {};
    const ov = conn.master_override || {};
    const pick = (f) => (ce[f] !== undefined ? ce[f] : (ov[f] !== undefined && ov[f] !== null ? ov[f] : conn[f]));
    const accessories = conn.accessories.map((a) => Object.assign({}, a, (state.accEdits || {})[a.id] || {}));
    return Object.assign({}, conn, {
      leoni_pn: pick("leoni_pn"), customer_pn: pick("customer_pn"), supplier_pn: pick("supplier_pn"),
      ways: pick("ways") === "" || pick("ways") === null ? null : Number(pick("ways")),
      accessories
    });
  }

  function accSignature(a) {
    return [a.type, pnKey(a.leoni_pn), pnKey(a.customer_pn), pnKey(a.supplier_pn), Number(a.qty) || 1].join("::");
  }

  /** TM spec signature — housing refs + ways + TM accessories. Pin population / plugs are deliberately excluded. */
  function tmSignature(conn, tmAccs) {
    const accSig = tmAccs.map(accSignature).sort().join("|");
    return ["CONN", pnKey(conn.leoni_pn), pnKey(conn.customer_pn), pnKey(conn.supplier_pn), conn.ways || "", accSig].join("##");
  }

  function slimAcc(a) {
    return { id: a.id, type: a.type, leoni_pn: a.leoni_pn, customer_pn: a.customer_pn, supplier_pn: a.supplier_pn, qty: Number(a.qty) || 1 };
  }

  function buildTmRows(model, state) {
    const st = state || {};
    const factor = Number(st.qtyPerConnector) > 0 ? Number(st.qtyPerConnector) : C.DEFAULT_TM_QTY_PER_CONNECTOR;
    const selected = new Set(st.selected || []);
    const groups = new Map(); // signature -> row
    const capRowsByNode = {};
    const order = [];

    model.connectors.forEach((raw) => {
      if (!selected.has(raw.node_id) || raw.is_dummy) return;
      const conn = effectiveConnector(raw, st);
      const included = conn.accessories.filter((a) => a.include);
      const caps = included.filter((a) => a.is_dust_cap);
      const tmAccs = included.filter((a) => !a.is_dust_cap);

      const sig = tmSignature(conn, tmAccs);
      if (!groups.has(sig)) {
        const row = {
          key: sig, row_type: "CONNECTOR", nodes: [], leoni_pn: conn.leoni_pn, customer_pn: conn.customer_pn,
          supplier_pn: conn.supplier_pn, ways: conn.ways, colour: conn.colour, accessories: tmAccs.map(slimAcc)
        };
        groups.set(sig, row);
        order.push(row);
      }
      groups.get(sig).nodes.push(conn.node_id);

      caps.forEach((cap, i) => {
        const suffix = i === 0 ? "_cap" : `_cap${i + 1}`;
        (capRowsByNode[conn.node_id] = capRowsByNode[conn.node_id] || []).push({
          key: `CAP::${conn.node_id}::${cap.id}`, row_type: "CAP", nodes: [conn.node_id], parent_node: conn.node_id,
          default_name: `${conn.node_id}${suffix}`, leoni_pn: cap.leoni_pn, customer_pn: cap.customer_pn,
          supplier_pn: cap.supplier_pn, ways: null, colour: null, accessories: [], cap_accessory_id: cap.id,
          cap_qty_per_connector: Number(cap.qty) || 1
        });
      });
    });

    const rows = [];
    order.forEach((row) => {
      row.default_name = row.nodes.join(NAME_SEP);
      row.default_tm_qty = row.nodes.length * factor;
      rows.push(row);
      row.nodes.forEach((n) => (capRowsByNode[n] || []).forEach((cr) => { cr.default_tm_qty = C.DEFAULT_CAP_TM_QTY; rows.push(cr); }));
    });

    const rowEdits = st.rowEdits || {};
    return rows.map((r, i) => {
      const e = rowEdits[r.key] || {};
      const val = (f, d) => (e[f] !== undefined && e[f] !== "" ? e[f] : d);
      const out = Object.assign({}, r, {
        item_nr: i + 1,
        tm_name: val("tm_name", r.default_name),
        tm_qty: Number(val("tm_qty", r.default_tm_qty)),
        leoni_pn: val("leoni_pn", r.leoni_pn), customer_pn: val("customer_pn", r.customer_pn),
        supplier_pn: val("supplier_pn", r.supplier_pn),
        ways: r.row_type === "CAP" ? (e.ways !== undefined && e.ways !== "" ? Number(e.ways) : null) : Number(val("ways", r.ways)) || null
      });
      out.issues = rowIssues(out);
      out.fingerprint = rowFingerprint(out);
      return out;
    });
  }

  function rowIssues(r) {
    const out = [];
    if (!cleanVal(r.leoni_pn)) out.push("Leoni P/N missing");
    else if (!/^P\d{6,}$/i.test(r.leoni_pn)) out.push(`Leoni P/N '${r.leoni_pn}' is not a SAP number`);
    if (r.row_type === "CONNECTOR" && !r.ways) out.push("Ways missing");
    if (!(r.tm_qty >= 1)) out.push("TM quantity must be ≥ 1");
    r.accessories.forEach((a) => { if (!a.type || a.type === "Other") out.push(`Accessory ${a.leoni_pn || a.supplier_pn}: type missing`); });
    return out;
  }

  /** Stable content hash — a row's validation is void once this changes. */
  function rowFingerprint(r) {
    const s = JSON.stringify([r.row_type, r.tm_name, r.tm_qty, r.leoni_pn, r.customer_pn, r.supplier_pn, r.ways,
      r.accessories.map((a) => [a.type, a.leoni_pn, a.customer_pn, a.supplier_pn, a.qty])]);
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(16);
  }

  /** Validation gate: every row validated against its current fingerprint and no blocking issues. */
  function gateStatus(rows, validations) {
    const v = validations || {};
    const pending = rows.filter((r) => v[r.key] !== r.fingerprint);
    const blocked = rows.filter((r) => r.issues.some((i) => /missing|must be/.test(i)));
    return { total: rows.length, validated: rows.length - pending.length, pending, blocked, open: rows.length > 0 && pending.length === 0 && blocked.length === 0 };
  }

  // ---- Order Form cell text (shared by preview & export) -----------------------------------------
  function colC(r) { return r.ways || ""; }

  function colF(r, shortRef) {
    const kind = r.row_type === "CAP" ? "DUST CAP" : "CONNECTOR";
    const ref = cleanVal(shortRef) ? `\n(ref: ${shortRef})` : "";
    return `${r.tm_name} : ${kind} : ${r.leoni_pn || ""}${ref}`;
  }

  function colG(r) { return [r.customer_pn || "", r.supplier_pn || ""].join(" | "); }

  function colH(r) {
    return r.accessories.map((a) => {
      const q = Number(a.qty) && Number(a.qty) !== 1 ? ` (Qty ${a.qty})` : "";
      return `${a.type}: ${joinRefs(a.leoni_pn, a.customer_pn, a.supplier_pn)}${q}`;
    }).join("\n");
  }

  function colJ(r) { return r.tm_qty; }

  return { buildTmRows, effectiveConnector, tmSignature, rowFingerprint, gateStatus, colC, colF, colG, colH, colJ, NAME_SEP };
});
