import type { FloorPlan, Outline, XY, Opening } from './floorPlan';

// All lengths here are metres. Storage keeps the source drawing's coordinates so that
// recalibration can never progressively distort the imported plan.
export type Edge = { roomId: string; edge: number };
export type Side = Edge & { start: number; end: number };
export type Wall = {
  a: XY;
  b: XY;
  length: number;
  sides: Side[];
  holes: { opening: Opening; from: number }[];
};
export const epsilon = 1e-7;
export const rounded = (v: number) => +v.toFixed(6);
export const sameEdge = (a: Edge, b: Edge) => a.roomId === b.roomId && a.edge === b.edge;
export const metric = (p: XY, s: number): XY => [rounded(p[0] * s), rounded(p[1] * s)];
const key = (p: XY) => p[0] + ',' + p[1];
const sideKey = ({ roomId, edge }: Edge) => roomId + '/' + edge;

export function measuredEdge(room: Outline, i: number, s: number) {
  const a = metric(room.points[i], s),
    b = metric(room.points[(i + 1) % room.points.length], s);
  const axis = a[0] === b[0] ? 0 : a[1] === b[1] ? 1 : null;
  return { a, b, axis, length: Math.hypot(a[0] - b[0], a[1] - b[1]) };
}

// Split at T junctions, then register both faces of a partition against the same
// physical wall. The ends of a side are distances from its own room's start corner.
export function wallLayout(plan: FloorPlan) {
  const walls = new Map<string, Wall>();
  const bySide = new Map<string, Wall[]>();
  const vertices = new Map<string, XY>();
  for (const room of plan.rooms)
    for (const v of room.points) {
      const p = metric(v, plan.scale);
      vertices.set(key(p), p);
    }
  for (const room of plan.rooms)
    for (let edge = 0; edge < room.points.length; edge++) {
      const { a, b, length } = measuredEdge(room, edge, plan.scale);
      if (length < epsilon) continue;
      const dx = (b[0] - a[0]) / length,
        dy = (b[1] - a[1]) / length;
      const parts = [
        { p: a, t: 0 },
        { p: b, t: length },
      ];
      for (const p of vertices.values()) {
        const x = p[0] - a[0],
          y = p[1] - a[1];
        const t = x * dx + y * dy;
        if (t > epsilon && t < length - epsilon && Math.abs(x * dy - y * dx) < 1e-6) parts.push({ p, t });
      }
      parts.sort((a, b) => a.t - b.t);
      const owner = { roomId: room.id, edge };
      const adjacent: Wall[] = [];
      bySide.set(sideKey(owner), adjacent);
      for (let i = 1; i < parts.length; i++) {
        const u = parts[i - 1],
          v = parts[i];
        const first = key(u.p),
          last = key(v.p);
        const id = first < last ? first + '|' + last : last + '|' + first;
        let wall = walls.get(id);
        if (!wall) {
          wall = { a: u.p, b: v.p, length: v.t - u.t, sides: [], holes: [] };
          walls.set(id, wall);
        }
        const forward = key(wall.a) === first;
        wall.sides.push({ ...owner, start: forward ? u.t : v.t, end: forward ? v.t : u.t });
        adjacent.push(wall);
      }
    }
  let issue = '';
  const ids = new Set<string>();
  for (const opening of plan.openings ?? []) {
    const { offset, width, height, sill, kind, id } = opening;
    if (ids.has(id)) {
      issue = '洞口编号重复。';
      break;
    }
    ids.add(id);
    if (
      ![offset, width, height, sill].every(Number.isFinite) ||
      width < 0.2 ||
      height < 0.2 ||
      sill < 0 ||
      (kind === 'door' && sill !== 0) ||
      height + sill > plan.ceiling + epsilon
    ) {
      issue = '请核对洞口宽高、窗台高度与层高。';
      break;
    }
    const wall = bySide.get(sideKey(opening))?.find((w) => {
      const side = w.sides.find((s) => sameEdge(s, opening))!;
      return (
        offset >= Math.min(side.start, side.end) + 0.05 - epsilon &&
        offset + width <= Math.max(side.start, side.end) - 0.05 + epsilon
      );
    });
    if (!wall) {
      issue = '洞口超出墙段或穿过交接处，请在两端各留 5 厘米。';
      break;
    }
    const side = wall.sides.find((s) => sameEdge(s, opening))!;
    const from = side.start < side.end ? offset - side.start : side.start - offset - width;
    if (
      wall.holes.some(
        (h) => from < h.from + h.opening.width + 0.05 - epsilon && from + width + 0.05 - epsilon > h.from,
      )
    ) {
      issue = '同一面墙的洞口需要间隔至少 5 厘米。';
      break;
    }
    wall.holes.push({ opening, from });
  }
  for (const wall of walls.values()) wall.holes.sort((a, b) => a.from - b.from);
  return { walls: [...walls.values()], issue };
}

