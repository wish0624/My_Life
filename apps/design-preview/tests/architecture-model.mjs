import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: [
      'house/floorPlan',
      'house/architecture',
      'house/walkPlan',
      'house/walls',
      'house/sampleStorage',
      'storage/inventory',
      'storage/validation',
    ]
      .map((m) => "export * from './src/" + m + "'")
      .join('\n'),
    resolveDir: process.cwd(),
  },
  platform: 'node',
  format: 'esm',
  bundle: true,
  write: false,
});
const model = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64')
);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' != ' + b);
const sum = (p) => p.rooms.reduce((v, r) => v + model.area(r.points, p.scale), 0);
const sample = model.samplePlan();

test('Metric lakehouse outline has 10 unique wall runs, including three shared partitions', () => {
  assert.equal(model.planIssue(sample), '');
  near(sum(sample), 56.76);
  const { walls, issue } = model.wallLayout(sample);
  assert.equal(issue, '');
  assert.equal(walls.length, 10);
  assert.equal(walls.filter((w) => w.sides.length === 2).length, 3);
  assert.equal(
    walls.reduce((n, w) => n + w.holes.length, 0),
    9,
  );
  near(
    walls.reduce((n, w) => n + w.length, 0),
    2 * (8.6 + 6.6) + 6.6 + 3.72,
  );
  const reciprocal = model.edgeFeatures(walls, { roomId: 'study', edge: 3 });
  assert.equal(reciprocal.openings[0].id, 'study-entry');
  near(reciprocal.openings[0].offset, 0.21);
});

test('A doorway is open on both sides, a window has a sill, and the low cut removes lintels', () => {
  const { walls } = model.wallLayout(sample);
  const part = (id) => walls.find((w) => w.holes.some((h) => h.opening.id === id));
  const door = part('study-entry'),
    window = part('bedroom-east');
  function blocked(wall, x, y, height = 2.8) {
    return model.wallBlocks(wall, height, 0.16).some((b) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1);
  }
  assert.equal(blocked(door, 2.35, 1.65), false);
  assert.ok(blocked(door, 2.35, 2.55));
  assert.ok(blocked(door, 1.5, 1.65));
  assert.ok(blocked(window, 1, 0.2));
  assert.equal(blocked(window, 1, 0.91), false);
  assert.ok(blocked(window, 1, 2.6));
  assert.equal(blocked(door, 2.35, 2.55, 1.14), false);
});

test('A T-shaped partition moves as a unit and leaves unrelated points alone', () => {
  const shifted = model.shiftWall(sample, sample.rooms[1], 3, 5.14);
  assert.equal(model.planIssue(shifted), '');
  near(sum(shifted), sum(sample));
  near(shifted.rooms[0].points[1][0], 514);
  near(shifted.rooms[2].points[3][0], 514);
  near(shifted.rooms[2].points[2][0], 860);
  assert.equal(model.wallLayout(shifted).walls.length, 10);
  assert.equal(model.planIssue(model.shiftWall(sample, sample.rooms[1], 3, 8.5)).includes('洞口'), true);
});

test('Cutting across a junction or duplicating a hole from the reverse face is rejected in every import path', () => {
  const issue = (modify) => {
    const home = model.initialHome();
    const copy = structuredClone(sample);
    modify(copy);
    home.floorPlan = copy;
    assert.ok(model.planIssue(copy));
    for (const mode of ['device', 'portable', 'server']) assert.throws(() => model.parseHome(home, mode));
  };
  issue((p) => (p.openings[1].offset = 2.32));
  issue((p) => p.openings.push({ ...p.openings[1], id: 'double-door', roomId: 'study', edge: 3, offset: 0.23 }));
  issue((p) => (p.openings[1].height = 2.81));
  issue((p) => (p.openings[1].edge = 9));
  issue((p) => (p.openings[1].id = p.openings[0].id));
  issue((p) => (p.openings[1].sill = 0.1));
  issue((p) => (p.thickness = 0.55));
});

test('Removing a room keeps the shared opening on the surviving side', () => {
  const remaining = model.withoutRoom(sample, sample.rooms[0]);
  assert.equal(model.planIssue(remaining), '');
  assert.equal(remaining.openings.length, 5);
  const door = remaining.openings.find((h) => h.id === 'study-entry');
  near(door.offset, 0.21);
  assert.equal(door.roomId, 'study');
  assert.equal(door.edge, 3);
  assert.equal(sample.openings.length, 9);
});

test('Splitting an edge preserves the opening position and subsequent segment references', () => {
  const plan = model.blankPlan();
  plan.rooms = [
    {
      id: 'a',
      name: '工作室',
      points: [
        [0, 0],
        [400, 0],
        [400, 300],
        [0, 300],
      ],
    },
  ];
  plan.openings = [
    { id: 'w', roomId: 'a', edge: 0, kind: 'window', offset: 2.3, width: 1.2, height: 1.5, sill: 0.8 },
    { id: 'd', roomId: 'a', edge: 1, kind: 'door', offset: 0.8, width: 0.85, height: 2.1, sill: 0 },
  ];
  const next = model.splitWall(plan, plan.rooms[0], 0);
  assert.equal(model.planIssue(next), '');
  assert.equal(next.openings[0].edge, 1);
  near(next.openings[0].offset, 0.3);
  assert.equal(next.openings[1].edge, 2);
  assert.equal(model.removeCorner(next, next.rooms[0], 1), undefined);
  const short = model.removeCorner(next, next.rooms[0], 4);
  assert.equal(short.rooms[0].points.length, 4);
  assert.equal(model.planIssue(short), '');
});

