/* ==========================================================================
   DSI ANALYZER — UI Controller & CDC Preparation Workflow (app.js)
   Requires: photo_db.js, parser.js, xlsx_export.js, cdc_generator.js
   ========================================================================== */

let pendingAnalysis = null;
let selectedConnectorId = null;
let activeSearchRows = [];
let editingCompTarget = null;
let lastGlobalSelectVal = "Other";
let cachedPhotos = [];
let currentMatchedPhoto = null;

async function reloadPhotoCache() {
  try {
    cachedPhotos = await getAllSavedPhotos();
  } catch (e) {
    cachedPhotos = [];
  }
}

function navigateTo(pageName) {
  document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.page === pageName));
  document.querySelectorAll(".page").forEach((p) => p.classList.toggle("active", p.id === `page-${pageName}`));
  if (pageName === "dashboard") renderDashboard();
  if (pageName === "database") renderDatabase();
  if (pageName === "details") renderConnectorDetails();
  if (pageName === "cdc") renderCDCGenerator();
  if (pageName === "search-edit") renderComponentSearch();
  if (pageName === "master") renderMasterDB();
  if (pageName === "history") renderHistory();
}

// --------------------------------------------------------------------------
// FILE UPLOAD & EXTRACTION
// --------------------------------------------------------------------------
async function handleFileSelected(file) {
  const errBox = document.getElementById("import-error-box");
  errBox.classList.add("hidden");
  document.getElementById("analysis-panel").classList.add("hidden");
  document.getElementById("extraction-summary-panel").classList.add("hidden");
  document.getElementById("import-progress-wrap").classList.add("hidden");

  const ext = "." + (file.name.split(".").pop() || "").toLowerCase();
  document.getElementById("import-file-meta").classList.remove("hidden");
  document.getElementById("import-version-wrap").classList.remove("hidden");
  document.getElementById("meta-filename").textContent = file.name;
  document.getElementById("meta-date").textContent = nowISO();
  document.getElementById("meta-format").textContent = ext.toUpperCase();
  document.getElementById("meta-size").textContent = `${(file.size / 1024).toFixed(1)} KB`;
  document.getElementById("import-version-label").value = file.name.replace(/\.[^.]+$/, "");

  try {
    if (ext === ".pdf") throw new Error("PDF extraction is not supported in browser-only offline mode. Please upload a .dsi, .csv, .html, or Excel file (Save As CSV).");
    if (ext === ".dsi") {
      const dsi = parseCapitalDSI(await file.text());
      if (dsi.meta.harness_ref) document.getElementById("import-version-label").value = `${dsi.meta.harness_ref} (${file.name})`;
      pendingAnalysis = { type: "capital_dsi", fileName: file.name, format: "dsi", dsi };
      renderCapitalPreview(dsi);
      return;
    }

    let tables = [];
    if (ext === ".csv") {
      const text = await file.text(), sample = text.slice(0, 4096);
      const delim = (sample.match(/;/g) || []).length > (sample.match(/,/g) || []).length ? ";" : ",";
      const t = matrixToTable("CSV_Data", text.split(/\r?\n/).filter((l) => l.trim() !== "").map((l) => parseCSVLine(l, delim)));
      if (t) tables.push(t);
    } else if (ext === ".html" || ext === ".htm") {
      const doc = new DOMParser().parseFromString(await file.text(), "text/html");
      doc.querySelectorAll("table").forEach((ht, idx) => {
        const t = matrixToTable(`HTML_Table_${idx + 1}`, Array.from(ht.querySelectorAll("tr")).map((tr) => Array.from(tr.querySelectorAll("th,td")).map((td) => td.textContent.trim())));
        if (t) tables.push(t);
      });
    } else if (ext === ".xlsx" || ext === ".xls") {
      if (typeof XLSX === "undefined") throw new Error("Excel (.xlsx/.xls) offline library could not load without internet. Save As CSV or upload the .dsi file directly!");
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      wb.SheetNames.forEach((name) => { const t = matrixToTable(name, XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: null })); if (t) tables.push(t); });
    } else throw new Error(`Unsupported file format '${ext}'.`);

    if (!tables.length) throw new Error("No readable tables found in the uploaded file.");
    pendingAnalysis = { type: "tabular", fileName: file.name, format: ext.slice(1), tables };
    renderTabularPreview(tables);
  } catch (err) {
    errBox.textContent = err.message;
    errBox.classList.remove("hidden");
  }
}

function renderCapitalPreview(dsi) {
  const container = document.getElementById("analysis-sheets-container");
  const sampleRows = dsi.mainConnectors.slice(0, 6).map((c) => {
    const n = dsi.connNotes[c.node_id] || {};
    return `<tr><td>${esc(c.node_id)}</td><td>${valOrNA(c.leoni_sap_pn)}</td><td>${valOrNA(c.leoni_lib_ref)}</td><td>${valOrNA(c.supplier_pn)}</td><td>${valOrNA(c.description || n.DSIServiceFunction)}</td><td>${valOrNA(c.pins)}</td><td>${valOrNA(c.colour)}</td></tr>`;
  }).join("");
  container.innerHTML = `
    <div class="sheet-box">
      <strong>Capital Harness Designer (.dsi) Detected (Preview of first 6 rows — click "Extract &amp; Save to Database" above to process all ${dsi.mainConnectors.length} positions)</strong>
      <div class="kv-grid" style="margin:10px 0;">
        <div class="kv-item"><label>Harness Reference</label><span>${valOrNA(dsi.meta.harness_ref)}</span></div>
        <div class="kv-item"><label>Harness Description</label><span>${valOrNA(dsi.meta.harness_description)}</span></div>
        <div class="kv-item"><label>Plant</label><span>${valOrNA(dsi.meta.plant)}</span></div>
        <div class="kv-item"><label>Total Positions</label><span>${dsi.mainConnectors.length}</span></div>
        <div class="kv-item"><label>Extra Components</label><span>${dsi.extraComponents.length}</span></div>
        <div class="kv-item"><label>Branch Insulations</label><span>${dsi.branchInsulations.length}</span></div>
      </div>
      <div class="table-wrap"><table><thead><tr><th>Node ID</th><th>Leoni P/N (P/4)</th><th>Lib Ref (7xxx)</th><th>Supplier P/N</th><th>Description</th><th>Pins</th><th>Colour</th></tr></thead><tbody>${sampleRows}</tbody></table></div>
    </div>`;
  document.getElementById("analysis-panel").classList.remove("hidden");
}

function renderTabularPreview(tables) {
  const container = document.getElementById("analysis-sheets-container");
  const mapFields = [
    ["part_number", "Connector Part Number"], ["description", "Description"], ["manufacturer", "Manufacturer"],
    ["connector_type", "Connector / Item Type"], ["number_of_pins", "Number of Pins / Ways"],
    ["related_part_numbers", "Parent / Related P/N"], ["accessories_embedded", "Embedded Accessories Col"],
    ["accessory_type", "Accessory Type"], ["accessory_part_number", "Accessory Part Number"], ["quantity", "Quantity"]
  ];
  container.innerHTML = tables.map((tbl, idx) => {
    const { mode } = suggestMapping(tbl.columns);
    const colOpts = `<option value="">-- Not Mapped --</option>` + tbl.columns.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
    const mappers = mapFields.map(([fKey, fLabel]) => `<div class="map-field"><label>${fLabel}</label><select class="col-map" data-sheet="${idx}" data-field="${fKey}">${colOpts}</select></div>`).join("");
    const previewHdr = tbl.columns.slice(0, 7).map((c) => `<th>${esc(c)}</th>`).join("");
    const previewBody = tbl.records.slice(0, 4).map((r) => `<tr>${tbl.columns.slice(0, 7).map((c) => `<td>${valOrNA(r[c])}</td>`).join("")}</tr>`).join("");
    return `<div class="sheet-box" data-sheet-idx="${idx}"><div class="card-head"><strong>Sheet: ${esc(tbl.sheet_name)} (${tbl.row_count} rows)</strong><select class="sheet-mode" data-sheet="${idx}" style="width:auto;"><option value="unified_rows" ${mode === "unified_rows" ? "selected" : ""}>Connectors + Accessory Rows</option><option value="embedded_column" ${mode === "embedded_column" ? "selected" : ""}>Connectors + Embedded Accessories Col</option><option value="accessories_only_sheet" ${mode === "accessories_only_sheet" ? "selected" : ""}>Accessories Only</option><option value="skip">Skip</option></select></div><div class="mapping-grid">${mappers}</div><div class="table-wrap"><table><thead><tr>${previewHdr}</tr></thead><tbody>${previewBody}</tbody></table></div></div>`;
  }).join("");
  tables.forEach((tbl, idx) => {
    const { mapping } = suggestMapping(tbl.columns);
    Object.entries(mapping).forEach(([fKey, col]) => { const sel = container.querySelector(`select.col-map[data-sheet="${idx}"][data-field="${fKey}"]`); if (sel && col) sel.value = col; });
  });
  document.getElementById("analysis-panel").classList.remove("hidden");
}

