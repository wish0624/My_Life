import { useEffect, useRef, useState } from 'react';
import { Icon, Modal } from '../components';
import {
  allDrawers,
  finishOptions,
  furnitureKinds,
  furnitureOf,
  homeName,
  readLegacyRoom,
  searchDrawers,
} from './inventory';
import type { Finish, Furniture, FurnitureKind, Home, Item, Position, Room } from './inventory';

export function messageOf(error: unknown) {
  if (error instanceof DOMException && error.name === 'QuotaExceededError') return '本机存储空间不足，本次修改尚未保存。';
  return error instanceof Error ? error.message : '无法保存，请检查浏览器存储权限。';
}

async function compressImage(file: File, maxEdge: number, quality = 0.78): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}

type ItemEditorProps = {
  home: Home;
  origin: Position;
  item?: Item;
  close(): void;
  save(target: Position, item: Item): Promise<void>;
  remove(): Promise<void>;
};

export function ItemEditor({ home, origin, item, close, save, remove }: ItemEditorProps) {
  const [name, setName] = useState(item?.name ?? '');
  const [note, setNote] = useState(item?.note ?? '');
  const [quantity, setQuantity] = useState(String(item?.quantity ?? 1));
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
    setBusy(true);
    setError('');
    try {
      const dataUrl = await compressImage(file, 640, 0.76);
      if (current === job.current) setPhoto(dataUrl);
    } catch {
      if (current === job.current) setError('无法读取照片，请选择其他图片。');
    } finally {
      if (current === job.current) setBusy(false);
    }
  }

  async function submit() {
    if (!name.trim()) { setError('请输入物品名称。'); return; }
    const qty = Math.max(1, Math.min(999, Math.round(Number(quantity) || 1)));
    const [roomId, drawerId] = JSON.parse(target) as [string, string];
    setBusy(true);
    try {
      await save(
        { roomId, drawerId },
        {
          id: item?.id ?? crypto.randomUUID(),
          name: name.trim(),
          note: note.trim(),
          quantity: qty,
          ...(photo ? { photo } : {}),
          updatedAt: Date.now(),
        }
      );
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  }

  return <Modal title={item ? '编辑物品' : '放入物品'} theme="light" onClose={close}>
    <form className="storage-form hud-form" onSubmit={e => { e.preventDefault(); if (!busy) void submit(); }}>
      <div className="storage-fields-main">
        <label>物品名称<input autoComplete="off" required maxLength={60} placeholder="例如：备用钥匙、Type-C 线" value={name} onChange={e => setName(e.target.value)} /></label>
        <label className="storage-qty-field">数量<input type="number" min="1" max="999" value={quantity} onChange={e => setQuantity(e.target.value)} /></label>
      </div>
      <label>物品说明<textarea maxLength={400} rows={3} value={note} onChange={e => setNote(e.target.value)} placeholder="颜色、用途，或以后会用来搜索的关键词" /></label>
      <label>存放位置（支持房间 › 家具 › 层 › 子盒）
        <select value={target} onChange={e => setTarget(e.target.value)}>
          {allDrawers(home).map(d => (
            <option key={JSON.stringify([d.roomId, d.drawerId])} value={JSON.stringify([d.roomId, d.drawerId])}>{d.path}</option>
          ))}
        </select>
      </label>
      <label>实物照片（选填，本机自动压缩）<input type="file" accept="image/*" onChange={e => void attach(e.target.files?.[0])} /></label>
      {photo && <div className="storage-photo-row">
        <img className="storage-photo" src={photo} alt="物品照片预览" />
        <button type="button" className="hud-btn hud-btn--ghost hud-btn--sm" onClick={() => setPhoto('')}>移除照片</button>
      </div>}
      {error && <p role="alert">{error}</p>}
      <div className="hud-actions">
        {item && <button type="button" className="hud-btn hud-btn--danger storage-remove" disabled={busy} onClick={async () => {
          if (!confirmRemove) { setConfirmRemove(true); return; }
          setBusy(true);
          try { await remove(); } catch (e) { setError(messageOf(e)); setBusy(false); }
        }}>{confirmRemove ? '确认移出' : '移出清单'}</button>}
        <button type="button" className="hud-btn hud-btn--ghost" onClick={close}>取消</button>
        <button type="submit" className="hud-btn hud-btn--primary" disabled={busy}>保存物品</button>
      </div>
    </form>
  </Modal>;
}

