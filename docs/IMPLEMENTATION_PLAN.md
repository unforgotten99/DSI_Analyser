# Implementation Plan
## DSI Analyzer v2.0 — Modular Architecture, CDC Generator (Part A) & Sample BOM (Part B)

> **Status (2026-12-02): implemented as v2.0.0.** Differences from this plan:
> - Fixtures moved to `docs/fixtures/`.
> - The default TM qty is 2 × connectors, so the B51/B54/B119/B207 test expects 8.
> - Hybrid plugged cavities are assigned manually.
> - Photos and tabular import were dropped.
> - The parser fixes from `docs/AUDIT.md` (customer P/N, branch-insulation offsets, assemblies) were added.
> - `ui/views/dashboardView.js` was folded into the Import view, and `photoStore.js` was not built.
>
> See SPS §8 and `CHANGELOG.md`.

**Target Version:** `2.0.0`  
**Reference Spec:** [SPS.md](file:///c:/Users/hp/Downloads/DSI_Analyser-main/docs/SPS.md)  
**Runtime Constraint:** 100% offline via direct `index.html` execution (`file://` compatible, zero server/bundler requirement at runtime).

---

## 1. Current State & Key Codebase Findings

Audit of the existing workspace revealed:
1. **Global Script Architecture**: 7 root files ([index.html](file:///c:/Users/hp/Downloads/DSI_Analyser-main/index.html), [style.css](file:///c:/Users/hp/Downloads/DSI_Analyser-main/style.css), [app.js](file:///c:/Users/hp/Downloads/DSI_Analyser-main/app.js), [parser.js](file:///c:/Users/hp/Downloads/DSI_Analyser-main/parser.js), [cdc_generator.js](file:///c:/Users/hp/Downloads/DSI_Analyser-main/cdc_generator.js), [photo_db.js](file:///c:/Users/hp/Downloads/DSI_Analyser-main/photo_db.js), [xlsx_export.js](file:///c:/Users/hp/Downloads/DSI_Analyser-main/xlsx_export.js)) using `localStorage` (`dsi_analyzer_db_v1`) + `IndexedDB` (`DSI_Analyzer_Photos_DB`).
2. **No Paired DSI + CompBOM Ingestion**: Only single-file import exists; CompBOM `Group Name`, `Design PartNumber`, `Design Revision`, and harness quantities are unused.
3. **Over-Strict Grouping Key**: [parser.js](file:///c:/Users/hp/Downloads/DSI_Analyser-main/parser.js#L682-L685) includes `pinSig` in `techSig`, preventing `B119` (4 terminals, 0 plugs) from merging with `B51 / B54 / B207` (3 terminals, 1 plug) even though [15-07-2026 CDC 116 finale.xlsx](file:///c:/Users/hp/Downloads/DSI_Analyser-main/docs/15-07-2026%20CDC%20116%20finale.xlsx) Row 24 merges them.
4. **No Dust Cap Splitting (`_cap`)**: `Cap / Cover` items are embedded into `accessories_text` instead of spawning separate `<ConnectorName>_cap` TMs.
5. **Noise in Accessories**: `PE-BAG-ETH` (`P00130562` Plastic Bag), `ANCHOR 60X38X1.2` (`P00125625`), and branch `Overlap Tape` are attached to connector accessories.
6. **Excel Schema Drift**: [xlsx_export.js](file:///c:/Users/hp/Downloads/DSI_Analyser-main/xlsx_export.js#L118-L151) uses 113 columns (inserting `Réception` and `Comment` and leaving `Quantity of test modules` blank), whereas the target `Order Form` is 111 columns (`A..DG`) and only columns `C`, `F`, `G`, `H`, and `J` should be populated by our tool.
7. **Missing Part B & Backup Traceability**: No 3-sample warehouse BOM, no Terminal+Seal pairing output, and no self-contained SharePoint-ready CDC backup archive.

---

## 2. Target Folder Structure (Offline `file://` Compatible + Testable)

Because `index.html` must work directly over `file://` without ES module CORS errors, runtime scripts under `src/` will use **classic ordered `<script defer src="src/...">` tags** attached to a clean `window.DSI` namespace (using IIFEs + UMD-style exports so Node/Vitest can import and test pure `src/core/` modules directly!).

```text
DSI_Analyser-main/
├── index.html                          # App entry point (loads src/styles + src/scripts)
├── CHANGELOG.md                        # Keep-a-Changelog SemVer history
├── package.json                        # Dev-only scripts (vitest unit tests) — not required at runtime
├── docs/
│   ├── SPS.md                          # Software Product Specification
│   ├── IMPLEMENTATION_PLAN.md          # This plan
│   ├── SIPD_SABER-24565116_P03-HDSI.dsi
│   ├── 20260710_CompBOM_26H00872A_03_rev04.csv
│   └── 15-07-2026 CDC 116 finale.xlsx
├── src/
│   ├── config/
│   │   ├── version.js                  # APP_VERSION ("2.0.0"), SCHEMA_VERSION (2), FEATURE_FLAGS
│   │   └── constants.js                # Colour map, accessory keywords, excluded packaging PNs, AA3118 headers
│   ├── styles/
│   │   └── theme.css                   # BOM Intelligence Dashboard palette & typography + layout styles
│   ├── utils/
│   │   ├── pnNormalizer.js             # P/N normalization (P/4, Customer, Supplier), escaping, dates
│   │   └── dom.js                      # Safe DOM rendering & CSV helpers
│   ├── core/                           # Pure business logic (100% unit-testable in Node & Browser)
│   │   ├── dsiParser.js                # Capital Harness .dsi parser (connectors, pins, extras, assemblies)
│   │   ├── bomParser.js                # CompBOM .csv parser (handles trailing empty/extra cols)
│   │   ├── reconciler.js               # DSI <-> CompBOM matching, discrepancy flags (e.g. Y42)
│   │   ├── cdcMerger.js                # Missing connector filter, dust-cap _cap split, TM spec merging
│   │   └── sampleBomEngine.js          # Part B: 3 physical samples/row, ignore plugs, terminal+seal pairing
│   ├── storage/
│   │   ├── db.js                       # IndexedDB store (harnesses, master DB, rules, CDC backups) + v1 migration
│   │   ├── photoStore.js               # IndexedDB sample photo storage & Canvas compression
│   │   └── backupService.js            # SharePoint-ready CDC backup .json export/import + full DB archive
│   ├── exporters/
│   │   ├── zipBuilder.js               # Zero-dependency CRC32 ZIP store + XML helpers
│   │   ├── cdcXlsxExporter.js          # AA3118 Ver 6.0 (111-col) Order Form writer (populates C, F, G, H, J)
│   │   └── pickingListExporter.js      # Part B Warehouse Sample Picking List (.xlsx & .csv)
│   └── ui/
│       ├── router.js                   # Navigation, version badge, global state coordinator
│       ├── views/
│       │   ├── dashboardView.js        # Overview KPIs, quick search, SharePoint backup/restore actions
│       │   ├── importView.js           # Dual DSI + CompBOM upload & reconciliation diff report
│       │   ├── validationView.js       # Missing connector picker, dust-cap checkboxes, inline edits & approval
│       │   ├── cdcView.js              # Part A: Merged TM preview, header form, CDC export & backup save
│       │   ├── sampleBomView.js        # Part B: 3-sample breakdown + aggregated warehouse picking list
│       │   ├── masterDbView.js         # Verified Connectors, Accessory Rules, Dust Cap Rules, Photo Gallery
│       │   └── historyView.js          # Traceability log (User, Project, Harness, CDC Backup viewer/re-export)
│       └── app.js                      # Application bootstrap & event wiring
└── tests/
    ├── dsiBomReconciler.test.js        # Tests using docs/ DSI + CompBOM fixtures
    ├── cdcMerger.test.js               # Tests merging (B207/B51/B54/B119 vs B118), _cap splitting, bag exclusion
    └── sampleBomEngine.test.js         # Tests 3 samples/row, plug exclusion, terminal/seal pairing (incl. A14.EA)
```

---

## 3. Detailed Implementation Phases

### Phase 0: Folder Structure, Versioning & Design System Foundation
1. **Versioning Infrastructure**:
   - Create `src/config/version.js` exporting `APP_VERSION = "2.0.0"`, `DB_SCHEMA_VERSION = 2`, and a structured `FEATURES` registry so future features are tracked cleanly.
   - Create `CHANGELOG.md` following Keep a Changelog + SemVer.
   - Create `package.json` (devDependencies: `vitest` for testing `src/core/`). Keep runtime 100% vanilla JS/CSS in `index.html`.
2. **Design System (`src/styles/theme.css`)**:
   - Import `Inter` and `JetBrains Mono` (Google Fonts with offline fallback `'Segoe UI', system-ui, sans-serif` and `'Consolas', monospace`).
   - Apply exact BOM Intelligence Dashboard CSS custom properties:
     - `--primary: #0050CB`, `--primary-container: #0066FF`, `--primary-fixed: #DAE1FF`
     - `--secondary: #515F74`, `--tertiary: #006645`, `--error: #BA1A1A`, `--error-container: #FFDAD6`
     - `--surface-canvas: #F4F2FD`, `--surface-card: #FFFFFF`, `--surface-container: #EEEDF7`, `--border-outline: #C2C6D8`
     - `--text-primary: #1A1B22`, `--text-muted: #424656`
   - Style tables, monospace P/N badges, step-progress wizard (`1. Import DSI+BOM → 2. Select & Validate → 3. Part A: CDC → 4. Part B: Warehouse List`), and status pills.
3. **Storage Upgrade & Migration (`src/storage/db.js`)**:
   - Create IndexedDB store `DSI_Analyzer_V2` with object stores: `harnesses`, `master_components`, `acc_rules`, `cap_rules`, `cdc_backups`, `audit_logs`, `settings`.
   - On startup, automatically detect `localStorage.getItem("dsi_analyzer_db_v1")` and migrate existing `master_components`, `acc_rules`, `catalog`, `accessory_types`, `cdc_history`, and `global_edits` non-destructively.

### Phase 1: Dual-File Parsing & DSI ↔ CompBOM Reconciliation
1. **`src/core/dsiParser.js`**:
   - Extract `parseCapitalDSI(text)` from existing `parser.js`, preserving all sections (`header`, `harness note information`, `harness main node components`, `! terminals`, `! seals`, `! plug`, `! harness extra node components`, `! Assemblies`, `% Harness branch insulations`).
   - Fix `extraComponents` parsing so **Plastic Bags** (`P00130562` / `PE-BAG-ETH`) are flagged `is_packaging: true` and excluded from TM accessories by default.
   - Preserve Customer/Library Ref (col 11, e.g., `60116178`, `984849`) explicitly as `customer_pn` alongside `leoni_pn` (col 8) and `supplier_pn` (col 12).
2. **`src/core/bomParser.js`**:
   - Parse semicolon-delimited CompBOM CSV (`Design Name`, `Design Revision`, `Design PartNumber`, `PartNumber`, `Group Name`, `Unit`, `Quantity`), ignoring malformed trailing columns (e.g., col 8 values on rows 30–39).
   - Aggregate by `PartNumber` and expose lookup map `bomByPN`.
3. **`src/core/reconciler.js`**:
   - `reconcileDsiAndBom(dsiResult, bomResult)`:
     - Verify `Design PartNumber` / `Revision` match between DSI and BOM.
     - Enrich every connector, accessory, terminal, and seal with BOM `group_name`, `unit`, and `bom_qty`.
     - Detect and report discrepancies: e.g., connector in BOM not in DSI main connectors (`P00814832` on `Y42`), DSI connector missing in BOM (`969144`), or `Other` BOM items needing classification.
     - Separate connector-level accessories from branch tape noise (`Overlap Tape`, `Spot Tape`).

### Phase 2: Part A — Selection, Dust Cap Splitting, Merging & Validation
1. **`src/core/cdcMerger.js`**:
   - **Step 1 — Selection**: Filter connectors to user-checked missing connector names (e.g., `["B565", "Y322", "B207", "B51", "B54", "B119", "B118", ...]`).
   - **Step 2 — Dust Cap Extraction (Per Connector)**:
     - For each selected connector, check accessories flagged with `is_dust_cap === true` (via manual validation checkbox or saved `cap_rules`).
     - Strip dust-cap accessories from the connector's TM accessory list.
     - Emit a separate TM row `{ rowType: "CAP", tmName: "${node}_cap", connectorNames: [node], leoniPN: cap.leoni_pn, customerPN: cap.customer_pn, supplierPN: cap.supplier_pn, ways: "", accessories: [], tmQty: 1 }`.
   - **Step 3 — TM Spec Merging (Connectors)**:
     - Build canonical TM signature for each selected connector:
       `leoni_pn || customer_pn || supplier_pn || ways || housing_colour || sorted_tm_accessories_signature`
       *(Explicitly excludes `pin_details` / cavity plugs so `B119` merges with `B51/B54/B207`!)*.
     - Merge matching connectors into a single TM row:
       - `connectorNames`: `["B207", "B51", "B54", "B119"]` → formatted `B207 / B51 / B54 / B119`
       - `tmQty`: `connectorNames.length` (default = count of merged connectors, user-editable)
       - `accessories`: deduplicated TM-relevant accessories (`CDT`, `HSS`, etc.) with `(Leoni, Customer, Supplier)` P/Ns.
2. **`src/ui/views/validationView.js` (Human-in-the-Loop Gate)**:
   - Displays every selected connector before merging + live preview of merged Part A rows.
   - Allows:
     - Checking/unchecking missing connectors
     - Toggling **"Dust Cap"** checkbox on any accessory (immediately splitting/un-splitting `_cap` TM row)
     - Toggling **"Include/Exclude"** on any accessory (with `Plastic Bag` excluded by default)
     - Editing Leoni/Customer/Supplier P/Ns, Ways, Accessory Type/P/Ns, and TM Qty
     - Saving verified overrides into `Master DB` / `acc_rules` / `cap_rules` so future DSIs auto-apply them
     - Explicit **"Approve & Validate CDC"** confirmation button required before export.

### Phase 3: Official CDC Excel Export (`C/F/G/H/J`) & SharePoint Traceability Backup
1. **`src/exporters/cdcXlsxExporter.js`**:
   - Rebuild worksheet generator to match the exact **111-column (`A..DG`)** structure of `docs/15-07-2026 CDC 116 finale.xlsx` (`Order Form`):
     - Rows `1..10`: Official header metadata (`PLANT`, `PROJECT`, `HARNESS REF.`, `ISSUED BY`, `DATE`, etc.).
     - Rows `18..19`: Official section group headers and column titles (`A..DG`).
     - Rows `20+`: Populate **strictly** Columns **`C` (Ways)**, **`F` (`<Names> : CONNECTOR : <LeoniPN>\n(ref: <HarnessRef>)`)**, **`G` (`<CustomerPN> | <SupplierPN>`)**, **`H` (`<Type>: <LeoniPN>, <CustomerPN>, <SupplierPN>`)**, and **`J` (`Quantity of test modules`)**. Leave all remaining item columns (`A`, `B`, `D`, `E`, `I`, and `K..DG`) blank/untouched.
2. **`src/storage/backupService.js`**:
   - On every CDC export, persist an immutable `CDCBackupRecord` to IndexedDB (`cdc_backups`) **and** trigger/offer `.json` backup download (`CDC_Backup_<Project>_<Harness>_<CDC_ID>_<User>.json`) ready to drop into SharePoint.
   - Include: `cdc_id`, `app_version`, `created_at`, `user_name`, `project`, `harness_ref`, `design_pn`, `design_rev`, `input_files`, `selected_nodes`, `validation_overrides`, `part_a_cdc_rows`, `part_b_sample_bom`.
   - Support importing any `.json` CDC backup (or full team DB archive) from SharePoint into `historyView.js` to view, audit, re-export `.xlsx`, or inspect Part B.

### Phase 4: Part B — Warehouse Sample Component List
1. **`src/core/sampleBomEngine.js`**:
   - Input: Validated Part A TM rows + reconciled DSI/BOM connector pin & accessory details.
   - Constant: `SAMPLES_PER_SPEC = 3` (3 physical samples total per TM row).
   - Processing per TM row:
     - **Housing / Cap**: `1 × 3 = 3` units of the connector housing (or dust cap P/N for `_cap` rows).
     - **Accessories**: For each included TM accessory on the row, `acc_qty_per_connector × 3` units.
     - **Terminals & Seals (Ignore Plugs)**:
       - Read DSI `! terminals` and `! seals` for the representative connector node(s) of the TM row; **ignore `! plug`**.
       - Extract unique Terminal P/N(s) (with Leoni, Customer, Supplier refs) and Seal P/N(s).
       - Calculate `total_cavities_to_wire = Number(ways) * 3` (since all cavities must be inserted with wires).
       - If single Terminal P/N & single Seal P/N: assign `qty = ways * 3` directly.
       - If **Hybrid** (multiple Terminal P/Ns or Seal P/Ns on the connector, e.g., `A14.EA`, `XC302`, `B96C`): list all paired Terminal & Seal P/Ns with their harness cavity counts and mark `is_hybrid = true` + `total_terminal_positions = ways * 3` for warehouse verification.
   - Produce both:
     - `perTmBreakdown[]` (Connector ↔ Terminal ↔ Seal ↔ Accessories table)
     - `aggregatedPickingList[]` (grouped by unique `PartNumber` + `Category`, cross-referenced with CompBOM `Unit` & `Design Quantity`).
2. **`src/ui/views/sampleBomView.js` & `src/exporters/pickingListExporter.js`**:
   - Render interactive Part B view with filter by Category (`Connector`, `Dust Cap`, `Accessory`, `Terminal`, `Seal`), hybrid badges, and one-click export to **Warehouse Picking List (`.xlsx` & `.csv`)**.

### Phase 5: Automated Testing & Audit Verification
1. Create Vitest test suites in `tests/` importing the pure `src/core/` modules directly and asserting against `docs/SIPD_SABER-24565116_P03-HDSI.dsi` and `docs/20260710_CompBOM_26H00872A_03_rev04.csv`:
   - `dsiBomReconciler.test.js`: Verifies 47 DSI connector positions, 23 BOM connector rows, `Y42` / `P00814832` discrepancy detection, and CompBOM trailing-column resilience.
   - `cdcMerger.test.js`: Verifies `B207 / B51 / B54 / B119` merge to Qty `4`, `B118` stays separate (`P00003889`), `P00130562` plastic bags are excluded, and checking a dust cap splits `<node>_cap` per connector without leaking into `Col H`.
   - `sampleBomEngine.test.js`: Verifies `3` physical samples per TM row, `0` cavity plugs in Part B, exact `Ways × 3` terminal/seal counts for homogeneous connectors (e.g., `A43`: `6 × 3 = 18` terminals & seals despite 1 plug in DSI), and hybrid flagging on `A14.EA` / `XC302`.
2. Manual end-to-end browser verification via direct `file://.../index.html` launch (confirming zero CORS errors, exact `C/F/G/H/J` Excel cell placement, and `.json` backup round-trip).
