import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { executablePath } from './browser-path.mjs';

const base = process.env.PREVIEW_URL || 'http://127.0.0.1:4173';
const entry = base + '/design-preview/core';
const legacyHtml = process.env.STORAGE_LEGACY_HTML || fileURLToPath(new URL('../../../tools/storage-migration/legacy-offline.html', import.meta.url));
const output = process.env.STORAGE_QA_DIR || '.qa/storage';
const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-networking'],
});
const errors = [], passed = [];
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
const page = await context.newPage();
const button = (p, name) => p.getByRole('button', { name, exact: true });
const rendered = p => p.locator('canvas[data-rendered="studio-3d"]').waitFor();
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
async function located(p, query, name) {
  await p.getByRole('searchbox', { name: '全屋搜索' }).fill(query);
  const result = p.locator('.storage-results button').filter({ hasText: name }).first();
  await result.click();
  const hit = p.locator('.storage-item.is-hit');
  await hit.waitFor();
  assert.ok((await hit.innerText()).includes(name));
}
const report = () => fs.writeFile(path.join(output, 'report.json'), JSON.stringify({ entry, time: new Date().toISOString(), passed, errors }, null, 2));

try {
  await fs.mkdir(output, { recursive: true });
  watch(page);

  await check('ML 首页进入「我的家」与房间管理： 85%+ 留白 3D 暖木空间 + 多家具光点 + 家具画廊切换', async () => {
    const requests = [];
    page.on('request', r => requests.push(r.url()));
    await page.goto(entry);
    await page.getByRole('button', { name: '唤醒 VESPER 能源核心' }).click();
    await page.getByLabel('你的名字').fill('测试');
    await page.getByRole('button', { name: /进入/ }).click();
    await page.getByRole('heading', { name: '模块总览' }).waitFor();
    assert.equal(await page.locator('.module-card').count(), 2);
    await page.screenshot({ path: path.join(output, 'modules.png') });
    await page.getByRole('link', { name: '我的家' }).click();
    await page.locator('.lakehouse').waitFor();
    assert.equal(new URL(page.url()).hash, '#storage');
    assert.equal(await page.locator('.storage-topbar').count(), 0);
    await page.getByRole('link', { name: '房间管理' }).click();
    await rendered(page);
    assert.equal(new URL(page.url()).hash, '#storage/manage');
    assert.equal(await page.locator('iframe').count(), 0);
    assert.ok(requests.every(u => !/^https?:/.test(u) || new URL(u).origin === new URL(base).origin));
    assert.equal(await page.getByLabel('当前房间').inputValue(), 'study');
    // 渐进式呈现：默认不打开右侧抽屉、不显示底部布置栏
    assert.equal(await page.locator('.storage-inspector').count(), 0);
    assert.equal(await page.locator('.storage-arrange-dock').count(), 0);
    assert.equal(await page.locator('.storage-hotspot').count(), 4);
    await page.screenshot({ path: path.join(output, 'desktop.png') });

    // 切换到 Apple 极简家具画廊
    await button(page, '家具画廊').click();
    await page.locator('.storage-gallery').waitFor();
    assert.equal(await page.locator('.gallery-card:not(.gallery-card--add)').count(), 4);
    await page.locator('.gallery-photo').evaluateAll(imgs => Promise.all(imgs.map(i => i.decode())));
    await page.screenshot({ path: path.join(output, 'gallery.png') });
    await page.locator('.gallery-card', { hasText: '靠墙橡木书柜' }).click();
    await page.locator('.storage-inspector').waitFor();
    await page.locator('.storage-layers button', { hasText: '中层收纳' }).click();
    await page.locator('.storage-nested-title', { hasText: '透明数码整理盒' }).waitFor();
    await button(page, '收起抽屉').click();
    await button(page, '3D 空间').click();
    await rendered(page);
  });

  await check('自由布置模式：新增家具、旋转与撤回，物品归属稳定', async () => {
    await button(page, '布置').click();
    await page.locator('.storage-arrange-dock').waitFor();
    await page.locator('.storage-hotspot', { hasText: '滚轮小推车' }).click();
    await button(page, '旋转').click();
    await until(() => home(page), h => h?.rooms[0].furniture.find(f => f.id === 'rolling-cart')?.turn === 1);
    await page.locator('[data-kind="trunk"]').click();
    const box = await page.locator('.storage-stage canvas').boundingBox();
    await page.mouse.click(box.x + box.width * 0.52, box.y + box.height * 0.62);
    await until(() => home(page), h => h?.rooms[0].furniture.length === 5);
    await button(page, '撤回').click();
    await until(() => home(page), h => h?.rooms[0].furniture.length === 4);
    await button(page, '完成布置').click();
  });

  await check('盒中套盒、记入说明/数量/照片，刷新后按子盒与备注定位', async () => {
    await page.locator('.storage-hotspot', { hasText: '窗边胡桃木五斗柜' }).click();
    await page.locator('.storage-inspector').waitFor();
    await page.locator('.storage-layers button', { hasText: '中层抽屉' }).click();
    await button(page, '子收纳盒').click();
    await page.getByLabel('子收纳盒名称').fill('电池整理袋');
    await button(page, '添加子盒').click();
    await page.locator('.storage-nested-title', { hasText: '电池整理袋' }).waitFor();
    await button(page, '放入物品').click();
    await page.getByLabel('物品名称', { exact: true }).fill('相机备用电池');
    await page.getByLabel('数量').fill('2');
    await page.getByLabel('物品说明').fill('贴着橙色胶带');
    await page.getByLabel('实物照片（选填，本机自动压缩）').setInputFiles({
      name: 'battery.webp', mimeType: 'image/webp',
      buffer: await fs.readFile('public/assets/storage-studio/item-charger.webp'),
    });
    await page.getByAltText('物品照片预览').waitFor();
    await button(page, '保存物品').click();
    await page.locator('.storage-item.is-hit').waitFor();
    await page.getByRole('button', { name: '增加 相机备用电池 数量' }).click();
    await until(() => home(page), h => {
      const box = h?.rooms[0].furniture[0].drawers[1].boxes.find(b => b.name === '电池整理袋');
      return box?.items.find(i => i.name === '相机备用电池')?.quantity === 3;
    });
    await page.reload();
    await rendered(page);
    await located(page, '橙色 电池整理袋', '相机备用电池');
    const photo = page.locator('.storage-item.is-hit img');
    assert.ok(await photo.isVisible());
    assert.ok(await photo.evaluate(async img => { await img.decode(); return img.naturalWidth >= 240; }));
    assert.ok((await page.locator('.storage-path-caption').innerText()).includes('窗边胡桃木五斗柜 › 中层抽屉 › 电池整理袋'));
    await page.screenshot({ path: path.join(output, 'drawer.png') });
  });

  await check('从全屋清单定位、跨层搬移物品、房间设置改名，以及返回 ML 重进', async () => {
    await button(page, '清单').click();
    await page.getByRole('searchbox', { name: '筛选全屋清单' }).fill('橙色');
    await page.locator('.storage-overview-item').click();
    await page.locator('.storage-item.is-hit .storage-item-main').click();
    const select = page.getByLabel('存放位置（支持房间 › 家具 › 层 › 子盒）');
    await select.selectOption({ label: '我的家 › 书房 › 窗边胡桃木五斗柜 › 下层抽屉' });
    await button(page, '保存物品').click();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    await button(page, '房间设置').click();
    await page.getByLabel('房间名称').fill('工作间');
    await page.getByLabel('抽屉 / 隔层数').fill('2');
    assert.ok((await page.getByRole('dialog').innerText()).includes('移到第 2 层'));
    await button(page, '保存设置').click();
    await page.getByRole('link', { name: '返回模块总览' }).click();
    await page.getByRole('link', { name: '我的家' }).click();
    await page.locator('.lakehouse').waitFor();
    assert.equal(new URL(page.url()).hash, '#storage');
    assert.equal(await page.locator('.storage-topbar').count(), 0);
    await page.getByRole('link', { name: '房间管理' }).click();
    await rendered(page);
    await located(page, '工作间 橙色', '相机备用电池');
    assert.ok((await page.locator('.storage-path-caption').innerText()).includes('中层抽屉'));
  });

  const legacy = {
    room: '储物间',
    cab: { name: '工具柜', bays: 2, turn: 1, width: 240, x: 3.55, y: .66, finish: 'sage' },
    world: { blocks: [[3, 0, 3, 'stone']], chest: [4, 3], chestY: 0 },
    items: [{ id: 'key', name: '卷尺', note: '黄色外壳', bay: 0 }],
  };
  let migration = Buffer.from(JSON.stringify({ format: 'mylife-legacy-room', sourceId: 'test-source', record: legacy }));

  await check('从旧离线文件的实际设置导出记录', async () => {
    const old = await context.newPage();
    try { await old.goto(pathToFileURL(legacyHtml).href); }
    catch (error) {
      // Managed Chromium may block file://. Fulfil the same unmodified bytes under an isolated test origin.
      if (!String(error).includes('ERR_BLOCKED_BY_ADMINISTRATOR')) throw error;
      const fixture = 'https://legacy.mylife.test/legacy-offline.html';
      await old.route(fixture, route => route.fulfill({ path: legacyHtml, contentType: 'text/html; charset=utf-8' }));
      await old.goto(fixture);
    }
    await old.evaluate(data => localStorage.setItem('wuyu.study.v1', JSON.stringify(data)), legacy);
    await old.reload();
    await old.locator('#configure').click();
    const download = old.waitForEvent('download');
    await old.locator('#exportHomeRecord').click();
    const chunks = [];
    for await (const chunk of await (await download).createReadStream()) chunks.push(chunk);
    migration = Buffer.concat(chunks);
    assert.deepEqual(JSON.parse(migration).record, legacy);
    await old.close();
  });

  await check('导入旧房间保留现有多房间，全屋搜索跨房间定位，重复导入与损坏文件不影响数据', async () => {
    const setup = async buffer => {
      await button(page, '房间设置').click();
      await page.getByText('导入独立版记录', { exact: true }).click();
      await page.getByLabel('选择独立版记录').setInputFiles({ name: '收纳.json', mimeType: 'application/json', buffer });
    };
    await setup(migration);
    await button(page, '导入到我的家').click();
    const data = await home(page);
    assert.equal(data.rooms.length, 3);
    const imported = data.rooms.find(r => r.name === '储物间');
    assert.ok(imported);
    assert.deepEqual(imported.world, legacy.world);
    await located(page, '工作间 橙色', '相机备用电池');
    assert.equal(await page.getByLabel('当前房间').inputValue(), data.rooms[0].id);
    await located(page, '黄色', '卷尺');
    assert.equal(await page.getByLabel('当前房间').inputValue(), imported.id);
    await setup(migration);
    await button(page, '导入到我的家').click();
    await page.getByRole('alert').filter({ hasText: '已' }).waitFor();
    await page.getByLabel('选择独立版记录').setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
    await page.getByRole('alert').filter({ hasText: '无法识别' }).waitFor();
    const invalidPhoto = { ...legacy, items: [{ ...legacy.items[0], photo: 'data:image/jpeg;base64,AAAA' }] };
    await page.getByLabel('选择独立版记录').setInputFiles({
      name: 'broken-photo.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(invalidPhoto)),
    });
    await page.getByRole('alert').filter({ hasText: '损坏的照片' }).waitFor();
    await page.screenshot({ path: path.join(output, 'legacy-error.png') });
    assert.equal(await button(page, '导入到我的家').count(), 0);
    assert.deepEqual(await home(page), data);
    await page.keyboard.press('Escape');
  });

  await check('其他 ML 标签页同步一次保存，离开与重进只有一个场景', async () => {
    const second = await context.newPage();
    watch(second);
    await second.goto(entry + '#storage/manage');
    await rendered(second);
    await located(second, '黄色', '卷尺');
    await second.locator('.storage-item.is-hit .storage-item-main').click();
    await second.getByLabel('物品说明').fill('黄色外壳，五米长');
    await button(second, '保存物品').click();
    await page.locator('.storage-status').filter({ hasText: '已同步' }).waitFor();
    await located(page, '五米长', '卷尺');
    await second.close();
    await page.getByRole('link', { name: '返回模块总览' }).click();
    await page.goBack();
    await rendered(page);
    assert.equal(await page.locator('.storage-stage canvas').count(), 1);
  });

  await check('390px 触屏从 ML 进入，通过备注打开抽屉，页面无横向溢出', async () => {
    const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    const m = await mobile.newPage();
    watch(m);
    await m.goto(entry + '#space');
    await m.getByRole('navigation', {name:'模块导航'}).getByRole('link', { name: '我的家', exact:true }).tap();
    await m.locator('.lakehouse').waitFor();
    await m.getByRole('link', { name: '房间管理' }).tap();
    await rendered(m);
    const first = await m.screenshot();
    await located(m, '蓝色挂绳', '备用钥匙');
    await m.locator('img.storage-thumb').evaluateAll(imgs => Promise.all(imgs.map(i => i.decode().catch(() => {}))));
    assert.equal(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const second = await m.screenshot();
    const frame = await browser.newPage({ viewport: { width: 904, height: 954 }, deviceScaleFactor: 1 });
    const panel = (label, shot) => '<div><h2>' + label + '</h2><img alt="" src="data:image/png;base64,' + shot.toString('base64') + '"></div>';
    await frame.setContent('<style>*{box-sizing:border-box}body{margin:0;padding:24px 22px;display:flex;justify-content:space-around;background:#eeeae1;color:#2c241d;font:16px "Microsoft YaHei",sans-serif}h2{margin:0 0 10px;font-size:20px}img{width:410px;display:block;border:10px solid #282a29;border-radius:34px;box-shadow:0 5px 12px #3b322b30}</style>' + panel('房间管理', first) + panel('搜索定位并拉开抽屉', second));
    await frame.locator('img').evaluateAll(imgs => Promise.all(imgs.map(i => i.decode())));
    await frame.screenshot({ path: path.join(output, 'mobile-flow.png') });
    await frame.close();
    await mobile.close();
  });

  assert.deepEqual(errors, []);
  console.log(passed.length + ' groups passed.');
} finally {
  await report();
  await browser.close();
}
