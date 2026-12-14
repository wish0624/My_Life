import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundle = await build({
  stdin: { contents: ['inventory', 'operations', 'validation', 'layout'].map(m => "export * from './src/storage/" + m + "'").join('\n'), resolveDir: process.cwd() },
  platform: 'node', format: 'esm', bundle: true, write: false,
});
const model = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const count = home => model.allDrawers(home).reduce((n, row) => n + row.items.length, 0);
const a = { roomId: 'study', drawerId: 'drawer-1' }, b = { roomId: 'living', drawerId: 'liv-1' };
const parse = home => model.parseHome(home, 'device');

test('v1 single cabinets and duplicate local IDs upgrade deterministically; no regeneration of an empty room', () => {
  const h = model.initialHome();
  const f = h.rooms[0].furniture[0];
  const old = { version: 1, revision: 42, rooms: h.rooms.map(({ id, name, world }) => ({ id, name, world, cabinet: f })) };
  const copy = () => JSON.parse(JSON.stringify(old));
  const migrated = parse(copy());
  assert.deepEqual(parse(copy()), migrated);
  assert.equal(migrated.revision, 42);
  assert.equal(count(migrated), model.furnitureEntryCount(f) * 2);
  migrated.rooms[0].furniture = [];
  assert.equal(parse(migrated).rooms[0].furniture.length, 0);
  assert.throws(() => parse({ ...h, rooms: [] }));
  assert.throws(() => parse({ ...h, version: 55 }));
});

test('A 3-level box moves intact across rooms, and cannot be its own descendant', () => {
  const home = model.initialHome();
  const outer = { roomId: 'study', drawerId: 'box-docs' };
  const inner = { roomId: 'study', drawerId: model.saveBox(home, outer, '内层') };
  const deep = { roomId: 'study', drawerId: model.saveBox(home, inner, '小盒') };
  const original = model.locateSlot(home, outer).box;
  assert.throws(() => model.saveBox(home, deep, '循环', outer, original), /不能/);
  const item = { id: 'lens', name: '镜头', note: '银色', tags: ['出门'], quantity: 5 };
  model.saveItem(home, deep, item, deep);
  model.saveBox(home, b, '大盒', outer, original);
  assert.equal(model.locateSlot(home, deep), null);
  const hit = model.searchDrawers(parse(home), '客厅 银色 出门 小盒')[0];
  assert.match(hit.path, /大盒 › 内层 › 小盒/);
  assert.equal(hit.items[0].quantity, 5);
  const removed = model.removeBox(home, { roomId: 'living', drawerId: outer.drawerId });
  assert.equal(count(home), count(model.initialHome()) - 1);
  model.restore(home, removed);
  assert.equal(count(parse(home)), count(model.initialHome()) + 1);
});

test('Deleting and reducing layers, whole furniture or a room round trips every nested item', () => {
  const home = model.initialHome();
  const total = count(home);
  const f = home.rooms[0].furniture[0];
  model.replaceLayers(f, [{ id: 'custom', name: '新隔层' }, { id: 'drawer-3', name: '原三层' }]);
  assert.equal(count(parse(home)), total);
  model.resizeDrawers(f, 1);
  assert.equal(count(parse(home)), total);
  const deleted = model.removeFurniture(home, a.roomId, f.id);
  const room = model.removeRoom(home, a.roomId);
  assert.throws(() => model.removeRoom(home, b.roomId));
  assert.throws(() => model.restore(home, deleted));
  model.restore(home, room); model.restore(home, deleted);
  assert.equal(count(parse(home)), total);
  assert.equal(model.searchDrawers(home, '证件拉链袋 新隔层').length, 1);
});

test('Batch move, merge tags, delete and restore. Stale selections are refused', () => {
  const home = model.initialHome();
  const rows = model.drawerAt(home, a).items.map(item => ({ item, drawerId: a.drawerId }));
  model.organize(home, rows, { kind: 'move', target: b });
  assert.throws(() => model.organize(home, rows, { kind: 'delete' }));
  const moved = rows.map(row => ({ ...row, drawerId: b.drawerId }));
  model.organize(home, moved, { kind: 'tag', tags: ['出发', '出发'] });
  const ids = model.organize(home, moved, { kind: 'delete' });
  assert.equal(ids.length, 3);
  ids.forEach(id => model.restore(home, id));
  assert.equal(model.searchDrawers(parse(home), '客厅 出发')[0].items.length, 3);
  assert.equal(count(home), count(model.initialHome()));
});

