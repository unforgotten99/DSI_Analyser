/* ==========================================================================
   DSI ANALYZER — Stage 2: CDC Generator & History Controller (cdc_generator.js)
   Requires: photo_db.js, parser.js, xlsx_export.js, app.js
   ========================================================================== */

const CDC_PROJECTS = [
  "JCB", "MAN", "CLASS", "VCE Hauler", "VCE Engine", "DAIMLER",
  "CATERPILLAR", "VOLVO", "DAF", "PEGASUS", "JHON DEERE FALCON", "JHON DEERE Magpie", "Claas"
];

const MODULE_TYPES = ["FIXED BLOCK", "MOVING BLOCK", "TILT MODULE", "SLIDE MODULE", "HAND ADAPTER", "LSM (Leoni Smart Module)"];
const TEST_SYSTEMS = ["WEETECH", "BAK", "OGC", "Adaptronic (HIGH VOLTAGE)", "TEST BOARD"];

let cdcDraftItems = [];

function ensureCDCHistoryDB(db) {
  if (!Array.isArray(db.cdc_history)) db.cdc_history = [];
  if (!db.nextIds.cdc) db.nextIds.cdc = 1;
  return db;
}

function buildAutoCommentAndCriteria(c, accs, cdcSum) {
  const criteria = ["Outside housing", "Inside housing", "Mechanical coding", "Push Back Test"];
  const notes = [];
  const sealText = ((c.extra_attributes && c.extra_attributes["Sealing"]) || "").toLowerCase();
  const tpaVal = ((c.extra_attributes && c.extra_attributes["TPA Setting"]) || "").toLowerCase();

  if (sealText === "sealed" || cdcSum.seals.length) {
    criteria.push("Seal exist", "Leak Test Vacuum");
    notes.push("continuity and leak tests");
  } else {
    notes.push("continuity test");
  }
  if (tpaVal && tpaVal !== "none") criteria.push("Secondary Lock / TPA");
  if (cdcSum.plugs.length) criteria.push("Cavity Plug presence");

  const accDesc = [];
  accs.forEach((a) => {
    const t = a.accessory_type || "Accessory";
    const pn = a.accessory_part_number || a.acc_supp_pn || "";
    if (t === "CDT") criteria.push("Convoluted Conduit Exist");
    if (t === "HSS") criteria.push("Heat Shrink Exist");
    if (t === "Clip") criteria.push("Clip exist");
    if (t === "Cable Tie") criteria.push("Cable Tie Exist");
    if (t === "Cap / Cover") criteria.push("Cap Exist");
    if (t === "TPA") criteria.push("Secondary Lock / TPA");
    accDesc.push(`${t} ${pn}`.trim());
  });

  const uniqCrit = [...new Set(criteria)].join(", ");
  let autoComment = `TM to verify ${notes.join(" and ")}`;
  if (accDesc.length) autoComment += `, and ensure presence/assembly of ${accDesc.join(", ")}`;
  autoComment += ".";

  return { criteriaText: uniqCrit, autoComment };
}

function connectorToCDCItem(c, accs) {
  const cdcSum = buildCDCPinBreakdownSummary(c.pin_details || []);
  const { criteriaText, autoComment } = buildAutoCommentAndCriteria(c, accs, cdcSum);

  const leoniLines = [];
  if (c.leoni_pn) leoniLines.push(c.leoni_pn);
  if (c.leoni_lib_ref && c.leoni_lib_ref !== c.leoni_pn) leoniLines.push(c.leoni_lib_ref);

  const suppLines = [];
  if (c.supplier_pn) suppLines.push(`Connector\n${c.supplier_pn}`);

  // Group each accessory cleanly with its Leoni P/N (or available ref)
  const accLines = accs.map((a) => `${a.accessory_type || "Other"}\n${a.accessory_part_number || a.acc_supp_pn || "N/A"}`);

  const termLines = [];
  if (cdcSum.terminals.length) termLines.push(`Term: ${cdcSum.terminals.join(" ; ")}`);
  if (cdcSum.seals.length) termLines.push(`Seal: ${cdcSum.seals.join(" ; ")}`);
  if (cdcSum.plugs.length) termLines.push(`Plug: ${cdcSum.plugs.join(" ; ")}`);

  const pMatch = findBestPhotoFromList(c, accs, cachedPhotos);

  return {
    connector_id: c.id,
    part_number: c.leoni_pn || c.part_number,
    samples_exist: "Yes",
    ways: c.number_of_pins || "",
    housing_colour: (c.extra_attributes && c.extra_attributes["Housing Colour"]) || "",
    exist_in_ida: "No",
    leoni_ref: leoniLines.join("\n") || c.part_number,
    supplier_ref: suppLines.join("\n") || "Not Available",
    accessories_text: accLines.length ? accLines.join("\n") : "None",
    terminals_seals_text: termLines.length ? termLines.join("\n") : "None",
    photo_id: pMatch ? pMatch.photo.id : null,
    photo_data_url: pMatch ? pMatch.photo.data_url : null,
    comment: autoComment,
    module_qty: 1,
    criteria_text: criteriaText,
    module_type: "FIXED BLOCK",
    test_system: "WEETECH",
    orientation: "",
    remarks: c.description || ""
  };
}

