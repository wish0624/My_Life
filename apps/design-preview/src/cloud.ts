// The offline artifact always builds in device mode. A hosted session can never silently fall back to local records.
export const hosted = import.meta.env.MODE === 'cloud';
export type Doc = 'home' | 'wardrobe' | 'profile' | 'rollback';
export type Profile = { name: string; createdAt?: number };
export type Session = {
  owner: string; email: string; profile: Profile | null; revisions: Partial<Record<Doc, number>>; backupDate?: number;
};
export class SyncError extends Error {
  constructor(message: string, public status = 0) { super(message); }
}
let account = '';
const updates = new EventTarget();
let epoch = 0;
function expires() {
  epoch++;
  window.dispatchEvent(new Event('mylife:signed-out'));
}
export function bindOwner(owner: string) {
  if (account && owner !== account) {
    expires();
    throw new SyncError('当前账号已切换，请重新进入。', 401);
  }
  account = owner;
}
export function onSync(kind: Doc, callback: () => void) {
  updates.addEventListener(kind, callback);
  return () => updates.removeEventListener(kind, callback);
}
export function signal(kind: Doc) { updates.dispatchEvent(new Event(kind)); }

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const owner = account;
  const started = epoch;
  if (!hosted || (!owner && path !== '/session')) throw new SyncError('请先登录。', 401);
  let response;
  try {
    response = await fetch('/api' + path, {
      ...init, mode: 'same-origin', credentials: 'same-origin', cache: 'no-store', redirect: 'manual',
      signal: AbortSignal.timeout(25000),
      headers: { 'X-MyLife-Owner': owner, ...init?.headers },
    });
  } catch { throw new SyncError('无法连接同步服务，请检查网络后重试。'); }
  if (response.status === 401 || response.status === 403 || response.type === 'opaqueredirect' ||
      (response.ok && !response.headers.get('content-type')?.includes('application/json'))) {
    if (owner) expires();
    throw new SyncError('请重新登录已获邀请的账号。', 401);
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    if (response.status === 409) signal(path.split('/').at(-1) as Doc);
    throw new SyncError(result?.message || '同步异常，请重试。', response.status);
  }
  if (started !== epoch || (owner && owner !== account)) throw new SyncError('账号已切换。', 401);
  return result as T;
}

export const session = () => request<Session>('/session');
export const readDocument = <T>(kind: Doc) => request<{ revision: number; data: T | null; updated?: number }>('/documents/' + kind);
export const writeDocument = (kind: Exclude<Doc, 'rollback'>, revision: number, data: unknown, snapshot = false) =>
  request<{ revision: number; updated: number }>('/documents/' + kind, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision, data, snapshot }),
  });

export async function uploadImage(file: Blob | string) {
  if (typeof file === 'string' && file.startsWith('/api/images/')) return file;
  if (typeof file === 'string' && !file.startsWith('data:image/')) throw new Error('图片来源无效。');
  let image = typeof file === 'string' ? await (await fetch(file)).blob() : file;
  if (image.type === 'image/gif') {
    const { compressImage } = await import('./wardrobe/wardrobeDb');
    image = await compressImage(image, 1600);
  }
  const reply = await request<{ url: string }>('/images', { method: 'POST', body: image });
  return reply.url;
}

export function asDataUrl(file: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('无法读取照片。'));
    reader.readAsDataURL(file);
  });
}