test('Invalid dates, remote images, excessive depth and invalid quantities fail validation', () => {
  const h = model.initialHome();
  for (const patch of [{ expiresOn: '2026-02-29' }, { expiresOn: '2026-05-10', remindOn: '2026-05-11' }, { quantity: 0 }, { quantity: 1.5 }, { photo: 'https://external.example/photo' }]) {
    const clone = structuredClone(h);
    Object.assign(model.drawerAt(clone, a).items[0], patch);
    assert.throws(() => parse(clone));
  }
  let at = a;
  for (let i = 0; i < model.maxBoxDepth; i++) at = { ...a, drawerId: model.saveBox(h, at, '盒' + i) };
  assert.throws(() => model.saveBox(h, at, '第十三层'));
  parse(h);
  assert.equal(model.notice({ expiresOn: '2026-12-31' }, '2026-12-30', '2027-01-06'), '即将到期');
  assert.equal(model.notice({ remindOn: '2026-12-28' }, '2026-12-30'), '待提醒');
});

test('A rotated cabinet stays inside the walls; an overlapping object is rejected or placed nearby', () => {
  const list = model.initialHome().rooms[0].furniture;
  const other = model.createFurniture('trunk', list[0].x, list[0].z);
  assert.throws(() => model.positionFurniture(other, list));
  model.positionFurniture(other, list, true);
  assert.ok(!model.collision(other, list));
  const wall = model.createFurniture('pegboard', 3, 4);
  model.positionFurniture(wall, []);
  assert.equal(wall.turn, 3);
  assert.ok(wall.x < .2);
  const cabinet = model.createFurniture('sideboard', -12, 45);
  cabinet.turn = 1;
  model.positionFurniture(cabinet, []);
  assert.ok(cabinet.x > .36 && cabinet.z <= model.STUDIO_D - 1.28);
});

test('V1 migration reserves room IDs. Empty and invalid new names do not overwrite records', () => {
  const h = model.initialHome();
  const original = h.rooms[0];
  original.furniture[0].id = h.rooms[1].id;
  original.furniture[0].drawers[0].items[0].id = original.id;
  const migrated = parse({ version: 1, revision: 3, rooms: h.rooms });
  assert.equal(migrated.rooms[1].id, 'living');
  assert.equal(migrated.rooms[0].furniture[0].id, 'living-2');
  assert.equal(model.drawerAt(migrated, a).items[0].id, 'study-2');
  const duplicate = structuredClone(migrated);
  duplicate.rooms[0].id = 'living';
  assert.throws(() => parse(duplicate));
  migrated.rooms[0].name = '\u2060 \u200b';
  assert.throws(() => parse(migrated));
});

test('Recovery follows a moved parent and finds free space in a rearranged room', () => {
  const home = model.initialHome();
  const original = home.rooms[0].furniture[0];
  const box = model.locateSlot(home, { ...a, drawerId: 'box-docs' }).box;
  const entry = model.organize(home, [{ item: box.items[0], drawerId: box.id }], { kind: 'delete' })[0];
  model.saveBox(home, b, '新的去处', { ...a, drawerId: box.id }, box);
  model.restore(home, entry);
  assert.match(model.searchDrawers(home, '便携硬盘')[0].path, /客厅.*新的去处/);
  const removed = model.removeFurniture(home, a.roomId, original.id);
  const other = model.createFurniture('trunk', original.x, original.z);
  home.rooms[0].furniture.push(other);
  model.restore(home, removed);
  assert.equal(model.collision(original, home.rooms[0].furniture), undefined);
  assert.equal(count(parse(home)), count(model.initialHome()));
});

test('An existing room name or photo hotspot is never overwritten during recovery', () => {
  const home = model.initialHome();
  const room = home.rooms[0];
  const deleted = model.removeRoom(home, room.id);
  home.rooms[0].name = room.name;
  model.restore(home, deleted);
  assert.equal(home.rooms[1].name, '书房');
  assert.equal(room.name, '书房 2');
  room.kind = 'photo';
  room.photo = '/assets/storage-studio/item-camera.webp';
  const f = room.furniture[0];
  const fId = model.removeFurniture(home, room.id, f.id);
  const replacement = model.createFurniture('trunk', 3, 2);
  Object.assign(replacement, { hx: f.hx, hy: f.hy });
  room.furniture.push(replacement);
  model.restore(home, fId);
  assert.notDeepEqual([f.hx, f.hy], [replacement.hx, replacement.hy]);
  parse(home);
});

test('P1 measured plans survive normalization without replacing inventory. Shared walls are allowed.', () => {
  const h = model.initialHome(), original = structuredClone(h);
  const room = {id:'a',name:'厨房',points:[[0,0],[300,0],[300,400],[0,400]]};
  h.floorPlan = {width:800,height:600,scale:.01,ceiling:2.8,rooms:[room,
    {id:'b',name:'玄关',points:[[300,0],[400,0],[400,200],[300,200]]}]};
  assert.deepEqual(parse(h),h);
  assert.deepEqual(parse(h).rooms,original.rooms);
  assert.equal(parse(original).floorPlan,undefined);
  for (const points of [[[0,0],[401,0],[401,400],[0,400]], [[0,0],[300,400],[300,0],[0,400]],
    [[0,0],[300,0],[100,0],[0,400]], [[-1,0],[10,0],[0,400]], [[300,0],[400,0],[400,200],[300,200]]]) {
    room.points=points;
    assert.throws(()=>parse(h));
  }
});
