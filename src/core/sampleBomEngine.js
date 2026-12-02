/* DSI Analyzer — Part B: warehouse sample component list (pure).
 *
 * Rules (SPS FR-B1..B4 + decision 2026-12-02):
 *  - 3 physical samples per validated TM row, independent of the TM order quantity.
 *  - Every cavity is wired in the samples; cavity plugs are never picked.
 *  - Cavity terminal/seal comes from the DSI. For a merged row, a cavity plugged on one node takes the
 *    terminal/seal seen on the same cavity of a sibling node (e.g. B51 cavity 4 ← B119 cavity 4).
 *  - Remaining unknown cavities are auto-filled ONLY when the housing uses exactly one terminal P/N and
 *    at most one seal P/N. Otherwise (hybrid) they are "unassigned" and must be assigned manually.
 *  - Wires are not listed.
 *
 * buildSampleBom(rows, model, state)
 *   state.cavityAssignments = { [row_key]: [{ terminal:{leoni_pn,customer_pn,supplier_pn}, seal:{…}|null, cavities:n }] }
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("../utils/pn.js"), require("../config/constants.js"));
  else { root.DSI = root.DSI || {}; root.DSI.sampleBomEngine = factory(root.DSI.pn, root.DSI.constants); }
})(typeof globalThis !== "undefined" ? globalThis : this, function (PN, C) {
  const { pnKey } = PN;
  const N = C.SAMPLES_PER_SPEC;

  const refKey = (r) => (r ? pnKey(r.leoni_pn) || pnKey(r.supplier_pn) || pnKey(r.customer_pn) : "");
  const pairKey = (t, s) => `${refKey(t)}||${refKey(s)}`;
  const slim = (r) => (r ? { leoni_pn: r.leoni_pn || null, customer_pn: r.customer_pn || null, supplier_pn: r.supplier_pn || null } : null);

  /** Resolve each cavity's terminal/seal across the merged nodes of a row. */
  function resolveCavities(nodes, model, ways) {
    const byNode = {};
    model.connectors.forEach((c) => { if (nodes.includes(c.node_id)) byNode[c.node_id] = c.pins || []; });
    const cavIds = new Set();
    Object.values(byNode).forEach((pins) => pins.forEach((p) => cavIds.add(p.cavity)));
    const known = [], conflicts = [];
    let unknown = 0;
    cavIds.forEach((cav) => {
      const seen = new Map();
      nodes.forEach((n) => {
        const p = (byNode[n] || []).find((x) => x.cavity === cav);
        if (p && p.terminal) seen.set(pairKey(p.terminal, p.seal), { terminal: p.terminal, seal: p.seal });
      });
      if (seen.size === 1) known.push(Object.assign({ cavity: cav }, [...seen.values()][0]));
      else if (seen.size > 1) { conflicts.push(cav); unknown++; }
      else unknown++;
    });
    const total = ways || cavIds.size;
    if (total > cavIds.size) unknown += total - cavIds.size;
    return { known, unknown, conflicts, total };
  }

  function buildConnectorRow(row, model, assignments) {
    const res = resolveCavities(row.nodes, model, row.ways);
    const pairs = new Map();
    const addPair = (t, s, cavs, source) => {
      const k = `${pairKey(t, s)}||${source}`;
      if (!pairs.has(k)) pairs.set(k, { terminal: slim(t), seal: slim(s), cavities: 0, source });
      pairs.get(k).cavities += cavs;
    };
    res.known.forEach((c) => addPair(c.terminal, c.seal, 1, "dsi"));

    const termKeys = new Set(res.known.map((c) => refKey(c.terminal)));
    const sealKeys = new Set(res.known.map((c) => refKey(c.seal)).filter(Boolean));
    const unsealedSeen = res.known.some((c) => !c.seal);
    const isHybrid = termKeys.size > 1 || sealKeys.size > 1 || (sealKeys.size === 1 && unsealedSeen);

    let unassigned = res.unknown;
    const issues = [];
    if (unassigned > 0 && !isHybrid && res.known.length) {
      const ref = res.known[0];
      addPair(ref.terminal, ref.seal, unassigned, "auto-fill");
      unassigned = 0;
    }
    if (unassigned > 0) {
      (assignments || []).forEach((a) => {
        const n = Math.max(0, Math.min(Number(a.cavities) || 0, unassigned));
        if (n && a.terminal && refKey(a.terminal)) { addPair(a.terminal, a.seal, n, "manual"); unassigned -= n; }
      });
    }
    if (unassigned > 0) issues.push(`${unassigned} cavit${unassigned === 1 ? "y" : "ies"} need a terminal/seal assignment`);
    if (!res.known.length && !(assignments || []).length) issues.push("No terminal data in DSI for this connector");

    const pairList = [...pairs.values()].map((p) => Object.assign(p, { qty: p.cavities * N }));
    return {
      key: row.key, row_type: row.row_type, tm_name: row.tm_name, nodes: row.nodes, ways: row.ways,
      housing: { leoni_pn: row.leoni_pn, customer_pn: row.customer_pn, supplier_pn: row.supplier_pn, qty: N },
      is_hybrid: isHybrid, total_cavities: res.total, unassigned_cavities: unassigned, conflict_cavities: res.conflicts,
      pairs: pairList,
      accessories: row.accessories.map((a) => ({ type: a.type, leoni_pn: a.leoni_pn, customer_pn: a.customer_pn, supplier_pn: a.supplier_pn, qty_per_connector: a.qty, qty: a.qty * N })),
      issues
    };
  }

  function buildCapRow(row) {
    const per = row.cap_qty_per_connector || 1;
    return {
      key: row.key, row_type: "CAP", tm_name: row.tm_name, nodes: row.nodes, ways: row.ways,
      housing: { leoni_pn: row.leoni_pn, customer_pn: row.customer_pn, supplier_pn: row.supplier_pn, qty: per * N },
      is_hybrid: false, total_cavities: 0, unassigned_cavities: 0, conflict_cavities: [], pairs: [], accessories: [], issues: []
    };
  }

  function aggregate(perRow, bomByPN) {
    const map = new Map();
    const add = (category, ref, qty, from) => {
      if (!ref || !qty) return;
      const k = `${category}::${refKey(ref)}`;
      if (!map.has(k)) {
        const b = bomByPN ? bomByPN[pnKey(ref.leoni_pn)] : null;
        map.set(k, { category, leoni_pn: ref.leoni_pn, customer_pn: ref.customer_pn, supplier_pn: ref.supplier_pn, qty: 0,
          unit: b ? b.unit : null, bom_group: b ? b.group_name : null, harness_bom_qty: b ? b.quantity : null, used_by: [] });
      }
      const e = map.get(k);
      e.qty += qty;
      if (!e.used_by.includes(from)) e.used_by.push(from);
    };
    perRow.forEach((r) => {
      add(r.row_type === "CAP" ? "Dust Cap" : "Connector", r.housing, r.housing.qty, r.tm_name);
      r.accessories.forEach((a) => add("Accessory", a, a.qty, r.tm_name));
      r.pairs.forEach((p) => { add("Terminal", p.terminal, p.qty, r.tm_name); add("Seal", p.seal, p.qty, r.tm_name); });
    });
    const order = ["Connector", "Dust Cap", "Accessory", "Terminal", "Seal"];
    return [...map.values()].sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category) || String(a.leoni_pn).localeCompare(String(b.leoni_pn)));
  }

  function buildSampleBom(rows, model, state, bomByPN) {
    const asg = (state && state.cavityAssignments) || {};
    const perRow = rows.map((r) => (r.row_type === "CAP" ? buildCapRow(r) : buildConnectorRow(r, model, asg[r.key])));
    const picking = aggregate(perRow, bomByPN);
    const issues = perRow.flatMap((r) => r.issues.map((i) => `${r.tm_name}: ${i}`));
    return { samples_per_spec: N, perRow, picking, issues, complete: issues.length === 0 };
  }

  return { buildSampleBom, resolveCavities };
});