function runExtraction() {
  if (!pendingAnalysis) return;
  const progWrap = document.getElementById("import-progress-wrap"), progBar = document.getElementById("import-progress-bar"), progTxt = document.getElementById("import-progress-text");
  progWrap.classList.remove("hidden"); progBar.style.width = "40%"; progTxt.textContent = "Analyzing components, cross-referencing DB & matching Sample Photos...";

  const db = loadDB();
  let result;
  if (pendingAnalysis.type === "capital_dsi") result = extractCapitalDSI(pendingAnalysis.dsi, db);
  else {
    const configs = pendingAnalysis.tables.map((tbl, idx) => {
      const mode = document.querySelector(`select.sheet-mode[data-sheet="${idx}"]`).value, mapping = {};
      document.querySelectorAll(`select.col-map[data-sheet="${idx}"]`).forEach((sel) => { if (sel.value) mapping[sel.dataset.field] = sel.value; });
      return { sheet_name: tbl.sheet_name, include: mode !== "skip", mode, mapping };
    });
    result = extractTabularTables(pendingAnalysis.tables, configs, db);
  }

  const importId = db.nextIds.imp++, now = nowISO();
  const versionLabel = document.getElementById("import-version-label").value.trim() || pendingAnalysis.fileName;

  db.imports.push({
    id: importId, file_name: pendingAnalysis.fileName, file_format: pendingAnalysis.format, version_label: versionLabel,
    import_date: now, connectors_count: result.connectors.length, accessories_count: result.accessories.length,
    warnings_count: 0, import_status: "Completed"
  });

  const tempMap = {}, pnMap = {}, insertedConns = [];
  result.connectors.forEach((c) => {
    const id = db.nextIds.conn++; tempMap[c._temp_key] = id;
    const norm = c.part_number.trim().toUpperCase(); if (!pnMap[norm]) pnMap[norm] = id;
    const rec = {
      id, import_id: importId, quantity: c.quantity || 1, nodes: c.nodes || [], is_dummy: !!c.is_dummy,
      part_number: c.part_number, leoni_pn: c.leoni_pn, leoni_lib_ref: c.leoni_lib_ref,
      supplier_pn: c.supplier_pn, dsi_function: c.dsi_function, description: c.description, manufacturer: c.manufacturer,
      connector_type: c.connector_type, number_of_pins: c.number_of_pins, technical_references: c.technical_references,
      related_part_numbers: c.related_part_numbers, drawing_reference: c.drawing_reference,
      extra_attributes: c.extra_attributes || {}, pin_details: c.pin_details || [],
      raw_dsi: c.raw_dsi || null, verified_from_master: !!c.verified_from_master, verification_reasons: [],
      source_file: pendingAnalysis.fileName, source_sheet: c.source_sheet, source_row: c.source_row,
      extraction_status: "Valid", imported_at: now
    };
    db.connectors.push(rec); insertedConns.push(rec);
  });

  result.accessories.forEach((a) => {
    let connId = null;
    if (a._connector_temp_key && tempMap[a._connector_temp_key]) connId = tempMap[a._connector_temp_key];
    else if (a.related_connector_pn) connId = pnMap[a.related_connector_pn.trim().toUpperCase()] || null;
    db.accessories.push({
      id: db.nextIds.acc++, import_id: importId, connector_id: connId, related_connector_pn: a.related_connector_pn,
      accessory_type: a.accessory_type, accessory_part_number: a.accessory_part_number,
      acc_leoni_pn: a.acc_leoni_pn || null, acc_lib_ref: a.acc_lib_ref || null, acc_supp_pn: a.acc_supp_pn || null,
      description: a.description, quantity: a.quantity, technical_reference: a.technical_reference,
      relationship_status: a.relationship_status, relationship_reason: a.relationship_reason,
      source_sheet: a.source_sheet, source_row: a.source_row, imported_at: now
    });
  });

  recomputeAllStatuses(db);
  if (!saveDB(db)) return;
  progBar.style.width = "100%"; progTxt.textContent = "Extraction complete!";

  const verifiedCount = insertedConns.filter((c) => c.extraction_status === "Verified").length;
  const needItems = insertedConns.filter((c) => c.extraction_status === "Verification Needed");
  const photoMatches = insertedConns.filter((c) => !c.is_dummy && findBestPhotoFromList(c, db.accessories.filter((a) => a.connector_id === c.id), cachedPhotos)).length;

  document.getElementById("summary-stats").innerHTML = `
    <div class="kpi-card"><span class="kpi-label">Unique Connectors</span><strong class="kpi-value">${insertedConns.length}</strong><small class="muted">From ${result.raw_count} harness positions</small></div>
    <div class="kpi-card"><span class="kpi-label">Photos Auto-Matched</span><strong class="kpi-value">${photoMatches}</strong></div>
    <div class="kpi-card"><span class="kpi-label">Verified Ready</span><strong class="kpi-value" style="color:var(--success);">${verifiedCount}</strong></div>
    <div class="kpi-card kpi-warn"><span class="kpi-label">Verification Needed</span><strong class="kpi-value">${needItems.length}</strong></div>`;
  document.getElementById("summary-warnings-list").innerHTML = needItems.length
    ? needItems.slice(0, 25).map((c) => `<div class="alert alert-warn"><strong>${esc(c.part_number)} (${esc((c.nodes || []).join(", "))}):</strong> ${esc((c.verification_reasons || []).join(" • "))}</div>`).join("")
    : `<span class="badge badge-valid">All connectors are 100% Verified!</span>`;
  document.getElementById("extraction-summary-panel").classList.remove("hidden");
  renderDashboard();
}

// --------------------------------------------------------------------------
// DASHBOARD & CONNECTOR DATABASE
// --------------------------------------------------------------------------
function renderDashboard() {
  const db = loadDB();
  const realConns = db.connectors.filter((c) => !c.is_dummy);
  document.getElementById("kpi-connectors").textContent = realConns.length;
  document.getElementById("kpi-photos").textContent = cachedPhotos.length;
  document.getElementById("kpi-verified").textContent = realConns.filter((c) => c.extraction_status === "Verified").length;
  document.getElementById("kpi-warnings").textContent = realConns.filter((c) => c.extraction_status === "Verification Needed").length;

  const tbody = document.getElementById("dash-recent-tbody");
  tbody.innerHTML = db.imports.length
    ? [...db.imports].reverse().slice(0, 8).map((imp) => `<tr><td><strong>${esc(imp.file_name)}</strong></td><td>${esc(imp.version_label)}</td><td>${esc(imp.file_format.toUpperCase())}</td><td>${esc(imp.import_date)}</td><td>${imp.connectors_count}</td><td>${imp.accessories_count}</td><td>${imp.warnings_count}</td><td>${statusBadge(imp.import_status)}</td></tr>`).join("")
    : `<tr><td colspan="8" class="muted center">No DSI files imported yet. Click "+ Import New DSI" to begin.</td></tr>`;
}

