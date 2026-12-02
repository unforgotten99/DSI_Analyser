# Software Product Specification (SPS)
## DSI Analyzer — Automotive Electrical Test Module CDC & Sample BOM System

**Document Version:** 1.1.0 (amended after the audit in `docs/AUDIT.md`; see §8)  
**Target Application Version:** 2.0.0  
**Date:** 2026-12-02  
**Domain:** Automotive Wiring Harness Industrialization — Production Engineering (LEONI WSD / AA3118)  

---

## 1. Purpose & Business Context

During automotive electrical harness industrialization, Production Engineering orders custom **Test Modules (TMs)** (approx. €2,000 per module) for electrical test boards (continuity, leak/vacuum test, connector presence, mechanical/accessory conformity). Historically, manual preparation of Test Module Specifications (*Cahier des Charges* / **CDC**) caused non-conformities, deviations, costly re-orders, and delays.

This web application digitalizes and standardizes the workflow into two coupled stages:
1. **Part A — Conform CDC Generator**: Ingests a harness **DSI file** + **CompBOM CSV**, reconciles them, lets the engineer select missing connectors, handles dust-cap splitting (`_cap`) and accessory validation, merges identical TM specifications, enforces human-in-the-loop validation, exports the official AA3118 Excel CDC (`Order Form`), and saves a traceable CDC backup.
2. **Part B — Sample Building Component List (Warehouse Picking BOM)**: Calculates the exact warehouse components required to build **3 physical samples per TM specification row**, fully wired across all cavities (ignoring cavity plugs), with explicit **Connector ↔ Terminal ↔ Seal** pairings.

---

## 2. Constraints & Operating Environment

| Constraint | Specification |
| :--- | :--- |
| **Execution Mode** | 100% offline, client-side (`index.html` opened directly via `file://` or synced local folder; **no backend server or build step required at runtime**). |
| **Team Storage & Sharing** | Shared **SharePoint folder** (via OneDrive sync or browser upload/download). Users export/import `.json` CDC backups & master databases to maintain team-wide traceability. |
| **Browser Persistence** | Local working data stored in **IndexedDB** (with automatic one-time migration from legacy `localStorage` key `dsi_analyzer_db_v1`). |
| **Visual Design System** | Aligned to `https://bom-intelligence-dashboard.web.app/` palette and typography (with local/system offline font fallbacks). |
| **Validation Policy (v2.0)** | Assistive + **Mandatory Human Validation Gate** before any CDC `.xlsx` or Part B list can be exported. |

---

## 3. Input Data Specifications

### 3.1 Paired Harness Inputs (1 DSI + 1 CompBOM per CDC in v2.0; every TM row carries its harness reference so multi-harness CDCs can be added later)
1. **Capital Harness `.dsi` File** (e.g., `docs/SIPD_SABER-24565116_P03-HDSI.dsi`):
   - Sections parsed:
     - Header / Harness Name Info (`harness_ref`, `design_pn`, `revision`, `plant`)
     - `% Harness note information` (`Connector` and `AdditionalComponent` notes)
     - `% Harness main node components`:
       - Main `CONNECTOR` rows (`node_id`, Leoni SAP P/N `P...`, Customer/Lib Ref, Supplier P/N, Housing Colour, Ways/Pins)
       - `! terminals` (pin-level terminal P/Ns)
       - `! seals` (pin-level seal P/Ns)
       - `! plug` (parsed for completeness/reconciliation, ignored in Part B sample totals)
       - `! harness extra node components` (attached accessories per node)
       - `! Assemblies` (to detect assembly-backed nodes such as `Y42`)
     - `% Harness branch insulations` (for optional conduit/tube detection; excluding spot/overlap tape noise)
2. **Component BOM `.csv` File** (e.g., `docs/20260710_CompBOM_26H00872A_03_rev04.csv`):
   - Semicolon-delimited (`;`) with columns: `Design Name`, `Design Revision`, `Design PartNumber`, `PartNumber`, `Group Name`, `Unit`, `Quantity`.
   - **Parser Resilience**: Must safely ignore unexpected trailing extra columns (observed on rows 30–39 of the reference BOM CSV).

