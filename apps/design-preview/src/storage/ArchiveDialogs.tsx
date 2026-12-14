import { useEffect, useState } from 'react';
import { Modal } from '../components';
import { hosted } from '../cloud';
import { allDrawers, roomEntryCount } from './inventory';
import type { Home, Position, TrashEntry } from './inventory';
import { ConfirmButton, LocationPicker, useAction } from './InventoryDialogs';
import { trashLabel } from './operations';
import { exportHome, readBackup, rollbackPoint } from './storageDatabase';

const stamp = (value: number) => new Date(value).toLocaleString('zh-CN', { hour12: false });
function summary(home: Home) {
  return home.rooms.length + ' 个房间 · ' + home.rooms.reduce((n, r) => n + roomEntryCount(r), 0) + ' 项物品 · ' + home.trash.length + ' 条回收记录' + (home.floorPlan ? ' · 含户型图' : '');
}

export function BackupDialog({ home, close, replace }: {
  home: Home; close(): void; replace(home: Home, expected: number): Promise<void>;
}) {
  const [point, setPoint] = useState<Awaited<ReturnType<typeof rollbackPoint>>>();
  const [incoming, setIncoming] = useState<{ home: Home; name: string; expected: number }>();
  const { busy, run, error, setError } = useAction();
  useEffect(() => {
    let active = true;
    void rollbackPoint().then(data => { if (active) setPoint(data); }).catch(() => {
      if (active) setError('恢复点暂不可用，仍可导出当前备份。');
    });
    return () => { active = false; };
  }, [setError]);
  return <Modal title="备份与恢复" theme="light" onClose={() => !busy && close()}>
    <div className="hud-form storage-form">
      <p><b>{hosted ? '当前账号' : '当前浏览器'}</b><br />{summary(home)}</p>
      <p>备份包含已保存的户型、所有房间、物品、回收站和照片，不含衣橱或登录凭据。文件上限 128 MB，未加密，请妥善保管。</p>
      <button type="button" className="hud-btn hud-btn--primary" disabled={busy} onClick={() => void run(() => exportHome(home))}>导出收纳备份</button>
      <label className="photo-picker"><span>选择完整备份</span><span className="choose-photo">选择文件</span>
        <input type="file" aria-label="选择完整备份" disabled={busy} accept=".json,application/json" onChange={e => {
          const file = e.target.files?.[0];
          e.target.value = ''; setIncoming(undefined);
          if (file) void run(async () => setIncoming({ home: await readBackup(file), name: file.name, expected: home.revision }));
        }} /></label>
      {point && <button type="button" className="hud-btn" disabled={busy} onClick={() => {
        setError(''); setIncoming({ home: point.data, name: '恢复点 · ' + stamp(point.updated), expected: home.revision });
      }}>上次恢复前的记录 · {stamp(point.updated)}</button>}
      {incoming && <div className="backup-preview">
        <b>{incoming.name}</b>
        <p>{summary(incoming.home)}</p>
        <p>将替换{hosted ? '当前账号所有设备的收纳记录，并上传备份中的照片' : '此浏览器的收纳记录'}。{home.floorPlan && !incoming.home.floorPlan ? "备份不含户型，恢复后将清除当前户型。" : ""}系统会保留替换前的一个恢复点。</p>
        <div className="hud-actions">
          <button type="button" className="hud-btn hud-btn--ghost" disabled={busy} onClick={() => setIncoming(undefined)}>取消恢复</button>
          <button type="button" className="hud-btn hud-btn--danger" disabled={busy} onClick={() => void run(() => replace(incoming.home, incoming.expected))}>确认恢复备份</button>
        </div>
      </div>}
      {busy && <p role="status">正在处理备份与照片，请保持页面打开。</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  </Modal>;
}

export function RecycleDialog({ home, close, recover, purge }: {
  home: Home; close(): void; recover(entry: TrashEntry, target?: Position): Promise<void>; purge(entry: TrashEntry): Promise<void>;
}) {
  const { busy, run, error, setError } = useAction();
  const [selected, setSelected] = useState('');
  const [target, setTarget] = useState<Position>();
  const active = home.trash.find(t => t.id === selected);
  return <Modal title="回收站" theme="light" onClose={() => !busy && close()}>
    <div className="storage-form hud-form">
      {!home.trash.length && <p className="storage-empty">回收站是空的。</p>}
      {home.trash.map(entry => <div className="recycle-row" key={entry.id}>
        <button type="button" aria-expanded={active === entry} onClick={() => {
          setSelected(active === entry ? '' : entry.id); setTarget(undefined); setError('');
        }}>
          <b>{entry.value.name}</b><small>{trashLabel(entry)} · {stamp(entry.deletedAt)}</small>
          <small>{entry.path}</small>
        </button>
        {entry === active && <div className="recycle-details">
          {entry.kind === 'furniture' && <label>恢复到房间
            <select value={target?.roomId ?? ''} onChange={e => setTarget(e.target.value ? { roomId: e.target.value, drawerId: '' } : undefined)}>
              <option value="">原房间</option>{home.rooms.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </label>}
          {(entry.kind === 'box' || entry.kind === 'item') && <>
            <small>默认恢复至原位置。若上级已删除，可另选位置。</small>
            <LocationPicker label="其他恢复位置" options={allDrawers(home)} value={target} onChange={setTarget} />
          </>}
          {error && <p role="alert">{error}</p>}
          <div className="hud-actions">
            <ConfirmButton label="永久删除" confirm="确认永久删除" detail="这条回收记录及其内容将无法通过回收站恢复。" busy={busy} onConfirm={() => void run(() => purge(entry))} />
            <button type="button" className="hud-btn hud-btn--primary" disabled={busy} onClick={() => void run(() => recover(entry, target))}>恢复</button>
          </div>
        </div>}
      </div>)}
    </div>
  </Modal>;
}
