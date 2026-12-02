/* View 1 — paired DSI + CompBOM import and reconciliation report. */
(function (root) {
  const D = root.DSI, { esc, pn, badge, toast, readText, dropZone } = D.dom;

  function sevBadge(s) { return badge(s === "error" ? "Error" : s === "warning" ? "Warning" : "Info", s === "error" ? "err" : s === "warning" ? "warn" : "info"); }

  function render(el) {
    const st = D.store, s = st.session, m = st.model;
    el.innerHTML = `
      <div class="card">
        <div class="card-head"><h2 class="grow">Import harness data</h2>
          ${s.dsiText ? '<button class="btn danger sm" id="btn-reset">Start a new CDC</button>' : ""}</div>
        <p class="muted small" style="margin-top:-6px">One Capital Harness <b>.dsi</b> + its <b>CompBOM .csv</b> per CDC. Files stay in this browser — nothing is uploaded.</p>
        <div class="grid-2">
          <div class="drop ${s.dsiText ? "loaded" : ""}" id="drop-dsi"><div class="t">${s.dsiName ? esc(s.dsiName) : "Drop the .dsi file here"}</div>
            <div class="s">${s.dsiText ? "DSI loaded — drop another to replace (resets selections)" : "or click to browse · Capital Harness DSI export"}</div></div>
          <div class="drop ${s.bomText ? "loaded" : ""}" id="drop-bom"><div class="t">${s.bomName ? esc(s.bomName) : "Drop the CompBOM .csv here"}</div>
            <div class="s">${s.bomText ? "CompBOM loaded — drop another to replace" : "or click to browse · semicolon-separated CompBOM"}</div></div>
        </div>
      </div>
      ${st.error ? `<div class="alert err"><b>Could not read the files:</b> ${esc(st.error)}</div>` : ""}
      ${m ? report(m, st.bom) : ""}`;

    dropZone(el.querySelector("#drop-dsi"), ".dsi,.txt", async (f) => {
      try { st.setInputs({ dsiText: await readText(f, "windows-1252"), dsiName: f.name }); toast(`Loaded ${f.name}`, "ok"); }
      catch (e) { toast(e.message, "err"); }
    });
    dropZone(el.querySelector("#drop-bom"), ".csv,.txt", async (f) => {
      try { st.setInputs({ bomText: await readText(f, "utf-8"), bomName: f.name }); toast(`Loaded ${f.name}`, "ok"); }
      catch (e) { toast(e.message, "err"); }
    });
    const reset = el.querySelector("#btn-reset");
    if (reset) reset.onclick = () => { if (confirm("Discard the current selections and validations and start a new CDC?")) st.resetSession(); };
    const next = el.querySelector("#btn-next");
    if (next) next.onclick = () => D.app.go("validate");
  }

  function report(m, bom) {
    const errs = m.discrepancies.filter((d) => d.severity === "error").length;
    return `
      <div class="kpis">
        <div class="kpi"><div class="v">${m.stats.physical_connectors}</div><div class="l">DSI connectors</div></div>
        <div class="kpi"><div class="v">${m.stats.bom_connector_rows}</div><div class="l">CompBOM connector rows</div></div>
        <div class="kpi"><div class="v">${m.stats.accessories}</div><div class="l">Accessory candidates</div></div>
        <div class="kpi"><div class="v">${m.stats.noise_items}</div><div class="l">Packaging / noise excluded</div></div>
        <div class="kpi"><div class="v">${m.discrepancies.length}</div><div class="l">Discrepancies</div></div>
      </div>
      <div class="grid-2">
        <div class="card"><div class="card-head"><h3 class="grow">Header check</h3>${m.headerChecks.length && m.headerChecks.every((c) => c.ok) ? badge("Match", "ok") : badge(bom ? "Mismatch" : "No CompBOM", bom ? "err" : "warn")}</div>
          <table><thead><tr><th>Field</th><th>DSI</th><th>CompBOM</th><th></th></tr></thead><tbody>
          ${m.headerChecks.map((c) => `<tr><td>${esc(c.field)}</td><td>${pn(c.dsi)}</td><td>${pn(c.bom)}</td><td>${c.ok ? badge("OK", "ok") : badge("Differs", "err")}</td></tr>`).join("") || '<tr><td colspan="4" class="muted">Load the CompBOM to cross-check.</td></tr>'}
          </tbody></table>
          ${bom && bom.warnings.length ? `<p class="small muted">CompBOM: ${bom.warnings.map(esc).join(" ")}</p>` : ""}
        </div>
        <div class="card"><div class="card-head"><h3 class="grow">Harness</h3></div>
          <table><tbody>
            <tr><td>Harness ref</td><td>${pn(m.harness.harness_ref)}</td></tr>
            <tr><td>Design P/N · revision</td><td>${pn(m.harness.design_pn)} ${pn(m.harness.design_rev)}</td></tr>
            <tr><td>Customer code</td><td>${pn(m.harness.customer_code)}</td></tr>
            <tr><td>Short ref used in CDC</td><td>${pn(m.harness.short_ref)} <span class="muted small">(editable in Part A)</span></td></tr>
          </tbody></table>
        </div>
      </div>
      <div class="card"><div class="card-head"><h3 class="grow">DSI ↔ CompBOM discrepancies</h3>
        <button class="btn primary" id="btn-next">Continue to Select &amp; Validate →</button></div>
        ${m.discrepancies.length ? `<table><thead><tr><th>Severity</th><th>Code</th><th>Detail</th></tr></thead><tbody>
          ${m.discrepancies.map((d) => `<tr><td>${sevBadge(d.severity)}</td><td class="mono small">${esc(d.code)}</td><td>${esc(d.message)}</td></tr>`).join("")}
        </tbody></table>` : '<div class="alert ok">No discrepancies between the DSI and the CompBOM.</div>'}
        ${errs ? '<p class="small" style="color:var(--error)">Header mismatch: check that the DSI and CompBOM belong to the same harness revision before continuing.</p>' : ""}
      </div>`;
  }

  D.views = D.views || {};
  D.views.import = { render };
})(window);
