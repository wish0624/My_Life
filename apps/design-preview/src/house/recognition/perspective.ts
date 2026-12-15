import { distance, type XY } from '../floorPlan';
import type { Raster } from './raster';

// Clockwise normalized source coordinates, starting at the paper's top left.
export type Quad = [XY, XY, XY, XY];
export const fullPage: Quad = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
const clip = (value: number) => Math.min(1, Math.max(0, value));
export function quadIssue(points: Quad) {
  for (const [i, [x, y]] of points.entries()) {
    const [u, v] = points[(i + 1) % 4],
      [a, b] = points[(i + 2) % 4];
    if (!Number.isFinite(x + y) || clip(x) !== x || clip(y) !== y) return '请将四角放在图片内。';
    if ((u - x) * (b - y) - (v - y) * (a - x) < 0.012 || Math.hypot(u - x, v - y) < 0.06)
      return '四角离得太近或交叉了，请按顺时针调整。';
  }
  return '';
}

// Fit y = ax + b from edge observations. A deterministic subset of pairs is
// enough for a coarse line. Refine with least squares on its inliers.
function fit(points: XY[], size: number) {
  if (points.length < size * 0.32) return;
  const step = Math.max(1, Math.floor(points.length / 24));
  let inliers: XY[] = [];
  for (let i = 0; i < points.length; i += step) {
    for (let j = i + step; j < points.length; j += step) {
      const [x, y] = points[i],
        [u, v] = points[j];
      if (u - x < size * 0.2) continue;
      const a = (v - y) / (u - x),
        b = y - a * x;
      if (Math.abs(a) > 0.9) continue;
      const support = points.filter(([s, t]) => Math.abs(a * s + b - t) < 2.3);
      if (support.length > inliers.length) inliers = support;
    }
  }
  if (inliers.length < Math.max(size * 0.26, points.length * 0.55)) return;
  let x = 0,
    y = 0,
    xx = 0,
    xy = 0;
  for (const [u, v] of inliers) {
    x += u;
    y += v;
    xx += u * u;
    xy += u * v;
  }
  const n = inliers.length;
  const a = (n * xy - x * y) / (n * xx - x * x);
  return { a, b: (y - a * x) / n };
}
export function findPage({ width: w, height: h, pixels }: Raster): Quad | null {
  const luma = new Uint8Array(w * h);
  const middle: number[] = [],
    edge: number[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const j = y * w + x;
      const v = (pixels[4 * j] * 77 + pixels[4 * j + 1] * 150 + pixels[4 * j + 2] * 29) >> 8;
      luma[j] = v;
      const xDist = Math.abs(x / w - 0.5),
        yDist = Math.abs(y / h - 0.5);
      if (xDist < 0.24 && yDist < 0.24) middle.push(v);
      if (xDist > 0.44 && yDist > 0.44) edge.push(v);
    }
  const median = (array: number[]) => array.sort((a, b) => a - b)[Math.floor(array.length / 2)];
  const paper = median(middle),
    desk = median(edge);
  if (Math.abs(paper - desk) < 36) return null;
  const cut = (paper + desk) / 2;
  function axis(horizontal: boolean) {
    const across = horizontal ? w : h,
      depth = horizontal ? h : w;
    const first: XY[] = [],
      last: XY[] = [];
    for (let i = 0; i < across; i++) {
      let start = -1,
        end = -1,
        n = 0;
      for (let j = 0; j < depth; j++) {
        const value = luma[horizontal ? j * w + i : i * w + j];
        n = (paper > desk ? value > cut : value < cut) ? n + 1 : 0;
        if (n >= 3) {
          if (start < 0) start = j - 2;
          end = j + 1;
        }
      }
      if (end - start > depth * 0.23) {
        first.push([i + 0.5, start]);
        last.push([i + 0.5, end]);
      }
    }
    return [fit(first, across), fit(last, across)];
  }
  const [top, bottom] = axis(true),
    [left, right] = axis(false);
  if (!top || !bottom || !left || !right) return null;
  function intersection(
    row: NonNullable<ReturnType<typeof fit>>,
    col: NonNullable<ReturnType<typeof fit>>,
  ): XY {
    const x = (col.a * row.b + col.b) / (1 - col.a * row.a);
    return [clip(x / w), clip((row.a * x + row.b) / h)];
  }
  const result: Quad = [
    intersection(top, left),
    intersection(top, right),
    intersection(bottom, right),
    intersection(bottom, left),
  ];
  return quadIssue(result) || result.every((p, i) => distance(p, fullPage[i]) < 0.015) ? null : result;
}
export function paperSize(q: Quad, width: number, height: number) {
  const length = (i: number, j: number) =>
    Math.hypot((q[j][0] - q[i][0]) * width, (q[j][1] - q[i][1]) * height);
  return { w: (length(0, 1) + length(3, 2)) / 2, h: (length(0, 3) + length(1, 2)) / 2 };
}