### 3.2 DSI ↔ CompBOM Cross-Validation Rules
- **Header Match Check**: Compare DSI design/part/revision against BOM `Design Name`, `Design PartNumber`, `Design Revision`; warn if mismatched.
- **Category & Discrepancy Reconciliation**:
  - Cross-check DSI `CONNECTOR` P/Ns against BOM `Group Name === "Connector"`.
  - Flag discrepancies (e.g., DSI node `Y42` lists `969144` under main connectors, while `P00814832` sits in `! harness extra node components` and is typed `Connector` in CompBOM).
  - Enrich DSI components with BOM `Group Name` (`Connector`, `Terminal`, `Cavity Seal`, `Cavity Plug`, `Heat Shrink Sleeve`, `Clip`, `Tape`, `Tube`, `Other`) and total harness BOM `Quantity`.

---

## 4. Functional Requirements — Part A: CDC Generator

### FR-A1: User Identity & Project Metadata
- Every CDC session must capture:
  - **User Name (`Issued By`)** *(required)*
  - **Plant** (default `Leoni Agadir`, editable)
  - **Project** *(required)*
  - **Harness Reference** *(auto-filled from DSI/BOM, editable, required)*
  - **Date** *(auto-filled, required)*, Email, Phone, Order Nr., Cost Center, Preferred Delivery Date.

### FR-A2: Missing Connector Selection
- Engineers do **not** always order TMs for the entire harness.
- Provide a selectable table of all non-dummy connectors from the paired DSI+BOM import with:
  - Search by Connector Name (Node ID), Leoni P/N, Customer P/N, Supplier P/N.
  - Checkboxes to select **only the missing connectors** requiring a Test Module (plus Select All / Clear / Filter).

### FR-A3: Accessory Filtering & Exclusion of Packaging Noise
- Exclude **Plastic Bags** (e.g., `P00130562` / `PE-BAG-ETH` / `Plastic Bag`) automatically from CDC accessories.
- Allow non-TM routing/packaging items (e.g., `ANCHOR`, `Overlap Tape`, `Spot Tape`, `Label`) to be excluded by default or toggled off during validation.
- Keep TM-relevant accessories (`CDT`, `HSS`, `Clip`, `Cable Tie`, `Adaptor`, `Cover / Hood`, `Grommet`, `TPA`, etc.).

### FR-A4: Dust Cap Handling (`_cap`)
- **Manual Checking**: Each accessory row on a connector has a manual **"Dust Cap?" checkbox** in the validation table (pre-suggested if matching saved Dust Cap rules or keywords like `cap`, `cover`, `dust cap`, but always requiring/allowing manual check).
- **Separate TM Creation**: When an accessory is marked as a **Dust Cap**:
  1. Remove it from the parent connector's `Accessories` field (`Col H`).
  2. Create a **separate Test Module row** named `<ConnectorName>_cap` (e.g., `A14.EA_cap`).
  3. **Remain Per Connector**: Dust cap TMs are **not merged** across multiple connectors; each connector with a checked dust cap gets its own `<ConnectorName>_cap` TM row (default Qty = `1`).

### FR-A5: Connector Merging Rules
- Selected connector TMs (excluding `_cap` rows) are grouped and merged when they have **identical TM specifications**:
  - Same **Leoni P/N** (housing)
  - Same **Customer / Library P/N** and **Supplier P/N**
  - Same **Ways** (pin count)
  - Same normalized **TM-relevant Accessories** (after excluding dust caps & plastic bags)
- **Note**: Differences in harness-only pin population / cavity plugs (e.g., `B119` with 4 wires vs `B51`/`B54`/`B207` with 3 wires + 1 plug, all sharing `P00060838` + `CDT P00003884`) **must merge** into one row.
- **Merged Formatting**:
  - Connector names joined with ` / ` (e.g., `B207 / B51 / B54 / B119`).
  - Default `Quantity of test modules` = **2 × count of merged connector names** (single connector → `2`, two merged → `4`), **editable** by the user during validation. The factor is adjustable in the UI. *(v1.1: changed from 1× to match the reference CDC.)*

### FR-A6: Mandatory Human-in-the-Loop Validation Gate
- Before generating the CDC Excel file, the user must review every candidate TM row (including `_cap` rows) in an interactive validation table and:
  - Verify/correct **Connector Name(s)**, **Ways**, **Leoni P/N**, **Customer P/N**, **Supplier P/N**.
  - Verify/correct **Accessories** (type & P/Ns) and **Dust Cap** checkboxes.
  - Verify/adjust **Quantity of Test Modules**.
  - Mark each row (or confirm all) as **Validated by User** before the `Generate & Export CDC (.xlsx)` action unlocks.