export function Overview({ home, close, locate }: { home: Home; close(): void; locate(at: Position, id?: string): void }) {
  const [filter, setFilter] = useState('');
  const groups = searchDrawers(home, filter);
  const total = allDrawers(home).reduce((n, d) => n + d.items.length, 0);
  const furnitureCount = home.rooms.reduce((n, r) => n + furnitureOf(r).length, 0);

  return <Modal title="全屋物品清单" theme="light" wide onClose={close}>
    <div className="storage-overview hud-form">
      <p className="storage-meta">{homeName} · {home.rooms.length} 个房间 · {furnitureCount} 件家具 · {total} 项记录</p>
      <input type="search" aria-label="筛选全屋清单" placeholder="按物品名称、备注、子盒或房间筛选" value={filter} onChange={e => setFilter(e.target.value)} />
      {home.rooms.map(room => {
        const visible = groups.filter(d => d.roomId === room.id && (!filter.trim() || d.items.length > 0));
        if (!visible.length) return null;
        return <div key={room.id} className="storage-room-group">
          <h3>{room.name}</h3>
          {visible.map(d => {
            if (!d.items.length && filter.trim()) return null;
            return <div key={d.drawerId} className="storage-overview-group">
              <button type="button" className="storage-drawer-heading hud-row" onClick={() => locate({ roomId: d.roomId, drawerId: d.drawerId })}>
                <span>{d.furnitureName} › {d.name}</span>
                <small>{d.items.length} 项</small>
              </button>
              {d.items.map(item => <button type="button" key={item.id} className="storage-overview-item hud-row" onClick={() => locate({ roomId: d.roomId, drawerId: d.drawerId }, item.id)}>
                <span><b>{item.name}{(item.quantity ?? 1) > 1 ? ` ×${item.quantity}` : ''}</b>{item.note && <small>{item.note}</small>}</span>
                <span className="hud-chip hud-chip--signal">定位</span>
              </button>)}
            </div>;
          })}
        </div>;
      })}
      {!groups.length && <p className="storage-empty">没有找到匹配的物品</p>}
    </div>
  </Modal>;
}

