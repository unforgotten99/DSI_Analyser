/* ==========================================================================
   DSI ANALYZER — Persistent Sample Photo Database (photo_db.js)
   Uses IndexedDB + HTML5 Canvas auto-compression (~50KB per photo)
   Matches photos across harnesses by Connector P/N + Accessory Configuration
   ========================================================================== */

const PHOTO_DB_NAME = "DSI_Analyzer_Photos_DB";
const PHOTO_STORE_NAME = "connector_photos";

function openPhotoDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(PHOTO_DB_NAME, 1);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(PHOTO_STORE_NAME)) {
        db.createObjectStore(PHOTO_STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function buildAccSignature(accs) {
  if (!accs || !accs.length) return "NO_ACCESSORIES";
  const parts = accs
    .map((a) => `${(a.accessory_type || "Other").toUpperCase()}:${(a.accessory_part_number || a.acc_supp_pn || a.description || "").trim().toUpperCase()}`)
    .sort();
  return [...new Set(parts)].join("|");
}

function buildAccReadableLabel(accs) {
  if (!accs || !accs.length) return "No Accessories";
  const parts = accs.map((a) => `${a.accessory_type || "Other"} (${a.accessory_part_number || a.acc_supp_pn || "-"})`);
  return [...new Set(parts)].join(", ");
}

function compressImageFile(file, maxWidth = 850, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let w = img.width;
        let h = img.height;
        if (w > maxWidth) {
          h = Math.round((h * maxWidth) / w);
          w = maxWidth;
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = () => reject(new Error("Invalid image file."));
      img.src = e.target.result;
    };
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.readAsDataURL(file);
  });
}

async function getAllSavedPhotos() {
  const idb = await openPhotoDB();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(PHOTO_STORE_NAME, "readonly");
    const store = tx.objectStore(PHOTO_STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function saveConnectorPhotoRecord(connector, accs, dataUrl, fileName) {
  const primaryKey = (connector.leoni_pn || connector.supplier_pn || connector.part_number || "UNKNOWN").trim().toUpperCase();
  const aliases = [connector.leoni_pn, connector.supplier_pn, connector.leoni_lib_ref, connector.part_number]
    .filter(Boolean).map((x) => x.trim().toUpperCase());
  const accSig = buildAccSignature(accs);
  const recordId = `${primaryKey}__${accSig}`;

  const record = {
    id: recordId,
    connector_key: primaryKey,
    aliases: [...new Set(aliases)],
    acc_sig: accSig,
    acc_label: buildAccReadableLabel(accs),
    data_url: dataUrl,
    file_name: fileName || "sample.jpg",
    uploaded_at: new Date().toISOString().slice(0, 19).replace("T", " ")
  };

  const idb = await openPhotoDB();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(PHOTO_STORE_NAME, "readwrite");
    tx.objectStore(PHOTO_STORE_NAME).put(record);
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error);
  });
}

async function deletePhotoRecord(photoId) {
  const idb = await openPhotoDB();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(PHOTO_STORE_NAME, "readwrite");
    tx.objectStore(PHOTO_STORE_NAME).delete(photoId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function clearAllPhotosDB() {
  const idb = await openPhotoDB();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(PHOTO_STORE_NAME, "readwrite");
    tx.objectStore(PHOTO_STORE_NAME).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function restorePhotosFromBackup(photoList) {
  if (!Array.isArray(photoList) || !photoList.length) return;
  const idb = await openPhotoDB();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(PHOTO_STORE_NAME, "readwrite");
    const store = tx.objectStore(PHOTO_STORE_NAME);
    photoList.forEach((p) => { if (p && p.id && p.data_url) store.put(p); });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function findBestPhotoFromList(connector, accs, allPhotos) {
  if (!connector || !allPhotos || !allPhotos.length) return null;
  const connKeys = [connector.leoni_pn, connector.supplier_pn, connector.leoni_lib_ref, connector.part_number]
    .filter(Boolean).map((x) => x.trim().toUpperCase());
  const accSig = buildAccSignature(accs);

  const sameConn = allPhotos.filter((p) => {
    const pKeys = [p.connector_key].concat(p.aliases || []).filter(Boolean).map((x) => x.trim().toUpperCase());
    return connKeys.some((k) => pKeys.includes(k));
  });
  if (!sameConn.length) return null;

  const exact = sameConn.find((p) => p.acc_sig === accSig);
  if (exact) return { matchType: "exact", photo: exact };
  return { matchType: "connector_only", photo: sameConn[0] };
}