function renderCDCGenerator() {
  const db = ensureCDCHistoryDB(loadDB());

  // Set default date if blank
  const dateEl = document.getElementById("cdc-date");
  if (!dateEl.value) dateEl.value = new Date().toISOString().slice(0, 10);

  // Project datalist
  const dl = document.getElementById("cdc-project-list");
  if (dl) dl.innerHTML = CDC_PROJECTS.map((p) => `<option value="${esc(p)}">`).join("");

  // Populate DSI import filter
  const dsiSel = document.getElementById("cdc-dsi-filter");
  const curDsi = dsiSel.value;
  dsiSel.innerHTML = `<option value="">All Imported DSIs</option>` + [...db.imports].reverse().map((i) => `<option value="${i.id}">${esc(i.version_label)}</option>`).join("");
  dsiSel.value = curDsi;

  renderCDCPickerTable();
  renderCDCDraftTable();
  renderCDCHistoryTable();
}

function renderCDCPickerTable() {
  const db = loadDB();
  const impId = document.getElementById("cdc-dsi-filter").value;
  const q = (document.getElementById("cdc-conn-search").value || "").trim().toLowerCase();
  const accsByConn = {};
  db.accessories.forEach((a) => { if (a.connector_id) (accsByConn[a.connector_id] = accsByConn[a.connector_id] || []).push(a); });

  const list = db.connectors.filter((c) => {
    if (c.is_dummy) return false;
    if (impId && String(c.import_id) !== impId) return false;
    if (q && !`${c.part_number} ${c.leoni_pn || ""} ${c.supplier_pn || ""} ${c.description || ""} ${(c.nodes || []).join(" ")}`.toLowerCase().includes(q)) return false;
    return true;
  });

  // Auto-fill Harness Ref when a specific DSI is chosen
  if (impId && !document.getElementById("cdc-harness").value.trim() && list.length) {
    document.getElementById("cdc-harness").value = list[0].drawing_reference || "";
  }

  const tbody = document.getElementById("cdc-picker-tbody");
  tbody.innerHTML = list.length
    ? [...list].reverse().slice(0, 100).map((c) => {
        const cAccs = accsByConn[c.id] || [];
        const pMatch = findBestPhotoFromList(c, cAccs, cachedPhotos);
        const added = cdcDraftItems.some((x) => x.connector_id === c.id);
        return `<tr>
          <td><input type="checkbox" class="cdc-pick-chk" value="${c.id}" ${added ? "disabled" : ""} /></td>
          <td><strong>${esc(c.leoni_pn || c.part_number)}</strong><br><small class="muted">${esc(c.supplier_pn || "")}</small></td>
          <td><small>${esc((c.nodes || []).join(", "))}</small></td>
          <td>${valOrNA(c.description)}</td>
          <td>${valOrNA(c.number_of_pins)}</td>
          <td><span class="badge badge-info">${cAccs.length}</span></td>
          <td>${pMatch ? '<span class="badge badge-valid">Photo Ready</span>' : '<span class="badge badge-warn">No Photo</span>'}</td>
          <td>${statusBadge(c.extraction_status)}</td>
          <td><button class="btn ${added ? "btn-secondary" : "btn-primary"} btn-sm" onclick="addConnectorToCDC(${c.id})" ${added ? "disabled" : ""}>${added ? "Added" : "+ Add"}</button></td>
        </tr>`;
      }).join("")
    : `<tr><td colspan="9" class="muted center">No connectors found. Import a DSI file first.</td></tr>`;
}

