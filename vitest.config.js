// The real harness fixtures (docs/fixtures/) contain customer data and are not committed.
// When they are absent, only the fixture-free suites run.
import fs from "node:fs";

const FIXTURES = [
  "docs/fixtures/SIPD_SABER-24565116_P03-HDSI.dsi",
  "docs/fixtures/20260710_CompBOM_26H00872A_03_rev04.csv"
];
const hasFixtures = FIXTURES.every((f) => fs.existsSync(f));
if (!hasFixtures) console.warn("[tests] docs/fixtures/ not found: skipping fixture-based suites.");

const FIXTURE_SUITES = ["tests/dsiBomReconciler.test.js", "tests/cdcMerger.test.js", "tests/sampleBomEngine.test.js"];

export default {
  test: {
    include: ["tests/**/*.test.js"],
    exclude: hasFixtures ? ["node_modules/**"] : ["node_modules/**", ...FIXTURE_SUITES]
  }
};
