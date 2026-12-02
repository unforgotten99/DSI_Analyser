/* DSI Analyzer — Capital Harness (.dsi) parser (pure).
 *
 * Field layout (":"-delimited) verified against docs/fixtures/SIPD_SABER-24565116_P03-HDSI.dsi:
 *   header line          0 harness ref | 1 part rev | 4 customer code | 5 design P/N | 6 design revision
 *   main CONNECTOR rows  0 node | 4 "CONNECTOR" | 8 Leoni P/N | 11 customer P/N | 12 supplier P/N
 *                        18 material | 19 group code | 27 colour code | 28 ways
 *   ! terminals/seals/plug, extras, clips, other, multi-location, assemblies
 *                        0 node | 1 cavity | 6 item ref | 8 Leoni P/N | 9 qty | 11 customer P/N | 12 supplier P/N
 *   branch insulations   0 from node | 2 to node | 18 kind | 19 Leoni P/N | 20 customer P/N | 21 supplier P/N
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("../utils/pn.js"), require("../config/constants.js"));
  else { root.DSI = root.DSI || {}; root.DSI.dsiParser = factory(root.DSI.pn, root.DSI.constants); }
})(typeof globalThis !== "undefined" ? globalThis : this, function (PN, C) {
  const { cleanVal, normalizeLeoniPN, isLeoniSAPPN, parseQty, comparePins } = PN;

  const SUBSECTIONS = {
    "terminals": "terminals", "seals": "seals", "plug": "plugs", "clips": "clips",
    "grommets": "grommets", "other components": "other_components",
    "harness extra node components": "extras", "multi location components": "multi_location",
    "assemblies": "assemblies"
  };

  function refsFrom(parts) {
    const get = (i) => (i < parts.length ? cleanVal(parts[i]) : null);
    return { leoni_pn: normalizeLeoniPN(get(8)), customer_pn: get(11), supplier_pn: get(12) };
  }

  function hasRef(r) { return !!(r && (r.leoni_pn || r.customer_pn || r.supplier_pn)); }

  /**
   * @param {string} text raw .dsi file content
   * @returns {{meta, connectors, pins, extras, otherComponents, clips, multiLocation, assemblies, branchInsulations, splices}}
   */
  function parseDsi(text) {
    if (typeof text !== "string" || !text.trim()) throw new Error("DSI file is empty.");
    const lines = text.split(/\r?\n/);
    const meta = { harness_ref: null, part_revision: null, customer_code: null, design_pn: null, design_rev: null, created_by: null, creation_date: null };
    const connectors = [], pinsRaw = {}, extras = [], otherComponents = [], clips = [], multiLocation = [], assemblies = [], branchInsulations = [];
    let splices = 0;
    let section = "header", sub = "";

    const pinRec = (node, cav) => {
      const m = (pinsRaw[node] = pinsRaw[node] || {});
      const k = cav || "-";
      return (m[k] = m[k] || { cavity: k, terminal: null, seal: null, plug: null });
    };

    lines.forEach((raw, i) => {
      const lineNo = i + 1, line = raw.trim();
      if (!line) return;
      if (line.startsWith("!")) {
        const body = line.replace(/^!\s*/, "");
        const low = body.toLowerCase();
        if (/^\*\s*created by:/.test(low)) meta.created_by = body.split(":").slice(1).join(":").trim();
        else if (/^\*\s*creation date:/.test(low)) meta.creation_date = body.split(":").slice(1).join(":").trim();
        else if (section === "harness main node components" && SUBSECTIONS[low]) sub = SUBSECTIONS[low];
        return;
      }
      if (line.startsWith("%")) { section = line.slice(1).trim().toLowerCase(); sub = ""; return; }

      const parts = line.split(":");
      const get = (idx) => (idx < parts.length ? cleanVal(parts[idx]) : null);

      if (section === "header") {
        if (!meta.harness_ref && parts.length >= 7) {
          meta.harness_ref = get(0); meta.part_revision = get(1); meta.customer_code = get(4);
          meta.design_pn = get(5); meta.design_rev = get(6);
        }
        return;
      }

      if (section === "harness main node components") {
        const node = get(0);
        const kind = (get(4) || "").toUpperCase();
        if (sub === "") {
          if (kind === "SPLICE") { splices++; return; }
          if (kind !== "CONNECTOR" || !node) return;
          const refs = refsFrom(parts);
          const primary = refs.leoni_pn || refs.supplier_pn || refs.customer_pn || node;
          const waysRaw = get(28);
          connectors.push({
            node_id: node, ...refs,
            leoni_pn_is_sap: isLeoniSAPPN(refs.leoni_pn),
            material: get(18), group_code: get(19), colour_code: get(27),
            colour: C.COLOUR_MAP[(get(27) || "").toUpperCase()] || get(27),
            ways: /^\d+$/.test(waysRaw || "") ? Number(waysRaw) : null,
            is_dummy: /DUMMY/i.test(primary) || /-DCW$/i.test(node),
            source_row: lineNo
          });
          return;
        }
        if (sub === "assemblies") {
          // Assembly rows leave col 0 blank: owning node in col 6, assembly P/N in col 8.
          if (get(6) || get(8)) assemblies.push({ node_id: get(6), assembly_pn: get(8), customer_pn: get(11), supplier_pn: get(12), source_row: lineNo });
          return;
        }
        if (!node) return;
        if (sub === "terminals" || sub === "seals" || sub === "plugs") {
          const rec = pinRec(node, get(1));
          const refs = refsFrom(parts);
          if (hasRef(refs)) rec[sub === "terminals" ? "terminal" : sub === "seals" ? "seal" : "plug"] = refs;
          return;
        }
        const item = { node_id: node, item_ref: get(6), ...refsFrom(parts), qty: parseQty(get(9)), source_row: lineNo };
        if (!hasRef(item)) {
          return;
        } else if (sub === "extras") extras.push(item);
        else if (sub === "other_components") otherComponents.push(item);
        else if (sub === "clips") clips.push(item);
        else if (sub === "multi_location") multiLocation.push(item);
        return;
      }

      if (section === "harness branch insulations") {
        const kind = get(18);
        if (!kind) return;
        branchInsulations.push({
          from_node: get(0), to_node: get(2), kind,
          leoni_pn: normalizeLeoniPN(get(19)), customer_pn: get(20), supplier_pn: get(21), source_row: lineNo
        });
      }
    });

    if (!connectors.length) throw new Error("No CONNECTOR records found — is this a Capital Harness .dsi export?");

    const pins = {};
    Object.keys(pinsRaw).forEach((node) => {
      pins[node] = Object.keys(pinsRaw[node]).sort(comparePins).map((k) => pinsRaw[node][k]);
    });
    return { meta, connectors, pins, extras, otherComponents, clips, multiLocation, assemblies, branchInsulations, splices };
  }

  return { parseDsi };
});
