import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: [
      'house/recognition/recognize',
      'house/recognition/review',
      'house/recognition/perspective',
      'house/recognition/raster',
      'house/floorPlan',
      'house/walls',
      'house/walkPlan',
    ]
      .map((name) => "export * from './src/" + name + "'")
      .join('\n'),
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
});
const {
  recognize,
  area,
  planIssue,
  wallLayout,
  rotateMask,
  cleanEdits,
  editedDraft,
  quadIssue,
  projection,
  project,
  findPage,
  rectify,
  fullPage,
} = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64')
);

// Independent pixel fixtures. No canvas, DOM, file names, SVG or room metadata
// are available to the detector.
function drawing(width = 860, height = 680) {
  const ink = new Uint8Array(width * height);
  const rect = (x, y, w, h, value = 1) => {
    for (let j = y; j < y + h; j++) ink.fill(value, j * width + x, j * width + x + w);
  };
  const line = (x, y, u, v, t = 12) => rect(x - t / 2, y - t / 2, u - x + t, v - y + t);
  const room = (x, y, u, v, t = 12) => {
    line(x, y, u, y, t);
    line(x, v, u, v, t);
    line(x, y, x, v, t);
    line(u, y, u, v, t);
  };
  const scan = ({
    turn = 0,
    inverse = false,
    preset = 'normal',
    scale = 0.01,
    transparent = false,
    noise = false,
  } = {}) => {
    const m = rotateMask({ width, height, ink }, (turn * Math.PI) / 180);
    const pixels = new Uint8ClampedArray(m.width * m.height * 4);
    for (let j = 0; j < m.ink.length; j++) {
      const intensity = (m.ink[j] ? 35 : 220) + (noise ? ((j * 79) % 45) - 22 : 0);
      pixels.fill(inverse ? 255 - intensity : intensity, 4 * j, 4 * j + 3);
      pixels[4 * j + 3] = transparent && !m.ink[j] ? 0 : 255;
    }
    return recognize({
      source: { width: m.width, height: m.height, scale, ceiling: 2.7 },
      image: { width: m.width, height: m.height, pixels },
      straighten: true,
      preset,
    });
  };
  return { rect, line, room, scan };
}
function partition(t = 12) {
  const d = drawing();
  d.room(80, 90, 780, 590, t);
  d.line(460, 90, 460, 590, t);
  d.line(460, 320, 780, 320, t);
  d.rect(440, 155, 40, 90, 0);
  d.rect(440, 395, 40, 95, 0);
  d.rect(150, 65, 230, 50, 0);
  d.line(150, 86, 380, 86, 2);
  d.line(150, 94, 380, 94, 2);
  return d;
}
const total = (p) => p.rooms.reduce((s, r) => s + area(r.points, p.scale), 0);
test('Three rooms, two doors on the same partition, thin glazing in an exterior cut, symmetric shared side', () => {
  const { plan, rotation } = partition().scan();
  assert.equal(rotation, 0);
  assert.equal(plan.rooms.length, 3);
  assert.equal(total(plan), 35);
  assert.equal(plan.thickness, 0.12);
  assert.equal(planIssue(plan), '');
  assert.deepEqual(
    plan.openings.map((o) => [o.kind, o.width, o.offset]),
    [
      ['window', 2.3, 0.7],
      ['door', 0.9, 0.65],
      ['door', 0.95, 3.05],
    ],
  );
  assert.equal(wallLayout(plan).walls.filter((w) => w.sides.length === 2 && w.holes.length).length, 2);
});
test('Scale changes measurements and preserves pixel positions on two different scans', () => {
  const d = drawing();
  d.room(80, 90, 780, 590, 6);
  d.line(300, 90, 300, 590, 6);
  const one = d.scan({ transparent: true }).plan,
    two = d.scan({ inverse: true, scale: 0.015 }).plan;
  assert.equal(one.rooms.length, 2);
  assert.deepEqual(
    one.rooms.map((r) => r.points),
    two.rooms.map((r) => r.points),
  );
  assert.equal(total(one), 35);
  assert.equal(total(two), 78.75);
});
test('Concave room, beside a smaller room, retains its six corners with noise and furniture', () => {
  const d = drawing();
  d.room(80, 90, 780, 590);
  d.line(480, 90, 480, 370);
  d.line(480, 370, 780, 370);
  d.room(185, 330, 375, 490, 2);
  d.line(80, 40, 780, 40, 2);
  d.line(80, 30, 80, 590, 2);
  d.line(780, 30, 780, 590, 2);
  const { plan } = d.scan({ noise: true });
  assert.deepEqual(
    plan.rooms.map((r) => r.points.length),
    [6, 4],
  );
  assert.ok(Math.abs(total(plan) - 35) < 0.05);
});
test('Two parallel rails per wall collapse to one shared centreline', () => {
  const d = drawing();
  d.room(75, 85, 785, 595, 2);
  d.room(85, 95, 775, 585, 2);
  d.line(355, 90, 355, 590, 2);
  d.line(365, 90, 365, 590, 2);
  const { plan } = d.scan();
  assert.equal(plan.rooms.length, 2);
  assert.equal(total(plan), 35);
});
test('Slightly tilted scans are rectified without losing a room, opening, or metric scale', () => {
  for (const turn of [1.5, -3.7, 6.25]) {
    const { plan, rotation } = partition().scan({ turn });
    assert.ok(Math.abs(turn + (rotation * 180) / Math.PI) < 0.12);
    assert.equal(plan.rooms.length, 3);
    assert.equal(plan.openings.length, 3);
    assert.ok(Math.abs(total(plan) - 35) < 0.22);
  }
});
test('Uncalibrated plans, uniform fields, and unconnected wall strokes cannot create a dwelling', () => {
  const d = drawing();
  assert.throws(() => d.scan({ scale: 0 }), /比例/);
  assert.throws(() => d.scan(), /对比度/);
  d.line(50, 50, 640, 50);
  d.line(50, 50, 50, 470);
  assert.throws(() => d.scan(), /闭合/);
});
test('Review preserves shared openings on the opposite side, reassigns dimensions, and never mutates its input', () => {
  const { plan } = partition().scan();
  const original = structuredClone(plan);
  const [window, door] = plan.openings;
  const edits = cleanEdits();
  edits.names[plan.rooms[0].id] = plan.rooms[1].name;
  assert.match(editedDraft(plan, edits).issue, /重复/);
  edits.names[plan.rooms[0].id] = '\u200b';
  assert.match(editedDraft(plan, edits).issue, /名称/);
  edits.excluded.add(door.roomId);
  edits.openings[door.id] = 'window';
  const result = editedDraft(plan, edits);
  assert.equal(result.issue, '');
  assert.equal(result.plan.rooms.length, 2);
  assert.equal(result.plan.openings.length, 2);
  const moved = result.plan.openings.find((o) => o.id === door.id);
  assert.notEqual(moved.roomId, door.roomId);
  assert.equal(moved.width, door.width);
  assert.equal(moved.sill, 0.85);
  assert.equal(moved.height, 1.4);
  assert.equal(
    result.plan.openings.some((o) => o.id === window.id),
    false,
  );
  edits.openings[door.id] = 'skip';
  assert.equal(editedDraft(plan, edits).plan.openings.length, 1);
  plan.rooms.forEach((r) => edits.excluded.add(r.id));
  assert.match(editedDraft(plan, edits).issue, /至少保留/);
  assert.deepEqual(plan, original);
});
test('Repeated T and four-way junctions across varied wall widths keep a bounded valid graph', () => {
  for (const t of [4, 8, 12, 18, 24]) {
    const d = drawing();
    d.room(80, 90, 780, 590, t);
    d.line(290, 90, 290, 590, t);
    d.line(550, 90, 550, 590, t);
    d.line(80, 350, 780, 350, t);
    d.line(290, 205, 550, 205, t);
    const { plan } = d.scan({ noise: true });
    assert.equal(plan.rooms.length, 7);
    assert.equal(planIssue(plan), '');
    assert.ok(Math.abs(total(plan) - 35) < 0.001);
  }
});
test('Projective mapping respects all four corners, rejects folded pages and cancels before resampling', async () => {
  const quad = [
    [0.2, 0.1],
    [0.8, 0.15],
    [0.93, 0.88],
    [0.04, 0.95],
  ];
  const matrix = projection(quad);
  for (const [i, p] of fullPage.entries()) {
    const hit = project(matrix, ...p);
    assert.ok(Math.hypot(...hit.map((x, j) => x - quad[i][j])) < 1e-7);
  }
  assert.match(quadIssue([quad[1], quad[0], quad[2], quad[3]]), /交叉/);
  const pixels = new Uint8ClampedArray(96 * 64 * 4);
  for (let i = 0; i < pixels.length; i++) pixels[i] = i % 4 === 3 ? 255 : i % 255;
  const source = { width: 96, height: 64, pixels };
  const controller = new AbortController();
  const restored = await rectify(source, fullPage, 1.5, controller.signal);
  assert.deepEqual(restored.pixels, pixels);
  controller.abort();
  await assert.rejects(rectify(source, fullPage, 1.5, controller.signal), { name: 'AbortError' });
});
test('Find the page on a contrasting desk and restore a measured two-room trapezoidal photo', async () => {
  const w = 450,
    h = 350,
    pixels = new Uint8ClampedArray(w * h * 4);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const y = (j + 0.5 - 40) / 265;
      const v = y / (620 / 780 + (y * 160) / 780);
      const u = 0.5 + ((i + 0.5 - 225) * (1 - (v * 160) / 780)) / 310;
      const wall =
        (Math.min(...[0.1, 0.5, 0.9].map((x) => Math.abs(x - u))) < 0.014 && v > 0.115 && v < 0.885) ||
        (Math.abs(Math.abs(v - 0.5) - 0.365) < 0.019 && u > 0.086 && u < 0.914);
      const value = u >= 0 && v >= 0 && u <= 1 && v <= 1 ? (wall ? 29 : 245) : 80 + ((i + j) % 22);
      const k = 4 * (j * w + i);
      pixels.fill(value, k, k + 3);
      pixels[k + 3] = 255;
    }
  const image = { width: w, height: h, pixels };
  const q = findPage(image);
  for (const [i, [x, y]] of [
    [70, 40],
    [380, 40],
    [420, 305],
    [30, 305],
  ].entries()) {
    assert.ok(Math.hypot(q[i][0] * w - x, q[i][1] * h - y) < 2);
  }
  const restored = await rectify(image, q, 1.3, new AbortController().signal);
  const plan = recognize({
    image: restored,
    source: { width: restored.width, height: restored.height, ceiling: 2.8, scale: 10 / restored.width },
    preset: 'normal',
    straighten: true,
  }).plan;
  assert.equal(plan.rooms.length, 2);
  assert.ok(Math.abs(total(plan) - (8 * 0.73 * 10) / 1.3) < 0.65);
});
