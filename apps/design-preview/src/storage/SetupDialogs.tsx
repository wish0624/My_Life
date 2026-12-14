import { useState } from 'react';
import { Icon, Modal } from '../components';
import {
  contentCount, createFurniture, drawerName, finishOptions, furnitureEntryCount, furnitureKinds,
  roomEntryCount,
} from './inventory';
import type { Drawer, Finish, Furniture, FurnitureKind, Room } from './inventory';
import { ConfirmButton, PhotoInput, useAction } from './InventoryDialogs';
import { nextPin, STUDIO_W, STUDIO_D } from './layout';
import { hosted } from '../cloud';
import { readLegacyBackup } from './storageDatabase';
import { replaceLayers } from './operations';
import { STUDIO_RENDER } from './FurnitureGallery';

export type RoomSettings = {
  name: string; kind: '3d' | 'photo'; photo?: string;
  primary?: { name: string; finish: Finish; count: number };
  starter?: FurnitureKind;
};

export function RoomEditor({ room, canDelete, close, save, remove, importRoom, backups, trash }: {
  room?: Room; canDelete: boolean; close(): void; save(value: RoomSettings): Promise<void>;
  remove(): Promise<void>; importRoom(incoming: Room): Promise<void>; backups(): void; trash(): void;
}) {
  const primary = room?.furniture[0];
  const [name, setName] = useState(room?.name ?? '');
  const [kind, setKind] = useState(room?.kind ?? '3d');
  const [photo, setPhoto] = useState(room?.photo ?? '');
  const [starter, setStarter] = useState<FurnitureKind | ''>('sideboard');
  const [cabinetName, setCabinetName] = useState(primary?.name ?? '');
  const [finish, setFinish] = useState<Finish>(primary?.finish ?? 'oak');
  const [count, setCount] = useState(String(primary?.drawers.length ?? 1));
  const [incoming, setIncoming] = useState<Room | null>(null);
  const task = useAction();
  const { busy, run, error } = task;
  const removed = primary?.drawers.slice(Number(count)) ?? [];
  const affected = removed.reduce((n, d) => n + contentCount(d), 0);

  async function submit() {
    if (!name.trim()) throw new Error('请填写房间名称。');
    if (kind === 'photo' && !photo) throw new Error('请先选择一张房间实拍图。');
    if (primary && !cabinetName.trim()) throw new Error('请填写主家具名称。');
    await save({ name: name.trim(), kind, photo: photo || undefined, starter: starter || undefined,
      primary: primary ? { name: cabinetName.trim(), finish, count: Number(count) } : undefined });
  }

  return <Modal title={room ? '房间设置' : '新建房间'} theme="light" onClose={() => !busy && close()}>
    <form className="storage-form hud-form" onSubmit={e => { e.preventDefault(); void run(submit); }}>
      <label>房间名称<input required maxLength={40} placeholder="例如主卧、玄关或储物间" value={name} onChange={e => setName(e.target.value)} /></label>
      <div className="storage-room-type" role="group" aria-label="房间模式">
        <button type="button" aria-pressed={kind === '3d'} className={'room-type-card' + (kind === '3d' ? ' is-selected' : '')} onClick={() => setKind('3d')}>
          <Icon name="cube" size={20} /><b>3D 暖木空间</b><small>在房间里布置家具</small>
        </button>
        <button type="button" aria-pressed={kind === 'photo'} className={'room-type-card' + (kind === 'photo' ? ' is-selected' : '')} onClick={() => setKind('photo')}>
          <Icon name="camera" size={20} /><b>实景照片房间</b><small>在照片上标记位置</small>
        </button>
      </div>
      {(kind === 'photo' || photo) && <PhotoInput room value={photo} onChange={setPhoto} task={task} />}
      {kind === '3d' && photo && <small>保留原照片，切回实景时可继续使用。</small>}
      {room && kind !== room.kind && <small>两种模式共用家具和物品。切换后可在「布置」中调整位置。</small>}
      {!room && <label>初始家具<select aria-label="初始家具" value={starter} onChange={e => setStarter(e.target.value as FurnitureKind | '')}>
        <option value="">空房间</option>
        {furnitureKinds.map(k => <option value={k.kind} key={k.kind}>{k.label}</option>)}
      </select></label>}
      {primary && <>
        <label>主家具名称<input required maxLength={40} value={cabinetName} onChange={e => setCabinetName(e.target.value)} /></label>
        <div className="storage-fields">
          <label>主家具配色<select value={finish} onChange={e => setFinish(e.target.value as Finish)}>
            {finishOptions.map(opt => <option key={opt.id} value={opt.id}>{opt.label}</option>)}
          </select></label>
          <label>抽屉 / 隔层数<input type="number" min="1" max="6" required value={count} onChange={e => setCount(e.target.value)} /></label>
        </div>
        {Number(count) > 0 && !!removed.length && <p className="storage-meta">撤掉的隔层里有 {affected} 项物品，物品和子盒会移到第 {count} 层。</p>}
      </>}
      {error && <p role="alert">{error}</p>}
      <div className="hud-actions">
        {room && canDelete && <ConfirmButton label="删除房间" confirm="确认删除房间" busy={busy} onConfirm={() => void run(remove)}
          detail={'房间中的 ' + room.furniture.length + ' 件家具和 ' + roomEntryCount(room) + ' 项物品将一起进入回收站。'} />}
        <button type="button" className="hud-btn hud-btn--ghost" disabled={busy} onClick={close}>取消</button>
        <button type="submit" className="hud-btn hud-btn--primary" disabled={busy}>{room ? '保存设置' : '创建房间'}</button>
      </div>
    </form>
    {room && <>
      <div className="storage-management">
        <button type="button" className="hud-btn hud-btn--ghost" disabled={busy} onClick={backups}>备份与恢复</button>
        <button type="button" className="hud-btn hud-btn--ghost" disabled={busy} onClick={trash}>回收站</button>
      </div>
      <details className="storage-import storage-form hud-form"><summary>导入独立版记录</summary>
        <p>选择旧版收纳页面导出的 JSON 文件。导入后会新增一个房间。{hosted && '确认后，房间、物品和照片会上传到当前账号。'}</p>
        <label className="photo-picker"><span>独立版 JSON</span><span className="choose-photo">选择文件</span>
          <input type="file" aria-label="选择独立版记录" accept=".json,application/json" disabled={busy} onChange={e => {
            const file = e.target.files?.[0];
            e.target.value = ''; setIncoming(null);
            if (file) void run(async () => setIncoming(await readLegacyBackup(file)));
          }} /></label>
        {incoming && <div>
          <p>{incoming.name} › {incoming.furniture[0].name} · {incoming.furniture[0].drawers.length} 层 · {roomEntryCount(incoming)} 项</p>
          <button type="button" className="hud-btn hud-btn--primary" disabled={busy} onClick={() => void run(() => importRoom(incoming))}>导入到我的家</button>
        </div>}
      </details>
    </>}
  </Modal>;
}

