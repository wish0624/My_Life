import { useEffect, useRef, useState } from 'react';
import { Modal } from '../components';
import { allDrawers, homeName, readLegacyRoom, searchDrawers } from './inventory';
import type { Finish, Home, Item, Position, Room } from './inventory';

export function messageOf(error: unknown) {
  if (error instanceof DOMException && error.name === 'QuotaExceededError') return '本机存储空间不足，本次修改尚未保存。';
  return error instanceof Error ? error.message : '无法保存，请检查浏览器存储权限。';
}

type ItemEditorProps = {
  home: Home; origin: Position; item?: Item; close(): void;
  save(target: Position, item: Item): Promise<void>; remove(): Promise<void>;
};
export function ItemEditor({ home, origin, item, close, save, remove }: ItemEditorProps) {
  const [name, setName] = useState(item?.name ?? '');
  const [note, setNote] = useState(item?.note ?? '');
  const [photo, setPhoto] = useState(item?.photo ?? '');
  const [target, setTarget] = useState(JSON.stringify([origin.roomId, origin.drawerId]));
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [error, setError] = useState('');
  const job = useRef(0);
  useEffect(() => () => { job.current++; }, []);
  async function attach(file?: File) {
    if (!file) return;
    const current = ++job.current;
    const url = URL.createObjectURL(file);
    setBusy(true); setError('');
    try {
      const img = new Image(); img.src = url; await img.decode();
      if (current !== job.current) return;
      const size = Math.min(1, 640 / Math.max(img.width, img.height));
      const thumbnail = document.createElement('canvas');
      thumbnail.width = Math.max(1, Math.round(img.width * size));
      thumbnail.height = Math.max(1, Math.round(img.height * size));
      thumbnail.getContext('2d')!.drawImage(img, 0, 0, thumbnail.width, thumbnail.height);
      setPhoto(thumbnail.toDataURL('image/jpeg', .76));
    } catch { if (current === job.current) setError('无法读取照片，请选择其他图片。'); }
    finally { URL.revokeObjectURL(url); if (current === job.current) setBusy(false); }
  }
  async function submit() {
    if (!name.trim()) { setError('请输入物品名称。'); return; }
    const [roomId, drawerId] = JSON.parse(target) as [string, string];
    setBusy(true);
    try { await save({ roomId, drawerId }, { id: item?.id ?? crypto.randomUUID(), name: name.trim(), note: note.trim(), ...(photo ? { photo } : {}), updatedAt: Date.now() }); }
    catch (e) { setError(messageOf(e)); setBusy(false); }
  }
  return <Modal title={item ? '编辑物品' : '添加物品'} theme="dark" onClose={close}>
    <form className="storage-form hud-form" onSubmit={e => { e.preventDefault(); if (!busy) void submit(); }}>
      <label>物品名称<input autoComplete="off" required maxLength={60} value={name} onChange={e => setName(e.target.value)} /></label>
      <label>物品说明<textarea maxLength={400} rows={3} value={note} onChange={e => setNote(e.target.value)} placeholder="颜色、用途，或你会用来搜索的词" /></label>
      <label>存放位置<select value={target} onChange={e => setTarget(e.target.value)}>{allDrawers(home).map(d =>
        <option key={JSON.stringify([d.roomId, d.drawerId])} value={JSON.stringify([d.roomId, d.drawerId])}>{d.path}</option>)}</select></label>
      <label>物品照片（选填）<input type="file" accept="image/*" onChange={e => void attach(e.target.files?.[0])} /></label>
      {photo && <img className="storage-photo" src={photo} alt="物品照片预览" />}
      {error && <p role="alert">{error}</p>}
      <div className="hud-actions">
        {item && <button type="button" className="hud-btn hud-btn--danger storage-remove" disabled={busy} onClick={async () => {
          if (!confirmRemove) { setConfirmRemove(true); return; }
          setBusy(true); try { await remove(); } catch (e) { setError(messageOf(e)); setBusy(false); }
        }}>{confirmRemove ? '确认移出' : '移出清单'}</button>}
        <button type="button" className="hud-btn hud-btn--ghost" onClick={close}>取消</button><button type="submit" className="hud-btn hud-btn--primary" disabled={busy}>保存物品</button>
      </div>
    </form>
  </Modal>;
}

