import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { executablePath } from './browser-path.mjs';
const browser = await chromium.launch({ executablePath });
const root = process.env.PREVIEW_URL ?? 'http://127.0.0.1:4173';
const dir = '.qa/recognition/';
await mkdir(dir, { recursive: true });
try {
  for (const mobile of [false, true]) {
    const page = await browser.newPage({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile: mobile,
      hasTouch: mobile,
    });
    page.setDefaultTimeout(16000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const button = (name) => page.getByRole('button', { name, exact: true });
    const shot = async (name) => {
      await page.evaluate(async () => {
        await document.fonts.ready;
        await document.querySelector('.paper-img img')?.decode();
      });
      await page.screenshot({ path: dir + (mobile ? 'mobile-' : '') + name + '.png' });
      assert.ok(
        await page
          .locator('.fp:visible,.fp:visible aside')
          .evaluateAll((els) => els.every((el) => el.scrollWidth <= el.clientWidth + 1)),
      );
    };
    await page.goto(root + '/#storage/plan');
    const fixture = await page.evaluate(() => {
      // Independent perspective projection. The paper widens from 620 px
      // at the back to 780 px at the front and contains a 7 m x 5 m dwelling.
      const c = document.createElement('canvas');
      c.width = 900;
      c.height = 700;
      const ctx = c.getContext('2d');
      const table = ctx.createLinearGradient(0, 0, 900, 700);
      table.addColorStop(0, '#8a6b4f');
      table.addColorStop(1, '#513f36');
      ctx.fillStyle = table;
      ctx.fillRect(0, 0, 900, 700);
      const at = (x, y) => {
        const v = y / 700;
        const d = 1 - (v * 160) / 780;
        return [450 + (620 * (x / 900 - 0.5)) / d, 80 + (530 * (620 / 780) * v) / d];
      };
      const rect = (x, y, w, h, color) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(...at(x, y));
        ctx.lineTo(...at(x + w, y));
        ctx.lineTo(...at(x + w, y + h));
        ctx.lineTo(...at(x, y + h));
        ctx.closePath();
        ctx.fill();
      };
      const ink = '#25302d',
        paper = '#fffdf7';
      rect(0, 0, 900, 700, paper);
      rect(92, 92, 716, 516, ink);
      rect(108, 108, 684, 484, paper);
      rect(492, 108, 16, 484, ink);
      rect(480, 240, 40, 90, paper);
      rect(188, 85, 170, 30, paper);
      rect(188, 95, 170, 2, ink);
      rect(188, 103, 170, 2, ink);
      ctx.font = '14px sans-serif';
      ctx.fillStyle = ink;
      ctx.fillText('7 000 mm', 430, 122);
      return c.toDataURL('image/jpeg', 0.93).split(',')[1];
    });
    await page
      .locator('.fp input[type=file]')
      .setInputFiles({ name: 'paper.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(fixture, 'base64') });
    await button('裁切与拉正').click();
    await button('自动找边').waitFor();
    await shot('paper');
    const corner = button('移动左上角');
    const old = await corner.boundingBox();
    await corner.press('Shift+ArrowRight');
    assert.ok((await corner.boundingBox()).x > old.x);
    await button('整张图片').click();
    await button('自动找边').click();
    const select = page.getByRole('combobox', { name: '纸张宽高比' });
    await select.selectOption('custom');
    assert.ok(await button('预览校正').isDisabled());
    await page.getByLabel('纸张宽', { exact: true }).fill('9');
    await page.getByLabel('纸张高', { exact: true }).fill('7');
    await button('预览校正').click();
    await button('使用校正图').waitFor();
    await shot('straightened');
    await page.keyboard.press('Escape');
    await button('预览校正').click();
    await button('使用校正图').click();
    await page.locator('.paper').waitFor({ state: 'detached' });
    const board = page.locator('.fp-board');
    const photo = board.locator('image');
    const dimensions = async () => [
      Number(await photo.getAttribute('width')),
      Number(await photo.getAttribute('height')),
    ];
    const [w, h] = await dimensions();
    assert.ok(Math.abs(w / h - 9 / 7) < 0.005);
    await button('撤销').click();
    assert.deepEqual(await dimensions(), [900, 700]);
    await button('重做').click();
    assert.deepEqual(await dimensions(), [w, h]);
    for (const x of [100, 800]) {
      const pt = await board.evaluate(
        (el, [x, y]) => {
          const p = new DOMPoint(x, y).matrixTransform(el.getScreenCTM());
          return [p.x, p.y];
        },
        [(x * w) / 900, (100 * h) / 700],
      );
      if (mobile) await page.touchscreen.tap(...pt);
      else await page.mouse.click(...pt);
    }
    await page.getByLabel('实际长度（米）').fill('7');
    await button('校准并识别').click();
    await page.locator('.scan-summary').waitFor();
    const text = await page.locator('.scan-summary').innerText();
    assert.match(text, /2 个房间 · 1 扇门 · 1 扇窗/);
    assert.ok(Math.abs(parseFloat(text) - 35) < 0.65, text);
    await shot('corrected');
    assert.deepEqual(errors, []);
    console.log(
      'PASS ' + (mobile ? '390px' : '桌面') + ' 四角找纸、校正预览、撤销重做、重新定标与两室提取',
      parseFloat(text),
      '㎡',
    );
    await page.close();
  }
} finally {
  await browser.close();
}
