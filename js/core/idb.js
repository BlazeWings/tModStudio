// idb.js — 极简 IndexedDB 封装（kv=项目自动保存 / assets=素材库）
(function () {
  const DB_NAME = 'taila_workshop';
  let dbPromise = null;

  function openDb() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 2);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains('kv')) req.result.createObjectStore('kv');
          if (!req.result.objectStoreNames.contains('assets')) {
            const s = req.result.createObjectStore('assets', { keyPath: 'id' });
            s.createIndex('category', 'category', { unique: false });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return dbPromise;
  }

  async function withStore(store, mode, fn) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const req = fn(t.objectStore(store));
      t.oncomplete = () => resolve(req && 'result' in req ? req.result : undefined);
      t.onerror = () => reject(t.error);
    });
  }

  window.IDB = {
    get(key) { return withStore('kv', 'readonly', s => s.get(key)); },
    set(key, val) { return withStore('kv', 'readwrite', s => s.put(val, key)); },
    del(key) { return withStore('kv', 'readwrite', s => s.delete(key)); },

    // ---- 素材库 CRUD ----
    assets: {
      async all() {
        const list = await withStore('assets', 'readonly', s => s.getAll());
        return (list || []).sort((a, b) => b.createdAt - a.createdAt);
      },
      put(asset) { return withStore('assets', 'readwrite', s => s.put(asset)); },
      remove(id) { return withStore('assets', 'readwrite', s => s.delete(id)); }
    }
  };
})();
