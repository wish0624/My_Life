import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { executablePath } from './browser-path.mjs';

const url = (process.env.PREVIEW_URL ?? 'http://127.0.0.1:4173') + '/#home';
const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const folder = '.qa/house';
await mkdir(folder, { recursive: true });
const errors = [];
let p;
const button = (name) => p.getByRole('button', { name, exact: true });
const viewport = () => p.locator('canvas.lh-viewport');
const input = () => p.getByRole('searchbox', { name: '全屋搜索' });
const hit = () => p.locator('.storage-item.is-hit');
const inspector = () => p.getByRole('complementary', { name: '家具收纳详情' });
async function open(mobile = false) {
  p = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: mobile,
    hasTouch: mobile,
    reducedMotion: mobile ? 'reduce' : 'no-preference',
  });
  p.setDefaultTimeout(45000);
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 190));
  });
  p.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url());
  });
  await p.goto(url);
  await settled('plan');
}
async function settled(view, slot) {
  await p.waitForFunction(
    ([view, slot]) => {
      const d = document.querySelector('.lh-viewport')?.dataset;
      return d?.view === view && (!slot || d.slot === slot) && d.settled === 'true';
    },
    [view, slot],
  );
}
async function shot(name) {
  await p.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].filter((el) => el.complete).map((el) => el.decode()));
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await p.screenshot({ path: folder + '/' + name + '.png', animations: 'disabled' });
}
async function search(q, view, slot) {
  await input().click();
  await input().fill(q);
  await p.locator('.lh-results button').first().click();
  await hit().waitFor();
  await settled(view, slot);
  assert.match(await hit().innerText(), new RegExp(q));
}
async function frameCheck() {
  const value = await viewport().evaluate((c) => {
    const sample = document.createElement('canvas');
    sample.width = 96;
    sample.height = 72;
    const ctx = sample.getContext('2d');
    ctx.drawImage(c, 0, 0, 96, 72);
    const pix = ctx.getImageData(0, 0, 96, 72).data;
    const colors = new Set();
    for (let i = 0; i < pix.length; i += 4)
      if (pix[i + 3] > 240) colors.add((pix[i] << 16) + (pix[i + 1] << 8) + pix[i + 2]);
    return { colors: colors.size, pixels: c.width * c.height };
  });
  assert.ok(value.colors > 280 && value.pixels > 250000, JSON.stringify(value));
}
async function visibleArea(locator) {
  const rect = await locator.boundingBox();
  const { width, height } = p.viewportSize();
  assert.ok(
    rect && rect.x >= -1 && rect.y >= -1 && rect.x + rect.width <= width + 1 && rect.y + rect.height <= height + 1,
    JSON.stringify(rect),
  );
  return rect;
}
async function move(start) {
  await p.waitForFunction((before) => {
    const p = document.querySelector('.lh-viewport').dataset.position;
    if (!p) return false;
    const [x, z] = p.split(',').map(Number);
    return Math.hypot(x - before[0], z - before[1]) > 0.09;
  }, start.split(',').map(Number));
}
try {
  await open();
  await frameCheck();
  assert.equal(await inspector().count(), 0);
  assert.equal(await p.locator('.lh-room:visible').count(), 3);
  assert.equal(await p.locator('.hud-header, .hud-tabbar, .storage-tools').count(), 0);
  await shot('plan');
  const pin = button('进入书房');
  const before = await pin.boundingBox();
  await p.mouse.move(600, 580);
  await p.mouse.down();
  await p.mouse.move(750, 640, { steps: 5 });
  await p.mouse.up();
  await p.waitForFunction(
    (x) => Math.abs(document.querySelector('[aria-label="进入书房"]').getBoundingClientRect().x - x) > 14,
    before.x,
  );
  await button('放大').click();
  await button('重置视角').click();
  await p.waitForFunction(
    (x) => Math.abs(document.querySelector('[aria-label="进入书房"]').getBoundingClientRect().x - x) < 1,
    before.x,
  );
  await settled('plan');
  console.log('PASS 米制全景、房间标点、旋转缩放与镜头复位');

  await button('进入客厅').click();
  await settled('living');
  await shot('living');
  const position = await viewport().getAttribute('data-position');
  await p.keyboard.down('w');
  await move(position);
  await p.keyboard.up('w');
  await button('重置视角').click();
  await p.waitForFunction((v) => document.querySelector('.lh-viewport').dataset.position === v, position);
  await settled('living');
  await button('打开燕麦棉麻储物箱').click();
  await settled('living-trunk');
  assert.match(await inspector().innerText(), /羊绒披肩毯/);
  assert.equal(await inspector().locator('.storage-sample-photo').count(), 2);
  await shot('trunk');
  await p.keyboard.press('Escape');
  await settled('living');
  await p.keyboard.press('Escape');
  await settled('plan');
  console.log('PASS 客厅行走、开箱、演示缩略图与 Esc 逐级返回');

  await button('书房').click();
  await settled('study');
  await shot('study');
  await p.keyboard.press('/');
  await input().fill('护照');
  await p.keyboard.press('Enter');
  await settled('window-cabinet', '0');
  const ring = p.locator('.lh-found');
  const target = await visibleArea(ring);
  assert.match(await hit().innerText(), /护照/);
  await shot('passport');
  await p.locator('.storage-layers button').nth(1).click();
  await settled('window-cabinet', '1');
  assert.match(await inspector().innerText(), /门禁卡/);
  await p.locator('.storage-layers button').first().click();
  await settled('window-cabinet', '0');
  assert.equal(await hit().count(), 0);
  await p.mouse.click(target.x + target.width / 2, target.y + target.height / 2);
  await hit().waitFor();
  assert.match(await hit().innerText(), /护照/);
  await button('增加 护照 数量').click();
  await hit().locator('.storage-qty span').filter({ hasText: '2' }).waitFor();
  console.log('PASS 键盘搜索、抽屉逐层展开、三维护照拾取与数量联动');

  await search('编织', 'oak-bookcase', 'box-tech');
  assert.match(await p.locator('.storage-path-caption').innerText(), /书房.*中层收纳.*透明数码整理盒/);
  await visibleArea(ring);
  await shot('cable');
  await button('上一级').click();
  await settled('oak-bookcase', '1');
  await p.locator('.storage-box-row').first().click();
  await settled('oak-bookcase', 'box-tech');
  await search('创可贴', 'living-sideboard', 'box-med');
  await visibleArea(ring);
  await search('护照', 'window-cabinet', '0');
  console.log('PASS 面板打开时连续搜索、书柜拉盒与跨房间子盒定位');

  await hit().locator('.storage-item-main').click();
  await p.getByLabel('存放位置（支持房间 › 家具 › 层 › 子盒）').selectOption('liv-1');
  await button('保存物品').click();
  await settled('living-sideboard', '0');
  await visibleArea(ring);
  assert.match(await p.locator('.storage-path-caption').innerText(), /客厅.*左抽屉/);
  await hit().locator('.storage-item-main').click();
  await button('移出清单').click();
  await button('确认移出').click();
  await ring.waitFor({ state: 'hidden' });
  await button('撤销').click();
  await hit().waitFor();
  await ring.waitFor();
  await p.getByRole('link', { name: '返回我的收纳箱' }).click();
  await p.locator('.storage-search input').fill('护照');
  await p.locator('.storage-results button').first().click();
  assert.match(await p.locator('.storage-path-caption').innerText(), /客厅.*左抽屉/);
  assert.equal(await hit().locator('.storage-qty span').textContent(), '2');
  await button('收起抽屉').click();
  await p.getByRole('link', { name: '参观样板间' }).click();
  await settled('plan');
  console.log('PASS 搬移、删除和撤销同步到真实柜格，原收纳箱与样板间共用记录');

  await button('卧室').click();
  await settled('bedroom');
  await shot('bedroom');
  await button('卧室收纳').click();
  await p.locator('.lh-locations button').click();
  await settled('closet');
  await shot('closet');
  assert.equal(await inspector().count(), 0);
  await button('启用衣柜收纳').click();
  await inspector().waitFor();
  await p.locator('.storage-layers button').nth(1).click();
  await button('放入物品').click();
  await p.getByLabel('物品名称').fill('米色风衣');
  await button('保存物品').click();
  await hit().waitFor();
  await p.reload();
  await settled('plan');
  await search('米色风衣', 'closet', '1');
  assert.match(await p.locator('.storage-path-caption').innerText(), /卧室.*挂衣区/);
  assert.equal(await ring.isVisible(), false);
  await button('收起抽屉').click();
  console.log('PASS 衣柜按需启用、自建物品、刷新后定位且不混用样例模型');

  await button('切换至傍晚').click();
  await p.locator('.lakehouse[data-night=true]').waitFor();
  await button('书房').click();
  await settled('study');
  await frameCheck();
  await shot('evening');
  await button('全屋清单').click();
  await p.getByRole('dialog', { name: '全屋物品清单' }).waitFor();
  await p.keyboard.press('Escape');
  await button('漫游帮助').click();
  await p.getByRole('dialog', { name: '湖畔居漫游' }).waitFor();
  await p.keyboard.press('Escape');
  await button('切换至日光').click();
  await p.locator('.lakehouse[data-night=false]').waitFor();
  await p.close();
  console.log('PASS 日夜照明切换、全屋清单与漫游帮助');

  await open(true);
  await frameCheck();
  await shot('mobile-plan');
  await button('卧室').tap();
  await settled('bedroom');
  await visibleArea(p.locator('.lh-nav'));
  const joy = await visibleArea(p.locator('.lh-stick'));
  const touchStart = await viewport().getAttribute('data-position');
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: joy.x + joy.width / 2, y: joy.y + 16 }],
  });
  await move(touchStart);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await settled('bedroom');
  await button('卧室收纳').tap();
  await p.locator('.lh-locations button').tap();
  await settled('closet');
  await button('关闭').tap();
  await button('书房').tap();
  await settled('study');
  await shot('mobile-study');
  assert.equal(await p.locator('.lh-dissolve').evaluate((el) => el.getAnimations().length), 0);
  await search('编织', 'oak-bookcase', 'box-tech');
  let panel = await visibleArea(inspector());
  assert.ok(panel.y > 290);
  const marker = await visibleArea(p.locator('.lh-found'));
  assert.ok(marker.y + marker.height < panel.y);
  await shot('mobile-cable');
  await search('护照', 'window-cabinet', '0');
  await shot('mobile-passport');
  await p.setViewportSize({ width: 844, height: 390 });
  await p.waitForFunction(() => document.querySelector('.storage-inspector').getBoundingClientRect().width < 445);
  panel = await visibleArea(inspector());
  assert.ok(panel.x > 360);
  await shot('landscape');
  console.log('PASS 390px 触控摇杆、减少动效、柜格定位与横竖屏构图');

  await button('收起抽屉').tap();
  await settled('study');
  await viewport().evaluate((el) => el.dispatchEvent(new Event('webglcontextlost', { cancelable: true })));
  await p.getByRole('alert').filter({ hasText: '暂时无法显示' }).waitFor();
  await input().click();
  await input().fill('备用钥匙');
  await p.locator('.lh-results button').first().click();
  await hit().waitFor();
  await button('收起抽屉').click();
  await button('重新加载').click();
  await settled('study');
  await frameCheck();
  console.log('PASS 图形上下文丢失后仍能找物，重载恢复场景');
  assert.deepEqual(errors, []);
} catch (error) {
  console.error(errors);
  if (p && !p.isClosed()) {
    await shot('failure');
    console.error((await p.locator('body').innerText()).slice(0, 430));
  }
  throw error;
} finally {
  await browser.close();
}
