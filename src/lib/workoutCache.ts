import { emptySnapshot, type Snapshot } from '../utils/offline';

let database: Promise<IDBDatabase> | undefined;
function open() {
  if (!database) {
    database = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('barbell-workouts', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('accounts');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    database.catch(() => { database = undefined; });
  }
  return database;
}

// A read-modify-write transaction keeps the cached log and queue together,
// even if two tabs are saving changes to the same account.
export async function snapshot(owner: string, update?: (state: Snapshot) => Snapshot) {
  const db = await open();
  return new Promise<Snapshot>((resolve, reject) => {
    const tx = db.transaction('accounts', update ? 'readwrite' : 'readonly');
    const store = tx.objectStore('accounts');
    const read = store.get(owner);
    let next: Snapshot;
    read.onsuccess = () => {
      const current: Snapshot = read.result ?? emptySnapshot();
      try {
        next = update ? update(current) : current;
        if (next !== current) store.put(next, owner);
      } catch (error) {
        tx.abort();
        reject(error);
      }
    };
    tx.oncomplete = () => resolve(next);
    tx.onabort = () => reject(tx.error);
  });
}
