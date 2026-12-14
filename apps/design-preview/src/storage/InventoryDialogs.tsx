import { mediaUrl } from '../runtime';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Modal } from '../components';
import { asDataUrl, hosted } from '../cloud';
import { compressImage } from '../wardrobe/wardrobeDb';
import { allDrawers, contentCount, maxBoxDepth, maxQuantity } from './inventory';
import type { Home, Item, Position, SlotEntry, SubBox } from './inventory';
import { boxHeight, parseTags } from './operations';

export function messageOf(error: unknown) {
  if (error instanceof DOMException && error.name === 'QuotaExceededError') return '本机存储空间不足，本次修改尚未保存。';
  return error instanceof Error ? error.message : '未能保存，请检查存储权限后重试。';
}

export function useAction() {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (error) document.querySelector('dialog[open] [role="alert"]')?.scrollIntoView({ block: 'nearest' });
  }, [error]);
  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try { await action(); }
    catch (e) { setError(messageOf(e)); }
    finally { setBusy(false); lock.current = false; }
  }
  return { busy, run, error, setError };
}

export function targetOf(slot: Position): Position {
  return { roomId: slot.roomId, drawerId: slot.drawerId };
}

export function LocationPicker({ options, value, onChange, label }: {
  options: SlotEntry[]; value?: Position; onChange(value: Position): void; label: string;
}) {
  const selected = options.find(row => row.drawerId === value?.drawerId && row.roomId === value.roomId);
  return <label>{label}
    <select aria-label={label} required value={selected?.drawerId ?? ''} onChange={e => {
      const next = options.find(row => row.drawerId === e.target.value);
      if (next) onChange(targetOf(next));
    }}>
      {!selected && <option disabled value="">{options.length ? '请选择存放位置' : '请先添加家具'}</option>}
      {options.map(row => <option key={row.drawerId} value={row.drawerId}>{row.path}</option>)}
    </select>
    {selected && <small className="location-detail">{selected.path}</small>}
  </label>;
}

export function PhotoInput({ room, value, onChange, task }: {
  room?: boolean; value?: string; onChange(value: string): void; task: ReturnType<typeof useAction>;
}) {
  const name = room ? '房间实拍图' : '实物照片（选填，本机自动压缩）';
  return <>
    <label className="photo-picker"><span>{name}</span><span className="choose-photo">{value ? '更换照片' : '选择照片'}</span>
      <input type="file" aria-label={name} accept="image/*" disabled={task.busy} onChange={e => {
      const file = e.currentTarget.files?.[0];
      e.currentTarget.value = '';
      if (!file) return;
      void task.run(async () => {
        const blob = await compressImage(file, room ? 1920 : 960, .84);
        if (blob.size > 4 * 1024 * 1024) throw new Error('压缩后的图片仍超过 4 MB，请换张照片。');
        onChange(await asDataUrl(blob));
      });
    }} /></label>
    {value && <div className={'storage-photo-row' + (room ? ' is-room' : '')}>
      <img className={room ? 'storage-room-preview' : 'storage-photo'} src={mediaUrl(value)} alt={room ? '房间实拍预览' : '物品照片预览'} />
      <button type="button" className="hud-btn hud-btn--ghost hud-btn--sm" disabled={task.busy} onClick={() => onChange('')}>移除照片</button>
    </div>}
    {hosted && <small>保存时将压缩后的照片上传到当前账号。</small>}
  </>;
}

export function ConfirmButton({ label, confirm, detail, onConfirm, busy }: {
  label: string; confirm: string; detail?: ReactNode; onConfirm(): void; busy: boolean;
}) {
  const [asking, setAsking] = useState(false);
  return asking ? <div className="storage-confirm">
    {detail && <p>{detail}</p>}
    <button type="button" className="hud-btn hud-btn--ghost" disabled={busy} onClick={() => setAsking(false)}>保留</button>
    <button type="button" className="hud-btn hud-btn--danger" disabled={busy} onClick={onConfirm}>{confirm}</button>
  </div> : <button type="button" className="hud-btn hud-btn--danger storage-remove" disabled={busy} onClick={() => setAsking(true)}>{label}</button>;
}

