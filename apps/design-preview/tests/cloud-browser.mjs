import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { mkdir, readFile } from 'node:fs/promises';
import { executablePath } from './browser-path.mjs';
import { attachGateway, cloudFixture, identity } from './cloud-fixture.mjs';

const origin = 'https://mylife.example.org';
const worker = await cloudFixture({ assets: true });
const browser = await chromium.launch({ executablePath, headless: true, args: ['--enable-unsafe-swiftshader'] });
const output = '.qa/cloud';
await mkdir(output, { recursive: true });
const errors = [];
async function device(name, width = 1366) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 840 }, reducedMotion: 'reduce' });
  const state = { name };
  await attachGateway(ctx, worker, origin, state);
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => { errors.push(error.message); console.error(error.message); });
  page.on('response', reply => {
    if (reply.status() >= 400 && ![401, 403, 409].includes(reply.status())) errors.push(reply.status() + ' ' + reply.url());
  });
  const button = title => page.getByRole('button', { name: title, exact: true });
  const screenshot = label => page.screenshot({ path: output + '/' + label + '.png', animations: 'disabled' });
  async function enter(profile) {
    await page.goto(origin + '/');
    await page.locator('.entry-core').click();
    if (profile) {
      await page.getByLabel('你的名字').fill(profile);
      const change = page.getByRole('link', { name: '切换账号' });
      assert.equal(await change.getAttribute('href'), '/signout-with-chatgpt?return_to=/');
      assert.equal(await change.getAttribute('target'), '_top');
      await screenshot(width === 390 ? 'entry-mobile' : 'entry-cloud');
    } else await page.locator('.entry-profile').waitFor();
    await button('进入').click();
    await page.locator('.card-storage').waitFor();
    await page.waitForFunction(() => !document.body.innerText.includes('读取中'));
  }
  async function storage() {
    await page.locator('.card-storage').click();
    await page.getByRole('link', {name:'房间管理'}).click();
    await button('家具画廊').click();
    await page.locator('.gallery-card').first().waitFor();
  }
  return { state, ctx, page, enter, button, screenshot, storage };
}

