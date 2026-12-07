import { initialHome, normalizeHome } from './inventory';
import type { Home } from './inventory';

let connection: Promise<IDBDatabase> | undefined;
function database() {
  if (!connection) {
    connection = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('mylife-home-storage', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('homes');
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); connection = undefined; };
        resolve(db);
      };
      request.onerror = () => { connection = undefined; reject(request.error); };
    });
  }
  return connection;
}

// The read and edit share one transaction, including when two ML tabs save at once.
export async function accessHome(edit?: (home: Home) => boolean | void): Promise<Home> {
  const db = await database();
  return new Promise<Home>((resolve, reject) => {
    const tx = db.transaction('homes', edit ? 'readwrite' : 'readonly');
    const store = tx.objectStore('homes');
    const request = store.get('home');
    let result: Home;
    let cause: unknown;
    request.onsuccess = () => {
      try {
        result = normalizeHome(request.result ?? initialHome());
        if (result.version !== 1) throw new Error('请用新版 ML 打开这份收纳记录。');
        if (edit && edit(result) !== false) {
          result.revision++;
          store.put(result, 'home');
        }
      } catch (error) { cause = error; tx.abort(); }
    };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(cause || tx.error || new Error('无法保存记录，请检查浏览器存储权限。'));
  });
}
