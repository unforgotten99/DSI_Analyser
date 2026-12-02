import { describe, it, expect } from "vitest";
import { loadModel, merger } from "./fixtures.js";

const { model } = loadModel();
const build = (state) => merger.buildTmRows(model, state);
const byName = (rows, name) => rows.find((r) => r.tm_name === name);

describe("TM merging", () => {
  const rows = build({ selected: ["B51", "B54", "B118", "B119", "B207"] });

  it("merges B51/B54/B119/B207 although B119 has 4 wires and the others 3 + 1 plug", () => {
    const merged = byName(rows, "B51 / B54 / B119 / B207");
    expect(merged).toBeDefined();
    expect(merged.nodes).toEqual(["B51", "B54", "B119", "B207"]);
  });

  it("keeps B118 separate (different CDT P00003889)", () => {
    expect(byName(rows, "B118").accessories.map((a) => a.leoni_pn)).toEqual(["P00003889"]);
    expect(rows).toHaveLength(2);
  });

  it("defaults TM qty to 2 × merged connectors and lets the user override it", () => {
    expect(byName(rows, "B51 / B54 / B119 / B207").tm_qty).toBe(8);
    expect(byName(rows, "B118").tm_qty).toBe(2);
    const key = byName(rows, "B51 / B54 / B119 / B207").key;
    expect(byName(build({ selected: ["B51", "B54", "B119", "B207"], rowEdits: { [key]: { tm_qty: 7 } } }), "B51 / B54 / B119 / B207").tm_qty).toBe(7);
  });

  it("only includes selected connectors", () => {
    expect(build({ selected: [] })).toEqual([]);
    expect(build({ selected: ["B118"] }).map((r) => r.tm_name)).toEqual(["B118"]);
  });

  it("does not merge connectors whose accessories differ", () => {
    const r = build({ selected: ["Y54", "B96C", "M168"] });
    expect(r.map((x) => x.tm_name)).toEqual(["B96C / M168", "Y54"]);
  });
});

describe("Accessory filtering", () => {
  it("never puts plastic bags or anchors in column H", () => {
    const rows = build({ selected: ["B382", "G02.D", "S68", "Y307"] });
    rows.forEach((r) => {
      expect(merger.colH(r)).not.toMatch(/P00130562|P00125625/);
    });
  });

  it("lets the user re-include or exclude an accessory", () => {
    const id = model.connectors.find((c) => c.node_id === "B118").accessories[0].id;
    const r = build({ selected: ["B118"], accEdits: { [id]: { include: false } } });
    expect(merger.colH(r[0])).toBe("");
  });
});

describe("Dust cap split", () => {
  const capId = (node, pn) => model.connectors.find((c) => c.node_id === node).accessories.find((a) => a.leoni_pn === pn).id;

  it("moves a checked dust cap to its own <node>_cap row, removed from column H", () => {
    const id = capId("Y320", "P00059311");
    const rows = build({ selected: ["Y320"], accEdits: { [id]: { is_dust_cap: true } } });
    expect(rows.map((r) => r.tm_name)).toEqual(["Y320", "Y320_cap"]);
    expect(merger.colH(rows[0])).toBe("");
    expect(rows[1]).toMatchObject({ row_type: "CAP", leoni_pn: "P00059311", tm_qty: 1 });
    expect(merger.colF(rows[1], "116")).toBe("Y320_cap : DUST CAP : P00059311\n(ref: 116)");
  });

  it("keeps cap rows per connector — never merged across connectors", () => {
    const ids = ["Y110", "Y161"].map((n) => capId(n, "P00059311"));
    const rows = build({ selected: ["Y110", "Y161"], accEdits: { [ids[0]]: { is_dust_cap: true }, [ids[1]]: { is_dust_cap: true } } });
    expect(rows.map((r) => r.tm_name)).toEqual(["Y110 / Y161", "Y110_cap", "Y161_cap"]);
  });
});

describe("Order Form cell text", () => {
  const [row] = build({ selected: ["B565", "Y322"] });
  it("formats C / F / G / H / J like the reference CDC", () => {
    expect(merger.colC(row)).toBe(2);
    expect(merger.colF(row, "116")).toBe("B565 / Y322 : CONNECTOR : P00596022\n(ref: 116)");
    expect(merger.colG(row)).toBe("60116178 | 5-2297790-1");
    expect(merger.colH(row)).toBe("CDT: P01204606, 60118208, 88.000005446");
    expect(merger.colJ(row)).toBe(4);
  });
});

describe("Validation gate", () => {
  it("stays closed until every row is validated, and re-closes when a row changes", () => {
    const rows = build({ selected: ["B118", "Y34"] });
    expect(merger.gateStatus(rows, {}).open).toBe(false);
    const v = Object.fromEntries(rows.map((r) => [r.key, r.fingerprint]));
    expect(merger.gateStatus(rows, v).open).toBe(true);
    const edited = build({ selected: ["B118", "Y34"], rowEdits: { [rows[0].key]: { tm_qty: 3 } } });
    expect(merger.gateStatus(edited, v).open).toBe(false);
  });

  it("blocks rows whose accessories still have no type (XC302 'Other')", () => {
    const rows = build({ selected: ["XC302"] });
    expect(merger.gateStatus(rows, { [rows[0].key]: rows[0].fingerprint }).blocked).toHaveLength(1);
  });

  it("blocks rows with missing data even when validated", () => {
    const rows = build({ selected: ["B118"], connEdits: { B118: { leoni_pn: "" } } });
    const v = { [rows[0].key]: rows[0].fingerprint };
    expect(merger.gateStatus(rows, v).blocked).toHaveLength(1);
  });
});
