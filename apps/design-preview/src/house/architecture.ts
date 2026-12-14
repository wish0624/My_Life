import { distance, next } from './floorPlan';
import type { FloorPlan, Outline, XY } from './floorPlan';
import { epsilon, measuredEdge, rounded } from './walls';

export function boxOf(points: XY[]) {
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  const x = Math.min(...xs),
    y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

// The enclosing box can also resize a measured L-shaped room, preserving all vertices.
export function resizeRoom(plan: FloorPlan, room: Outline, box: ReturnType<typeof boxOf>) {
  const before = boxOf(room.points);
  const points = room.points.map(
    ([x, y]): XY => [
      (box.x + box.w * ((x - before.x) / before.w)) / plan.scale,
      (box.y + box.h * ((y - before.y) / before.h)) / plan.scale,
    ],
  );
  return replaceOutline(plan, room, points);
}

export function replaceOutline(plan: FloorPlan, room: Outline, points: XY[]) {
  const { x, y, w, h } = boxOf(points);
  const bounds = plan.photo
    ? {}
    : {
        width: Math.max(plan.width, x + w, ...points.map((p) => p[0])),
        height: Math.max(plan.height, y + h, ...points.map((p) => p[1])),
      };
  return { ...plan, ...bounds, rooms: plan.rooms.map((r) => (r.id === room.id ? { ...r, points } : r)) };
}

// Linked motion is deliberately limited to the overlapping run. Parallel walls in
// disconnected parts of the home, even on the same grid line, keep their position.
export function shiftWall(plan: FloorPlan, room: Outline, edge: number, target: number) {
  const { axis } = measuredEdge(room, edge, plan.scale);
  if (axis === null) return plan;
  const along = axis === 0 ? 1 : 0;
  const old = room.points[edge][axis];
  const at = target / plan.scale;
  const range = (a: XY, b: XY) => [Math.min(a[along], b[along]), Math.max(a[along], b[along])];
  let [lo, hi] = range(room.points[edge], next(room.points, edge));
  const coincident = (p: XY) => Math.abs(p[axis] - old) * plan.scale <= epsilon;
  const candidates = plan.rooms.flatMap((r) =>
    r.points.flatMap((p, i) => {
      const q = next(r.points, i);
      return coincident(p) && coincident(q) ? [range(p, q)] : [];
    }),
  );
  let extended = true;
  while (extended) {
    extended = false;
    for (const [a, b] of candidates) {
      if (Math.min(b, hi) - Math.max(a, lo) <= epsilon) continue;
      if (a < lo || b > hi) {
        lo = Math.min(lo, a);
        hi = Math.max(hi, b);
        extended = true;
      }
    }
  }
  const rooms = plan.rooms.map((r) => {
    const points = r.points.map((p): XY => {
      if (!coincident(p) || p[along] < lo - epsilon || p[along] > hi + epsilon) return p;
      return axis === 0 ? [at, p[1]] : [p[0], at];
    });
    return { ...r, points };
  });
  const width = axis === 0 && !plan.photo ? Math.max(plan.width, at) : plan.width;
  const height = axis === 1 && !plan.photo ? Math.max(plan.height, at) : plan.height;
  return { ...plan, width, height, rooms };
}

export function winding(points: XY[]) {
  return Math.sign(
    points.reduce((sum, p, i) => {
      const q = next(points, i);
      return sum + p[0] * q[1] - q[0] * p[1];
    }, 0),
  );
}

// A contiguous wall can be divided into two. An opening wholly on the second
// segment keeps its physical position. An opening through the new corner is rejected.
export function splitWall(plan: FloorPlan, room: Outline, edge: number) {
  const a = room.points[edge],
    b = next(room.points, edge);
  const midpoint: XY = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const points = room.points.slice();
  points.splice(edge + 1, 0, midpoint);
  const result = replaceOutline(plan, room, points);
  const half = (distance(a, b) * plan.scale) / 2;
  if (plan.openings)
    result.openings = plan.openings.map((o) => {
      if (o.roomId !== room.id || o.edge < edge) return o;
      if (o.edge > edge) return { ...o, edge: o.edge + 1 };
      return o.offset < half ? o : { ...o, edge: edge + 1, offset: rounded(o.offset - half) };
    });
  return result;
}

export function removeCorner(plan: FloorPlan, room: Outline, index: number) {
  const before = (index + room.points.length - 1) % room.points.length;
  if (plan.openings?.some((o) => o.roomId === room.id && (o.edge === before || o.edge === index))) return;
  const result = replaceOutline(
    plan,
    room,
    room.points.filter((_, i) => i !== index),
  );
  if (plan.openings)
    result.openings = plan.openings.map((o) =>
      o.roomId === room.id && o.edge > index ? { ...o, edge: o.edge - 1 } : o,
    );
  return result;
}

// For concave plans pick an actual interior span, rather than placing a label
// inside a neighbouring room or an open courtyard.
export function labelPlace(points: XY[]) {
  const { x, y, w, h } = boxOf(points);
  let best = { x: x + w / 2, y: y + h / 2, space: 0 };
  let score = 0;
  const scaled = points.map(([u, v]): XY => [u, v * 1.9]);
  for (let i = 1; i < 14; i++) {
    const yy = y + (i * h) / 14;
    const xs: number[] = [];
    points.forEach(([x0, y0], j) => {
      const [x1, y1] = next(points, j);
      if (y0 > yy !== y1 > yy) xs.push(x0 + ((yy - y0) * (x1 - x0)) / (y1 - y0));
    });
    xs.sort((a, b) => a - b);
    for (let k = 0; k < xs.length - 1; k += 2) {
      const xx = (xs[k] + xs[k + 1]) / 2;
      let space = Infinity;
      for (let j = 0; j < scaled.length; j++) {
        const [ax, ay] = scaled[j],
          [bx, by] = next(scaled, j);
        const dx = bx - ax,
          dy = by - ay;
        const t = Math.max(0, Math.min(1, ((xx - ax) * dx + (yy * 1.9 - ay) * dy) / (dx * dx + dy * dy || 1)));
        space = Math.min(space, Math.hypot(xx - ax - dx * t, yy * 1.9 - ay - dy * t));
      }
      const quality = space - 0.12 * Math.abs(yy - y - h / 2);
      if (quality > score) {
        best = { x: xx, y: yy, space };
        score = quality;
      }
    }
  }
  return best;
}
