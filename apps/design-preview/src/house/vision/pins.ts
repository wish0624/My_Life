import type { Rect } from './detect';

// A stack of books can fit inside a single touch target. Move the numbered
// pins apart in display pixels without changing the observations themselves.
export function pins(boxes: Rect[], width: number, height: number, spacing: number) {
  const used: { x: number; y: number }[] = [];
  return boxes.map((b) => {
    const cx = (b.x + b.w / 2) * width,
      cy = (b.y + b.h / 2) * height;
    for (let ring = 0; ring <= 8; ring++) {
      const steps = Math.max(1, ring * 8);
      for (let i = 0; i < steps; i++) {
        const angle = ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * 2 * Math.PI) / steps - Math.PI / 2;
        const x = cx + Math.cos(angle) * ring * spacing * 0.8;
        const y = cy + Math.sin(angle) * ring * spacing * 0.8;
        if (
          x < spacing * 0.4 ||
          x > width - spacing * 0.4 ||
          y < spacing * 0.4 ||
          y > height - spacing * 0.4 ||
          used.some((p) => Math.hypot(p.x - x, p.y - y) < spacing)
        )
          continue;
        used.push({ x, y });
        return { dx: x - cx, dy: y - cy };
      }
    }
    return { dx: 0, dy: 0 };
  });
}