type Layer = Pick<Drawer, 'id' | 'name'>;
export function FurnitureEditor({ room, furniture, precise, close, save, remove }: {
  room: Room; furniture?: Furniture; precise: boolean; close(): void; save(furniture: Furniture, automatic: boolean): Promise<void>; remove(): Promise<void>;
}) {
  const [model, setModel] = useState(() => furniture ?? createFurniture('sideboard', 4.2, 3.5, 0));
  const [name, setName] = useState(model.name);
  const [kind, setKind] = useState(model.kind);
  const [finish, setFinish] = useState(model.finish);
  const [layers, setLayers] = useState<Layer[]>(() => model.drawers.map((d, i) => ({ id: d.id, name: drawerName(model.drawers.length, i, d.name) })));
  const [count, setCount] = useState(String(layers.length));
  const [turn, setTurn] = useState(model.turn);
  const photo = room.kind === 'photo';
  const [x, setX] = useState(String(photo ? model.hx ?? 50 : model.x));
  const [z, setZ] = useState(String(photo ? model.hy ?? 55 : model.z));
  const [manual, setManual] = useState(!!furniture);
  const { busy, error, run } = useAction();
  const removed = model.drawers.filter(d => !layers.some(l => l.id === d.id));
  const affected = removed.reduce((n, layer) => n + contentCount(layer), 0);

  function updateCount(value: string) {
    setCount(value);
    const number = Number(value);
    if (number < 1 || number > 6 || !Number.isInteger(number)) return;
    const fresh = layers.slice(0, number);
    while (fresh.length < number) {
      const original = model.drawers.find(d => !fresh.some(l => d.id === l.id));
      fresh.push({ id: original?.id ?? crypto.randomUUID(), name: original?.name ?? '第 ' + (fresh.length + 1) + ' 层' });
    }
    setLayers(fresh);
  }
  function changeKind(next: FurnitureKind) {
    setKind(next);
    if (furniture) return;
    const fresh = createFurniture(next, model.x, model.z, room.furniture.filter(f => f.kind === next).length);
    setModel(fresh); setName(fresh.name); setFinish(fresh.finish);
    setLayers(fresh.drawers); setCount(String(fresh.drawers.length));
  }
  async function submit() {
    if (!name.trim()) throw new Error('请填写家具名称。');
    const next = structuredClone(model);
    Object.assign(next, { name: name.trim(), kind, finish, turn });
    if (photo) Object.assign(next, manual ? { hx: Number(x), hy: Number(z) } : nextPin(room.furniture));
    else if (manual) Object.assign(next, { x: Number(x), z: Number(z) });
    replaceLayers(next, layers);
    await save(next, !manual);
  }
  return <Modal title={furniture ? '编辑家具' : '添置家具'} theme="light" onClose={() => !busy && close()}>
    <form className="storage-form hud-form" onSubmit={e => { e.preventDefault(); void run(submit); }}>
      <div className="furniture-form-top">
        <img src={STUDIO_RENDER[kind]} alt="" />
        <div>
          <label>家具造型<select aria-label="家具造型" value={kind} onChange={e => changeKind(e.target.value as FurnitureKind)}>
            {furnitureKinds.map(k => <option key={k.kind} value={k.kind}>{k.label}</option>)}
          </select></label>
          <label>家具名称<input required maxLength={40} value={name} onChange={e => setName(e.target.value)} /></label>
        </div>
      </div>
      <div className="storage-swatch-field"><span>木质与配色</span>
        <div className="storage-swatches">
          {finishOptions.map(opt => <button key={opt.id} type="button" aria-pressed={finish === opt.id}
            className={'storage-swatch' + (finish === opt.id ? ' is-selected' : '')} onClick={() => setFinish(opt.id)}>
            <i style={{ background: opt.swatch }} aria-hidden="true" /><span>{opt.label}</span>
          </button>)}
        </div>
      </div>
      <div className="storage-fields">
        <label>隔层 / 抽屉数<input type="number" min="1" max="6" required value={count} onChange={e => updateCount(e.target.value)} /></label>
        {!photo && kind !== 'pegboard' && <label>朝向<select aria-label="朝向" value={turn} onChange={e => setTurn(Number(e.target.value))}>
          {[0, 1, 2, 3].map(i => <option key={i} value={i}>{i * 90}°</option>)}
        </select></label>}
      </div>
      <div className="layer-editor">
        {layers.map((l, i) => <div key={l.id}>
          <label><span>{i + 1}</span><input aria-label={'第 ' + (i + 1) + ' 层名称'} maxLength={40} value={l.name ?? ''} required
            onChange={e => setLayers(layers.map(row => row.id === l.id ? { ...row, name: e.target.value } : row))} /></label>
          <button type="button" className="hud-btn hud-btn--ghost hud-btn--icon" aria-label={'删除第 ' + (i + 1) + ' 层'}
            disabled={layers.length === 1} onClick={() => { setLayers(layers.filter(row => row.id !== l.id)); setCount(String(layers.length - 1)); }}>
            <Icon name="minus" size={16} />
          </button>
        </div>)}
        {layers.length < 6 && <button type="button" className="hud-btn hud-btn--ghost hud-btn--sm" onClick={() => updateCount(String(layers.length + 1))}>添加一层</button>}
      </div>
      {!!removed.length && <p className="storage-meta">移除层中的 {affected} 项物品与所有子盒将移到第 {layers.length} 层。</p>}
      <details className="precision-position" open={precise}>
        <summary>精确位置</summary>
        <div className="storage-fields">
          <label>{photo ? '水平位置 (%)' : '横向 X (m)'}<input type="number" required min={photo ? 3 : 0} max={photo ? 97 : STUDIO_W} step=".01"
            data-dialog-focus={precise || undefined} value={x} onChange={e => { setManual(true); setX(e.target.value); }} /></label>
          <label>{photo ? '垂直位置 (%)' : '纵深 Z (m)'}<input type="number" required min={photo ? 3 : 0} max={photo ? 97 : STUDIO_D} step=".01"
            value={z} onChange={e => { setManual(true); setZ(e.target.value); }} /></label>
        </div>
        <small>{photo ? '从照片左上角开始计算。' : kind === 'pegboard' ? '洞洞板会吸附到最近的墙面。' : '以家具中心为准，从房间左后角开始计算，边缘位置自动向内调整。'}</small>
      </details>
      {error && <p role="alert">{error}</p>}
      <div className="hud-actions">
        {furniture && <ConfirmButton label="删除家具" confirm="确认删除家具" busy={busy} onConfirm={() => void run(remove)}
          detail={'家具及其中的 ' + furnitureEntryCount(furniture) + ' 项物品将一起进入回收站。'} />}
        <button type="button" className="hud-btn hud-btn--ghost" onClick={close} disabled={busy}>取消</button>
        <button type="submit" className="hud-btn hud-btn--primary" disabled={busy}>保存家具</button>
      </div>
    </form>
  </Modal>;
}
