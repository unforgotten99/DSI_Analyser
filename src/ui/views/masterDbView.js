/* Master DB — saved accessory-type rules, dust-cap rules, connector overrides, catalog; team archive import/export. */
(function (root) {
  const D = root.DSI, { esc, pn, badge, toast, download, readText, dropZone } = D.dom;

  function render(el) {
    const st = D.store, m = st.master;
    const rules = Object.entries(m.acc_rules || {}).sort();
    const caps = Object.entries(m.cap_rules || {}).sort();
    const ovs = Object.entries(m.connector_overrides || {}).sort();
    const cat = Object.entries(Object.assign({}, D.constants.DEFAULT_CATALOG, m.catalog || {})).sort();
    const types = D.constants.ACCESSORY_TYPES;
    el.innerHTML = `
      ${st.persistent ? "" : '<div class="alert err">IndexedDB is unavailable in this browser profile: rules cannot be saved. Use Chrome/Edge with site data allowed.</div>'}
      <div class="card"><div class="card-head"><h2 class="grow">Master DB</h2>
        <button class="btn" id="exp-master">Export team archive (.json)</button></div>
        <p class="small muted" style="margin-top:-4px">Rules saved here apply automatically to every future DSI. Share the archive through the team SharePoint folder so everyone uses the same rules.</p>
        <div class="drop" id="drop-master"><div class="t">Import a team archive (.json)</div><div class="s">Merges into your rules — your existing entries are kept</div></div></div>

      <div class="grid-2">
        <div class="card"><div class="card-head"><h3 class="grow">Accessory type rules</h3>${badge(rules.length, "info")}</div>
          <div class="row" style="margin-bottom:8px"><input class="mono" id="r-pn" placeholder="P/N" style="width:140px">
            <select id="r-type">${types.map((t) => `<option>${esc(t)}</option>`).join("")}</select><button class="btn sm" id="r-add">Add rule</button></div>
          <div class="table-wrap" style="max-height:360px"><table><thead><tr><th>P/N</th><th>Type</th><th>By</th><th></th></tr></thead><tbody>
          ${rules.map(([k, r]) => `<tr><td>${pn(k)}</td><td>${esc(r.new_type || "—")}</td><td class="small muted">${esc(r.verified_by || "")}</td><td><button class="btn sm danger" data-del="acc_rules" data-k="${esc(k)}">Delete</button></td></tr>`).join("") || '<tr><td colspan="4" class="muted">No saved rules yet — use “Save type” during validation.</td></tr>'}
          </tbody></table></div></div>

        <div class="card"><div class="card-head"><h3 class="grow">Dust cap rules</h3>${badge(caps.length, "info")}</div>
          <div class="row" style="margin-bottom:8px"><input class="mono" id="c-pn" placeholder="Dust cap P/N" style="width:160px"><button class="btn sm" id="c-add">Add dust cap</button></div>
          <div class="table-wrap" style="max-height:360px"><table><thead><tr><th>P/N</th><th>By</th><th>When</th><th></th></tr></thead><tbody>
          ${caps.map(([k, r]) => `<tr><td>${pn(k)}</td><td class="small muted">${esc(r.verified_by || "")}</td><td class="small muted">${esc((r.verified_at || "").slice(0, 10))}</td><td><button class="btn sm danger" data-del="cap_rules" data-k="${esc(k)}">Delete</button></td></tr>`).join("") || '<tr><td colspan="4" class="muted">No dust caps saved. Accessories with these P/Ns are pre-checked as dust caps.</td></tr>'}
          </tbody></table></div></div>
      </div>

      <div class="grid-2">
        <div class="card"><div class="card-head"><h3 class="grow">Connector overrides</h3>${badge(ovs.length, "info")}</div>
          <p class="small muted">Verified housing data keyed by the DSI Leoni P/N (migrated from v1 “Verified Components”).</p>
          <div class="table-wrap" style="max-height:320px"><table><thead><tr><th>DSI P/N</th><th>Leoni</th><th>Supplier</th><th>Ways</th><th></th></tr></thead><tbody>
          ${ovs.map(([k, o]) => `<tr><td>${pn(k)}</td><td>${pn(o.leoni_pn)}</td><td class="mono small">${esc(o.supplier_pn || "")}</td><td class="num">${esc(o.ways || "")}</td><td><button class="btn sm danger" data-del="connector_overrides" data-k="${esc(k)}">Delete</button></td></tr>`).join("") || '<tr><td colspan="5" class="muted">None.</td></tr>'}
          </tbody></table></div></div>
        <div class="card"><div class="card-head"><h3 class="grow">Accessory catalog</h3>${badge(cat.length, "info")}</div>
          <p class="small muted">Built-in defaults (from the validated reference CDC) plus migrated v1 entries. Rules above take priority.</p>
          <div class="table-wrap" style="max-height:320px"><table><thead><tr><th>P/N</th><th>Type</th><th>Origin</th></tr></thead><tbody>
          ${cat.map(([k, t]) => `<tr><td>${pn(k)}</td><td>${esc(t)}</td><td>${(m.catalog || {})[k] ? badge("saved", "info") : badge("default", "mute")}</td></tr>`).join("")}
          </tbody></table></div></div>
      </div>
      ${m.legacy ? `<div class="card"><h3>v1 data migrated</h3><p class="small muted">${(m.verified_connectors || []).length} verified connectors, ${Object.keys(m.legacy.pin_rules || {}).length} pin rules and ${(m.legacy.cdc_history || []).length} v1 CDC history entries were imported read-only from the old version. The v1 browser data itself was left untouched.</p></div>` : ""}`;
    bind(el);
  }

  function bind(el) {
    const st = D.store, by = () => st.session.header.user_name || "Engineer";
    el.onclick = async (e) => {
      const t = e.target.closest("button");
      if (!t) return;
      if (t.id === "r-add") {
        const k = el.querySelector("#r-pn").value.trim().toUpperCase(), type = el.querySelector("#r-type").value;
        if (!k) return toast("Enter a P/N.", "err");
        await st.saveMaster((m) => { m.acc_rules[k] = { new_type: type, verified_by: by(), verified_at: new Date().toISOString() }; }, { action: "RULE_TYPE", detail: { pn: k, type } });
        toast(`Rule saved for ${k}.`, "ok");
      } else if (t.id === "c-add") {
        const k = el.querySelector("#c-pn").value.trim().toUpperCase();
        if (!k) return toast("Enter a P/N.", "err");
        await st.saveMaster((m) => { m.cap_rules[k] = { verified_by: by(), verified_at: new Date().toISOString() }; }, { action: "RULE_CAP", detail: { pn: k } });
        toast(`${k} saved as dust cap.`, "ok");
      } else if (t.dataset.del) {
        const store = t.dataset.del, k = t.dataset.k;
        if (!confirm(`Delete ${k} from ${store.replace(/_/g, " ")}?`)) return;
        await st.saveMaster((m) => { delete m[store][k]; }, { action: "RULE_DELETE", detail: { store, pn: k } });
      } else if (t.id === "exp-master") {
        const backups = st.persistent ? await D.db.listBackups() : [];
        const arch = D.backupService.buildMasterArchive(st.master, backups);
        download(JSON.stringify(arch, null, 2), `DSI_Analyzer_MasterDB_${D.pn.isoDate()}.json`, "application/json");
      }
    };
    dropZone(el.querySelector("#drop-master"), ".json", async (f) => {
      try {
        const res = D.backupService.parseImport(await readText(f));
        if (res.kind !== "master") return toast("That file is a CDC backup — import it from History.", "err");
        await st.replaceMaster(D.backupService.mergeMaster(st.master, res.master, false));
        let added = 0;
        for (const b of res.backups) { if (!(await D.db.hasBackup(b.backup_id))) { await D.db.putBackup(b); added++; } }
        await D.db.audit({ action: "IMPORT_MASTER", detail: { file: f.name, backups_added: added } });
        toast(`Team archive merged (${added} new CDC backup(s)).`, "ok");
      } catch (e) { toast(e.message, "err"); }
    });
  }

  D.views = D.views || {};
  D.views.master = { render };
})(window);
