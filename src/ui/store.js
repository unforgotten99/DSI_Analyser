/* DSI Analyzer — session store: single source of truth for the UI (browser only).
 * Raw inputs + user decisions live in `session` (persisted as an IndexedDB draft);
 * everything else (model, TM rows, sample BOM) is derived by the pure core modules.
 */
(function (root) {
  const D = root.DSI;
  const listeners = [];
  const PROFILE_FIELDS = ["user_name", "plant", "email", "phone", "cost_center"];

  function emptySession(profile) {
    const p = profile || {};
    return {
      dsiName: null, dsiText: null, bomName: null, bomText: null,
      header: {
        plant: p.plant || "Leoni Agadir", project: "", harness_ref: "", user_name: p.user_name || "",
        email: p.email || "", phone: p.phone || "", order_nr: "", cost_center: p.cost_center || "",
        date: D.pn.isoDate(), preferred_delivery_date: ""
      },
      shortRef: "", selected: [], connEdits: {}, accEdits: {}, rowEdits: {}, validations: {},
      cavityAssignments: {}, qtyPerConnector: D.constants.DEFAULT_TM_QTY_PER_CONNECTOR, changeLog: [], lastCdcId: null
    };
  }

  const S = {
    session: null, master: null, profile: {}, model: null, dsi: null, bom: null, error: null, persistent: true,
    _rows: null, _sb: null
  };

  function invalidate() { S._rows = null; S._sb = null; }

  function recomputeModel() {
    S.error = null; S.model = null; S.dsi = null; S.bom = null;
    invalidate();
    const s = S.session;
    if (!s.dsiText) return;
    try {
      S.dsi = D.dsiParser.parseDsi(s.dsiText);
      S.bom = s.bomText ? D.bomParser.parseBom(s.bomText) : null;
      S.model = D.reconciler.reconcile(S.dsi, S.bom, S.master);
    } catch (e) {
      S.error = e.message;
    }
  }

  const persistDraft = D.dom.debounce(() => {
    if (!S.persistent) return;
    D.db.kvSet("draft", S.session).catch((e) => D.dom.toast(`Draft not saved: ${e.message}`, "err"));
  }, 400);

  function emit() { listeners.forEach((fn) => fn()); }

  const store = {
    get session() { return S.session; },
    get master() { return S.master; },
    get model() { return S.model; },
    get bom() { return S.bom; },
    get error() { return S.error; },
    get persistent() { return S.persistent; },

    async init() {
      try {
        await D.db.open();
        const mig = await D.db.migrateV1();
        S.master = await D.db.getMaster();
        S.profile = (await D.db.kvGet("profile")) || {};
        const draft = await D.db.kvGet("draft");
        S.session = Object.assign(emptySession(S.profile), draft || {});
        recomputeModel();
        return { migration: mig };
      } catch (e) {
        S.persistent = false;
        S.master = D.db.emptyMaster();
        S.session = emptySession();
        return { error: e.message };
      }
    },

    subscribe(fn) { listeners.push(fn); },

    /** Load a new DSI and/or BOM. A new DSI resets all selections & edits. */
    setInputs(patch) {
      const s = S.session;
      const newDsi = patch.dsiText !== undefined && patch.dsiText !== s.dsiText;
      Object.assign(s, patch);
      if (newDsi) {
        const keep = { header: s.header };
        Object.assign(s, emptySession(S.profile), { dsiName: s.dsiName, dsiText: s.dsiText, bomName: s.bomName, bomText: s.bomText }, keep);
        s.header.project = s.header.project || "";
      }
      recomputeModel();
      if (S.model && newDsi) {
        s.header.harness_ref = S.model.harness.harness_ref || "";
        s.shortRef = S.model.harness.short_ref || "";
      }
      persistDraft(); emit();
    },

    /** Apply a change to the session. `log` = { action, target, from, to } is appended to the validation change log. */
    update(mutator, log) {
      mutator(S.session);
      if (log) S.session.changeLog.push(Object.assign({ at: new Date().toISOString(), by: S.session.header.user_name || "" }, log));
      invalidate(); persistDraft(); emit();
    },

    /** Header edits: also remembered in the user's profile for next time. */
    setHeader(field, value) {
      S.session.header[field] = value;
      if (PROFILE_FIELDS.includes(field)) { S.profile[field] = value; if (S.persistent) D.db.kvSet("profile", S.profile).catch(() => {}); }
      persistDraft();
    },

    resetSession() {
      S.session = emptySession(S.profile);
      recomputeModel(); persistDraft(); emit();
    },

    restoreSession(session) {
      S.session = Object.assign(emptySession(S.profile), session);
      recomputeModel(); persistDraft(); emit();
    },

    async saveMaster(mutator, auditEntry) {
      mutator(S.master);
      if (S.persistent) { await D.db.saveMaster(S.master); if (auditEntry) await D.db.audit(auditEntry); }
      recomputeModel(); emit();
    },

    async replaceMaster(master) {
      S.master = Object.assign(D.db.emptyMaster(), master);
      if (S.persistent) await D.db.saveMaster(S.master);
      recomputeModel(); emit();
    },

    rows() {
      if (!S.model) return [];
      if (!S._rows) S._rows = D.cdcMerger.buildTmRows(S.model, S.session);
      return S._rows;
    },

    sampleBom() {
      if (!S.model) return null;
      if (!S._sb) S._sb = D.sampleBomEngine.buildSampleBom(store.rows(), S.model, S.session, S.bom ? S.bom.byPN : null);
      return S._sb;
    },

    gate() { return D.cdcMerger.gateStatus(store.rows(), S.session.validations); },

    headerMissing() {
      const h = S.session.header;
      return [["user_name", "Issued By"], ["project", "Project"], ["harness_ref", "Harness Ref"], ["date", "Date"]].filter(([k]) => !String(h[k] || "").trim()).map(([, l]) => l);
    }
  };

  root.DSI.store = store;
})(window);