### FR-A7: Official CDC Excel Export (`Order Form`)
- Generate an `.xlsx` workbook containing the `Order Form` sheet (the **2nd** sheet of `docs/fixtures/15-07-2026 CDC 116 finale.xlsx`; AA3118 Ver 6.0 header & 111-column grid). The reference labels are `HLOOKUP` formulas into its `Translation` sheet; the export writes them as static English text.
- `<HarnessRef>` in column F is the **short harness reference**: by default the last 3 digits of the DSI harness number (`24565116` → `116`), editable per CDC.
- Populate **only** the requested data columns for each TM row (rows `20+`):
  - **Column `C` (`Ways`)**: Number of cavities/pins (blank/N/A for `_cap` if not applicable or editable).
  - **Column `F` (`Housing Reference — Leoni nr°, index`)**: `<ConnectorName(s)> : CONNECTOR : <LeoniPN>\n(ref: <HarnessRef>)` (or `<ConnectorName>_cap : DUST CAP : <CapLeoniPN>\n(ref: <HarnessRef>)`).
  - **Column `G` (`Housing Reference — Supplier, Customer`)**: `<CustomerPN> | <SupplierPN>`.
  - **Column `H` (`Reference seals, clips, cable ties, cap`)**: Formatted TM accessories (`<Type>: <LeoniPN>, <CustomerPN>, <SupplierPN>`), excluding dust caps and plastic bags.
  - **Column `J` (`Quantity of test modules`)**: Validated numeric TM quantity.
- **All other item columns** (`A`, `B`, `D`, `E`, `I`, and `K..DG` test criteria / module type / test system / price) **must remain untouched/blank** per user specification (*"only column C/F/G/H/J in first sheet Order Form. the rest is not ours"*).
- Header rows `1..10` (`PLANT`, `PROJECT`, `HARNESS REF.`, `ISSUED BY`, `DATE`, etc.) remain populated for document identification.

### FR-A8: Traceability & CDC Backup
- Every generated CDC automatically creates an immutable **CDC Backup Record**:
  - Fields: `cdc_id`, `app_version`, `created_at`, `user_name`, `project`, `harness_ref`, `design_pn`, `design_rev`, `source_dsi_filename`, `source_bom_filename`, `selected_connector_nodes`, `excluded_nodes`, `validation_changes_log`, `part_a_rows`, `part_b_components`.
- Saved in local IndexedDB **and** downloadable as a portable `.json` backup file (plus `CDC_History` table) for placement in the team's SharePoint folder.
- Any saved CDC backup `.json` can be re-imported into the platform for audit, re-export, or Part B regeneration.

---

## 5. Functional Requirements — Part B: Warehouse Sample Component List

### FR-B1: Sample Quantity Multiplier
- For every validated TM row in Part A (including `_cap` TMs), calculate components for **3 physical samples total per TM specification row** (i.e., `SampleMultiplier = 3`, independent of `Quantity of test modules` order count).

### FR-B2: Full-Cavity Wiring & Cavity Plug Exclusion
- Every connector sample sent to the TM supplier must have **all cavities inserted with wires**, even if cavities are unplugged/spare in the production harness.
- **Ignore Cavity Plugs**: Any component from DSI `! plug` or BOM `Group Name === "Cavity Plug"` must **not** appear in Part B.

### FR-B3: Terminal & Seal Pairing per Connector
- For each connector TM row in Part A:
  - Identify the **Terminal P/N(s)** (Leoni P/N, Customer/Lib Ref, Supplier P/N) and **Seal P/N(s)** associated with that connector from DSI `! terminals` and `! seals` (cross-referenced with CompBOM).
  - For **single-terminal / single-seal housings**: total terminals needed = `Ways × 3`, total seals needed (if sealed) = `Ways × 3`.
  - For **hybrid / multi-terminal or multi-seal housings** (e.g., `A14.EA`, `XC302`, `B96C` where multiple terminal/seal P/Ns exist across cavities): display all paired Terminal & Seal P/Ns clearly, show cavity count (`Ways × 3` total terminals needed across the 3 samples), and flag the housing as **Hybrid (Multi-Terminal/Seal)** so the warehouse/sample-building team knows which terminal/seal variants belong to that connector.
  - **Plugged / unknown cavities (v1.1):** for a merged TM row, a cavity that is plugged on one node takes the terminal/seal of the same cavity on a sibling node. Any remaining unknown cavities are auto-filled **only** for single-terminal housings with at most one seal P/N. For hybrid housings they are listed as **unassigned**, and the engineer must assign them to a Terminal (+ Seal) P/N before Part B can be exported.
