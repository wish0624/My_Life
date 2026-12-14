import type { Furniture, FurnitureKind } from './inventory';

export const STUDIO_W = 8.4;
export const STUDIO_D = 7.4;
export function furnitureFootprint(kind: FurnitureKind): [number, number, number] {
  switch (kind) {
    case 'bookcase': return [1.80, 2.62, 0.58];
    case 'sideboard': return [2.56, 1.08, 0.72];
    case 'pegboard': return [1.92, 1.18, 0.14];
    case 'cart': return [0.96, 1.04, 0.64];
    case 'trunk': return [1.44, 0.66, 0.74];
  }
}
export type Placement = Pick<Furniture, 'id' | 'kind' | 'turn' | 'x' | 'z'>;
export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const round = (v: number) => Number(v.toFixed(2));
function halfSize(f: Placement) {
  const [w, , d] = furnitureFootprint(f.kind);
  return f.turn % 2 ? [d / 2, w / 2] : [w / 2, d / 2];
}

export function constrain(f: Placement) {
  const wall = f.kind === 'pegboard';
  const turn = wall ? (f.x < f.z ? 3 : 0) : f.turn;
  const [dx, dz] = halfSize({ ...f, turn });
  return {
    x: wall && turn === 3 ? .16 : round(clamp(f.x, dx + .12, STUDIO_W - dx - .12)),
    z: wall && turn === 0 ? .16 : round(clamp(f.z, dz + .12, STUDIO_D - dz - .12)),
    turn,
  };
}

export function collision(f: Placement, list: Furniture[]) {
  const [dx, dz] = halfSize(f);
  return list.find(other => {
    if (other.id === f.id) return false;
    const [ox, oz] = halfSize(other);
    if (f.kind === 'pegboard' || other.kind === 'pegboard') {
      // Wall-mounted panels can hang above a low chest but not behind a full-height bookcase.
      const tall = f.kind === 'pegboard' ? other.kind : f.kind;
      if (!['bookcase', 'pegboard'].includes(tall)) return false;
    }
    return Math.abs(f.x - other.x) < dx + ox + .04 && Math.abs(f.z - other.z) < dz + oz + .04;
  });
}

export function positionFurniture(f: Furniture, list: Furniture[], nearest = false) {
  if (![f.x, f.z, f.turn].every(Number.isFinite)) throw new Error('请填写有效坐标。');
  Object.assign(f, constrain(f));
  const obstacle = collision(f, list);
  if (!obstacle) return;
  if (nearest) {
    let score = Infinity;
    let best;
    for (let x = 0; x <= STUDIO_W; x += .25) {
      for (let z = 0; z <= STUDIO_D; z += .25) {
        const pt = constrain({ ...f, x, z });
        const dist = (f.x - pt.x) ** 2 + (f.z - pt.z) ** 2;
        if (dist >= score || collision({ ...f, ...pt }, list)) continue;
        score = dist; best = pt;
      }
    }
    if (best) { Object.assign(f, best); return; }
  }
  throw new Error('这里与「' + obstacle.name + '」重叠，请换个位置。');
}

export function positionPin(f: Furniture, list: Furniture[], hx: number, hy: number) {
  if (!Number.isFinite(hx) || !Number.isFinite(hy)) throw new Error('请填写有效的光点坐标。');
  const x = round(clamp(hx, 3, 97));
  const y = round(clamp(hy, 3, 97));
  const obstacle = list.find(other => other.id !== f.id && Math.hypot((other.hx ?? 50) - x, (other.hy ?? 55) - y) < 4);
  if (obstacle) throw new Error('光点离「' + obstacle.name + '」太近，请稍微移开。');
  f.hx = x; f.hy = y;
}

export function nextPin(list: Furniture[]) {
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 8; c++) {
      const hx = 10 + 11 * ((c + 3) % 8), hy = 12 + 15 * ((r + 3) % 6);
      if (list.every(f => Math.hypot(hx - (f.hx ?? 50), hy - (f.hy ?? 55)) > 9)) return { hx, hy };
    }
  }
  throw new Error('光点已满，请在实景房间内自行选择空白位置。');
}
