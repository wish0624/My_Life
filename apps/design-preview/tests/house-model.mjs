import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const bundle = await build({
  stdin: {
    contents: ['house/plan', 'house/belongings', 'storage/inventory', 'storage/operations', 'storage/validation']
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
const raw = gunzipSync(await readFile('public/assets/house/home.glb.gz'));
const scene = (
  await new GLTFLoader().parseAsync(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength), '')
).scene;
const parts = scene.children;

test('The room shell is metric, with finite geometry, valid lighting attributes and individually movable joints', () => {
  const floor = scene.getObjectByName('Floor').geometry.boundingBox;
  const metres = (p) => p.toArray().map((x) => Number(x.toFixed(5)) || 0);
  assert.deepEqual(metres(floor.min), [0, -0.05, 0]);
  assert.deepEqual(metres(floor.max), [8.6, 0, 6.6]);
  assert.equal(metres(scene.getObjectByName('Ceiling').geometry.boundingBox.max)[1], 2.93);
  for (const name of [
    'Drawer0',
    'Drawer1',
    'Drawer2',
    'Media0',
    'Media1',
    'TechBox',
    'Lid',
    'Wardrobe0',
    'Wardrobe1',
    'Wardrobe2',
    'Wardrobe3',
  ]) {
    assert.ok(scene.getObjectByName(name)?.isMesh, name);
  }
  for (const { name, geometry } of parts) {
    const { position, normal, color, uv, _bake } = geometry.attributes;
    for (const attr of [normal, color, uv, _bake]) assert.equal(attr.count, position.count, name);
    assert.ok(position.array.every(Number.isFinite) && normal.array.every(Number.isFinite), name);
    const { min, max } = geometry.boundingBox;
    assert.ok(
      min.y >= -0.2821 &&
        min.x >= -0.211 &&
        min.z >= -0.211 &&
        max.x <= 8.811 &&
        max.z <= 6.811 &&
        max.y <= 2.9301,
      name,
    );
  }
});

test('Walls, furniture footprints and the two interior doorways have distinct collision behaviour', () => {
  for (const [x, z] of [
    [4.88, 1.5],
    [4.88, 4.8],
    [5.4, 3.06],
    [1.1, 5.2],
    [2.46, 4.7],
    [7, 4.7],
    [6.69, 0.5],
    [0.1, 3],
  ]) {
    assert.equal(model.passable(x, z), false, [x, z].toString());
    assert.deepEqual(model.findWalk({ x: 4, z: 2.66 }, { x, z }), []);
  }
  for (const z of [2.35, 3.82]) for (let x = 4.3; x < 5.5; x += 0.03) assert.ok(model.passable(x, z));
  for (const [
    id,
    {
      from: [x, , z],
    },
  ] of Object.entries(model.visits)) {
    assert.equal(model.roomAt(x, z), id);
    assert.ok(model.passable(x, z), id);
  }
});

test('Every pair of room entry points is reachable without cutting a corner or walking through walls', () => {
  const rooms = Object.values(model.visits).map(({ from: [x, , z] }) => ({ x, z }));
  for (const start of rooms)
    for (const goal of rooms) {
      if (start === goal) continue;
      const path = model.findWalk(start, goal);
      assert.deepEqual(path.at(-1), goal);
      let p = start;
      for (const q of path) {
        const steps = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / 0.01);
        for (let i = 0; i <= steps; i++) {
          assert.ok(
            model.passable(p.x + ((q.x - p.x) * i) / steps, p.z + ((q.z - p.z) * i) / steps),
            JSON.stringify({ p, q, i }),
          );
        }
        p = q;
      }
    }
});

test('All twenty sample records bind once to the shipped 3D models, including the three nested boxes', () => {
  const home = model.initialHome();
  const objects = parts.filter((p) => p.userData.prop);
  assert.equal(objects.length, 20);
  for (const p of objects) p.material.uniforms = { opened: { value: 0 } };
  const binder = model.bindBelongings(parts);
  const project = (data) => {
    binder.update(data);
    binder.follow('', 0, '');
  };
  project(home);
  const byId = new Map(objects.map((p) => [p.userData.prop.id, p]));
  const slots = model.allDrawers(home);
  const expected = slots.flatMap((slot) => slot.items.map((item) => item.id));
  assert.deepEqual([...byId.keys()].sort(), expected.sort());
  for (const slot of slots)
    for (const { id } of slot.items) {
      const mesh = byId.get(id);
      assert.ok(mesh.visible, id);
      assert.equal(mesh.userData.key, slot.furnitureId, id);
      assert.equal(mesh.userData.boxId, slot.boxId, id);
      assert.equal(mesh.userData.layer, model.locateSlot(home, slot).layerIndex, id);
    }
  const moved = structuredClone(home);
  const source = { roomId: 'study', drawerId: 'drawer-1' },
    dest = { roomId: 'living', drawerId: 'liv-1' };
  const passport = model.drawerAt(moved, source).items.find((item) => item.id === 'passport');
  model.saveItem(moved, dest, passport, source, passport);
  project(moved);
  const mesh = byId.get('passport');
  assert.equal(mesh.userData.key, 'living-sideboard');
  assert.ok(mesh.position.x < 5);
  const old = mesh.position.x;
  const host = scene.getObjectByName('Media0');
  host.position.x = -0.318;
  binder.follow('living-sideboard', 0, 'passport');
  assert.ok(Math.abs(mesh.position.x - old + 0.318) < 1e-5);
  const removed = structuredClone(moved);
  const id = model.organize(
    removed,
    [{ item: model.drawerAt(removed, dest).items.at(-1), drawerId: dest.drawerId }],
    { kind: 'delete' },
  )[0];
  project(removed);
  assert.equal(mesh.visible, false);
  const restored = structuredClone(removed);
  model.restore(restored, id);
  project(restored);
  assert.ok(mesh.visible);
});