export function FurnitureEditor({
  furniture,
  canDelete,
  close,
  save,
  remove,
}: {
  furniture: Furniture;
  canDelete: boolean;
  close(): void;
  save(patch: { name: string; kind: FurnitureKind; finish: Finish; count: number }): Promise<void>;
  remove(): Promise<void>;
}) {
  const [name, setName] = useState(furniture.name);
  const [kind, setKind] = useState<FurnitureKind>(furniture.kind);
  const [finish, setFinish] = useState<Finish>(furniture.finish === 'honey' ? 'oak' : furniture.finish === 'cherry' ? 'walnut' : furniture.finish);
  const [count, setCount] = useState(String(furniture.drawers.length));
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [error, setError] = useState('');

  const affected = furniture.drawers.slice(Number(count)).reduce((n, d) => n + d.items.length + (d.boxes ?? []).reduce((s, b) => s + b.items.length, 0), 0);

  async function submit() {
    if (!name.trim()) { setError('请填写家具名称。'); return; }
    setBusy(true);
    setError('');
    try {
      await save({ name: name.trim(), kind, finish, count: Math.max(1, Math.min(6, Number(count) || 1)) });
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  }

  return <Modal title="编辑家具" theme="light" onClose={close}>
    <form className="storage-form hud-form" onSubmit={e => { e.preventDefault(); if (!busy) void submit(); }}>
      <label>家具名称<input required maxLength={24} value={name} onChange={e => setName(e.target.value)} /></label>
      <div className="storage-fields">
        <label>家具造型
          <select value={kind} onChange={e => setKind(e.target.value as FurnitureKind)}>
            {furnitureKinds.map(k => <option key={k.kind} value={k.kind}>{k.label}</option>)}
          </select>
        </label>
        <label>隔层 / 抽屉数<input type="number" min="1" max="6" required value={count} onChange={e => setCount(e.target.value)} /></label>
      </div>
      <div className="storage-swatch-field">
        <span>木质与配色</span>
        <div className="storage-swatches">
          {finishOptions.map(opt => <button
            key={opt.id}
            type="button"
            className={'storage-swatch' + (finish === opt.id ? ' is-selected' : '')}
            onClick={() => setFinish(opt.id)}
          >
            <i style={{ background: opt.swatch }} aria-hidden="true" />
            <span>{opt.label}</span>
          </button>)}
        </div>
      </div>
      {Number(count) > 0 && affected > 0 && <p className="storage-meta">撤掉隔层里的 {affected} 项记录与子盒会自动并入第 {count} 层。</p>}
      {error && <p role="alert">{error}</p>}
      <div className="hud-actions">
        {canDelete && <button type="button" className="hud-btn hud-btn--danger storage-remove" disabled={busy} onClick={async () => {
          if (!confirmDel) { setConfirmDel(true); return; }
          setBusy(true);
          try { await remove(); } catch (e) { setError(messageOf(e)); setBusy(false); }
        }}>{confirmDel ? '确认删除家具' : '删除家具'}</button>}
        <button type="button" className="hud-btn hud-btn--ghost" onClick={close}>取消</button>
        <button type="submit" className="hud-btn hud-btn--primary" disabled={busy}>保存家具</button>
      </div>
    </form>
  </Modal>;
}

export function NewRoomDialog({
  close,
  create,
}: {
  close(): void;
  create(opts: { name: string; kind: '3d' | 'photo'; photo?: string }): Promise<void>;
}) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<'3d' | 'photo'>('3d');
  const [photo, setPhoto] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function onPick(file?: File) {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      setPhoto(await compressImage(file, 1400, 0.82));
    } catch {
      setError('无法读取照片，请更换一张图片。');
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!name.trim()) { setError('请填写房间名称。'); return; }
    if (kind === 'photo' && !photo) { setError('请先上传一张房间实拍图。'); return; }
    setBusy(true);
    try {
      await create({ name: name.trim(), kind, photo: kind === 'photo' ? photo : undefined });
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  }

  return <Modal title="新建房间" theme="light" onClose={close}>
    <form className="storage-form hud-form" onSubmit={e => { e.preventDefault(); if (!busy) void submit(); }}>
      <label>房间名称<input required maxLength={24} placeholder="例如：主卧、玄关、阳台的储物角" value={name} onChange={e => setName(e.target.value)} /></label>
      <div className="storage-room-type" role="radiogroup" aria-label="房间模式">
        <button type="button" className={'room-type-card' + (kind === '3d' ? ' is-selected' : '')} onClick={() => setKind('3d')}>
          <Icon name="cube" size={20} />
          <b>精致 3D 暖木空间</b>
          <small>免拍照，直接自由摆放多件 3D 收纳家具</small>
        </button>
        <button type="button" className={'room-type-card' + (kind === 'photo' ? ' is-selected' : '')} onClick={() => setKind('photo')}>
          <Icon name="camera" size={20} />
          <b>实景照片房间</b>
          <small>上传自家房间照片，点击标注光点即可收纳</small>
        </button>
      </div>
      {kind === 'photo' && <>
        <label>房间实拍图（仅本机压缩保存）<input type="file" accept="image/*" onChange={e => void onPick(e.target.files?.[0])} /></label>
        {photo && <img className="storage-room-preview" src={photo} alt="房间实拍预览" />}
      </>}
      {error && <p role="alert">{error}</p>}
      <div className="hud-actions">
        <button type="button" className="hud-btn hud-btn--ghost" onClick={close}>取消</button>
        <button type="submit" className="hud-btn hud-btn--primary" disabled={busy}>创建房间</button>
      </div>
    </form>
  </Modal>;
}

export function SubBoxDialog({
  layerLabel,
  close,
  create,
}: {
  layerLabel: string;
  close(): void;
  create(name: string): Promise<void>;
}) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    if (!name.trim()) { setError('请输入子收纳盒名称。'); return; }
    setBusy(true);
    try { await create(name.trim()); } catch (e) { setError(messageOf(e)); setBusy(false); }
  }

  return <Modal title="新增子收纳盒（盒中套盒）" theme="light" onClose={close}>
    <form className="storage-form hud-form" onSubmit={e => { e.preventDefault(); if (!busy) void submit(); }}>
      <p className="storage-meta">将放入「{layerLabel}」内部，适合把零碎线材、证件或药盒二次归类。</p>
      <label>子收纳盒名称<input required maxLength={28} placeholder="例如：透明数码整理盒、电池拉链袋" value={name} onChange={e => setName(e.target.value)} /></label>
      {error && <p role="alert">{error}</p>}
      <div className="hud-actions">
        <button type="button" className="hud-btn hud-btn--ghost" onClick={close}>取消</button>
        <button type="submit" className="hud-btn hud-btn--primary" disabled={busy}>添加子盒</button>
      </div>
    </form>
  </Modal>;
}

