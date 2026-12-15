import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { executablePath } from './browser-path.mjs';

await mkdir('.qa', { recursive: true });
const html = await readFile(process.argv[2] || '.qa/MyLife.html');
const browser = await chromium.launch({
  executablePath, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], headless: true,
});
const errors = [], requests = [];
const url = 'https://offline.example.org/MyLife.html';
const contextOptions = { viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', offline: true };
const ctx = await browser.newContext(contextOptions);
// A managed browser can deny file: URLs. Feed the exact output bytes without a server or a network connection.
const serveOffline = async route => {
  const req = route.request();
  const path = req.url().split('?')[0];
  if (req.isNavigationRequest() && path === url) {
    return route.fulfill({ status: 200, contentType: 'text/html; charset=UTF-8', body: html });
  }
  requests.push(path.slice(0, 95));
  return route.abort();
};
await ctx.route('**/*', serveOffline);
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
page.on('pageerror', e => errors.push(e.message.slice(0, 180)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 180)); });
const button = name => page.getByRole('button', { name, exact: true });
async function capture(file) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].filter(i => i.loading !== 'lazy' || i.complete).map(i => i.decode()));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await page.screenshot({ path: '.qa/art-' + file + '.png', animations: 'disabled' });
}
async function findCable() {
  await page.getByRole('searchbox', { name: '全屋搜索' }).fill('透明数码整理盒 编织');
  await page.locator('.storage-results button').first().click();
  await page.locator('.is-hit img').evaluate(img => img.decode());
  assert.match(await page.locator('.storage-path-caption').innerText(), /书房.*靠墙橡木书柜.*中层收纳.*透明数码整理盒/);
}
const saved = () => page.waitForFunction(() =>
  document.querySelector('.storage-item-card.is-hit .storage-qty span')?.textContent === '4');

try {
  await page.goto(url);
  await page.locator('.entry-core').waitFor();
  assert.equal(await page.evaluate(() => navigator.onLine), false);
  assert.deepEqual(await page.locator('.entry-core').boundingBox(), { x: 608, y: 338, width: 224, height: 224 });
  assert.equal(await page.locator('video').getAttribute('src'), null);
  await capture('gate');
  await page.locator('.entry-core').click();
  await page.waitForFunction(() => document.querySelector('video')?.currentTime > .15);
  assert.deepEqual(await page.locator('video').evaluate(v => [v.duration, v.videoWidth, v.videoHeight]), [24, 1600, 900]);
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '你的名字');
  await capture('entry');
  await page.locator('.entry-field input').fill('体验');
  await page.keyboard.press('Enter');
  await page.locator('.ov-recent a').first().waitFor();
  await capture('overview');
  console.log('PASS 离线首屏、唤醒后播放内嵌视频、创建本机档案和进入总览');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('.card-storage').click();
  await page.getByRole('link', {name:'户型设计'}).click();
  await page.locator('.fp-scan-launch').click();
  await page.locator('.scan-summary').waitFor();
  assert.match(await page.locator('.scan-summary').innerText(), /4 个房间 · 4 扇门 · 5 扇窗/);
  await button('取消').click();
  await page.locator('.fp-vision-launch').click();
  await button('示例照片').click();
  await page.locator('.vision-items').filter({hasText:'椅子'}).waitFor();
  await button('更换').click();
  await button('短片 · 6 秒').click();
  await page.locator('.vision-strip').waitFor();
  assert.ok(await page.locator('.vision-strip button').count() >= 3);
  await page.locator('.vision-strip button').last().click();
  await page.locator('.vision-items').filter({hasText:'床'}).waitFor();
  await button('返回户型设计').click();
  assert.deepEqual(requests, []);
  assert.deepEqual(errors, []);
  console.log('PASS 断网单文件在 Worker 中识别户型、示例照片和视频，无模型外链或额外请求');
  await button('保存户型').click();
  await page.getByText('已保存', {exact:true}).waitFor();
  await button('三维预览').click();
  await page.locator('.fp-shell[data-rendered=true]').waitFor();
  await button('漫游').click();
  await page.getByLabel('漫游房间').selectOption('study');
  await capture('walk');
  await button('退出漫游').click();
  const glb = page.waitForEvent('download');
  await button('导出三维模型 · GLB').click();
  const bytes = await readFile(await (await glb).path());
  assert.equal(bytes.toString('utf8',0,4),'glTF');
  await page.getByRole('link', {name:'返回住宅'}).click();
  console.log('PASS 离线保存户型、加载三维漫游和导出 GLB');
  await page.getByRole('link', {name:'房间管理'}).click();
  await page.locator('[data-rendered="studio-3d"]').waitFor();
  await capture('studio');
  await page.locator('.storage-hotspot', { hasText: '窗边胡桃木' }).click();
  await page.locator('.storage-item-card img').first().evaluate(img => img.decode());
  await capture('open-drawer');
  await button('收起抽屉').click();
  await button('家具画廊').click();
  await page.locator('.gallery-card').first().waitFor();
  await capture('gallery');
  await findCable();
  await capture('drawer');
  await button('增加 Type-C 编织快充线 数量').click();
  await saved();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.locator('[data-rendered="studio-3d"]').waitFor();
  await findCable();
  await saved();
  await capture('mobile');
  const storage = await page.evaluate(async () => ({
    standard: localStorage.getItem('mylife.profile'), profile: JSON.parse(localStorage.getItem('mylife.review.v2.profile')),
    dbs: (await indexedDB.databases()).map(x => x.name).sort(),
  }));
  assert.equal(storage.standard, null);
  assert.equal(storage.profile.name, '体验');
  assert.deepEqual(storage.dbs, ['mylife-review-v2-home-storage', 'mylife-review-v2-wardrobe']);
  console.log('PASS 3D、画廊、子盒定位、数量、390px 刷新和预览存储隔离');

  await button('房间设置').click();
  await button('备份与恢复').click();
  const download = page.waitForEvent('download');
  await button('导出收纳备份').click();
  const file = await readFile(await (await download).path(), 'utf8');
  assert.doesNotMatch(file, /\/assets\/|\/api\/images\//);
  assert.match(file, /data:image\/webp;base64,/);
  assert.equal(JSON.parse(file).data.rooms.length, 2);
  assert.equal(JSON.parse(file).data.floorPlan.rooms.length, 3);
  await page.getByLabel('选择完整备份').setInputFiles({ name: 'my.json', mimeType: 'application/json', buffer: Buffer.from(file) });
  await button('确认恢复备份').waitFor();
  await button('取消恢复').click();
  await button('关闭弹窗').click();
  console.log('PASS 完全离线导出含图片的 JSON 并校验恢复预览');

  if (await page.locator('.storage-inspector').count()) await button('收起抽屉').click();
  await page.getByRole('link', {name:'返回住宅'}).click();
  await page.locator('.lh-viewport[data-view="plan"][data-settled="true"]').waitFor();
  const search = page.getByRole('searchbox',{name:'全屋搜索'});
  await search.click();
  await search.fill('编织');
  await page.locator('.lh-results button').first().click();
  await page.locator('.lh-viewport[data-view="oak-bookcase"][data-slot="box-tech"][data-settled="true"]').waitFor();
  await page.locator('.lh-found').waitFor();
  await saved();
  assert.deepEqual(requests, []);
  await capture('home');
  await page.getByRole('link',{name:'房间管理'}).click();
  await page.locator('[data-rendered="studio-3d"]').waitFor();
  console.log('PASS 离线解压住宅、加载材质、打开书柜子盒并保留数量');

  await page.locator('.hud-brand').click();
  await page.locator('.entry-core').click();
  await page.getByText('欢迎回来，体验').waitFor();
  await capture('return');
  await page.locator('.entry-tools button').click();
  await page.locator('.archive-links a').first().click();
  await page.locator('.direction-a').waitFor();
  await page.locator('.direction-switch button').last().click();
  await page.locator('.direction-b').waitFor();
  await page.locator('.lab-brand').click();
  await page.locator('.entry-core').waitFor();
  assert.deepEqual(requests, []);
  assert.deepEqual(errors, []);
  console.log('PASS 重返入口、A/B 归档往返，无页面错误或额外请求');
  if (process.argv.includes('--cloud')) await roundTrip(file);
} catch (error) {
  console.error({ requests, errors });
  throw error;
} finally { await browser.close(); }

