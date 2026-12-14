import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { executablePath } from './browser-path.mjs';

const url = (process.env.PREVIEW_URL || 'http://127.0.0.1:4173') + '/#storage/manage';
const folder = '.qa/workflows';
const browser = await chromium.launch({ headless: true, executablePath, args: ['--enable-unsafe-swiftshader'] });
const context = await browser.newContext({ viewport: { width: 1366, height: 820 }, reducedMotion: 'reduce' });
const page = await context.newPage();
const errors = [], passed = [];
const button = name => page.getByRole('button', { name, exact: true });
const field = name => page.getByLabel(name, { exact: true });
const click = name => button(name).click();
const dialog = page.getByRole('dialog');
const closed = () => dialog.waitFor({ state: 'detached' });
const inspector = page.locator('.storage-inspector');
const path = inspector.locator('.storage-path-caption');
const card = name => inspector.locator('.storage-item-main', { hasText: name });
const assertPath = async pattern => {
  await path.waitFor();
  assert.match(await path.innerText(), pattern);
};
const record = async (title, test) => {
  await test();
  console.log('PASS', title);
  passed.push(title);
};
const shoot = async file => {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: folder + '/' + file + '.png', animations: 'disabled' });
};
const search = async query => {
  await field('全屋搜索').fill(query);
  await page.locator('.storage-results button').first().click();
  await inspector.locator('.is-hit').waitFor();
};
const option = async (select, substring) => {
  const options = await select.locator('option').allTextContents();
  const index = options.findIndex(name => name.includes(substring));
  assert.ok(index >= 0, 'Missing destination ' + substring);
  await select.selectOption({ index });
};
const openArchive = async name => { await click('房间设置'); await click(name); };
const submit = async name => { await click(name); await closed(); };
async function getBackup() {
  await openArchive('备份与恢复');
  const event = page.waitForEvent('download');
  await click('导出收纳备份');
  const download = await event;
  const buffer = await readFile(await download.path());
  await submit('关闭弹窗');
  return buffer;
}
async function fillBox(name) {
  await click('子收纳盒');
  await field('子收纳盒名称').fill(name);
  await submit('添加子盒');
  assert.equal(await button('编辑收纳盒').getAttribute('title'), name);
}
async function storeItem(name) {
  await click('放入物品');
  await field('物品名称').fill(name);
  await field('标签').fill('旅行配件，出行 旅行配件');
  await field('物品说明').fill('随身检查');
}
async function batch(action) {
  await click('清单');
  await field('筛选标签').selectOption({ label: '旅行配件' });
  await click('批量整理');
  await click('全选筛选结果');
  await field('批量操作').selectOption(action);
}
function watch(p) {
  p.setDefaultTimeout(12500);
  p.on('pageerror', err => errors.push(err.message));
  p.on('response', r => { if (r.status() >= 400) errors.push([r.status(), r.url()].join(' ')); });
}

