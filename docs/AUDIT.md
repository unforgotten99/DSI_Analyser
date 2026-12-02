# Audit — SPS v1.0.0, Implementation Plan & Current Code (v1)

**Date:** 2026-12-02
**Scope:** `docs/SPS.md`, `docs/IMPLEMENTATION_PLAN.md`, root JS (`parser.js`, `cdc_generator.js`, `xlsx_export.js`, `app.js`, `photo_db.js`), checked against the real fixtures in `docs/`.

Every finding below was confirmed against the fixture data, not inferred from the docs.

---

## 1. Bugs in the current code

| # | Where | Finding | Impact |
|---|---|---|---|
| I1 | `parser.js:153` `splitLeoniFields` | If col 8 holds a SAP P/N, the customer P/N in col 11 is **dropped**, because the `else if (!sapPN && !libRef)` branch never fires. All 46 real connectors end up with `leoni_lib_ref = null`. Any 8-digit customer P/N that starts with `4` is also misread as a SAP P/N. | Column G (`<CustomerPN> \| <SupplierPN>`) can't be produced. Not mentioned in the plan. |
| I2 | `parser.js:546` branch insulations | Uses field offsets 14/15/17, but the real layout puts kind, Leoni P/N and supplier ref at **18/19/20**. All 126 insulation rows are dropped without any error. | The plan's claim that Overlap Tape pollutes accessories is **wrong** for this DSI. The Fixed Tubes `P00075199` and `P00075222` are lost too. |
| I3 | `parser.js:487` | The `! Assemblies` subsection isn't recognised, so its rows fall into `multi_location` and are ignored. | The `Y42` in-house assembly (`78031480A`) isn't detected. |
| I4 | `parser.js:682` | The group key includes `pinSig` plus colour, material, sealing and TPA. | `B119` won't merge with `B51/B54/B207`. The plan has this right. |
| I5 | `parser.js:638` | Plastic bags (`P00130562`) and anchors (`P00125625`) are attached as accessories on B382, G02.D, S68, Y42 and Y307. | The plan has this right. |
| I6 | `xlsx_export.js:118` | The sheet has 113 columns, with `Réception` and `Comment` inserted. The reference is **111 columns (A..DG)** with `J` = Quantity. | The plan has this right. |
| I7 | `index.html:8` | SheetJS is loaded from the jsdelivr CDN. | Breaks the **100% offline** requirement. Not mentioned in the plan. |
| I8 | `parser.js:506` | Header parsing sets plant = col 12 (`Default site`). Design P/N (col 5, `26H00872A`) and revision (col 6, `03_rev04`) aren't extracted. | Needed for the DSI ↔ BOM header check. |
| I9 | — | There's no CompBOM parsing at all. | Expected. Part of the v2 scope. |
| I10 | extras qty | Extra-component quantities include `2.0` (B139 `P00907080`) and `6.0E-4` (label). | The Part B accessory multiplier must parse floats. |

## 2. Problems with the SPS

| # | Section | Finding |
|---|---|---|
| S1 | FR-A7 | "First sheet (`Order Form`)": in the reference workbook, `Order Form` is the **2nd** sheet (`Translation`, `Order Form`, `Detections-Matrix`). All labels in rows 1–19 are `HLOOKUP` formulas into `Translation`. The export has to write static (English) labels. |
| S2 | FR-A5 | Default TM qty = number of merged connectors, but the reference CDC disagrees: `B207 / B51 / B54 / B119` → **7**, `B565/Y322` → **4**, `B96C / M168` → **4**, most single connectors → **2**, `Y320` → **1**. |
| S3 | §3.1 | The SPS says "Always 1 DSI + 1 CompBOM per CDC". The reference CDC covers **several harnesses**: header `HARNESS REF = "164 et 457"`, and `B96C / M168` col H lists a CDT tagged `(référence : 164/457)` next to one tagged `116`. |
| S4 | FR-A7 col F | The reference writes `(ref: 116)`, the short form of `24565116`, not the full harness number. The format isn't defined. |
| S5 | FR-B2/B3 | "Wire all cavities" doesn't say **which terminal or seal goes into plugged cavities**. That's fine for single-type housings (e.g. A43: 5 T + 1 plug → 18). It isn't defined for hybrids that have plugs: **A14.EA** (95 ways, 49 plugged, 4 terminal P/Ns, 2 seal P/Ns), **A14.EB**, **XC302** (39 ways, 19 plugged, 2 terminal types), and **VCIF/VCIR** (one terminal, 2 seal P/Ns, 3–4 plugged). Seal-only hybrids: **B382**, **B139**. |
| S6 | FR-A4 | Keyword-based dust-cap suggestion will never fire on this DSI. Extra components carry P/Ns only, and `% Harness note information` is `!None`. Only saved `cap_rules` will pre-check boxes. |
| S7 | §3.2 | DSI harness ref `24565116` vs BOM `Design Name` `24565116_P03`: the header check must tolerate a prefix match. Design P/N and revision do match exactly. |
| S8 | §3.2 Y42 | The DSI housing `969144` is an in-house assembly. The real connector is `P00814832` (in extras, `Connector` in the BOM). The SPS flags this but doesn't say which P/N the CDC should use. |
| S9 | §6 | Google-hosted fonts and icons conflict with offline use. Use local/system fallbacks; the plan already does. |

## 3. Problems with the implementation plan

- **P1:** The test "B207/B51/B54/B119 → Qty 4" conflicts with the reference (7). It depends on S2.
- **P2:** It misses I1, I2, I3, I7 and S1, S3, S4, S5.
- **P3:** The claim that branch Overlap Tape pollutes accessories (finding #5) is wrong. The parser drops all branch insulation (I2).
- **P4:** It's a full rewrite of about 3,500 lines into about 25 files. It needs explicit keep/drop calls on the v1 features that aren't in the SPS: tabular CSV/HTML/XLSX import, global edits, pin rules, and photos embedded in Excel. In the reference, column `I` "Real connector picture" is outside our C/F/G/H/J columns.

## 4. What the plan gets right (verified)

- 47 DSI `CONNECTOR` rows and 23 BOM `Connector` rows. The BOM has trailing `;` on every row and extra values in column 8 on rows 30–39.
- Merge set `B207/B51/B54/B119` (all `P00060838` + `P00003884`), with `B118` kept separate (`P00003889`).
- 111-column Order Form layout, with `C`=Ways, `F`/`G`/`H` = housing and accessory refs, `I`=picture and `J`=Qty.
- A43: 6 ways, 5 × `P00072131` + 1 plug → 18 terminals and 18 seals.
