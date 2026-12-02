/* View 4 — Part B: 3-sample breakdown per TM row, hybrid cavity assignment, aggregated warehouse picking list. */
(function (root) {
  const D = root.DSI, { esc, pn, badge, toast, download, XLSX_MIME } = D.dom;
  const ui = { cat: "All" };
  const CATS = ["All", "Connector", "Dust Cap", "Accessory", "Terminal", "Seal"];

  const refTxt = (r) => (r ? [r.leoni_pn, r.customer_pn, r.supplier_pn].filter(Boolean).join(" / ") : "");

  /** Known terminal / seal refs on the row's nodes, for the assignment datalists. */
  function knownRefs(row) {
    const t = new Map(), s = new Map();
    D.store.model.connectors.filter((c) => row.nodes.includes(c.node_id)).forEach((c) => c.pins.forEach((p) => {
      if (p.terminal && p.terminal.leoni_pn) t.set(p.terminal.leoni_pn, p.terminal);
      if (p.seal && p.seal.leoni_pn) s.set(p.seal.leoni_pn, p.seal);
    }));
    return { terms: t, seals: s };
  }

  function assignEditor(r) {
    const s = D.store.session, lines = s.cavityAssignments[r.key] || [];
    const k = knownRefs(r), id = `dl-${r.key.length}-${r.tm_name.replace(/\W/g, "")}`;
    return `<div class="card" style="margin:6px 0 0;background:var(--warn-bg)">
      <b class="small">Assign the ${r.unassigned_cavities + lines.reduce((a, l) => a + (Number(l.cavities) || 0), 0)} plugged / unknown cavit${r.total_cavities === 1 ? "y" : "ies"} (per sample)</b>
      <p class="small muted" style="margin:4px 0 8px">The DSI does not say which terminal fills a plugged cavity of a hybrid housing. Check the drawing and assign them here.</p>
      <datalist id="${id}-t">${[...k.terms.keys()].map((v) => `<option value="${esc(v)}">`).join("")}</datalist>
      <datalist id="${id}-s">${[...k.seals.keys()].map((v) => `<option value="${esc(v)}">`).join("")}</datalist>
      ${lines.map((l, i) => `<div class="row" style="margin-bottom:6px">
        <label class="field">Terminal Leoni P/N<input class="mono" list="${id}-t" data-asg="${esc(r.key)}" data-i="${i}" data-f="terminal" value="${esc(l.terminal ? l.terminal.leoni_pn : "")}"></label>
        <label class="field">Seal Leoni P/N (blank = none)<input class="mono" list="${id}-s" data-asg="${esc(r.key)}" data-i="${i}" data-f="seal" value="${esc(l.seal ? l.seal.leoni_pn : "")}"></label>
        <label class="field">Cavities<input type="number" min="0" class="qty" data-asg="${esc(r.key)}" data-i="${i}" data-f="cavities" value="${esc(l.cavities)}"></label>
        <button class="btn sm danger" data-act="asg-del" data-key="${esc(r.key)}" data-i="${i}" style="align-self:flex-end">Remove</button></div>`).join("")}
      <button class="btn sm" data-act="asg-add" data-key="${esc(r.key)}">+ Add assignment line</button></div>`;
  }

  function render(el) {
    const st = D.store;
    if (!st.model) { el.innerHTML = '<div class="alert info">Import a DSI file first.</div>'; return; }
    const sb = st.sampleBom(), g = st.gate();
    if (!sb || !sb.perRow.length) { el.innerHTML = '<div class="alert info">No validated TM rows yet — select and validate connectors first.</div>'; return; }
    const canExport = g.open && sb.complete;
    const pick = sb.picking.filter((p) => ui.cat === "All" || p.category === ui.cat);
    el.innerHTML = `
      <div class="kpis">
        <div class="kpi"><div class="v">${sb.perRow.length}</div><div class="l">TM rows</div></div>
        <div class="kpi"><div class="v">${sb.samples_per_spec}</div><div class="l">Samples per TM row</div></div>
        <div class="kpi"><div class="v">${sb.perRow.filter((r) => r.is_hybrid).length}</div><div class="l">Hybrid housings</div></div>
        <div class="kpi"><div class="v">${sb.picking.length}</div><div class="l">Picking lines</div></div>
        <div class="kpi"><div class="v" style="color:${sb.issues.length ? "var(--error)" : "var(--tertiary)"}">${sb.issues.length}</div><div class="l">Open issues</div></div>
      </div>
      <div class="gate ${canExport ? "open" : ""}"><b>${canExport ? "Ready to export" : "Export locked"}</b>
        <span class="small">${!g.open ? "Part A validation gate is not open. " : ""}${sb.issues.length ? `${sb.issues.length} open issue(s): ${sb.issues.slice(0, 3).map(esc).join(" · ")}${sb.issues.length > 3 ? " …" : ""}` : ""}</span>
        <span style="flex:1"></span>
        <button class="btn" id="exp-csv" ${canExport ? "" : "disabled"}>Export .csv</button>
        <button class="btn primary" id="exp-xlsx" ${canExport ? "" : "disabled"}>Export picking list (.xlsx)</button></div>

      <div class="card"><div class="card-head"><h3 class="grow">Per-connector sample breakdown</h3><span class="small muted">All cavities wired · cavity plugs ignored · wires not listed</span></div>
        <div class="table-wrap"><table><thead><tr><th>Test module</th><th>Housing / cap × ${sb.samples_per_spec}</th><th>Ways</th><th>Terminal</th><th>Seal</th><th>Cav./sample</th><th>Qty</th><th>Source</th><th>Accessories</th></tr></thead><tbody>
        ${sb.perRow.map((r) => {
          const lines = r.pairs.length ? r.pairs : [null];
          return lines.map((p, i) => `<tr class="${i ? "sub" : ""}">
            ${i ? "<td></td><td></td><td></td>" : `<td><b class="mono">${esc(r.tm_name)}</b> ${r.row_type === "CAP" ? badge("dust cap", "warn") : ""}${r.is_hybrid ? " " + badge("Hybrid (multi-terminal/seal)", "info") : ""}</td>
              <td>${pn(r.housing.leoni_pn)} <span class="small muted">× ${r.housing.qty}</span></td><td class="num">${esc(r.ways || "—")}</td>`}
            <td>${p ? pn(p.terminal && p.terminal.leoni_pn) : '<span class="muted">—</span>'}</td><td>${p && p.seal ? pn(p.seal.leoni_pn) : '<span class="muted">—</span>'}</td>
            <td class="num">${p ? p.cavities : ""}</td><td class="num"><b>${p ? p.qty : ""}</b></td>
            <td>${p ? badge(p.source, p.source === "dsi" ? "mute" : p.source === "manual" ? "info" : "warn") : ""}</td>
            <td class="small">${i ? "" : r.accessories.map((a) => `${esc(a.type)} ${pn(a.leoni_pn)} × ${a.qty}`).join("<br>")}</td></tr>`).join("")
            + (r.unassigned_cavities > 0 || (D.store.session.cavityAssignments[r.key] || []).length
              ? `<tr class="sub"><td colspan="9">${r.issues.map((x) => `<div class="small" style="color:var(--error)">⚠ ${esc(x)}</div>`).join("")}${assignEditor(r)}</td></tr>` : "");
        }).join("")}</tbody></table></div></div>

      <div class="card"><div class="card-head"><h3 class="grow">Aggregated warehouse picking list</h3>
        <select id="cat-filter">${CATS.map((c) => `<option ${c === ui.cat ? "selected" : ""}>${c}</option>`).join("")}</select></div>
        <div class="table-wrap"><table><thead><tr><th>Category</th><th>Leoni P/N</th><th>Customer P/N</th><th>Supplier P/N</th><th>Qty to pick</th><th>Unit</th><th>CompBOM group</th><th>Used by</th></tr></thead><tbody>
        ${pick.map((p) => `<tr><td>${esc(p.category)}</td><td>${pn(p.leoni_pn)}</td><td class="mono small">${esc(p.customer_pn || "")}</td><td class="mono small">${esc(p.supplier_pn || "")}</td>
          <td class="num"><b>${p.qty}</b></td><td>${esc(p.unit || "Each")}</td><td class="small">${esc(p.bom_group || "—")}</td><td class="small">${esc(p.used_by.join(" · "))}</td></tr>`).join("")}
        </tbody></table></div></div>`;
    bind(el);
  }

  function meta() {
    const s = D.store.session;
    return { cdc_id: s.lastCdcId || "(not exported yet)", project: s.header.project, harness_ref: s.header.harness_ref, user_name: s.header.user_name, date: s.header.date };
  }

  async function saveRevision(kind) {
    const st = D.store, s = st.session;
    if (!st.persistent) return;
    const cdcId = s.lastCdcId || D.backupService.newCdcId(s.shortRef);
    const existing = (await D.db.listBackups()).filter((b) => b.cdc_id === cdcId);
    const rev = existing.reduce((m, b) => Math.max(m, b.revision), 0) + 1;
    const rec = D.backupService.buildBackup({ cdc_id: cdcId, revision: rev, kind, session: s, model: st.model, rows: st.rows(), sampleBom: st.sampleBom() });
    await D.db.putBackup(rec);
    await D.db.audit({ action: kind, detail: { cdc_id: cdcId, revision: rev } });
    if (!s.lastCdcId) st.update((x) => { x.lastCdcId = cdcId; });
  }

  function exportAs(fmt) {
    const st = D.store, sb = st.sampleBom(), m = meta();
    if (!(st.gate().open && sb.complete)) { toast("Resolve open issues first.", "err"); return; }
    const safe = (v) => String(v || "").replace(/[^\w.-]+/g, "_");
    const base = `Sample_Picking_${safe(m.project)}_${safe(m.harness_ref)}_${safe(m.cdc_id)}`;
    if (fmt === "xlsx") download(new Blob([D.pickingListExporter.buildPickingXlsx(sb, m)], { type: XLSX_MIME }), `${base}.xlsx`);
    else download(D.pickingListExporter.buildPickingCsv(sb, m), `${base}.csv`, "text/csv;charset=utf-8");
    saveRevision("PART_B_EXPORT").catch((e) => toast(`Backup revision not saved: ${e.message}`, "err"));
    toast("Picking list exported and recorded in History.", "ok");
  }

  function refFor(row, leoni, kind) {
    if (!leoni) return null;
    const k = knownRefs(row)[kind === "terminal" ? "terms" : "seals"].get(leoni);
    return k ? { leoni_pn: k.leoni_pn, customer_pn: k.customer_pn, supplier_pn: k.supplier_pn } : { leoni_pn: leoni, customer_pn: null, supplier_pn: null };
  }

  function bind(el) {
    const st = D.store;
    el.onclick = (e) => {
      const t = e.target.closest("button");
      if (!t) return;
      if (t.id === "exp-xlsx") exportAs("xlsx");
      else if (t.id === "exp-csv") exportAs("csv");
      else if (t.dataset.act === "asg-add") {
        const key = t.dataset.key;
        st.update((s) => { s.cavityAssignments[key] = (s.cavityAssignments[key] || []).concat([{ terminal: null, seal: null, cavities: 0 }]); });
      } else if (t.dataset.act === "asg-del") {
        const key = t.dataset.key, i = Number(t.dataset.i);
        st.update((s) => { s.cavityAssignments[key] = (s.cavityAssignments[key] || []).filter((_, j) => j !== i); }, { action: "CAVITY_ASSIGN_REMOVE", target: key.slice(0, 40) });
      }
    };
    el.onchange = (e) => {
      const t = e.target;
      if (t.id === "cat-filter") { ui.cat = t.value; render(el); return; }
      if (t.dataset.asg) {
        const key = t.dataset.asg, i = Number(t.dataset.i), f = t.dataset.f, v = t.value.trim();
        const row = st.rows().find((r) => r.key === key);
        st.update((s) => {
          const line = s.cavityAssignments[key][i];
          if (f === "cavities") line.cavities = Math.max(0, Number(v) || 0);
          else line[f] = refFor(row, v, f);
        }, { action: "CAVITY_ASSIGN", target: `${row ? row.tm_name : key}.${f}`, to: v });
      }
    };
  }

  D.views = D.views || {};
  D.views.samples = { render };
})(window);
