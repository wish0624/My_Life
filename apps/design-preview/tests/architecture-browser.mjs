import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Box3, Vector3 } from 'three';
import { executablePath } from './browser-path.mjs';

const url = (process.env.PREVIEW_URL ?? 'http://127.0.0.1:4173') + '/#storage/plan';
const browser = await chromium.launch({
  executablePath,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const dir = '.qa/plan/';
await mkdir(dir, { recursive: true });
const errors = [];
try {
  for (const mobile of [false, true]) {
    const p = await browser.newPage({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile: mobile,
      hasTouch: mobile,
      reducedMotion: 'reduce',
    });
    p.setDefaultTimeout(30000);
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 300));
    });
    p.on('pageerror', (e) => {
      console.error(e);
      errors.push(e.message);
    });
    const click = async (target) => {
      if (mobile) await target.tap();
      else await target.click();
    };
    const button = (name) => p.getByRole('button', { name, exact: true });
    const press = (name) => click(button(name));
    const input = (name) => p.getByLabel(name, { exact: true });
    const area = async () => parseFloat(await p.locator('.fp-stats strong').innerText());
    const saved = async () =>
      p.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const req = indexedDB.open('mylife-home-storage');
            req.onsuccess = () => {
              const db = req.result;
              const read = db.transaction('homes').objectStore('homes').get('home');
              read.onsuccess = () => {
                db.close();
                resolve(read.result);
              };
              read.onerror = reject;
            };
            req.onerror = reject;
          }),
      );
    const shot = async (name) => {
      await p.evaluate(() => document.fonts.ready);
      assert.equal(await p.locator('.fp').evaluate((el) => el.scrollWidth <= el.clientWidth), true);
      const outside = await p.locator('.fp aside').evaluate((s) => s.scrollWidth - s.clientWidth);
      assert.ok(outside <= 1, 'tool panel overflow ' + outside);
      await p.screenshot({ path: dir + (mobile ? 'mobile-' : '') + name + '.png', animations: 'disabled' });
    };
    try {
      await p.goto(url);
      await p.locator('[data-wall="1"]').first().waitFor();
      assert.equal(await p.locator('.fp-board [data-opening]').count(), 9);
      await shot('sample');
      await click(p.locator('[data-wall="1"]'));
      await p.locator('.fp-share').waitFor();
      assert.equal(await input('选择墙体').inputValue(), '1');
      assert.equal(await p.locator('.fp-opening').count(), 2);
      await shot('partition');
      await input('距图纸左边（米）').fill('5.1');
      await press('移动墙体');
      await press('编辑门洞1');
      await input('距起点（米）').fill('2.4');
      await press('应用洞口');
      await p.getByRole('alert').filter({ hasText: '交接' }).waitFor();
      await input('距起点（米）').fill('1.8');
      await input('洞口宽（米）').fill('1.05');
      await press('应用洞口');
      await press('完成');
      assert.equal(await area(), 56.76);
      await press('保存户型');
      await p.getByText('已保存', { exact: true }).waitFor();
      const record = await saved(),
        plan = record.floorPlan;
      assert.equal(plan.rooms.length, 3);
      assert.equal(plan.rooms[0].points[1][0], plan.rooms[1].points[0][0]);
      assert.equal(plan.rooms[0].points[1][0], plan.rooms[2].points[0][0]);
      assert.ok(Math.abs(plan.rooms[1].points[0][0] - 510) < 0.001);
      assert.equal(plan.openings.find((o) => o.id === 'study-entry').width, 1.05);
      await p.reload();
      await press('三维预览');
      await p.locator('.fp-shell[data-rendered=true]').waitFor();
      await shot('shell');
      await press('剖切');
      await shot('cut');
      assert.equal(await button('剖切').getAttribute('aria-pressed'), 'true');
      if (!mobile) {
        const download = p.waitForEvent('download');
        await press('导出三维模型 · GLB');
        const file = await download;
        await file.saveAs(dir + 'metric.glb');
        const bytes = await readFile(dir + 'metric.glb');
        assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
        const raw = bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12));
        const desc = JSON.parse(raw);
        assert.ok(!desc.images && !desc.textures);
        assert.doesNotMatch(raw, /data:image|api\\?\/images|home-storage|floorPlan|passport/);
        const { scene } = await new GLTFLoader().parseAsync(
          bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
          '',
        );
        const dims = new Box3().setFromObject(scene).getSize(new Vector3());
        assert.ok(
          Math.abs(dims.x - 8.76) < 0.0001 && Math.abs(dims.y - 2.96) < 0.0001 && Math.abs(dims.z - 6.76) < 0.0001,
          JSON.stringify(dims),
        );
        const living = scene.getObjectByName('客厅');
        assert.ok(Math.abs(new Box3().setFromObject(living).getSize(new Vector3()).x - 5.1) < 0.0001);
        console.log('PASS 剖切状态下导出完整米制 GLB，重新加载核对三轴、房间和隐私边界');
      }
      await press('漫游');
      const indoor = p.locator('.fp-map [aria-label="当前位置与朝向"] g[transform]').last();
      const room = input('漫游房间');
      assert.equal(await room.inputValue(), 'living');
      await indoor.waitFor();
      await p.waitForTimeout(500);
      await shot('walk');
      const before = await indoor.getAttribute('transform');
      let cdp;
      if (mobile) {
        const joystick = await p.locator('.fp-stick').boundingBox();
        cdp = await p.context().newCDPSession(p);
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x: joystick.x + joystick.width / 2, y: joystick.y + 12 }],
        });
      } else await p.keyboard.down('w');
      await p.waitForFunction(() => document.querySelector('.fp-walk-head select')?.value === 'study', undefined, {
        timeout: 60000,
      });
      if (mobile) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      else await p.keyboard.up('w');
      assert.notEqual(before, await indoor.getAttribute('transform'));
      await p.waitForTimeout(375);
      await shot('walk-study');
      await room.selectOption('bedroom');
      assert.equal(await room.inputValue(), 'bedroom');
      if (mobile) {
        await p.setViewportSize({ width: 844, height: 390 });
        await p.waitForTimeout(360);
        await shot('walk-landscape');
        await press('退出漫游');
        await p.setViewportSize({ width: 390, height: 844 });
      } else await p.keyboard.press('Escape');
      await button('漫游').waitFor();
      assert.equal(await button('剖切').getAttribute('aria-pressed'), 'true');
      assert.equal(await p.locator('.fp-rooms [aria-pressed="true"] b').innerText(), '卧室');
      console.log(
        'PASS ' +
          (mobile ? '390px 触屏摇杆和转屏' : 'Desktop 键盘') +
          ' 漫游修改后的户型、穿过门洞、换房间并恢复剖切视图',
      );
      await press('复位视角');
      await press('平面图');
      console.log('PASS ' + (mobile ? '390px' : 'Desktop') + ' 共墙联动、跨隔断校验、洞口尺寸、三维剖切与保存');
      await press('空白图纸');
      await input('房间名称').fill('工作室');
      await press('添加房间');
      await press('编辑尺寸');
      await input('宽度（米）').fill('5.2');
      await input('进深（米）').fill('4.1');
      await input('距上（米）').fill('1.0');
      await input('距左（米）').fill('1.0');
      await shot('resize');
      await press('应用尺寸');
      assert.equal(await area(), 21.32);
      await press('墙体与洞口');
      await press('窗洞');
      await input('窗台高（米）').fill('.7');
      await shot('window');
      await press('应用洞口');
      await button('编辑窗洞1').waitFor();
      await press('下一面墙');
      await press('门洞');
      await press('应用洞口');
      await button('编辑门洞1').waitFor();
      await press('删除门洞1');
      await press('完成');
      assert.equal(await p.locator('.fp-board [data-opening]').count(), 1);
      await press('撤销');
      assert.equal(await p.locator('.fp-board [data-opening]').count(), 2);
      if (!mobile) {
        const g = await p.locator('[data-wall="1"]').boundingBox();
        const delta = await p.locator('.fp-board').evaluate((el) => el.getScreenCTM().a * 30);
        const x = g.x + g.width / 2,
          y = g.y + g.height / 2;
        await p.mouse.move(x, y);
        await p.mouse.down();
        await p.mouse.move(x + delta, y, { steps: 8 });
        await p.mouse.up();
        assert.ok(Math.abs((await area()) - 22.55) < 0.06);
        await p.keyboard.press('Control+z');
        assert.equal(await area(), 21.32);
        await p.keyboard.press('Control+Shift+z');
        await p.keyboard.press('Control+s');
      } else await press('保存户型');
      await p.getByText('已保存', { exact: true }).waitFor();
      const second = await saved();
      assert.deepEqual(second.rooms, record.rooms);
      assert.deepEqual(second.trash, record.trash);
      assert.equal(second.floorPlan.openings.length, 2);
      await press('删除房间');
      p.once('dialog', (d) => d.dismiss());
      await p.getByRole('link', { name: '返回住宅' }).click();
      await p.waitForFunction(() => location.hash === '#storage/plan');
      assert.equal(await area(), 0);
      await press('撤销');
      await shot('custom');
      console.log('PASS ' + (mobile ? '390px' : 'Desktop') + ' 调整房间、门窗增删、撤销、离开保护与原库存兼容');
      if (mobile) {
        for (const [width, height] of [
          [320, 680],
          [744, 1000],
          [844, 390],
          [1024, 720],
        ]) {
          await p.setViewportSize({ width, height });
          await p.waitForTimeout(150);
          await shot('fit-' + width);
          const boxes = await p
            .locator('.fp header,.fp-switch,.fp-zoom,.fp-paper')
            .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()));
          for (const rect of boxes)
            assert.ok(
              rect.left >= 0 && rect.right <= width + 0.5 && rect.top >= 0 && rect.bottom <= height + 0.5,
              JSON.stringify(rect),
            );
        }
        console.log('PASS 户型操作区在 320 / 744 / 844 / 1024 宽度适配');
      }
    } catch (e) {
      console.error((await p.locator('body').innerText()).slice(0, 700));
      await p.screenshot({ path: dir + 'failure.png' });
      throw e;
    } finally {
      await p.close();
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
