import { Icon } from '../components';
import { furnitureBoxCount, furnitureEntryCount, furnitureOf, kindMeta } from './inventory';
import type { Furniture, FurnitureKind, Room } from './inventory';

const STUDIO_RENDER: Record<FurnitureKind, string> = {
  bookcase: '/assets/storage-studio/furn-bookcase.webp',
  sideboard: '/assets/storage-studio/furn-sideboard.webp',
  pegboard: '/assets/storage-studio/furn-pegboard.webp',
  cart: '/assets/storage-studio/furn-cart.webp',
  trunk: '/assets/storage-studio/furn-trunk.webp',
};

export function FurnitureGallery({
  room,
  selectedId,
  onSelect,
  onAddFurniture,
}: {
  room: Room;
  selectedId: string | null;
  onSelect(f: Furniture): void;
  onAddFurniture(): void;
}) {
  const list = furnitureOf(room);
  return <div className="storage-gallery" role="region" aria-label={`${room.name}家具画廊`}>
    <div className="storage-gallery-inner">
      <div className="storage-gallery-head">
        <div>
          <span className="hud-eyebrow">家具画廊 · {room.name}</span>
          <h2>{room.name}的 {list.length} 件收纳家具</h2>
        </div>
        <div className="storage-gallery-head-right">
          <p className="storage-gallery-sub">点击任意家具，拉开抽屉与嵌套子收纳盒</p>
          <button type="button" className="storage-pill-btn hud-glass" onClick={onAddFurniture}>
            <Icon name="plus" size={14} /><span>添置新家具</span>
          </button>
        </div>
      </div>
      <div className="storage-gallery-grid">
        {list.map(f => {
          const items = furnitureEntryCount(f);
          const boxes = furnitureBoxCount(f);
          const active = selectedId === f.id;
          return <button
            key={f.id}
            type="button"
            className={'gallery-card' + (active ? ' is-active' : '')}
            aria-pressed={active}
            onClick={() => onSelect(f)}
          >
            <div className="gallery-card-stage">
              <img
                src={STUDIO_RENDER[f.kind] ?? STUDIO_RENDER.sideboard}
                alt={f.name}
                className="gallery-photo"
                decoding="sync"
              />
            </div>
            <div className="gallery-card-meta">
              <h3>{f.name}</h3>
              <small>{items} 件 · {kindMeta(f.kind).short} · {f.drawers.length} 层{boxes > 0 ? ` · ${boxes} 个子盒` : ''}</small>
            </div>
          </button>;
        })}
      </div>
    </div>
  </div>;
}
