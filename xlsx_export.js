/* ==========================================================================
   DSI ANALYZER — Official Leoni Site CDC Exporter (xlsx_export.js)
   Matches Site Order Form (Ver 6.0 / AA3118) colors, widths, zoom & smooth scroll
   Fills ONLY: Header, Item Nr, Ways, Colour, Leoni Ref, Supplier Ref, Accessories & Photo
   ========================================================================== */

const XLSX_CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function xlsxCrc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = XLSX_CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipStore(entries) {
  const enc = new TextEncoder();
  const localParts = [], centralParts = [];
  let offset = 0;

  entries.forEach((ent) => {
    const nameBytes = enc.encode(ent.name);
    const data = ent.data instanceof Uint8Array ? ent.data : enc.encode(ent.data);
    const crc = xlsxCrc32(data);

    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lh.set(nameBytes, 30);
    localParts.push(lh, data);

    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);
    centralParts.push(ch);

    offset += lh.length + data.length;
  });

  const cdSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  return new Blob([...localParts, ...centralParts, eocd], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  });
}

function xmlEsc(v) {
  return String(v === null || v === undefined ? "" : v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function colLetter(idx0) {
  let s = "", n = idx0 + 1;
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function dataUrlToBytes(dataUrl) {
  const parts = dataUrl.split(",");
  const mime = (parts[0].match(/:(.*?);/) || [])[1] || "image/jpeg";
  const ext = mime.includes("png") ? "png" : "jpg";
  const bin = atob(parts[1]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { ext, bytes };
}

function formatAccessoriesForOfficialCDC(rawText) {
  if (!rawText || rawText === "None") return "";
  const lines = String(rawText).split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const out = [];
  for (let i = 0; i < lines.length; i += 2) {
    if (i + 1 < lines.length) out.push(`${lines[i]}\n${lines[i + 1]}`);
    else out.push(lines[i]);
  }
  return out.join("\n");
}

function exportCDCToXlsx(cdcDoc, fileName) {
  const row19Headers = [
    "Item Nr.*", "Samples exist*", "Ways*", "Housing colour*",
    "Test module already\nexist in IDA-Database (Yes/No)*",
    "Housing Reference\n(Leoni nr°, index)\n>>> Check the database*",
    "Housing Reference\n(Supplier, Customer)*",
    "Reference seals, clips, cable ties, cap\n(Leoni, Supplier, Customer)*",
    "Réception", "Real connector picture*", "Comment", "Quantity of test modules*",
    "Outside housing exist*", "Inside Housing exist*", "Mechanical coding*", "Electrical coding*",
    "CPA exist, open*", "CPA exist, closed*", "Cover - Hood exist*", "Cover - Hood closed*",
    "Cap Exist*", "Bayonet Cap Exist*", "Bracket Exist*", "Bracket Open*", "Bracket Closed*",
    "Latch /Wing exist*", "Slider Exist*", "Slider Open*", "Slider Closed*",
    "Secondary Lock Exist*", "Secondary Lock Open*", "Secondary Lock Closed*",
    "Offset Test*", "Push Back Test*", "Terminal orientation*", "Terminal differentation*",
    "Airbag test via sevice window *", "Leak Test Pressure*", "Leak Test Vacuum*", "Seal exist*",
    "Cable Tie Exist*", "Cable Tie Left*", "Cable Tie Right*", "Cable Tie Middle*", "Cable tie (left/right)*",
    "Clip exist*", "Screw exist*", "Nut exist*", "Convoluted Conduit Exist*", "Convoluted Conduit Closed*",
    "Antenna (only presence test)*", "Antenna (only contacting of shield)*", "Antenna (contacting of shield and core wire)*",
    "Ring Terminal*", "Diameter inside*", "Diameter outside*", "Single Contact*", "Heat Shrink Exist*",
    "Open Shunts (Airbag)*", "Flow Test*", "Solid Metal Contour*", "Metal Contour Adjustable*",
    "Grommet Exist*", "Grommet Orientation*", "Cable Channel Exist*", "Cable Channel Closed*",
    "Colour Detection Prepared*", "Extra LED*", "Spring*", "Other Detection*", "Spacer Closing Unit*",
    "Leak Test COMPLEX*", "Pin Straightness Check*", "Presence test of one-side-connected shield*",
    "Contrast Detection (Grey Value Sensor)*", "Colour Detection*",
    "Attenuation (with mode scrambler)*", "Attenuation (without mode scrambler)*",
    "Insulation Resistance*", "HIGH VOLTAGE MODULE*", "Kelvin Measurement (HV)*",
    "Actuator Test (HV)*", "Charging System (Electrical)*", "PTU (PipeTestUnit)*",
    "GTU (GrommetTestUnit)*", "LED (LEDTestModule)*", "TIG (TerminalInsertionGuidance)*",
    "LIN-Bus Functionality Test*", "CAN-Bus Functionality Test*", "ESD conform module*",
    "FIXED BLOCK*", "MOVING BLOCK*", "TILT MODULE*", "SLIDE MODULE*", "HAND ADAPTER*", "LSM (Leoni Smart Module)",
    "Leoni Standard Test Table*", "Metal rails fastening system*", "Metal plates fastening system*",
    "Quick connection by Canon connector*", "TEST BOARD*", "WEETECH*", "BAK*", "OGC*",
    "Adaptronic (HIGH VOLTAGE)*", "EMDEP HV Banana Plug", "LEONI EMO Standard HV",
    "Clip Orientation\neg. 6°°(V) or 3°°(H)*", "", "", "", "Unit price*", "Total price*"
  ];

  const totalCols = row19Headers.length; // 113 (A..DI)
  const rowsXml = [], merges = [], images = [];

  const cellXml = (r1, c0, val, styleId, isNum = false) => {
    const ref = `${colLetter(c0)}${r1}`;
    if (isNum && val !== "" && val !== null && !Number.isNaN(Number(val))) {
      return `<c r="${ref}" s="${styleId}" t="n"><v>${Number(val)}</v></c>`;
    }
    return `<c r="${ref}" s="${styleId}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(val)}</t></is></c>`;
  };

  const buildRow = (r1, ht, cellMap) => {
    const indices = Object.keys(cellMap).map(Number).sort((a, b) => a - b);
    const inner = indices.map((c0) => {
      const [val, st, isN] = cellMap[c0];
      return cellXml(r1, c0, val, st, !!isN);
    }).join("");
    return `<row r="${r1}"${ht ? ` ht="${ht}" customHeight="1"` : ""}>${inner}</row>`;
  };

  const setMergedBlock = (map, r1, cStart, cEnd, val, styleId) => {
    for (let c = cStart; c <= cEnd; c++) map[c] = [c === cStart ? val : "", styleId, false];
    if (cEnd > cStart) merges.push(`${colLetter(cStart)}${r1}:${colLetter(cEnd)}${r1}`);
  };

  // Rows 1-10: Exact Site Header (A:E labels, F values, H2:H3 = 2, J2:X3 Language, G9:CN10 Title)
  const headerLabels = [
    ["PLANT*", cdcDoc.plant || "Leoni Agadir"],
    ["PROJECT*", cdcDoc.project || ""],
    ["HARNESS REF.:*", cdcDoc.harness_ref || ""],
    ["ISSUED BY:*", cdcDoc.issued_by || ""],
    ["E-MAIL ADDRESS*", cdcDoc.email || ""],
    ["PHONE NUMBER*", cdcDoc.phone || ""],
    ["ORDER NR.*", cdcDoc.order_nr || ""],
    ["COST CENTER NUMBER*", cdcDoc.cost_center || ""],
    ["DATE*", cdcDoc.date || ""],
    ["PREFERRED DELIVERY DATE*", cdcDoc.pref_delivery_date || ""]
  ];

  for (let r = 1; r <= 10; r++) {
    const m = {};
    const [lbl, val] = headerLabels[r - 1];
    setMergedBlock(m, r, 0, 4, lbl, 1);
    m[5] = [val, 2, false];

    if (r === 2) {
      m[7] = ["2", 3, false];
      for (let c = 9; c <= 23; c++) {
        m[c] = [c === 9 ? "Choice of Language:\n\nEspanol: 1           English:  2             Francais: 3              Deutsch:  4" : "", 4, false];
      }
    }
    if (r === 3) {
      m[7] = ["", 3, false];
      for (let c = 9; c <= 23; c++) m[c] = ["", 4, false];
      merges.push("H2:H3", "J2:X3");
      m[112] = ["Ver 6.0 - Dec. 2023", 0, false];
    }
    if (r === 9) {
      for (let c = 6; c <= 91; c++) m[c] = [c === 6 ? "WSD-INTERNAL ORDER OF TEST MODULES (According to AA3118)*" : "", 5, false];
    }
    if (r === 10) {
      for (let c = 6; c <= 91; c++) m[c] = ["", 5, false];
      merges.push("G9:CN10");
    }
    rowsXml.push(buildRow(r, r === 2 || r === 3 ? 22 : 16, m));
  }

  // Rows 11-17: Responsibility Legends
  rowsXml.push(buildRow(11, 10, {}));
  rowsXml.push(buildRow(12, 16, { 1: ["", 11, false], 2: ["to be fill by Production Engineering*", 0, false] }));
  rowsXml.push(buildRow(13, 16, { 1: ["", 9, false], 2: ["to be fill by S / E / SE Production Technology*", 0, false] }));

  const r14 = { 1: ["", 10, false], 2: ["to be fill by Supplier*", 0, false] }, r15 = {};
  for (let c = 12; c <= 110; c++) {
    r14[c] = [c === 12 ? "RESPONSIBLE PLANT PROCESS OWNER TEST TECHNOLOGY*" : "", 9, false];
    r15[c] = ["", 9, false];
  }
  r14[111] = ["Supplier*", 10, false]; r14[112] = ["", 10, false];
  r15[111] = ["", 10, false]; r15[112] = ["", 10, false];
  merges.push("M14:DG15", "DH14:DI15");
  rowsXml.push(buildRow(14, 16, r14));
  rowsXml.push(buildRow(15, 16, r15));
  rowsXml.push(buildRow(16, 8, {}));
  rowsXml.push(buildRow(17, 8, {}));

  // Row 18: Exact Section Group Headers & Site Colors
  const r18 = {};
  setMergedBlock(r18, 18, 0, 11, "RESPONSIBLE PRODUCTION ENGINEERING*", 11);       // A18:L18 #333399
  setMergedBlock(r18, 18, 12, 69, "STANDARD TEST CRITERIA FOR TEST MODULES*", 12); // M18:BR18 #CCFFCC
  setMergedBlock(r18, 18, 70, 89, "SPECIAL FUNCTIONS / TEST CRITERIA*", 13);       // BS18:CL18 #FF99CC
  setMergedBlock(r18, 18, 90, 95, "TYPE OF TEST MODULE*", 14);                     // CM18:CR18 #CCCCFF
  setMergedBlock(r18, 18, 96, 106, "Test System*", 15);                            // CS18:DC18 #CC99FF
  setMergedBlock(r18, 18, 107, 110, "Remarks*", 16);                               // DD18:DG18
  setMergedBlock(r18, 18, 111, 112, "Price*", 16);                                 // DH18:DI18
  rowsXml.push(buildRow(18, 24, r18));

  // Row 19: Official Column Headers
  const r19 = {};
  for (let c = 0; c < totalCols; c++) {
    let st = 24; // Bright Green #99CC00 for A19..L19
    if (c >= 12 && c <= 106) st = (c % 2 === 0) ? 19 : 25; // Rotated vertical White / Silver
    else if (c >= 107) st = 17;
    r19[c] = [row19Headers[c], st, false];
  }
  merges.push("DD19:DG19");
  rowsXml.push(buildRow(19, 130, r19));

  // Rows 20+: CDC Items (ONLY fill the columns requested!)
  const itemCount = cdcDoc.items.length;
  const totalItemRows = Math.max(itemCount, 5);

  for (let idx = 0; idx < totalItemRows; idx++) {
    const r1 = 20 + idx;
    const item = idx < itemCount ? cdcDoc.items[idx] : null;
    const hasImg = !!(item && item.photo_data_url && item.photo_data_url.startsWith("data:image/"));
    const rowHt = hasImg ? 96 : (item ? 64 : 24);
    const m = {};

    m[0] = [item ? idx + 1 : "", 26, !!(item)];               // A: Yellow Item Nr
    m[1] = ["", 21, false];                                   // B: Blank
    m[2] = [item ? (item.ways || "") : "", 27, !!(item && /^\d+$/.test(String(item.ways || "")))]; // C: Sky Blue Ways
    m[3] = [item ? (item.housing_colour || "") : "", 21, false]; // D: Housing colour
    m[4] = ["", 21, false];                                   // E: Blank
    m[5] = [item ? (item.leoni_ref || "") : "", 21, false];   // F: Leoni Ref (wrapped cleanly)
    m[6] = [item ? (item.supplier_ref || "") : "", 21, false]; // G: Supplier Ref (wrapped cleanly)
    m[7] = [item ? formatAccessoriesForOfficialCDC(item.accessories_text) : "", 21, false]; // H: Accessories + Leoni P/N
    m[8] = ["", 28, false];                                   // I: Green Réception (blank)
    m[9] = ["", 21, false];                                   // J: Real connector picture (Embedded Image!)
    m[10] = ["", 22, false];                                  // K: Blank
    m[11] = ["", 21, false];                                  // L: Blank

    for (let c = 12; c < totalCols; c++) m[c] = ["", 21, false];
    setMergedBlock(m, r1, 107, 110, "", 21);

    rowsXml.push(buildRow(r1, rowHt, m));

    if (hasImg) {
      const imgData = dataUrlToBytes(item.photo_data_url);
      images.push({ row0: r1 - 1, col0: 9, ext: imgData.ext, bytes: imgData.bytes });
    }
  }

  // Bottom Colour Legend (Matches Official Site CDC)
  const legendColours = [
    "schwarz        black        noir       negro",
    "braun  brown   marron   marrón",
    "rot       red       rouge      rojo",
    "orange      orange       orangé       naranja",
    "gelb       yellow       jaune      amarillo",
    "grün       green        sinople       verde",
    "blau           blue          bleu          azul",
    "violett    purple    violet    morado",
    "grau        grey      grise       canosa",
    "weiss    white     blanc      blanco",
    "beige",
    "türkis           turquoise           turquesa",
    "pink        rose        fucsia",
    "curry",
    "bordeaux          claret            burdeos"
  ];
  const legStart = 20 + totalItemRows + 2;
  legendColours.forEach((txt, i) => {
    const r = legStart + i, m = {};
    setMergedBlock(m, r, 0, 5, txt, 0);
    rowsXml.push(buildRow(r, 15, m));
  });

  // Compact widths matching Screenshot 2 (Criteria columns narrow 2.8 so full sheet fits comfortably!)
  const colWidths = [];
  for (let c = 0; c < totalCols; c++) {
    let w = 2.8;
    if (c === 0) w = 5;
    else if (c === 1) w = 7;
    else if (c === 2) w = 6;
    else if (c === 3) w = 11;
    else if (c === 4) w = 10;
    else if (c === 5) w = 20;  // Leoni Ref
    else if (c === 6) w = 22;  // Supplier Ref
    else if (c === 7) w = 26;  // Accessories
    else if (c === 8) w = 13;  // Réception
    else if (c === 9) w = 26;  // Real connector picture
    else if (c === 10) w = 32; // Comment
    else if (c === 11) w = 7;  // Qty
    else if (c >= 107 && c <= 110) w = 5;
    else if (c >= 111) w = 8;
    colWidths.push(`<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`);
  }

  const mergesXml = merges.length ? `<mergeCells count="${merges.length}">${merges.map((mg) => `<mergeCell ref="${mg}"/>`).join("")}</mergeCells>` : "";
  const drawingRefXml = images.length ? `<drawing r:id="rId1"/>` : "";

  // NO 19-row freeze trap + zoomScale 75% for effortless smooth scrolling!
  const sheet1Xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheetViews><sheetView workbookViewId="0" zoomScale="75"/></sheetViews>
  <sheetFormatPr defaultRowHeight="18"/>
  <cols>${colWidths.join("")}</cols>
  <sheetData>${rowsXml.join("")}</sheetData>
  ${mergesXml}
  ${drawingRefXml}
</worksheet>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="6">
    <font><sz val="10"/><name val="Segoe UI"/></font>
    <font><b/><sz val="10"/><name val="Segoe UI"/></font>
    <font><b/><sz val="14"/><name val="Segoe UI"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Segoe UI"/></font>
    <font><b/><sz val="9"/><name val="Segoe UI"/></font>
    <font><sz val="8"/><name val="Segoe UI"/></font>
  </fonts>
  <fills count="16">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF2F2F2"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFCCFFFF"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF333399"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFCCFFCC"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFF99CC"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFCCCCFF"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFCC99FF"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFC0C0C0"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF333333"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF993300"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFFF99"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF99CC00"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF99CCFF"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FF000000"/></left>
      <right style="thin"><color rgb="FF000000"/></right>
      <top style="thin"><color rgb="FF000000"/></top>
      <bottom style="thin"><color rgb="FF000000"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="29">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="5" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="5" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/>
    <xf numFmtId="0" fontId="5" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="0" fontId="5" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="0" fontId="3" fillId="10" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="11" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="7" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="9" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="9" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="4" fillId="12" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="5" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="bottom" textRotation="90" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="4" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="5" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="4" fillId="13" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="13" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="5" fillId="9" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="bottom" textRotation="90" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="4" fillId="14" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="15" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="13" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
  </cellXfs>
</styleSheet>`;

  const contentTypesExtra = images.length
    ? `<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>` : "";

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="jpg" ContentType="image/jpeg"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${contentTypesExtra}
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="Order Form" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;

  const wbRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const zipEntries = [
    { name: "[Content_Types].xml", data: contentTypesXml },
    { name: "_rels/.rels", data: rootRelsXml },
    { name: "xl/workbook.xml", data: workbookXml },
    { name: "xl/_rels/workbook.xml.rels", data: wbRelsXml },
    { name: "xl/styles.xml", data: stylesXml },
    { name: "xl/worksheets/sheet1.xml", data: sheet1Xml }
  ];

  if (images.length) {
    const sheetRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>
</Relationships>`;

    const drawingRels = [], anchors = [];
    images.forEach((img, idx) => {
      const id = idx + 1, mediaName = `image${id}.${img.ext}`;
      zipEntries.push({ name: `xl/media/${mediaName}`, data: img.bytes });
      drawingRels.push(`<Relationship Id="rId${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${mediaName}"/>`);
      anchors.push(`
  <xdr:oneCellAnchor>
    <xdr:from><xdr:col>${img.col0}</xdr:col><xdr:colOff>55000</xdr:colOff><xdr:row>${img.row0}</xdr:row><xdr:rowOff>45000</xdr:rowOff></xdr:from>
    <xdr:ext cx="1480000" cy="1000000"/>
    <xdr:pic>
      <xdr:nvPicPr><xdr:cNvPr id="${id}" name="ConnectorPic${id}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>
      <xdr:blipFill><a:blip r:embed="rId${id}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>
      <xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1480000" cy="1000000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr>
    </xdr:pic>
    <xdr:clientData/>
  </xdr:oneCellAnchor>`);
    });

    zipEntries.push(
      { name: "xl/worksheets/_rels/sheet1.xml.rels", data: sheetRelsXml },
      { name: "xl/drawings/drawing1.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${anchors.join("")}</xdr:wsDr>` },
      { name: "xl/drawings/_rels/drawing1.xml.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${drawingRels.join("")}</Relationships>` }
    );
  }

  const blob = buildZipStore(zipEntries);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = fileName || "CDC_Order_Form.xlsx";
  a.click();
}