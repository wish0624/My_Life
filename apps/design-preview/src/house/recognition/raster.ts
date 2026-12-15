// Pixels are sampled at their centres. Geometry is expressed in image coordinates
// (0 is the left/top edge), so even-width strokes have exact integer centrelines.
export type Raster = { width: number; height: number; pixels: Uint8ClampedArray };
export type Mask = { width: number; height: number; ink: Uint8Array };
export type Sensitivity = 'normal' | 'thick' | 'thin';

function percentile(histogram: Uint32Array, total: number) {
  for (let i = 0; i < 256; i++) if ((total -= histogram[i]) <= 0) return i;
  return 255;
}

export function binarize({ width: w, height: h, pixels }: Raster, preset: Sensitivity): Mask {
  if (w < 48 || h < 48 || w * h > 1800 ** 2 || pixels.length !== w * h * 4)
    throw new Error('图纸太小或过窄，请换一张更清晰的正视图。');
  const hist = new Uint32Array(256);
  const ink = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < ink.length; i++, j += 4) {
    const gray = (pixels[j] * 77 + pixels[j + 1] * 150 + pixels[j + 2] * 29) >> 8;
    const color = 255 - Math.round((255 - gray) * (pixels[j + 3] / 255));
    hist[color]++;
    ink[i] = color;
  }
  // Also handle light ink on dark CAD exports. Ignore the outlying 0.3% at
  // either end so a stray speck or a highlight cannot set the paper contrast.
  const inverse = percentile(hist, ink.length / 2) < 120;
  const lo = percentile(hist, ink.length * 0.003);
  const hi = percentile(hist, ink.length * 0.997);
  if (hi - lo < 20) throw new Error('线条对比度不足，请换用墙线清晰的户型图。');
  const contrast = preset === 'thin' ? 0.74 : preset === 'thick' ? 0.41 : 0.56;
  const level = inverse ? hi - (hi - lo) * contrast : lo + (hi - lo) * contrast;
  let count = 0;
  for (let i = 0; i < ink.length; i++) {
    ink[i] = +(inverse ? ink[i] > level : ink[i] < level);
    count += ink[i];
  }
  if (count > 0.45 * ink.length) throw new Error('深色区域太多，请裁去背景，保留清晰的平面图。');
  return { width: w, height: h, ink };
}

// A slightly tilted scan spreads every long wall over many rows. With the
// correct rotation, the projections of its edges have a sharp, measurable peak.
// Sample a bounded number of edge pixels and refine near the best half degree.
export function deskewAngle({ width: w, height: h, ink }: Mask) {
  const points: number[] = [];
  const step = Math.max(1, Math.floor((w * h) / 950000));
  for (let y = 1; y < h - 1; y += step) {
    for (let x = 1; x < w - 1; x++) {
      const i = x + y * w;
      if (!ink[i]) continue;
      if (!ink[i - w] || !ink[i + w]) points.push(x, y);
      if (!ink[i - 1] || !ink[i + 1]) points.push(-y, x);
      if (points.length > 240000) return 0;
    }
  }
  if (points.length < 400) return 0;
  const stride = 2 * Math.ceil(points.length / 40000);
  const offset = Math.max(w, h);
  const bins = new Uint32Array(offset * 3 + 2);
  function score(degrees: number) {
    const slope = Math.tan((degrees * Math.PI) / 180);
    bins.fill(0);
    let total = 0;
    for (let i = 0; i < points.length; i += stride) {
      const bin = offset + Math.round(points[i + 1] + slope * points[i]);
      total += bins[bin]++;
    }
    return total;
  }
  let best = 0;
  const flat = score(0);
  let peak = flat;
  const tryAngle = (d: number) => {
    const s = score(d);
    if (s > peak) {
      best = d;
      peak = s;
    }
  };
  for (let i = -14; i <= 14; i++) tryAngle(i / 2);
  const near = best;
  for (let i = -9; i <= 9; i++) tryAngle(near + i * 0.05);
  return peak > 1.24 * flat && Math.abs(best) >= 0.15 ? (best * Math.PI) / 180 : 0;
}

export function rotatedSize(width: number, height: number, angle: number) {
  const c = Math.cos(angle),
    s = Math.abs(Math.sin(angle));
  return { width: Math.ceil(width * c + height * s), height: Math.ceil(width * s + height * c) };
}

export function rotateMask(mask: Mask, angle: number): Mask {
  if (!angle) return mask;
  const { width: w, height: h } = mask;
  const { width, height } = rotatedSize(w, h, angle);
  const ink = new Uint8Array(width * height);
  const c = Math.cos(angle),
    s = Math.sin(angle);
  for (let y = 0; y < height; y++) {
    const dy = y + 0.5 - height / 2;
    for (let x = 0; x < width; x++) {
      const dx = x + 0.5 - width / 2;
      const u = Math.floor(dx * c + dy * s + w / 2);
      const v = Math.floor(dy * c - dx * s + h / 2);
      if (u >= 0 && u < w && v >= 0 && v < h) ink[y * width + x] = mask.ink[u + v * w];
    }
  }
  return { width, height, ink };
}