function renderDatabase() {
  const db = loadDB(), impMap = Object.fromEntries(db.imports.map((i) => [i.id, i]));
  const mfgSel = document.getElementById("filter-mfg"), curMfg = mfgSel.value;
  mfgSel.innerHTML = `<option value="">All Manufacturers</option>` + [...new Set(db.connectors.map((c) => c.manufacturer).filter(Boolean))].sort().map((m) => `<option value="${esc(m)}">${esc(m)}</option>`).join("");
  mfgSel.value = curMfg;

  const impSel = document.getElementById("filter-import"), curImp = impSel.value;
  impSel.innerHTML = `<option value="">All DSI Imports</option>` + [...db.imports].reverse().map((i) => `<option value="${i.id}">${esc(i.version_label)}</option>`).join("");
  impSel.value = curImp;

  const qPN = document.getElementById("filter-pn").value.trim().toLowerCase(), qDesc = document.getElementById("filter-desc").value.trim().toLowerCase();
  const fMfg = mfgSel.value, fImp = impSel.value, fStatus = document.getElementById("filter-status").value;
  const hideDummy = document.getElementById("filter-hide-dummy").checked;

  const accsByConn = {};
  db.accessories.forEach((a) => { if (a.connector_id) (accsByConn[a.connector_id] = accsByConn[a.connector_id] || []).push(a); });

  const filtered = db.connectors.filter((c) => {
    if (hideDummy && (c.is_dummy || c.extraction_status === "Dummy Node")) return false;
    if (qPN) {
      const hay = `${c.part_number} ${c.leoni_pn || ""} ${c.leoni_lib_ref || ""} ${c.supplier_pn || ""} ${c.related_part_numbers || ""} ${JSON.stringify(c.extra_attributes || {})} ${JSON.stringify(c.pin_details || [])}`.toLowerCase();
      if (!hay.includes(qPN)) return false;
    }
    if (qDesc && !(c.description || "").toLowerCase().includes(qDesc)) return false;
    if (fMfg && c.manufacturer !== fMfg) return false;
    if (fImp && String(c.import_id) !== fImp) return false;
    if (fStatus && c.extraction_status !== fStatus) return false;
    return true;
  });

  document.getElementById("db-results-count").textContent = `${filtered.length} connectors`;
  const tbody = document.getElementById("db-connectors-tbody");
  tbody.innerHTML = filtered.length
    ? [...filtered].reverse().slice(0, 300).map((c) => {
        const cAccs = accsByConn[c.id] || [];
        const nodes = (c.nodes && c.nodes.length) ? c.nodes.join(", ") : ((c.extra_attributes && c.extra_attributes["Node ID"]) || "N/A");
        const impName = impMap[c.import_id] ? impMap[c.import_id].version_label : c.source_file;
        const pnSub = [c.supplier_pn ? `Supp: ${c.supplier_pn}` : "", c.leoni_lib_ref ? `Lib: ${c.leoni_lib_ref}` : ""].filter(Boolean).join(" | ");
        const reasons = c.verification_reasons || [];
        const reasonHTML = (c.extraction_status === "Verification Needed" && reasons.length)
          ? `<br><small class="muted">${esc(reasons.slice(0, 2).join(" • "))}${reasons.length > 2 ? ` (+${reasons.length - 2})` : ""}</small>` : "";

        const pMatch = findBestPhotoFromList(c, cAccs, cachedPhotos);
        const photoCell = pMatch
          ? `<img src="${pMatch.photo.data_url}" alt="Sample" style="width:46px;height:34px;object-fit:cover;border-radius:4px;border:1px solid #cbd5e1;vertical-align:middle;" /> <span class="badge ${pMatch.matchType === "exact" ? "badge-valid" : "badge-info"}">${pMatch.matchType === "exact" ? "Saved" : "Conn"}</span>`
          : `<span class="badge badge-warn">No Photo</span>`;

        return `<tr>
          <td><strong>${esc(c.leoni_pn || c.part_number)}</strong>${pnSub ? `<br><small class="muted">${esc(pnSub)}</small>` : ""}</td>
          <td><span class="qty-pill">x${c.quantity || 1}</span></td>
          <td>${photoCell}</td>
          <td><small>${esc(nodes)}</small></td>
          <td>${valOrNA(c.description)}</td>
          <td>${valOrNA(c.number_of_pins)}</td>
          <td><span class="badge badge-info">${cAccs.length}</span></td>
          <td><small>${esc(impName)}</small></td>
          <td>${statusBadge(c.extraction_status)}${reasonHTML}</td>
          <td><button class="btn btn-primary btn-sm" onclick="openConnector(${c.id})">Details</button></td>
        </tr>`;
      }).join("")
    : `<tr><td colspan="10" class="muted center">No matching connectors found.</td></tr>`;
}

function openConnector(connId) { selectedConnectorId = connId; navigateTo("details"); }

// --------------------------------------------------------------------------
// CONNECTOR DETAILS & SAMPLE PHOTO ACTIONS
// --------------------------------------------------------------------------
function renderPhotoCard(c, accs) {
  const badge = document.getElementById("det-photo-badge");
  const box = document.getElementById("det-photo-preview-box");
  const info = document.getElementById("det-photo-info");
  const btnReuse = document.getElementById("btn-reuse-photo");
  const btnDel = document.getElementById("btn-delete-photo");

  const match = findBestPhotoFromList(c, accs, cachedPhotos);
  currentMatchedPhoto = match;

  if (!match) {
    badge.className = "badge badge-warn"; badge.textContent = "No Photo Saved";
    box.innerHTML = `<span class="muted">No sample photo uploaded yet for this connector.</span>`;
    info.textContent = "Upload a photo once — it will be saved permanently in the Database and automatically matched on all future harnesses!";
    btnReuse.classList.add("hidden"); btnDel.classList.add("hidden");
    return;
  }

  box.innerHTML = `<img src="${match.photo.data_url}" alt="Sample Photo" style="max-width:100%;max-height:210px;border-radius:6px;object-fit:contain;" />`;
  btnDel.classList.remove("hidden");
  if (match.matchType === "exact") {
    badge.className = "badge badge-valid"; badge.textContent = "Exact Photo Match (Connector + Accessories)";
    info.textContent = `Matched automatically from Database (${match.photo.file_name} • Config: ${match.photo.acc_label} • Saved: ${match.photo.uploaded_at}).`;
    btnReuse.classList.add("hidden");
  } else {
    badge.className = "badge badge-info"; badge.textContent = "Same Connector Found (Different Accessories)";
    info.textContent = `A photo exists for ${match.photo.connector_key} with config "${match.photo.acc_label}". Confirm reuse for this config or upload a specific photo.`;
    btnReuse.classList.remove("hidden");
  }
}

async function handleUploadSamplePhoto(e) {
  const file = e.target.files[0];
  if (!file || !selectedConnectorId) return;
  const db = loadDB(), c = db.connectors.find((x) => x.id === selectedConnectorId);
  if (!c) return;
  const accs = db.accessories.filter((a) => a.connector_id === c.id);
  try {
    const compressedUrl = await compressImageFile(file);
    await saveConnectorPhotoRecord(c, accs, compressedUrl, file.name);
    await reloadPhotoCache();
    renderConnectorDetails();
    alert("Sample photo compressed & saved permanently! Any future DSI using this connector will find it automatically.");
  } catch (err) {
    alert("Photo upload error: " + err.message);
  }
  e.target.value = "";
}

async function handleReusePhotoForConfig() {
  if (!currentMatchedPhoto || !selectedConnectorId) return;
  const db = loadDB(), c = db.connectors.find((x) => x.id === selectedConnectorId);
  if (!c) return;
  const accs = db.accessories.filter((a) => a.connector_id === c.id);
  await saveConnectorPhotoRecord(c, accs, currentMatchedPhoto.photo.data_url, currentMatchedPhoto.photo.file_name);
  await reloadPhotoCache();
  renderConnectorDetails();
}

async function handleDeleteCurrentPhoto() {
  if (!currentMatchedPhoto || !confirm("Remove this sample photo from the Database?")) return;
  await deletePhotoRecord(currentMatchedPhoto.photo.id);
  await reloadPhotoCache();
  renderConnectorDetails();
}

function handleAccessoryTypeSelect(accId, selectEl) {
  const db = loadDB();
  let chosen = selectEl.value;
  if (chosen === "__CUSTOM__") {
    const customName = prompt("Enter the new Accessory Type name (e.g. Conduit Reducer, Braid, Relay):");
    if (!customName || !customName.trim()) { renderConnectorDetails(); return; }
    chosen = addCustomAccessoryTypeToDB(db, customName);
  }
  const acc = db.accessories.find((a) => a.id === accId);
  if (!acc) return;
  const oldType = acc.accessory_type;
  acc.accessory_type = chosen; acc.relationship_status = "Confirmed";
  acc.relationship_reason = `Verified as '${chosen}' by Engineer & saved to Catalog`;

  [acc.accessory_part_number, acc.acc_supp_pn, acc.acc_lib_ref].filter(Boolean).forEach((k) => {
    db.catalog[k.trim()] = chosen;
    db.acc_rules[k.trim().toUpperCase()] = Object.assign(db.acc_rules[k.trim().toUpperCase()] || {}, { new_type: chosen, verified_by: "Engineer", verified_at: nowISO() });
  });
  db.manual_verifications.push({
    id: db.nextIds.man++, connector_id: acc.connector_id || selectedConnectorId,
    field_name: `Accessory Type (${acc.accessory_part_number || "Item"})`, manual_value: chosen,
    verified_by: "Engineer", verified_at: nowISO(), comment: `Updated from '${oldType}' to '${chosen}'`
  });

  recomputeAllStatuses(db); saveDB(db); renderConnectorDetails();
}

