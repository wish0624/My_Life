import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { executablePath } from './browser-path.mjs';

const root = process.env.PREVIEW_URL ?? 'http://127.0.0.1:4173';
const folder = '.qa/vision/';
await mkdir(folder, { recursive: true });
const browser = await chromium.launch({ executablePath, headless: true });
const errors = [];
const photo = await readFile('public/assets/vision/lakehouse.webp');
const clip = await readFile('public/assets/vision/lakehouse.mp4');
try {
  for (const mobile of [false, true]) {
    const ctx = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      hasTouch: mobile,
      isMobile: mobile,
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });
    const network = [],
      workers = [];
    ctx.on('request', (r) => {
      if (/^https?:/.test(r.url()))
        network.push({ url: r.url(), method: r.method(), body: r.postDataBuffer()?.length ?? 0 });
    });
    // Verify lifetime separately for user-selected File objects. Bundled workers
    // can also use blob URLs and need not share the File lifetime.
    await ctx.addInitScript(() => {
      const create = URL.createObjectURL.bind(URL),
        revoke = URL.revokeObjectURL.bind(URL);
      window.liveSources = new Set();
      URL.createObjectURL = (obj) => {
        const url = create(obj);
        if (obj instanceof File) window.liveSources.add(url);
        return url;
      };
      URL.revokeObjectURL = (url) => {
        window.liveSources.delete(url);
        revoke(url);
      };
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(45000);
    p.on('pageerror', (e) => errors.push(e.message.slice(0, 180)));
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 180));
    });
    p.on('worker', (w) => workers.push(w));
    let accept = true;
    p.on('dialog', (d) => (accept ? d.accept() : d.dismiss()));
    const b = (name) => p.getByRole('button', { name, exact: true });
    const field = p.getByRole('textbox', { name: '物品名称' });
    const picker = p.locator('.vision input[type=file]');
    const tabs = p.locator('.vision-tabs');
    const thumbs = p.locator('.vision-strip button');
    const open = () => p.locator('.fp-vision-launch').click();
    const marker = () => p.locator('.vision-bound[data-active=true]');
    const count = () => p.evaluate(() => window.liveSources.size);
    const shot = async (name) => {
      await p.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.querySelectorAll('.vision img')].map((i) => i.decode()));
      });
      await p.screenshot({
        path: folder + (mobile ? 'mobile-' : '') + name + '.png',
        animations: 'disabled',
      });
      const fits = await p
        .locator('.vision,.vision aside,.vision header,.vision-main')
        .evaluateAll((ls) => ls.every((e) => e.scrollWidth <= e.clientWidth + 1));
      assert.ok(fits, 'layout ' + name);
    };
    const download = async (n) => {
      const [result] = await Promise.all([p.waitForEvent('download'), b('导出清单 · ' + n).click()]);
      const content = await readFile(await result.path(), 'utf8');
      assert.doesNotMatch(content, /\.webp|\.mp4|private|blob:|data:|base64|https:|image|thumbnail|photoUrl/);
      const data = JSON.parse(content);
      assert.equal(data.items.length, n);
      assert.equal(data.format, 'mylife.observations/v1');
      assert.equal(data.example, false);
      return data;
    };

    await p.goto(root + '/#storage/plan');
    await open();
    await b('示例照片').waitFor();
    assert.ok(!network.some((r) => /\.onnx|\.wasm/.test(r.url)), 'inference assets must be lazy');
    await shot('start');
    const store = () => p.evaluate(() => JSON.stringify(localStorage));
    const baseline = await store();
    if (!mobile) {
      await picker.setInputFiles({
        name: 'private-bad.mp4',
        mimeType: 'video/mp4',
        buffer: Buffer.from('broken'),
      });
      await p.getByRole('alert').filter({ hasText: '无法解码' }).waitFor();
      assert.equal(await count(), 0);
      await picker.setInputFiles({
        name: 'private-bad.jpg',
        mimeType: 'image/jpeg',
        buffer: Buffer.from('broken'),
      });
      await p.getByRole('alert').filter({ hasText: '无法解码照片' }).waitFor();
      assert.equal(await count(), 0);
      await picker.setInputFiles({ name: 'private-abort.mp4', mimeType: 'video/mp4', buffer: clip });
      await b('取消分析').click();
      assert.equal(await count(), 0);
      await b('示例照片').waitFor();
      console.log('PASS 文件损坏与中途取消，释放本地媒体');
    }
    await picker.setInputFiles({ name: 'private-photo.webp', mimeType: 'image/webp', buffer: photo });
    await tabs.waitFor();
    assert.equal(await count(), 1);
    assert.ok(workers.length);
    assert.equal(await p.locator('.vision aside [role=alert]').count(), 0);
    assert.match(await p.locator('.vision-items').innerText(), /椅子/);
    assert.equal(await field.inputValue(), '椅子');
    assert.ok(await b('导出清单').isDisabled());
    await shot('photo');
    const points = await p.locator('.vision-bound button').evaluateAll((buttons) =>
      buttons.map((btn) => {
        const b = btn.getBoundingClientRect();
        return [b.x + b.width / 2, b.y + b.height / 2];
      }),
    );
    for (const [i, [x, y]] of points.entries())
      for (const [u, v] of points.slice(i + 1)) assert.ok(Math.hypot(x - u, y - v) > 25);
    await b('原图').click();
    assert.equal(await marker().count(), 0);
    await b('识别框').click();
    const dialog = p.getByRole('dialog', { name: '放大核对' });
    const photoRect = () => dialog.locator('.vision-picture').boundingBox();
    if (!mobile) {
      await b('放大核对').press('Enter');
      await dialog.waitFor();
      await p.waitForFunction(
        () => document.querySelector('.vision-detail .vision-picture')?.clientWidth > 500,
      );
      const fitted = await photoRect();
      await p.keyboard.press('=');
      await p.waitForFunction(() =>
        document.querySelector('.vision-detail-zoom').textContent.includes('150%'),
      );
      const enlarged = await photoRect();
      assert.ok(Math.abs(enlarged.width / fitted.width - 1.5) < 0.01);
      await p.keyboard.press('ArrowRight');
      assert.ok((await photoRect()).x < enlarged.x);
      await b('调框').click();
      const before = await marker().boundingBox();
      await marker().getByRole('button').press('ArrowLeft');
      assert.ok((await marker().boundingBox()).x < before.x);
      await p.keyboard.press('Control+z');
      assert.ok(Math.abs((await marker().boundingBox()).x - before.x) < 0.1);
      await shot('detail');
      await p.keyboard.press('0');
      assert.ok(Math.abs((await photoRect()).width - fitted.width) < 0.1);
      await p.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      assert.ok(await b('放大核对').evaluate((el) => el === document.activeElement));
      console.log('PASS 键盘放大、平移、调整标记、撤销、复位和焦点恢复');
    }
    await field.fill('   ');
    assert.ok(await b('加入清单').isDisabled());
    await field.fill('木椅');
    await p.getByRole('combobox', { name: '所属房间' }).selectOption({ label: '书房' });
    await b('加入清单').click();
    await b('补框').click();
    const rect = await p.locator('.vision-picture').boundingBox();
    const click = (x, y) => [rect.x + rect.width * x, rect.y + rect.height * y];
    if (mobile) await p.touchscreen.tap(...click(0.62, 0.27));
    else {
      await p.mouse.move(...click(0.46, 0.12));
      await p.mouse.down();
      await p.mouse.move(...click(0.72, 0.68), { steps: 4 });
      await p.mouse.up();
    }
    await field.fill('橡木书柜');
    await b('加入清单').click();
    const initial = await marker().boundingBox();
    const activePin = marker().getByRole('button');
    await activePin.press('ArrowRight');
    await activePin.press('Shift+ArrowDown');
    const adjusted = await marker().boundingBox();
    assert.ok(adjusted.x > initial.x + 1 && adjusted.height > initial.height + 0.5);
    await b('忽略').click();
    assert.ok(await b('导出清单 · 1').isEnabled());
    await b('撤销核对修改').click();
    assert.equal(await field.inputValue(), '橡木书柜');
    accept = false;
    await b('更换').click();
    assert.equal(await field.inputValue(), '橡木书柜');
    accept = true;
    await b('已核对 · 2').click();
    await shot('list');
    const result = await download(2);
    assert.equal(result.media, 'photo');
    assert.equal(result.items.find((i) => i.name === '木椅').room, '书房');
    const manual = result.items.find((i) => i.name === '橡木书柜').observations[0];
    assert.equal(manual.origin, 'manual');
    assert.equal(manual.seconds, null);
    assert.ok(Math.abs(manual.box[0] - (mobile ? 0.515 : 0.465)) < 0.01);
    await b('更换').click();
    assert.equal(await count(), 0);
    console.log(
      'PASS ' + (mobile ? '390px 触屏' : '桌面') + ' 本机模型推理、标记、核对、撤销与不含媒体的 JSON',
    );
    if (!mobile) {
      await picker.setInputFiles({ name: 'private-tour.mp4', mimeType: 'video/mp4', buffer: clip });
      await tabs.waitFor();
      assert.equal(await count(), 1);
      const n = await thumbs.count();
      assert.ok(n >= 3 && n <= 8);
      await shot('film');
      await thumbs.last().click();
      assert.match(await p.locator('.vision-items').innerText(), /床/);
      await p.locator('.vision-items button').filter({ hasText: '床' }).first().click();
      await field.fill('双人床');
      await p.getByRole('combobox').selectOption({ label: '卧室' });
      await b('加入清单').click();
      await b('选帧').click();
      await b('后退 0.1 秒').click();
      await p.waitForFunction(
        () =>
          document.querySelector('.vision video').currentTime < 5.9 &&
          !document.querySelector('.vision video').seeking,
      );
      await shot('choose');
      await b('分析当前帧').click();
      await p.locator('.vision-strip button:nth-child(' + (n + 1) + ')').waitFor();
      await p.locator('.vision-items button').filter({ hasText: '床' }).first().click();
      await p.locator('.vision-matches button').filter({ hasText: '双人床' }).click();
      await b('取消关联').waitFor();
      await field.fill('主卧双人床');
      await shot('linked');
      const file = await download(1);
      assert.equal(file.media, 'video');
      assert.equal(file.items[0].name, '主卧双人床');
      assert.equal(file.items[0].room, '卧室');
      const times = file.items[0].observations.map((o) => o.seconds);
      assert.equal(times.length, 2);
      assert.ok(Math.abs(Math.abs(times[1] - times[0]) - 0.1) < 0.005);
      assert.equal(await count(), 1);
      await b('更换').click();
      assert.equal(await count(), 0);
      console.log('PASS 本机视频抽帧、精确步进、手动补帧、跨帧标记合并和清单导出');
    } else {
      // Derive a vertical phone shot from the local sample, without adding
      // another binary fixture or depending on platform-specific video codecs.
      const portrait = await p.locator('.vision-start img').evaluate(async (img) => {
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = 540;
        canvas.height = 960;
        const width = (img.naturalHeight * 9) / 16;
        canvas
          .getContext('2d')
          .drawImage(img, (img.naturalWidth - width) / 2, 0, width, img.naturalHeight, 0, 0, 540, 960);
        return canvas.toDataURL('image/jpeg', 0.93).split(',')[1];
      });
      await picker.setInputFiles({
        name: 'private-portrait.jpg',
        mimeType: 'image/jpeg',
        buffer: Buffer.from(portrait, 'base64'),
      });
      await tabs.waitFor();
      await b('放大核对').tap();
      await dialog.waitFor();
      await p.waitForFunction(
        () => document.querySelector('.vision-detail .vision-picture')?.clientWidth > 345,
      );
      const fitted = await photoRect();
      const input = await ctx.newCDPSession(p);
      const touch = (type, points = []) =>
        input.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: points.map(([x, y], id) => ({ x, y, id, radiusX: 2, radiusY: 2 })),
        });
      await touch('touchStart', [
        [130, 180],
        [250, 180],
      ]);
      await touch('touchMove', [
        [70, 180],
        [310, 180],
      ]);
      await touch('touchEnd');
      await p.waitForFunction(() =>
        document.querySelector('.vision-detail-zoom').textContent.includes('200%'),
      );
      const zoomed = await photoRect();
      assert.ok(Math.abs(zoomed.width / fitted.width - 2) < 0.01);
      await touch('touchStart', [[74, 242]]);
      await touch('touchMove', [[138, 130]]);
      await touch('touchEnd');
      await p.waitForFunction(
        (x) => document.querySelector('.vision-detail .vision-picture').getBoundingClientRect().x > x + 45,
        zoomed.x,
      );
      const moved = await photoRect();
      await dialog.getByRole('button', { name: '补框', exact: true }).tap();
      await dialog.locator('[data-tool=add]').waitFor();
      await touch('touchStart', [[32, 537]]);
      await touch('touchMove', [[144, 588]]);
      await touch('touchEnd');
      await dialog.locator('[data-tool=boxes]').waitFor();
      await shot('detail');
      await p.setViewportSize({ width: 844, height: 390 });
      await p.waitForFunction(() =>
        document.querySelector('.vision-detail-zoom').textContent.includes('100%'),
      );
      const landscape = await photoRect();
      const box = await marker().boundingBox();
      const expected = [
        (32 - moved.x) / moved.width,
        (537 - moved.y) / moved.height,
        112 / moved.width,
        51 / moved.height,
      ];
      assert.ok(Math.abs((box.x - landscape.x) / landscape.width - expected[0]) < 0.003);
      await b('完成').tap();
      await p.waitForFunction(() => document.activeElement?.matches('.vision-fields input'));
      await p.setViewportSize({ width: 390, height: 844 });
      await field.fill('桌上的书');
      await b('加入清单').tap();
      const result = await download(1);
      const saved = result.items[0].observations[0].box;
      assert.ok(saved.every((n, i) => Math.abs(n - expected[i]) < 0.003));
      await b('更换').tap();
      assert.equal(await count(), 0);
      await input.detach();
      console.log('PASS 390px 竖图双指缩放、平移、补框、转屏，导出相对原图坐标');
    }
    await b('返回户型设计').click();
    await p.locator('.fp-stats strong').filter({ hasText: '56.76' }).waitFor();
    assert.equal(await store(), baseline);
    assert.deepEqual(
      network.filter(
        (r) => !r.url.startsWith(root + '/') || r.method !== 'GET' || r.body || r.url.includes('private'),
      ),
      [],
    );
    assert.ok(network.some((r) => r.url.includes('nanodet-2022nov.onnx')));
    assert.equal(await count(), 0);
    await ctx.close();
  }
  const limited = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  limited.on('pageerror', (e) => errors.push(e.message.slice(0, 180)));
  await limited.addInitScript(() => {
    Object.defineProperty(window, 'Worker', { value: undefined });
  });
  await limited.goto(root + '/#storage/plan');
  await limited.locator('.fp-scan-launch').click();
  await limited.locator('.scan-summary').filter({ hasText: '4 个房间' }).waitFor();
  await limited.getByRole('button', { name: '取消', exact: true }).click();
  await limited.locator('.fp-vision-launch').click();
  await limited.getByRole('button', { name: '示例照片' }).click();
  await limited.getByRole('alert').filter({ hasText: '手动补框' }).waitFor();
  assert.equal(await limited.locator('.vision-bound').count(), 0);
  await limited.getByRole('button', { name: '补框', exact: true }).press('Enter');
  await limited.getByRole('button', { name: '居中添加', exact: true }).press('Enter');
  await limited.getByRole('textbox', { name: '物品名称' }).fill('书架');
  await limited.getByRole('button', { name: '加入清单' }).click();
  assert.ok(await limited.getByRole('button', { name: '导出清单 · 1' }).isEnabled());
  await limited.screenshot({ path: folder + 'manual-only.png' });
  await limited.close();
  console.log('PASS 无 Worker 时户型计算可回退，实景不伪造结果，键盘可手工补框');
  assert.deepEqual(errors, []);
  console.log('PASS 全程仅同源 GET、无文件名或素材上传、不改原户型或本地记录');
} finally {
  await browser.close();
}
