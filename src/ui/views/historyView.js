/* History — CDC backup records: audit, re-export (.xlsx / picking list), reload into the editor, import from SharePoint. */
(function (root) {
  const D = root.DSI, { esc, pn, badge, toast, download, readText, dropZone, XLSX_MIME } = D.dom;
  const ui = { open: null, list: [] };

  async function render(el) {
    const st = D.store;
    ui.list = st.persistent ? (await D.db.listBackups()).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))) : [];
    el.innerHTML = `
      <div class="card"><div class="card-head"><h2 class="grow">CDC history &amp; traceability</h2>${badge(`${ui.list.length} backup record(s)`, "info")}</div>
        <div class="drop" id="drop-backup"><div class="t">Import CDC backup .json from SharePoint</div><div class="s">One backup, a list of backups, or a team archive</div></div></div>
      <div class="card"><div class="table-wrap"><table><thead><tr><th>CDC ID</th><th>Rev</th><th>Kind</th><th>Created</th><th>Issued by</th><th>Project</th><th>Harness</th><th>TM rows</th><th>Part B</th><th></th></tr></thead><tbody>
      ${ui.list.map((b) => `<tr class="${ui.open === b.backup_id ? "sel" : ""}"><td>${pn(b.cdc_id)}</td><td class="num">${b.revision}</td><td class="small">${esc(b.kind)}</td>
        <td class="small">${esc(String(b.created_at).replace("T", " ").slice(0, 19))}</td><td>${esc(b.user_name)}</td><td>${esc(b.project)}</td><td class="mono small">${esc(b.harness_ref)}</td>
        <td class="num">${b.part_a_rows.length}</td><td>${b.part_b_components ? (b.part_b_components.complete ? badge("complete", "ok") : badge("open issues", "warn")) : badge("—", "mute")}</td>
        <td class="row" style="gap:4px;flex-wrap:nowrap">
          <button class="btn sm" data-act="view" data-id="${esc(b.backup_id)}">Details</button>
          <button class="btn sm" data-act="xlsx" data-id="${esc(b.backup_id)}">CDC .xlsx</button>
          <button class="btn sm" data-act="pick" data-id="${esc(b.backup_id)}" ${b.part_b_components ? "" : "disabled"}>Picking .xlsx</button>
          <button class="btn sm" data-act="json" data-id="${esc(b.backup_id)}">.json</button>
          <button class="btn sm" data-act="load" data-id="${esc(b.backup_id)}" ${b.inputs && b.inputs.dsi_text ? "" : "disabled"}>Reopen</button></td></tr>`).join("") || '<tr><td colspan="10" class="muted">No CDC exported yet.</td></tr>'}
      </tbody></table></div></div>
      ${ui.open ? details(ui.list.find((b) => b.backup_id === ui.open)) : ""}`;
    bind(el);
  }

  function details(b) {
    if (!b) return "";
    return `<div class="card"><div class="card-head"><h3 class="grow">${esc(b.backup_id)}</h3><span class="small muted">App ${esc(b.app_version)} · DSI ${esc(b.source_dsi_filename)} · BOM ${esc(b.source_bom_filename)}</span></div>
      <p class="small"><b>Design:</b> ${pn(b.design_pn)} ${pn(b.design_rev)} · <b>Selected:</b> ${esc(b.selected_connector_nodes.join(", "))}</p>
      <div class="table-wrap" style="max-height:300px"><table><thead><tr><th>#</th><th>C</th><th>F</th><th>G</th><th>H</th><th>J</th></tr></thead><tbody>
      ${b.part_a_rows.map((r, i) => `<tr><td class="num">${i + 1}</td><td class="num">${esc(D.cdcMerger.colC(r))}</td><td class="pre mono small">${esc(D.cdcMerger.colF(r, b.short_ref))}</td><td class="mono small">${esc(D.cdcMerger.colG(r))}</td><td class="pre mono small">${esc(D.cdcMerger.colH(r))}</td><td class="num">${esc(r.tm_qty)}</td></tr>`).join("")}
      </tbody></table></div>
      <h3 style="margin:14px 0 6px">Validation change log (${b.validation_changes_log.length})</h3>
      <div class="table-wrap" style="max-height:260px"><table><thead><tr><th>When</th><th>By</th><th>Action</th><th>Target</th><th>Value</th></tr></thead><tbody>
      ${b.validation_changes_log.slice().reverse().map((l) => `<tr><td class="small">${esc(String(l.at).replace("T", " ").slice(0, 19))}</td><td class="small">${esc(l.by)}</td><td class="small mono">${esc(l.action)}</td><td class="small mono">${esc(l.target || "")}</td><td class="small mono">${esc(l.to === undefined ? "" : l.to)}</td></tr>`).join("") || '<tr><td colspan="5" class="muted">No changes logged.</td></tr>'}
      </tbody></table></div></div>`;
  }

  function bind(el) {
    const st = D.store;
    el.onclick = (e) => {
      const t = e.target.closest("button[data-act]");
      if (!t) return;
      const b = ui.list.find((x) => x.backup_id === t.dataset.id);
      if (!b) return;
      const safe = (v) => String(v || "").replace(/[^\w.-]+/g, "_");
      if (t.dataset.act === "view") { ui.open = ui.open === b.backup_id ? null : b.backup_id; render(el); }
      else if (t.dataset.act === "json") download(JSON.stringify(b, null, 2), D.backupService.backupFileName(b), "application/json");
      else if (t.dataset.act === "xlsx") {
        const bytes = D.cdcXlsxExporter.buildOrderForm({ header: b.header, short_ref: b.short_ref, rows: b.part_a_rows, cdc_id: b.cdc_id });
        download(new Blob([bytes], { type: XLSX_MIME }), `CDC_${safe(b.project)}_${safe(b.harness_ref)}_${b.cdc_id}_reexport.xlsx`);
      } else if (t.dataset.act === "pick") {
        const sb = Object.assign({ samples_per_spec: D.constants.SAMPLES_PER_SPEC }, b.part_b_components);
        const meta = { cdc_id: b.cdc_id, project: b.project, harness_ref: b.harness_ref, user_name: b.user_name, date: b.header.date };
        download(new Blob([D.pickingListExporter.buildPickingXlsx(sb, meta)], { type: XLSX_MIME }), `Sample_Picking_${safe(b.project)}_${b.cdc_id}_reexport.xlsx`);
      } else if (t.dataset.act === "load") {
        if (!confirm(`Reopen ${b.backup_id} in the editor? Your current unsaved session will be replaced.`)) return;
        st.restoreSession(Object.assign({}, b.session_state, {
          dsiText: b.inputs.dsi_text, bomText: b.inputs.bom_text, dsiName: b.source_dsi_filename, bomName: b.source_bom_filename,
          header: Object.assign({}, b.header), shortRef: b.short_ref, changeLog: (b.validation_changes_log || []).slice(), lastCdcId: b.cdc_id
        }));
        toast(`${b.backup_id} reopened. Saved rules may have changed since — re-check validations.`, "ok", 6000);
        D.app.go("validate");
      }
    };
    dropZone(el.querySelector("#drop-backup"), ".json", async (f) => {
      try {
        const res = D.backupService.parseImport(await readText(f));
        let added = 0, skipped = 0;
        for (const b of res.backups) { if (await D.db.hasBackup(b.backup_id)) skipped++; else { await D.db.putBackup(b); added++; } }
        await D.db.audit({ action: "IMPORT_BACKUP", detail: { file: f.name, added, skipped } });
        toast(`${added} backup(s) imported${skipped ? `, ${skipped} already present` : ""}.`, "ok");
        render(el);
      } catch (e) { toast(e.message, "err"); }
    });
  }

  D.views = D.views || {};
  D.views.history = { render };
})(window);
