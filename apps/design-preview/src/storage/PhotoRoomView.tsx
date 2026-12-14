import { mediaUrl } from '../runtime';
import { useRef, useState } from 'react';
import { furnitureEntryCount } from './inventory';
import type { FurnitureKind, Room } from './inventory';
import { clamp } from './layout';

type Pin = { id: string; x: number; y: number };
type Props = {
  room: Room; selectedId: string | null; inspecting: boolean; arranging: boolean; placingKind: FurnitureKind | null;
  onSelectFurniture(id: string): void; onPhotoClick(hx: number, hy: number, id?: string): void;
};

export function PhotoRoomView({ room, selectedId, inspecting, arranging, placingKind, onSelectFurniture, onPhotoClick }: Props) {
  const canvas = useRef<HTMLDivElement>(null);
  const start = useRef<Pin | null>(null);
  const [drag, setDrag] = useState<Pin | null>(null);
  function point(x: number, y: number) {
    const r = canvas.current!.getBoundingClientRect();
    return { x: clamp(Math.round((x - r.left) * 1000 / r.width) / 10, 3, 97),
      y: clamp(Math.round((y - r.top) * 1000 / r.height) / 10, 3, 97) };
  }
  return <div className="storage-photo-stage">
    <div ref={canvas} className={'storage-photo-canvas' + (arranging ? ' is-arranging' : '')} onClick={e => {
      if (!arranging || (!placingKind && !selectedId)) return;
      const p = point(e.clientX, e.clientY);
      onPhotoClick(p.x, p.y);
    }}>
      <img src={room.photo && mediaUrl(room.photo)} alt={room.name + '实景空间'} className="storage-photo-img" draggable={false} />
      {room.furniture.map(f => {
        const count = furnitureEntryCount(f);
        const active = selectedId === f.id && (inspecting || arranging);
        const hx = drag?.id === f.id ? drag.x : f.hx ?? 50;
        const hy = drag?.id === f.id ? drag.y : f.hy ?? 55;
        return <button key={f.id} type="button" className={'storage-hotspot is-photo' + (active ? ' is-active' : '')}
          style={{ left: hx + '%', top: hy + '%' }} data-side={hx < 22 ? 'left' : hx > 78 ? 'right' : undefined}
          data-low={hy < 28} aria-pressed={active} aria-label={f.name + ' · ' + count + ' 项'}
          onPointerDown={e => {
            if (!arranging || placingKind || e.button !== 0) return;
            start.current = { id: f.id, x: e.clientX, y: e.clientY };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={e => {
            if (start.current?.id !== f.id || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
            if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 4) {
              setDrag({ id: f.id, ...point(e.clientX, e.clientY) });
            }
          }}
          onPointerUp={e => {
            if (drag?.id === f.id && arranging) {
              const p = point(e.clientX, e.clientY);
              onPhotoClick(p.x, p.y, f.id);
            }
            start.current = null; setDrag(null);
          }}
          onPointerCancel={() => { start.current = null; setDrag(null); }}
          onClick={e => { e.stopPropagation(); onSelectFurniture(f.id); }}>
          <span className="storage-hotspot-orb" aria-hidden="true" />
          <span className="storage-hotspot-pill"><b>{f.name}</b><small>{count} 项</small></span>
        </button>;
      })}
    </div>
  </div>;
}
