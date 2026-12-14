import { useRef } from 'react';

export default function Stick({
  move,
  className = 'lh-stick lh-glass',
}: {
  className?: string;
  move(x: number, y: number): void;
}) {
  const thumb = useRef<HTMLSpanElement>(null);
  const steer = (button: HTMLButtonElement, x: number, y: number) => {
    const r = button.getBoundingClientRect(),
      dx = x - r.left - r.width * 0.5,
      dy = y - r.top - r.height * 0.5;
    const divisor = Math.max(27, Math.hypot(dx, dy));
    move(dx / divisor, -dy / divisor);
    if (thumb.current)
      thumb.current.style.transform = 'translate(' + (25 * dx) / divisor + 'px,' + (25 * dy) / divisor + 'px)';
  };
  const stop = () => {
    move(0, 0);
    if (thumb.current) thumb.current.style.transform = '';
  };
  return (
    <button
      type="button"
      className={className}
      aria-label="拖动摇杆行走"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        steer(e.currentTarget, e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) steer(e.currentTarget, e.clientX, e.clientY);
      }}
      onLostPointerCapture={stop}
      onPointerUp={stop}
      onPointerCancel={stop}
    >
      <span ref={thumb} />
    </button>
  );
}
