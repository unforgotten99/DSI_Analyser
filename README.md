# DSI Analyzer

**Test Module specification (CDC) and sample component list generator for automotive wiring harnesses.**

When a harness goes into production, Production Engineering orders custom **Test Modules** (about €2,000 each) for the electrical test boards. Writing the order specification (*Cahier des Charges*, CDC) by hand from the harness data is slow and error-prone. Mistakes lead to wrong modules, re-orders and delays.

DSI Analyzer reads the harness design export and its component BOM, then produces two documents:

| Output | What it is |
| :--- | :--- |
| **Part A: CDC Order Form** (`.xlsx`) | The AA3118 Ver 6.0 *WSD-Internal Order of Test Modules* sheet. One row per test module, with housing references, accessories and quantities. |
| **Part B: Sample picking list** (`.xlsx` / `.csv`) | Everything the warehouse must pick to build **3 fully wired samples** per test module: housings, dust caps, accessories, terminals and seals. |

It runs **100% offline in the browser**. There's no server, no installation and no internet connection, and your files never leave the computer.

---

## Features

- **Paired import:** a Capital Harness `.dsi` export plus its CompBOM `.csv`, cross-checked for design P/N, revision and connector discrepancies (for example, a housing missing from the BOM, or an extra component the BOM calls a connector).
- **Missing-connector selection:** search by node, Leoni, customer or supplier P/N and tick only the connectors that need a new test module.
- **Accessory review:**
  - Packaging noise (plastic bags, anchors) is excluded automatically.
  - Accessory types come from saved rules, a catalog or the BOM, and the engineer can correct them.
  - Any accessory can be marked as a **dust cap**, which creates its own `<connector>_cap` test-module row.
- **Smart merging:** connectors with the same test-module specification are merged into one row (for example `B51 / B54 / B119 / B207`), even when their cavity-plug population differs.
- **Mandatory human validation:** every row must be approved before anything can be exported. Editing a row afterwards clears its approval.
- **Faithful Order Form export:** the item rows fill only *Ways*, *Housing Reference (Leoni)*, *Housing Reference (Supplier, Customer)*, *Accessories* and *Quantity of test modules*. Every other column is left for the plant and the supplier.
- **Sample BOM:**
  - Every cavity is wired and cavity plugs are ignored.
  - Housings that use several terminal or seal types are flagged, and their unknown cavities must be assigned before export.
  - Two views: a per-module breakdown and an aggregated warehouse picking list.
- **Traceability:**
  - Every export creates an immutable backup (`.json`) with the inputs, the decisions and a change log, ready to drop into the team SharePoint folder.
  - Backups can be re-imported to audit them, re-export them or reopen them.
- **Team Master DB:** rules you save (accessory types, dust caps, verified connectors) are applied to every future harness. You can share them as a single archive file.

## Quick start

1. Download or clone this repository, for example into a OneDrive-synced SharePoint folder.
2. Open **`index.html`** in Chrome or Edge, either by double-clicking it or from the synced folder.
3. Follow the four steps at the top of the page:
   1. **Import:** drop the `.dsi` and the CompBOM `.csv`.
   2. **Select & Validate:** pick the missing connectors, review accessories and dust caps, approve each row.
   3. **Part A · CDC:** fill in the header (issued by, project, …), then click **Generate & Export CDC**. Store the backup `.json` that downloads with it in SharePoint.
   4. **Part B · Samples:** assign any open cavities, then export the picking list.

Your work is saved in the browser automatically. If the browser blocks site storage, the app still works but won't remember anything between sessions.

## Requirements

- **To use it:** a Chromium-based browser (Chrome or Edge). Nothing to install.
- **To develop it:** Node.js 18 or later, for the unit tests only.

```
npm install
npm test
```

The full test suites run against real harness files in `docs/fixtures/`. Those files contain customer data and are **not committed**. Without them, only the fixture-free tests run.

## Project structure

```
index.html            entry point (classic scripts, works from file://)
src/config/           version, domain constants (AA3118 columns, catalog, rules)
src/utils/            part-number helpers
src/core/             pure business logic: DSI parser, BOM parser, reconciler, CDC merger, sample BOM engine
src/exporters/        zero-dependency XLSX writer, Order Form and picking-list exporters
src/storage/          IndexedDB persistence (+ v1 migration), CDC backup service
src/ui/               state store, router and views
src/styles/           design tokens and layout
tests/                Vitest suites run against real harness fixtures
docs/                 product specification (SPS), implementation plan, audit
legacy/v1/            previous version, kept read-only for reference
```

The `src/core` modules are plain JavaScript with no DOM access. They load as ordinary `<script>` tags in the browser and through `require()` in Node, so the same code that runs in the app is the code the tests check.

## Documentation

- [Software Product Specification](docs/SPS.md)
- [Implementation plan](docs/IMPLEMENTATION_PLAN.md)
- [Audit of v1 and the specification](docs/AUDIT.md)
- [Changelog](CHANGELOG.md)

## Contributors

- **Hassan Boudraoui**: Production Engineering, specification and development of v2.0