function renderConnectorDetails() {
  const emptyEl = document.getElementById("details-empty-state"), contentEl = document.getElementById("details-content");
  const db = loadDB(), c = db.connectors.find((x) => x.id === selectedConnectorId);
  if (!c) { emptyEl.classList.remove("hidden"); contentEl.classList.add("hidden"); return; }
  emptyEl.classList.add("hidden"); contentEl.classList.remove("hidden");

  const imp = db.imports.find((i) => i.id === c.import_id) || {};
  const accs = db.accessories.filter((a) => a.connector_id === c.id);
  evaluateConnectorStatus(c, accs);
  const manuals = db.manual_verifications.filter((m) => m.connector_id === c.id);

  document.getElementById("det-title-pn").textContent = `Connector: ${c.leoni_pn || c.part_number} (Harness Qty: x${c.quantity || 1})`;
  document.getElementById("det-status-badge").outerHTML = `<span id="det-status-badge">${statusBadge(c.extraction_status)}</span>`;

  renderPhotoCard(c, accs);

  const kvHTML = (pairs) => pairs.map(([k, v]) => `<div class="kv-item"><label>${esc(k)}</label><span>${valOrNA(v)}</span></div>`).join("");
  document.getElementById("det-sec-general").innerHTML = kvHTML([
    ["Leoni Part Number (P / 4)", c.leoni_pn], ["Supplier Part Number", c.supplier_pn], ["Leoni Library Ref (7xxx)", c.leoni_lib_ref],
    ["Harness Quantity", `x${c.quantity || 1}`], ["Description / Harness Function", c.description], ["Manufacturer", c.manufacturer],
    ["Connector Type", c.connector_type], ["Extraction Status", c.extraction_status]
  ]);
  document.getElementById("det-sec-tech").innerHTML = kvHTML([["Number of Pins / Ways", c.number_of_pins], ["Technical References", c.technical_references], ["Related Part Numbers", c.related_part_numbers], ["Drawing / Harness Ref", c.drawing_reference]]);
  const extraPairs = Object.entries(c.extra_attributes || {});
  document.getElementById("det-sec-extra").innerHTML = extraPairs.length ? kvHTML(extraPairs) : `<p class="muted">No additional DSI columns recorded.</p>`;

  const cdcSum = buildCDCPinBreakdownSummary(c.pin_details || []);
  document.getElementById("det-cdc-parts-summary").innerHTML = `
    <div class="kv-item"><label>Terminals Needed (with Pins)</label><span>${cdcSum.terminals.length ? cdcSum.terminals.map(esc).join("<br>") : '<span class="muted">None found in DSI</span>'}</span></div>
    <div class="kv-item"><label>Seals Needed (with Pins)</label><span>${cdcSum.seals.length ? cdcSum.seals.map(esc).join("<br>") : '<span class="muted">None (Mat-Sealed / Unsealed)</span>'}</span></div>
    <div class="kv-item"><label>Cavity Plugs Needed (with Pins)</label><span>${cdcSum.plugs.length ? cdcSum.plugs.map(esc).join("<br>") : '<span class="muted">None</span>'}</span></div>
    <div class="kv-item"><label>Empty Unplugged Cavities</label><span>${cdcSum.emptyUnplugged.length ? `Pins: ${esc(cdcSum.emptyUnplugged.join(", "))}` : '<span class="muted">None (All cavities populated/plugged)</span>'}</span></div>`;

  const pins = c.pin_details || [], pinWrap = document.getElementById("det-pin-table-wrap");
  if (pins.length) {
    const pinRows = pins.map((p) => {
      const tVal = p.term_pn || p.term_str, sVal = p.seal_pn || p.seal_str, gVal = p.plug_pn || p.plug_str;
      return `<tr><td><strong>${esc(p.pin)}</strong></td><td title="${esc(p.term_full || "")}">${tVal ? `<strong>${esc(tVal)}</strong>` : '<span class="muted">Empty</span>'}</td><td title="${esc(p.seal_full || "")}">${sVal ? `<strong>${esc(sVal)}</strong>` : '<span class="muted">None</span>'}</td><td title="${esc(p.plug_full || "")}">${gVal ? `<strong>${esc(gVal)}</strong>` : '<span class="muted">None</span>'}</td></tr>`;
    }).join("");
    pinWrap.innerHTML = `<h4 style="margin-bottom:8px;">Pin-by-Pin Breakdown (Leoni P/N — ${pins.length} Pins)</h4><div class="table-wrap" style="max-height:320px;overflow-y:auto;"><table><thead><tr><th>Pin / Cavity</th><th>Terminal (Leoni P/N)</th><th>Seal (Leoni P/N)</th><th>Cavity Plug (Leoni P/N)</th></tr></thead><tbody>${pinRows}</tbody></table></div>`;
  } else pinWrap.innerHTML = `<p class="muted" style="margin-top:12px;">No pin-level terminal/seal records found in source file.</p>`;

  document.getElementById("det-acc-tbody").innerHTML = accs.length
    ? accs.map((a) => {
        const opts = db.accessory_types.map((t) => `<option value="${esc(t)}" ${a.accessory_type === t ? "selected" : ""}>${esc(t)}</option>`).join("") + `<option value="__CUSTOM__">+ Add Custom Type...</option>`;
        return `<tr><td><select style="min-width:145px;font-weight:600;" onchange="handleAccessoryTypeSelect(${a.id}, this)">${opts}</select></td><td><strong>${valOrNA(a.accessory_part_number)}</strong></td><td>${valOrNA(a.description)}</td><td>${valOrNA(a.quantity)}</td><td>${valOrNA(a.technical_reference)}</td><td>${statusBadge(a.relationship_status)}</td><td>${esc(a.relationship_reason || "")}</td><td>${esc(a.source_sheet || "")} (Row ${esc(a.source_row || "-")})</td></tr>`;
      }).join("")
    : `<tr><td colspan="8" class="muted center">No associated accessories found for this connector in DSI.</td></tr>`;

  document.getElementById("det-sec-source").innerHTML = kvHTML([["Original DSI File Name", c.source_file], ["Version Label", imp.version_label], ["Original Worksheet / Section", c.source_sheet], ["Source Row(s)", c.source_row], ["Import Date", c.imported_at]]);

  const reasons = c.verification_reasons || [];
  document.getElementById("det-val-list").innerHTML = reasons.length
    ? reasons.map((r) => `<div class="alert alert-warn"><strong>Verification Needed:</strong> ${esc(r)}</div>`).join("")
    : `<span class="badge badge-valid">Verified — All component fields complete &amp; all accessories confirmed.</span>`;

  document.getElementById("ver-leoni-pn").value = c.leoni_pn || "";
  document.getElementById("ver-supp-pn").value = c.supplier_pn || "";
  document.getElementById("ver-mfg").value = c.manufacturer || "";
  document.getElementById("ver-desc").value = (c.extra_attributes && c.extra_attributes["Verified Component Description"]) || c.description || "";
  document.getElementById("ver-type").value = c.connector_type || "";
  document.getElementById("ver-pins").value = c.number_of_pins || "";
  document.getElementById("ver-notes").value = (c.extra_attributes && c.extra_attributes["Verified DB Notes"]) || "";

  document.getElementById("det-manual-tbody").innerHTML = manuals.length
    ? [...manuals].reverse().map((m) => `<tr><td><strong>${esc(m.field_name)}</strong></td><td>${esc(m.manual_value)}</td><td>${esc(m.verified_by)}</td><td>${esc(m.verified_at)}</td><td>${esc(m.comment)}</td></tr>`).join("")
    : `<tr><td colspan="5" class="muted center">No manual verifications recorded yet.</td></tr>`;
}

function saveToMasterFromDetails() {
  if (!selectedConnectorId) return;
  const db = loadDB(), c = db.connectors.find((x) => x.id === selectedConnectorId);
  if (!c) return;

  const leoni = normalizeLeoniPN(document.getElementById("ver-leoni-pn").value.trim());
  const supp = document.getElementById("ver-supp-pn").value.trim() || null;
  const mfg = document.getElementById("ver-mfg").value.trim() || null;
  const desc = document.getElementById("ver-desc").value.trim() || null;
  const type = document.getElementById("ver-type").value.trim() || null;
  const pins = document.getElementById("ver-pins").value.trim() || null;
  const by = document.getElementById("ver-by").value.trim() || "Engineer";
  const notes = document.getElementById("ver-notes").value.trim() || null;
  if (!leoni && !supp) { alert("Please provide at least a Leoni P/N or Supplier P/N."); return; }

  const oldAlias = c.raw_dsi ? c.raw_dsi.part_number : c.part_number;
  const existing = findMasterMatch(c, db.master_components) || findMasterMatch({ leoni_pn: leoni, supplier_pn: supp, part_number: leoni || supp }, db.master_components);
  if (existing) {
    const aliasSet = new Set(existing.aliases || []); if (oldAlias) aliasSet.add(oldAlias);
    Object.assign(existing, { leoni_pn: leoni || existing.leoni_pn, supplier_pn: supp || existing.supplier_pn, aliases: Array.from(aliasSet), manufacturer: mfg, description: desc, connector_type: type, number_of_pins: pins, notes, verified_by: by, verified_at: nowISO() });
  } else {
    db.master_components.push({ id: db.nextIds.mas++, leoni_pn: leoni, supplier_pn: supp, aliases: oldAlias ? [oldAlias] : [], manufacturer: mfg, description: desc, connector_type: type, number_of_pins: pins, notes, verified_by: by, verified_at: nowISO() });
  }

  let updatedCount = 0;
  db.connectors.forEach((conn) => { if (applyMasterEnrichment(conn, db.master_components)) updatedCount++; });
  db.manual_verifications.push({ id: db.nextIds.man++, connector_id: c.id, field_name: "Saved to Verified Component DB", manual_value: `${leoni || supp}`, verified_by: by, verified_at: nowISO(), comment: notes || "Applied to all data & future DSIs" });

  recomputeAllStatuses(db); saveDB(db); renderConnectorDetails();
  alert(`Saved! Status is now '${c.extraction_status}'. Updated ${updatedCount} matching connector record(s).`);
}

