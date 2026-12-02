// Fixture-free tests: run on any clone.
import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const PN = require("../src/utils/pn.js");
const { parseBom } = require("../src/core/bomParser.js");
const { parseDsi } = require("../src/core/dsiParser.js");
const X = require("../src/exporters/xlsxWriter.js");

describe("P/N helpers", () => {
  it("normalises and classifies part numbers", () => {
    expect(PN.normalizeLeoniPN("NA123456")).toBe("P123456");
    expect(PN.isLeoniSAPPN("P00060838")).toBe(true);
    expect(PN.isLeoniSAPPN("984849")).toBe(false);
    expect(PN.parseQty("6.0E-4")).toBeCloseTo(0.0006);
    expect(PN.shortHarnessRef("24565116")).toBe("116");
  });
});

describe("CompBOM parser (synthetic)", () => {
  it("ignores trailing columns", () => {
    const csv = "Design Name;Design Revision;Design PartNumber;PartNumber;Group Name;Unit;Quantity;\nH_P01;01;D1;P0001;Clip;Each;2;99\n";
    const bom = parseBom(csv);
    expect(bom.byPN.P0001).toMatchObject({ group_name: "Clip", quantity: 2 });
    expect(bom.warnings).toHaveLength(1);
  });
});

describe("DSI parser (synthetic)", () => {
  it("reads a minimal connector with its customer P/N", () => {
    const f = Array(30).fill("");
    Object.assign(f, { 0: "X1", 4: "CONNECTOR", 8: "P00000001", 11: "12345678", 12: "1-111-1", 27: "BK", 28: "2" });
    const dsi = parseDsi(`% Harness main node components\n${f.join(":")}\n`);
    expect(dsi.connectors[0]).toMatchObject({ node_id: "X1", leoni_pn: "P00000001", customer_pn: "12345678", supplier_pn: "1-111-1", ways: 2 });
  });
});

describe("XLSX writer", () => {
  it("produces a valid ZIP container", () => {
    const bytes = X.buildXlsx({ stylesXml: "<styleSheet/>", sheets: [{ name: "S", rows: [{ r: 1, cells: { 0: { v: "a" } } }] }] });
    expect([bytes[0], bytes[1], bytes[2], bytes[3]]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    expect(X.colLetter(110)).toBe("DG");
  });
});
