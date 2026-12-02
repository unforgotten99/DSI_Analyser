import { describe, it, expect } from "vitest";
import { parseDsi, parseBom, dsiText, bomText, loadModel, accOf } from "./fixtures.js";

describe("DSI parser", () => {
  const dsi = parseDsi(dsiText);

  it("reads the harness header", () => {
    expect(dsi.meta).toMatchObject({ harness_ref: "24565116", design_pn: "26H00872A", design_rev: "03_rev04", customer_code: "VGTT" });
  });

  it("finds 47 connectors and skips splices", () => {
    expect(dsi.connectors).toHaveLength(47);
    expect(dsi.splices).toBe(24);
  });

  it("keeps Leoni, customer and supplier P/Ns in separate fields (v1 dropped the customer P/N)", () => {
    const a14 = dsi.connectors.find((c) => c.node_id === "A14.EA");
    expect(a14).toMatchObject({ leoni_pn: "P00674984", customer_pn: "22699976", supplier_pn: "1-2344950-1", ways: 95, colour: "Black" });
  });

  it("reads branch insulations at the real field offsets (v1 dropped all of them)", () => {
    expect(dsi.branchInsulations).toHaveLength(126);
    expect(dsi.branchInsulations.filter((b) => b.kind === "Fixed Tube").map((b) => b.leoni_pn).sort())
      .toEqual(["P00075199", "P00075199", "P00075222"]);
  });

  it("detects the Y42 in-house assembly", () => {
    expect(dsi.assemblies).toEqual([expect.objectContaining({ node_id: "Y42", assembly_pn: "78031480A" })]);
  });

  it("records terminals, seals and plugs per cavity", () => {
    const a43 = dsi.pins.A43;
    expect(a43).toHaveLength(6);
    expect(a43.filter((p) => p.plug)).toHaveLength(1);
    expect(a43.filter((p) => p.terminal && p.terminal.leoni_pn === "P00072131")).toHaveLength(5);
  });

  it("rejects files with no connectors", () => {
    expect(() => parseDsi("% Harness main node components\n")).toThrow(/No CONNECTOR/);
  });
});

describe("CompBOM parser", () => {
  const bom = parseBom(bomText);

  it("parses every row and ignores trailing extra columns", () => {
    expect(bom.rows).toHaveLength(145);
    expect(bom.warnings[0]).toMatch(/trailing column/);
    expect(bom.byPN.P00010927).toMatchObject({ group_name: "Clip", quantity: 1 });
  });

  it("exposes the design header", () => {
    expect(bom.header).toEqual({ design_name: "24565116_P03", design_rev: "03_rev04", design_pn: "26H00872A" });
  });

  it("counts 23 Connector rows", () => {
    expect(Object.values(bom.byPN).filter((b) => b.group_name === "Connector")).toHaveLength(23);
  });

  it("fails clearly on a missing column", () => {
    expect(() => parseBom("PartNumber;Unit\nP1;Each\n")).toThrow(/missing column/);
  });
});

describe("Reconciler", () => {
  const { model } = loadModel();

  it("matches the DSI and BOM headers (prefix-tolerant design name)", () => {
    expect(model.headerChecks.every((c) => c.ok)).toBe(true);
    expect(model.harness.short_ref).toBe("116");
  });

  it("flags the Y42 / P00814832 discrepancy and suggests the real housing", () => {
    const codes = model.discrepancies.map((d) => d.code);
    expect(codes).toEqual(expect.arrayContaining(["CONN_NOT_IN_BOM", "EXTRA_IS_CONNECTOR", "BOM_CONN_NOT_MAIN"]));
    const y42 = model.connectors.find((c) => c.node_id === "Y42");
    expect(y42.suggested_housing).toMatchObject({ leoni_pn: "P00814832", supplier_pn: "G4220" });
    expect(y42.assembly.assembly_pn).toBe("78031480A");
  });

  it("excludes plastic bags and anchors by default", () => {
    for (const node of ["B382", "G02.D", "S68", "Y42", "Y307"]) {
      expect(accOf(model, node, "P00130562")).toMatchObject({ type: "Packaging", include: false, noise: true });
      expect(accOf(model, node, "P00125625")).toMatchObject({ type: "Anchor", include: false });
    }
  });

  it("types accessories from the catalog and CompBOM", () => {
    expect(accOf(model, "B51", "P00003884")).toMatchObject({ type: "CDT", include: true, type_source: "catalog" });
    expect(accOf(model, "B118", "P00003889")).toMatchObject({ type: "CDT" });
  });

  it("applies saved Master DB rules over defaults", () => {
    const { model: m2 } = loadModel({ acc_rules: { P00012513: { new_type: "Cable Tie" } }, cap_rules: { P00059312: true } });
    expect(accOf(m2, "B382", "P00012513")).toMatchObject({ type: "Cable Tie", type_source: "master-rule" });
    expect(accOf(m2, "A45", "P00059312")).toMatchObject({ is_dust_cap: true, dust_cap_suggested: true });
  });

  it("attaches branch tubes as optional, excluded accessories", () => {
    const tube = model.connectors.find((c) => c.node_id === "S68").accessories.find((a) => a.source === "branch");
    expect(tube).toMatchObject({ type: "Tube", leoni_pn: "P00075222", include: false });
  });
});
