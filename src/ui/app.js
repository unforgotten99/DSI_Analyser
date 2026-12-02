/* DSI Analyzer — bootstrap, navigation & re-render coordination. */
(function (root) {
  const D = root.DSI, { $, $$, esc, toast } = D.dom;
  const VIEWS = ["import", "validate", "cdc", "samples", "master", "history"];
  const NEEDS_MODEL = ["validate", "cdc", "samples"];
  let current = "import";

  function stepState() {
    const st = D.store, has = !!st.model;
    const rows = has ? st.rows() : [];
    const g = has ? st.gate() : { open: false };
    return {
      import: has, validate: has && g.open, cdc: !!(st.session && st.session.lastCdcId),
      samples: has && rows.length > 0 && g.open && st.sampleBom().complete
    };
  }

  function renderChrome() {
    const st = D.store, done = stepState();
    $$("#stepper .step").forEach((b) => {
      const v = b.dataset.view;
      b.classList.toggle("active", v === current);
      b.classList.toggle("done", !!done[v] && v !== current);
      b.disabled = NEEDS_MODEL.includes(v) && !st.model;
    });
    const chip = $("#harness-chip");
    if (st.model) {
      chip.hidden = false;
      chip.innerHTML = `Harness <b class="mono">${esc(st.model.harness.harness_ref)}</b> · ${esc(st.model.harness.design_rev || "")} · ${st.session.selected.length} selected`;
    } else chip.hidden = true;
    $("#storage-chip").textContent = st.persistent ? "Saved in this browser" : "Storage unavailable";
  }

  function render() {
    renderChrome();
    VIEWS.forEach((v) => $(`#view-${v}`).classList.toggle("active", v === current));
    const el = $(`#view-${current}`);
    try { D.views[current].render(el); }
    catch (e) { el.innerHTML = `<div class="alert err">Something went wrong rendering this page: ${esc(e.message)}</div>`; console.error(e); }
  }

  function go(view) {
    if (!VIEWS.includes(view)) view = "import";
    if (NEEDS_MODEL.includes(view) && !D.store.model) view = "import";
    current = view;
    if (location.hash !== `#${view}`) history.replaceState(null, "", `#${view}`);
    render();
    window.scrollTo(0, 0);
  }

  async function boot() {
    $("#app-version").textContent = `v${D.version.APP_VERSION}`;
    document.title = `DSI Analyzer v${D.version.APP_VERSION}`;
    const res = await D.store.init();
    if (res.error) toast(`Browser storage unavailable (${res.error}). Work will not be saved between sessions.`, "err", 9000);
    else if (res.migration && res.migration.migrated) toast(`Imported your v1 data: ${res.migration.acc_rules} accessory rules, ${res.migration.master_components} verified connectors.`, "ok", 8000);
    D.store.subscribe(() => {
      // Avoid clobbering a field the user is typing in: re-render after focus leaves.
      render();
    });
    $("#stepper").addEventListener("click", (e) => { const b = e.target.closest(".step"); if (b && !b.disabled) go(b.dataset.view); });
    window.addEventListener("hashchange", () => go(location.hash.slice(1)));
    go(location.hash.slice(1) || (D.store.model ? "validate" : "import"));
  }

  D.app = { go, render };
  document.addEventListener("DOMContentLoaded", boot);
})(window);