try {
  await mkdir(folder, { recursive: true });
  watch(page);
  await page.goto(url);
  await click('家具画廊');
  await page.locator('.gallery-card').first().click();

  await record('Nested CRUD, photo compression, form validation, tags, quantity and reminders', async () => {
    for (const name of ['长途旅行', '备用电源', '小电池袋']) await fillBox(name);
    await assertPath(/书房.*长途旅行.*备用电源.*小电池袋/);
    await storeItem('旅行锂电池');
    await field('数量').fill('3');
    await field('到期日期').fill('2001-01-02');
    await field('提醒日期').fill('2001-01-03');
    await click('保存物品');
    await dialog.getByRole('alert').filter({ hasText: '提醒日期不能晚于' }).waitFor();
    await field('提醒日期').fill('2001-01-01');
    const photo = field('实物照片（选填，本机自动压缩）');
    await photo.setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('bad') });
    await dialog.getByRole('alert').filter({ hasNotText: '提醒日期不能晚于' }).waitFor();
    await photo.setInputFiles('public/assets/wardrobe.webp');
    const preview = page.getByAltText('物品照片预览');
    await preview.waitFor();
    assert.ok(await preview.evaluate(async img => {
      await img.decode(); return Math.max(img.naturalHeight, img.naturalWidth) === 960;
    }));
    await photo.setInputFiles('public/assets/storage-studio/item-charger.webp');
    await page.waitForFunction(() => document.querySelector('.storage-photo').naturalWidth === 320);
    await submit('保存物品');
    await card('旅行锂电池').getByText('已过期').waitFor();
    await click('增加 旅行锂电池 数量');
    await inspector.getByText('4', { exact: true }).last().waitFor();
    await card('旅行锂电池').click();
    assert.equal(await field('标签').inputValue(), '旅行配件，出行');
    assert.equal(await field('数量').inputValue(), '4');
    await field('物品名称').fill('旅行备用电池');
    await submit('保存物品');
    await storeItem('旅行充电夹');
    await photo.setInputFiles('public/assets/storage-studio/item-cable.webp');
    await preview.waitFor();
    await field('提醒日期').fill('2001-01-01');
    await submit('保存物品');
    await shoot('nested');
  });

  await record('Moving a whole subtree to another room excludes descendant destinations and preserves contents', async () => {
    await path.click();
    await page.getByRole('navigation', { name: '收纳路径' }).getByText(/长途旅行/).click();
    await click('编辑收纳盒');
    await field('子收纳盒名称').fill('家庭远行');
    const destination = field('收纳盒位置');
    assert.ok((await destination.locator('option').allTextContents()).every(n => !/长途旅行|小电池袋/.test(n)));
    await option(destination, '低矮胡桃木边柜 › 右抽屉');
    await submit('保存收纳盒');
    await assertPath(/低矮胡桃木边柜.*右抽屉.*家庭远行/);
    await search('家庭远行 随身检查 电池');
    await assertPath(/家庭远行.*备用电源.*小电池袋/);
    assert.equal(await inspector.locator('.storage-item').count(), 2);
    await inspector.locator('img').evaluateAll(images => Promise.all(images.map(img => img.decode())));
    await click('上一级'); await click('编辑收纳盒');
    await click('删除收纳盒'); await submit('确认删除收纳盒');
    await field('全屋搜索').fill('旅行备用电池');
    await page.locator('.storage-results .storage-empty').waitFor();
    await field('全屋搜索').press('Escape');
    await click('撤销');
    await inspector.getByText('备用电源').waitFor();
    await search('旅行充电夹');
    await assertPath(/小电池袋/);
  });

  await record('Due list and status filters, clearing reminders independently, bulk tags, move and undo deletion', async () => {
    await click('收起抽屉');
    await click('2 项需留意');
    assert.equal(await field('筛选状态').inputValue(), 'due');
    assert.equal(await dialog.locator('.storage-overview-item').count(), 2);
    await field('筛选状态').selectOption('expired');
    assert.equal(await dialog.locator('.storage-overview-item').count(), 1);
    await field('筛选状态').selectOption('reminder');
    await click('批量整理'); await click('全选筛选结果');
    await field('批量操作').selectOption('dismiss');
    await submit('清除所选提醒');
    await button('1 项需留意').waitFor();
    await batch('tag');
    await field('批量添加标签').fill('假期，行李');
    await shoot('batch');
    await submit('应用标签');
    await batch('move');
    await option(field('搬移目标'), '靠墙橡木书柜 › 底层书架');
    await submit('搬移所选');
    await assertPath(/书房.*底层书架/);
    for (const name of ['旅行备用电池', '旅行充电夹']) assert.match(await card(name).innerText(), /行李/);
    await batch('delete');
    await click('删除所选'); await submit('确认批量删除');
    assert.equal(await card('旅行充电夹').count(), 0);
    await click('撤销');
    await card('旅行充电夹').waitFor(); await card('旅行备用电池').waitFor();
  });

  await record('Deleting a populated layer and adding one keeps all items and nested boxes recoverable', async () => {
    await click('编辑家具');
    await field('家具名称').fill('靠墙藏书架');
    await click('删除第 2 层');
    await dialog.getByText(/移除层中的 2 项物品与所有子盒将移到第 2 层/).waitFor();
    await field('第 2 层名称').fill('随手取');
    await submit('保存家具');
    await assertPath(/靠墙藏书架.*随手取/);
    await inspector.getByText('透明数码整理盒').waitFor();
    await card('旅行备用电池').waitFor();
    await click('编辑家具');
    await click('添加一层');
    await field('第 3 层名称').fill('新层');
    await submit('保存家具');
    await inspector.getByText('新层').waitFor();
    await search('透明数码整理盒 编织');
    await assertPath(/随手取.*透明数码整理盒/);
  });

  await record('Local backup includes photos and trash, rejects damage, previews replacements and restores a rollback', async () => {
    await search('旅行充电夹');
    await card('旅行充电夹').click(); await click('移出清单'); await submit('确认移出');
    const file = await getBackup();
    const encoded = JSON.parse(file);
    assert.ok(encoded.data.trash.some(t => t.value.name === '旅行充电夹'));
    assert.match(file.toString(), /data:image\/(webp|jpeg)/);
    await click('撤销');
    await card('旅行充电夹').waitFor();
    await openArchive('备份与恢复');
    const input = field('选择完整备份');
    encoded.data.rooms[0].name = '被破坏';
    await input.setInputFiles({ name: 'damage.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(encoded)) });
    await dialog.getByRole('alert').filter({ hasText: '备份校验未通过' }).waitFor();
    assert.equal(await button('确认恢复备份').count(), 0);
    await input.setInputFiles({ name: '收纳.json', mimeType: 'application/json', buffer: file });
    await button('确认恢复备份').waitFor();
    await shoot('restore');
    await submit('确认恢复备份');
    await openArchive('回收站');
    await dialog.locator('.recycle-row', { hasText: '旅行充电夹' }).getByRole('button').click();
    await submit('恢复');
    await search('旅行充电夹');
    await assertPath(/随手取/);
    await storeItem('恢复前的临时记录');
    await submit('保存物品');
    await openArchive('备份与恢复');
    await dialog.getByRole('button', { name: /上次恢复前的记录/ }).click();
    await submit('确认恢复备份');
    await field('全屋搜索').fill('恢复前的临时记录');
    await page.locator('.storage-results .storage-empty').waitFor();
    await search('旅行备用电池');
    await inspector.locator('img').first().evaluate(img => img.decode());
    await card('旅行充电夹').waitFor();
  });

  await record('An open draft survives an external edit and cannot overwrite the other tab', async () => {
    const other = await context.newPage();
    watch(other);
    await other.goto(url);
    await other.getByRole('button', { name: '家具画廊', exact: true }).click();
    await card('旅行备用电池').click();
    await field('物品名称').fill('仍在编辑的草稿');
    await other.getByLabel('全屋搜索', { exact: true }).fill('旅行备用电池');
    await other.locator('.storage-results button').first().click();
    await other.getByRole('button', { name: '增加 旅行备用电池 数量' }).click();
    await other.locator('.is-hit .storage-qty span', { hasText: '5' }).waitFor();
    await click('保存物品');
    await dialog.getByRole('alert').filter({ hasText: '草稿已保留' }).waitFor();
    assert.equal(await field('物品名称').inputValue(), '仍在编辑的草稿');
    await submit('关闭弹窗');
    await inspector.locator('.is-hit .storage-qty span', { hasText: '5' }).waitFor();
    await other.close();
  });

  await record('Recycle persists across reload, supports other destinations and permanent removal with confirmation', async () => {
    await card('旅行充电夹').click(); await click('移出清单'); await submit('确认移出');
    await page.reload();
    await click('家具画廊');
    await openArchive('回收站');
    await dialog.getByText('旅行充电夹').click();
    await option(field('其他恢复位置'), '低矮胡桃木边柜 › 左抽屉');
    await submit('恢复');
    await search('旅行充电夹'); await assertPath(/低矮胡桃木边柜.*左抽屉/);
    await card('旅行充电夹').click(); await click('移出清单'); await submit('确认移出');
    await openArchive('回收站');
    await dialog.getByText('旅行充电夹').click();
    await click('永久删除');
    await click('保留');
    await click('永久删除'); await click('确认永久删除');
    await dialog.getByText('回收站是空的。').waitFor();
    await submit('关闭弹窗');
    await click('收起抽屉');
  });


  await record('Photo room requires a photo, supports empty state, pins, precise placement and replacement', async () => {
    await click('新建房间');
    await field('房间名称').fill('衣帽间');
    await dialog.getByRole('button', { name: /实景照片房间/ }).click();
    await field('初始家具').selectOption('');
    await click('创建房间');
    await dialog.getByRole('alert').filter({ hasText: '房间实拍图' }).waitFor();
    await field('房间实拍图').setInputFiles('public/assets/wardrobe.webp');
    await page.getByAltText('房间实拍预览').waitFor();
    await submit('创建房间');
    await button('添置第一件家具').waitFor();
    await click('布置');
    await click('储物箱');
    const image = page.locator('.storage-photo-img');
    await image.evaluate(img => img.decode());
    const bounds = await image.boundingBox();
    const pointer = (x, y) => [bounds.x + bounds.width * x, bounds.y + bounds.height * y];
    await page.mouse.click(...pointer(.34, .43));
    const pin = page.locator('.storage-hotspot.is-photo');
    await pin.waitFor();
    const readLeft = () => pin.evaluate(p => parseFloat(p.style.left));
    assert.ok(Math.abs((await readLeft()) - 34) < 1);
    await page.mouse.move(...pointer(.34, .43));
    await page.mouse.down();
    await page.mouse.move(...pointer(.63, .65), { steps: 10 });
    await page.mouse.up();
    await page.waitForFunction(() => Math.abs(parseFloat(document.querySelector('.storage-hotspot.is-photo').style.left) - 63) < 1);
    await click('撤回');
    await page.waitForFunction(() => Math.abs(parseFloat(document.querySelector('.storage-hotspot.is-photo').style.left) - 34) < 1);
    await click('重做');
    await page.waitForFunction(() => Math.abs(parseFloat(document.querySelector('.storage-hotspot.is-photo').style.left) - 63) < 1);
    await click('精确位置');
    assert.ok(await field('水平位置 (%)').evaluate(el => el === document.activeElement));
    await field('水平位置 (%)').fill('42.5');
    await field('家具名称').fill('衣帽间整理箱');
    await submit('保存家具');
    assert.equal(await readLeft(), 42.5);
    await shoot('photo');
    await click('完成布置');
    await pin.click();
    await storeItem('棉麻丝巾');
    await submit('保存物品');
    await click('收起抽屉');
    await click('房间设置');
    await field('房间名称').fill('衣帽区');
    const old = await page.getByAltText('房间实拍预览').getAttribute('src');
    await field('房间实拍图').setInputFiles('public/assets/storage-studio/furn-bookcase.webp');
    await page.waitForFunction(original => document.querySelector('.storage-room-preview')?.src !== original, old);
    await submit('保存设置');
    await page.getByAltText('衣帽区实景空间').waitFor();
    assert.equal(await readLeft(), 42.5);
  });

  await record('Photo and 3D use the same inventory. Drag, rotate, material, undo and redo persist the layout', async () => {
    await click('房间设置');
    await dialog.getByRole('button', { name: /3D 暖木空间/ }).click();
    await submit('保存设置');
    await page.locator('canvas[data-rendered]').waitFor({ timeout: 45000 });
    await click('布置');
    const pin = page.locator('.storage-hotspot.is-active');
    await pin.waitFor();
    const where = await pin.boundingBox();
    await page.mouse.move(where.x + 22, where.y + 22);
    await page.mouse.down();
    await page.mouse.move(where.x + 126, where.y + 54, { steps: 9 });
    await page.mouse.up();
    await page.waitForFunction(x => document.querySelector('.storage-hotspot.is-active').getBoundingClientRect().x > x + 50, where.x);
    await click('旋转');
    await page.locator('.storage-status').filter({ hasText: '布置已更新' }).waitFor();
    await click('换木色');
    await click('精确位置');
    assert.equal(await field('朝向').inputValue(), '1');
    assert.equal(await button('雾松灰绿').getAttribute('aria-pressed'), 'true');
    await field('横向 X (m)').fill('3.15');
    await field('纵深 Z (m)').fill('2.4');
    await submit('保存家具');
    await click('撤回');
    await page.locator('.storage-status').filter({ hasText: '已撤回布置' }).waitFor();
    await click('重做');
    await page.locator('.storage-status').filter({ hasText: '已重做布置' }).waitFor();
    await page.keyboard.press('z');
    assert.equal(await button('重做').isDisabled(), true);
    await page.keyboard.press('Control+z');
    await page.locator('.storage-status').filter({ hasText: '已撤回布置' }).waitFor();
    await page.keyboard.press('Control+Shift+z');
    await page.locator('.storage-status').filter({ hasText: '已重做布置' }).waitFor();
    await click('精确位置');
    assert.equal(await field('横向 X (m)').inputValue(), '3.15');
    assert.equal(await field('纵深 Z (m)').inputValue(), '2.4');
    await submit('关闭弹窗');
    await click('删除'); await click('移到回收站');
    await pin.waitFor({ state: 'detached' });
    await click('撤回');
    await page.locator('.storage-hotspot').waitFor();
    await click('完成布置');
    await search('棉麻丝巾');
    await assertPath(/衣帽区.*衣帽间整理箱/);
    await click('收起抽屉'); await click('房间设置');
    await dialog.getByRole('button', { name: /实景照片房间/ }).click();
    await submit('保存设置');
    await page.locator('.storage-hotspot.is-photo').waitFor();
    assert.equal(await page.locator('.storage-hotspot.is-photo').evaluate(p => parseFloat(p.style.left)), 42.5);
  });

  await record('Removing and restoring rooms, last piece removal and gallery-based setup', async () => {
    await click('房间设置'); await click('删除房间'); await submit('确认删除房间');
    assert.equal(await field('当前房间').locator('option', { hasText: '衣帽区' }).count(), 0);
    await click('家具画廊');
    await openArchive('回收站');
    await dialog.getByText('衣帽区', { exact: true }).click();
    await submit('恢复');
    await search('棉麻丝巾');
    await click('编辑家具'); await click('删除家具'); await submit('确认删除家具');
    await button('添置新家具').waitFor();
    assert.equal(await page.locator('.gallery-card').count(), 0);
    await click('添置新家具');
    await field('家具造型').selectOption('bookcase');
    await field('家具名称').fill('玄关书架');
    await submit('保存家具');
    await assertPath(/衣帽区.*玄关书架/);
    await click('收起抽屉');
    await openArchive('回收站');
    await dialog.getByText('衣帽间整理箱').click();
    await submit('恢复');
    await search('棉麻丝巾');
    await assertPath(/衣帽区.*衣帽间整理箱/);
  });

  assert.deepEqual(errors, []);
} catch (error) {
  await shoot('failure').catch(() => {});
  console.log((await page.locator('body').innerText()).slice(-650));
  throw error;
} finally {
  await writeFile(folder + '/report.json', JSON.stringify({ passed, errors }, null, 2));
  await browser.close();
}