export function Overview({ home, close, locate }: { home: Home; close(): void; locate(at: Position, id?: string): void }) {
  const [filter, setFilter] = useState('');
  const groups = searchDrawers(home, filter);
  const total = allDrawers(home).reduce((n, d) => n + d.items.length, 0);
  return <Modal title="全屋物品总览" theme="dark" onClose={close}>
    <div className="storage-overview hud-form">
      <p className="storage-meta">{homeName} · {home.rooms.length} 个房间 · {total} 件物品</p>
      <input type="search" aria-label="筛选总览" placeholder="按物品、说明或位置筛选" value={filter} onChange={e => setFilter(e.target.value)} />
      {home.rooms.map(room => {
        const visible = groups.filter(d => d.roomId === room.id);
        if (!visible.length) return null;
        return <div key={room.id} className="storage-room-group"><h3>{room.name} › {room.cabinet.name}</h3>
          {visible.map(d => <div key={d.drawerId} className="storage-overview-group">
            <button className="storage-drawer-heading hud-row" onClick={() => locate(d)}>{d.name}<small>{d.items.length} 件</small></button>
            {d.items.map(item => <button key={item.id} className="storage-overview-item hud-row" onClick={() => locate(d, item.id)}>
              <span><b>{item.name}</b>{item.note && <small>{item.note}</small>}</span><span className="hud-chip hud-chip--signal">定位</span>
            </button>)}
          </div>)}</div>;
      })}
      {!groups.length && <p className="storage-empty">没有找到匹配的物品</p>}
    </div>
  </Modal>;
}

export type RoomSettings = { roomName: string; cabinetName: string; finish: Finish; count: number };
export function Settings({ room, close, save, importRoom }: {
  room: Room; close(): void; save(settings: RoomSettings): Promise<void>; importRoom(room: Room): Promise<void>;
}) {
  const [roomName, setRoomName] = useState(room.name);
  const [cabinetName, setCabinetName] = useState(room.cabinet.name);
  const [finish, setFinish] = useState(room.cabinet.finish);
  const [count, setCount] = useState(String(room.cabinet.drawers.length));
  const [incoming, setIncoming] = useState<Room | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const affected = room.cabinet.drawers.slice(Number(count)).reduce((n, d) => n + d.items.length, 0);
  async function run(action: () => Promise<void>) {
    setBusy(true); setError('');
    try { await action(); } catch (e) { setError(messageOf(e)); } finally { setBusy(false); }
  }
  return <Modal title="房间设置" theme="dark" onClose={close}>
    <form className="storage-form hud-form" onSubmit={e => {
      e.preventDefault();
      if (!roomName.trim() || !cabinetName.trim()) { setError('请填写房间和柜子名称。'); return; }
      void run(() => save({ roomName: roomName.trim(), cabinetName: cabinetName.trim(), finish, count: Number(count) }));
    }}>
      <label>房间名称<input required maxLength={24} value={roomName} onChange={e => setRoomName(e.target.value)} /></label>
      <label>柜子名称<input required maxLength={24} value={cabinetName} onChange={e => setCabinetName(e.target.value)} /></label>
      <div className="storage-fields"><label>柜体配色<select value={finish} onChange={e => setFinish(e.target.value as Finish)}>
        <option value="honey">蜂蜜木</option><option value="sage">鼠尾草绿</option><option value="cherry">樱桃木</option>
      </select></label><label>抽屉数量<input type="number" min="1" max="6" required value={count} onChange={e => setCount(e.target.value)} /></label></div>
      {Number(count) > 0 && affected > 0 && <p className="storage-meta">撤掉抽屉中的 {affected} 件物品会移到第 {count} 层。</p>}
      <div className="hud-actions"><button type="button" className="hud-btn hud-btn--ghost" onClick={close}>取消</button><button type="submit" className="hud-btn hud-btn--primary" disabled={busy}>保存设置</button></div>
    </form>
    <details className="storage-import hud-form"><summary>导入独立版记录</summary>
      <p>在原来记录物品的页面打开设置，选择「导出收纳记录」。</p>
      <input type="file" aria-label="选择独立版记录" accept=".json,application/json" disabled={busy} onChange={e => {
        const file = e.target.files?.[0]; setIncoming(null);
        if (file) void run(async () => setIncoming(await readLegacyRoom(file)));
      }} />
      {incoming && <div><p>{incoming.name} › {incoming.cabinet.name} · {incoming.cabinet.drawers.length} 层抽屉 · {incoming.cabinet.drawers.reduce((n, d) => n + d.items.length, 0)} 件物品</p>
        <button className="hud-btn hud-btn--primary hud-btn--sm" disabled={busy} onClick={() => void run(() => importRoom(incoming))}>导入到我的家</button></div>}
    </details>
    {error && <p role="alert">{error}</p>}
  </Modal>;
}