// --------------------------------------------------------------------------
// GLOBAL COMPONENT SEARCH & MASS-CORRECTION
// --------------------------------------------------------------------------
function buildAllComponentsIndex(db) {
  const impMap = Object.fromEntries(db.imports.map((i) => [i.id, i.version_label || i.file_name]));
  const grouped = new Map();

  db.connectors.forEach((c) => {
    if (c.is_dummy) return;
    const keyPN = (c.leoni_pn || c.part_number || "").trim().toUpperCase(), gKey = `Connector::${keyPN}`;
    if (!grouped.has(gKey)) {
      grouped.set(gKey, { category: "Connector", key_pn: c.leoni_pn || c.part_number, leoni_pn: c.leoni_pn || "", supplier_pn: c.supplier_pn || "", lib_ref: c.leoni_lib_ref || "", subtype: c.connector_type || "Connector", description: c.description || "", manufacturer: c.manufacturer || "", pins: c.number_of_pins || "", tech_ref: c.technical_references || "", count: 0, usages: new Set() });
    }
    const item = grouped.get(gKey); item.count += (c.quantity || 1);
    item.usages.add(`${impMap[c.import_id] || c.source_file} (${(c.nodes || []).join(",") || "row " + c.source_row})`);
  });

  db.accessories.forEach((a) => {
    const pn = (a.accessory_part_number || a.description || "N/A").trim(), gKey = `Accessory::${pn.toUpperCase()}::${(a.acc_supp_pn || "").toUpperCase()}`;
    if (!grouped.has(gKey)) {
      grouped.set(gKey, { category: "Accessory", key_pn: pn, leoni_pn: a.acc_leoni_pn || (isLeoniSAPPN(pn) ? pn : ""), supplier_pn: a.acc_supp_pn || "", lib_ref: a.acc_lib_ref || "", subtype: a.accessory_type || "Other", description: a.description || "", manufacturer: "", pins: "", tech_ref: a.technical_reference || "", count: 0, usages: new Set() });
    }
    const item = grouped.get(gKey); item.count += 1; item.usages.add(`${impMap[a.import_id] || "DSI"} -> ${a.related_connector_pn || "Unlinked"}`);
  });

  db.connectors.forEach((c) => {
    (c.pin_details || []).forEach((p) => {
      [["Terminal", p.term_pn, p.term_full], ["Seal", p.seal_pn, p.seal_full], ["Cavity Plug", p.plug_pn, p.plug_full]].forEach(([cat, pn, full]) => {
        if (!pn) return;
        const gKey = `${cat}::${pn.trim().toUpperCase()}`;
        if (!grouped.has(gKey)) grouped.set(gKey, { category: cat, key_pn: pn, leoni_pn: pn, supplier_pn: "", lib_ref: "", subtype: cat, description: full || pn, manufacturer: "", pins: "", tech_ref: full || pn, count: 0, usages: new Set() });
        const item = grouped.get(gKey); item.count += 1; item.usages.add(`${c.leoni_pn || c.part_number} (${(c.nodes || [])[0] || ""})`);
      });
    });
  });
  return Array.from(grouped.values());
}

function renderComponentSearch() {
  const db = loadDB(), allItems = buildAllComponentsIndex(db);
  const q = (document.getElementById("comp-search-q").value || "").trim().toLowerCase(), cat = document.getElementById("comp-search-cat").value;
  activeSearchRows = allItems.filter((it) => {
    if (cat && it.category !== cat) return false;
    if (q && !`${it.key_pn} ${it.leoni_pn} ${it.supplier_pn} ${it.lib_ref} ${it.subtype} ${it.description} ${it.manufacturer} ${it.tech_ref} ${Array.from(it.usages).join(" ")}`.toLowerCase().includes(q)) return false;
    return true;
  });

  document.getElementById("comp-search-count").textContent = `${activeSearchRows.length} components`;
  document.getElementById("comp-search-tbody").innerHTML = activeSearchRows.length
    ? activeSearchRows.slice(0, 250).map((it, idx) => {
        const usageArr = Array.from(it.usages), usagePreview = usageArr.slice(0, 3).join("; ") + (usageArr.length > 3 ? ` (+${usageArr.length - 3} more)` : "");
        const subLine = [it.supplier_pn ? `Supp: ${it.supplier_pn}` : "", it.lib_ref ? `Lib: ${it.lib_ref}` : ""].filter(Boolean).join(" | ");
        return `<tr><td><span class="badge badge-info">${esc(it.category)}</span></td><td><strong>${esc(it.key_pn)}</strong>${subLine ? `<br><small class="muted">${esc(subLine)}</small>` : ""}</td><td>${esc(it.subtype)}</td><td>${valOrNA(it.description)}</td><td>${valOrNA(it.manufacturer)}</td><td><span class="qty-pill">${it.count}</span></td><td><small>${esc(usagePreview)}</small></td><td><button class="btn btn-primary btn-sm" onclick="openGlobalEditor(${idx})">Edit / Correct</button></td></tr>`;
      }).join("")
    : `<tr><td colspan="8" class="muted center">No matching components found.</td></tr>`;

  document.getElementById("global-edits-tbody").innerHTML = db.global_edits.length
    ? [...db.global_edits].reverse().slice(0, 50).map((g) => `<tr><td><small>${esc(g.date)}</small></td><td><span class="badge badge-info">${esc(g.category)}</span></td><td><strong>${esc(g.target_pn)}</strong></td><td><small>${esc(g.changes)}</small></td><td>${g.records_updated}</td><td>${esc(g.by)}</td><td>${esc(g.reason)}</td></tr>`).join("")
    : `<tr><td colspan="7" class="muted center">No global corrections recorded yet.</td></tr>`;
}

function handleGlobalAccTypeChange(selectEl) {
  if (selectEl.value !== "__CUSTOM__") { lastGlobalSelectVal = selectEl.value; return; }
  const n = prompt("Enter new Accessory Type name (e.g. Conduit Reducer, Braid, Relay):");
  if (n && n.trim()) {
    const clean = n.trim(), opt = document.createElement("option");
    opt.value = clean; opt.textContent = clean;
    selectEl.insertBefore(opt, selectEl.lastElementChild); selectEl.value = clean; lastGlobalSelectVal = clean;
  } else selectEl.value = lastGlobalSelectVal;
}

function openGlobalEditor(idx) {
  const it = activeSearchRows[idx]; if (!it) return;
  editingCompTarget = it; const db = loadDB();
  document.getElementById("ed-comp-title").textContent = `Global Edit — ${it.category}: ${it.key_pn}`;
  document.getElementById("ed-comp-usage").textContent = `Found in ${it.count} place(s): ${Array.from(it.usages).slice(0, 5).join(" | ")}`;
  const grid = document.getElementById("ed-fields-grid");

  if (it.category === "Connector") {
    grid.innerHTML = `<div><label>Leoni Part Number (P / 4)</label><input type="text" id="ed-f1" value="${esc(it.leoni_pn)}" /></div><div><label>Supplier Part Number</label><input type="text" id="ed-f2" value="${esc(it.supplier_pn)}" /></div><div><label>Component Technical Description</label><input type="text" id="ed-f3" value="${esc(it.description)}" /></div><div><label>Manufacturer (Optional)</label><input type="text" id="ed-f4" value="${esc(it.manufacturer)}" /></div><div><label>Connector / Module Type</label><input type="text" id="ed-f5" value="${esc(it.subtype)}" /></div><div><label>Number of Pins / Ways</label><input type="text" id="ed-f6" value="${esc(it.pins)}" /></div>`;
  } else if (it.category === "Accessory") {
    lastGlobalSelectVal = it.subtype || "Other";
    const opts = db.accessory_types.map((t) => `<option value="${esc(t)}" ${it.subtype === t ? "selected" : ""}>${esc(t)}</option>`).join("") + `<option value="__CUSTOM__">+ Add Custom Accessory Type...</option>`;
    grid.innerHTML = `<div><label>Accessory Type</label><select id="ed-f1" onchange="handleGlobalAccTypeChange(this)">${opts}</select></div><div><label>Accessory Leoni Part Number (P / 4)</label><input type="text" id="ed-f2" value="${esc(it.leoni_pn || it.key_pn)}" /></div><div><label>Description</label><input type="text" id="ed-f3" value="${esc(it.description)}" /></div><div><label>Technical Reference</label><input type="text" id="ed-f4" value="${esc(it.tech_ref)}" /></div>`;
  } else {
    grid.innerHTML = `<div><label>${esc(it.category)} Leoni Part Number (P / 4)</label><input type="text" id="ed-f1" value="${esc(it.key_pn)}" /></div><div><label>Full Reference / Supplier P/N</label><input type="text" id="ed-f2" value="${esc(it.tech_ref)}" /></div>`;
  }
  document.getElementById("ed-reason").value = "";
  document.getElementById("comp-editor-card").classList.remove("hidden");
  document.getElementById("comp-editor-card").scrollIntoView({ behavior: "smooth" });
}

