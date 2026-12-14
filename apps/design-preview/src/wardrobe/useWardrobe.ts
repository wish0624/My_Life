import { useEffect, useState } from 'react';
import { onWardrobeChange, readWardrobe } from './wardrobeDb';
import type { Snapshot } from './wardrobeDb';

/** 订阅本机或当前账号的衣橱变更。 */
export function useWardrobe() {
  const [data, setData] = useState<Snapshot | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    let request = 0;
    const load = () => {
      const n = ++request;
      return readWardrobe().then(next => { if (live && n === request) { setData(next); setError(''); } })
      .catch(e => { if (live && n === request) setError(e instanceof Error ? e.message : '无法读取衣橱。'); });
    };
    void load();
    const off = onWardrobeChange(() => void load());
    return () => { live = false; off(); };
  }, []);
  return { data, error };
}

const urls = new WeakMap<Blob, string>();
/** Blob → object URL，同一个 Blob 复用同一个地址（列表与详情共享缓存）。 */
const release = typeof FinalizationRegistry === 'function'
  ? new FinalizationRegistry<string>(url => URL.revokeObjectURL(url)) : null;
export function blobUrl(blob: Blob | string) {
  if (typeof blob === 'string') return blob;
  let url = urls.get(blob);
  if (!url) { url = URL.createObjectURL(blob); urls.set(blob, url); release?.register(blob, url); }
  return url;
}
