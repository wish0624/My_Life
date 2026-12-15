// NanoDet-Plus 416 (OpenCV Zoo). Coordinates outside this adapter are relative to
// the decoded, upright source frame, never to the letterboxed model input.
export const side = 416;
export type Rect = { x: number; y: number; w: number; h: number };
export type Detection = { box: Rect; name: string; score: number };
type Tensor = { dims: readonly number[]; data: Float32Array };
const labels: Record<number, string> = {
  24: '背包',
  25: '雨伞',
  26: '手提包',
  28: '行李箱',
  39: '瓶子',
  40: '高脚杯',
  41: '杯子',
  42: '叉子',
  43: '餐刀',
  44: '勺子',
  45: '碗',
  56: '椅子',
  57: '沙发',
  58: '盆栽',
  59: '床',
  60: '桌子',
  61: '马桶',
  62: '显示屏',
  63: '笔记本电脑',
  64: '鼠标',
  65: '遥控器',
  66: '键盘',
  67: '手机',
  68: '微波炉',
  69: '烤箱',
  70: '烤面包机',
  71: '水槽',
  72: '冰箱',
  73: '书',
  74: '时钟',
  75: '花瓶',
  76: '剪刀',
  77: '玩偶',
  78: '吹风机',
  79: '牙刷',
};

export function letterbox(width: number, height: number): Rect {
  const scale = side / Math.max(width, height);
  const w = Math.max(1, Math.round(width * scale)),
    h = Math.max(1, Math.round(height * scale));
  return { x: Math.floor((side - w) / 2), y: Math.floor((side - h) / 2), w, h };
}

export function normalize(pixels: Uint8ClampedArray) {
  const n = side * side;
  if (pixels.length !== n * 4) throw new Error('图像尺寸异常。');
  const input = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    input[i] = (pixels[i * 4 + 2] - 103.53) / 57.375;
    input[i + n] = (pixels[i * 4 + 1] - 116.28) / 57.12;
    input[i + n * 2] = (pixels[i * 4] - 123.675) / 58.395;
  }
  return input;
}

// The four box edges each use an 8-bin distribution of distances from
// the grid point. Subtracting the maximum keeps the softmax finite.
function distance(values: Float32Array, offset: number) {
  let max = -Infinity;
  for (let i = 0; i < 8; i++) max = Math.max(max, values[offset + i]);
  let sum = 0,
    d = 0;
  for (let i = 0; i < 8; i++) {
    const p = Math.exp(values[offset + i] - max);
    sum += p;
    d += p * i;
  }
  return d / sum;
}

export function overlap(a: Rect, b: Rect) {
  const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return (w * h) / (a.w * a.h + b.w * b.h - w * h);
}
export function suppress(items: Detection[]) {
  const keep: Detection[] = [];
  for (const item of [...items].sort((a, b) => b.score - a.score)) {
    if (!keep.some((other) => overlap(item.box, other.box) > (item.name === other.name ? 0.36 : 0.6)))
      keep.push(item);
    if (keep.length >= 24) break;
  }
  return keep;
}

// Compare a frame with its reflection. Agreement helps recover small objects
// without treating every weak prediction as an item or counting the mirror twice.
export function consensus(first: Detection[], mirror: Detection[]) {
  const reflected = mirror.map(({ box, ...item }) => ({
    ...item,
    box: { ...box, x: Math.max(0, 1 - box.x - box.w) },
  }));
  const stable: Detection[] = [];
  for (const item of first) {
    const mate = reflected.find((other) => other.name === item.name && overlap(other.box, item.box) > 0.45);
    if (!mate) continue;
    const a = item.box,
      b = mate.box;
    const score = (item.score + mate.score) / 2;
    if (score >= 0.315)
      stable.push({
        name: item.name,
        score,
        box: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, w: (a.w + b.w) / 2, h: (a.h + b.h) / 2 },
      });
  }
  const unpaired = [...first, ...reflected].filter(
    (a) => a.score >= 0.48 && !stable.some((b) => overlap(a.box, b.box) > 0.4),
  );
  return suppress([...stable, ...unpaired]);
}

// Query a maximum of two crops, prioritising uncertain small objects. A
// repeated guess at a second scale is more useful than indiscriminately
// lowering the threshold. Crops lack context, so they cannot add objects.
function contains(outer: Rect, b: Rect) {
  return b.x >= outer.x && b.y >= outer.y && b.x + b.w <= outer.x + outer.w && b.y + b.h <= outer.y + outer.h;
}
const small = (item: Detection) => item.box.w * item.box.h < 0.055;
export function detailRegions(items: Detection[], crop: Rect, width: number, height: number) {
  const regions: Rect[] = [];
  const s = Math.min(crop.w, crop.h) * 0.78;
  if (s < side) return regions;
  for (const item of items) {
    if (item.score >= 0.45 || !small(item) || regions.some((r) => contains(r, item.box))) continue;
    const b = item.box;
    const x = Math.max(crop.x, Math.min(crop.x + crop.w - s, (b.x + b.w / 2) * width - s / 2));
    const y = Math.max(crop.y, Math.min(crop.y + crop.h - s, (b.y + b.h / 2) * height - s / 2));
    const r = { x: x / width, y: y / height, w: s / width, h: s / height };
    if (contains(r, b) && !regions.some((other) => overlap(r, other) > 0.55)) regions.push(r);
    if (regions.length === 2) break;
  }
  return regions;
}
export function refine(items: Detection[], details: { region: Rect; items: Detection[] }[]) {
  if (!details.length) return items;
  const keep: Detection[] = [];
  for (const item of items) {
    const views = details.filter((d) => contains(d.region, item.box));
    if (!small(item) || !views.length) {
      keep.push(item);
      continue;
    }
    const match = views
      .flatMap((d) => d.items)
      .filter((b) => item.name === b.name && overlap(item.box, b.box) > 0.25)
      .sort((a, b) => b.score - a.score)[0];
    if (match) keep.push(match.score > item.score ? match : item);
    else if (item.score >= 0.415) keep.push(item);
  }
  return suppress(keep);
}
const clamp = (p: number) => Math.min(1, Math.max(0, p));

export function decode(outputs: Tensor[], frame: Rect, threshold = 0.3) {
  const items: Detection[] = [];
  for (const stride of [8, 16, 32]) {
    const cols = side / stride;
    const find = (length: number) =>
      outputs.find((t) => t.dims[1] === cols * cols && t.dims[2] === length)?.data;
    const scores = find(80),
      edges = find(32);
    if (!scores || !edges) throw new Error('识别模型输出异常。');
    for (let i = 0; i < cols * cols; i++) {
      let score = threshold,
        kind = -1;
      for (let k = 0; k < 80; k++) {
        const s = scores[i * 80 + k];
        if (s > score) {
          score = s;
          kind = k;
        }
      }
      if (!labels[kind]) continue;
      const cx = (i % cols) * stride + (stride - 1) / 2,
        cy = Math.floor(i / cols) * stride + (stride - 1) / 2;
      const edge = (j: number) => distance(edges, i * 32 + j * 8) * stride;
      const x = clamp((cx - edge(0) - frame.x) / frame.w),
        y = clamp((cy - edge(1) - frame.y) / frame.h);
      const w = clamp((cx + edge(2) - frame.x) / frame.w) - x,
        h = clamp((cy + edge(3) - frame.y) / frame.h) - y;
      if (w >= 0.012 && h >= 0.012 && w * h < 0.97)
        items.push({ name: labels[kind], score, box: { x, y, w, h } });
    }
  }
  return suppress(items);
}
