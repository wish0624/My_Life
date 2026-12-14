import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { executablePath } from './browser-path.mjs';

const root = process.env.PREVIEW_URL || 'http://127.0.0.1:4173';
const browser = await chromium.launch({ executablePath, args: ['--disable-webgl'] });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  page.on('pageerror', (e) => errors.push(e.message));
  const button = (name) => page.getByRole('button', { name, exact: true });
  const archive = async () => {
    await button('房间设置').click();
    await button('备份与恢复').click();
  };
  const close = () => button('关闭弹窗').click();
  const confirm = async () => {
    await button('确认恢复备份').click();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
  };
  const backup = async () => {
    await archive();
    const download = page.waitForEvent('download');
    await button('导出收纳备份').click();
    const file = await readFile(await (await download).path());
    await close();
    return file;
  };
  const data = (file) => JSON.parse(file).data;
  await page.goto(root + '/#storage/manage');
  const before = await backup();
  assert.equal(data(before).floorPlan, undefined);
  await page.goto(root + '/#storage/plan');
  const encoded = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 800;
    c.height = 600;
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 800, 600);
    g.lineWidth = 5;
    g.strokeRect(100, 100, 600, 400);
    return c.toDataURL().split(',')[1];
  });
  await page
    .locator('.fp input[type=file]')
    .setInputFiles({ name: 'plan.png', mimeType: 'image/png', buffer: Buffer.from(encoded, 'base64') });
  await page.locator('.fp-board image').waitFor();
  for (const x of [100, 700]) {
    const coords = await page.locator('.fp-board').evaluate((el, x) => {
      const pt = new DOMPoint(x, 100).matrixTransform(el.getScreenCTM());
      return [pt.x, pt.y];
    }, x);
    await page.mouse.click(...coords);
  }
  await page.getByLabel('实际长度（米）').fill('6');
  await button('确认比例').click();
  await button('取消').click();
  await button('矩形房间').click();
  await page.getByLabel('房间名称').fill('保留底图的房间');
  await button('添加房间').click();
  await button('墙体与洞口').click();
  await button('窗洞').click();
  await button('应用洞口').click();
  await button('完成').click();
  await button('保存户型').click();
  await page.getByText('已保存', { exact: true }).waitFor();
  await button('三维预览').click();
  await page.getByRole('alert').filter({ hasText: '请切回平面图' }).waitFor();
  await button('平面图').click();
  assert.equal(await page.getByLabel('房间名称').inputValue(), '保留底图的房间');
  console.log('PASS 无 WebGL 仍可导入底图、绘制房间与洞口，三维失败后回到平面图');
  await page.goto(root + '/#storage/manage');
  const original = data(await backup());
  assert.deepEqual(original.rooms, data(before).rooms);
  assert.match(original.floorPlan.photo, /^data:image\/(webp|jpeg);base64,/);
  assert.equal(original.floorPlan.openings[0].kind, 'window');
  await archive();
  await page
    .getByLabel('选择完整备份')
    .setInputFiles({ name: 'prior.json', mimeType: 'application/json', buffer: before });
  await page.getByText(/备份不含户型/).waitFor();
  await mkdir('.qa/plan', { recursive: true });
  await page.screenshot({ path: '.qa/plan/legacy-warning.png' });
  await confirm();
  assert.equal(data(await backup()).floorPlan, undefined);
  await archive();
  await page.getByRole('button', { name: /上次恢复前的记录/ }).click();
  await confirm();
  const recovered = data(await backup());
  assert.deepEqual(recovered.rooms, original.rooms);
  assert.deepEqual(recovered.floorPlan, original.floorPlan);
  await page.goto(root + '/#storage/plan');
  await button('移除底图').click();
  await button('保存户型').click();
  await page.getByText('已保存', { exact: true }).waitFor();
  await page.goto(root + '/#storage/manage');
  const unlinked = data(await backup());
  const kept = { ...original.floorPlan };
  delete kept.photo;
  assert.deepEqual(unlinked.floorPlan, kept);
  assert.deepEqual(errors, []);
  console.log('PASS 旧备份预警和恢复点保留底图、墙体、窗洞与库存，移除底图后备份只保留图纸结构');
} finally {
  await browser.close();
}
