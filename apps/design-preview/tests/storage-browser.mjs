import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { OrthographicCamera, Vector3 } from 'three';
import { executablePath } from './browser-path.mjs';

const base = process.env.PREVIEW_URL || 'http://127.0.0.1:4173';
const entry = base + '/design-preview/core';
const legacyHtml = process.env.STORAGE_LEGACY_HTML || fileURLToPath(new URL('../../../tools/storage-migration/legacy-offline.html', import.meta.url));
const output = process.env.STORAGE_QA_DIR || '.qa/storage';
const browser = await chromium.launch({
  executablePath,
  headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-networking'],
});
const errors = [], passed = [];
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
const page = await context.newPage();
const button = (p, name) => p.getByRole('button', { name, exact: true });
const rendered = p => p.locator('canvas[data-rendered="cottage"]').waitFor();
const until = async (read, verify) => {
  await assert.doesNotReject(async () => {
    for (let i = 0; i < 60; i++) { if (verify(await read())) return; await new Promise(r => setTimeout(r, 100)); }
    assert.fail('Expected state, received ' + JSON.stringify(await read()).slice(0, 1000));
  });
};
const home = p => p.evaluate(() => new Promise(resolve => {
  const open = indexedDB.open('mylife-home-storage', 1);
  open.onsuccess = () => {
    const db = open.result, get = db.transaction('homes').objectStore('homes').get('home');
    get.onsuccess = () => { db.close(); resolve(get.result); };
  };
}));
const check = async (name, action) => { await action(); passed.push(name); console.log('PASS', name); };
function watch(p) {
  p.setDefaultTimeout(18000);
  p.on('pageerror', e => errors.push(e.message));
  p.on('response', res => { if (res.url().startsWith(base) && res.status() >= 400) errors.push(res.status() + ' ' + res.url()); });
}
async function place(p, x, z) {
  const r = await p.locator('.storage-stage canvas').boundingBox();
  const a = r.width / r.height, half = Math.max(6.82, 8.16 / a);
  const camera = new OrthographicCamera(-half * a, half * a, half, -half, .1, 160);
  const target = new Vector3(6, 2.16, 4.65);
  camera.position.set(target.x + 24 * Math.sin(.16) * Math.cos(.48), target.y + 24 * Math.sin(.48), target.z + 24 * Math.cos(.16) * Math.cos(.48));
  camera.lookAt(target); camera.updateMatrixWorld();
  const q = new Vector3(x + .5, 0, z + .5).project(camera);
  await p.mouse.click(r.x + (q.x + 1) * r.width / 2, r.y + (1 - q.y) * r.height / 2);
}
async function located(p, query, name) {
  await p.getByRole('searchbox', { name: '全屋搜索' }).fill(query);
  const result = p.locator('.storage-results button').filter({ hasText: name });
  await result.click();
  const hit = p.locator('.storage-item.is-hit');
  await hit.waitFor(); assert.ok((await hit.innerText()).includes(name));
}
const report = () => fs.writeFile(path.join(output, 'report.json'), JSON.stringify({ entry, time: new Date().toISOString(), passed, errors }, null, 2));
try {
  await fs.mkdir(output, { recursive: true });
  watch(page);
  await check('ML 首页进入「我的收纳箱」模块，同源加载可交互房间', async () => {
    const requests = [];
    page.on('request', r => requests.push(r.url()));
    await page.goto(entry);
    await page.getByRole('button', { name: '唤醒 VESPER 能源核心' }).click();
    await page.getByLabel('你的名字').fill('测试');
    await page.getByRole('button', { name: /进入/ }).click();
    await page.getByRole('heading', { name: '模块总览' }).waitFor();
    assert.equal(await page.locator('.module-card').count(), 2);
    assert.ok(!requests.some(u => u.includes('/home-storage/wall.webp')));
    await page.screenshot({ path: path.join(output, 'modules.png') });
    await page.getByRole('link', { name: '我的收纳箱' }).click();
    await rendered(page);
    assert.equal(new URL(page.url()).hash, '#storage');
    assert.equal(await page.locator('iframe').count(), 0);
    assert.ok(requests.some(u => u === base + '/assets/home-storage/wall.webp'));
    assert.ok(requests.every(u => !/^https?:/.test(u) || new URL(u).origin === new URL(base).origin));
    assert.equal(await page.locator('.storage-identity h2').innerText(), '书房');
    await page.screenshot({ path: path.join(output, 'desktop.png') });
  });
  await check('从场景放置并撤回地板，搬动和旋转柜子，抽屉归属保持稳定', async () => {
    await place(page, 7, 6);
    await until(() => home(page), h => h?.rooms[0].world.blocks.length === 1);
    await button(page, '撤回').click();
    await until(() => home(page), h => h.rooms[0].world.blocks.length === 0);
    const original = (await home(page)).rooms[0].cabinet.drawers;
    await page.locator('[data-tool=chest]').click(); await place(page, 8, 6);
    await until(() => home(page), h => h.rooms[0].world.chest.join(',') === '8,6');
    await button(page, '转柜子').click();
    await until(() => home(page), h => h.rooms[0].cabinet.turn === 1);
    assert.deepEqual((await home(page)).rooms[0].cabinet.drawers, original);
  });
  await check('打开柜子、记入说明和照片、刷新后按备注定位', async () => {
    await button(page, '找物').click(); await page.locator('.storage-pin').click();
    await button(page, '中层抽屉').click(); await button(page, '记一件').click();
    await page.getByLabel('物品名称', { exact: true }).fill('相机备用电池');
    await page.getByLabel('物品说明').fill('贴着橙色胶带');
    await page.getByLabel('物品照片（选填）').setInputFiles({
      name: 'battery.png', mimeType: 'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP0sAAAAASUVORK5CYII=', 'base64'),
    });
    await page.getByAltText('物品照片预览').waitFor();
    await button(page, '保存物品').click(); await page.locator('.storage-item.is-hit').waitFor();
    await page.reload(); await rendered(page);
    await located(page, '橙色 中层', '相机备用电池');
    assert.ok(await page.locator('.storage-item.is-hit img').isVisible());
    assert.ok((await page.locator('.storage-hint').innerText()).includes('我的家 › 书房 › 窗边矮柜 › 中层抽屉'));
    assert.deepEqual((await home(page)).rooms[0].world.chest, [8, 6]);
    await page.screenshot({ path: path.join(output, 'drawer.png') });
  });
  await check('从总览定位、改名、调整抽屉，以及返回 ML 后重进', async () => {
    await button(page, '全屋总览').click();
    await page.getByRole('searchbox', { name: '筛选总览' }).fill('橙色');
    await page.locator('.storage-overview-item').click();
    await page.locator('.storage-item.is-hit').click();
    const select = page.getByLabel('存放位置');
    await select.selectOption({ label: '我的家 › 书房 › 窗边矮柜 › 下层抽屉' });
    await button(page, '保存物品').click();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    await button(page, '房间设置').click();
    await page.getByLabel('房间名称').fill('工作间'); await page.getByLabel('抽屉数量').fill('2');
    assert.ok((await page.getByRole('dialog').innerText()).includes('移到第 2 层'));
    await button(page, '保存设置').click();
    await page.getByRole('link', { name: '返回模块总览' }).click();
    await page.getByRole('link', { name: '我的收纳箱' }).click(); await rendered(page);
    await located(page, '工作间 橙色', '相机备用电池');
    assert.ok((await page.locator('.storage-hint').innerText()).endsWith('第 2 层抽屉'));
  });
  const legacy = { room: '储物间', cab: { name: '工具柜', bays: 2, turn: 1, width: 240, x: 3.55, y: .66, finish: 'sage' },
    world: { blocks: [[3, 0, 3, 'stone']], chest: [4, 3], chestY: 0 },
    items: [{ id: 'key', name: '卷尺', note: '黄色外壳', bay: 0 }] };
  let migration = Buffer.from(JSON.stringify({ format: 'mylife-legacy-room', sourceId: 'test-source', record: legacy }));
  await check('从旧离线文件的实际设置导出记录', async () => {
    const old = await context.newPage();
    await old.goto(pathToFileURL(legacyHtml).href);
    await old.evaluate(data => localStorage.setItem('wuyu.study.v1', JSON.stringify(data)), legacy);
    await old.reload(); await old.locator('#configure').click();
    const download = old.waitForEvent('download'); await old.locator('#exportHomeRecord').click();
    const chunks = []; for await (const chunk of await (await download).createReadStream()) chunks.push(chunk);
    migration = Buffer.concat(chunks); assert.deepEqual(JSON.parse(migration).record, legacy);
    await old.close();
  });
  await check('导入旧房间保留现有记录，全屋搜索跨房间定位，重复导入与损坏文件不影响数据', async () => {
    const setup = async buffer => {
      await button(page, '房间设置').click(); await page.getByText('导入独立版记录', { exact: true }).click();
      await page.getByLabel('选择独立版记录').setInputFiles({ name: '收纳.json', mimeType: 'application/json', buffer });
    };
    await setup(migration); await button(page, '导入到我的家').click();
    await page.getByLabel('当前房间').waitFor();
    const data = await home(page);
    assert.equal(data.rooms.length, 2); assert.deepEqual(data.rooms[1].world, legacy.world);
    await located(page, '工作间 橙色', '相机备用电池');
    assert.equal(await page.getByLabel('当前房间').inputValue(), data.rooms[0].id);
    await located(page, '黄色', '卷尺');
    assert.equal(await page.getByLabel('当前房间').inputValue(), data.rooms[1].id);
    await setup(migration); await button(page, '导入到我的家').click(); await page.getByRole('alert').filter({ hasText: '已' }).waitFor();
    await page.getByLabel('选择独立版记录').setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
    await page.getByRole('alert').filter({ hasText: '无法识别' }).waitFor();
    assert.deepEqual(await home(page), data); await page.keyboard.press('Escape');
  });
  await check('其他 ML 标签页同步一次保存，离开与重进只有一个场景', async () => {
    const second = await context.newPage(); watch(second); await second.goto(entry + '#storage'); await rendered(second);
    await located(second, '黄色', '卷尺'); await second.locator('.storage-item.is-hit').click();
    await second.getByLabel('物品说明').fill('黄色外壳，五米长'); await button(second, '保存物品').click();
    await page.locator('.storage-status').filter({ hasText: '已同步' }).waitFor();
    await located(page, '五米长', '卷尺'); await second.close();
    await page.getByRole('link', { name: '返回模块总览' }).click(); await page.goBack(); await rendered(page);
    assert.equal(await page.locator('.storage-stage canvas').count(), 1);
  });
  await check('390px 触屏从 ML 进入，通过备注打开中层抽屉，页面无横向溢出', async () => {
    const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    const m = await mobile.newPage(); watch(m); await m.goto(entry + '#space');
    await m.getByRole('link', { name: '我的收纳箱' }).tap(); await rendered(m);
    const first = await m.screenshot();
    await located(m, '蓝色挂绳', '备用钥匙');
    assert.equal(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const second = await m.screenshot();
    const frame = await browser.newPage({ viewport: { width: 904, height: 954 }, deviceScaleFactor: 1 });
    const panel = (label, shot) => '<div><h2>' + label + '</h2><img alt="" src="data:image/png;base64,' + shot.toString('base64') + '"></div>';
    await frame.setContent('<style>*{box-sizing:border-box}body{margin:0;padding:24px 22px;display:flex;justify-content:space-around;background:#eeeae1;color:#483c31;font:16px "Microsoft YaHei",sans-serif}h2{margin:0 0 10px;font-size:20px}img{width:410px;display:block;border:10px solid #282a29;border-radius:34px;box-shadow:0 5px 12px #3b322b30}</style>' + panel('进入我的收纳箱', first) + panel('搜索后打开抽屉', second));
    await frame.locator('img').evaluateAll(imgs => Promise.all(imgs.map(i => i.decode())));
    await frame.screenshot({ path: path.join(output, 'mobile-flow.png') });
    await frame.close(); await mobile.close();
  });
  assert.deepEqual(errors, []);
  console.log(passed.length + ' groups passed.');
} finally { await report(); await browser.close(); }
