import { profileKey } from '../runtime';
import { readableName } from '../names';
import { useCallback, useEffect, useRef, useState } from 'react';
import { bindOwner, hosted, onSync, session, signal, SyncError, writeDocument } from '../cloud';
import type { Profile, Session } from '../cloud';

const key = profileKey;
export const signInPath = '/signin-with-chatgpt?return_to=/';
export const signOutPath = '/signout-with-chatgpt?return_to=/';

function readLocal(): Profile | null {
  if (hosted) return null;
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null');
    return value && typeof value.name === 'string' ? { name: readableName(value.name), createdAt: value.createdAt } : null;
  } catch { return null; }
}

export function useAccount() {
  const [profile, setProfile] = useState(readLocal);
  const [remote, setRemote] = useState<Session | null>(null);
  const [error, setError] = useState('');
  const [signedOut, setSignedOut] = useState(false);
  const previous = useRef<Session | null>(null);
  const pending = useRef(0);
  const refresh = useCallback(async () => {
    if (!hosted) { setProfile(readLocal()); return; }
    const stamp = ++pending.current;
    try {
      const next = await session();
      if (stamp !== pending.current) return;
      bindOwner(next.owner);
      const before = previous.current;
      previous.current = next;
      setRemote(next); setProfile(next.profile); setError(''); setSignedOut(false);
      if (before) {
        for (const kind of ['home', 'wardrobe'] as const) {
          if (before.revisions[kind] !== next.revisions[kind]) signal(kind);
        }
      }
    } catch (e) {
      if (stamp !== pending.current) return;
      if (e instanceof SyncError && e.status === 401) setSignedOut(true);
      setError(e instanceof Error ? e.message : '无法连接到账号服务。');
    }
  }, []);

  useEffect(() => {
    if (!hosted) {
      function changed(e: StorageEvent) {
        if (e.key === key || !e.key) setProfile(readLocal());
      }
      window.addEventListener('storage', changed);
      return () => window.removeEventListener('storage', changed);
    }
    const update = () => { if (document.visibilityState === 'visible') void refresh(); };
    function expired() {
      pending.current++;
      previous.current = null;
      setSignedOut(true); setRemote(null); setProfile(null);
      setError('登录状态已变更，请重新进入。');
    }
    const off = onSync('profile', update);
    const timer = window.setInterval(update, 12000);
    window.addEventListener('mylife:signed-out', expired);
    window.addEventListener('pageshow', update);
    window.addEventListener('online', update);
    document.addEventListener('visibilitychange', update);
    void refresh();
    return () => {
      pending.current++;
      window.clearInterval(timer); off();
      window.removeEventListener('mylife:signed-out', expired);
      window.removeEventListener('pageshow', update);
      window.removeEventListener('online', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [refresh]);

  const save = async (raw: string, expected = remote?.revisions.profile ?? 0) => {
    const name = readableName(raw);
    const next = { name, createdAt: profile?.createdAt ?? Date.now() };
    if (hosted) {
      if (!remote) throw new Error('请先登录。');
      const saved = await writeDocument('profile', expected, { name });
      pending.current++;
      const fresh = { ...remote, profile: next, revisions: { ...remote.revisions, profile: saved.revision } };
      previous.current = fresh;
      setRemote(fresh); setError('');
    } else {
      try { localStorage.setItem(key, JSON.stringify(next)); }
      catch { throw new Error('浏览器未允许保存，请开启本机存储后重试。'); }
    }
    setProfile(next);
  };
  function clearLocal() {
    if (hosted) return;
    try { localStorage.removeItem(key); setProfile(null); }
    catch { setError('无法清除本机称呼，请检查浏览器存储权限。'); }
  }
  return { profile, remote, signedOut, refresh, save, clearLocal, error };
}
export type Account = ReturnType<typeof useAccount>;