function applyGlobalEdit() {
  if (!editingCompTarget) return;
  const it = editingCompTarget, by = document.getElementById("ed-by").value.trim() || "Engineer", reason = document.getElementById("ed-reason").value.trim();
  if (!reason) { alert("Please enter a Reason for Correction for traceability."); return; }
  const db = loadDB(); let updatedCount = 0; const changesList = [];

  if (it.category === "Connector") {
    const newLeoni = normalizeLeoniPN(document.getElementById("ed-f1").value.trim()), newSupp = document.getElementById("ed-f2").value.trim() || null;
    const newDesc = document.getElementById("ed-f3").value.trim() || null, newMfg = document.getElementById("ed-f4").value.trim() || null;
    const newType = document.getElementById("ed-f5").value.trim() || null, newPins = document.getElementById("ed-f6").value.trim() || null;
    if (newLeoni !== (it.leoni_pn || null)) changesList.push(`Leoni P/N: ${it.leoni_pn || "-"} -> ${newLeoni || "-"}`);
    if (newSupp !== (it.supplier_pn || null)) changesList.push(`Supp P/N: ${it.supplier_pn || "-"} -> ${newSupp || "-"}`);
    if (newMfg !== (it.manufacturer || null)) changesList.push(`Mfg: ${it.manufacturer || "-"} -> ${newMfg || "-"}`);
    if (newDesc !== (it.description || null)) changesList.push(`Desc updated`);
    if (newPins !== (it.pins || null)) changesList.push(`Pins: ${it.pins || "-"} -> ${newPins || "-"}`);

    const existingM = findMasterMatch({ leoni_pn: newLeoni || it.leoni_pn, supplier_pn: newSupp || it.supplier_pn, part_number: it.key_pn }, db.master_components);
    if (existingM) {
      const aliasSet = new Set(existingM.aliases || []); aliasSet.add(it.key_pn);
      Object.assign(existingM, { leoni_pn: newLeoni, supplier_pn: newSupp, aliases: Array.from(aliasSet), manufacturer: newMfg, description: newDesc, connector_type: newType, number_of_pins: newPins, notes: reason, verified_by: by, verified_at: nowISO() });
    } else db.master_components.push({ id: db.nextIds.mas++, leoni_pn: newLeoni, supplier_pn: newSupp, aliases: [it.key_pn], manufacturer: newMfg, description: newDesc, connector_type: newType, number_of_pins: newPins, notes: reason, verified_by: by, verified_at: nowISO() });

    const oldKeyUpper = it.key_pn.trim().toUpperCase();
    db.connectors.forEach((c) => {
      if ((c.leoni_pn && c.leoni_pn.toUpperCase() === oldKeyUpper) || (c.part_number && c.part_number.toUpperCase() === oldKeyUpper) || (it.supplier_pn && c.supplier_pn && c.supplier_pn.toUpperCase() === it.supplier_pn.toUpperCase())) {
        applyMasterEnrichment(c, db.master_components); updatedCount++;
      }
    });
  } else if (it.category === "Accessory") {
    const newType = addCustomAccessoryTypeToDB(db, document.getElementById("ed-f1").value) || "Other";
    const newPN = normalizeLeoniPN(document.getElementById("ed-f2").value.trim()) || it.key_pn;
    const newDesc = document.getElementById("ed-f3").value.trim() || null, newRef = document.getElementById("ed-f4").value.trim() || null;
    if (newType !== it.subtype) changesList.push(`Type: ${it.subtype} -> ${newType}`);
    if (newPN !== it.key_pn) changesList.push(`P/N: ${it.key_pn} -> ${newPN}`);
    if (newDesc !== (it.description || null)) changesList.push(`Desc updated`);

    const oldUpper = it.key_pn.trim().toUpperCase(), ruleObj = { new_type: newType, new_pn: newPN, new_desc: newDesc, new_ref: newRef, verified_by: by, verified_at: nowISO() };
    [it.key_pn, newPN, it.supplier_pn, it.lib_ref].filter(Boolean).forEach((k) => { db.catalog[k] = newType; db.acc_rules[k.trim().toUpperCase()] = ruleObj; });

    db.accessories.forEach((a) => {
      const aKey = (a.accessory_part_number || a.description || "").trim().toUpperCase(), sKey = (a.acc_supp_pn || "").trim().toUpperCase();
      if (aKey === oldUpper || (it.supplier_pn && sKey === it.supplier_pn.toUpperCase())) {
        a.accessory_type = newType; a.accessory_part_number = newPN; if (isLeoniSAPPN(newPN)) a.acc_leoni_pn = newPN;
        if (newDesc) a.description = newDesc; if (newRef) a.technical_reference = newRef;
        a.relationship_status = "Confirmed"; a.relationship_reason = `Globally corrected by ${by}: ${reason}`; updatedCount++;
      }
    });
  } else {
    const newPN = normalizeLeoniPN(document.getElementById("ed-f1").value.trim()) || it.key_pn, newFull = document.getElementById("ed-f2").value.trim() || newPN;
    if (newPN !== it.key_pn) changesList.push(`P/N: ${it.key_pn} -> ${newPN}`); if (newFull !== it.tech_ref) changesList.push(`Ref updated`);
    const oldUpper = it.key_pn.trim().toUpperCase();
    db.pin_rules[`${it.category}::${oldUpper}`] = { new_pn: newPN, new_full: newFull, verified_by: by, verified_at: nowISO() };
    const pnF = it.category === "Terminal" ? "term_pn" : (it.category === "Seal" ? "seal_pn" : "plug_pn");
    const lkF = it.category === "Terminal" ? "term_leoni" : (it.category === "Seal" ? "seal_leoni" : "plug_leoni");
    const flF = it.category === "Terminal" ? "term_full" : (it.category === "Seal" ? "seal_full" : "plug_full");
    db.connectors.forEach((c) => {
      let touched = false;
      (c.pin_details || []).forEach((p) => { if (p[pnF] && p[pnF].trim().toUpperCase() === oldUpper) { p[pnF] = newPN; p[lkF] = newPN; p[flF] = newFull; touched = true; updatedCount++; } });
      if (touched) applyPinRulesToConnector(c, db.pin_rules);
    });
  }

  db.global_edits.push({ id: db.nextIds.ged++, date: nowISO(), category: it.category, target_pn: it.key_pn, changes: changesList.length ? changesList.join(" | ") : "Details verified", records_updated: updatedCount, by, reason });
  recomputeAllStatuses(db); saveDB(db);
  document.getElementById("comp-editor-card").classList.add("hidden"); editingCompTarget = null; renderComponentSearch();
  alert(`Applied globally to ${updatedCount} record(s) and saved permanently!`);
}

// --------------------------------------------------------------------------
// VERIFIED COMPONENT DB & PHOTO GALLERY
// --------------------------------------------------------------------------
function renderMasterDB() {
  const db = loadDB();
  document.getElementById("master-count-badge").textContent = `${db.master_components.length} verified connectors`;
  document.getElementById("master-photos-count").textContent = cachedPhotos.length;

  document.getElementById("master-photos-grid").innerHTML = cachedPhotos.length
    ? cachedPhotos.map((p) => `
      <div class="kv-item" style="text-align:center;">
        <img src="${p.data_url}" alt="${esc(p.connector_key)}" style="width:100%;height:110px;object-fit:contain;border-radius:4px;background:#fff;margin-bottom:6px;" />
        <label>${esc(p.connector_key)}</label>
        <small class="muted" style="display:block;margin-bottom:6px;">${esc(p.acc_label)}</small>
        <button class="btn btn-danger btn-sm" onclick="removePhotoFromGallery('${esc(p.id)}')">Delete</button>
      </div>`).join("")
    : `<p class="muted">No sample photos saved yet. Open any Connector Details page to upload its sample picture.</p>`;

  const q = (document.getElementById("master-search").value || "").trim().toLowerCase();
  const list = db.master_components.filter((m) => !q || `${m.leoni_pn || ""} ${m.supplier_pn || ""} ${m.manufacturer || ""} ${m.description || ""}`.toLowerCase().includes(q));
  document.getElementById("master-conn-tbody").innerHTML = list.length
    ? [...list].reverse().map((m) => `<tr><td><strong>${valOrNA(m.leoni_pn)}</strong></td><td>${valOrNA(m.supplier_pn)}</td><td>${valOrNA(m.manufacturer)}</td><td>${valOrNA(m.description)}</td><td>${valOrNA(m.connector_type)}</td><td>${valOrNA(m.number_of_pins)}</td><td><small>${esc(m.verified_by || "-")}<br>${esc(m.verified_at || "")}</small></td><td><button class="btn btn-danger btn-sm" onclick="deleteMasterConn(${m.id})">Remove</button></td></tr>`).join("")
    : `<tr><td colspan="8" class="muted center">No verified connectors saved yet.</td></tr>`;

  document.getElementById("master-types-badges").innerHTML = db.accessory_types.map((t) => `<span class="badge badge-info" style="font-size:12px;padding:5px 10px;">${esc(t)}</span>`).join("");
  document.getElementById("cat-type").innerHTML = db.accessory_types.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join("");
  const catEntries = Object.entries(db.catalog || {});
  document.getElementById("master-cat-tbody").innerHTML = catEntries.length
    ? catEntries.map(([pn, typ], idx) => `<tr><td><strong>${esc(pn)}</strong></td><td>${esc(typ)}</td><td><button class="btn btn-danger btn-sm" onclick="deleteCatalogRuleByIdx(${idx})">Remove</button></td></tr>`).join("")
    : `<tr><td colspan="3" class="muted center">Catalog is empty.</td></tr>`;
}

