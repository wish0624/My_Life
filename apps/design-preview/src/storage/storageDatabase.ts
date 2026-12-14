import { homeKey, mediaUrl } from '../runtime';
import { asDataUrl, hosted, onSync, readDocument, uploadImage, writeDocument } from '../cloud';
import { emptyHome, initialHome, readLegacyRoom } from './inventory';
import type { Home } from './inventory';
import { parseHome, photoFields } from './validation';

let connection: Promise<IDBDatabase> | undefined;
function database() {
  if (!connection) {
    connection = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(homeKey, 1);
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

type Edit = (home: Home) => boolean | void;
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(homeKey) : null;

export function onHomeChange(listener: () => void) {
  channel?.addEventListener('message', listener);
  const off = onSync('home', listener);
  return () => { off(); channel?.removeEventListener('message', listener); };
}

// Read and edit in one IDB transaction, including when two tabs save at once.
async function deviceHome(edit?: Edit, snapshot = false): Promise<Home> {
  const db = await database();
  return new Promise<Home>((resolve, reject) => {
    const tx = db.transaction('homes', edit ? 'readwrite' : 'readonly');
    const store = tx.objectStore('homes');
    const request = store.get('home');
    let result: Home;
    let cause: unknown;
    request.onsuccess = () => {
      try {
        const current = request.result ?? initialHome();
        result = parseHome(current, 'device');
        if (edit && edit(result) !== false) {
          result.revision++;
          result = parseHome(result, 'device');
          if (snapshot) store.put({ data: current, updated: Date.now() }, 'rollback');
          store.put(result, 'home');
        }
      } catch (error) { cause = error; tx.abort(); }
    };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(cause || tx.error || new Error('无法保存记录，请检查浏览器存储权限。'));
  });
}

async function convertPhotos(home: Home, convert: (url: string) => Promise<string>) {
  const urls = new Map<string, string>();
  for (const field of photoFields(home)) {
    const value = field.photo!;
    if (!urls.has(value)) urls.set(value, await convert(value));
    field.photo = urls.get(value)!;
  }
}

async function remoteHome(edit?: Edit, snapshot = false) {
  const { revision, data } = await readDocument<Home>('home');
  const result = data ? parseHome(data, 'server') : emptyHome();
  if (result.revision !== revision) throw new Error('账号的收纳版本不一致，请刷新后重试。');
  if (edit && edit(result) !== false) {
    await convertPhotos(result, url => url.startsWith('data:image/') ? uploadImage(url) : Promise.resolve(url));
    // Keep the same normalized field order as a subsequent server read, including for new records.
    const normalized = parseHome(result, 'server');
    const saved = await writeDocument('home', revision, normalized, snapshot);
    normalized.revision = saved.revision;
    return normalized;
  }
  return result;
}

export async function accessHome(edit?: Edit, snapshot = false) {
  let changed = false;
  const apply = edit && ((current: Home) => (changed = edit(current) !== false));
  const data = await (hosted ? remoteHome : deviceHome)(apply, snapshot);
  if (changed) channel?.postMessage(data.revision);
  return data;
}

export async function rollbackPoint(): Promise<{ data: Home; updated: number } | null> {
  if (hosted) {
    const result = await readDocument<Home>('rollback');
    return result.data ? { data: parseHome(result.data, 'server'), updated: result.updated! } : null;
  }
  const db = await database();
  return new Promise((resolve, reject) => {
    const request = db.transaction('homes').objectStore('homes').get('rollback');
    request.onsuccess = () => {
      try { resolve(request.result ? { data: parseHome(request.result.data, 'device'), updated: request.result.updated } : null); }
      catch (e) { reject(e); }
    };
    request.onerror = () => reject(request.error);
  });
}

const backupLimit = 128 * 1024 * 1024;
async function checksum(home: Home) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(home)));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function exportHome(home: Home) {
  const data = structuredClone(home);
  // Export embedded pixels for bundled examples too. A backup must not depend on a server URL.
  await convertPhotos(data, async url => {
    if (url.startsWith('data:image/')) return url;
    const response = await fetch(mediaUrl(url), { credentials: 'same-origin', cache: 'no-store', redirect: 'error' });
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) throw new Error('照片读取不完整，未导出备份。');
    return asDataUrl(await response.blob());
  });
  const backup = JSON.stringify({ format: 'mylife-home', version: 2, exportedAt: Date.now(), checksum: await checksum(data), data });
  const file = new Blob([backup], { type: 'application/json' });
  if (file.size > backupLimit) throw new Error('完整备份超过 128 MB，请先整理照片或回收站再导出。');
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.download = 'MyLife-收纳箱-' + new Date().toISOString().slice(0, 10) + '.json';
  link.href = url; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export async function readBackup(file: File) {
  if (file.size > backupLimit) throw new Error('备份文件超过 128 MB，请选择较小的文件。');
  let payload;
  try { payload = JSON.parse(await file.text()); } catch { throw new Error('无法识别这份 JSON 备份。'); }
  if (payload?.format !== 'mylife-home' || payload.version !== 2 || !payload.data || !payload.checksum) {
    throw new Error('请选择从 MyLife 收纳箱导出的完整备份。');
  }
  if (await checksum(payload.data) !== payload.checksum) throw new Error('备份校验未通过，请检查文件是否完整。');
  return checkedPhotos(parseHome(payload.data, 'portable'));
}

export async function readLegacyBackup(file: File) {
  const room = await readLegacyRoom(file);
  const home = parseHome({ version: 2, revision: 0, rooms: [room], trash: [] }, 'portable');
  return (await checkedPhotos(home)).rooms[0];
}

async function checkedPhotos(home: Home) {
  await convertPhotos(home, async url => {
    if (!url.startsWith('data:')) return url;
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (!image.naturalWidth || image.naturalWidth * image.naturalHeight > 64000000) throw new Error();
    } catch { throw new Error('备份包含损坏的照片，原记录未变更。'); }
    return url;
  });
  return home;
}
