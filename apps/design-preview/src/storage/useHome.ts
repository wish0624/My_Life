import { useCallback, useEffect, useRef, useState } from 'react';
import { accessHome, onHomeChange } from './storageDatabase';
import type { Home } from './inventory';
import { messageOf } from './InventoryDialogs';

type Edit = (current: Home) => boolean | void;
type Revision = { before: Home; after: Home };
type History = { revision: number; past: Revision[]; future: Revision[] };
const resetHistory = (): History => ({ revision: -1, past: [], future: [] });
const conflict = '其他设备或标签页已经修改了记录，请查看最新内容后重试。';

export function useHome() {
  const [home, setHome] = useState<Home>();
  const [failure, setFailure] = useState('');
  const [status, setStatus] = useState('');
  const [history, setHistory] = useState(resetHistory);
  const seen = useRef(-1);
  const queue = useRef(Promise.resolve());
  const alive = useRef(false);
  const sync = useCallback(async (external = false) => {
    try {
      const latest = await accessHome();
      if (!alive.current || latest.revision < seen.current) return;
      if (latest.revision > seen.current) {
        if (external && seen.current >= 0) setStatus('已同步最新记录');
        seen.current = latest.revision;
        setHistory(resetHistory());
        setHome(latest);
      }
      setFailure('');
    } catch (e) {
      if (alive.current) setFailure(messageOf(e));
    }
  }, []);
  useEffect(() => {
    alive.current = true;
    const off = onHomeChange(() => void sync(true));
    void sync();
    return () => { alive.current = false; off(); };
  }, [sync]);

  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(''), 4800);
    return () => window.clearTimeout(timer);
  }, [status]);

  // Serialize rapid local taps. Across devices compare revisions on the server as well.
  function commit(edit: Edit, mode: 'edit' | 'layout' | 'restore' | 'undo' | 'redo' = 'edit') {
    const result = queue.current.then(async () => {
      let before: Home | undefined;
      let changed = false;
      const next = await accessHome(current => {
        if (mode === 'layout') {
          if (current.revision !== seen.current) throw new Error(conflict);
          before = structuredClone(current);
        }
        changed = edit(current) !== false;
        return changed;
      }, mode === 'restore');
      if (!alive.current || next.revision < seen.current) return next;
      seen.current = next.revision;
      setHome(next); setFailure('');
      if (changed) setHistory(h => {
        const entry = before && { before, after: next };
        if (entry) return { revision: next.revision, past: [...(h.revision === before!.revision ? h.past.slice(-19) : []), entry], future: [] };
        if (mode === 'undo') return { revision: next.revision, past: h.past.slice(0, -1), future: [...h.future, h.past.at(-1)!] };
        if (mode === 'redo') return { revision: next.revision, past: [...h.past, h.future.at(-1)!], future: h.future.slice(0, -1) };
        return resetHistory();
      });
      return next;
    });
    queue.current = result.then(() => {}, () => { void sync(true); });
    return result;
  }

  async function step(mode: 'undo' | 'redo') {
    const revision = (mode === 'undo' ? history.past : history.future).at(-1);
    if (!revision) return;
    try {
      await commit(current => {
        if (current.revision !== history.revision) throw new Error(conflict);
        const saved = mode === 'undo' ? revision.before : revision.after;
        current.rooms = structuredClone(saved.rooms);
        current.trash = structuredClone(saved.trash);
      }, mode);
      setStatus(mode === 'undo' ? '已撤回布置' : '已重做布置');
    } catch (e) { setStatus(messageOf(e)); }
  }

  return {
    home, failure, status, setStatus, sync, commit, step,
    canUndo: !!history.past.length, canRedo: !!history.future.length,
  };
}
