export const rooms = { plan: '全景', living: '客厅', bedroom: '卧室', study: '书房' };
export type View = keyof typeof rooms;
export type RoomKey = Exclude<View, 'plan'>;
export type Point = [number, number, number];
export type Shot = { from: Point; to: Point; fov?: number };
export type Cabinet = { room: RoomKey; label: string; dot: Point; shot: Shot };

// The same metric coordinate system as tools/house/lake.py. The visual furniture
// is stationary in this sample. Only stable IDs link it to the inventory.
export const cabinets: Record<string, Cabinet> = {
  'window-cabinet': {
    room: 'study',
    label: '窗边胡桃木五斗柜',
    dot: [7.11, 0.61, 2.4],
    shot: { from: [7.352, 1.779, 1.594], to: [7.099, 0.612, 2.341], fov: 47 },
  },
  'oak-bookcase': {
    room: 'study',
    label: '靠墙橡木书柜',
    dot: [8.215, 1.31, 1.2],
    shot: { from: [6.23, 1.36, 1.97], to: [8.25, 1.06, 1.22], fov: 64 },
  },
  'wall-pegboard': {
    room: 'study',
    label: '木质洞洞板',
    dot: [7.1, 1.64, 2.85],
    shot: { from: [7.32, 1.53, 1.24], to: [7.1, 1.52, 2.89], fov: 48 },
  },
  'rolling-cart': {
    room: 'study',
    label: '滚轮小推车',
    dot: [5.46, 0.69, 1.21],
    shot: { from: [6.55, 1.13, 1.96], to: [5.3, 0.52, 1.21], fov: 53 },
  },
  'living-sideboard': {
    room: 'living',
    label: '低矮胡桃木边柜',
    dot: [4.259, 0.41, 5.45],
    shot: { from: [3.65, 1.755, 5.135], to: [4.22, 0.347, 5.45], fov: 53 },
  },
  'living-trunk': {
    room: 'living',
    label: '燕麦棉麻储物箱',
    dot: [2.66, 0.36, 5.84],
    shot: { from: [3.135, 1.664, 5.445], to: [2.68, 0.417, 6.129], fov: 55 },
  },
  closet: {
    room: 'bedroom',
    label: '卧室衣柜',
    dot: [5.59, 1.27, 5.49],
    shot: { from: [7.04, 1.38, 6.18], to: [5.32, 1.23, 5.49], fov: 79 },
  },
};
export function focusedShot(key: string, layer: number, box: string, hit: string): Shot {
  if (key === 'oak-bookcase') {
    if (box === 'box-tech') return { from: [7.672, 2.218, 1.758], to: [8.12, 1.508, 1.652], fov: 47 };
    if (hit && layer === 0) return { from: [7.34, 2.024, 1.287], to: [8.421, 1.94, 1.132], fov: 47 };
    if (hit && layer === 2) return { from: [7.44, 1.086, 1.767], to: [8.395, 0.713, 1.614], fov: 49 };
  }
  if (key === 'rolling-cart' && hit) {
    return layer === 0
      ? { from: [6.021, 1.465, 1.528], to: [5.24, 0.759, 1.16], fov: 44 }
      : { from: [6.045, 0.643, 1.601], to: [5.24, 0.24, 1.17], fov: 44 };
  }
  if (key === 'living-sideboard' && hit) {
    const z = layer === 0 ? 5.223 : 5.704;
    return { from: [3.87, 1.333, z - 0.127], to: [4.177, 0.318, z], fov: 43 };
  }
  return cabinets[key].shot;
}

export const visits: Record<RoomKey, Shot> = {
  living: { from: [4.22, 1.5, 2.64], to: [1.5, 1.05, 5.1], fov: 67 },
  bedroom: { from: [6.18, 1.44, 6.19], to: [7.085, 1.05, 3.8], fov: 68 },
  study: { from: [5.53, 1.47, 2.47], to: [7.24, 1.12, 0.98], fov: 71 },
};
export const centres: Record<RoomKey, Point> = {
  living: [2.28, 0.74, 3.63],
  bedroom: [7.07, 0.94, 4.93],
  study: [6.82, 1.16, 1.37],
};
export function roomAt(x: number, z: number): RoomKey {
  return x < 4.88 ? 'living' : z < 3.06 ? 'study' : 'bedroom';
}