try {
  for (const route of ['/', '/design-preview/core', '/assets/vesper-worlds-poster.jpg', '/assets/vesper-worlds.mp4',
    '/assets/vesper-portrait-poster.jpg', '/assets/vesper-portrait.mp4']) {
    const response = await worker.dispatchFetch(origin + route, { headers: identity('check') });
    assert.equal(response.status, 200, route);
    if (route.startsWith('/assets/')) assert.ok((await response.arrayBuffer()).byteLength > 10000);
    else assert.match(await response.text(), /id="root"/);
  }
  console.log('PASS 通过 Worker 提供入口页面、首帧和视频');
  const a = await device('alfa'), b = await device('bravo', 390);
  const signedOut = await device(null);
  await signedOut.page.goto(origin + '/#storage');
  await signedOut.page.locator('.entry-core').click();
  const link = signedOut.page.getByRole('link', { name: '使用 ChatGPT 登录' });
  assert.equal(await link.getAttribute('target'), '_top');
  assert.equal(await link.getAttribute('href'), '/signin-with-chatgpt?return_to=/');
  assert.equal(await signedOut.page.locator('.home-storage').count(), 0);
  await signedOut.ctx.close();
  console.log('PASS 未登录不能通过深链接进入，并使用托管账号登录入口');
  await a.enter('小云');
  await b.enter('朋友');
  await a.button('浏览设置').click();
  await a.page.getByLabel('我的称呼').fill('云朵');
  await a.button('保存称呼').click();
  await a.page.getByText('称呼已保存。').waitFor();
  assert.equal(await a.page.getByRole('link', { name: '退出或切换账号' }).getAttribute('href'), '/signout-with-chatgpt?return_to=/');
  await a.screenshot('account');
  await a.page.keyboard.press('Escape');
  const phone = await device('alfa', 390);
  await phone.enter();
  assert.ok((await phone.page.locator('.ov-greet').textContent()).includes('云朵'));
  assert.ok((await b.page.locator('.ov-greet').textContent()).includes('朋友'));
  console.log('PASS 两个身份独立创建账号资料，并在另一设备读取更新后的称呼');
  const openPlan = async ({page}) => {
    await page.locator('.card-storage').click();
    await page.getByRole('link', {name:'户型设计'}).click();
    await page.locator('.fp-board').waitFor();
  };
  await openPlan(a);
  const writes=[];
  const trackWrites=req=>{if(req.method()!=='GET') writes.push(new URL(req.url()).pathname);};
  a.page.on('request',trackWrites);
  await a.page.locator('.fp-vision-launch').click();
  await a.page.locator('.vision input[type=file]').setInputFiles('public/assets/vision/lakehouse.webp');
  await a.page.locator('.vision-items button').filter({hasText:'椅子'}).first().waitFor({timeout:45000});
  await a.button('返回户型设计').click();
  const pixels = await a.page.evaluate(() => {
    const c=document.createElement('canvas');
    c.width=800; c.height=600;
    const ctx=c.getContext('2d');
    ctx.fillStyle='#fff'; ctx.fillRect(0,0,800,600);
    ctx.lineWidth=12; ctx.strokeRect(100,100,600,400);
    return c.toDataURL().split(',')[1];
  });
  await a.page.locator('.fp input[type=file]').setInputFiles({
    name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from(pixels,'base64'),
  });
  await a.page.locator('.fp-board image').waitFor();
  await a.page.getByText('保存时保留的底图会同步到账号。',{exact:false}).waitFor();
  for(const x of [100,700]){
    const point=await a.page.locator('.fp-board').evaluate((svg,x)=>{
      const p=new DOMPoint(x,100).matrixTransform(svg.getScreenCTM());
      return [p.x,p.y];
    },x);
    await a.page.mouse.click(...point);
  }
  await a.page.getByLabel('实际长度（米）').fill('6');
  await a.button('校准并识别').click();
  await a.page.locator('.scan-summary').filter({hasText:'1 个房间'}).waitFor();
  const includePlan=a.page.getByLabel('保存户型时同步底图到账号');
  assert.equal(await includePlan.isChecked(),false);
  await includePlan.check();
  await a.page.getByLabel('候选房间 1 名称').fill('云端工作室');
  await a.button('采用草图').click();
  assert.deepEqual(writes,[]);
  a.page.off('request',trackWrites);
  console.log('PASS 账号模式下照片与底图在本机分析，默认不保留新底图，保存前无写请求');
  await a.button('保存户型').click();
  await a.page.getByText('已保存',{exact:true}).waitFor();
  const source=await a.page.locator('.fp-board image').getAttribute('href');
  assert.match(source,/^\/api\/images\//);
  await openPlan(phone);
  assert.equal(await phone.page.getByLabel('房间名称').inputValue(),'云端工作室');
  assert.equal(await phone.page.locator('.fp-board image').getAttribute('href'),source);
  await openPlan(b);
  assert.equal(await b.page.locator('.fp-board image').count(),0);
  assert.equal(await b.page.getByLabel('房间名称').inputValue(),'客厅');
  assert.equal((await worker.dispatchFetch(origin+source,{headers:identity('bravo')})).status,404);
  for (const tab of [a,b,phone]) {
    await tab.page.goto(origin+'/#space');
    await tab.page.locator('.card-storage').waitFor();
  }
  console.log('PASS 私有户型底图随账号同步至手机，其他身份无法读取');
  await a.storage();
  await b.storage();
  await phone.storage();
  await a.page.locator('.gallery-card').first().click();
  await a.button('放入物品').click();
  await a.page.getByLabel('物品名称', { exact: true }).fill('私有旅行镜头');
  await a.page.getByLabel('实物照片（选填，本机自动压缩）').setInputFiles({
    name: 'lens.webp', mimeType: 'image/webp', buffer: await readFile('public/assets/storage-studio/item-camera.webp'),
  });
  await a.page.getByAltText('物品照片预览').waitFor();
  await a.button('保存物品').click();
  await a.page.locator('.storage-item.is-hit').waitFor();
  const photo = await a.page.locator('.storage-item.is-hit img').getAttribute('src');
  assert.match(photo, /^\/api\/images\//);
  await phone.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await phone.page.getByRole('searchbox', { name: '全屋搜索' }).fill('私有旅行');
  await phone.page.locator('.storage-results button').first().click();
  await phone.page.locator('.storage-item.is-hit img').evaluate(img => img.decode());
  await phone.screenshot('storage-mobile');
  await b.page.getByRole('searchbox', { name: '全屋搜索' }).fill('私有旅行');
  assert.equal(await b.page.locator('.storage-results button').count(), 0);
  for (const tab of [a, b, phone]) {
    assert.deepEqual(await tab.page.evaluate(async () => [localStorage.getItem('mylife.profile'), (await indexedDB.databases()).map(db => db.name)]), [null, []]);
  }
  console.log('PASS A 的电脑写入、手机同步照片，B 无记录。浏览器不落盘账号资料');

  await a.page.locator('.is-hit .storage-item-main').click();
  await a.page.getByLabel('物品说明').fill('离线保留');
  a.state.offline = true;
  await a.button('保存物品').click();
  await a.page.getByRole('dialog').getByRole('alert').filter({ hasText: '无法连接同步服务' }).waitFor();
  assert.equal(await a.page.getByLabel('物品说明').inputValue(), '离线保留');
  a.state.offline = false;
  await a.button('保存物品').click();
  await a.page.locator('.is-hit').getByText('离线保留').waitFor();
  await phone.page.locator('.is-hit .storage-item-main').click();
  await phone.page.getByLabel('物品说明').fill('手机草稿');
  await a.button('增加 私有旅行镜头 数量').click();
  await a.page.locator('.is-hit .storage-qty span', { hasText: '2' }).waitFor();
  await phone.button('保存物品').click();
  await phone.page.getByRole('dialog').getByRole('alert').filter({ hasText: '草稿已保留' }).waitFor();
  assert.equal(await phone.page.getByLabel('物品说明').inputValue(), '手机草稿');
  await phone.button('关闭弹窗').click();
  await phone.page.locator('.is-hit .storage-qty span', { hasText: '2' }).waitFor();
  console.log('PASS 断网重试、跨设备冲突和草稿保护');

  const backup = async () => { await a.button('房间设置').click(); await a.button('备份与恢复').click(); };
  await backup();
  const downloading = a.page.waitForEvent('download');
  await a.button('导出收纳备份').click();
  const buffer = await readFile(await (await downloading).path());
  assert.equal(JSON.parse(buffer.toString()).data.floorPlan.rooms[0].name,'云端工作室');
  assert.match(JSON.parse(buffer.toString()).data.floorPlan.photo,/^data:image\//);
  assert.match(buffer.toString(), /data:image\/(jpeg|webp)/);
  assert.doesNotMatch(buffer.toString(), /\/api\/images\/|@example\.org/);
  await a.button('关闭弹窗').click();
  await a.button('增加 私有旅行镜头 数量').click();
  await a.page.locator('.is-hit .storage-qty span', { hasText: '3' }).waitFor();
  await backup();
  await a.page.getByLabel('选择完整备份').setInputFiles({ name: 'restore.json', mimeType: 'application/json', buffer });
  await a.button('确认恢复备份').click();
  await a.page.getByRole('dialog').waitFor({ state: 'detached' });
  const syncPhone = async quantity => {
    await phone.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await phone.page.locator('.is-hit .storage-qty span', { hasText: String(quantity) }).waitFor();
    await phone.page.locator('.is-hit img').evaluate(img => img.decode());
  };
  await syncPhone(2);
  await backup();
  await a.page.getByRole('button', { name: /上次恢复前/ }).click();
  await a.button('确认恢复备份').click();
  await a.page.getByRole('dialog').waitFor({ state: 'detached' });
  await syncPhone(3);
  console.log('PASS 云端备份带完整照片，导入和回滚都能同步到手机');
  await a.page.goto(origin + '/#wardrobe/new');
  await a.page.locator('dialog input[type="file"]').setInputFiles('public/assets/jacket.webp');
  await a.page.getByLabel('衣物名称').fill('云端夹克');
  await a.page.getByText('保存时会将压缩后的衣物照片上传到当前账号', { exact: false }).waitFor();
  await a.screenshot('garment');
  await a.button('保存衣物').click();
  await a.page.getByRole('heading', { name: '云端夹克' }).waitFor();
  await phone.page.goto(origin + '/#wardrobe');
  await phone.button('查看云端夹克详情').waitFor();
  await b.page.goto(origin + '/#wardrobe');
  await b.page.locator('.wardrobe-module .work-panel').waitFor();
  assert.equal(await b.button('查看云端夹克详情').count(), 0);
  console.log('PASS 衣橱也随账号隔离并由另一设备读取');
  await phone.page.goto(origin + '/#wardrobe/avatar');
  await phone.page.getByText('选择后自动压缩并同步到当前账号').waitFor();
  assert.doesNotMatch(await phone.page.locator('body').innerText(), /不会离开这台设备|只保存在这台设备/);
  assert.ok(await phone.page.locator('.wd-upload').evaluate(el =>
    el.clientWidth >= Math.min(el.scrollWidth, 100) && el.getBoundingClientRect().right <= innerWidth));
  await phone.screenshot('avatar-upload');
  console.log('PASS 云端版在选择参考照之前告知照片去向');
  a.state.name = 'bravo';
  await a.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await a.page.locator('.entry-core').waitFor();
  assert.equal(await a.page.locator('.wardrobe-module').count(), 0);
  assert.deepEqual(errors, []);
  console.log('PASS 会话切换后撤下旧账号视图');
  await b.button('浏览设置').click();
  await b.page.getByLabel('我的称呼').fill('需要撤下的资料');
  b.state.revoked = true;
  await b.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await b.page.locator('.entry-core').waitFor();
  assert.equal(await b.page.locator('dialog, .wardrobe-module').count(), 0);
  await b.page.locator('.entry-core').click();
  await b.page.getByRole('link', { name: '使用 ChatGPT 登录' }).waitFor();
  assert.doesNotMatch(await b.page.locator('body').innerText(), /bravo@|需要撤下的资料/);
  assert.deepEqual(errors, []);
  console.log('PASS 收回站点访问权后关闭设置和旧资料，重新显示账号登录入口');
} catch (error) {
  for (const [i, ctx] of browser.contexts().entries()) {
    const page = ctx.pages()[0];
    if (page) {
      console.log(i, (await page.locator('body').innerText()).slice(-300));
      await page.screenshot({ path: output + '/failure-' + i + '.png' });
    }
  }
  console.log(errors); throw error;
} finally { await browser.close(); await worker.dispose(); }
