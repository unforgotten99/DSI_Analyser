// Shared loader for the real fixtures in docs/fixtures.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, "..");

export const { parseDsi } = require("../src/core/dsiParser.js");
export const { parseBom } = require("../src/core/bomParser.js");
export const { reconcile } = require("../src/core/reconciler.js");
export const merger = require("../src/core/cdcMerger.js");
export const { buildSampleBom } = require("../src/core/sampleBomEngine.js");

export const dsiText = fs.readFileSync(path.join(root, "docs/fixtures/SIPD_SABER-24565116_P03-HDSI.dsi"), "latin1");
export const bomText = fs.readFileSync(path.join(root, "docs/fixtures/20260710_CompBOM_26H00872A_03_rev04.csv"), "utf8");

export function loadModel(master) {
  const dsi = parseDsi(dsiText);
  const bom = parseBom(bomText);
  return { dsi, bom, model: reconcile(dsi, bom, master || {}) };
}

export const accOf = (model, node, pn) =>
  model.connectors.find((c) => c.node_id === node).accessories.find((a) => a.leoni_pn === pn);
