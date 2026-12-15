import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: ['detect', 'frames', 'review', 'pins', 'zoom']
      .map((name) => "export * from './src/house/vision/" + name + "'")
      .join('\n'),
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
});
const {
  decode,
  normalize,
  letterbox,
  consensus,
  refine,
  sampleTimes,
  distinctFrames,
  contentRect,
  pins,
  drawRect,
  transform,
  groups,
  observations,
  amend,
  newMark,
  matches,
  link,
  contain,
  gesture,
  reposition,
  fit,
  maxZoom,
} = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64')
);
const box = { x: 0.125, y: 0.25, w: 0.25, h: 0.25 };
const sofa = { name: '沙发', box, score: 0.67 };
test('Pinching preserves the source point, clamps the edges and resets on fit', () => {
  const rect = { width: 368, height: 648 };
  const image = { width: 360, height: 640 };
  const base = contain(image, rect);
  assert.deepEqual(base, { width: 364.5, height: 648 });
  const touches = new Map([
    [0, { x: -100, y: -20 }],
    [1, { x: 20, y: 40 }],
  ]);
  const before = gesture(touches);
  touches.set(1, { x: 130, y: 120 });
  const after = gesture(touches);
  const v = reposition(rect, image, fit, after.span / before.span, before, after);
  assert.ok(Math.abs((after.x - v.x) / v.zoom - before.x) < 1e-8);
  assert.ok(Math.abs((after.y - v.y) / v.zoom - before.y) < 1e-8);
  const end = reposition(rect, image, v, 100, fit, { x: -10000, y: 10000 });
  assert.equal(end.zoom, maxZoom);
  assert.equal(end.x, (rect.width - base.width * maxZoom) / 2);
  assert.equal(end.y, (base.height * maxZoom - rect.height) / 2);
  assert.deepEqual(reposition(rect, image, end, 0.01), fit);
});
test('The pinned local model matches the OpenCV Zoo release, byte for byte', async () => {
  const model = await readFile('public/assets/vision/nanodet-2022nov.onnx');
  assert.equal(
    createHash('sha256').update(model).digest('hex'),
    '4b82da9944b88577175ee23a459dce2e26e6e4be573def65b1055dc2d9720186',
  );
});
test('NanoDet BGR channels, asymmetric padding, DFL edges, non-household suppression and output order', () => {
  const p = new Uint8ClampedArray(416 ** 2 * 4);
  p.set([155, 73, 27, 255]);
  const input = normalize(p);
  assert.ok(Math.abs(input[0] - (27 - 103.53) / 57.375) < 1e-6);
  assert.ok(Math.abs(input[416 ** 2 * 2] - (155 - 123.675) / 58.395) < 1e-6);
  assert.deepEqual(letterbox(1600, 900), { x: 0, y: 91, w: 416, h: 234 });
  assert.deepEqual(letterbox(600, 900), { x: 69, y: 0, w: 277, h: 416 });
  const tensors = [13, 26, 52].flatMap((cols) =>
    [32, 80].map((n) => ({
      dims: [1, cols * cols, n],
      data: new Float32Array(cols * cols * n),
    })),
  );
  const index = 13 * 6 + 6;
  for (let i = 0; i < 4; i++) tensors[0].data[index * 32 + i * 8 + 2] = 200;
  tensors[1].data[index * 80 + 57] = 0.61;
  const [item] = decode(tensors, letterbox(1600, 900));
  assert.equal(item.name, '沙发');
  assert.ok(Math.abs(item.box.w - 128 / 416) < 1e-6);
  assert.ok(Math.abs(item.box.y - (207.5 - 64 - 91) / 234) < 1e-5);
  tensors[1].data[index * 80] = 0.75;
  assert.deepEqual(decode(tensors, letterbox(1600, 900)), []);
});
test('Mirrors, overlaps and enlarged crops cannot duplicate a detection or invent a new item', () => {
  const result = consensus([sofa, { ...sofa, score: 0.46 }], [{ ...sofa, box: { ...box, x: 0.625 } }]);
  assert.deepEqual(result, [sofa]);
  const small = { ...sofa, box: { ...box, w: 0.1 }, score: 0.34 };
  assert.equal(
    refine(
      [small],
      [{ region: { x: 0, y: 0, w: 1, h: 1 }, items: [{ ...small, name: '鼠标', score: 0.84 }] }],
    ).length,
    0,
  );
});
test('Sampling is bounded, removes stills, skips black frames and retains short early cuts', () => {
  for (const seconds of [0.01, 0.06, 0.3, 1, 4.3, 27, 900]) {
    const times = sampleTimes(seconds);
    assert.ok(times.length > 0 && times.length <= 30);
    assert.ok(times.every((v, i) => v >= 0 && v < seconds && (!i || times[i - 1] < v)));
  }
  assert.ok(sampleTimes(27).includes(0.33) && sampleTimes(27).includes(0.75));
  const probe = (value, time) => ({
    time,
    pixels: new Uint8ClampedArray([value, value, value, 255]),
    detail: value ? 40 : 0,
  });
  assert.deepEqual(
    distinctFrames([probe(0, 0), probe(100, 0.33), probe(190, 0.75), probe(102, 4), probe(98, 7)]),
    [0.33, 0.75],
  );
  assert.deepEqual(distinctFrames([probe(100, 0), probe(180, 1), probe(184, 7)]), [0, 7]);
  assert.deepEqual(distinctFrames([probe(0, 0), probe(0, 3)]), [0]);
  assert.throws(() => sampleTimes(Infinity));
  const data = new Uint8ClampedArray(200 * 100 * 4);
  for (let y = 0; y < 100; y++) data.fill(200, 4 * (y * 200 + 50), 4 * (y * 200 + 150));
  assert.deepEqual(
    contentRect({ width: 200, height: 100, getContext: () => ({ getImageData: () => ({ data }) }) }),
    { x: 50, y: 0, w: 100, h: 100 },
  );
});
test('Editing stays within the source, tap-to-add works, and dense marker hit targets separate', () => {
  assert.deepEqual(transform(box, 'move', -1, 1), { ...box, x: 0, y: 0.75 });
  assert.deepEqual(transform(box, 'se', 1, 1), { ...box, w: 0.875, h: 0.75 });
  assert.ok(transform(box, 'nw', 1, 1).w >= 0.00999);
  const small = drawRect(0.95, 0.85, 0.95, 0.85);
  assert.equal(small.x + small.w, 1);
  const points = pins([box, box, box, box], 350, 210, 27);
  for (const [i, p] of points.entries())
    for (const q of points.slice(i + 1)) assert.ok(Math.hypot(p.dx - q.dx, p.dy - q.dy) >= 27);
});
test('Only explicit links merge evidence. Shared edits propagate without copying any input to JSON', () => {
  const a = { ...newMark(0.33, box, sofa), group: 'confirmed', room: 'study', image: 'private.png' };
  const b = newMark(0.75, box, sofa);
  const extra = newMark(0.75, box, { ...sofa, name: '未确认的物品' });
  let all = [a, b, extra];
  const plan = { photo: 'private-url', rooms: [{ id: 'study', name: '书房', points: [] }] };
  assert.equal(matches(groups(all), b).length, 1);
  assert.equal(groups(amend(all, b, { group: 'different' })).length, 2);
  all = link(all, b, a);
  all = amend(all, all[1], { name: '长沙发' });
  assert.equal(all[0].name, '长沙发');
  assert.equal(all[1].room, 'study');
  const result = observations(all, plan, true, false);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].room, '书房');
  assert.deepEqual(
    result.items[0].observations.map((o) => o.seconds),
    [0.33, 0.75],
  );
  assert.doesNotMatch(JSON.stringify(result), /private|未确认的物品|points|study|data:|blob:/);
  assert.equal(
    observations(amend(all, all[1], { group: undefined }), plan, true, false).items[0].observations.length,
    1,
  );
});