// Return existing openings as seen from either of the two rooms. Editing from the
// opposite side flips the reference direction while retaining the opening ID.
export function edgeFeatures(walls: Wall[], edge: Edge) {
  const openings: Opening[] = [],
    gaps: { from: number; to: number }[] = [];
  const shared = new Set<string>();
  for (const wall of walls) {
    const side = wall.sides.find((s) => sameEdge(s, edge));
    if (!side) continue;
    for (const other of wall.sides) if (other.roomId !== edge.roomId) shared.add(other.roomId);
    const seen = wall.holes
      .map(({ opening, from }) => ({
        ...opening,
        ...edge,
        offset: rounded(side.end > side.start ? side.start + from : side.start - from - opening.width),
      }))
      .sort((a, b) => a.offset - b.offset);
    let pos = Math.min(side.start, side.end);
    for (const item of seen) {
      gaps.push({ from: pos, to: item.offset });
      openings.push(item);
      pos = item.offset + item.width;
    }
    gaps.push({ from: pos, to: Math.max(side.start, side.end) });
  }
  const gap = gaps.sort((a, b) => b.to - b.from - (a.to - a.from))[0];
  return { openings: openings.sort((a, b) => a.offset - b.offset), gap, shared };
}

export function withoutRoom(plan: FloorPlan, room: Outline): FloorPlan {
  const result = { ...plan, rooms: plan.rooms.filter((r) => r.id !== room.id) };
  if (!plan.openings) return result;
  // A surviving room must keep the other side of its door.
  const { walls } = wallLayout(plan);
  result.openings = plan.openings.flatMap((o) => {
    if (o.roomId !== room.id) return [o];
    const wall = walls.find((w) => w.holes.some((h) => h.opening.id === o.id));
    const other = wall?.sides.find((s) => s.roomId !== room.id);
    if (!wall || !other) return [];
    const side = { roomId: other.roomId, edge: other.edge };
    return edgeFeatures([wall], side).openings.filter((h) => h.id === o.id);
  });
  return result;
}

// Each slice is a solid part of the wall. A section below a lintel must leave
// the doorway open, while the bottom of a window still has its parapet.
export function wallBlocks(wall: Wall, height: number, thickness: number) {
  const blocks: { x0: number; x1: number; y0: number; y1: number }[] = [];
  function fill(x0: number, x1: number, y0: number, y1: number) {
    const top = Math.min(height, y1);
    if (top - y0 > epsilon && x1 - x0 > epsilon) blocks.push({ x0, x1, y0, y1: top });
  }
  let start = -thickness / 2;
  for (const { from, opening } of wall.holes) {
    const end = from + opening.width;
    fill(start, from, 0, height);
    fill(from, end, 0, opening.sill);
    fill(from, end, opening.sill + opening.height, height);
    start = end;
  }
  fill(start, wall.length + thickness / 2, 0, height);
  return blocks;
}
