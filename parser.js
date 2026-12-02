/* ==========================================================================
   DSI ANALYZER — Parsing, Cross-DSI Auto-Resolver & Status Engine (parser.js)
   ========================================================================== */

const DB_KEY = "dsi_analyzer_db_v1";

const DEFAULT_ACCESSORY_TYPES = [
  "Adaptor", "CDT", "HSS", "Tape", "TPA", "Cable Tie",
  "Seal / Grommet", "Clip", "Cap / Cover", "Backshell", "Marking", "Other"
];

const DEFAULT_CATALOG = {
  "7243/0282": "CDT",
  "492 90 190": "CDT",
  "7212/0031": "TPA",
  "W2S-P012": "TPA",
  "7213/0016": "TPA",
  "W3S-P012": "TPA"
};

const COLOUR_MAP = {
  BK: "Black (BK)", GY: "Grey (GY)", GR: "Grey (GR)", WH: "White (WH)",
  GN: "Green (GN)", YE: "Yellow (YE)", YL: "Yellow (YL)", RD: "Red (RD)",
  BU: "Blue (BU)", BL: "Blue (BL)", BN: "Brown (BN)", BR: "Brown (BR)",
  OG: "Orange (OG)", OR: "Orange (OR)", VT: "Violet (VT)", PK: "Pink (PK)",
  BG: "Beige (BG)", NC: "Natural (NC)"
};

const ACCESSORY_KEYWORDS = {
  "TPA": ["tpa", "terminal position", "w2s", "w3s"],
  "HSS": ["hss", "heat shrink", "heat-shrink", "heatshrink", "deray", "rbk-ils", "rppm"],
  "CDT": ["cdt", "corrugated", "conduit", "cut-back tube", "smooth sleeve", "tubo", "vidaflex"],
  "Tape": ["tape", "ruban", "breakout tape", "overlap tape"],
  "Adaptor": ["adaptor", "adapter", "adapt", "ci08"],
  "Cable Tie": ["cable tie", "tie", "collier"],
  "Seal / Grommet": ["seal", "grommet", "mat", "bouchon", "joint"],
  "Clip": ["clip", "agrafe", "p-clamp"],
  "Cap / Cover": ["cap", "cover", "hood"],
  "Backshell": ["backshell"],
  "Marking": ["marking", "label", "tic-25", "rubleoni", "etileoni"]
};

const HEADER_SCORE_TERMS = [
  "part", "pn", "p/n", "number", "ref", "reference", "connector", "housing",
  "desc", "designation", "manufacturer", "supplier", "vendor", "maker",
  "pin", "way", "cavity", "cavities", "pole", "type", "category", "qty",
  "quantity", "drawing", "plan", "accessory", "parent", "module", "colour", "color"
];

const FIELD_PATTERNS = {
  part_number: ["connector part", "housing ref", "part number", "part no", "part_number", "p/n", "pn", "supplier p/n", "leoni p/n", "component ref", "reference"],
  description: ["connector desc", "description", "designation", "name", "label", "comment", "service function"],
  manufacturer: ["manufacturer", "supplier", "vendor", "maker", "brand", "oem"],
  connector_type: ["connector type", "module type", "housing type", "family", "category", "role", "item type", "group"],
  number_of_pins: ["ways", "pins", "number of pins", "pin count", "cavities", "poles", "contacts"],
  technical_references: ["technical ref", "tech ref", "criteria", "specification", "spec", "standard", "material", "sealing"],
  related_part_numbers: ["related part", "related pn", "parent connector", "parent pn", "harness ref", "node id", "leoni p/n"],
  drawing_reference: ["drawing", "dwg", "plan", "cad", "picture"],
  accessories_embedded: ["reference seals", "accessories", "accessory list", "seals, clips"],
  accessory_type: ["accessory type", "acc type", "component type", "classification"],
  accessory_part_number: ["accessory part", "acc pn", "accessory pn", "acc ref", "accessory p/n"],
  quantity: ["qty", "quantity", "quantite", "qte", "count"]
};

function emptyDB() {
  return {
    nextIds: { imp: 1, conn: 1, acc: 1, iss: 1, man: 1, mas: 1, ged: 1 },
    accessory_types: [...DEFAULT_ACCESSORY_TYPES],
    catalog: Object.assign({}, DEFAULT_CATALOG),
    master_components: [],
    acc_rules: {},
    pin_rules: {},
    global_edits: [],
    imports: [], connectors: [], accessories: [], issues: [], manual_verifications: []
  };
}

function loadDB() {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (!raw) return emptyDB();
    const parsed = JSON.parse(raw);
    const db = Object.assign(emptyDB(), parsed);
    db.nextIds = Object.assign({ imp: 1, conn: 1, acc: 1, iss: 1, man: 1, mas: 1, ged: 1 }, parsed.nextIds || {});
    db.accessory_types = Array.isArray(parsed.accessory_types) && parsed.accessory_types.length ? parsed.accessory_types : [...DEFAULT_ACCESSORY_TYPES];
    db.catalog = Object.assign({}, DEFAULT_CATALOG, parsed.catalog || {});
    db.master_components = Array.isArray(parsed.master_components) ? parsed.master_components : [];
    db.acc_rules = parsed.acc_rules || {};
    db.pin_rules = parsed.pin_rules || {};
    db.global_edits = Array.isArray(parsed.global_edits) ? parsed.global_edits : [];
    return db;
  } catch (e) { return emptyDB(); }
}

function saveDB(db) {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
    return true;
  } catch (e) {
    alert("Browser storage limit reached! Please export a Backup (.json) and clear older imports.");
    return false;
  }
}

function addCustomAccessoryTypeToDB(db, rawName) {
  const name = (rawName || "").trim();
  if (!name) return null;
  const existing = db.accessory_types.find((t) => t.toLowerCase() === name.toLowerCase());
  if (existing) return existing;
  const otherIdx = db.accessory_types.indexOf("Other");
  if (otherIdx >= 0) db.accessory_types.splice(otherIdx, 0, name);
  else db.accessory_types.push(name);
  return name;
}

