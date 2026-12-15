import type { XY } from '../floorPlan';
import { area } from '../floorPlan';
import { winding } from '../architecture';
import type { Line } from './lines';

type Ring = { points: XY[]; area: number };

// Form the planar graph on stroke intersections. A T junction splits the
// shared edge for walking the faces, but it needn't add a corner to both rooms.
export function faces(xs: Line[], ys: Line[], metre: number) {
  const cols = xs.length;
  const nodes = xs.length * ys.length;
  const edges = new Uint8Array(nodes);
  const directions = [1, cols, -1, -cols]; // right, down, left, up
  const point = (i: number): XY => [xs[i % cols].at, ys[Math.floor(i / cols)].at];
  function link(i: number, dir: number, line: Line, a: Line, b: Line) {
    const margin = Math.max(1.1, 0.04 * metre);
    if (
      !line.spans.some((s) => s.start <= a.at + a.width / 2 + margin && s.end >= b.at - b.width / 2 - margin)
    )
      return;
    edges[i] |= 1 << dir;
    edges[i + directions[dir]] |= 1 << (dir + 2);
  }
  for (let y = 0; y < ys.length; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      if (x + 1 < cols) link(i, 0, ys[y], xs[x], xs[x + 1]);
      if (y + 1 < ys.length) link(i, 1, xs[x], ys[y], ys[y + 1]);
    }
  }
  // Peel free endpoints. A stray furniture line or a dimension tick must not
  // produce a self-returning spike in a room polygon.
  const loose: number[] = [];
  const isEnd = (v: number) => v > 0 && (v & (v - 1)) === 0;
  edges.forEach((value, i) => {
    if (isEnd(value)) loose.push(i);
  });
  while (loose.length) {
    const v = loose.pop()!;
    if (!edges[v]) continue;
    const dir = Math.log2(edges[v]);
    const n = v + directions[dir];
    edges[n] &= ~(1 << (dir + 2) % 4);
    edges[v] = 0;
    if (isEnd(edges[n])) loose.push(n);
  }
  const visited = new Uint8Array(nodes);
  const rings: Ring[] = [];
  let skipped = 0;
  for (let i = 0; i < nodes; i++) {
    for (let initial = 0; initial < 4; initial++) {
      if (!(edges[i] & (1 << initial)) || visited[i] & (1 << initial)) continue;
      let here = i,
        dir = initial;
      const points: XY[] = [];
      // Keep the interior on the right; a closed exterior is counterclockwise.
      do {
        visited[here] |= 1 << dir;
        here += directions[dir];
        const available = edges[here];
        const turn = (dir + 1) % 4;
        const next = available & (1 << turn) ? turn : available & (1 << dir) ? dir : (dir + 3) % 4;
        if (dir !== next) points.push(point(here));
        dir = next;
      } while (!(visited[here] & (1 << dir)));
      if (here !== i || dir !== initial || points.length < 4 || winding(points) !== 1) continue;
      const size = area(points, 1 / metre);
      if (size < 0.48) continue;
      if (points.length > 64 || new Set(points.map((p) => p.join(','))).size !== points.length) {
        skipped++;
        continue;
      }
      // Choose a reproducible starting corner and display order.
      const first = points.reduce(
        (k, p, j) => (p[1] < points[k][1] || (p[1] === points[k][1] && p[0] < points[k][0]) ? j : k),
        0,
      );
      rings.push({ points: [...points.slice(first), ...points.slice(0, first)], area: size });
    }
  }
  return { rings: rings.sort((a, b) => b.area - a.area), skipped };
}
