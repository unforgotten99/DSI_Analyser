/* DSI Analyzer — IndexedDB persistence (browser only) + non-destructive v1 migration.
 *
 * Database "DSI_Analyzer_V2":
 *   kv           key/value docs: "master" (Master DB), "draft" (current session), "migration_v1"
 *   cdc_backups  immutable CDC backup records, keyPath "backup_id"
 *   audit_logs   append-only log, autoIncrement
 * v1 data (localStorage "dsi_analyzer_db_v1", IndexedDB "DSI_Analyzer_Photos_DB") is read, never modified or deleted.
 */
(function (root, factory) {
  const mod = factory();
  if (typeof module === "object" && module.exports) module.exports = mod;
  else { root.DSI = root.DSI || {}; root.DSI.db = mod; }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const DB_NAME = "DSI_Analyzer_V2";
  const DB_VERSION = 1;
  const V1_KEY = "dsi_analyzer_db_v1";
  let dbPromise = null;

  function emptyMaster() {
    return { schema: 2, acc_rules: {}, catalog: {}, cap_rules: {}, connector_overrides: {}, verified_connectors: [], legacy: null, updated_at: null };
  }

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") { reject(new Error("IndexedDB is not available in this browser.")); return; }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains("kv")) d.createObjectStore("kv");
        if (!d.objectStoreNames.contains("cdc_backups")) d.createObjectStore("cdc_backups", { keyPath: "backup_id" });
        if (!d.objectStoreNames.contains("audit_logs")) d.createObjectStore("audit_logs", { autoIncrement: true });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  function tx(store, mode, fn) {
    return open().then((d) => new Promise((resolve, reject) => {
      const t = d.transaction(store, mode);
      const s = t.objectStore(store);
      let result;
      Promise.resolve(fn(s)).then((r) => { result = r; });
      t.oncomplete = () => resolve(result && result.__req ? result.__req.result : result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error("Transaction aborted"));
    }));
  }

  const wrap = (req) => ({ __req: req });

  const kvGet = (key) => tx("kv", "readonly", (s) => wrap(s.get(key)));
  const kvSet = (key, val) => tx("kv", "readwrite", (s) => { s.put(val, key); });
  const kvDelete = (key) => tx("kv", "readwrite", (s) => { s.delete(key); });

  async function getMaster() {
    const m = await kvGet("master");
    return Object.assign(emptyMaster(), m || {});
  }

  async function saveMaster(master) {
    master.updated_at = new Date().toISOString();
    await kvSet("master", master);
    return master;
  }

  const putBackup = (rec) => tx("cdc_backups", "readwrite", (s) => {
    const req = s.add(rec); // add (not put): backups are immutable
    return wrap(req);
  });
  const getBackup = (id) => tx("cdc_backups", "readonly", (s) => wrap(s.get(id)));
  const listBackups = () => tx("cdc_backups", "readonly", (s) => wrap(s.getAll()));
  const hasBackup = async (id) => !!(await getBackup(id));

  const audit = (entry) => tx("audit_logs", "readwrite", (s) => { s.add(Object.assign({ at: new Date().toISOString() }, entry)); });
  const listAudit = () => tx("audit_logs", "readonly", (s) => wrap(s.getAll()));

  /** One-time, non-destructive import of the v1 localStorage DB into the v2 Master DB. */
  async function migrateV1() {
    const done = await kvGet("migration_v1");
    if (done) return { migrated: false, reason: "already migrated", at: done.at };
    let raw = null;
    try { raw = typeof localStorage !== "undefined" ? localStorage.getItem(V1_KEY) : null; } catch (e) { raw = null; }
    if (!raw) { await kvSet("migration_v1", { at: new Date().toISOString(), found: false }); return { migrated: false, reason: "no v1 data" }; }
    let v1;
    try { v1 = JSON.parse(raw); } catch (e) { return { migrated: false, reason: "v1 data unreadable" }; }

    const master = await getMaster();
    const up = (k) => String(k).trim().toUpperCase();
    Object.entries(v1.acc_rules || {}).forEach(([k, r]) => { if (!master.acc_rules[up(k)]) master.acc_rules[up(k)] = r; });
    Object.entries(v1.catalog || {}).forEach(([k, t]) => { if (!master.catalog[up(k)]) master.catalog[up(k)] = t; });
    (v1.master_components || []).forEach((mc) => {
      master.verified_connectors.push(Object.assign({ migrated_from: "v1" }, mc));
      const ov = { supplier_pn: mc.supplier_pn || undefined, ways: mc.number_of_pins ? Number(mc.number_of_pins) || undefined : undefined, leoni_pn: mc.leoni_pn || undefined };
      [mc.leoni_pn].concat(mc.aliases || []).filter(Boolean).forEach((k) => { if (!master.connector_overrides[up(k)]) master.connector_overrides[up(k)] = ov; });
    });
    master.legacy = { pin_rules: v1.pin_rules || {}, cdc_history: v1.cdc_history || [], global_edits: v1.global_edits || [], accessory_types: v1.accessory_types || [] };
    await saveMaster(master);
    const summary = {
      at: new Date().toISOString(), found: true,
      acc_rules: Object.keys(v1.acc_rules || {}).length, catalog: Object.keys(v1.catalog || {}).length,
      master_components: (v1.master_components || []).length, cdc_history: (v1.cdc_history || []).length
    };
    await kvSet("migration_v1", summary);
    await audit({ action: "MIGRATE_V1", detail: summary });
    return Object.assign({ migrated: true }, summary);
  }

  return { open, kvGet, kvSet, kvDelete, getMaster, saveMaster, emptyMaster, putBackup, getBackup, listBackups, hasBackup, audit, listAudit, migrateV1 };
});
