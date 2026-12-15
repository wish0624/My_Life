import type { Rect } from './detect';

// Screenshots often contain portrait footage inside a player. Ignore matching
// wide, plain bars for inference, while showing and exporting the entire frame.
export function contentRect(canvas: HTMLCanvasElement): Rect {
  const { width: w, height: h } = canvas;
  const pixels = canvas.getContext('2d')!.getImageData(0, 0, w, h).data;
  const bars = (vertical: boolean) => {
    const span = vertical ? w : h,
      across = vertical ? h : w;
    const line = (d: number) => {
      const index = (u: number) => 4 * (vertical ? d + u * w : d * w + u);
      const mid = index(Math.floor(across / 2));
      if (Math.max(pixels[mid], pixels[mid + 1], pixels[mid + 2]) > 64) return false;
      let score = 0;
      for (let i = 0; i < 48; i++) {
        const j = index(Math.floor(((i + 1) / 49) * across));
        if (
          Math.abs(pixels[j] - pixels[mid]) +
            Math.abs(pixels[j + 1] - pixels[mid + 1]) +
            Math.abs(pixels[j + 2] - pixels[mid + 2]) <
          20
        )
          score++;
      }
      return score >= 43;
    };
    let count = 0;
    while (count < span * 0.36 && line(count) && line(span - 1 - count)) count++;
    return count >= span * 0.11 && count < span * 0.36 ? count : 0;
  };
  const x = bars(true),
    y = bars(false);
  return { x, y, w: w - 2 * x, h: h - 2 * y };
}

export function sampleTimes(duration: number) {
  if (!Number.isFinite(duration) || duration <= 0) throw new Error('没有可读的视频时长。');
  const end = Math.max(0, duration - 0.06);
  const times = new Set([0, 0.33, 0.75, 1.25].filter((t) => t <= end));
  const count = Math.min(26, Math.max(1, Math.ceil(duration / 0.32)));
  for (let i = 1; i <= count; i++) times.add(Math.round(((end * i) / count) * 1000) / 1000);
  return [...times].sort((a, b) => a - b).filter((t, i, all) => !i || t - all[i - 1] > 0.06);
}

export type Probe = { time: number; pixels: Uint8ClampedArray; detail: number };
export function probe(video: HTMLVideoElement, ctx: CanvasRenderingContext2D, time: number): Probe {
  const { width, height } = ctx.canvas;
  ctx.drawImage(video, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height).data;
  let contrast = 0;
  for (let i = 0; i < pixels.length - 4 * width; i += 4) {
    contrast += Math.abs(pixels[i + 1] - pixels[i + 5]) + Math.abs(pixels[i + 1] - pixels[i + width * 4 + 1]);
  }
  return { time, pixels, detail: contrast / (width * height) };
}
function difference(a: Probe, b: Probe) {
  let sum = 0;
  for (let i = 0; i < a.pixels.length; i += 4) {
    sum +=
      Math.abs(a.pixels[i] - b.pixels[i]) +
      Math.abs(a.pixels[i + 1] - b.pixels[i + 1]) +
      Math.abs(a.pixels[i + 2] - b.pixels[i + 2]);
  }
  return (sum * 4) / (a.pixels.length * 3);
}

// Farthest-point sampling in thumbnail space gives brief cuts a chance even
// when most of the clip shows one static view. Never infer inventory counts.
export function distinctFrames(probes: Probe[], limit = 8) {
  const useful = probes.filter((p) => p.detail >= 4);
  if (!useful.length) return probes.slice(0, 1).map((p) => p.time);
  const chosen = [useful[0]];
  while (chosen.length < limit) {
    let best = 10,
      next: Probe | undefined;
    for (const p of useful) {
      const apart = Math.min(...chosen.map((q) => difference(p, q)));
      const score = apart * Math.min(1, p.detail / 12);
      if (score > best) {
        best = score;
        next = p;
      }
    }
    if (!next) break;
    chosen.push(next);
  }
  return chosen.map((p) => p.time).sort((a, b) => a - b);
}

export function timestamp(seconds: number) {
  const ticks = Math.round(seconds * 100);
  return (
    Math.floor(ticks / 6000) +
    ':' +
    String(Math.floor(ticks / 100) % 60).padStart(2, '0') +
    '.' +
    String(ticks % 100).padStart(2, '0')
  );
}