test('A concave real-world shape keeps the label in the room, with a precise resizable envelope', () => {
  const room = {
    id: 'l',
    name: 'L 形厨房',
    points: [
      [0, 0],
      [600, 0],
      [600, 120],
      [200, 120],
      [200, 600],
      [0, 600],
    ],
  };
  const projected = model.labelPlace(room.points);
  assert.ok(projected.x < 200 || projected.y < 120);
  const plan = { ...model.blankPlan(), rooms: [room] };
  const next = model.resizeRoom(plan, room, { x: 1.25, y: 1.5, w: 4.25, h: 3.625 });
  assert.equal(model.planIssue(next), '');
  near(sum(next), (sum(plan) * 4.25 * 3.625) / 36);
  assert.equal(model.planIssue(model.resizeRoom(plan, room, { x: 0, y: 0, w: 0, h: 1 })).length > 0, true);
});

test('Earlier floor plans remain valid with no wall fields, and existing inventory survives P1 saves', () => {
  const h = model.initialHome();
  const original = structuredClone(h);
  h.floorPlan = { ...model.blankPlan(), rooms: [sample.rooms[0]] };
  assert.deepEqual(model.parseHome(h, 'device'), h);
  h.floorPlan = sample;
  const loaded = model.parseHome(h, 'device');
  assert.deepEqual(loaded.rooms, original.rooms);
  assert.deepEqual(loaded.floorPlan, sample);
});

test('A private home explicitly opts into the empty living room and never revives discarded stock', () => {
  const h = model.emptyHome();
  assert.equal(h.rooms.length, 1);
  assert.ok(model.canEnable(h, 'living-trunk'));
  model.enableSampleStorage(h, 'living-trunk');
  assert.equal(h.rooms.length, 2);
  assert.equal(model.allDrawers(h).flatMap((d) => d.items).length, 0);
  assert.equal(model.enableSampleStorage(h, 'living-sideboard'), false);
  assert.equal(model.parseHome(h, 'device').rooms[1].furniture.length, 2);
  const room = h.rooms.pop();
  h.trash.push({ kind: 'room', value: room, id: 'test', index: 1, path: '客厅', deletedAt: 10000 });
  assert.equal(model.canEnable(h, 'living-trunk'), false);
  assert.throws(() => model.enableSampleStorage(h, 'living-trunk'), /回收站/);
  const existing = model.emptyHome();
  existing.rooms[0].name = '客厅';
  assert.throws(() => model.enableSampleStorage(existing, 'living-trunk'), /同名/);
  assert.equal(existing.rooms.length, 1);
});

const walking = (plan) => model.walkingArea(plan, model.wallLayout(plan).walls);
test('Walking at eye height crosses real internal openings but stops at solid walls, windows and the exterior', () => {
  const area = walking(sample);
  const reached = area.advance([2.2, 2.35], [4, 0]);
  assert.equal(area.roomAt(reached), 'study');
  assert.equal(area.roomAt(area.advance([2.2, 3.81], [4, 0])), 'bedroom');
  for (const p of [
    [3.2, 3.12],
    [3.2, 1.2],
    [3.2, 5.9],
  ]) {
    const end = area.advance(p, [5, 0]);
    assert.ok(end[0] < 4.62 && end[0] > 4.5);
    assert.equal(area.roomAt(end), 'living');
  }
  for (const p of [
    [0.7, 1.3],
    [0.7, 4.1],
  ]) {
    const end = area.advance(p, [-3, 0]);
    assert.ok(end[0] > 0.25);
    assert.equal(area.roomAt(end), 'living');
  }
});
test('Walk collision respects reduced door clearance, window sills and continuous diagonal movement', () => {
  for (const patch of [{ height: 1.6 }, { width: 0.31 }, { kind: 'window', sill: 0 }]) {
    const plan = structuredClone(sample);
    Object.assign(plan.openings[1], patch);
    assert.equal(model.planIssue(plan), '');
    const area = walking(plan);
    assert.equal(area.roomAt(area.advance([4, 2], [3, 0])), 'living');
  }
  const diagonal = {
    ...model.blankPlan(),
    rooms: [
      {
        id: 'r',
        name: '角厅',
        points: [
          [0, 0],
          [600, 0],
          [0, 600],
        ],
      },
    ],
  };
  const area = walking(diagonal);
  const start = area.spawn('r');
  const [x, z] = area.advance(start.point, [5, 5]);
  assert.ok(x + z < 5.65 && x + z > 5.55);
  assert.equal(area.roomAt([x, z]), 'r');
});
test('The start point belongs to the selected room, looks through its door and will not fit into a thin void', () => {
  const area = walking(sample);
  for (const room of sample.rooms) {
    const spot = area.spawn(room.id);
    assert.equal(area.roomAt(spot.point), room.id);
    const next = area.advance(spot.point, [3 * Math.cos(spot.yaw), 3 * Math.sin(spot.yaw)]);
    assert.equal(area.roomAt(next), room.id === 'living' ? 'study' : 'living');
  }
  const voidPlan = {
    ...model.blankPlan(),
    rooms: [
      {
        id: 'thin',
        name: '窄缝',
        points: [
          [0, 0],
          [20, 0],
          [20, 200],
          [0, 200],
        ],
      },
    ],
  };
  assert.equal(walking(voidPlan).spawn('thin'), undefined);
});
