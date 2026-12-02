/* DSI Analyzer — domain constants (pure data, no DOM). */
(function (root, factory) {
  const mod = factory();
  if (typeof module === "object" && module.exports) module.exports = mod;
  else { root.DSI = root.DSI || {}; root.DSI.constants = mod; }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  /** Physical samples built per validated TM row (Part B, FR-B1). */
  const SAMPLES_PER_SPEC = 3;
  /** Default "Quantity of test modules" = factor × number of merged connectors (decision 2026-12-02). */
  const DEFAULT_TM_QTY_PER_CONNECTOR = 2;
  /** Default quantity for a <node>_cap test-module row (FR-A4). */
  const DEFAULT_CAP_TM_QTY = 1;

  const ACCESSORY_TYPES = [
    "CDT", "HSS", "Clip", "Cable Tie", "Adaptor", "Cover / Hood", "Dust Cap",
    "Grommet", "TPA", "CPA", "Seal", "Tube", "Tape", "Label", "Packaging", "Other"
  ];

  /** Types that are not part of a test module by default (FR-A3). User can re-include. */
  const NON_TM_TYPES = ["Tape", "Label", "Packaging", "Anchor"];

  /** CompBOM Group Name -> default accessory type. "Other" means type still needs verification. */
  const BOM_GROUP_TO_TYPE = {
    "Clip": "Clip",
    "Heat Shrink Sleeve": "HSS",
    "Tube": "Tube",
    "Tape": "Tape",
    "Cavity Seal": "Seal",
    "Connector": "Connector",
    "Other": null
  };

  /**
   * Seed accessory catalog (P/N -> type). Seeded from the engineer-validated reference CDC
   * (docs/fixtures/15-07-2026 CDC 116 finale.xlsx) plus v1 defaults. Saved Master DB rules override.
   */
  const DEFAULT_CATALOG = {
    P00003884: "CDT", P00003889: "CDT", P00003882: "CDT",
    P01204606: "CDT", P00059311: "CDT", P00157761: "CDT",
    "7243/0282": "CDT", "492 90 190": "CDT",
    "7212/0031": "TPA", "W2S-P012": "TPA", "7213/0016": "TPA", "W3S-P012": "TPA"
  };

  /** Packaging / routing noise detection (FR-A3). Matched against any of the item's P/N fields. */
  const PACKAGING_RULES = [
    { type: "Packaging", pns: ["P00130562"], keywords: ["plastic bag", "pe-bag"] },
    { type: "Anchor", pns: ["P00125625"], keywords: ["anchor"] },
    { type: "Label", pns: [], keywords: ["label"] }
  ];

  /** Keywords used to pre-suggest (never auto-confirm) a dust cap (FR-A4). */
  const DUST_CAP_KEYWORDS = ["dust cap", "dustcap", "cap", "cover", "hood", "capuchon", "bouchon"];

  const KEYWORD_TYPES = {
    "TPA": ["tpa", "terminal position", "w2s", "w3s"],
    "HSS": ["hss", "heat shrink", "heatshrink"],
    "CDT": ["cdt", "corrugated", "conduit"],
    "Cable Tie": ["cable tie", "collier"],
    "Grommet": ["grommet"],
    "Clip": ["clip", "agrafe"],
    "Cover / Hood": ["cover", "hood"]
  };

  const COLOUR_MAP = {
    BK: "Black", GY: "Grey", GR: "Grey", WH: "White", GN: "Green", YE: "Yellow", YL: "Yellow",
    RD: "Red", BU: "Blue", BL: "Blue", BN: "Brown", BR: "Brown", OG: "Orange", OR: "Orange",
    VT: "Violet", PK: "Pink", BG: "Beige", NC: "Natural"
  };

  /** AA3118 Ver 6.0 "Order Form" row-19 column titles, A..DG (111 columns), English. */
  const ORDER_FORM_COLUMNS = [
    "Item Nr.", "Samples exist", "Ways", "Housing colour",
    "Test module already \nexist in IDA-Database (Yes/No)",
    "Housing Reference \n(Leoni nr°, index)\n>>> Check the database",
    "Housing Reference \n(Supplier, Customer)",
    "Reference seals, clips, cable ties, cap\n(Leoni, Supplier, Customer)",
    "Real connector picture", "Quantity of test modules",
    "Outside housing exist", "Inside Housing exist", "Mechanical coding", "Electrical coding",
    "CPA exist, open", "CPA exist, closed", "Cover - Hood exist", "Cover - Hood closed", "Cap Exist",
    "Bayonet Cap Exist", "Bracket Exist", "Bracket Open", "Bracket Closed", "Latch /Wing exist",
    "Slider Exist", "Slider Open", "Slider Closed", "Secondary Lock Exist", "Secondary Lock Open",
    "Secondary Lock Closed", "Offset Test", "Push Back Test", "Terminal orientation",
    "Terminal differentation", "Airbag test via sevice window", "Leak Test Pressure", "Leak Test Vacuum",
    "Seal exist", "Cable Tie Exist", "Cable Tie Left", "Cable Tie Right", "Cable Tie Middle",
    "Cable tie (left/right)", "Clip exist", "Screw exist", "Nut exist", "Convoluted Conduit Exist",
    "Convoluted Conduit Closed", "Antenna (only presence test)", "Antenna (only contacting of shield)",
    "Antenna (contacting of shield and core wire)", "Ring Terminal", "Diameter inside", "Diameter outside",
    "Single Contact", "Heat Shrink Exist", "Open Shunts (Airbag)", "Flow Test", "Solid Metal Contour",
    "Metal Contour Adjustable", "Grommet Exist", "Grommet Orientation", "Cable Channel Exist",
    "Cable Channel Closed", "Colour Detection Prepared", "Extra LED", "Spring", "Other Detection",
    "Spacer Closing Unit", "Leak Test COMPLEX", "Pin Straightness Check",
    "Presence test of one-side-connected shield", "Contrast Detection (Grey Value Sensor)",
    "Colour Detection", "Attenuation (with mode scrambler)", "Attenuation (without mode scrambler)",
    "Insulation Resistance", "HIGH VOLTAGE MODULE", "Kelvin Measurement (HV)", "Actuator Test (HV)",
    "Charging System (Electrical)", "PTU (PipeTestUnit)", "GTU (GrommetTestUnit)", "LED (LEDTestModule)",
    "TIG (TerminalInsertionGuidance)", "LIN-Bus Functionality Test", "CAN-Bus Functionality Test",
    "ESD conform module", "FIXED BLOCK", "MOVING BLOCK", "TILT MODULE", "SLIDE MODULE", "HAND ADAPTER",
    "LSM (Leoni Smart Module)", "Leoni Standard Test Table", "Metal rails fastening system",
    "Metal plates fastening system", "Quick connection by Canon connector", "TEST BOARD", "WEETECH",
    "BAK", "OGC", "Adaptronic (HIGH VOLTAGE)", "EMDEP HV Banana Plug", "LEONI EMO Standard HV",
    "Clip Orientation\neg. 6°°(V) or 3°°(H)", "", "", "", "Unit price", "Total price"
  ];

  /** Order Form header block, rows 1..10 (labels in A:E, value in F). */
  const ORDER_FORM_HEADER_FIELDS = [
    ["PLANT", "plant"], ["PROJECT", "project"], ["HARNESS REF.:", "harness_ref"],
    ["ISSUED BY:", "user_name"], ["E-MAIL ADDRESS", "email"], ["PHONE NUMBER", "phone"],
    ["ORDER NR.", "order_nr"], ["COST CENTER NUMBER", "cost_center"], ["DATE", "date"],
    ["PREFERRED DELIVERY DATE", "preferred_delivery_date"]
  ];

  return {
    SAMPLES_PER_SPEC, DEFAULT_TM_QTY_PER_CONNECTOR, DEFAULT_CAP_TM_QTY,
    ACCESSORY_TYPES, NON_TM_TYPES, BOM_GROUP_TO_TYPE, DEFAULT_CATALOG, PACKAGING_RULES,
    DUST_CAP_KEYWORDS, KEYWORD_TYPES, COLOUR_MAP, ORDER_FORM_COLUMNS, ORDER_FORM_HEADER_FIELDS
  };
});