function addConnectorToCDC(connId) {
  if (cdcDraftItems.some((x) => x.connector_id === connId)) return;
  const db = loadDB(), c = db.connectors.find((x) => x.id === connId);
  if (!c) return;
  const accs = db.accessories.filter((a) => a.connector_id === c.id);
  cdcDraftItems.push(connectorToCDCItem(c, accs));
  if (!document.getElementById("cdc-harness").value.trim() && c.drawing_reference) {
    document.getElementById("cdc-harness").value = c.drawing_reference;
  }
  renderCDCPickerTable();
  renderCDCDraftTable();
}

function addSelectedConnectorsToCDC() {
  const checked = Array.from(document.querySelectorAll(".cdc-pick-chk:checked")).map((el) => Number(el.value));
  if (!checked.length) { alert("Tick at least one connector checkbox first."); return; }
  checked.forEach((id) => addConnectorToCDC(id));
}

function updateCDCDraftField(idx, field, val) {
  if (cdcDraftItems[idx]) cdcDraftItems[idx][field] = val;
}

function removeCDCDraftItem(idx) {
  cdcDraftItems.splice(idx, 1);
  renderCDCPickerTable();
  renderCDCDraftTable();
}

async function uploadPhotoInsideCDC(idx, fileInput) {
  const file = fileInput.files[0];
  if (!file || !cdcDraftItems[idx]) return;
  const db = loadDB(), c = db.connectors.find((x) => x.id === cdcDraftItems[idx].connector_id);
  if (!c) return;
  const accs = db.accessories.filter((a) => a.connector_id === c.id);
  try {
    const dataUrl = await compressImageFile(file);
    const rec = await saveConnectorPhotoRecord(c, accs, dataUrl, file.name);
    await reloadPhotoCache();
    cdcDraftItems[idx].photo_id = rec.id;
    cdcDraftItems[idx].photo_data_url = rec.data_url;
    renderCDCPickerTable();
    renderCDCDraftTable();
  } catch (err) { alert("Photo upload error: " + err.message); }
}