function esc(val) {
  if (val === null || val === undefined) return "";
  return String(val).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function valOrNA(v) {
  if (v === null || v === undefined || String(v).trim() === "") return '<span class="muted">Not Available</span>';
  return esc(v);
}

function cleanVal(v) {
  if (v === null || v === undefined) return null;
  let s = String(v).trim();
  if (!s || ["nan", "none", "null", "nat", "-"].includes(s.toLowerCase())) return null;
  if (/^\d+\.0$/.test(s)) s = s.slice(0, -2);
  return s;
}

function normKey(v) {
  if (!v) return null;
  const s = String(v).trim().toUpperCase();
  if (!s || s === "N/A" || s === "NOT AVAILABLE" || s === "DUMMY CUT WIRE" || s === "-") return null;
  return s;
}

function normalizeLeoniPN(pn) {
  if (!pn) return null;
  const s = pn.trim();
  if (/^NA\d+$/i.test(s)) return "P" + s.slice(2);
  return s;
}

function isLeoniSAPPN(pn) {
  if (!pn) return false;
  return /^(P\d{6,}|4\d{7,}|NA\d{6,})$/i.test(pn.trim());
}

function splitLeoniFields(raw8, raw11, raw12) {
  let sapPN = null, libRef = null;
  [raw8, raw11].forEach((cand) => {
    if (!cand) return;
    if (isLeoniSAPPN(cand)) sapPN = sapPN || normalizeLeoniPN(cand);
    else if (cand.includes("/") && !libRef) libRef = cand;
    else if (!sapPN && !libRef) libRef = cand;
  });
  if (!sapPN && raw12 && isLeoniSAPPN(raw12)) sapPN = normalizeLeoniPN(raw12);
  return { sapPN, libRef, supplierPN: raw12 };
}

function pickLeoniPN(obj) {
  if (!obj) return null;
  return obj.leoni || obj.lib || obj.supp || null;
}

function formatPartCombo(leoni, lib, supp) {
  const parts = [];
  if (leoni) parts.push(leoni);
  if (lib && lib !== leoni) parts.push(lib);
  if (supp && supp !== leoni && supp !== lib) parts.push(supp);
  return parts.join(" / ");
}

function summarizeCounts(items) {
  const counts = {}, order = [];
  items.forEach((pn) => {
    if (!pn) return;
    if (!counts[pn]) { counts[pn] = 0; order.push(pn); }
    counts[pn]++;
  });
  return order.map((pn) => (counts[pn] > 1 ? `${pn} (x${counts[pn]})` : pn));
}

function buildCDCPinBreakdownSummary(pinDetails) {
  const terms = {}, seals = {}, plugs = {}, emptyUnplugged = [];
  const addMap = (map, pn, pin) => {
    if (!pn) return;
    if (!map[pn]) map[pn] = [];
    map[pn].push(pin);
  };
  (pinDetails || []).forEach((p) => {
    const t = p.term_pn || p.term_str;
    const s = p.seal_pn || p.seal_str;
    const g = p.plug_pn || p.plug_str;
    if (t) addMap(terms, t, p.pin);
    if (s) addMap(seals, s, p.pin);
    if (g) addMap(plugs, g, p.pin);
    if (!t && !g) emptyUnplugged.push(p.pin);
  });
  const fmt = (map) => Object.entries(map).map(([pn, pins]) => `${pn} — Qty: ${pins.length} (Pins: ${pins.join(", ")})`);
  return {
    terminals: fmt(terms),
    seals: fmt(seals),
    plugs: fmt(plugs),
    emptyUnplugged
  };
}

function comparePins(a, b) {
  const na = Number(a), nb = Number(b);
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
  return String(a).localeCompare(String(b));
}

function translateColour(code) {
  if (!code) return null;
  const up = code.trim().toUpperCase();
  return COLOUR_MAP[up] || code;
}

function nowISO() {
  const d = new Date(), p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function classifyAccessoryType(text, customTypes) {
  if (!text) return "Other";
  const low = text.toLowerCase();
  for (const [accType, kws] of Object.entries(ACCESSORY_KEYWORDS)) {
    for (const kw of kws) if (low.includes(kw)) return accType;
  }
  if (Array.isArray(customTypes)) {
    for (const ct of customTypes) {
      if (ct !== "Other" && low.includes(ct.toLowerCase())) return ct;
    }
  }
  return "Other";
}

function statusBadge(status) {
  if (["Verified", "Confirmed", "Completed"].includes(status)) return `<span class="badge badge-valid">${esc(status)}</span>`;
  if (status === "Dummy Node") return `<span class="badge badge-info">${esc(status)}</span>`;
  if (["Verification Needed", "Incomplete", "Warning", "Completed with Warnings"].includes(status) || (status || "").includes("Uncertain")) {
    return `<span class="badge badge-warn">${esc(status)}</span>`;
  }
  return `<span class="badge badge-danger">${esc(status || "Unknown")}</span>`;
}

// --------------------------------------------------------------------------
// CROSS-DSI AUTO-RESOLVER (Matches missing P/4 numbers from existing data)
// --------------------------------------------------------------------------
function addToUniqueMap(map, key, val) {
  const k = normKey(key);
  if (!k || !val) return;
  if (!map[k]) map[k] = new Set();
  map[k].add(val);
}

function getUniqueMatch(map, key) {
  const k = normKey(key);
  if (!k || !map[k] || map[k].size !== 1) return null;
  return Array.from(map[k])[0];
}

function runCrossReferenceEnrichment(db) {
  const connBySupp = {}, connByLib = {};
  const registerConn = (leoni, supp, lib) => {
    if (!isLeoniSAPPN(leoni)) return;
    const cleanL = normalizeLeoniPN(leoni);
    addToUniqueMap(connBySupp, supp, cleanL);
    addToUniqueMap(connByLib, lib, cleanL);
  };
  db.master_components.forEach((m) => registerConn(m.leoni_pn, m.supplier_pn, null));
  db.connectors.forEach((c) => { if (!c.is_dummy) registerConn(c.leoni_pn, c.supplier_pn, c.leoni_lib_ref); });

  const accPnBySupp = {}, accPnByLib = {}, accTypeByKey = {};
  db.accessories.forEach((a) => {
    const lp = isLeoniSAPPN(a.acc_leoni_pn) ? normalizeLeoniPN(a.acc_leoni_pn)
      : (isLeoniSAPPN(a.accessory_part_number) ? normalizeLeoniPN(a.accessory_part_number) : null);
    if (lp) {
      addToUniqueMap(accPnBySupp, a.acc_supp_pn, lp);
      addToUniqueMap(accPnByLib, a.acc_lib_ref, lp);
    }
    if (a.relationship_status === "Confirmed" && a.accessory_type && a.accessory_type !== "Other") {
      [lp, a.acc_supp_pn, a.acc_lib_ref, a.accessory_part_number].forEach((k) => addToUniqueMap(accTypeByKey, k, a.accessory_type));
    }
  });
  Object.entries(db.catalog || {}).forEach(([k, t]) => { if (t && t !== "Other") addToUniqueMap(accTypeByKey, k, t); });

  const pinBySupp = {}, pinByLib = {};
  db.connectors.forEach((c) => {
    (c.pin_details || []).forEach((p) => {
      [["term_leoni", "term_lib", "term_supp", "term_pn"], ["seal_leoni", "seal_lib", "seal_supp", "seal_pn"], ["plug_leoni", "plug_lib", "plug_supp", "plug_pn"]].forEach(([lk, bk, sk, pk]) => {
        const lp = isLeoniSAPPN(p[lk] || p[pk]) ? normalizeLeoniPN(p[lk] || p[pk]) : null;
        if (lp) { addToUniqueMap(pinBySupp, p[sk], lp); addToUniqueMap(pinByLib, p[bk], lp); }
      });
    });
  });

  db.connectors.forEach((c) => {
    if (c.is_dummy) return;
    if (!c.leoni_pn || !isLeoniSAPPN(c.leoni_pn)) {
      const found = getUniqueMatch(connBySupp, c.supplier_pn) || getUniqueMatch(connByLib, c.leoni_lib_ref);
      if (found) {
        if (!c.raw_dsi) c.raw_dsi = { part_number: c.part_number, leoni_pn: c.leoni_pn, supplier_pn: c.supplier_pn, dsi_function: c.dsi_function };
        c.leoni_pn = found; c.part_number = found;
        c.extra_attributes = c.extra_attributes || {};
        c.extra_attributes["Leoni Part Number (P/4)"] = found;
        c.extra_attributes["Auto-Resolved Leoni P/N"] = `${found} (from existing DB via ${c.supplier_pn || c.leoni_lib_ref})`;
      }
    }
    let pinUpdated = false;
    (c.pin_details || []).forEach((p) => {
      [["term_leoni", "term_lib", "term_supp", "term_pn", "term_full"], ["seal_leoni", "seal_lib", "seal_supp", "seal_pn", "seal_full"], ["plug_leoni", "plug_lib", "plug_supp", "plug_pn", "plug_full"]].forEach(([lk, bk, sk, pk, fk]) => {
        if (!isLeoniSAPPN(p[pk])) {
          const foundPin = getUniqueMatch(pinBySupp, p[sk]) || getUniqueMatch(pinByLib, p[bk]);
          if (foundPin) { p[lk] = foundPin; p[pk] = foundPin; p[fk] = formatPartCombo(foundPin, p[bk], p[sk]); pinUpdated = true; }
        }
      });
    });
    if (pinUpdated) {
      const tSum = summarizeCounts(c.pin_details.map((x) => x.term_pn));
      const sSum = summarizeCounts(c.pin_details.map((x) => x.seal_pn));
      const gSum = summarizeCounts(c.pin_details.map((x) => x.plug_pn));
      c.extra_attributes = c.extra_attributes || {};
      if (tSum.length) c.extra_attributes["Terminals (Leoni P/N)"] = tSum.join(", ");
      if (sSum.length) c.extra_attributes["Seals (Leoni P/N)"] = sSum.join(", ");
      if (gSum.length) c.extra_attributes["Cavity Plugs (Leoni P/N)"] = gSum.join(", ");
    }
  });

  db.accessories.forEach((a) => {
    const curIsSap = isLeoniSAPPN(a.accessory_part_number);
    let resolvedVia = null;
    if (!curIsSap) {
      const foundAcc = getUniqueMatch(accPnBySupp, a.acc_supp_pn) || getUniqueMatch(accPnByLib, a.acc_lib_ref) || getUniqueMatch(accPnByLib, a.accessory_part_number);
      if (foundAcc) {
        resolvedVia = a.acc_supp_pn || a.acc_lib_ref || a.accessory_part_number;
        a.acc_leoni_pn = foundAcc; a.accessory_part_number = foundAcc;
        a.technical_reference = formatPartCombo(foundAcc, a.acc_lib_ref, a.acc_supp_pn) || a.technical_reference;
      }
    }
    const foundType = getUniqueMatch(accTypeByKey, a.accessory_part_number) || getUniqueMatch(accTypeByKey, a.acc_supp_pn) || getUniqueMatch(accTypeByKey, a.acc_lib_ref);
    if (foundType && (a.accessory_type === "Other" || a.relationship_status !== "Confirmed")) {
      a.accessory_type = foundType; a.relationship_status = "Confirmed";
      a.relationship_reason = resolvedVia
        ? `Auto-resolved Leoni P/N '${a.accessory_part_number}' & Type '${foundType}' via '${resolvedVia}'`
        : `Auto-matched Type '${foundType}' from existing DB`;
    } else if (resolvedVia) {
      a.relationship_reason = `Auto-resolved Leoni P/N '${a.accessory_part_number}' via '${resolvedVia}' | ${a.relationship_reason}`;
    }
  });
}

// --------------------------------------------------------------------------
// STRICT STATUS ENGINE & MASTER ENRICHMENT
// --------------------------------------------------------------------------
function evaluateConnectorStatus(c, connAccessories) {
  if (c.is_dummy) {
    c.extraction_status = "Dummy Node";
    c.verification_reasons = ["Non-physical Capital dummy node"];
    return;
  }
  const reasons = [];
  if (!c.leoni_pn || !isLeoniSAPPN(c.leoni_pn)) reasons.push("Need Leoni P/N (P/4)");
  if (!c.supplier_pn) reasons.push("Need Supplier P/N");
  if (!c.description) reasons.push("Need Description");
  if (!c.number_of_pins) reasons.push("Need Pins");

  (connAccessories || []).forEach((a) => {
    const lbl = a.accessory_part_number || a.description || "Item";
    if (a.relationship_status !== "Confirmed" || !a.accessory_type || a.accessory_type === "Other") {
      reasons.push(`Verify Acc Type: ${lbl} (${a.accessory_type || "Other"})`);
    } else if (a.accessory_part_number && !isLeoniSAPPN(a.accessory_part_number) && a.source_sheet === "Harness extra node components") {
      reasons.push(`Need Acc Leoni P/N (P/4): ${lbl}`);
    }
  });
  c.verification_reasons = reasons;
  c.extraction_status = reasons.length === 0 ? "Verified" : "Verification Needed";
}

function recomputeAllStatuses(db) {
  runCrossReferenceEnrichment(db);
  const accByConn = {};
  db.accessories.forEach((a) => {
    if (a.connector_id) (accByConn[a.connector_id] = accByConn[a.connector_id] || []).push(a);
  });
  db.connectors.forEach((c) => evaluateConnectorStatus(c, accByConn[c.id] || []));
  db.imports.forEach((imp) => {
    const needCount = db.connectors.filter((c) => c.import_id === imp.id && !c.is_dummy && c.extraction_status === "Verification Needed").length;
    imp.warnings_count = needCount;
    imp.import_status = needCount > 0 ? "Verification Needed" : "Completed";
  });
}

function findMasterMatch(c, masterList) {
  const keys = [c.leoni_pn, c.supplier_pn, c.part_number, c.leoni_lib_ref, c.raw_dsi && c.raw_dsi.part_number]
    .filter(Boolean).map((x) => x.trim().toUpperCase());
  if (!keys.length) return null;
  return masterList.find((m) => {
    const mKeys = [m.leoni_pn, m.supplier_pn].concat(m.aliases || []).filter(Boolean).map((x) => x.trim().toUpperCase());
    return keys.some((k) => mKeys.includes(k));
  }) || null;
}

function applyMasterEnrichment(c, masterList) {
  const m = findMasterMatch(c, masterList);
  if (!m) return false;
  if (!c.raw_dsi) {
    c.raw_dsi = { part_number: c.part_number, leoni_pn: c.leoni_pn, supplier_pn: c.supplier_pn, manufacturer: c.manufacturer, dsi_function: c.dsi_function || c.description, connector_type: c.connector_type, number_of_pins: c.number_of_pins };
  }
  if (m.leoni_pn) { c.leoni_pn = m.leoni_pn; c.part_number = m.leoni_pn; }
  if (m.supplier_pn) c.supplier_pn = m.supplier_pn;
  if (m.manufacturer) c.manufacturer = m.manufacturer;
  if (m.connector_type) c.connector_type = m.connector_type;
  if (m.number_of_pins && !c.number_of_pins) c.number_of_pins = m.number_of_pins;
  c.extra_attributes = c.extra_attributes || {};
  if (m.description) {
    if (!c.dsi_function && !c.description) c.description = m.description;
    else c.extra_attributes["Verified Component Description"] = m.description;
  }
  c.verified_from_master = true;
  c.extra_attributes["Verified DB Status"] = `Matched Master DB (${m.verified_by || "Engineer"}, ${m.verified_at || ""})`;
  if (m.notes) c.extra_attributes["Verified DB Notes"] = m.notes;
  return true;
}

function applyPinRulesToConnector(c, pinRules) {
  if (!c.pin_details || !c.pin_details.length) return;
  let changed = false;
  c.pin_details.forEach((p) => {
    [["term_pn", "term_full", "term_leoni", "Terminal"], ["seal_pn", "seal_full", "seal_leoni", "Seal"], ["plug_pn", "plug_full", "plug_leoni", "Cavity Plug"]].forEach(([pnKey, fullKey, lk, cat]) => {
      const curPN = p[pnKey]; if (!curPN) return;
      const rule = pinRules[`${cat}::${curPN.trim().toUpperCase()}`];
      if (rule) { if (rule.new_pn) { p[pnKey] = rule.new_pn; p[lk] = rule.new_pn; } if (rule.new_full) p[fullKey] = rule.new_full; changed = true; }
    });
  });
  if (changed) {
    const tSum = summarizeCounts(c.pin_details.map((x) => x.term_pn));
    const sSum = summarizeCounts(c.pin_details.map((x) => x.seal_pn));
    const gSum = summarizeCounts(c.pin_details.map((x) => x.plug_pn));
    c.extra_attributes = c.extra_attributes || {};
    if (tSum.length) c.extra_attributes["Terminals (Leoni P/N)"] = tSum.join(", ");
    if (sSum.length) c.extra_attributes["Seals (Leoni P/N)"] = sSum.join(", ");
    if (gSum.length) c.extra_attributes["Cavity Plugs (Leoni P/N)"] = gSum.join(", ");
  }
}

function applyAccRule(acc, accRules) {
  const candidates = [acc.accessory_part_number, acc.acc_supp_pn, acc.acc_lib_ref].filter(Boolean);
  for (const cand of candidates) {
    const r = accRules[cand.trim().toUpperCase()];
    if (r) {
      if (r.new_type) acc.accessory_type = r.new_type;
      if (r.new_pn) { acc.accessory_part_number = r.new_pn; acc.acc_leoni_pn = r.new_pn; }
      if (r.new_desc) acc.description = r.new_desc;
      if (r.new_ref) acc.technical_reference = r.new_ref;
      acc.relationship_status = "Confirmed";
      acc.relationship_reason = `Verified via Saved Engineering Rule (${r.verified_by || "Engineer"})`;
      return;
    }
  }
}

// --------------------------------------------------------------------------
// CAPITAL HARNESS (.dsi) & TABULAR (.csv / .html / .xlsx) PARSERS
// --------------------------------------------------------------------------
function parseCapitalDSI(text) {
  const lines = text.split(/\r?\n/);
  let section = "header", subSection = "";
  const meta = { harness_ref: null, harness_description: null, created_by: null, creation_date: null, plant: null };
  const connNotes = {}, addCompNotes = {}, mainConnectors = [], pinsByNode = {}, extraComponents = [], branchInsulations = [];
  const getP = (parts, idx) => (idx < parts.length ? cleanVal(parts[idx]) : null);
  const ensurePin = (node, pin) => {
    if (!pinsByNode[node]) pinsByNode[node] = {};
    const pKey = pin || "-";
    if (!pinsByNode[node][pKey]) pinsByNode[node][pKey] = { pin: pKey, term: null, seal: null, plug: null };
    return pinsByNode[node][pKey];
  };

  lines.forEach((rawLine, i) => {
    const lineNo = i + 1, line = rawLine.trim();
    if (!line) return;
    if (line.startsWith("!")) {
      const low = line.toLowerCase();
      if (low.includes("created by:")) meta.created_by = line.split(":").slice(1).join(":").trim();
      else if (low.includes("creation date:")) meta.creation_date = line.split(":").slice(1).join(":").trim();
      else if (low === "! terminals") subSection = "terminals";
      else if (low === "! seals") subSection = "seals";
      else if (low === "! plug") subSection = "plug";
      else if (low === "! clips") subSection = "clips";
      else if (low === "! grommets") subSection = "grommets";
      else if (low === "! other components") subSection = "other_components";
      else if (low === "! harness extra node components") subSection = "extra_node_components";
      else if (low === "! multi location components") subSection = "multi_location";
      return;
    }
    if (line.startsWith("%")) { section = line.slice(1).trim().toLowerCase(); subSection = ""; return; }
    const parts = line.split(":");

    if (section === "header") {
      if (parts.length >= 27 && !meta.harness_ref) { meta.harness_ref = getP(parts, 0); meta.plant = getP(parts, 12); meta.harness_description = getP(parts, 26); }
      return;
    }
    if (section === "harness note information") {
      const cat = getP(parts, 0), node = getP(parts, 1), attr = getP(parts, 2), val = getP(parts, 3);
      if (!cat || !node || !attr) return;
      if (cat === "Connector") (connNotes[node] = connNotes[node] || {})[attr] = val;
      else if (cat === "AdditionalComponent") {
        addCompNotes[node] = addCompNotes[node] || [];
        if (attr === "Classification") addCompNotes[node].push({ Classification: val });
        else { if (!addCompNotes[node].length) addCompNotes[node].push({}); addCompNotes[node][addCompNotes[node].length - 1][attr] = val; }
      }
      return;
    }
    if (section === "harness main node components") {
      const node = getP(parts, 0); if (!node) return;
      if (subSection === "" && (getP(parts, 4) || "").toUpperCase() === "CONNECTOR") {
        const f = splitLeoniFields(getP(parts, 8), getP(parts, 11), getP(parts, 12));
        mainConnectors.push({
          node_id: node, leoni_raw_pn: getP(parts, 8), leoni_sap_pn: f.sapPN, leoni_lib_ref: f.libRef, supplier_pn: f.supplierPN,
          description: getP(parts, 6), material: getP(parts, 18), group_code: getP(parts, 19), wire_exit: getP(parts, 25),
          colour: translateColour(getP(parts, 27)), pins: getP(parts, 28) || (/^\d+$/.test(getP(parts, 26) || "") ? getP(parts, 26) : null), source_row: lineNo
        });
      } else if (subSection === "terminals" || subSection === "seals" || subSection === "plug") {
        const pin = getP(parts, 1), f = splitLeoniFields(getP(parts, 8), getP(parts, 11), getP(parts, 12));
        const rec = ensurePin(node, pin);
        if (f.sapPN || f.libRef || f.supplierPN) {
          const obj = { leoni: f.sapPN, lib: f.libRef, supp: f.supplierPN };
          if (subSection === "terminals") rec.term = obj;
          else if (subSection === "seals") rec.seal = obj;
          else rec.plug = obj;
        }
      } else if (subSection === "extra_node_components") {
        const raw8 = getP(parts, 8), raw11 = getP(parts, 11), raw12 = getP(parts, 12), f = splitLeoniFields(raw8, raw11, raw12);
        if (raw8 || raw11 || raw12) {
          extraComponents.push({ node_id: node, acc_raw_pn: raw8, acc_leoni_pn: f.sapPN, acc_lib_ref: f.libRef || (!f.sapPN ? normalizeLeoniPN(raw8) : null), acc_supp_pn: f.supplierPN, quantity: getP(parts, 9), source_row: lineNo });
        }
      }
      return;
    }
    if (section === "harness branch insulations") {
      const insKind = getP(parts, 14), raw15 = getP(parts, 15), suppRef = getP(parts, 17);
      if (insKind && (raw15 || suppRef)) {
        branchInsulations.push({ from_node: getP(parts, 0), to_node: getP(parts, 2), ins_kind: insKind, leoni_pn: normalizeLeoniPN(raw15), supp_ref: suppRef, colour: translateColour(getP(parts, 18)), material: getP(parts, 20), length: getP(parts, 5), source_row: lineNo });
      }
    }
  });
  if (!mainConnectors.length) throw new Error("No CONNECTOR records were found in this .dsi file.");
  return { meta, connNotes, addCompNotes, mainConnectors, pinsByNode, extraComponents, branchInsulations };
}

function classifyExtraItem(a, noteItems, catalog, customTypes) {
  for (const key of [a.acc_leoni_pn, a.acc_lib_ref, a.acc_raw_pn, a.acc_supp_pn].filter(Boolean)) {
    const match = catalog[key] || catalog[key.toUpperCase()];
    if (match) return { accType: match, typeCertain: true, typeNote: "Matched via Engineering Catalog" };
  }
  const ownClass = classifyAccessoryType(`${a.acc_supp_pn || ""} ${a.acc_leoni_pn || ""} ${a.acc_lib_ref || ""}`, customTypes);
  if (ownClass !== "Other") return { accType: ownClass, typeCertain: true, typeNote: "Identified from component description" };

  const noteExtra = noteItems.map((n) => [n.adapterApplicationType, n.typeOfAdapter, n.typeOfMarkingMaterial].filter(Boolean).join(" / ")).filter(Boolean).join("; ");
  const distinctClasses = [...new Set(noteItems.map((n) => n.Classification).filter(Boolean))];
  if (distinctClasses.length === 1) {
    const noteCls = classifyAccessoryType(distinctClasses[0], customTypes);
    if (distinctClasses[0].toLowerCase() === "adapter" && ((a.acc_lib_ref || "").startsWith("7243/") || (a.acc_leoni_pn || "").startsWith("7243/"))) {
      return { accType: "Adaptor", typeCertain: false, typeNote: `DSI says 'Adapter'${noteExtra ? " (" + noteExtra + ")" : ""} — verify if Adaptor or CDT` };
    }
    if (noteCls !== "Other") return { accType: noteCls, typeCertain: true, typeNote: `DSI Note: ${distinctClasses[0]}${noteExtra ? " (" + noteExtra + ")" : ""}` };
  } else if (distinctClasses.length > 1) {
    return { accType: "Other", typeCertain: false, typeNote: `Node lists multiple types (${distinctClasses.join(", ")}) — please verify` };
  }
  return { accType: "Other", typeCertain: false, typeNote: "Accessory type not specified in DSI — please verify" };
}

function extractCapitalDSI(dsi, db) {
  const catalog = db.catalog || {}, masterList = db.master_components || [], accRules = db.acc_rules || {}, pinRules = db.pin_rules || {}, customTypes = db.accessory_types || [];
  const rawConnectors = [], rawAccsByTemp = {}, unlinkedAccs = [], nodeToTemp = {}, nodeToPN = {}, svcToNode = {};
  const harnessRef = dsi.meta.harness_ref, harnessDesc = dsi.meta.harness_description;

  dsi.mainConnectors.forEach((c, idx) => {
    const node = c.node_id, notes = dsi.connNotes[node] || {}, desc = c.description || notes.DSIServiceFunction || null;
    const leoniPN = c.leoni_sap_pn, libRef = c.leoni_lib_ref, suppPN = c.supplier_pn, primaryPN = leoniPN || suppPN || libRef || node;
    const isDummy = (primaryPN.toUpperCase().includes("DUMMY") || /-DCW$/i.test(node));
    const rawPinMap = dsi.pinsByNode[node] || {};
    const pinDetails = Object.keys(rawPinMap).sort(comparePins).map((pk) => {
      const p = rawPinMap[pk];
      return {
        pin: p.pin,
        term_leoni: p.term ? p.term.leoni : null, term_lib: p.term ? p.term.lib : null, term_supp: p.term ? p.term.supp : null,
        term_pn: pickLeoniPN(p.term), term_full: p.term ? formatPartCombo(p.term.leoni, p.term.lib, p.term.supp) : null,
        seal_leoni: p.seal ? p.seal.leoni : null, seal_lib: p.seal ? p.seal.lib : null, seal_supp: p.seal ? p.seal.supp : null,
        seal_pn: pickLeoniPN(p.seal), seal_full: p.seal ? formatPartCombo(p.seal.leoni, p.seal.lib, p.seal.supp) : null,
        plug_leoni: p.plug ? p.plug.leoni : null, plug_lib: p.plug ? p.plug.lib : null, plug_supp: p.plug ? p.plug.supp : null,
        plug_pn: pickLeoniPN(p.plug), plug_full: p.plug ? formatPartCombo(p.plug.leoni, p.plug.lib, p.plug.supp) : null
      };
    });

    const tempKey = `RAW::${node}::${idx}`;
    nodeToTemp[node] = tempKey; nodeToPN[node] = primaryPN; rawAccsByTemp[tempKey] = [];
    const svc = notes.DSIServiceFunction || c.description || "";
    if (svc.startsWith("-")) { const code = svc.split(/\s+/)[0].trim(); if (!nodeToTemp[code]) svcToNode[code] = node; }

    const extra = {}, addE = (k, v) => { if (v !== null && v !== undefined && v !== "") extra[k] = v; };
    addE("Node ID", node); addE("Harness Reference", harnessRef); addE("Harness Description", harnessDesc);
    addE("Leoni Part Number (P/4)", leoniPN); addE("Leoni Library Ref", libRef); addE("Supplier Part Number", suppPN);
    addE("Housing Colour", c.colour); addE("Housing Material", c.material); addE("Component Group", c.group_code);
    addE("Wire Exit / Dress", c.wire_exit); addE("Gender", notes.gender); addE("Sealing", notes.sealing);
    addE("Pull To Seat", notes.pullToSeat); addE("TPA Setting", notes.terminalPositionAssurance); addE("Layup Board", notes["Nylon Modules_Layup Board"]);

    const obj = {
      _temp_key: tempKey, node_id: node, is_dummy: isDummy, part_number: primaryPN, leoni_pn: leoniPN, leoni_lib_ref: libRef, supplier_pn: suppPN,
      dsi_function: desc, description: desc, manufacturer: null, connector_type: c.group_code ? `Connector (${c.group_code})` : "Connector",
      number_of_pins: c.pins, technical_references: null, drawing_reference: harnessRef, extra_attributes: extra, pin_details: pinDetails,
      sealing: notes.sealing || "", tpa: notes.terminalPositionAssurance || "", colour: c.colour || "", material: c.material || "",
      source_sheet: "Harness main node components", source_row: c.source_row
    };
    applyPinRulesToConnector(obj, pinRules);

    const tSum = summarizeCounts(obj.pin_details.map((x) => x.term_pn)), sSum = summarizeCounts(obj.pin_details.map((x) => x.seal_pn)), gSum = summarizeCounts(obj.pin_details.map((x) => x.plug_pn));
    if (tSum.length) extra["Terminals (Leoni P/N)"] = tSum.join(", ");
    if (sSum.length) extra["Seals (Leoni P/N)"] = sSum.join(", ");
    if (gSum.length) extra["Cavity Plugs (Leoni P/N)"] = gSum.join(", ");
    const techRefs = [];
    if (notes.gender) techRefs.push(`Gender: ${notes.gender}`);
    if (notes.sealing) techRefs.push(`Sealing: ${notes.sealing}`);
    if (notes.terminalPositionAssurance) techRefs.push(`TPA: ${notes.terminalPositionAssurance}`);
    if (tSum.length) techRefs.push(`Terminals: ${tSum.join(", ")}`);
    if (sSum.length) techRefs.push(`Seals: ${sSum.join(", ")}`);
    if (gSum.length) techRefs.push(`Plugs: ${gSum.join(", ")}`);
    obj.technical_references = techRefs.length ? techRefs.join(" | ") : null;
    rawConnectors.push(obj);
  });

  dsi.extraComponents.forEach((a) => {
    const node = a.node_id, clsInfo = classifyExtraItem(a, dsi.addCompNotes[node] || [], catalog, customTypes);
    const accCombo = formatPartCombo(a.acc_leoni_pn, a.acc_lib_ref, a.acc_supp_pn), accPN = a.acc_leoni_pn || a.acc_lib_ref || a.acc_supp_pn;
    let targetKey = null, targetPN = node, relStatus = "Unlinked", relReason = `Non-connector node '${node}'`;
    if (nodeToTemp[node]) {
      targetKey = nodeToTemp[node]; targetPN = nodeToPN[node];
      relStatus = clsInfo.typeCertain ? "Confirmed" : "Uncertain - Needs Verification";
      relReason = clsInfo.typeCertain ? `Node '${node}' match | ${clsInfo.typeNote}` : `Node '${node}' match, ${clsInfo.typeNote}`;
    } else if (svcToNode[node]) {
      const mapped = svcToNode[node]; targetKey = nodeToTemp[mapped]; targetPN = nodeToPN[mapped];
      relStatus = "Uncertain - Needs Verification"; relReason = `References '${node}' (matches DSIServiceFunction of '${mapped}') | ${clsInfo.typeNote}`;
    }
    const accObj = {
      related_connector_pn: targetPN, accessory_type: clsInfo.accType, accessory_part_number: accPN,
      acc_leoni_pn: a.acc_leoni_pn, acc_lib_ref: a.acc_lib_ref, acc_supp_pn: a.acc_supp_pn,
      description: a.acc_supp_pn || clsInfo.typeNote, quantity: a.quantity, technical_reference: accCombo || "Not Available",
      relationship_status: relStatus, relationship_reason: relReason, source_sheet: "Harness extra node components", source_row: a.source_row
    };
    applyAccRule(accObj, accRules);
    if (targetKey) rawAccsByTemp[targetKey].push(accObj); else unlinkedAccs.push(accObj);
  });

  dsi.branchInsulations.forEach((b) => {
    const matched = [b.from_node, b.to_node].filter((n) => n && nodeToTemp[n]);
    if (!matched.length) return;
    const accType = classifyAccessoryType(b.ins_kind, customTypes);
    matched.forEach((n) => {
      const accObj = {
        related_connector_pn: nodeToPN[n], accessory_type: accType, accessory_part_number: b.leoni_pn || b.supp_ref,
        acc_leoni_pn: b.leoni_pn, acc_lib_ref: null, acc_supp_pn: b.supp_ref,
        description: `${b.ins_kind}${b.supp_ref ? " (" + b.supp_ref + ")" : ""}`, quantity: b.length ? `${b.length} mm` : null,
        technical_reference: `Branch: ${b.from_node} -> ${b.to_node} | Mat: ${b.material || "N/A"}`,
        relationship_status: "Confirmed", relationship_reason: `Branch insulation directly connected to '${n}'`,
        source_sheet: "Harness branch insulations", source_row: b.source_row
      };
      applyAccRule(accObj, accRules);
      rawAccsByTemp[nodeToTemp[n]].push(accObj);
    });
  });

  const groupedMap = new Map();
  rawConnectors.forEach((rc) => {
    const accList = rawAccsByTemp[rc._temp_key] || [];
    const accSig = accList.map((a) => `${a.accessory_type}::${a.accessory_part_number || ""}::${a.quantity || ""}`).sort().join("|");
    const pinSig = (rc.pin_details || []).map((p) => `${p.pin}:${p.term_pn || ""}:${p.seal_pn || ""}:${p.plug_pn || ""}`).join(",");
    const techSig = `${rc.number_of_pins || ""}::${rc.colour}::${rc.material}::${rc.sealing}::${rc.tpa}::${pinSig}`;
    const partKey = `${(rc.leoni_pn || "").toUpperCase()}::${(rc.supplier_pn || "").toUpperCase()}::${(rc.leoni_lib_ref || "").toUpperCase()}`;
    const groupKey = rc.is_dummy ? `DUMMY::${rc.node_id}` : `${partKey}##${techSig}##${accSig}`;
    if (!groupedMap.has(groupKey)) groupedMap.set(groupKey, { base: rc, nodes: [rc.node_id], rows: [rc.source_row], descs: rc.description ? [rc.description] : [], accs: accList });
    else { const g = groupedMap.get(groupKey); g.nodes.push(rc.node_id); g.rows.push(rc.source_row); if (rc.description && !g.descs.includes(rc.description)) g.descs.push(rc.description); }
  });

  const connectors = [], accessories = []; let gIdx = 0;
  groupedMap.forEach((g) => {
    const c = g.base, qty = g.nodes.length, tempKey = `GRP::${gIdx++}`, combinedDesc = g.descs.length > 1 ? g.descs.join(" | ") : (g.descs[0] || null), nodesStr = g.nodes.join(", ");
    const related = [];
    if (c.leoni_pn) related.push(`Leoni P/N: ${c.leoni_pn}`); if (c.leoni_lib_ref) related.push(`Lib Ref: ${c.leoni_lib_ref}`); if (c.supplier_pn) related.push(`Supplier: ${c.supplier_pn}`);
    related.push(`Nodes (${qty}): ${nodesStr}`); if (harnessRef) related.push(`Harness: ${harnessRef}`);
    c.extra_attributes["Node ID"] = nodesStr; c.extra_attributes["Quantity in Harness"] = String(qty);

    const cdcHints = [];
    if (c.sealing.toLowerCase() === "sealed" || c.extra_attributes["Seals (Leoni P/N)"]) cdcHints.push("Seal Exist + Leak Test");
    if (c.tpa && c.tpa.toLowerCase() !== "none") cdcHints.push("Secondary Lock / TPA");
    if (c.extra_attributes["Cavity Plugs (Leoni P/N)"]) cdcHints.push("Cavity Plug Presence");
    const tSet = new Set(g.accs.map((a) => a.accessory_type));
    if (tSet.has("HSS")) cdcHints.push("Heat Shrink Exist"); if (tSet.has("CDT")) cdcHints.push("Convoluted Conduit Exist");
    if (tSet.has("Adaptor")) cdcHints.push("Adaptor Detection"); if (tSet.has("TPA")) cdcHints.push("TPA Detection");
    if (cdcHints.length) c.extra_attributes["Suggested CDC Checks"] = [...new Set(cdcHints)].join(" | ");

    const consolidated = {
      _temp_key: tempKey, quantity: qty, nodes: g.nodes, is_dummy: c.is_dummy, part_number: c.part_number,
      leoni_pn: c.leoni_pn, leoni_lib_ref: c.leoni_lib_ref, supplier_pn: c.supplier_pn, dsi_function: combinedDesc, description: combinedDesc,
      manufacturer: null, connector_type: c.connector_type, number_of_pins: c.number_of_pins, technical_references: c.technical_references,
      related_part_numbers: related.join(" | "), drawing_reference: harnessRef, extra_attributes: c.extra_attributes, pin_details: c.pin_details,
      source_sheet: c.source_sheet, source_row: g.rows.join(", ")
    };
    applyMasterEnrichment(consolidated, masterList);
    g.accs.forEach((a) => {
      accessories.push({
        _connector_temp_key: tempKey, related_connector_pn: consolidated.part_number, accessory_type: a.accessory_type,
        accessory_part_number: a.accessory_part_number, acc_leoni_pn: a.acc_leoni_pn, acc_lib_ref: a.acc_lib_ref, acc_supp_pn: a.acc_supp_pn,
        description: a.description, quantity: a.quantity, technical_reference: a.technical_reference, relationship_status: a.relationship_status,
        relationship_reason: a.relationship_reason + (qty > 1 ? ` (Applies to all ${qty} identical nodes: ${nodesStr})` : ""),
        source_sheet: a.source_sheet, source_row: a.source_row
      });
    });
    connectors.push(consolidated);
  });

  unlinkedAccs.forEach((ua) => accessories.push(ua));
  return { connectors, accessories, raw_count: rawConnectors.length };
}

function parseCSVLine(line, delim) {
  const res = []; let cur = "", inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { if (inQ && line[i + 1] === '"') { cur += '"'; i++; } else inQ = !inQ; }
    else if (ch === delim && !inQ) { res.push(cur); cur = ""; } else cur += ch;
  }
  res.push(cur); return res;
}

function detectHeaderRow(matrix) {
  let bestIdx = 0, bestScore = -1;
  for (let i = 0; i < Math.min(matrix.length, 30); i++) {
    const nonEmpty = (matrix[i] || []).map((c) => cleanVal(c)).filter(Boolean);
    if (nonEmpty.length < 2) continue;
    let score = nonEmpty.length;
    const joined = nonEmpty.join(" | ").toLowerCase();
    HEADER_SCORE_TERMS.forEach((kw) => { if (joined.includes(kw)) score += 4; });
    score -= nonEmpty.filter((c) => /^[\d.,\-/]+$/.test(c)).length * 2;
    if (score > bestScore) { bestScore = score; bestIdx = i; }
  }
  return bestIdx;
}

function matrixToTable(sheetName, matrix) {
  if (!matrix || !matrix.length) return null;
  const hdrIdx = detectHeaderRow(matrix), seen = {};
  const headers = (matrix[hdrIdx] || []).map((h, idx) => {
    let name = (cleanVal(h) || `Column_${idx + 1}`).replace(/\s+/g, " ").trim();
    if (seen[name]) { seen[name]++; name = `${name}_${seen[name]}`; } else seen[name] = 1;
    return name;
  });
  const records = [];
  for (let r = hdrIdx + 1; r < matrix.length; r++) {
    const row = matrix[r] || [], rec = {}; let hasVal = false;
    headers.forEach((h, cIdx) => { const v = cleanVal(row[cIdx]); rec[h] = v; if (v !== null) hasVal = true; });
    if (hasVal) { rec._source_row = r + 1; records.push(rec); }
  }
  return records.length ? { sheet_name: sheetName, header_row: hdrIdx + 1, columns: headers, row_count: records.length, records } : null;
}

function suggestMapping(columns) {
  const mapping = {}, used = new Set();
  for (const [field, patterns] of Object.entries(FIELD_PATTERNS)) {
    let bestCol = "", bestScore = 0;
    for (const col of columns) {
      if (used.has(col)) continue;
      const colL = col.toLowerCase();
      for (const p of patterns) {
        const s = colL === p ? 100 : (colL.includes(p) ? 60 + p.length : 0);
        if (s > bestScore) { bestScore = s; bestCol = col; }
      }
    }
    mapping[field] = bestCol || ""; if (bestCol) used.add(bestCol);
  }
  let mode = "unified_rows";
  if (mapping.accessories_embedded) mode = "embedded_column";
  else if (mapping.accessory_part_number && !mapping.part_number) mode = "accessories_only_sheet";
  return { mode, mapping };
}

function parseEmbeddedAccessories(cellText, customTypes) {
  if (!cellText) return [];
  const items = [];
  String(cellText).split(/[\n;/|]+/).forEach((raw) => {
    const chunk = raw.trim(); if (!chunk) return;
    if (chunk.includes(":")) {
      const idx = chunk.indexOf(":"), left = chunk.slice(0, idx).trim(), right = chunk.slice(idx + 1).trim();
      right.split(/\band\b|,/i).forEach((p) => { const pn = normalizeLeoniPN(p.trim()); if (pn) items.push({ accessory_type: classifyAccessoryType(left, customTypes), accessory_part_number: pn, description: left, quantity: null, technical_reference: chunk }); });
    } else items.push({ accessory_type: classifyAccessoryType(chunk, customTypes), accessory_part_number: normalizeLeoniPN(chunk), description: chunk, quantity: null, technical_reference: chunk });
  });
  return items;
}

function extractTabularTables(tables, configs, db) {
  const byName = Object.fromEntries(tables.map((t) => [t.sheet_name, t]));
  const masterList = db.master_components || [], accRules = db.acc_rules || {}, customTypes = db.accessory_types || [];
  const connectors = [], accessories = [];

  configs.forEach((cfg) => {
    if (!cfg.include) return;
    const tbl = byName[cfg.sheet_name]; if (!tbl) return;
    const m = cfg.mapping || {}, mappedSet = new Set(Object.values(m).filter(Boolean));
    let lastTemp = null, lastPN = null;

    tbl.records.forEach((rec, idx) => {
      const srcRow = rec._source_row || idx + 1, extra = {};
      Object.entries(rec).forEach(([k, v]) => { if (k !== "_source_row" && !mappedSet.has(k) && v !== null) extra[k] = v; });

      if (cfg.mode === "accessories_only_sheet") {
        const accPN = normalizeLeoniPN(rec[m.accessory_part_number] || rec[m.part_number]), desc = rec[m.description], parentPN = rec[m.related_part_numbers];
        if (!accPN && !desc) return;
        const accObj = {
          related_connector_pn: parentPN, accessory_type: classifyAccessoryType((rec[m.accessory_type] || rec[m.connector_type]) || desc, customTypes),
          accessory_part_number: accPN, acc_leoni_pn: isLeoniSAPPN(accPN) ? accPN : null, acc_lib_ref: null, acc_supp_pn: isLeoniSAPPN(accPN) ? null : accPN,
          description: desc, quantity: rec[m.quantity], technical_reference: rec[m.technical_references],
          relationship_status: parentPN ? "Confirmed" : "Unlinked", relationship_reason: parentPN ? "Linked via Parent column" : "No Parent P/N",
          source_sheet: cfg.sheet_name, source_row: srcRow
        };
        applyAccRule(accObj, accRules); accessories.push(accObj); return;
      }

      const typeVal = String(rec[m.connector_type] || rec[m.accessory_type] || "").toLowerCase();
      const isAcc = cfg.mode === "unified_rows" && (
        (m.accessory_part_number && rec[m.accessory_part_number] && (!m.part_number || !rec[m.part_number])) ||
        (typeVal && !typeVal.includes("connector") && !typeVal.includes("housing") &&
         (typeVal.includes("accessory") || Object.values(ACCESSORY_KEYWORDS).some((kws) => kws.some((kw) => typeVal.includes(kw)))))
      );
      if (isAcc) {
        const accPN = normalizeLeoniPN(rec[m.accessory_part_number] || rec[m.part_number]), desc = rec[m.description];
        let parentPN = rec[m.related_part_numbers], relStatus = "Unlinked", relReason = "No parent found", tKey = null;
        if (parentPN) { relStatus = "Confirmed"; relReason = "Matched via Parent column"; }
        else if (lastTemp) { relStatus = "Uncertain - Needs Verification"; relReason = `Grouped under '${lastPN}' without Parent column`; parentPN = lastPN; tKey = lastTemp; }
        const accObj = {
          _connector_temp_key: tKey, related_connector_pn: parentPN, accessory_type: classifyAccessoryType(typeVal || desc, customTypes),
          accessory_part_number: accPN, acc_leoni_pn: isLeoniSAPPN(accPN) ? accPN : null, acc_lib_ref: null, acc_supp_pn: isLeoniSAPPN(accPN) ? null : accPN,
          description: desc, quantity: rec[m.quantity], technical_reference: rec[m.technical_references],
          relationship_status: relStatus, relationship_reason: relReason, source_sheet: cfg.sheet_name, source_row: srcRow
        };
        applyAccRule(accObj, accRules); accessories.push(accObj); return;
      }

      const pn = normalizeLeoniPN(rec[m.part_number]); if (!pn) return;
      const tempKey = `${cfg.sheet_name}::${srcRow}::${connectors.length}`;
      const cObj = {
        _temp_key: tempKey, quantity: 1, nodes: [pn], is_dummy: false, part_number: pn, leoni_pn: isLeoniSAPPN(pn) ? pn : null, leoni_lib_ref: null,
        supplier_pn: isLeoniSAPPN(pn) ? null : pn, dsi_function: rec[m.description], description: rec[m.description], manufacturer: rec[m.manufacturer],
        connector_type: rec[m.connector_type], number_of_pins: rec[m.number_of_pins], technical_references: rec[m.technical_references],
        related_part_numbers: rec[m.related_part_numbers], drawing_reference: rec[m.drawing_reference], extra_attributes: extra, pin_details: [],
        source_sheet: cfg.sheet_name, source_row: srcRow
      };
      applyMasterEnrichment(cObj, masterList); connectors.push(cObj); lastTemp = tempKey; lastPN = pn;

      if (m.accessories_embedded && rec[m.accessories_embedded]) {
        parseEmbeddedAccessories(rec[m.accessories_embedded], customTypes).forEach((pa) => {
          const accObj = {
            _connector_temp_key: tempKey, related_connector_pn: pn, accessory_type: pa.accessory_type,
            accessory_part_number: pa.accessory_part_number, acc_leoni_pn: isLeoniSAPPN(pa.accessory_part_number) ? pa.accessory_part_number : null,
            acc_lib_ref: null, acc_supp_pn: isLeoniSAPPN(pa.accessory_part_number) ? null : pa.accessory_part_number,
            description: pa.description, quantity: pa.quantity, technical_reference: pa.technical_reference,
            relationship_status: "Confirmed", relationship_reason: `Extracted from '${m.accessories_embedded}'`, source_sheet: cfg.sheet_name, source_row: srcRow
          };
          applyAccRule(accObj, accRules); accessories.push(accObj);
        });
      }
    });
  });

  const pnMap = {}; connectors.forEach((c) => { pnMap[c.part_number.trim().toUpperCase()] = c._temp_key; });
  accessories.forEach((a) => {
    if (!a._connector_temp_key && a.related_connector_pn) {
      const k = a.related_connector_pn.trim().toUpperCase();
      if (pnMap[k]) { a._connector_temp_key = pnMap[k]; a.relationship_status = "Confirmed"; }
    }
  });
  return { connectors, accessories, raw_count: connectors.length };
}