export function ItemEditor({ home, origin, item, close, save, remove }: {
  home: Home; origin: Position; item?: Item; close(): void;
  save(target: Position, item: Item): Promise<void>; remove(): Promise<void>;
}) {
  const [name, setName] = useState(item?.name ?? '');
  const [note, setNote] = useState(item?.note ?? '');
  const [quantity, setQuantity] = useState(String(item?.quantity ?? 1));
  const [photo, setPhoto] = useState(item?.photo ?? '');
  const [target, setTarget] = useState(origin);
  const [tags, setTags] = useState(item?.tags?.join('，') ?? '');
  const [expiresOn, setExpiresOn] = useState(item?.expiresOn ?? '');
  const [remindOn, setRemindOn] = useState(item?.remindOn ?? '');
  const task = useAction();
  async function submit() {
    if (!name.trim()) throw new Error('请输入物品名称。');
    const qty = Number(quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > maxQuantity) throw new Error('数量应为 1 至 99999 之间的整数。');
    if (remindOn && expiresOn && remindOn > expiresOn) throw new Error('提醒日期不能晚于到期日期。');
    await save(target, {
      id: item?.id ?? crypto.randomUUID(), name: name.trim(), note: note.trim(), quantity: qty,
      sample: item?.sample && item.name === name.trim() && item.photo === (photo || undefined) ? true : undefined,
      tags: parseTags(tags), expiresOn: expiresOn || undefined, remindOn: remindOn || undefined, photo: photo || undefined,
    });
  }
  return <Modal title={item ? '编辑物品' : '放入物品'} theme="light" onClose={() => !task.busy && close()}>
    <form className="storage-form hud-form" onSubmit={e => { e.preventDefault(); void task.run(submit); }}>
      <div className="storage-fields-main">
        <label>物品名称<input autoComplete="off" required maxLength={100} placeholder="例如相机备用电池" value={name} onChange={e => setName(e.target.value)} /></label>
        <label className="storage-qty-field">数量<input required type="number" min="1" max={maxQuantity} value={quantity} onChange={e => setQuantity(e.target.value)} /></label>
      </div>
      <LocationPicker options={allDrawers(home)} label="存放位置（支持房间 › 家具 › 层 › 子盒）" value={target} onChange={setTarget} />
      <PhotoInput value={photo} onChange={setPhoto} task={task} />
      <label>标签<input maxLength={500} placeholder="通勤、数码、备用" value={tags} onChange={e => setTags(e.target.value)} /></label>
      <label>物品说明<textarea maxLength={4000} rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder="颜色、用途或搜索关键词" /></label>
      <div className="storage-fields">
        <label>到期日期<input type="date" value={expiresOn} onChange={e => setExpiresOn(e.target.value)} /></label>
        <label>提醒日期<input type="date" value={remindOn} onChange={e => setRemindOn(e.target.value)} /></label>
      </div>
      {(expiresOn || remindOn) && <small>清单会在到期前 7 天和提醒当天标记物品。提醒仅在应用内显示。</small>}
      {task.error && <p role="alert">{task.error}</p>}
      <div className="hud-actions">
        {item && <ConfirmButton label="移出清单" confirm="确认移出" detail="将移到回收站，可随时恢复。" busy={task.busy} onConfirm={() => void task.run(remove)} />}
        <button type="button" className="hud-btn hud-btn--ghost" disabled={task.busy} onClick={close}>取消</button>
        <button type="submit" className="hud-btn hud-btn--primary" disabled={task.busy}>{task.busy ? '正在处理…' : '保存物品'}</button>
      </div>
    </form>
  </Modal>;
}

export function BoxEditor({ home, parent, box, close, save, remove }: {
  home: Home; parent: Position; box?: SubBox; close(): void; save(target: Position, name: string): Promise<void>; remove(): Promise<void>;
}) {
  const [name, setName] = useState(box?.name ?? '');
  const [target, setTarget] = useState(parent);
  const { busy, error, run } = useAction();
  const height = box ? boxHeight(box) : 1;
  const options = allDrawers(home).filter(row => row.ancestors.length + height <= maxBoxDepth && (!box || !row.ancestors.includes(box.id)));
  return <Modal title={box ? '编辑收纳盒' : '新增子收纳盒'} theme="light" onClose={() => !busy && close()}>
    <form className="storage-form hud-form" onSubmit={e => {
      e.preventDefault();
      void run(() => save(target, name.trim()));
    }}>
      <label>子收纳盒名称<input required maxLength={40} placeholder="例如透明数码整理盒" value={name} onChange={e => setName(e.target.value)} /></label>
      <LocationPicker options={options} label="收纳盒位置" value={target} onChange={setTarget} />
      {box && <p className="storage-meta">更换位置时，里面的子盒与 {contentCount(box)} 项物品会一起搬移。</p>}
      {error && <p role="alert">{error}</p>}
      <div className="hud-actions">
        {box && <ConfirmButton label="删除收纳盒" confirm="确认删除收纳盒" detail="整个收纳盒及其内容都将进入回收站。" busy={busy} onConfirm={() => void run(remove)} />}
        <button type="button" className="hud-btn hud-btn--ghost" disabled={busy} onClick={close}>取消</button>
        <button type="submit" className="hud-btn hud-btn--primary" disabled={busy}>{box ? '保存收纳盒' : '添加子盒'}</button>
      </div>
    </form>
  </Modal>;
}
