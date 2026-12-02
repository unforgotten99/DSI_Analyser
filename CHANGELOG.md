# Changelog

All notable changes are recorded here. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versioning: [SemVer](https://semver.org/).

## [2.0.0] — 2026-12-02

Full rewrite into a modular, offline, tested app (SPS v1.1.0). v1 is kept read-only in `legacy/v1/`.

### Added
- Paired **DSI + CompBOM** import, with a header check (design P/N, revision, prefix-tolerant design name) and a discrepancy report: housing missing from the BOM, an extra typed `Connector`, assemblies, quantity mismatches.
- **Part A:** missing-connector picker with search and filters; accessory include/exclude, type, P/N and qty edits; **dust-cap → `<node>_cap`** TM rows, kept per connector; **TM-spec merging** that ignores cavity plugs (`B51 / B54 / B119 / B207`); a mandatory **validation gate** based on a fingerprint of each row, so any edit clears that row's validation.
- **AA3118 Ver 6.0 Order Form** export (111 columns A..DG). Item rows fill only C, F, G, H and J.
- **Part B:** 3 samples per TM row, every cavity wired, plugs ignored. Plugged cavities are filled from sibling nodes; hybrid housings are flagged and their open cavities assigned manually. Per-TM breakdown plus an aggregated picking list, exported as `.xlsx` and `.csv` with a traceability header.
- **Immutable CDC backups** (IndexedDB + `.json` download for SharePoint), including inputs, decisions and the change log. History view to audit, re-export, reopen and import them.
- Master DB of accessory-type rules, dust-cap rules and connector overrides, with a team archive for import/export.
- Vitest suites against the real fixtures in `docs/fixtures/`.

### Fixed (v1 defects, see `docs/AUDIT.md`)
- The customer P/N (DSI col 11) was dropped whenever col 8 held a SAP P/N.
- Branch insulations were read at the wrong field offsets, so all 126 rows were lost.
- The `! Assemblies` subsection was ignored (the `Y42` in-house assembly).
- Plastic bags and anchors were attached as TM accessories.
- The Order Form had 113 columns with extra `Réception` and `Comment` columns, and the TM quantity was left blank.
- The app depended on a CDN (SheetJS) and broke offline.

### Removed
- Generic tabular CSV/HTML/XLSX import, and connector photos in the Excel file (decision 2026-12-02).

### Migration
- The v1 `localStorage` DB (`dsi_analyzer_db_v1`) is imported once and read-only: accessory rules, catalog, verified connectors, and the legacy pin rules and CDC history. v1 data is never deleted.