async function removePhotoFromGallery(photoId) {
  if (!confirm("Delete this saved sample photo?")) return;
  await deletePhotoRecord(photoId); await reloadPhotoCache(); renderMasterDB();
}

function addCustomTypeManual() {
  const input = document.getElementById("new-acc-type-name"), name = input.value.trim();
  if (!name) { alert("Please enter a new Accessory Type name."); return; }
  const db = loadDB(); addCustomAccessoryTypeToDB(db, name); saveDB(db); input.value = ""; renderMasterDB();
}

function addMasterConnManual() {
  const leoni = normalizeLeoniPN(document.getElementById("m-leoni-pn").value.trim()), supp = document.getElementById("m-supp-pn").value.trim() || null;
  const mfg = document.getElementById("m-mfg").value.trim() || null, desc = document.getElementById("m-desc").value.trim() || null;
  const type = document.getElementById("m-type").value.trim() || null, pins = document.getElementById("m-pins").value.trim() || null;
  if (!leoni && !supp) { alert("Please enter a Leoni P/N or Supplier P/N."); return; }
  const db = loadDB(), existing = findMasterMatch({ leoni_pn: leoni, supplier_pn: supp, part_number: leoni || supp }, db.master_components);
  if (existing) Object.assign(existing, { leoni_pn: leoni || existing.leoni_pn, supplier_pn: supp || existing.supplier_pn, manufacturer: mfg, description: desc, connector_type: type, number_of_pins: pins, verified_by: "Engineer", verified_at: nowISO() });
  else db.master_components.push({ id: db.nextIds.mas++, leoni_pn: leoni, supplier_pn: supp, aliases: [], manufacturer: mfg, description: desc, connector_type: type, number_of_pins: pins, notes: "", verified_by: "Engineer", verified_at: nowISO() });
  db.connectors.forEach((conn) => applyMasterEnrichment(conn, db.master_components));
  recomputeAllStatuses(db); saveDB(db);
  ["m-leoni-pn", "m-supp-pn", "m-mfg", "m-desc", "m-type", "m-pins"].forEach((id) => { document.getElementById(id).value = ""; });
  renderMasterDB();
}

function deleteMasterConn(id) {
  if (!confirm("Remove this component from Verified Component DB?")) return;
  const db = loadDB(); db.master_components = db.master_components.filter((m) => m.id !== id); saveDB(db); renderMasterDB();
}

function addCatalogRule() {
  const pn = document.getElementById("cat-pn").value.trim(), typ = document.getElementById("cat-type").value;
  if (!pn) { alert("Enter an Accessory Part Number."); return; }
  const db = loadDB(); db.catalog[pn] = typ; db.acc_rules[pn.toUpperCase()] = { new_type: typ, verified_by: "Engineer", verified_at: nowISO() };
  db.accessories.forEach((a) => { if ([a.accessory_part_number, a.acc_supp_pn, a.acc_lib_ref].filter(Boolean).some((x) => x.trim().toUpperCase() === pn.toUpperCase())) applyAccRule(a, db.acc_rules); });
  recomputeAllStatuses(db); saveDB(db); document.getElementById("cat-pn").value = ""; renderMasterDB();
}

function deleteCatalogRuleByIdx(idx) {
  const db = loadDB(), keys = Object.keys(db.catalog || {});
  if (idx >= 0 && idx < keys.length) { const k = keys[idx]; delete db.catalog[k]; delete db.acc_rules[k.toUpperCase()]; saveDB(db); }
  renderMasterDB();
}

function exportSelectedCSV() {
  const db = loadDB(), c = db.connectors.find((x) => x.id === selectedConnectorId); if (!c) return;
  const accs = db.accessories.filter((a) => a.connector_id === c.id), cdcSum = buildCDCPinBreakdownSummary(c.pin_details || []);
  const pMatch = findBestPhotoFromList(c, accs, cachedPhotos);
  const rows = [
    ["SECTION", "FIELD", "VALUE"], ["General", "Leoni Part Number (P/4)", c.leoni_pn || "Not Available"],
    ["General", "Supplier Part Number", c.supplier_pn || "Not Available"], ["General", "Leoni Library Ref", c.leoni_lib_ref || "Not Available"],
    ["General", "Harness Quantity", c.quantity || 1], ["General", "Sample Photo Saved", pMatch ? `Yes (${pMatch.matchType})` : "No"],
    ["General", "Description", c.description || "Not Available"], ["General", "Manufacturer", c.manufacturer || "Not Available"],
    ["General", "Connector Type", c.connector_type || "Not Available"], ["General", "Status", c.extraction_status],
    ["Technical", "Number of Pins", c.number_of_pins || "Not Available"], ["Technical", "Drawing / Harness Ref", c.drawing_reference || "Not Available"],
    ["CDC Summary", "Terminals Needed", cdcSum.terminals.join(" ; ") || "None"],
    ["CDC Summary", "Seals Needed", cdcSum.seals.join(" ; ") || "None"],
    ["CDC Summary", "Cavity Plugs Needed", cdcSum.plugs.join(" ; ") || "None"],
    ["CDC Summary", "Empty Unplugged Cavities", cdcSum.emptyUnplugged.join(", ") || "None"]
  ];
  Object.entries(c.extra_attributes || {}).forEach(([k, v]) => rows.push(["Extra DSI Spec", k, v]));
  rows.push(["Source", "File", c.source_file], ["Source", "Section", c.source_sheet], ["Source", "Row(s)", c.source_row], ["Source", "Import Date", c.imported_at]);
  rows.push([], ["PIN BREAKDOWN", "Pin / Cavity", "Terminal (Leoni P/N)", "Seal (Leoni P/N)", "Cavity Plug (Leoni P/N)"]);
  (c.pin_details || []).forEach((p) => rows.push(["Pin", p.pin, p.term_pn || "Empty", p.seal_pn || "None", p.plug_pn || "None"]));
  rows.push([], ["ACCESSORY (PER CONNECTOR)", "Type", "Part Number", "Description", "Quantity", "Technical Reference", "Status", "Reason"]);
  accs.forEach((a) => rows.push(["Accessory", a.accessory_type, a.accessory_part_number || "Not Available", a.description || "Not Available", a.quantity || "Not Available", a.technical_reference || "", a.relationship_status, a.relationship_reason || ""]));
  const csvText = rows.map((r) => r.map((cell) => `"${String(cell || "").replace(/"/g, '""')}"`).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csvText], { type: "text/csv;charset=utf-8;" }));
  a.download = `CDC_Prep_${(c.leoni_pn || c.part_number).replace(/[^a-zA-Z0-9_-]/g, "_")}.csv`;
  a.click();
}

function renderHistory() {
  const db = loadDB(), opts = [...db.imports].reverse().map((i) => `<option value="${i.id}">#${i.id} — ${esc(i.version_label)} (${esc(i.import_date)})</option>`).join("");
  document.getElementById("cmp-old-select").innerHTML = opts; document.getElementById("cmp-new-select").innerHTML = opts;
  if (db.imports.length >= 2) { document.getElementById("cmp-old-select").value = db.imports[db.imports.length - 2].id; document.getElementById("cmp-new-select").value = db.imports[db.imports.length - 1].id; }
  document.getElementById("history-tbody").innerHTML = db.imports.length
    ? [...db.imports].reverse().map((i) => `<tr><td>#${i.id}</td><td><strong>${esc(i.file_name)}</strong></td><td>${esc(i.version_label)}</td><td>${esc(i.file_format.toUpperCase())}</td><td>${esc(i.import_date)}</td><td>${i.connectors_count}</td><td>${i.accessories_count}</td><td>${i.warnings_count}</td><td>${statusBadge(i.import_status)}</td></tr>`).join("")
    : `<tr><td colspan="9" class="muted center">No import history yet.</td></tr>`;
}