function renderCDCDraftTable() {
  document.getElementById("cdc-items-count").textContent = `${cdcDraftItems.length} item(s) in CDC`;
  const tbody = document.getElementById("cdc-items-tbody");
  if (!cdcDraftItems.length) {
    tbody.innerHTML = `<tr><td colspan="12" class="muted center">Select connectors from the table above to add them to this CDC Order.</td></tr>`;
    return;
  }

  tbody.innerHTML = cdcDraftItems.map((it, idx) => {
    const modOpts = MODULE_TYPES.map((m) => `<option value="${esc(m)}" ${it.module_type === m ? "selected" : ""}>${esc(m)}</option>`).join("");
    const sysOpts = TEST_SYSTEMS.map((s) => `<option value="${esc(s)}" ${it.test_system === s ? "selected" : ""}>${esc(s)}</option>`).join("");
    const photoHTML = it.photo_data_url
      ? `<img src="${it.photo_data_url}" style="width:68px;height:52px;object-fit:cover;border-radius:4px;border:1px solid #cbd5e1;display:block;margin-bottom:4px;" />`
      : `<span class="badge badge-warn" style="margin-bottom:4px;">No Photo</span><br>`;

    return `<tr>
      <td><strong>${idx + 1}</strong></td>
      <td>
        <select onchange="updateCDCDraftField(${idx}, 'samples_exist', this.value)" style="min-width:70px;">
          <option value="Yes" ${it.samples_exist === "Yes" ? "selected" : ""}>Yes</option>
          <option value="No" ${it.samples_exist === "No" ? "selected" : ""}>No</option>
        </select>
        <small class="muted" style="display:block;margin-top:4px;">IDA:</small>
        <select onchange="updateCDCDraftField(${idx}, 'exist_in_ida', this.value)" style="min-width:70px;">
          <option value="No" ${it.exist_in_ida === "No" ? "selected" : ""}>No</option>
          <option value="Yes" ${it.exist_in_ida === "Yes" ? "selected" : ""}>Yes</option>
        </select>
      </td>
      <td><input type="text" value="${esc(it.ways)}" style="width:58px;" onchange="updateCDCDraftField(${idx}, 'ways', this.value)" /><br><small class="muted">Colour:</small><input type="text" value="${esc(it.housing_colour)}" style="width:90px;margin-top:2px;" onchange="updateCDCDraftField(${idx}, 'housing_colour', this.value)" /></td>
      <td><textarea rows="3" style="width:155px;font-size:12px;" onchange="updateCDCDraftField(${idx}, 'leoni_ref', this.value)">${esc(it.leoni_ref)}</textarea></td>
      <td><textarea rows="3" style="width:155px;font-size:12px;" onchange="updateCDCDraftField(${idx}, 'supplier_ref', this.value)">${esc(it.supplier_ref)}</textarea></td>
      <td><textarea rows="3" style="width:185px;font-size:12px;" onchange="updateCDCDraftField(${idx}, 'accessories_text', this.value)">${esc(it.accessories_text)}</textarea></td>
      <td><textarea rows="3" style="width:175px;font-size:12px;" onchange="updateCDCDraftField(${idx}, 'terminals_seals_text', this.value)">${esc(it.terminals_seals_text)}</textarea></td>
      <td>${photoHTML}<label class="btn btn-secondary btn-sm" style="cursor:pointer;">Upload<input type="file" accept="image/*" hidden onchange="uploadPhotoInsideCDC(${idx}, this)" /></label></td>
      <td><textarea rows="3" style="width:200px;font-size:12px;" onchange="updateCDCDraftField(${idx}, 'comment', this.value)">${esc(it.comment)}</textarea></td>
      <td><input type="text" value="${esc(it.module_qty)}" style="width:50px;" onchange="updateCDCDraftField(${idx}, 'module_qty', this.value)" /></td>
      <td>
        <select onchange="updateCDCDraftField(${idx}, 'module_type', this.value)" style="min-width:130px;margin-bottom:4px;">${modOpts}</select>
        <select onchange="updateCDCDraftField(${idx}, 'test_system', this.value)" style="min-width:130px;">${sysOpts}</select>
      </td>
      <td><button class="btn btn-danger btn-sm" onclick="removeCDCDraftItem(${idx})">X</button></td>
    </tr>`;
  }).join("");
}

function buildCDCObjectFromForm(cdcId) {
  return {
    cdc_id: cdcId,
    plant: document.getElementById("cdc-plant").value.trim() || "Leoni Agadir",
    project: document.getElementById("cdc-project").value.trim(),
    harness_ref: document.getElementById("cdc-harness").value.trim(),
    issued_by: document.getElementById("cdc-issued-by").value.trim(),
    email: document.getElementById("cdc-email").value.trim(),
    phone: document.getElementById("cdc-phone").value.trim(),
    order_nr: document.getElementById("cdc-order-nr").value.trim(),
    cost_center: document.getElementById("cdc-cost-center").value.trim(),
    date: document.getElementById("cdc-date").value,
    pref_delivery_date: document.getElementById("cdc-pref-date").value,
    created_at: nowISO(),
    items: cdcDraftItems.map((it) => ({ ...it }))
  };
}

function saveAndExportCDC() {
  if (!cdcDraftItems.length) { alert("Please add at least 1 connector to the CDC first."); return; }
  const proj = document.getElementById("cdc-project").value.trim();
  const hRef = document.getElementById("cdc-harness").value.trim();
  if (!proj || !hRef) { alert("Please enter Project Name and Harness Reference."); return; }

  const db = ensureCDCHistoryDB(loadDB());
  const yr = new Date().getFullYear();
  const cdcId = `CDC-${yr}-${String(db.nextIds.cdc++).padStart(4, "0")}`;
  const fullDoc = buildCDCObjectFromForm(cdcId);

  // Store lightweight copy in localStorage (strip base64 image, keep photo_id!)
  const historyDoc = {
    ...fullDoc,
    items: fullDoc.items.map((it) => { const copy = { ...it }; delete copy.photo_data_url; return copy; })
  };
  db.cdc_history.push(historyDoc);
  saveDB(db);

  const safeName = `CDC_${proj}_${hRef}_${cdcId}`.replace(/[^a-zA-Z0-9_-]/g, "_") + ".xlsx";
  exportCDCToXlsx(fullDoc, safeName);
  renderCDCHistoryTable();
  alert(`CDC '${cdcId}' saved to CDC History & exported as ${safeName}!`);
}

