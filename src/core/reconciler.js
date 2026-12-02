/* DSI Analyzer — DSI ↔ CompBOM reconciliation & accessory classification (pure).
 *
 * Produces the "harness model" every later stage works from:
 *   { harness, headerChecks, connectors[], discrepancies[], stats }
 * Each connector carries its pins and its candidate accessories (classified, with include / dust-cap defaults).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("../utils/pn.js"), require("../config/constants.js"));
  else { root.DSI = root.DSI || {}; root.DSI.reconciler = factory(root.DSI.pn, root.DSI.constants); }
})(typeof globalThis !== "undefined" ? globalThis : this, function (PN, C) {
  const { pnKey, shortHarnessRef, cleanVal } = PN;

  function refKeys(item) {
    return [item.leoni_pn, item.customer_pn, item.supplier_pn].map(pnKey).filter(Boolean);
  }

  function textOf(item) {
    return [item.leoni_pn, item.customer_pn, item.supplier_pn].filter(Boolean).join(" ").toLowerCase();
  }

  function bomLookup(bom, item) {
    if (!bom) return null;
    for (const k of refKeys(item)) if (bom.byPN[k]) return bom.byPN[k];
    return null;
  }

  /**
   * Classify one accessory candidate.
   * Priority: packaging/noise rule > saved Master DB rule > catalog > CompBOM group > keyword > unverified.
   * @returns {{type, type_source, include, noise}}
   */
  function classifyAccessory(item, bomEntry, rules) {
    const keys = refKeys(item), text = textOf(item);
    for (const r of C.PACKAGING_RULES) {
      if (keys.some((k) => r.pns.includes(k)) || r.keywords.some((kw) => text.includes(kw))) {
        return { type: r.type, type_source: "noise-rule", include: false, noise: true };
      }
    }
    for (const k of keys) {
      const rule = rules.acc_rules[k];
      if (rule && rule.new_type) return finish(rule.new_type, "master-rule");
    }
    for (const k of keys) {
      const t = rules.catalog[k];
      if (t) return finish(t, "catalog");
    }
    if (bomEntry) {
      const t = C.BOM_GROUP_TO_TYPE[bomEntry.group_name];
      if (t) return finish(t, "compbom");
    }
    for (const [type, kws] of Object.entries(C.KEYWORD_TYPES)) {
      if (kws.some((kw) => text.includes(kw))) return finish(type, "keyword");
    }
    return finish("Other", "unverified");

    function finish(type, source) {
      const nonTm = C.NON_TM_TYPES.includes(type) || type === "Connector";
      return { type, type_source: source, include: !nonTm, noise: false };
    }
  }

  function isDustCapSuggested(item, type, rules) {
    if (refKeys(item).some((k) => rules.cap_rules[k])) return { suggested: true, preChecked: true, reason: "Saved Dust Cap rule" };
    if (type === "Dust Cap") return { suggested: true, preChecked: true, reason: "Typed as Dust Cap" };
    const text = textOf(item);
    const kw = C.DUST_CAP_KEYWORDS.find((k) => new RegExp(`\\b${k}\\b`, "i").test(text));
    if (kw) return { suggested: true, preChecked: false, reason: `Keyword '${kw}'` };
    return { suggested: false, preChecked: false, reason: null };
  }

  function normaliseRules(master) {
    const m = master || {};
    const up = (obj) => {
      const out = {};
      Object.entries(obj || {}).forEach(([k, v]) => { const kk = pnKey(k); if (kk) out[kk] = v; });
      return out;
    };
    return {
      acc_rules: up(m.acc_rules),
      catalog: up(Object.assign({}, C.DEFAULT_CATALOG, m.catalog || {})),
      cap_rules: up(m.cap_rules),
      connector_overrides: up(m.connector_overrides)
    };
  }

  /**
   * @param {object} dsi   result of dsiParser.parseDsi
   * @param {object} bom   result of bomParser.parseBom (may be null)
   * @param {object} [master] { acc_rules, catalog, cap_rules, connector_overrides }
   */
  function reconcile(dsi, bom, master) {
    const rules = normaliseRules(master);
    const discrepancies = [];
    const add = (severity, code, message, extra) => discrepancies.push(Object.assign({ severity, code, message }, extra || {}));

    // ---- Header check -------------------------------------------------------
    const headerChecks = [];
    if (bom) {
      const h = bom.header, m = dsi.meta;
      const nameOk = !!(h.design_name && m.harness_ref && pnKey(h.design_name).startsWith(pnKey(m.harness_ref)));
      headerChecks.push({ field: "Harness / Design Name", dsi: m.harness_ref, bom: h.design_name, ok: nameOk });
      headerChecks.push({ field: "Design PartNumber", dsi: m.design_pn, bom: h.design_pn, ok: pnKey(m.design_pn) === pnKey(h.design_pn) });
      headerChecks.push({ field: "Design Revision", dsi: m.design_rev, bom: h.design_rev, ok: pnKey(m.design_rev) === pnKey(h.design_rev) });
      headerChecks.filter((c) => !c.ok).forEach((c) => add("error", "HEADER_MISMATCH", `${c.field}: DSI '${c.dsi || "—"}' vs CompBOM '${c.bom || "—"}'`));
    } else {
      add("warning", "NO_BOM", "No CompBOM loaded — BOM groups and quantities are unavailable.");
    }

    // ---- Index helpers -------------------------------------------------------
    const extrasByNode = {};
    dsi.extras.forEach((e) => { (extrasByNode[e.node_id] = extrasByNode[e.node_id] || []).push(e); });
    const tubesByNode = {};
    dsi.branchInsulations.filter((b) => /tube/i.test(b.kind)).forEach((b) => {
      [b.from_node, b.to_node].filter(Boolean).forEach((n) => { (tubesByNode[n] = tubesByNode[n] || []).push(b); });
    });
    const asmByNode = {};
    dsi.assemblies.forEach((a) => { if (a.node_id) asmByNode[a.node_id] = a; });

    // ---- Connectors ---------------------------------------------------------
    const dsiConnectorKeys = new Set();
    const connectors = dsi.connectors.map((c) => {
      const flags = [];
      const bomEntry = bomLookup(bom, c);
      refKeys(c).forEach((k) => dsiConnectorKeys.add(k));
      if (bom && !c.is_dummy) {
        if (!bomEntry) flags.push({ code: "CONN_NOT_IN_BOM", text: `Housing ${c.leoni_pn} not found in CompBOM` });
        else if (bomEntry.group_name !== "Connector") flags.push({ code: "CONN_GROUP", text: `CompBOM types ${c.leoni_pn} as '${bomEntry.group_name}'` });
      }
      if (!c.leoni_pn_is_sap) flags.push({ code: "NO_SAP_PN", text: `Leoni P/N '${c.leoni_pn || "—"}' is not a SAP (P…) number` });
      if (!c.ways) flags.push({ code: "NO_WAYS", text: "Ways (pin count) missing" });

      const accessories = (extrasByNode[c.node_id] || []).map((e) => {
        const be = bomLookup(bom, e);
        const cls = classifyAccessory(e, be, rules);
        const cap = isDustCapSuggested(e, cls.type, rules);
        return {
          id: `${c.node_id}#${e.source_row}`, node_id: c.node_id, item_ref: e.item_ref, source: "extra",
          leoni_pn: e.leoni_pn, customer_pn: e.customer_pn, supplier_pn: e.supplier_pn,
          qty: e.qty || 1, bom_group: be ? be.group_name : null, bom_qty: be ? be.quantity : null,
          type: cls.type, type_source: cls.type_source, include: cls.include, noise: cls.noise,
          is_dust_cap: cap.preChecked, dust_cap_suggested: cap.suggested, dust_cap_reason: cap.reason,
          source_row: e.source_row
        };
      });
      (tubesByNode[c.node_id] || []).forEach((b) => {
        const be = bomLookup(bom, b);
        accessories.push({
          id: `${c.node_id}#B${b.source_row}`, node_id: c.node_id, item_ref: `${b.from_node || ""}→${b.to_node || ""}`, source: "branch",
          leoni_pn: b.leoni_pn, customer_pn: b.customer_pn, supplier_pn: b.supplier_pn, qty: 1,
          bom_group: be ? be.group_name : null, bom_qty: be ? be.quantity : null,
          type: "Tube", type_source: "branch-insulation", include: false, noise: false,
          is_dust_cap: false, dust_cap_suggested: false, dust_cap_reason: null, source_row: b.source_row
        });
      });

      // Extras that CompBOM calls "Connector" (e.g. Y42 / P00814832) — candidate real housing.
      let suggested_housing = null;
      accessories.forEach((a) => {
        if (a.bom_group === "Connector") {
          a.include = false;
          suggested_housing = { leoni_pn: a.leoni_pn, customer_pn: a.customer_pn, supplier_pn: a.supplier_pn };
          flags.push({ code: "EXTRA_IS_CONNECTOR", text: `Extra ${a.leoni_pn} is typed 'Connector' in CompBOM — likely the real housing` });
        }
      });
      const assembly = asmByNode[c.node_id] || null;
      if (assembly) flags.push({ code: "ASSEMBLY", text: `Node is an assembly (${assembly.assembly_pn}, ${assembly.supplier_pn || "—"})` });
      accessories.filter((a) => a.type_source === "unverified").forEach((a) =>
        flags.push({ code: "ACC_TYPE_UNVERIFIED", text: `Accessory ${a.leoni_pn || a.supplier_pn} type unknown — verify` }));

      const ov = rules.connector_overrides[pnKey(c.leoni_pn)] || null;
      return {
        node_id: c.node_id, leoni_pn: c.leoni_pn, customer_pn: c.customer_pn, supplier_pn: c.supplier_pn,
        ways: c.ways, colour: c.colour, colour_code: c.colour_code, material: c.material, group_code: c.group_code,
        is_dummy: c.is_dummy, bom_group: bomEntry ? bomEntry.group_name : null, bom_qty: bomEntry ? bomEntry.quantity : null,
        pins: dsi.pins[c.node_id] || [], accessories, assembly, suggested_housing, master_override: ov, flags,
        source_row: c.source_row
      };
    });

    connectors.forEach((c) => c.flags.forEach((f) => {
      if (["CONN_NOT_IN_BOM", "EXTRA_IS_CONNECTOR", "ASSEMBLY", "CONN_GROUP"].includes(f.code)) add("warning", f.code, `${c.node_id}: ${f.text}`, { node_id: c.node_id });
    }));

    // ---- BOM connectors that the DSI does not list as a main connector -------
    if (bom) {
      Object.values(bom.byPN).filter((b) => b.group_name === "Connector").forEach((b) => {
        const k = pnKey(b.part_number);
        if (dsiConnectorKeys.has(k)) return;
        const host = connectors.find((c) => c.accessories.some((a) => refKeys(a).includes(k)));
        add("warning", "BOM_CONN_NOT_MAIN",
          `CompBOM connector ${b.part_number} is not a main DSI connector${host ? ` (found as extra component on ${host.node_id})` : ""}`,
          { pn: b.part_number, node_id: host ? host.node_id : null });
      });
      // Quantity check: DSI connector count per housing vs BOM quantity.
      const counts = {};
      connectors.filter((c) => !c.is_dummy).forEach((c) => { const k = pnKey(c.leoni_pn); if (k) counts[k] = (counts[k] || 0) + 1; });
      Object.entries(counts).forEach(([k, n]) => {
        const b = bom.byPN[k];
        if (b && b.group_name === "Connector" && b.quantity !== n) add("warning", "QTY_MISMATCH", `${b.part_number}: ${n} DSI node(s) vs CompBOM qty ${b.quantity}`, { pn: b.part_number });
      });
    }

    const harness = {
      harness_ref: dsi.meta.harness_ref, short_ref: shortHarnessRef(dsi.meta.harness_ref),
      design_pn: dsi.meta.design_pn, design_rev: dsi.meta.design_rev, customer_code: dsi.meta.customer_code,
      bom_design_name: bom ? bom.header.design_name : null
    };
    const stats = {
      connectors: connectors.length,
      physical_connectors: connectors.filter((c) => !c.is_dummy).length,
      bom_connector_rows: bom ? Object.values(bom.byPN).filter((b) => b.group_name === "Connector").length : 0,
      accessories: connectors.reduce((s, c) => s + c.accessories.length, 0),
      noise_items: connectors.reduce((s, c) => s + c.accessories.filter((a) => a.noise).length, 0)
    };
    return { harness, headerChecks, connectors, discrepancies, stats };
  }

  return { reconcile, classifyAccessory, normaliseRules, cleanVal };
});
