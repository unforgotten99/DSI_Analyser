/* View 2 — missing-connector selection, accessory / dust-cap review, TM-row approval (human validation gate). */
(function (root) {
  const D = root.DSI, { esc, pn, badge, toast } = D.dom;
  const ui = { tab: "pick", search: "", filter: "all" };

  const TYPE_OPTIONS = () => {
    const base = D.constants.ACCESSORY_TYPES.slice();
    ["Anchor", "Connector"].forEach((t) => { if (!base.includes(t)) base.push(t); });
    return base;
  };

  function eff(conn) { return D.cdcMerger.effectiveConnector(conn, D.store.session); }

  function accSummary(c) {
    const inc = c.accessories.filter((a) => a.include);
    const caps = inc.filter((a) => a.is_dust_cap).length;
    return `${inc.length} TM acc.${caps ? ` · ${caps} cap` : ""}${c.accessories.length - inc.length ? ` <span class="muted">· ${c.accessories.length - inc.length} excluded</span>` : ""}`;
  }

  function flagBadges(c) {
    return c.flags.map((f) => badge(f.code === "ACC_TYPE_UNVERIFIED" ? "Acc. type?" : f.code.replace(/_/g, " ").toLowerCase(), f.code === "ACC_TYPE_UNVERIFIED" ? "warn" : "info")).filter((v, i, a) => a.indexOf(v) === i).join(" ");
  }

  // ---------------------------------------------------------------- tab 1: pick
  function pickRows() {
    const m = D.store.model, s = D.store.session, q = ui.search.trim().toLowerCase();
    return m.connectors.filter((c) => !c.is_dummy).filter((c) => {
      if (ui.filter === "selected" && !s.selected.includes(c.node_id)) return false;
      if (ui.filter === "flagged" && !c.flags.length) return false;
      if (!q) return true;
      return [c.node_id, c.leoni_pn, c.customer_pn, c.supplier_pn].some((v) => String(v || "").toLowerCase().includes(q));
    });
  }

  function pickBody() {
    const s = D.store.session;
    const rows = pickRows();
    return rows.map((raw) => {
      const c = eff(raw), on = s.selected.includes(c.node_id);
      return `<tr class="${on ? "sel" : ""}"><td><input type="checkbox" data-act="toggle-sel" data-node="${esc(c.node_id)}" ${on ? "checked" : ""}></td>
        <td class="mono"><b>${esc(c.node_id)}</b></td><td>${pn(c.leoni_pn)}</td><td>${pn(c.customer_pn)}</td><td>${pn(c.supplier_pn)}</td>
        <td class="num">${c.ways || "—"}</td><td class="small">${accSummary(c)}</td><td>${flagBadges(raw)}</td></tr>`;
    }).join("") || '<tr><td colspan="8" class="muted">No connector matches the search.</td></tr>';
  }

  function tabPick() {
    const s = D.store.session, m = D.store.model;
    return `<div class="card"><div class="card-head"><h3 class="grow">Which connectors are missing a test module?</h3>
        <span class="chip">${s.selected.length} of ${m.stats.physical_connectors} selected</span></div>
      <div class="row" style="margin-bottom:10px">
        <input type="search" id="pick-search" placeholder="Search node, Leoni, customer or supplier P/N…" value="${esc(ui.search)}" style="flex:1;min-width:240px">
        <select id="pick-filter"><option value="all">All</option><option value="selected">Selected only</option><option value="flagged">Flagged only</option></select>
        <button class="btn sm" data-act="sel-visible">Select all shown</button>
        <button class="btn sm" data-act="clear-visible">Clear shown</button>
      </div>
      <div class="table-wrap"><table><thead><tr><th></th><th>Node</th><th>Leoni P/N</th><th>Customer P/N</th><th>Supplier P/N</th><th>Ways</th><th>Accessories</th><th>Flags</th></tr></thead>
      <tbody id="pick-body">${pickBody()}</tbody></table></div>
      <div class="row" style="margin-top:12px;justify-content:flex-end"><button class="btn primary" data-tab="review" ${s.selected.length ? "" : "disabled"}>Review selected connectors →</button></div></div>`;
  }

  // ---------------------------------------------------------------- tab 2: review
  function accRow(a) {
    const types = TYPE_OPTIONS();
    if (!types.includes(a.type)) types.push(a.type);
    const userTyped = (D.store.session.accEdits[a.id] || {}).type !== undefined;
    const srcBadge = a.type_source === "unverified" && !userTyped ? badge("verify type", "warn") : a.noise ? badge("packaging/noise", "mute") : a.source === "branch" ? badge("branch tube", "mute") : "";
    return `<div class="acc ${a.include ? "" : "off"} ${a.include && a.is_dust_cap ? "cap" : ""}">
      <label class="small"><input type="checkbox" data-acc="${esc(a.id)}" data-f="include" ${a.include ? "checked" : ""}> Include</label>
      <select data-acc="${esc(a.id)}" data-f="type">${types.map((t) => `<option ${t === a.type ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>
      <div class="row" style="gap:6px">
        <input class="inline mono" style="width:110px" data-acc="${esc(a.id)}" data-f="leoni_pn" value="${esc(a.leoni_pn || "")}" title="Leoni P/N">
        <input class="inline mono" style="width:110px" data-acc="${esc(a.id)}" data-f="customer_pn" value="${esc(a.customer_pn || "")}" title="Customer P/N">
        <input class="inline mono" style="width:130px" data-acc="${esc(a.id)}" data-f="supplier_pn" value="${esc(a.supplier_pn || "")}" title="Supplier P/N">
        <span class="small muted">×</span><input class="inline qty" type="number" min="0" step="any" data-acc="${esc(a.id)}" data-f="qty" value="${esc(a.qty)}" title="Qty per connector">
        ${srcBadge} ${a.bom_group ? `<span class="small muted">BOM: ${esc(a.bom_group)}</span>` : ""}
      </div>
      <label class="small" title="${esc(a.dust_cap_reason || "Mark as dust cap → separate <node>_cap test module")}"><input type="checkbox" data-acc="${esc(a.id)}" data-f="is_dust_cap" ${a.is_dust_cap ? "checked" : ""} ${a.include ? "" : "disabled"}> Dust cap?${a.dust_cap_suggested && !a.is_dust_cap ? " " + badge("suggested", "warn") : ""}</label>
      <div class="row" style="gap:4px"><button class="btn sm" data-act="rule-type" data-acc="${esc(a.id)}" title="Remember this type for this P/N in the Master DB">Save type</button>
        <button class="btn sm" data-act="rule-cap" data-acc="${esc(a.id)}" title="Remember this P/N as a dust cap (or not) in the Master DB">${D.store.master.cap_rules[(a.leoni_pn || "").toUpperCase()] ? "Forget cap" : "Save as cap"}</button></div>
    </div>`;
  }

  function tabReview() {
    const s = D.store.session, m = D.store.model;
    const sel = m.connectors.filter((c) => s.selected.includes(c.node_id));
    if (!sel.length) return '<div class="alert info">Select at least one connector first.</div>';
    return sel.map((raw) => {
      const c = eff(raw);
      const sh = raw.suggested_housing;
      return `<div class="card"><div class="card-head"><h3 class="mono">${esc(c.node_id)}</h3>${flagBadges(raw)}<span class="grow"></span>
          ${sh && sh.leoni_pn !== c.leoni_pn ? `<button class="btn sm" data-act="use-housing" data-node="${esc(c.node_id)}">Use ${esc(sh.leoni_pn)} as housing</button>` : ""}</div>
        ${raw.flags.filter((f) => f.code !== "ACC_TYPE_UNVERIFIED").map((f) => `<div class="alert warn small" style="margin-bottom:8px">${esc(f.text)}</div>`).join("")}
        <div class="form-grid" style="margin-bottom:12px">
          <label class="field">Leoni P/N<input class="mono" data-conn="${esc(c.node_id)}" data-f="leoni_pn" value="${esc(c.leoni_pn || "")}"></label>
          <label class="field">Customer P/N<input class="mono" data-conn="${esc(c.node_id)}" data-f="customer_pn" value="${esc(c.customer_pn || "")}"></label>
          <label class="field">Supplier P/N<input class="mono" data-conn="${esc(c.node_id)}" data-f="supplier_pn" value="${esc(c.supplier_pn || "")}"></label>
          <label class="field">Ways<input type="number" min="1" data-conn="${esc(c.node_id)}" data-f="ways" value="${esc(c.ways || "")}"></label>
        </div>
        <div class="acc-list">${c.accessories.length ? c.accessories.map(accRow).join("") : '<span class="muted small">No accessories in the DSI for this node.</span>'}</div>
      </div>`;
    }).join("") + `<div class="row" style="justify-content:flex-end"><button class="btn primary" data-tab="approve">Approve TM rows →</button></div>`;
  }

  // ---------------------------------------------------------------- tab 3: approve
  function tabApprove() {
    const st = D.store, rows = st.rows(), g = st.gate(), s = st.session;
    if (!rows.length) return '<div class="alert info">No TM rows yet — select connectors first.</div>';
    const pct = Math.round((g.validated / g.total) * 100);
    return `<div class="gate ${g.open ? "open" : ""}"><b>${g.validated} / ${g.total} rows validated</b><div class="bar"><i style="width:${pct}%"></i></div>
        ${g.open ? badge("Gate open — export unlocked", "ok") : badge(g.blocked.length ? `${g.blocked.length} row(s) blocked` : "Validation pending", g.blocked.length ? "err" : "warn")}
        <button class="btn ok sm" data-act="validate-all">Validate all rows without blocking issues</button></div>
      <div class="card"><div class="card-head"><h3 class="grow">Candidate test-module rows</h3>
        <label class="small">Default TM qty per connector <input type="number" class="qty" min="1" id="qty-factor" value="${esc(s.qtyPerConnector)}"></label></div>
      <div class="table-wrap"><table><thead><tr><th>#</th><th>Test module (col F name)</th><th>Ways (C)</th><th>Housing — Leoni (F)</th><th>Customer | Supplier (G)</th><th>Accessories (H)</th><th>TM qty (J)</th><th>Issues</th><th>Validated</th></tr></thead><tbody>
      ${rows.map((r) => {
        const ok = s.validations[r.key] === r.fingerprint;
        const blocking = r.issues.filter((i) => /missing|must be/.test(i));
        return `<tr class="${ok ? "sel" : ""}"><td class="num">${r.item_nr}</td>
          <td><input class="inline mono" data-row="${esc(r.key)}" data-f="tm_name" value="${esc(r.tm_name)}">${r.row_type === "CAP" ? " " + badge("dust cap", "warn") : r.nodes.length > 1 ? " " + badge(`${r.nodes.length} merged`, "info") : ""}</td>
          <td>${r.row_type === "CAP" ? `<input class="inline qty" type="number" min="0" data-row="${esc(r.key)}" data-f="ways" value="${esc(r.ways || "")}">` : `<span class="mono">${esc(r.ways || "—")}</span>`}</td>
          <td>${pn(r.leoni_pn)}</td><td class="small mono">${esc(D.cdcMerger.colG(r))}</td>
          <td class="pre small mono">${esc(D.cdcMerger.colH(r)) || '<span class="muted">—</span>'}</td>
          <td><input class="inline qty" type="number" min="1" data-row="${esc(r.key)}" data-f="tm_qty" value="${esc(r.tm_qty)}"></td>
          <td class="small">${r.issues.length ? `<ul class="issues">${r.issues.map((i) => `<li style="color:${blocking.includes(i) ? "var(--error)" : "var(--warn-text)"}">${esc(i)}</li>`).join("")}</ul>` : badge("OK", "ok")}</td>
          <td><label class="small"><input type="checkbox" data-act="validate" data-row="${esc(r.key)}" ${ok ? "checked" : ""} ${blocking.length ? "disabled" : ""}> Validated by user</label></td></tr>`;
      }).join("")}</tbody></table></div>
      <p class="small muted">Any later change to a row (P/Ns, accessories, dust caps, quantity) clears its validation automatically.</p>
      <div class="row" style="justify-content:flex-end"><button class="btn primary" id="go-cdc" ${g.open ? "" : "disabled"}>Continue to Part A export →</button></div></div>`;
  }

  // ---------------------------------------------------------------- render & events
  function render(el) {
    const st = D.store;
    if (!st.model) { el.innerHTML = '<div class="alert info">Import a DSI file first.</div>'; return; }
    const tabs = [["pick", `1 · Pick connectors (${st.session.selected.length})`], ["review", "2 · Accessories & dust caps"], ["approve", `3 · Approve TM rows (${st.gate().validated}/${st.rows().length})`]];
    el.innerHTML = `<div class="row" style="margin-bottom:14px">${tabs.map(([k, l]) => `<button class="step ${ui.tab === k ? "active" : ""}" data-tab="${k}">${esc(l)}</button>`).join("")}</div>
      <div id="val-body">${ui.tab === "pick" ? tabPick() : ui.tab === "review" ? tabReview() : tabApprove()}</div>`;
    const f = el.querySelector("#pick-filter");
    if (f) f.value = ui.filter;
    bind(el);
  }

  function findAcc(id) {
    for (const c of D.store.model.connectors) { const a = c.accessories.find((x) => x.id === id); if (a) return { conn: c, acc: Object.assign({}, a, D.store.session.accEdits[id] || {}) }; }
    return null;
  }

  function bind(el) {
    const st = D.store;
    el.onclick = (e) => {
      const t = e.target.closest("[data-tab],[data-act]");
      if (!t) return;
      if (t.dataset.tab) { ui.tab = t.dataset.tab; render(el); window.scrollTo(0, 0); return; }
      const act = t.dataset.act;
      if (act === "toggle-sel") {
        const n = t.dataset.node, on = t.checked;
        st.update((s) => { s.selected = on ? [...new Set([...s.selected, n])] : s.selected.filter((x) => x !== n); }, { action: on ? "SELECT" : "DESELECT", target: n });
      } else if (act === "sel-visible" || act === "clear-visible") {
        const nodes = pickRows().map((c) => c.node_id);
        st.update((s) => { s.selected = act === "sel-visible" ? [...new Set([...s.selected, ...nodes])] : s.selected.filter((x) => !nodes.includes(x)); }, { action: act === "sel-visible" ? "SELECT_MANY" : "DESELECT_MANY", target: nodes.join(",") });
      } else if (act === "use-housing") {
        const n = t.dataset.node, sh = st.model.connectors.find((c) => c.node_id === n).suggested_housing;
        st.update((s) => { s.connEdits[n] = Object.assign({}, s.connEdits[n], sh); }, { action: "USE_SUGGESTED_HOUSING", target: n, to: sh.leoni_pn });
      } else if (act === "rule-type" || act === "rule-cap") {
        const found = findAcc(t.dataset.acc);
        const key = (found.acc.leoni_pn || found.acc.supplier_pn || "").toUpperCase();
        if (!key) { toast("This accessory has no P/N to save a rule for.", "err"); return; }
        const by = st.session.header.user_name || "Engineer", at = new Date().toISOString();
        if (act === "rule-type") {
          st.saveMaster((m) => { m.acc_rules[key] = Object.assign({}, m.acc_rules[key], { new_type: found.acc.type, verified_by: by, verified_at: at }); }, { action: "RULE_TYPE", detail: { pn: key, type: found.acc.type, by } })
            .then(() => toast(`Saved: ${key} is always '${found.acc.type}'.`, "ok"));
        } else {
          const had = !!st.master.cap_rules[key];
          st.saveMaster((m) => { if (had) delete m.cap_rules[key]; else m.cap_rules[key] = { verified_by: by, verified_at: at }; }, { action: had ? "RULE_CAP_REMOVE" : "RULE_CAP", detail: { pn: key, by } })
            .then(() => toast(had ? `${key} is no longer a saved dust cap.` : `Saved: ${key} is a dust cap.`, "ok"));
        }
      } else if (act === "validate") {
        const key = t.dataset.row, r = st.rows().find((x) => x.key === key);
        st.update((s) => { if (t.checked) s.validations[key] = r.fingerprint; else delete s.validations[key]; }, { action: t.checked ? "VALIDATE_ROW" : "UNVALIDATE_ROW", target: r.tm_name });
      } else if (act === "validate-all") {
        const ok = st.rows().filter((r) => !r.issues.some((i) => /missing|must be/.test(i)));
        st.update((s) => ok.forEach((r) => { s.validations[r.key] = r.fingerprint; }), { action: "VALIDATE_ALL", target: ok.map((r) => r.tm_name).join(", ") });
      }
    };
    el.onchange = (e) => {
      const t = e.target;
      if (t.id === "pick-filter") { ui.filter = t.value; el.querySelector("#pick-body").innerHTML = pickBody(); return; }
      if (t.id === "qty-factor") { st.update((s) => { s.qtyPerConnector = Math.max(1, Number(t.value) || 1); }, { action: "QTY_FACTOR", to: t.value }); return; }
      const val = t.type === "checkbox" ? t.checked : t.value.trim();
      if (t.dataset.conn) {
        const n = t.dataset.conn, f = t.dataset.f;
        st.update((s) => { s.connEdits[n] = Object.assign({}, s.connEdits[n], { [f]: f === "ways" ? (val === "" ? null : Number(val)) : val }); }, { action: "EDIT_CONNECTOR", target: `${n}.${f}`, to: val });
      } else if (t.dataset.acc) {
        const id = t.dataset.acc, f = t.dataset.f;
        const v = f === "qty" ? Number(val) || 0 : val;
        st.update((s) => {
          s.accEdits[id] = Object.assign({}, s.accEdits[id], { [f]: v });
          if (f === "type" && v === "Dust Cap") s.accEdits[id].is_dust_cap = true;
        }, { action: "EDIT_ACCESSORY", target: `${id}.${f}`, to: String(v) });
      } else if (t.dataset.row) {
        const key = t.dataset.row, f = t.dataset.f;
        st.update((s) => { s.rowEdits[key] = Object.assign({}, s.rowEdits[key], { [f]: f === "tm_name" ? val : (val === "" ? "" : Number(val)) }); }, { action: "EDIT_TM_ROW", target: `${key.slice(0, 40)}.${f}`, to: val });
      }
    };
    el.oninput = (e) => {
      if (e.target.id === "pick-search") { ui.search = e.target.value; el.querySelector("#pick-body").innerHTML = pickBody(); }
    };
    const goCdc = el.querySelector("#go-cdc");
    if (goCdc) goCdc.onclick = () => D.app.go("cdc");
  }

  D.views = D.views || {};
  D.views.validate = { render };
})(window);
