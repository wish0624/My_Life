import { ItemPhoto } from './ItemPhoto';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components';
import { contentCount, drawerName, furnitureEntryCount, kindMeta, maxBoxDepth, maxQuantity, slotPath } from './inventory';
import type { Item, locateSlot, Position, SubBox } from './inventory';
import { notice } from './operations';

type Location = NonNullable<ReturnType<typeof locateSlot>>;
type Props = {
  location: Location; hit: string;
  go(position: Position): void; close(): void; editFurniture(): void;
  editBox(parent: Position, box?: SubBox): void; editItem(origin: Position, item?: Item): void;
  quantity(slot: Position, itemId: string, delta: number): void;
};

export function Inspector({ location, hit, go, close, editFurniture, editBox, editItem, quantity }: Props) {
  const { room, furniture, layer, layerIndex, boxes, box, parent } = location;
  const slot = box ?? layer;
  const where = (drawerId: string) => ({ roomId: room.id, drawerId });
  const path = slotPath(room, furniture, layerIndex, boxes);
  const layers = furniture.drawers;
  const [showPath, setShowPath] = useState(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const items = useRef<HTMLDivElement>(null);
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    if (!previous?.closest('dialog')) closeButton.current?.focus({ preventScroll: true });
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected && !previous.closest('dialog')) previous.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    setShowPath(false);
    const card = items.current?.querySelector<HTMLElement>('.is-hit');
    if (card) card.scrollIntoView({ block: 'nearest' });
    else items.current?.scrollTo(0, 0);
    tabs.current?.querySelector('.is-active')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }, [slot.id, hit]);

  return <aside className="storage-inspector hud-glass" aria-label="家具收纳详情">
    <div className="storage-inspector-head">
      <div>
        <small className="hud-eyebrow">{room.name} · {furniture.id === 'closet' && furniture.kind === 'bookcase' ? '衣柜' : kindMeta(furniture.kind).short} · {furnitureEntryCount(furniture)} 项</small>
        <h3 title={furniture.name}>{furniture.name}</h3>
      </div>
      <div className="storage-inspector-actions">
        <button type="button" className="hud-btn hud-btn--ghost hud-btn--icon" aria-label="编辑家具" title="编辑家具" onClick={editFurniture}><Icon name="edit" size={17} /></button>
        <button type="button" ref={closeButton} className="hud-btn hud-btn--ghost hud-btn--icon" aria-label="收起抽屉" onClick={close}><Icon name="close" size={18} /></button>
      </div>
    </div>
    <div className="storage-layers" ref={tabs} role="group" aria-label="隔层与抽屉">
      {layers.map((d, i) => <button type="button" key={d.id} className={d.id === layer.id ? 'is-active' : undefined}
        aria-pressed={d.id === layer.id} onClick={() => go(where(d.id))}>
        <span>{drawerName(layers.length, i, d.name)}</span><small>{contentCount(d)}</small>
      </button>)}
    </div>
    <div className="storage-subboxes" role="group" aria-label="嵌套子收纳盒">
      {box && <button type="button" className="subbox-pill" onClick={() => go(where(parent.id))}>上一级</button>}
      {box && <button type="button" className="subbox-pill is-active storage-nested-title" aria-label="编辑收纳盒" title={box.name}
        onClick={() => editBox(where(parent.id), box)}><b>{box.name}</b><Icon name="edit" size={14} /></button>}
      {!box && <span className="layer-caption">{slot.items.length} 项 · {slot.boxes?.length ?? 0} 个子盒</span>}
      {boxes.length < maxBoxDepth && <button type="button" className="subbox-pill subbox-pill--add" onClick={() => editBox(where(slot.id))}>
        <Icon name="plus" size={14} />子收纳盒
      </button>}
    </div>
    <div className="storage-inspector-scroll" ref={items}>
      {(slot.boxes ?? []).map(child => <button key={child.id} type="button" className="storage-box-row storage-nested-title" onClick={() => go(where(child.id))}>
        <Icon name="folder" size={17} /><b>{child.name}</b><small>{contentCount(child)} 项</small><Icon name="chevron" size={15} />
      </button>)}
      {!slot.items.length && !slot.boxes?.length && <p className="storage-empty">
        {box ? '盒子还是空的。可以放入物品，或继续添加子盒。' : '这一层还空着，可以放入物品或添加子盒。'}
      </p>}
      <div className="storage-slot-section">
        {slot.items.map(item => <ItemCard key={item.id} item={item} hit={hit === item.id}
          open={() => editItem(where(slot.id), item)} change={delta => quantity(where(slot.id), item.id, delta)} />)}
      </div>
    </div>
    <div className="storage-inspector-foot">
      <button type="button" className="storage-path-caption" aria-expanded={showPath} title={path} onClick={() => setShowPath(!showPath)}>{path}</button>
      <button type="button" className="hud-btn hud-btn--primary" onClick={() => editItem(where(slot.id))}><Icon name="plus" size={16} />放入物品</button>
      {showPath && <nav className="storage-breadcrumbs" aria-label="收纳路径">
        <b>{room.name} › {furniture.name}</b>
        <button type="button" onClick={() => { setShowPath(false); go(where(layer.id)); }}>{drawerName(layers.length, layerIndex, layer.name)}</button>
        {boxes.map((b, i) => <button key={b.id} type="button" onClick={() => { setShowPath(false); go(where(b.id)); }}>{i + 1} · {b.name}</button>)}
      </nav>}
    </div>
  </aside>;
}

function ItemCard({ item, hit, open, change }: { item: Item; hit: boolean; open(): void; change(delta: number): void }) {
  const qty = item.quantity ?? 1;
  const alert = notice(item);
  return <div className={'storage-item storage-item-card' + (hit ? ' is-hit' : '')}>
    <button type="button" className="storage-item-main" onClick={open}>
      <span className="storage-item-media">
        <ItemPhoto item={item} className="storage-thumb" fallback={
          <span className="storage-thumb storage-thumb--letter" aria-hidden="true">{Array.from(item.name)[0]}</span>} />
      </span>
      <span className="storage-item-text">
        <b>{item.name}</b>
        {alert && <small className="storage-alert">{alert}</small>}
        {(item.tags?.length || item.note) ? <small>{item.tags?.join(' · ') || item.note}</small> : null}
      </span>
    </button>
    <div className="storage-qty" role="group" aria-label={item.name + ' 数量'}>
      <button type="button" aria-label={'减少 ' + item.name + ' 数量'} disabled={qty <= 1} onClick={() => change(-1)}>−</button>
      <span aria-live="polite">{qty}</span>
      <button type="button" aria-label={'增加 ' + item.name + ' 数量'} disabled={qty >= maxQuantity} onClick={() => change(1)}>+</button>
    </div>
  </div>;
}
