import type { MouseEvent } from 'react';
import { furnitureEntryCount, furnitureOf } from './inventory';
import type { FurnitureKind, Room } from './inventory';

/** 可选的「实景照片房间」模式：上传一张自家房间实拍图，直接在图上点击标注空间光点 */
export function PhotoRoomView({
  room,
  selectedId,
  inspecting,
  arranging,
  placingKind,
  onSelectFurniture,
  onPhotoClick,
}: {
  room: Room;
  selectedId: string | null;
  inspecting: boolean;
  arranging: boolean;
  placingKind: FurnitureKind | null;
  onSelectFurniture(id: string): void;
  onPhotoClick(hx: number, hy: number): void;
}) {
  const list = furnitureOf(room);

  function handleClick(e: MouseEvent<HTMLDivElement>) {
    if (!arranging || (!placingKind && !selectedId)) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const hx = Math.max(6, Math.min(94, ((e.clientX - rect.left) / rect.width) * 100));
    const hy = Math.max(8, Math.min(92, ((e.clientY - rect.top) / rect.height) * 100));
    onPhotoClick(Number(hx.toFixed(1)), Number(hy.toFixed(1)));
  }

  return <div className="storage-photo-stage">
    <div className={'storage-photo-canvas' + (arranging ? ' is-arranging' : '')} onClick={handleClick}>
      {room.photo ? (
        <img src={room.photo} alt={`${room.name}实景空间`} className="storage-photo-img" draggable={false} />
      ) : (
        <div className="storage-photo-placeholder">请在房间设置中上传实拍图</div>
      )}
      {list.map(f => {
        const count = furnitureEntryCount(f);
        const active = selectedId === f.id && (inspecting || arranging);
        return <button
          key={f.id}
          type="button"
          className={'storage-hotspot is-photo' + (active ? ' is-active' : '')}
          style={{ left: `${f.hx ?? 50}%`, top: `${f.hy ?? 55}%` }}
          aria-pressed={active}
          onClick={e => { e.stopPropagation(); onSelectFurniture(f.id); }}
        >
          <span className="storage-hotspot-orb" aria-hidden="true" />
          <span className="storage-hotspot-pill">
            <b>{f.name}</b>
            <small>{count} 件</small>
          </span>
        </button>;
      })}
    </div>
  </div>;
}
