// A tiny promise wrapper around IndexedDB, for data too big for localStorage.

const done = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

export function openDb(name, stores) {
  const ready = new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => stores.forEach((s) => req.result.createObjectStore(s));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  // Resolve writes when the transaction commits, not just when the request succeeds.
  const write = async (store, fn) => {
    const db = await ready;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite');
      fn(tx.objectStore(store));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  };
  const read = async (store) => (await ready).transaction(store).objectStore(store);

  return {
    get: async (store, key) => done((await read(store)).get(key)),
    all: async (store) => done((await read(store)).getAll()),
    keys: async (store) => done((await read(store)).getAllKeys()),
    put: (store, key, value) => write(store, (s) => s.put(value, key)),
    del: (store, key) => write(store, (s) => s.delete(key)),
    clear: (store) => write(store, (s) => s.clear()),
    /** Replace a store's whole contents in one transaction: it all lands or none does. */
    replaceAll: (store, entries) => write(store, (s) => { s.clear(); entries.forEach(([k, v]) => s.put(v, k)); }),
  };
}