async function roundTrip(file) {
  const { cloudFixture, attachGateway } = await import('./cloud-fixture.mjs');
  const worker = await cloudFixture({ assets: true });
  const origin = 'https://transfer.example.org';
  const site = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1366, height: 820 } });
  const clean = await browser.newContext({ ...contextOptions, reducedMotion: 'reduce' });
  const click = (p, name) => p.getByRole('button', { name, exact: true }).click();
  async function archive(p) {
    await click(p, '房间设置');
    await click(p, '备份与恢复');
  }
  async function restore(p, data, count, source) {
    await archive(p);
    await p.getByLabel('选择完整备份').setInputFiles({ name: 'transfer.json', mimeType: 'application/json', buffer: Buffer.from(data) });
    await click(p, '确认恢复备份');
    await p.getByRole('dialog').waitFor({ state: 'detached' });
    await p.getByRole('searchbox', { name: '全屋搜索' }).fill('透明数码整理盒 编织');
    await p.locator('.storage-results button').first().click();
    assert.match(await p.locator('.storage-path-caption').innerText(), /书房.*靠墙橡木书柜.*中层收纳.*透明数码整理盒/);
    assert.equal(await p.locator('.is-hit .storage-qty span').innerText(), String(count));
    const img = p.locator('.is-hit img');
    assert.match(await img.getAttribute('src'), source);
    return img.evaluate(async el => {
      await el.decode();
      const bytes = await (await fetch(el.src)).arrayBuffer();
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
    });
  }
  try {
    await attachGateway(site, worker, origin, { name: 'transfer' });
    const account = await site.newPage();
    account.on('pageerror', e => errors.push(e.message));
    await account.goto(origin + '/');
    await account.locator('.entry-core').click();
    await click(account, '使用当前账号继续');
    await account.locator('.card-storage').click();
    await account.getByRole('link', {name:'房间管理'}).click();
    await click(account, '家具画廊');
    const fromCloud = await restore(account, file, 4, /^\/api\/images\//);
    await click(account, '增加 Type-C 编织快充线 数量');
    await account.locator('.is-hit .storage-qty span', { hasText: '5' }).waitFor();
    await archive(account);
    const download = account.waitForEvent('download');
    await click(account, '导出收纳备份');
    const next = await readFile(await (await download).path(), 'utf8');
    assert.deepEqual(JSON.parse(next).data.floorPlan, JSON.parse(file).data.floorPlan);
    assert.doesNotMatch(next, /\/api\/images\/|\/assets\/|@example\.org/);

    await clean.route('**/*', serveOffline);
    const local = await clean.newPage();
    local.on('pageerror', e => errors.push(e.message));
    await local.goto(url + '#storage/manage');
    await click(local, '家具画廊');
    const fromFile = await restore(local, next, 5, /^data:image\//);
    assert.deepEqual(fromFile, fromCloud);
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
    console.log('PASS 离线备份 → 账号 → 新的离线预览，核对嵌套路径、数量和照片 SHA-256');
  } finally {
    await Promise.all([site.close(), clean.close()]);
    await worker.dispose();
  }
}