function compareVersions() {
  const oldId = Number(document.getElementById("cmp-old-select").value), newId = Number(document.getElementById("cmp-new-select").value), out = document.getElementById("compare-results");
  if (!oldId || !newId || oldId === newId) { out.innerHTML = `<div class="alert alert-warn">Please select two different DSI imports to compare.</div>`; out.classList.remove("hidden"); return; }
  const db = loadDB();
  const buildMap = (impId) => {
    const map = {};
    db.connectors.filter((c) => c.import_id === impId && !c.is_dummy).forEach((c) => {
      map[c.part_number.trim().toUpperCase()] = { part_number: c.part_number, qty: c.quantity || 1, pins: c.number_of_pins || "", accessories: db.accessories.filter((a) => a.connector_id === c.id).map((a) => `${a.accessory_type}:${a.accessory_part_number || ""}`).sort().join(" | ") };
    });
    return map;
  };
  const oldM = buildMap(oldId), newM = buildMap(newId);
  const added = Object.keys(newM).filter((k) => !oldM[k]).map((k) => newM[k]), removed = Object.keys(oldM).filter((k) => !newM[k]).map((k) => oldM[k]), modified = [];
  Object.keys(newM).forEach((k) => {
    if (!oldM[k]) return;
    const diffs = []; ["qty", "pins", "accessories"].forEach((f) => { if (String(oldM[k][f]) !== String(newM[k][f])) diffs.push(`${f}: "${oldM[k][f]}" -> "${newM[k][f]}"`); });
    if (diffs.length) modified.push({ part_number: newM[k].part_number, diffs });
  });
  out.innerHTML = `<div class="kpi-grid"><div class="kpi-card"><span class="kpi-label">Added Connectors</span><strong class="kpi-value">${added.length}</strong></div><div class="kpi-card kpi-warn"><span class="kpi-label">Modified Connectors</span><strong class="kpi-value">${modified.length}</strong></div><div class="kpi-card"><span class="kpi-label">Removed Connectors</span><strong class="kpi-value">${removed.length}</strong></div></div>${added.length ? `<p><strong>Added:</strong> ${added.map((x) => esc(x.part_number)).join(", ")}</p>` : ""}${removed.length ? `<p><strong>Removed:</strong> ${removed.map((x) => esc(x.part_number)).join(", ")}</p>` : ""}${modified.length ? `<div style="margin-top:8px;"><strong>Modified:</strong>${modified.map((m) => `<div class="alert alert-warn"><strong>${esc(m.part_number)}:</strong> ${esc(m.diffs.join(" ; "))}</div>`).join("")}</div>` : ""}`;
  out.classList.remove("hidden");
}

document.addEventListener("DOMContentLoaded", async () => {
  await reloadPhotoCache();
  const initDb = loadDB();
  if (initDb.connectors.length) { recomputeAllStatuses(initDb); saveDB(initDb); }

  document.querySelectorAll(".nav-btn").forEach((btn) => btn.addEventListener("click", () => navigateTo(btn.dataset.page)));
  const runDashSearch = () => { document.getElementById("filter-pn").value = document.getElementById("dash-quick-search").value.trim(); navigateTo("database"); };
  document.getElementById("btn-dash-search").addEventListener("click", runDashSearch);
  document.getElementById("dash-quick-search").addEventListener("keydown", (e) => { if (e.key === "Enter") runDashSearch(); });

  document.getElementById("btn-export-backup").addEventListener("click", async () => {
    const fullBackup = loadDB();
    fullBackup.photos = await getAllSavedPhotos();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(fullBackup, null, 2)], { type: "application/json" }));
    a.download = `DSI_Analyzer_FullBackup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  });
  document.getElementById("input-import-backup").addEventListener("change", async (e) => {
    if (!e.target.files[0]) return;
    try {
      const data = JSON.parse(await e.target.files[0].text());
      if (!Array.isArray(data.connectors) || !Array.isArray(data.imports)) throw new Error("Invalid backup format.");
      if (Array.isArray(data.photos)) { await restorePhotosFromBackup(data.photos); delete data.photos; }
      const merged = Object.assign(emptyDB(), data);
      recomputeAllStatuses(merged); saveDB(merged); await reloadPhotoCache(); renderDashboard();
      alert("Full backup (including Sample Photos) restored successfully!");
    } catch (err) { alert("Restore error: " + err.message); }
    e.target.value = "";
  });
  document.getElementById("btn-clear-db").addEventListener("click", () => {
    if (confirm("Clear imported DSI files? Your Verified Component DB, Global Rules & Sample Photos will be KEPT safely!")) {
      const db = loadDB();
      db.imports = []; db.connectors = []; db.accessories = []; db.issues = []; db.manual_verifications = [];
      db.nextIds.imp = 1; db.nextIds.conn = 1; db.nextIds.acc = 1; db.nextIds.iss = 1; db.nextIds.man = 1;
      saveDB(db); renderDashboard();
    }
  });

  const fileInput = document.getElementById("dsi-file-input"), dropZone = document.getElementById("drop-zone");
  fileInput.addEventListener("change", (e) => { if (e.target.files[0]) handleFileSelected(e.target.files[0]); });
  dropZone.addEventListener("dragover", (e) => { e.preventDefault(); dropZone.style.background = "#e0f2fe"; });
  dropZone.addEventListener("dragleave", () => { dropZone.style.background = "#f8fafc"; });
  dropZone.addEventListener("drop", (e) => { e.preventDefault(); dropZone.style.background = "#f8fafc"; if (e.dataTransfer.files[0]) handleFileSelected(e.dataTransfer.files[0]); });

  document.getElementById("btn-run-extraction").addEventListener("click", runExtraction);
  document.getElementById("btn-goto-db").addEventListener("click", () => navigateTo("database"));
  ["filter-pn", "filter-desc"].forEach((id) => document.getElementById(id).addEventListener("input", renderDatabase));
  ["filter-mfg", "filter-import", "filter-status", "filter-hide-dummy"].forEach((id) => document.getElementById(id).addEventListener("change", renderDatabase));
  document.getElementById("btn-reset-filters").addEventListener("click", () => {
    ["filter-pn", "filter-desc", "filter-mfg", "filter-import", "filter-status"].forEach((id) => { document.getElementById(id).value = ""; });
    document.getElementById("filter-hide-dummy").checked = true; renderDatabase();
  });
  document.getElementById("btn-back-db").addEventListener("click", () => navigateTo("database"));
  document.getElementById("det-photo-input").addEventListener("change", handleUploadSamplePhoto);
  document.getElementById("btn-reuse-photo").addEventListener("click", handleReusePhotoForConfig);
  document.getElementById("btn-delete-photo").addEventListener("click", handleDeleteCurrentPhoto);
  document.getElementById("btn-save-master").addEventListener("click", saveToMasterFromDetails);
  document.getElementById("btn-export-csv").addEventListener("click", exportSelectedCSV);
  document.getElementById("btn-print-sheet").addEventListener("click", () => window.print());

  document.getElementById("cdc-dsi-filter").addEventListener("change", renderCDCPickerTable);
  document.getElementById("cdc-conn-search").addEventListener("input", renderCDCPickerTable);
  document.getElementById("btn-cdc-add-selected").addEventListener("click", addSelectedConnectorsToCDC);
  document.getElementById("btn-cdc-save-export").addEventListener("click", saveAndExportCDC);
  document.getElementById("btn-cdc-clear-draft").addEventListener("click", () => {
    cdcDraftItems = []; renderCDCPickerTable(); renderCDCDraftTable();
  });

  document.getElementById("btn-comp-search").addEventListener("click", renderComponentSearch);
  document.getElementById("comp-search-q").addEventListener("input", renderComponentSearch);
  document.getElementById("comp-search-cat").addEventListener("change", renderComponentSearch);
  document.getElementById("btn-apply-global-edit").addEventListener("click", applyGlobalEdit);
  document.getElementById("btn-cancel-global-edit").addEventListener("click", () => { document.getElementById("comp-editor-card").classList.add("hidden"); editingCompTarget = null; });

  document.getElementById("btn-add-master-conn").addEventListener("click", addMasterConnManual);
  document.getElementById("master-search").addEventListener("input", renderMasterDB);
  document.getElementById("btn-add-custom-type").addEventListener("click", addCustomTypeManual);
  document.getElementById("btn-add-catalog").addEventListener("click", addCatalogRule);
  document.getElementById("btn-run-compare").addEventListener("click", compareVersions);

  renderDashboard();
});