- For **`_cap` TM rows**: require `3` units of the dust cap P/N (no terminals/seals unless specified).
- For **TM accessories** attached to a connector TM row (`Col H`): require `accessory_qty_per_connector × 3` units per TM row.
- **Wires**: Wire P/Ns and lengths are **not** required in Part B.

### FR-B4: Consolidated Warehouse Picking View & Export
- Provide two synchronized views in Part B:
  1. **Per-Connector Sample Breakdown**: Connector Name(s), Housing P/Ns, Ways, Samples (`3`), Paired Terminal P/N(s), Paired Seal P/N(s), Required Accessories (`× 3`).
  2. **Aggregated Warehouse Picking List**: Summed quantities grouped by unique `Part Number` + `Category` (`Connector`, `Dust Cap`, `Accessory`, `Terminal`, `Seal`) for one-pass warehouse picking.
- Exportable to `.xlsx` and `.csv` (with traceability header: `CDC ID`, `Project`, `Harness Ref`, `Issued By`, `Date`).

---

## 6. UI / Visual Design Specification

Derived from `https://bom-intelligence-dashboard.web.app/`:
- **Fonts**:
  - UI Sans: `'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif`
  - Monospace (Part Numbers, Node IDs, CDC IDs, Counts): `'JetBrains Mono', 'Consolas', monospace`
  - Icons: `'Material Symbols Outlined'` (with crisp inline SVG fallbacks when completely offline)
- **Color Tokens**:
  - Primary: `#0050CB` | Primary Hover/Container: `#0066FF` | Primary Fixed Border: `#DAE1FF`
  - Secondary: `#515F74`
  - Tertiary / Verified: `#006645` (Container `#008259`, Badge Bg `#DCFCE7`, Badge Text `#15803D`)
  - Warning: Bg `#FEF3C7` / `#FFEDD5`, Text `#92400E` / `#C2410C`
  - Error / Danger: `#BA1A1A` (Container `#FFDAD6`, On Container `#93000A`, Badge Bg `#FEE2E2`)
  - Surfaces: Canvas `#F4F2FD` / `#F8FAFC`, Card `#FFFFFF`, Container `#EEEDF7`, Border `#C2C6D8` / `#E2E8F0`
  - Text: Primary `#1A1B22` (`#0F172A`), Muted `#424656` (`#64748B`)

---

## 7. Non-Functional Requirements & Traceability

- **Determinism & Testability**: Core parsing, reconciliation, dust-cap splitting, TM merging, and Part B BOM calculations must be pure functions testable via automated unit tests (`Vitest`) against the real `docs/` fixtures.
- **Versioning**: Semantic Versioning (`MAJOR.MINOR.PATCH`) tracked in `src/config/version.js`, `package.json`, `CHANGELOG.md`, and embedded into every CDC backup `.json` and exported file metadata.
- **No Data Loss**: Legacy `localStorage` data (`dsi_analyzer_db_v1`) is imported read-only into the v2 Master DB. The v1 data, including the `DSI_Analyzer_Photos_DB` photos, is never modified or deleted.

---

## 8. Decisions & Amendments (v1.1.0, 2026-12-02)

| Topic | Decision |
| :--- | :--- |
| Default TM quantity | 2 × merged connectors, editable (FR-A5). |
| Plugged cavities in hybrids | Engineer assigns them manually; Part B export stays blocked until every cavity is assigned (FR-B3). |
| Multi-harness CDC | Out of scope for v2.0. Rows carry the harness reference so it can be added later (§3.1). |
| v1 features kept | Master DB / rules only. **Dropped:** generic tabular CSV/XLSX import (it needed the SheetJS CDN, which breaks offline use) and connector photos (column `I` belongs to the plant, not to us). |
| Unknown accessory type | A TM row cannot be validated while any included accessory is typed `Other`, so `Other:` never reaches column H. |
| Order Form sheet | Single-sheet workbook named `Order Form`; static English labels (FR-A7). |
| Packaging noise | `P00130562` Plastic Bag and `P00125625` Anchor are excluded by default. Branch Fixed Tubes touching a connector are offered as optional accessories, excluded by default. |
