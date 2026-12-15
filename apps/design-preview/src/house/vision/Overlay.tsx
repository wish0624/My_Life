import { useLayoutEffect, useRef, useState, type PointerEvent as Pointer } from 'react';
import type { Rect } from './detect';
import type { Frame } from './media';
import { drawRect, transform, type Handle, type Mark } from './review';
import { pins } from './pins';

export type OverlayProps = {
  frame: Frame;
  items: Mark[];
  active?: Mark;
  tool: 'boxes' | 'original' | 'add' | 'pan';
  choose: (item: Mark) => void;
  add: (box: Rect) => void;
  move: (item: Mark, box: Rect) => void;
};
type Drag = { pointer: number; x: number; y: number; handle: Handle | 'draw'; box: Rect };
const fit = (v: number) => Math.max(0, Math.min(1, v));
function point(e: Pointer<HTMLDivElement>) {
  const b = e.currentTarget.getBoundingClientRect();
  return { x: fit((e.clientX - b.x) / b.width), y: fit((e.clientY - b.y) / b.height) };
}
const bounds = ({ x, y, w, h }: Rect) => ({
  left: x * 100 + '%',
  top: y * 100 + '%',
  width: w * 100 + '%',
  height: h * 100 + '%',
});
const corners = ['nw', 'ne', 'sw', 'se'] as const;
export default function Overlay({ frame, items, active, tool, choose, add, move }: OverlayProps) {
  const [drag, setDrag] = useState<Drag>();
  const surface = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setSize({ w: entry.contentRect.width, h: entry.contentRect.height }),
    );
    observer.observe(surface.current!);
    return () => observer.disconnect();
  }, []);
  const offsets = pins(
    items.map((m) => m.box),
    size.w,
    size.h,
    size.w < 580 ? 28 : 34,
  );
  function start(e: Pointer<HTMLDivElement>) {
    if (!e.isPrimary || e.button !== 0 || tool === 'original' || tool === 'pan') return;
    const { x, y } = point(e);
    if (tool === 'add') {
      setDrag({ pointer: e.pointerId, x, y, handle: 'draw', box: drawRect(x, y, x, y) });
    } else {
      if ((e.target as Element).closest('button')) return;
      const handle = (e.target as HTMLElement).dataset.handle as Handle | undefined;
      if (!handle || !active) {
        const hit = items
          .filter(({ box: b }) => x >= b.x && y >= b.y && x <= b.x + b.w && y <= b.y + b.h)
          .sort((a, b) => a.box.w * a.box.h - b.box.w * b.box.h)[0];
        if (hit) choose(hit);
        return;
      }
      setDrag({ pointer: e.pointerId, x, y, handle, box: active.box });
    }
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function update(e: Pointer<HTMLDivElement>, end: boolean) {
    if (!drag || drag.pointer !== e.pointerId) return;
    const { x, y } = point(e);
    const box =
      drag.handle === 'draw'
        ? drawRect(drag.x, drag.y, x, y)
        : active && transform(active.box, drag.handle, x - drag.x, y - drag.y);
    if (!box) return;
    if (!end) setDrag({ ...drag, box });
    else {
      setDrag(undefined);
      if (drag.handle === 'draw') add(box);
      else if (active && (x !== drag.x || y !== drag.y)) move(active, box);
    }
  }
  return (
    <div
      ref={surface}
      className="vision-picture"
      style={{
        aspectRatio: frame.width + '/' + frame.height,
        width: 'min(100cqw, ' + (100 * frame.width) / frame.height + 'cqh)',
      }}
      data-tool={tool}
      onPointerDown={start}
      onPointerMove={(e) => update(e, false)}
      onPointerUp={(e) => update(e, true)}
      onLostPointerCapture={() => setDrag(undefined)}
    >
      <img src={frame.image} alt="当前核对画面" draggable={false} />
      {(tool === 'boxes' || tool === 'pan') &&
        items.map((m, i) => {
          const selected = active?.id === m.id;
          const box = selected && drag ? drag.box : m.box;
          const { dx, dy } = offsets[i];
          return (
            <div
              key={m.id}
              className="vision-bound"
              style={bounds(box)}
              data-active={selected}
              data-kept={!!m.group}
              data-handle="move"
            >
              {(dx !== 0 || dy !== 0) && (
                <span
                  className="vision-leader"
                  style={{ width: Math.hypot(dx, dy), transform: 'rotate(' + Math.atan2(dy, dx) + 'rad)' }}
                />
              )}
              <button
                aria-label={'定位 ' + (i + 1) + ' ' + (m.name || '未命名')}
                aria-pressed={selected}
                style={{ translate: dx + 'px ' + dy + 'px' }}
                onClick={() => choose(m)}
                onKeyDown={(e) => {
                  const offset: Record<string, [number, number]> = {
                    ArrowLeft: [-1, 0],
                    ArrowRight: [1, 0],
                    ArrowUp: [0, -1],
                    ArrowDown: [0, 1],
                  };
                  const delta = offset[e.key];
                  if (!delta || !selected || tool === 'pan') return;
                  e.preventDefault();
                  move(m, transform(m.box, e.shiftKey ? 'se' : 'move', delta[0] * 0.005, delta[1] * 0.005));
                }}
              >
                {i + 1}
              </button>
              {selected && tool === 'boxes' && corners.map((c) => <i key={c} data-handle={c} />)}
            </div>
          );
        })}
      {drag?.handle === 'draw' && (
        <div className="vision-bound" data-active="true" style={bounds(drag.box)} />
      )}
    </div>
  );
}
