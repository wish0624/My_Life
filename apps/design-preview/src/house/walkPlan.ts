import type { FloorPlan, XY } from './floorPlan';
import { boxOf, labelPlace } from './architecture';
import { metric } from './walls';
import type { Wall } from './walls';

// Floor plan coordinates already follow Three's X/Z axes. All navigation
// calculations use metres, including the collision capsule and eye height.
export const eyeHeight = 1.6;
const radius = 0.2,
  standingHeight = 1.85;
const passable = (wall: Wall) =>
  wall.holes.filter(
    ({ opening: o }) =>
      wall.sides.length === 2 && o.kind === 'door' && o.height >= standingHeight && o.width > 2 * radius,
  );
type Spot = { point: XY; yaw: number; roomId: string };

function inside([x, y]: XY, polygon: XY[]) {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [a, b] = polygon[i],
      [c, d] = polygon[j];
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) hit = !hit;
  }
  return hit;
}

export function walkingArea(plan: FloorPlan, walls: Wall[]) {
  const half = (plan.thickness ?? 0.12) / 2;
  const rooms = plan.rooms.map((r) => ({ id: r.id, polygon: r.points.map((p) => metric(p, plan.scale)) }));
  const obstacles = walls.map((wall) => {
    const [x, z] = wall.a;
    const dx = (wall.b[0] - x) / wall.length,
      dz = (wall.b[1] - z) / wall.length;
    const intervals: XY[] = [];
    let start = -half;
    for (const { from, opening } of passable(wall)) {
      intervals.push([start, from]);
      start = from + opening.width;
    }
    intervals.push([start, wall.length + half]);
    return { x, z, dx, dz, intervals };
  });
  function clear([a, b]: XY) {
    for (const { x, z, dx, dz, intervals } of obstacles) {
      const perpendicular = Math.abs((b - z) * dx - (a - x) * dz) - half;
      if (perpendicular >= radius) continue;
      const distance = (a - x) * dx + (b - z) * dz;
      const remain = radius * radius - Math.max(0, perpendicular) ** 2;
      if (intervals.some(([l, r]) => Math.max(0, l - distance, distance - r) ** 2 < remain)) return false;
    }
    return true;
  }
  function roomAt(p: XY) {
    return rooms.find((r) => inside(p, r.polygon))?.id;
  }
  // Subdivide every step, even after a slow frame, so an input sample
  // cannot carry a person through a thin wall. Slide along obstructed axes.
  function advance(from: XY, offset: XY) {
    const count = Math.max(1, Math.ceil(Math.hypot(...offset) / 0.05));
    const dx = offset[0] / count,
      dz = offset[1] / count;
    let p = from;
    for (let i = 0; i < count; i++) {
      const next: XY = [p[0] + dx, p[1] + dz];
      if (clear(next)) p = next;
      else if (dx && clear([next[0], p[1]])) p = [next[0], p[1]];
      else if (dz && clear([p[0], next[1]])) p = [p[0], next[1]];
      else break;
    }
    return p;
  }
  function spawn(roomId: string): Spot | undefined {
    const room = rooms.find((r) => r.id === roomId);
    if (!room) return;
    const polygon = room.polygon;
    const { x, y, w, h } = boxOf(polygon);
    const best = labelPlace(polygon);
    const candidates: XY[] = [
      [x + w / 2, y + h / 2],
      [best.x, best.y],
    ];
    // A label can fit a narrow niche where a person cannot stand.
    for (let a = 1; a < 12; a++)
      for (let b = 1; b < 12; b++) candidates.push([x + (w * a) / 12, y + (h * b) / 12]);
    const point = candidates.find((p) => inside(p, polygon) && clear(p));
    if (!point) return;
    const targets = walls.flatMap((wall) => {
      if (!wall.sides.some((s) => s.roomId === roomId)) return [];
      return wall.holes.map((hole) => {
        const t = (hole.from + hole.opening.width / 2) / wall.length;
        const dx = wall.a[0] + t * (wall.b[0] - wall.a[0]) - point[0];
        const dz = wall.a[1] + t * (wall.b[1] - wall.a[1]) - point[1];
        const score = passable(wall).includes(hole) ? 2 : hole.opening.kind === 'window' ? 1 : 0;
        return { yaw: Math.atan2(dz, dx), score };
      });
    });
    const yaw = targets.sort((a, b) => b.score - a.score)[0]?.yaw ?? Math.atan2(-h, w);
    return { point, yaw, roomId };
  }
  return { advance, spawn, roomAt };
}
