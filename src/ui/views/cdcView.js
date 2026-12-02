/* View 3 — Part A: CDC header, exact Order Form preview (C/F/G/H/J), export + traceable backup. */
(function (root) {
  const D = root.DSI, { esc, badge, toast, download, XLSX_MIME } = D.dom;
  const FIELDS = [
    ["user_name", "Issued By", true, "text"], ["project", "Project", true, "text"], ["plant", "Plant", false, "text"],
    ["harness_ref", "Harness Ref", true, "text"], ["date", "Date", true, "date"], ["email", "E-mail", false, "email"],
    ["phone", "Phone", false, "text"], ["order_nr", "Order Nr.", false, "text"], ["cost_center", "Cost Center", false, "text"],
    ["preferred_delivery_date", "Preferred Delivery Date", false, "date"]
  ];

  function render(el) {
    const st = D.store, s = st.session;
    if (!st.model) { el.innerHTML = '<div class="alert info">Import a DSI file first.</div>'; return; }
    const rows = st.rows(), g = st.gate(), missing = st.headerMissing();
    const canExport = g.open && !missing.length;
    const M = D.cdcMerger;
    el.innerHTML = `
      <div class="card"><div class="card-head"><h2 class="grow">CDC header</h2><span class="small muted">Rows 1–10 of the Order Form</span></div>
        <div class="form-grid">
          ${FIELDS.map(([k, l, req, type]) => `<label class="field">${esc(l)}${req ? ' <span class="req">*</span>' : ""}<input type="${type}" data-h="${k}" value="${esc(s.header[k] || "")}"></label>`).join("")}
          <label class="field">Short harness ref in col F <input class="mono" id="short-ref" value="${esc(s.shortRef || "")}" title="Printed as (ref: …) under each housing reference"></label>
        </div></div>

      <div class="gate ${canExport ? "open" : ""}">
        <b>${canExport ? "Ready to export" : "Export locked"}</b>
        <span class="small">${!g.open ? `${g.validated}/${g.total} TM rows validated${g.blocked.length ? `, ${g.blocked.length} blocked` : ""}` : ""}${missing.length ? `${!g.open ? " · " : ""}Missing: ${missing.map(esc).join(", ")}` : ""}</span>
        <span class="grow" style="flex:1"></span>
        ${!g.open ? '<button class="btn sm" id="go-validate">Go to validation</button>' : ""}
        <button class="btn primary" id="btn-export" ${canExport ? "" : "disabled"}>Generate &amp; Export CDC (.xlsx)</button>
      </div>
      ${s.lastCdcId ? `<div class="alert ok">Last export: <span class="pn">${esc(s.lastCdcId)}</span> — backup stored in History. <button class="btn sm" data-act="dl-last">Download backup .json again</button></div>` : ""}

      <div class="card"><div class="card-head"><h3 class="grow">Order Form preview — exactly what will be written</h3>
        <span class="small muted">Only columns C, F, G, H, J are filled; every other item column stays blank.</span></div>
        <div class="table-wrap"><table><thead><tr><th>Row</th><th>C · Ways</th><th>F · Housing Reference (Leoni)</th><th>G · Housing Reference (Supplier, Customer)</th><th>H · Seals, clips, cable ties, cap</th><th>J · Qty of TMs</th><th></th></tr></thead><tbody>
        ${rows.map((r, i) => `<tr><td class="num">${20 + i}</td><td class="num">${esc(M.colC(r))}</td><td class="pre mono small">${esc(M.colF(r, s.shortRef))}</td>
          <td class="mono small">${esc(M.colG(r))}</td><td class="pre mono small">${esc(M.colH(r))}</td><td class="num">${esc(M.colJ(r))}</td>
          <td>${s.validations[r.key] === r.fingerprint ? badge("validated", "ok") : badge("pending", "warn")}</td></tr>`).join("") || '<tr><td colspan="7" class="muted">No rows.</td></tr>'}
        </tbody></table></div></div>`;
    bind(el);
  }

  async function exportCdc() {
    const st = D.store, s = st.session;
    const g = st.gate();
    if (!g.open || st.headerMissing().length) { toast("Validation gate is not open.", "err"); return; }
    const rows = st.rows(), model = st.model;
    const cdcId = D.backupService.newCdcId(s.shortRef);
    const bytes = D.cdcXlsxExporter.buildOrderForm({ header: s.header, short_ref: s.shortRef, rows, cdc_id: cdcId });
    const safe = (v) => String(v || "").replace(/[^\w.-]+/g, "_");
    download(new Blob([bytes], { type: XLSX_MIME }), `CDC_${safe(s.header.project)}_${safe(s.header.harness_ref)}_${cdcId}.xlsx`);

    const rec = D.backupService.buildBackup({ cdc_id: cdcId, revision: 1, kind: "CDC_EXPORT", session: s, model, rows, sampleBom: st.sampleBom() });
    try {
      if (st.persistent) { await D.db.putBackup(rec); await D.db.audit({ action: "CDC_EXPORT", detail: { cdc_id: cdcId, rows: rows.length, user: s.header.user_name } }); }
    } catch (e) { toast(`Backup not saved locally: ${e.message}`, "err"); }
    st.update((x) => { x.lastCdcId = cdcId; }, { action: "CDC_EXPORT", target: cdcId });
    setTimeout(() => download(JSON.stringify(rec, null, 2), D.backupService.backupFileName(rec), "application/json"), 600);
    toast(`CDC ${cdcId} exported. Put the backup .json in the team SharePoint folder.`, "ok", 6000);
  }

  async function downloadLast() {
    const s = D.store.session;
    const list = (await D.db.listBackups()).filter((b) => b.cdc_id === s.lastCdcId).sort((a, b) => b.revision - a.revision);
    if (!list.length) { toast("Backup not found in local storage.", "err"); return; }
    download(JSON.stringify(list[0], null, 2), D.backupService.backupFileName(list[0]), "application/json");
  }

  function bind(el) {
    const st = D.store;
    el.onchange = (e) => {
      const t = e.target;
      if (t.dataset.h) { st.setHeader(t.dataset.h, t.value.trim()); render(el); }
      else if (t.id === "short-ref") st.update((s) => { s.shortRef = t.value.trim(); }, { action: "EDIT_SHORT_REF", to: t.value.trim() });
    };
    el.onclick = (e) => {
      const t = e.target.closest("button");
      if (!t) return;
      if (t.id === "btn-export") exportCdc();
      else if (t.id === "go-validate") D.app.go("validate");
      else if (t.dataset.act === "dl-last") downloadLast();
    };
  }

  D.views = D.views || {};
  D.views.cdc = { render };
})(window);
