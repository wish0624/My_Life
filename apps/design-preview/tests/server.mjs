import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { cloudFixture, identity } from './cloud-fixture.mjs';

const base = 'https://mylife.example.org';
let worker;
before(async () => { worker = await cloudFixture(); });
after(async () => { await worker?.dispose(); });
async function account(id) {
  const call = (path, options = {}) => worker.dispatchFetch(base + '/api/' + path, {
    ...options, headers: { origin: base, ...identity(id), ...options.headers },
  });
  const session = await (await call('session')).json();
  const owner = { 'x-mylife-owner': session.owner };
  const get = kind => call('documents/' + kind, { headers: owner });
  const save = (kind, data, revision = 0, snapshot = false) => call('documents/' + kind, {
    method: 'PUT', headers: owner, body: JSON.stringify({ revision, data, snapshot }),
  });
  return { call, session, owner, get, save };
}
const home = (name = '书房', photo) => ({
  version: 2, revision: 0, trash: [], rooms: [{
    id: 'study', name, furniture: [], kind: photo ? 'photo' : '3d', photo, world: { chest: [1, 2], chestY: 0, blocks: [] },
  }],
});
test('Missing identity, stale tabs and foreign origins fail closed', async () => {
  const a = await account('alpha'), b = await account('bravo');
  assert.equal((await a.call('session', { headers: { 'oai-authenticated-user-email': '' } })).status, 401);
  assert.equal((await b.call('documents/home', { headers: a.owner })).status, 401);
  assert.equal((await a.call('documents/profile', { method: 'PUT', headers: { ...a.owner, origin: 'https://other.example' } })).status, 403);
  assert.equal((await b.call('documents/profile', { method: 'PUT', headers: a.owner })).status, 401);
  for (const name of ['   ', '\u200b \u200c', '\u2060', 'A'.repeat(21), 'a\u0001b']) {
    assert.equal((await a.save('profile', { name })).status, 422);
  }
  assert.equal((await a.save('profile', { name: '阿尔法' })).status, 200);
  assert.deepEqual((await account('alpha')).session.profile, { name: '阿尔法' });
  assert.equal((await account('bravo')).session.profile, null);
});

test('Two devices race, one wins. A stale restore cannot change the rollback snapshot', async () => {
  const a = await account('sam'), b = await account('sam');
  const results = await Promise.all([a.save('home', home('一号')), b.save('home', home('二号'))]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  const initial = await (await a.get('home')).json();
  assert.equal(initial.revision, 1);
  assert.equal((await b.save('home', home('三号'), 1, true)).status, 200);
  assert.equal((await a.save('home', home('旧内容'), 1, true)).status, 409);
  assert.deepEqual((await (await a.get('rollback')).json()).data, initial.data);
  assert.equal((await (await b.get('home')).json()).data.rooms[0].name, '三号');
  assert.equal((await (await (await account('bravo')).get('home')).json()).data, null);
});

test('R2 images require the same identity for reads and attachments', async () => {
  const a = await account('alice'), b = await account('bob');
  const body = await readFile('public/assets/storage-studio/item-camera.webp');
  const send = bytes => a.call('images', { method: 'POST', body: bytes, headers: { ...a.owner, 'content-type': 'image/webp' } });
  const image = await send(body);
  assert.equal(image.status, 201);
  const { url } = await image.json();
  assert.equal((await (await send(body)).json()).url, url);
  const ok = await a.call(url.slice(5));
  assert.match(ok.headers.get('cache-control'), /no-store/);
  assert.deepEqual(Buffer.from(await ok.arrayBuffer()), body);
  assert.equal((await b.call(url.slice(5))).status, 404);
  assert.equal((await b.save('home', home('私有', url))).status, 422);
  assert.equal((await a.save('home', home('私有', url))).status, 200);
  assert.equal((await send('<svg></svg>')).status, 415);
  assert.equal((await send(Buffer.alloc(4 * 1024 * 1024 + 1))).status, 413);
});

test('Invalid data, duplicate IDs, unsupported remote images and oversized writes are rejected', async () => {
  const a = await account('invalid');
  const duplicate = home();
  duplicate.rooms.push(...duplicate.rooms);
  for (const data of [duplicate, home(''), home('房间', 'https://else.invalid/image'), { ...home(), version: 1 }, { ...home(), rooms: [] }]) {
    assert.equal((await a.save('home', data)).status, 422);
  }
  assert.equal((await a.save('home', home('x'.repeat(1600000)))).status, 413);
  assert.equal((await a.save('rollback', home())).status, 405);
  assert.equal((await a.save('wardrobe', { garments: [], avatars: [], outfits: [], meta: { seeded: true } })).status, 200);
  assert.equal((await a.save('wardrobe', { garments: [{ image: 'file:///bad' }] }, 1)).status, 422);
  assert.equal((await (await a.get('home')).json()).revision, 0);
});

test('First import keeps the empty starter as a rollback point without overwriting a newer record', async () => {
  const a = await account('first-import');
  assert.equal((await a.save('home', home('首次恢复'), 0, true)).status, 200);
  const backup = (await (await a.get('rollback')).json()).data;
  assert.equal(backup.revision, 0);
  assert.equal(backup.rooms.length, 1);
  assert.equal(backup.rooms[0].furniture.length, 4);
  assert.ok(backup.rooms[0].furniture.every(f => f.drawers.every(d => !d.items.length && !d.boxes.length)));
  assert.equal((await a.save('home', home('旧设备'), 0, true)).status, 409);
  assert.deepEqual((await (await a.get('rollback')).json()).data, backup);
});

test('Concurrent duplicate photo uploads keep one object and preserve referenced images through collection', async () => {
  const a = await account('photos');
  const db = await worker.getD1Database('DB');
  const bucket = await worker.getR2Bucket('BUCKET');
  const bytes = await readFile('public/assets/storage-studio/item-cable.webp');
  const send = () => a.call('images', { method: 'POST', body: bytes, headers: { ...a.owner, 'content-type': 'image/webp' } });
  const replies = await Promise.all([send(), send()]);
  assert.deepEqual(replies.map(res => res.status), [201, 201]);
  const { url } = await replies[0].json();
  assert.equal(url, (await replies[1].json()).url);
  const prefix = a.session.owner + '/';
  assert.equal((await bucket.list({ prefix })).objects.length, 1);
  const age = () => db.prepare('UPDATE images SET created=0 WHERE owner=?').bind(a.session.owner).run();
  await age();
  assert.equal((await a.save('home', home('相册', url))).status, 200);
  await age();
  const restore = await a.save('home', home(), 1, true);
  assert.equal(restore.status, 200);
  assert.equal((await (await a.get('rollback')).json()).data.rooms[0].photo, url);
  assert.equal((await a.call(url.slice(5))).status, 200);
  const remove = await a.save('home', home(), 2, true);
  assert.equal(remove.status, 200);
  for (let i = 0; i < 50 && (await bucket.list({ prefix })).objects.length; i++) {
    await new Promise(resolve => setTimeout(resolve, 40));
  }
  assert.equal((await a.call(url.slice(5))).status, 404);
  assert.equal((await bucket.list({ prefix })).objects.length, 0);
});
