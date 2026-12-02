/* DSI Analyzer — AA3118 Ver 6.0 "Order Form" writer (pure).
 * Layout mirrors docs/fixtures/15-07-2026 CDC 116 finale.xlsx (111 columns A..DG, headers rows 1-19, items from row 20).
 * Item rows populate ONLY columns C, F, G, H and J — every other item cell is left blank for the plant/supplier.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./xlsxWriter.js"), require("../config/constants.js"), require("../core/cdcMerger.js"), require("../config/version.js"));
  } else { root.DSI = root.DSI || {}; root.DSI.cdcXlsxExporter = factory(root.DSI.xlsxWriter, root.DSI.constants, root.DSI.cdcMerger, root.DSI.version); }
})(typeof globalThis !== "undefined" ? globalThis : this, function (X, C, M, V) {
  const NCOLS = 111; // A..DG
  const COL = { A: 0, C: 2, E: 4, F: 5, G: 6, H: 7, I: 8, J: 9, K: 10, V: 21, BP: 67, BQ: 68, CJ: 87, CK: 88, CL: 89, CP: 93, CQ: 94, DA: 104, DB: 105, DE: 108, DF: 109, DG: 110 };

  // cellXfs indices
  const S = { LABEL: 1, VALUE: 2, LANG: 3, TITLE: 4, NOTE: 5, G_PE: 6, G_STD: 7, G_SPEC: 8, G_TYPE: 9, G_SYS: 10, G_GREY: 11, H_PE: 12, H_ROT: 13, CELL: 14, CELL_NUM: 15, BOX: 16, VER: 17 };

  const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="5"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font><font><b/><sz val="14"/><name val="Arial"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/></font><font><sz val="8"/><name val="Arial"/></font></fonts>
<fills count="10"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF2F2F2"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF333399"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFCCFFCC"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFF99CC"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFCCCCFF"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFCC99FF"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFC0C0C0"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF99CC00"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FF000000"/></left><right style="thin"><color rgb="FF000000"/></right><top style="thin"><color rgb="FF000000"/></top><bottom style="thin"><color rgb="FF000000"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="18">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="1" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="1" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="1" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="1" fillId="7" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="1" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="1" fillId="9" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="4" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="bottom" textRotation="90" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="right"/></xf>
</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

  function block(cells, c0, c1, v, s) {
    for (let c = c0; c <= c1; c++) cells[c] = { v: c === c0 ? v : "", s };
  }

  /**
   * @param {object} cdc { header:{…ORDER_FORM_HEADER_FIELDS keys}, short_ref, rows:[TM rows], cdc_id }
   * @returns {Uint8Array}
   */
  function buildOrderForm(cdc) {
    const h = cdc.header || {};
    const rows = [], merges = [];
    const R = (r, ht, cells) => rows.push({ r, ht, cells });
    const L = X.colLetter;

    // Rows 1..10 — identification block
    C.ORDER_FORM_HEADER_FIELDS.forEach(([label, key], i) => {
      const r = i + 1, cells = {};
      block(cells, COL.A, COL.E, label, S.LABEL); merges.push(`A${r}:E${r}`);
      cells[COL.F] = { v: h[key] || "", s: S.VALUE };
      if (r === 2) {
        cells[COL.H] = { v: 2, s: S.LANG, n: true };
        block(cells, COL.I, COL.V, "Choice of Language: \n\nEspanol: 1           English:  2             Francais: 3              Deutsch:  4", S.NOTE);
      }
      if (r === 3) { cells[COL.H] = { v: "", s: S.LANG }; block(cells, COL.I, COL.V, "", S.NOTE); cells[COL.DG] = { v: "Ver 6.0 - Dec. 2023", s: S.VER }; }
      if (r === 9) block(cells, COL.G, COL.CL, "WSD-INTERNAL ORDER OF TEST MODULES (According to AA3118)", S.TITLE);
      if (r === 10) block(cells, COL.G, COL.CL, "", S.TITLE);
      R(r, r === 2 || r === 3 ? 24 : 16, cells);
    });
    merges.push("H2:H3", "I2:V3", "G9:CL10", "H11:CL11");

    // Rows 12..15 — responsibility legend
    R(12, 16, { 1: { v: "", s: S.G_PE }, [COL.C]: { v: "to be fill by Production Engineering", s: 0 } });
    R(13, 16, { 1: { v: "", s: S.G_STD }, [COL.C]: { v: "to be fill by S / E / SE Production Technology", s: 0 } });
    const r14 = { 1: { v: "", s: S.G_GREY }, [COL.C]: { v: "to be fill by Supplier", s: 0 } }, r15 = {};
    block(r14, COL.K, COL.DE, "RESPONSIBLE PLANT PROCESS OWNER TEST TECHNOLOGY", S.G_STD); block(r15, COL.K, COL.DE, "", S.G_STD);
    block(r14, COL.DF, COL.DG, "Supplier", S.G_GREY); block(r15, COL.DF, COL.DG, "", S.G_GREY);
    R(14, 16, r14); R(15, 16, r15);
    merges.push("K14:DE15", "DF14:DG15");

    // Row 18 — section groups
    const r18 = {};
    [[COL.A, COL.J, "RESPONSIBLE PRODUCTION ENGINEERING", S.G_PE], [COL.K, COL.BP, "STANDARD TEST CRITERIA FOR TEST MODULES", S.G_STD],
      [COL.BQ, COL.CJ, "SPECIAL FUNCTIONS / TEST CRITERIA", S.G_SPEC], [COL.CK, COL.CP, "TYPE OF TEST MODULE", S.G_TYPE],
      [COL.CQ, COL.DA, "Test System", S.G_SYS], [COL.DB, COL.DE, "Remarks", S.G_GREY], [COL.DF, COL.DG, "Price", S.G_GREY]]
      .forEach(([a, b, v, s]) => { block(r18, a, b, v, s); merges.push(`${L(a)}18:${L(b)}18`); });
    R(18, 30, r18);

    // Row 19 — column titles
    const r19 = {};
    C.ORDER_FORM_COLUMNS.forEach((t, c) => { r19[c] = { v: t, s: c <= COL.J ? S.H_PE : (c >= COL.DB ? S.G_GREY : S.H_ROT) }; });
    merges.push("DB19:DE19");
    R(19, 150, r19);

    // Rows 20+ — items: ONLY C, F, G, H, J are written
    (cdc.rows || []).forEach((row, i) => {
      const r = 20 + i, cells = {};
      for (let c = 0; c < NCOLS; c++) cells[c] = { v: "", s: S.BOX };
      cells[COL.C] = { v: M.colC(row), s: S.CELL_NUM, n: true };
      cells[COL.F] = { v: M.colF(row, cdc.short_ref), s: S.CELL };
      cells[COL.G] = { v: M.colG(row), s: S.CELL };
      cells[COL.H] = { v: M.colH(row), s: S.CELL };
      cells[COL.J] = { v: M.colJ(row), s: S.CELL_NUM, n: true };
      merges.push(`DB${r}:DE${r}`);
      const lines = Math.max(2, M.colH(row).split("\n").length, M.colF(row, cdc.short_ref).split("\n").length);
      R(r, Math.min(409, 15 * lines + 6), cells);
    });

    const widths = [];
    for (let c = 0; c < NCOLS; c++) widths.push(4.5);
    Object.assign(widths, { 0: 8, 1: 9, 2: 7, 3: 12, 4: 11, 5: 48, 6: 32, 7: 58, 8: 22, 9: 11, [COL.DB]: 6, [COL.DB + 1]: 6, [COL.DB + 2]: 6, [COL.DE]: 20, [COL.DF]: 12, [COL.DG]: 12 });

    return X.buildXlsx({
      stylesXml: STYLES,
      meta: { title: `CDC ${cdc.cdc_id || ""}`, creator: h.user_name || "", description: `DSI Analyzer ${V.APP_VERSION}`, keywords: `cdc_id=${cdc.cdc_id || ""};app_version=${V.APP_VERSION}` },
      sheets: [{ name: "Order Form", cols: widths, rows, merges, zoom: 80, view: `<pane ySplit="19" topLeftCell="A20" activePane="bottomLeft" state="frozen"/>` }]
    });
  }

  return { buildOrderForm, COLUMNS_WRITTEN: ["C", "F", "G", "H", "J"] };
});