function reExportCDCFromHistory(cdcId) {
  const db = ensureCDCHistoryDB(loadDB());
  const hDoc = db.cdc_history.find((x) => x.cdc_id === cdcId);
  if (!hDoc) return;

  // Re-attach live photo_data_url from IndexedDB photo cache
  const enriched = {
    ...hDoc,
    items: hDoc.items.map((it) => {
      const c = db.connectors.find((x) => x.id === it.connector_id);
      let dataUrl = null;
      if (it.photo_id) {
        const p = cachedPhotos.find((ph) => ph.id === it.photo_id);
        if (p) dataUrl = p.data_url;
      }
      if (!dataUrl && c) {
        const accs = db.accessories.filter((a) => a.connector_id === c.id);
        const m = findBestPhotoFromList(c, accs, cachedPhotos);
        if (m) dataUrl = m.photo.data_url;
      }
      return { ...it, photo_data_url: dataUrl };
    })
  };
  const safeName = `CDC_${hDoc.project}_${hDoc.harness_ref}_${hDoc.cdc_id}`.replace(/[^a-zA-Z0-9_-]/g, "_") + ".xlsx";
  exportCDCToXlsx(enriched, safeName);
}

function loadCDCIntoEditor(cdcId) {
  const db = ensureCDCHistoryDB(loadDB());
  const hDoc = db.cdc_history.find((x) => x.cdc_id === cdcId);
  if (!hDoc) return;
  document.getElementById("cdc-plant").value = hDoc.plant || "Leoni Agadir";
  document.getElementById("cdc-project").value = hDoc.project || "";
  document.getElementById("cdc-harness").value = hDoc.harness_ref || "";
  document.getElementById("cdc-issued-by").value = hDoc.issued_by || "";
  document.getElementById("cdc-email").value = hDoc.email || "";
  document.getElementById("cdc-phone").value = hDoc.phone || "";
  document.getElementById("cdc-order-nr").value = hDoc.order_nr || "";
  document.getElementById("cdc-cost-center").value = hDoc.cost_center || "";
  document.getElementById("cdc-date").value = hDoc.date || "";
  document.getElementById("cdc-pref-date").value = hDoc.pref_delivery_date || "";

  cdcDraftItems = hDoc.items.map((it) => {
    const p = it.photo_id ? cachedPhotos.find((ph) => ph.id === it.photo_id) : null;
    return { ...it, photo_data_url: p ? p.data_url : null };
  });
  renderCDCPickerTable();
  renderCDCDraftTable();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function renderCDCHistoryTable() {
  const db = ensureCDCHistoryDB(loadDB());
  const tbody = document.getElementById("cdc-history-tbody");
  tbody.innerHTML = db.cdc_history.length
    ? [...db.cdc_history].reverse().map((h) => `<tr>
        <td><strong>${esc(h.cdc_id)}</strong></td>
        <td>${esc(h.project)}</td>
        <td>${esc(h.harness_ref)}</td>
        <td>${esc(h.issued_by || "-")}</td>
        <td>${esc(h.date)}</td>
        <td>${esc(h.pref_delivery_date || "-")}</td>
        <td><span class="badge badge-info">${h.items.length}</span></td>
        <td>
          <button class="btn btn-primary btn-sm" onclick="reExportCDCFromHistory('${esc(h.cdc_id)}')">Export .xlsx</button>
          <button class="btn btn-secondary btn-sm" onclick="loadCDCIntoEditor('${esc(h.cdc_id)}')">Load</button>
        </td>
      </tr>`).join("")
    : `<tr><td colspan="8" class="muted center">No CDC orders generated yet.</td></tr>`;
}