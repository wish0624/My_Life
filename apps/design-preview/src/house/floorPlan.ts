import { wallLayout } from './walls';
export type Opening = {
  id: string;
  roomId: string;
  edge: number;
  kind: 'door' | 'window';
  offset: number;
  width: number;
  height: number;
  sill: number;
};
export type XY = [number, number];
export type Outline = { id: string; name: string; points: XY[] };
export type FloorPlan = {
  width: number;
  height: number; // drawing coordinates, independent of screen resolution
  photo?: string;
  scale: number; // metres per drawing unit, zero while awaiting calibration
  ceiling: number;
  rooms: Outline[];
  openings?: Opening[];
  thickness?: number;
};

export const blankPlan = (): FloorPlan => ({ width: 1200, height: 900, scale: 0.01, ceiling: 2.8, rooms: [] });
export const samplePlan = (): FloorPlan => ({
  ...blankPlan(),
  width: 860,
  height: 660,
  thickness: 0.16,
  // Dimensions from tools/house/lake.py, with the partition centre lines at 4.88 and 3.06 m.
  openings: [
    { id: 'entry', roomId: 'living', edge: 3, kind: 'door', offset: 4.77, width: 1.06, height: 2.28, sill: 0 },
    { id: 'study-entry', roomId: 'living', edge: 1, kind: 'door', offset: 1.85, width: 1, height: 2.26, sill: 0 },
    {
      id: 'bedroom-entry',
      roomId: 'living',
      edge: 1,
      kind: 'door',
      offset: 3.32,
      width: 1,
      height: 2.26,
      sill: 0,
    },
    {
      id: 'living-west',
      roomId: 'living',
      edge: 3,
      kind: 'window',
      offset: 0.52,
      width: 3.37,
      height: 2.35,
      sill: 0.23,
    },
    {
      id: 'living-north',
      roomId: 'living',
      edge: 0,
      kind: 'window',
      offset: 0.72,
      width: 2.76,
      height: 2.17,
      sill: 0.38,
    },
    {
      id: 'living-south',
      roomId: 'living',
      edge: 2,
      kind: 'window',
      offset: 1.63,
      width: 2.12,
      height: 2.07,
      sill: 0.48,
    },
    {
      id: 'study-north',
      roomId: 'study',
      edge: 0,
      kind: 'window',
      offset: 0.53,
      width: 2.21,
      height: 1.77,
      sill: 0.78,
    },
    {
      id: 'bedroom-east',
      roomId: 'bedroom',
      edge: 1,
      kind: 'window',
      offset: 0.76,
      width: 2.35,
      height: 2.05,
      sill: 0.48,
    },
    {
      id: 'bedroom-south',
      roomId: 'bedroom',
      edge: 2,
      kind: 'window',
      offset: 0.83,
      width: 1.89,
      height: 1.76,
      sill: 0.76,
    },
  ],
  rooms: [
    {
      id: 'living',
      name: '客厅',
      points: [
        [0, 0],
        [488, 0],
        [488, 660],
        [0, 660],
      ],
    },
    {
      id: 'study',
      name: '书房',
      points: [
        [488, 0],
        [860, 0],
        [860, 306],
        [488, 306],
      ],
    },
    {
      id: 'bedroom',
      name: '卧室',
      points: [
        [488, 306],
        [860, 306],
        [860, 660],
        [488, 660],
      ],
    },
  ],
});
export const distance = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const next = (points: XY[], i: number) => points[(i + 1) % points.length];
export const area = (points: XY[], scale: number) =>
  (Math.abs(
    points.reduce((sum, [x, y], i) => {
      const [u, v] = next(points, i);
      return sum + x * v - y * u;
    }, 0),
  ) *
    scale *
    scale) /
  2;

function side([x, y]: XY, [u, v]: XY, [a, b]: XY) {
  const cross = (u - x) * (b - y) - (v - y) * (a - x);
  return Math.abs(cross) < 1e-7 ? 0 : Math.sign(cross);
}
function onEdge(a: XY, b: XY, c: XY) {
  return side(a, b, c) === 0 && distance(a, c) + distance(c, b) <= distance(a, b) + 1e-7;
}
function crosses(a: XY, b: XY, c: XY, d: XY) {
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}
function simple(p: XY[]) {
  return p.every((a, i) => {
    const b = next(p, i);
    return p.every(
      (c, j) => i === j || (i + 1) % p.length === j || (!onEdge(a, b, c) && !crosses(a, b, c, next(p, j))),
    );
  });
}
// Shared boundaries are legal. Compare open interior spans between vertex heights
// to also catch coincident outlines and partial collinear overlaps.
function spans(points: XY[], y: number) {
  const xs: number[] = [];
  points.forEach(([x, a], i) => {
    const [u, b] = next(points, i);
    if (a > y !== b > y) xs.push(x + ((u - x) * (y - a)) / (b - a));
  });
  return xs.sort((a, b) => a - b);
}
function overlaps(p: XY[], q: XY[]) {
  if (p.some((a, i) => q.some((b, j) => crosses(a, next(p, i), b, next(q, j))))) return true;
  const ys = [...new Set([...p, ...q].map((a) => a[1]))].sort((a, b) => a - b);
  for (let k = 1; k < ys.length; k++) {
    const y = (ys[k - 1] + ys[k]) / 2;
    const a = spans(p, y),
      b = spans(q, y);
    for (let i = 0; i < a.length; i += 2)
      for (let j = 0; j < b.length; j += 2)
        if (Math.max(a[i], b[j]) + 1e-7 < Math.min(a[i + 1], b[j + 1])) return true;
  }
  return false;
}

export function planIssue(plan: FloorPlan) {
  const { rooms, scale, width, height } = plan;
  if (!Number.isFinite(scale) || scale < 0 || scale > 300 || !(width >= 1 && height >= 1))
    return '请检查图纸尺寸和比例。';
  if (!(plan.ceiling >= 2 && plan.ceiling <= 6)) return '层高须在 2 至 6 米之间。';
  if (plan.thickness !== undefined && !(plan.thickness >= 0.06 && plan.thickness <= 0.5))
    return '墙厚须在 6 至 50 厘米之间。';
  if ((plan.openings?.length ?? 0) > 128) return '一张图最多 128 个洞口。';
  if (Math.max(width, height) > 10000) return '图纸范围过大，请先校准尺寸。';
  if (rooms.length > 32) return '一张图最多绘制 32 个房间。';
  if (!scale && rooms.length) return '请先校准尺寸。';
  if (Math.max(width, height) * scale > 300) return '图纸跨度超过 300 米，请检查校准长度。';
  for (const [i, r] of rooms.entries()) {
    if (r.points.length < 3 || r.points.length > 64) return '一个房间需要 3 至 64 个墙角。';
    if (r.points.some(([x, y]) => !(x >= 0 && y >= 0 && x <= width && y <= height)))
      return '请将墙角放在图纸范围内。';
    if (r.points.some((a, j) => distance(a, next(r.points, j)) * scale < 0.05)) return '相邻墙角至少相距 5 厘米。';
    if (!simple(r.points)) return '墙线相交或折回，请调整墙角。';
    if (area(r.points, scale) < 0.1) return '房间面积需达到 0.1 平方米。';
    for (let j = 0; j < i; j++) {
      const other = rooms[j];
      if (other.id === r.id || other.name === r.name) return '房间编号或名称重复。';
      if (overlaps(r.points, other.points)) return '房间有重叠，请调整边界。';
    }
  }
  return plan.openings?.length ? wallLayout(plan).issue : '';
}
