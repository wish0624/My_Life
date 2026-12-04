// 我的衣橱：本机数据层（IndexedDB）。衣物、形象、穿搭方案各一个仓库，图片以 Blob 保存在本机。
export type Category = 'top' | 'bottom' | 'dress' | 'outer' | 'shoes' | 'accessory';
export const categories: { id: Category; name: string }[] = [
  { id: 'top', name: '上装' }, { id: 'bottom', name: '下装' }, { id: 'dress', name: '连衣裙' },
  { id: 'outer', name: '外套' }, { id: 'shoes', name: '鞋履' }, { id: 'accessory', name: '配饰' },
];
export const seasons = ['春', '夏', '秋', '冬'] as const;
export const categoryName = (id: Category) => categories.find(c => c.id === id)?.name ?? '其他';

export type Garment = {
  id: string; name: string; category: Category; color: string; seasons: string[]; tags: string[]; note: string;
  favorite: boolean; image: Blob; thumb: Blob; createdAt: number; updatedAt: number; sample?: boolean;
};
export type Avatar = { id: string; name: string; image: Blob; thumb: Blob; createdAt: number; sample?: boolean };
export type Outfit = { id: string; name: string; avatarId?: string; garmentIds: string[]; createdAt: number; updatedAt: number };
export type Meta = { seeded?: boolean; currentAvatar?: string; draft?: string[] };
export type Snapshot = { garments: Garment[]; avatars: Avatar[]; outfits: Outfit[]; meta: Meta };
type StoreName = 'garments' | 'avatars' | 'outfits';

const DB = 'mylife-wardrobe';
let connection: Promise<IDBDatabase> | undefined;
function database() {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const name of ['garments', 'avatars', 'outfits']) db.createObjectStore(name, { keyPath: 'id' });
      db.createObjectStore('meta');
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); connection = undefined; };
      resolve(db);
    };
    request.onerror = () => { connection = undefined; reject(request.error); };
  });
  return connection;
}
const done = (tx: IDBTransaction) => new Promise<void>((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('无法保存到本机，请检查浏览器存储权限。'));
});
const all = <T,>(store: IDBObjectStore) => new Promise<T[]>((resolve, reject) => {
  const r = store.getAll(); r.onsuccess = () => resolve(r.result as T[]); r.onerror = () => reject(r.error);
});

async function seed(db: IDBDatabase) {
  // 首次打开时放入两张示例，用户可以随时删除或一键清除。
  const fetchBlob = async (url: string) => (await fetch(url)).blob();
  let jacket: Blob, portrait: Blob;
  try { [jacket, portrait] = await Promise.all([fetchBlob('/assets/jacket.webp'), fetchBlob('/assets/portrait.webp')]); }
  catch { return; }
  const now = Date.now();
  const tx = db.transaction(['garments', 'avatars', 'meta'], 'readwrite');
  tx.objectStore('garments').put({ id: 'sample-jacket', name: '赤陶色夹克', category: 'outer', color: '赤陶', seasons: ['春', '秋'], tags: ['通勤'],
    note: '示例衣物，可删除', favorite: false, image: jacket, thumb: jacket, createdAt: now, updatedAt: now, sample: true } satisfies Garment);
  tx.objectStore('avatars').put({ id: 'sample-avatar', name: '示例形象', image: portrait, thumb: portrait, createdAt: now, sample: true } satisfies Avatar);
  tx.objectStore('meta').put({ seeded: true, currentAvatar: 'sample-avatar', draft: [] } satisfies Meta, 'meta');
  await done(tx);
}

export async function readWardrobe(): Promise<Snapshot> {
  const db = await database();
  const metaOf = () => new Promise<Meta>((resolve, reject) => {
    const r = db.transaction('meta').objectStore('meta').get('meta'); r.onsuccess = () => resolve(r.result ?? {}); r.onerror = () => reject(r.error);
  });
  if (!(await metaOf()).seeded) await seed(db);
  const tx = db.transaction(['garments', 'avatars', 'outfits', 'meta']);
  const [garments, avatars, outfits, meta] = await Promise.all([
    all<Garment>(tx.objectStore('garments')), all<Avatar>(tx.objectStore('avatars')), all<Outfit>(tx.objectStore('outfits')),
    new Promise<Meta>(resolve => { const r = tx.objectStore('meta').get('meta'); r.onsuccess = () => resolve(r.result ?? {}); }),
  ]);
  garments.sort((a, b) => b.updatedAt - a.updatedAt);
  avatars.sort((a, b) => b.createdAt - a.createdAt);
  outfits.sort((a, b) => b.updatedAt - a.updatedAt);
  return { garments, avatars, outfits, meta };
}

const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('mylife-wardrobe') : null;
const listeners = new Set<() => void>();
export function onWardrobeChange(listener: () => void) {
  listeners.add(listener);
  const remote = () => listener();
  channel?.addEventListener('message', remote);
  return () => { listeners.delete(listener); channel?.removeEventListener('message', remote); };
}
function changed() { listeners.forEach(l => l()); channel?.postMessage('changed'); }

export async function put(store: StoreName, value: Garment | Avatar | Outfit) {
  const tx = (await database()).transaction(store, 'readwrite');
  tx.objectStore(store).put(value); await done(tx); changed();
}
export async function remove(store: StoreName, id: string) {
  const tx = (await database()).transaction(store, 'readwrite');
  tx.objectStore(store).delete(id);
  await done(tx); changed();
}
export async function updateMeta(edit: (meta: Meta) => void) {
  const tx = (await database()).transaction('meta', 'readwrite');
  const store = tx.objectStore('meta');
  const r = store.get('meta');
  r.onsuccess = () => { const meta: Meta = r.result ?? {}; edit(meta); store.put(meta, 'meta'); };
  await done(tx); changed();
}
export async function clearSamples() {
  const snap = await readWardrobe();
  const tx = (await database()).transaction(['garments', 'avatars', 'meta'], 'readwrite');
  snap.garments.filter(g => g.sample).forEach(g => tx.objectStore('garments').delete(g.id));
  snap.avatars.filter(a => a.sample).forEach(a => tx.objectStore('avatars').delete(a.id));
  const meta = { ...snap.meta, seeded: true, draft: (snap.meta.draft ?? []).filter(id => !id.startsWith('sample-')),
    currentAvatar: snap.meta.currentAvatar?.startsWith('sample-') ? undefined : snap.meta.currentAvatar };
  tx.objectStore('meta').put(meta, 'meta');
  await done(tx); changed();
}

export function searchGarments(garments: Garment[], query: string) {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return garments;
  return garments.filter(g => {
    const text = [g.name, categoryName(g.category), g.color, g.note, ...g.tags, ...g.seasons].join(' ').toLocaleLowerCase();
    return terms.every(t => text.includes(t));
  });
}

/** 前端压缩：长边缩到 max，输出 WebP（不支持时回退 JPEG）。 */
export async function compressImage(file: Blob, max: number, quality = .86): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('请选择图片文件。');
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw new Error('无法读取这张图片，请换一张试试。'); }
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const encode = (type: string) => new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, quality));
  const blob = (await encode('image/webp')) ?? (await encode('image/jpeg'));
  if (!blob) throw new Error('图片处理失败，请重试。');
  return blob;
}
export const newId = () => crypto.randomUUID();