const solids = [
  [4.8, 0, 4.96, 1.88],
  [4.8, 2.82, 4.96, 3.35],
  [4.8, 4.29, 4.96, 6.6],
  [4.96, 2.98, 8.6, 3.14],
  [0.42, 3.27, 1.62, 6.21],
  [2.14, 5.85, 3.19, 6.38],
  [4.27, 4.5, 4.8, 6.42],
  [4.377, 0.37, 4.8, 1.71],
  [1.05, 0.906, 3.15, 1.94],
  [5, 0.844, 5.52, 1.612],
  [5.77, 0.19, 7.612, 0.923],
  [8.2, 0.38, 8.6, 2.06],
  [6.267, 2.404, 7.94, 2.95],
  [4.96, 4.489, 5.59, 6.49],
  [6.23, 3.14, 8.03, 5.44],
  [5.8, 3.14, 8.48, 3.74],
];
const round = [
  [2.46, 4.7, 0.615],
  [2.44, 5.51, 0.31],
  [1.03, 2.83, 0.19],
  [3.99, 6.19, 0.23],
  [0.49, 0.41, 0.26],
  [5.37, 0.35, 0.22],
  [6.622, 1.403, 0.28],
  [1.58, 0.77, 0.269],
  [2.62, 0.77, 0.269],
  [1.58, 2.06, 0.269],
  [2.62, 2.06, 0.269],
];
export function passable(x: number, z: number) {
  const radius = 0.147;
  if (x < radius || z < radius || x > 8.6 - radius || z > 6.6 - radius) return false;
  for (const [x1, z1, x2, z2] of solids) {
    const dx = Math.max(x1 - x, 0, x - x2),
      dz = Math.max(z1 - z, 0, z - z2);
    if (dx * dx + dz * dz < radius * radius) return false;
  }
  return !round.some(([a, b, r]) => (x - a) ** 2 + (z - b) ** 2 < (radius + r) ** 2);
}

export type LocationXZ = { x: number; z: number };

// Route only when the straight line to a tapped floor position is obstructed.
// A cached 10 cm grid covers this fixed prototype. The smoothed segments and
// the actual movement both enforce the same clearance as keyboard walking.
function clearLine(a: LocationXZ, b: LocationXZ) {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const count = Math.ceil(Math.hypot(dx, dz) / 0.025);
  for (let i = 1; i < count; i++) if (!passable(a.x + (dx * i) / count, a.z + (dz * i) / count)) return false;
  return true;
}
const columns = 87,
  rows = 67;
const pointAt = (i: number) => ({ x: (i % columns) / 10, z: Math.floor(i / columns) / 10 });
const gridIndex = (p: LocationXZ) => Math.round(p.x * 10) + columns * Math.round(p.z * 10);
let grid: Uint8Array | undefined;

export function findWalk(start: LocationXZ, goal: LocationXZ): LocationXZ[] {
  if (!passable(start.x, start.z) || !passable(goal.x, goal.z)) return [];
  if (clearLine(start, goal)) return [goal];
  grid ??= Uint8Array.from({ length: columns * rows }, (_, i) => {
    const p = pointAt(i);
    return Number(passable(p.x, p.z));
  });
  const nearest = (p: LocationXZ) => {
    const i = gridIndex(p);
    const neighbours = [0, 1, -1, columns, -columns, columns + 1, columns - 1, 1 - columns, -1 - columns];
    return neighbours.map((step) => i + step).find((i) => grid![i] && clearLine(p, pointAt(i)));
  };
  const from = nearest(start),
    to = nearest(goal);
  if (from === undefined || to === undefined) return [];
  const route = new Int16Array(grid.length).fill(-1);
  route[from] = from;
  const queue = [from];
  for (let i = 0; i < queue.length && route[to] < 0; i++) {
    const cell = queue[i];
    for (const next of [cell + 1, cell - 1, cell + columns, cell - columns]) {
      if (route[next] === -1 && grid[next] && clearLine(pointAt(cell), pointAt(next))) {
        route[next] = cell;
        queue.push(next);
      }
    }
  }
  if (route[to] < 0) return [];
  const path = [goal];
  for (let i = to; ; i = route[i]) {
    path.push(pointAt(i));
    if (i === from) break;
  }
  const waypoints: LocationXZ[] = [];
  let previous = start;
  for (let i = path.length - 1; i >= 0; i--) {
    if (i === 0 || !clearLine(previous, path[i - 1])) {
      previous = path[i];
      waypoints.push(previous);
    }
  }
  return waypoints;
}