export type RoomSettings = { roomName: string; cabinetName: string; finish: Finish; count: number };

export function Settings({
  room,
  canDeleteRoom,
  close,
  save,
  deleteRoom,
  importRoom,
}: {
  room: Room;
  canDeleteRoom: boolean;
  close(): void;
  save(settings: RoomSettings): Promise<void>;
  deleteRoom(): Promise<void>;
  importRoom(room: Room): Promise<void>;
}) {
  const primary = furnitureOf(room)[0];
  const [roomName, setRoomName] = useState(room.name);
  const [cabinetName, setCabinetName] = useState(primary?.name ?? room.cabinet.name);
  const [finish, setFinish] = useState<Finish>(primary?.finish === 'honey' ? 'oak' : primary?.finish === 'cherry' ? 'walnut' : (primary?.finish ?? 'oak'));
  const [count, setCount] = useState(String(primary?.drawers.length ?? room.cabinet.drawers.length));
  const [incoming, setIncoming] = useState<Room | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const drawers = primary?.drawers ?? room.cabinet.drawers;
  const affected = drawers.slice(Number(count)).reduce((n, d) => n + d.items.length, 0);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try { await action(); } catch (e) { setError(messageOf(e)); } finally { setBusy(false); }
  }

  return <Modal title="房间设置" theme="light" onClose={close}>
    <form className="storage-form hud-form" onSubmit={e => {
      e.preventDefault();
      if (!roomName.trim() || !cabinetName.trim()) { setError('请填写房间和主家具名称。'); return; }
      void run(() => save({ roomName: roomName.trim(), cabinetName: cabinetName.trim(), finish, count: Number(count) }));
    }}>
      <label>房间名称<input required maxLength={24} value={roomName} onChange={e => setRoomName(e.target.value)} /></label>
      <label>主家具名称<input required maxLength={24} value={cabinetName} onChange={e => setCabinetName(e.target.value)} /></label>
      <div className="storage-fields">
        <label>主家具配色<select value={finish} onChange={e => setFinish(e.target.value as Finish)}>
          {finishOptions.map(opt => <option key={opt.id} value={opt.id}>{opt.label}</option>)}
        </select></label>
        <label>抽屉 / 隔层数<input type="number" min="1" max="6" required value={count} onChange={e => setCount(e.target.value)} /></label>
      </div>
      {Number(count) > 0 && affected > 0 && <p className="storage-meta">撤掉抽屉中的 {affected} 件物品会移到第 {count} 层。</p>}
      <div className="hud-actions">
        {canDeleteRoom && <button type="button" className="hud-btn hud-btn--danger storage-remove" disabled={busy} onClick={() => {
          if (!confirmDel) { setConfirmDel(true); return; }
          void run(deleteRoom);
        }}>{confirmDel ? '确认删除房间' : '删除房间'}</button>}
        <button type="button" className="hud-btn hud-btn--ghost" onClick={close}>取消</button>
        <button type="submit" className="hud-btn hud-btn--primary" disabled={busy}>保存设置</button>
      </div>
    </form>
    <details className="storage-import hud-form"><summary>导入独立版记录</summary>
      <p>在旧版收纳页面打开设置，选择「导出收纳记录」，即可无缝迁移到当前多房间空间。</p>
      <input type="file" aria-label="选择独立版记录" accept=".json,application/json" disabled={busy} onChange={e => {
        const file = e.target.files?.[0];
        setIncoming(null);
        if (file) void run(async () => setIncoming(await readLegacyRoom(file)));
      }} />
      {incoming && <div>
        <p>{incoming.name} › {incoming.cabinet.name} · {incoming.cabinet.drawers.length} 层抽屉 · {incoming.cabinet.drawers.reduce((n, d) => n + d.items.length, 0)} 件物品</p>
        <button type="button" className="hud-btn hud-btn--primary hud-btn--sm" disabled={busy} onClick={() => void run(() => importRoom(incoming))}>导入到我的家</button>
      </div>}
    </details>
    {error && <p role="alert">{error}</p>}
  </Modal>;
}
