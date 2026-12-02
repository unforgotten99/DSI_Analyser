import { describe, it, expect } from "vitest";
import { loadModel, merger, buildSampleBom } from "./fixtures.js";

const { model, bom } = loadModel();
const sample = (selected, state = {}) => {
  const rows = merger.buildTmRows(model, Object.assign({ selected }, state));
  return { rows, sb: buildSampleBom(rows, model, state, bom.byPN) };
};
const sumQty = (pairs, field, pn) => pairs.filter((p) => p[field] && p[field].leoni_pn === pn).reduce((s, p) => s + p.qty, 0);

describe("Part B sample list", () => {
  it("builds 3 samples per TM row regardless of TM quantity", () => {
    const { sb } = sample(["B51", "B54", "B119", "B207"]);
    expect(sb.perRow[0].housing.qty).toBe(3);
  });

  it("wires every cavity of a homogeneous housing and ignores the plug (A43: 6 × 3 = 18)", () => {
    const { sb } = sample(["A43"]);
    const r = sb.perRow[0];
    expect(r.is_hybrid).toBe(false);
    expect(sumQty(r.pairs, "terminal", "P00072131")).toBe(18);
    expect(sumQty(r.pairs, "seal", "P00004495")).toBe(18);
    expect(r.unassigned_cavities).toBe(0);
  });

  it("never lists cavity plugs", () => {
    const { sb } = sample(["A43", "B51", "G02.D", "Y114"]);
    const plugs = ["P00000611", "P00102444", "P00087927"];
    expect(sb.picking.filter((p) => plugs.includes(p.leoni_pn))).toEqual([]);
  });

  it("fills a merged row's plugged cavity from a sibling node (B51 cav 4 ← B119)", () => {
    const { sb } = sample(["B51", "B54", "B119", "B207"]);
    const r = sb.perRow[0];
    expect(r.pairs).toHaveLength(1);
    expect(r.pairs[0]).toMatchObject({ cavities: 4, qty: 12, source: "dsi" });
  });

  it("multiplies accessories by 3 × qty per connector", () => {
    const { sb } = sample(["B139"]);
    expect(sb.perRow[0].accessories[0]).toMatchObject({ leoni_pn: "P00907080", qty_per_connector: 2, qty: 6 });
  });

  it("flags hybrid housings and asks for plugged cavities to be assigned (A14.EA, XC302)", () => {
    const { sb } = sample(["A14.EA", "XC302"]);
    const a14 = sb.perRow.find((r) => r.tm_name === "A14.EA");
    const xc = sb.perRow.find((r) => r.tm_name === "XC302");
    expect(a14).toMatchObject({ is_hybrid: true, total_cavities: 95, unassigned_cavities: 49 });
    expect(xc).toMatchObject({ is_hybrid: true, total_cavities: 39, unassigned_cavities: 19 });
    expect(sb.complete).toBe(false);
  });

  it("completes a hybrid once the engineer assigns the open cavities", () => {
    const { rows } = sample(["XC302"]);
    const key = rows[0].key;
    const state = { cavityAssignments: { [key]: [
      { terminal: { leoni_pn: "P00006108" }, seal: { leoni_pn: "P00009881" }, cavities: 10 },
      { terminal: { leoni_pn: "P00006093" }, seal: { leoni_pn: "P00102617" }, cavities: 9 }
    ] } };
    const { sb } = sample(["XC302"], state);
    const r = sb.perRow[0];
    expect(r.unassigned_cavities).toBe(0);
    expect(sumQty(r.pairs, "terminal", "P00006108")).toBe((12 + 10) * 3);
    expect(sumQty(r.pairs, "terminal", "P00006093")).toBe((8 + 9) * 3);
    expect(sb.complete).toBe(true);
  });

  it("lists a dust cap TM as 3 units of the cap P/N with no terminals", () => {
    const id = model.connectors.find((c) => c.node_id === "Y320").accessories[0].id;
    const { sb } = sample(["Y320"], { accEdits: { [id]: { is_dust_cap: true } } });
    const cap = sb.perRow.find((r) => r.row_type === "CAP");
    expect(cap.housing).toMatchObject({ leoni_pn: "P00059311", qty: 3 });
    expect(cap.pairs).toEqual([]);
    expect(sb.picking.find((p) => p.category === "Dust Cap")).toMatchObject({ leoni_pn: "P00059311", qty: 3 });
  });

  it("aggregates the picking list by P/N + category", () => {
    const { sb } = sample(["Y34", "Y37A", "Y54"]);
    const t = sb.picking.find((p) => p.category === "Terminal" && p.leoni_pn === "P00006093");
    expect(t.qty).toBe(3 * 6);
    expect(t.used_by).toEqual(["Y34", "Y37A", "Y54"]);
    expect(t.unit).toBe("Each");
  });
});