// Unit square -> photographed plane. Use the inverse mapping when sampling
// the new page so every destination pixel has exactly one source position.
export function projection(points: Quad) {
  const problem = quadIssue(points);
  if (problem) throw new Error(problem);
  const [[x, y], [u, v], [s, t], [a, b]] = points;
  const det = (u - s) * (b - t) - (a - s) * (v - t);
  const dx = x - u + s - a,
    dy = y - v + t - b;
  const g = (dx * (b - t) - (a - s) * dy) / det,
    k = ((u - s) * dy - dx * (v - t)) / det;
  return [u * (1 + g) - x, a * (1 + k) - x, x, v * (1 + g) - y, b * (1 + k) - y, y, g, k] as const;
}
export function project(matrix: ReturnType<typeof projection>, u: number, v: number): XY {
  const [a, b, c, d, e, f, g, k] = matrix;
  const r = 1 + g * u + k * v;
  return [(a * u + b * v + c) / r, (d * u + e * v + f) / r];
}
export async function rectify(
  source: Raster,
  points: Quad,
  aspect: number,
  signal: AbortSignal,
): Promise<Raster> {
  const matrix = projection(points);
  if (!(aspect >= 0.12 && aspect <= 8)) throw new Error('宽高比例超出范围，请调整纸张尺寸。');
  const size = paperSize(points, source.width, source.height);
  const long = Math.min(2400, Math.max(size.w, size.h));
  const width = Math.round(long * Math.min(1, aspect)),
    height = Math.round(long * Math.min(1, 1 / aspect));
  if (Math.min(width, height) < 48) throw new Error('选取的图纸太小，请使用分辨率更高的照片。');
  const pixels = new Uint8ClampedArray(width * height * 4),
    src = source.pixels;
  const sx = source.width,
    sy = source.height;
  let start = performance.now();
  for (let y = 0; y < height; y++) {
    if ((y & 15) === 0 && performance.now() - start > 14) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      start = performance.now();
    }
    signal.throwIfAborted();
    for (let x = 0; x < width; x++) {
      const [a, b] = project(matrix, (x + 0.5) / width, (y + 0.5) / height);
      const u = Math.max(0, Math.min(sx - 1, a * sx - 0.5)),
        v = Math.max(0, Math.min(sy - 1, b * sy - 0.5));
      const i = Math.floor(u),
        j = Math.floor(v),
        dx = u - i,
        dy = v - j;
      const tl = 4 * (j * sx + i),
        tr = tl + (i + 1 < sx ? 4 : 0),
        next = j + 1 < sy ? 4 * sx : 0;
      const out = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        const top = src[tl + c] * (1 - dx) + src[tr + c] * dx;
        const bottom = src[tl + c + next] * (1 - dx) + src[tr + c + next] * dx;
        pixels[out + c] = top * (1 - dy) + bottom * dy;
      }
      pixels[out + 3] = 255;
    }
  }
  return { width, height, pixels };
}
