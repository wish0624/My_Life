import { useEffect, useState } from 'react';
import { onWardrobeChange, readWardrobe } from './wardrobeDb';
import type { Snapshot } from './wardrobeDb';

/** 订阅本机衣橱数据；本标签页或其他标签页保存后自动刷新。 */
export function useWardrobe() {
  const [data, setData] = useState<Snapshot | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    const load = () => readWardrobe().then(next => { if (live) { setData(next); setError(''); } })
      .catch(e => { if (live) setError(e instanceof Error ? e.message : '无法读取本机衣橱。'); });
    void load();
    const off = onWardrobeChange(() => void load());
    return () => { live = false; off(); };
  }, []);
  return { data, error };
}

const urls = new WeakMap<Blob, string>();
/** Blob → object URL，同一个 Blob 复用同一个地址（列表与详情共享缓存）。 */
export function blobUrl(blob: Blob) {
  let url = urls.get(blob);
  if (!url) { url = URL.createObjectURL(blob); urls.set(blob, url); }
  return url;
}
