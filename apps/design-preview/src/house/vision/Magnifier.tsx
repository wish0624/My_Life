import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { Icon } from '../../components';
import Overlay, { type OverlayProps } from './Overlay';
import { contain, fit, gesture, maxZoom, reposition, type Area, type Point } from './zoom';

type Props = Omit<OverlayProps, 'tool'> & {
  time?: string;
  undo?: () => void;
  done: () => void;
};
const modes = { pan: '移动', boxes: '调框', add: '补框' };
function point(el: HTMLElement, e: { clientX: number; clientY: number }) {
  const b = el.getBoundingClientRect();
  return { x: e.clientX - b.left - b.width / 2, y: e.clientY - b.top - b.height / 2 };
}

export default function Magnifier({ time, undo, done, ...overlay }: Props) {
  const { frame, active, items } = overlay;
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const [tool, setTool] = useState<keyof typeof modes>('pan');
  const [view, setView] = useState(fit);
  const [area, setArea] = useState<Area>({ width: 0, height: 0 });
  const base = contain(frame, area);

  useLayoutEffect(() => {
    const modal = dialog.current!;
    const el = stage.current!;
    const touches = pointers.current;
    modal.showModal();
    el.focus({ preventScroll: true });
    const size = new ResizeObserver(([{ contentRect }]) => {
      touches.clear();
      setArea({ width: Math.max(1, contentRect.width - 32), height: Math.max(1, contentRect.height - 32) });
      setView(fit);
    });
    size.observe(el);
    // Some touch browsers suppress the next tap after a fast swipe even
    // with touch-action:none. Only this non-scrolling canvas owns the gesture.
    function keepGesture(e: TouchEvent) {
      if (e.cancelable) e.preventDefault();
    }
    el.addEventListener('touchmove', keepGesture, { passive: false });
    return () => {
      el.removeEventListener('touchmove', keepGesture);
      size.disconnect();
      modal.close();
    };
  }, []);

  useLayoutEffect(() => {
    const el = stage.current!;
    function wheel(e: WheelEvent) {
      if (e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      const amount = Math.max(-1, Math.min(1, e.deltaY * (e.deltaMode ? 0.1 : 0.005)));
      const anchor = point(el, e);
      setView((v) => reposition(area, frame, v, Math.exp(-amount), anchor));
    }
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [area, frame]);

  function zoom(factor: number) {
    // Start on the selected object, then respect the user's pan.
    const b = active?.box;
    const anchor =
      b && view.zoom === 1
        ? {
            x: (b.x + b.w / 2 - 0.5) * base.width,
            y: (b.y + b.h / 2 - 0.5) * base.height,
          }
        : fit;
    setView(reposition(area, frame, view, factor, anchor, fit));
  }
  function start(e: PointerEvent<HTMLDivElement>) {
    const touches = pointers.current;
    if (tool !== 'pan' || e.button !== 0 || touches.size >= 2 || (e.target as Element).closest('button'))
      return;
    e.currentTarget.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, point(e.currentTarget, e));
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const touches = pointers.current;
    if (!touches.has(e.pointerId)) return;
    const a = gesture(touches);
    touches.set(e.pointerId, point(e.currentTarget, e));
    const b = gesture(touches);
    setView((v) => reposition(area, frame, v, b.span / a.span, a, b));
  }
  function end(e: PointerEvent<HTMLDivElement>) {
    pointers.current.delete(e.pointerId);
  }
  const hint =
    tool === 'pan'
      ? '拖动画面，双指或滚轮缩放'
      : tool === 'boxes'
        ? '选编号，拖动选框或四角微调'
        : '拖出物品范围，完成后填写名称';
  return (
    <dialog
      ref={dialog}
      className="vision-detail"
      aria-label="放大核对"
      onCancel={(e) => {
        e.preventDefault();
        done();
      }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || e.defaultPrevented) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          done();
          return;
        }
        if (e.ctrlKey || e.metaKey) {
          if (e.key.toLowerCase() === 'z') {
            e.preventDefault();
            undo?.();
          }
          if (e.key.toLowerCase() === 's') e.preventDefault();
          return;
        }
        const pan: Record<string, Point> = {
          ArrowLeft: { x: 44, y: 0 },
          ArrowRight: { x: -44, y: 0 },
          ArrowUp: { x: 0, y: 44 },
          ArrowDown: { x: 0, y: -44 },
        };
        if (e.key === '+' || e.key === '=') zoom(1.5);
        else if (e.key === '-') zoom(1 / 1.5);
        else if (e.key === '0') setView(fit);
        else if (pan[e.key] && tool === 'pan') setView(reposition(area, frame, view, 1, fit, pan[e.key]));
        else return;
        e.preventDefault();
      }}
    >
      <div className="vision-detail-top">
        <b aria-live="polite">
          {active ? items.indexOf(active) + 1 + ' · ' + (active.name || '未命名') : '放大核对'}
        </b>
        {time && <small>{time}</small>}
        <button disabled={!undo} aria-label="撤销本帧修改" onClick={undo}>
          <Icon name="undo" size={18} />
        </button>
        <button className="fp-primary" onClick={done}>
          完成
        </button>
      </div>
      <div
        className="vision-detail-view"
        ref={stage}
        tabIndex={0}
        data-mode={tool}
        role="group"
        aria-label="核对画面"
        aria-describedby="vision-detail-hint"
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
        onFocusCapture={(e) => {
          // Tab can reach numbered marks outside the cropped viewport.
          if (view.zoom === 1 || !e.target.matches('button:focus-visible')) return;
          const pin = e.target.getBoundingClientRect();
          const pane = e.currentTarget.getBoundingClientRect();
          if (
            pin.left >= pane.left &&
            pin.right <= pane.right &&
            pin.top >= pane.top &&
            pin.bottom <= pane.bottom
          )
            return;
          const center = point(e.currentTarget, {
            clientX: pin.left + pin.width / 2,
            clientY: pin.top + pin.height / 2,
          });
          setView((v) => reposition(area, frame, v, 1, center, fit));
        }}
      >
        <div
          className="vision-image"
          style={{
            width: base.width * view.zoom,
            height: base.height * view.zoom,
            transform: 'translate(-50%, -50%) translate(' + view.x + 'px, ' + view.y + 'px)',
          }}
        >
          <Overlay
            key={tool}
            {...overlay}
            tool={tool}
            add={(box) => {
              overlay.add(box);
              setTool('boxes');
            }}
          />
        </div>
      </div>
      <div className="vision-detail-bottom">
        <div className="fp-switch">
          {(Object.keys(modes) as (keyof typeof modes)[]).map((mode) => (
            <button
              key={mode}
              aria-pressed={mode === tool}
              onClick={() => {
                pointers.current.clear();
                setTool(mode);
              }}
            >
              {modes[mode]}
            </button>
          ))}
        </div>
        <div className="vision-detail-zoom">
          <button aria-label="缩小画面" disabled={view.zoom <= 1} onClick={() => zoom(1 / 1.5)}>
            <Icon name="minus" size={16} />
          </button>
          <button aria-label="复位画面" title="复位画面" onClick={() => setView(fit)}>
            {Math.round(view.zoom * 100)}%
          </button>
          <button aria-label="放大画面" disabled={view.zoom >= maxZoom} onClick={() => zoom(1.5)}>
            <Icon name="plus" size={16} />
          </button>
        </div>
        <p id="vision-detail-hint">{hint}</p>
      </div>
    </dialog>
  );
}
