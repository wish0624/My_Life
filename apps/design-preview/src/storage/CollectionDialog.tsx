import { mediaUrl } from '../runtime';
import { useState } from 'react';
import { Modal } from '../components';
import { allDrawers, searchDrawers } from './inventory';
import type { Home, Position } from './inventory';
import { ConfirmButton, LocationPicker, useAction } from './InventoryDialogs';
import { dateKey, notice, parseTags } from './operations';
import type { BulkAction, Selection } from './operations';

type Props = {
  home: Home; dueOnly?: boolean; close(): void; locate(position: Position, id?: string): void;
  apply(selected: Selection[], action: BulkAction): Promise<void>;
};

export function CollectionDialog({ home, dueOnly, close, locate, apply }: Props) {
  const [query, setQuery] = useState('');
  const [room, setRoom] = useState('');
  const [furniture, setFurniture] = useState('');
  const [tag, setTag] = useState('');
  const [filter, setFilter] = useState(dueOnly ? 'due' : '');
  const [batch, setBatch] = useState(false);
  const [selected, setSelected] = useState<Selection[]>([]);
  const [target, setTarget] = useState<Position>();
  const [tags, setTags] = useState('');
  const [action, setAction] = useState<BulkAction['kind']>('move');
  const { busy, run, error, setError } = useAction();
  const slots = allDrawers(home);
  const allItems = slots.flatMap(s => s.items);
  const allTags = [...new Set(allItems.flatMap(i => i.tags ?? []))].sort();
  const today = dateKey(), soon = dateKey(7);
  const groups = searchDrawers(home, query).filter(s => (!room || room === s.roomId) && (!furniture || furniture === s.furnitureId))
    .map(s => ({ ...s, items: s.items.filter(item => {
      if (tag && !item.tags?.includes(tag)) return false;
      switch (filter) {
        case 'due': return !!notice(item, today, soon);
        case 'expired': return notice(item, today, soon) === '已过期';
        case 'soon': return !!item.expiresOn && item.expiresOn >= today && item.expiresOn <= soon;
        case 'reminder': return !!item.remindOn && item.remindOn <= today;
        case 'photos': return !!item.photo;
        case 'noPhoto': return !item.photo;
        default: return true;
      }
    }) })).filter(s => s.items.length > 0);
  const rows = groups.flatMap(s => s.items.map(item => ({ item, drawerId: s.drawerId })));
  const checked = new Set(selected.map(s => s.item.id));
  const total = rows.reduce((n, row) => n + (row.item.quantity ?? 1), 0);
  const allChecked = !!rows.length && rows.every(row => checked.has(row.item.id));
  const options = home.rooms.filter(r => !room || r.id === room).flatMap(r => r.furniture.map(f => ({ id: f.id, name: r.name + ' › ' + f.name })));

  async function execute() {
    if (!selected.length) throw new Error('请先勾选物品。');
    if (action === 'move') {
      if (!target) throw new Error('请选择搬移目标。');
      await apply(selected, { kind: 'move', target });
    } else if (action === 'tag') {
      const list = parseTags(tags);
      if (!list.length) throw new Error('请填写要添加的标签。');
      await apply(selected, { kind: 'tag', tags: list });
    } else if (action === 'dismiss') {
      const reminders = selected.filter(row => row.item.remindOn);
      if (!reminders.length) throw new Error('所选物品没有设置提醒。');
      await apply(reminders, { kind: 'dismiss' });
    } else await apply(selected, { kind: 'delete' });
  }

  return <Modal title="全屋物品清单" theme="light" wide onClose={() => !busy && close()}>
    <div className="storage-overview hud-form">
      <div className="inventory-filters">
        <input type="search" aria-label="筛选全屋清单" placeholder="搜索物品、标签、备注或位置" value={query} onChange={e => setQuery(e.target.value)} />
        <select aria-label="筛选房间" value={room} onChange={e => { setRoom(e.target.value); setFurniture(''); }}>
          <option value="">所有房间</option>
          {home.rooms.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <select aria-label="筛选家具" value={furniture} onChange={e => setFurniture(e.target.value)}>
          <option value="">全部家具</option>
          {options.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
        <select aria-label="筛选标签" value={tag} onChange={e => setTag(e.target.value)}>
          <option value="">全部标签</option>
          {allTags.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
        <select aria-label="筛选状态" value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="">所有状态</option><option value="due">需留意</option><option value="expired">已过期</option>
          <option value="soon">7 天内到期</option><option value="reminder">待提醒</option>
          <option value="photos">有照片</option><option value="noPhoto">无照片</option>
        </select>
      </div>
      <div className="inventory-actions">
        <span role="status">{rows.length} / {allItems.length} 项 · 共 {total} 件</span>
        <button className="hud-btn hud-btn--ghost hud-btn--sm" onClick={() => { setRoom(''); setFurniture(''); setTag(''); setFilter(''); setQuery(''); }}>清空筛选</button>
        <button className="hud-btn hud-btn--sm" aria-pressed={batch} onClick={() => { setBatch(!batch); setSelected([]); setError(''); }}>{batch ? '退出整理' : '批量整理'}</button>
      </div>
      {batch && <div className="inventory-bulk">
        <div className="inventory-actions">
          <button type="button" className="hud-btn hud-btn--sm" disabled={!rows.length} onClick={() => {
            const visible = new Set(rows.map(row => row.item.id));
            setSelected(allChecked ? selected.filter(row => !visible.has(row.item.id)) :
              [...selected, ...rows.filter(row => !checked.has(row.item.id))]);
          }}>{allChecked ? '取消本页全选' : '全选筛选结果'}</button>
          <span>已选 {selected.length} 项</span>
          <button type="button" className="hud-btn hud-btn--ghost hud-btn--sm" onClick={() => setSelected([])}>清空选择</button>
        </div>
        <select aria-label="批量操作" value={action} onChange={e => { setAction(e.target.value as BulkAction['kind']); setError(''); }}>
          <option value="move">批量搬移</option><option value="tag">添加标签</option><option value="dismiss">清除提醒日期</option><option value="delete">批量删除</option>
        </select>
        {action === 'move' && <LocationPicker options={slots} value={target} onChange={setTarget} label="搬移目标" />}
        {action === 'tag' && <label>批量添加标签<input value={tags} onChange={e => setTags(e.target.value)} placeholder="多个标签可用逗号分开" /></label>}
        {action === 'delete' ?
          <ConfirmButton key={selected.map(row => row.item.id).join()} label="删除所选" confirm="确认批量删除" detail={'将 ' + selected.length + ' 项移到回收站，包含筛选外的已选项。'}
            busy={busy || !selected.length} onConfirm={() => void run(execute)} /> :
          <button className="hud-btn hud-btn--primary" disabled={busy || !selected.length} onClick={() => void run(execute)}>{action === 'move' ? '搬移所选' : action === 'tag' ? '应用标签' : '清除所选提醒'}</button>}
        {error && <p role="alert">{error}</p>}
      </div>}
      {groups.map(d => <div key={d.drawerId} className="storage-overview-group">
        <button type="button" className="storage-drawer-heading hud-row" disabled={batch} onClick={() => locate(d)}>
          <span>{d.roomName} › {d.furnitureName} › {d.name}</span>
          <small>{d.items.length} 项</small>
        </button>
        {d.items.map(item => {
          const info = notice(item, today, soon);
          const active = checked.has(item.id);
          return <button type="button" key={item.id} className="storage-overview-item hud-row"
            aria-pressed={batch ? active : undefined} onClick={() => {
              if (!batch) { locate(d, item.id); return; }
              setSelected(active ? selected.filter(row => row.item.id !== item.id) : [...selected, { item, drawerId: d.drawerId }]);
            }}>
            {item.photo && <img loading="lazy" src={mediaUrl(item.photo)} alt="" />}
            <span className="inventory-line"><b>{item.name}{(item.quantity ?? 1) > 1 ? ' ×' + item.quantity : ''}</b>
              {item.note && <small>{item.note}</small>}{!!item.tags?.length && <small>{item.tags.join(' · ')}</small>}
              {info && <small className="storage-alert">{info} · {info === '待提醒' ? item.remindOn : item.expiresOn}</small>}
            </span>
            <span className="hud-chip hud-chip--signal">{batch ? active ? '已选' : '选择' : '定位'}</span>
          </button>;
        })}
      </div>)}
      {!rows.length && <p className="storage-empty">{allItems.length ? '没有符合筛选条件的物品。' : '这里还没有物品。打开家具，选择存放位置后就能开始记录。'}</p>}
    </div>
  </Modal>;
}
