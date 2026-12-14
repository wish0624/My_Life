import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { executablePath } from './browser-path.mjs';

const root = (process.env.PREVIEW_URL || 'http://127.0.0.1:4173') + '/#storage';
const browser = await chromium.launch({
  executablePath,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const dir = '.qa/plan/';
await mkdir(dir, { recursive: true });
const errors = [];
try {
  for (const mobile of [false, true]) {
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile: mobile,
      hasTouch: mobile,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(45000);
    page.on('pageerror', (e) => {
      console.error(e);
      errors.push(e.message);
    });
    page.on('console', (m) => {
      if (m.type() === 'error') console.error(m.text().slice(0, 180));
    });
    const b = (name) => page.getByRole('button', { name, exact: true });
    const field = (name) => page.getByLabel(name, { exact: true });
    const shot = async (name) => {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: dir + (mobile ? 'mobile-' : '') + name + '.png' });
      assert.equal(await page.locator('.fp').evaluate((el) => el.scrollWidth <= el.clientWidth), true);
    };
    await page.goto(root);
    await page.getByRole('link', { name: '户型设计' }).click();
    assert.equal(new URL(page.url()).hash, '#storage/plan');
    await page.getByText('56.76', { exact: false }).first().waitFor();
    await shot('sample');
    await b('三维预览').click();
    await page.locator('.fp-shell').waitFor();
    await page.waitForTimeout(900);
    await shot('shell');
    await b('平面图').click();
    await b('空白图纸').click();
    await field('房间名称').fill('餐厅');
    await field('宽度（米）').fill('4.25');
    await b('添加房间').click();
    await page.locator('.fp-stats strong').filter({ hasText: '12.75' }).waitFor();
    assert.deepEqual(await page.locator('.fp-ruler text').allTextContents(), ['4.25 m', '3.00 m']);
    await b('矩形房间').click();
    await field('房间名称').fill('客厅');
    await field('距左（米）').fill('3');
    await b('添加房间').click();
    await page.getByRole('alert').filter({ hasText: '重叠' }).waitFor();
    await field('距左（米）').fill('4.25');
    await b('添加房间').click();
    await page.locator('.fp-stats strong').filter({ hasText: '24.75' }).waitFor();
    await b('撤销').click();
    await b('重做').click();
    await b('保存户型').click();
    await page.getByText('已保存', { exact: true }).waitFor();
    await page.reload();
    await page.locator('.fp-stats strong').filter({ hasText: '24.75' }).waitFor();
    console.log('PASS ' + (mobile ? '390px' : 'desktop') + ' 按尺寸建房、重叠校验、撤销重做、保存与恢复');
    const png = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 800;
      c.height = 600;
      const g = c.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, 800, 600);
      g.lineWidth = 10;
      g.strokeStyle = '#363c38';
      g.strokeRect(100, 100, 600, 400);
      g.strokeRect(100, 100, 300, 400);
      return c.toDataURL().split(',')[1];
    });
    await page
      .locator('.fp input[type=file]')
      .setInputFiles({ name: 'test.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    await page.locator('.fp-board image').waitFor();
    const tap = async (x, y) => {
      const pt = await page.locator('.fp-board').evaluate(
        (el, [x, y]) => {
          const p = new DOMPoint(x, y).matrixTransform(el.getScreenCTM());
          return [p.x, p.y];
        },
        [x, y],
      );
      if (mobile) await page.touchscreen.tap(...pt);
      else await page.mouse.click(...pt);
    };
    await tap(100, 100);
    await tap(700, 100);
    await field('实际长度（米）').fill('6');
    await shot('scale');
    await b('确认比例').click();
    await tap(100, 100);
    await tap(400, 100);
    await tap(400, 500);
    await tap(100, 500);
    await tap(100, 100);
    await page.locator('.fp-rooms b').waitFor();
    const value = () => page.locator('.fp-stats strong').innerText().then(parseFloat);
    assert.ok(Math.abs((await value()) - 12) < 0.25);
    const name = field('房间名称');
    await name.fill('起居室');
    await name.press('Enter');
    await b('保存户型').click();
    await page.getByText('已保存', { exact: true }).waitFor();
    await page.reload();
    await page.locator('.fp-board image').waitFor();
    assert.equal(await field('房间名称').inputValue(), '起居室');
    await shot('traced');
    const measured = await value();
    await b('移除底图').click();
    assert.equal(await page.locator('.fp-board image').count(), 0);
    assert.equal(await value(), measured);
    await b('撤销').click();
    await page.locator('.fp-board image').waitFor();
    await b('删除房间').click();
    await b('撤销').click();
    assert.equal(await field('房间名称').inputValue(), '起居室');
    if (!mobile) {
      const second = await page.context().newPage();
      await second.goto(root + '/plan');
      const otherName = second.getByLabel('房间名称', { exact: true });
      await otherName.fill('另一标签页');
      await otherName.press('Enter');
      await name.fill('新名称');
      await name.press('Enter');
      await b('保存户型').click();
      await page.getByText('已保存', { exact: true }).waitFor();
      await second.getByRole('button', { name: '保存户型' }).click();
      await second.getByRole('alert').filter({ hasText: '草稿已保留' }).waitFor();
      assert.equal(await otherName.inputValue(), '另一标签页');
      await page.reload();
      assert.equal(await name.inputValue(), '新名称');
      await second.close();
      console.log('PASS 两个标签页交错保存，冲突时保留草稿和先前版本');
    }
    await context.close();
    console.log(
      'PASS ' + (mobile ? '390px' : 'desktop') + ' 上传底图、两点校准、描墙闭合、改名、三维、跨刷新和删除撤回',
    );
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
