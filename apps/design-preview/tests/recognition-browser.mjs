import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { executablePath } from './browser-path.mjs';
const root = process.env.PREVIEW_URL ?? 'http://127.0.0.1:4173';
const dir = '.qa/recognition/';
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({
  executablePath,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const errors = [];
try {
  for (const mobile of [false, true]) {
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      hasTouch: mobile,
      isMobile: mobile,
      reducedMotion: 'reduce',
    });
    const p = await context.newPage();
    const requests = [];
    p.on('request', (r) => {
      if (/^https?:/.test(r.url())) requests.push([r.url(), r.method()]);
    });
    p.on('pageerror', (e) => errors.push(e.message.slice(0, 180)));
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 180));
    });
    p.setDefaultTimeout(40000);
    let accept = true;
    p.on('dialog', (d) => (accept ? d.accept() : d.dismiss()));
    const shot = async (name) => {
      await p.evaluate(() => document.fonts.ready);
      await p.screenshot({ path: dir + (mobile ? 'mobile-' : '') + name + '.png', animations: 'disabled' });
      assert.ok(
        await p
          .locator('.fp:visible,.fp:visible aside')
          .evaluateAll((els) => els.every((el) => el.scrollWidth <= el.clientWidth + 1)),
        name,
      );
    };
    const b = (name) => p.getByRole('button', { name, exact: true });
    const field = (name) => p.getByLabel(name, { exact: true });
    const demo = p.locator('.fp-scan-launch');
    const summary = p.locator('.scan-summary');
    const chooseRoom = (i) => field('保留房间 ' + i);
    const name = (i) => field('候选房间 ' + i + ' 名称');
    const keep = field('随户型保留底图');
    const total = p.locator('.fp-stats strong');
    const saved = () => p.getByText('已保存', { exact: true }).waitFor();
    const shell = () => p.locator('.fp:visible .fp-shell[data-rendered=true]').waitFor();
    await p.goto(root + '/#storage/plan');
    await demo.waitFor();
    await shot('editor');
    await demo.click();
    await summary.waitFor();
    assert.match(await summary.innerText(), /75.92.*㎡\s*4 个房间 · 4 扇门 · 5 扇窗/);
    await shot('review');
    await b('底图').click();
    assert.equal(await p.locator('.scan polygon[data-room]').count(), 0);
    await shot('base');
    await b('识别图').click();
    await b('放大图纸').click();
    assert.equal(await b('重置图纸').innerText(), '200%');
    await b('重置图纸').click();
    await b('门窗').click();
    assert.equal(await p.locator('.scan [data-pin]').count(), 9);
    await shot('openings');
    await b('三维').click();
    await shell();
    await shot('model');
    await b('识别图').click();
    await p.keyboard.press('Escape');
    await demo.waitFor();
    await p.waitForFunction(() => document.activeElement?.classList.contains('fp-scan-launch'));
    assert.match(await total.innerText(), /56.76/);
    assert.ok(await b('撤销').isDisabled());
    if (!mobile) {
      await demo.click();
      await summary.waitFor();
      const source = await p.locator('.scan .fp-board image').getAttribute('href');
      await writeFile(dir + 'example.png', Buffer.from(source.split(',')[1], 'base64'));
      for (const [i, label] of ['客餐厅', '主卧', '书房', '厨房'].entries()) await name(i + 1).fill(label);
      await b('采用草图').click();
      await b('三维预览').click();
      await shell();
      await shot('example-model');
      const [download] = await Promise.all([p.waitForEvent('download'), b('导出三维模型 · GLB').click()]);
      await download.saveAs(dir + 'example.glb');
      await b('平面图').click();
      await b('撤销').click();
      assert.match(await total.innerText(), /56.76/);
      console.log('PASS 导出保留四间房和全部门窗的示例 GLB 供 Blender 独立核验');
    }
    await demo.click();
    await summary.waitFor();
    await name(1).fill('');
    assert.ok(await b('采用草图').isDisabled());
    await name(1).fill(await name(2).inputValue());
    await p.getByRole('alert').filter({ hasText: '重复' }).waitFor();
    assert.ok(await b('三维').isDisabled());
    await name(1).fill('起居室');
    for (let i = 1; i <= 4; i++) await chooseRoom(i).uncheck();
    assert.ok(await b('采用草图').isDisabled());
    for (let i = 1; i <= 4; i++) await chooseRoom(i).check();
    await b('门窗').click();
    const first = field('洞口 1 类型');
    const other = (await first.inputValue()) === 'door' ? 'window' : 'door';
    await first.selectOption(other);
    await field('洞口 2 类型').selectOption('skip');
    assert.equal(await p.locator('.scan [data-pin]').count(), 8);
    await keep.uncheck();
    accept = false;
    await b('退出识别').click();
    assert.ok(await summary.isVisible());
    accept = true;
    await b('采用草图').click();
    await p.locator('.fp-rooms').filter({ hasText: '起居室' }).waitFor();
    assert.equal(await p.locator('.fp-board image').count(), 0);
    assert.match(await total.innerText(), /75.92/);
    await b('撤销').click();
    assert.match(await total.innerText(), /56.76/);
    await b('重做').click();
    await b('保存户型').click();
    await saved();
    await p.reload();
    await p.locator('.fp-rooms').filter({ hasText: '起居室' }).waitFor();
    assert.equal(await p.locator('.fp-board image').count(), 0);
    if (!mobile) {
      await b('三维预览').click();
      await shell();
      const [download] = await Promise.all([p.waitForEvent('download'), b('导出三维模型 · GLB').click()]);
      const glb = await readFile(await download.path());
      assert.equal(glb.subarray(0, 4).toString(), 'glTF');
      const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
      assert.match(JSON.stringify(json), /起居室/);
      assert.equal(json.images, undefined);
      await b('平面图').click();
    }
    console.log(
      'PASS ' + (mobile ? '390px' : '桌面') + ' 在原图与三维间核对，控制房间和门窗，取消、撤销、保存与重载',
    );

    // No detector metadata. The same path handles a user-supplied JPEG and
    // the blank/sparse fallback, with the UI deriving scale from two taps.
    const upload = async (blank) => {
      const buffer = await p.evaluate((blank) => {
        const c = document.createElement('canvas');
        c.width = 900;
        c.height = 680;
        const g = c.getContext('2d');
        g.fillStyle = 'white';
        g.fillRect(0, 0, 900, 680);
        if (!blank) {
          g.strokeStyle = '#202427';
          g.lineWidth = 14;
          g.strokeRect(100, 90, 700, 500);
          g.fillStyle = '#202427';
          g.fillRect(473, 90, 14, 500);
          g.fillStyle = '#fff';
          g.fillRect(464, 240, 32, 90);
          g.fillRect(165, 74, 190, 32);
          g.fillStyle = '#202427';
          g.fillRect(163, 84, 194, 2);
          g.fillRect(163, 94, 194, 2);
        }
        return c.toDataURL('image/jpeg', 0.92).split(',')[1];
      }, blank);
      await p
        .locator('.fp input[type=file]')
        .setInputFiles({
          name: 'private-test.jpg',
          mimeType: 'image/jpeg',
          buffer: Buffer.from(buffer, 'base64'),
        });
      await field('实际长度（米）').waitFor();
      await p.locator('.fp[aria-busy=false] .fp-board image').waitFor();
      const tap = async (x) => {
        const pt = await p.locator('.fp-board').evaluate((node, x) => {
          const q = new DOMPoint(x, 90).matrixTransform(node.getScreenCTM());
          return [q.x, q.y];
        }, x);
        if (mobile) await p.touchscreen.tap(...pt);
        else await p.mouse.click(...pt);
      };
      await tap(100);
      await tap(800);
      await field('实际长度（米）').fill('7');
      await b('校准并识别').click();
    };
    await upload(false);
    await summary.waitFor();
    assert.match(await summary.innerText(), /2 个房间 · 1 扇门 · 1 扇窗/);
    await b('门窗').click();
    const uncertain = p.locator('.scan-verify');
    if (await uncertain.count()) {
      await uncertain.first().click();
      assert.equal(await uncertain.count(), 0);
    }
    await b('取消').click();
    assert.equal(await field('实际长度（米）').inputValue(), '7');
    await b('校准并识别').click();
    await summary.waitFor();
    await p.locator('.scan-settings summary').click();
    await field('校正轻微倾斜').uncheck();
    await b('重新识别').click();
    await summary.waitFor();
    await b('采用草图').click();
    assert.ok(Math.abs(parseFloat(await total.innerText()) - 35) < 0.5);
    await shot('adopted');
    await b('保存户型').click();
    await saved();
    await p.reload();
    await p.locator('.fp-board image').waitFor();
    assert.ok(Math.abs(parseFloat(await total.innerText()) - 35) < 0.5);
    await demo.click();
    await summary.waitFor();
    accept = false;
    await b('采用草图').click();
    assert.ok(await summary.isVisible());
    accept = true;
    await b('取消').click();
    await upload(true);
    await p.getByRole('alert').filter({ hasText: '对比度' }).waitFor();
    await shot('unreadable');
    assert.ok(await b('采用草图').isDisabled());
    await b('返回图纸').click();
    await b('确认比例').click();
    assert.ok((await b('校准尺寸').isVisible()) || (await p.getByText(/闭合房间 ·/).isVisible()));
    assert.deepEqual(
      requests.filter(
        ([url, method]) =>
          method !== 'GET' || !url.startsWith(root + '/') || url.includes('private') || url.includes('.onnx'),
      ),
      [],
    );
    console.log(
      'PASS ' + (mobile ? '触屏' : '鼠标') + ' JPEG 定标、识别与重试、保留底图、替换保护和空白图降级',
    );
    await context.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
