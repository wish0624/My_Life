import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { executablePath } from './browser-path.mjs';

const base = process.env.PREVIEW_URL || 'http://127.0.0.1:4173';
const url = base + '/design-preview/core';
const browser = await chromium.launch({ executablePath, headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const results = [], errors = [];
const output = '.qa/core';
await fs.mkdir(output, { recursive: true });
function watch(p) {
  p.on('pageerror', error => errors.push(error.message));
  p.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  p.on('response', response => { if (response.status() >= 400) errors.push(response.status() + ' ' + response.url()); });
}
watch(page);
async function check(name, callback) {
  await callback(); results.push(name); console.log('PASS', name);
}
const core = (p = page) => p.getByRole('button', { name: '唤醒 VESPER 能源核心' });
const dialog = (p = page) => p.getByRole('dialog');
async function heading(name, p = page) {
  if (name === '我的家') return p.locator('.lakehouse').waitFor();
  await p.getByRole('heading', { level: 1, name, exact: true }).waitFor(); }
async function settle(p = page) {
  await p.locator('.hud-page, .entry').first().evaluate(el => Promise.all(el.getAnimations({ subtree: true }).filter(a => a.effect?.getTiming().iterations !== Infinity).map(a => a.finished)));
}
async function visit(hash, p = page) {
  await p.goto(url + '#' + hash);
  if (hash === 'arrival') await core(p).waitFor();
  else await heading(hash === 'space' ? '模块总览' : hash.startsWith('wardrobe') ? '我的衣橱' : '我的家', p);
  await settle(p);
}
/** 文档本身不滚动、不横向溢出；顶栏与底部导航里的控件都在视口内。页面内容可以在 .hud-page 内部滚动。 */
async function fits(p = page) {
  const layout = await p.evaluate(() => ({
    route: location.hash, w: innerWidth, h: innerHeight, docW: document.documentElement.scrollWidth, docH: document.documentElement.scrollHeight, y: scrollY,
    paneW: document.querySelector('.hud-page')?.scrollWidth ?? 0, clientW: document.querySelector('.hud-page')?.clientWidth ?? 0,
    clipped: [...document.querySelectorAll('.hud-header a, .hud-header button, .hud-tabbar a, .entry-core, .entry-brand, .entry-tools button')].filter(el => {
      const r = el.getBoundingClientRect(); if (!r.width) return false;
      return r.top < -1 || r.bottom > innerHeight + 1 || r.left < -1 || r.right > innerWidth + 1;
    }).map(el => el.textContent || el.getAttribute('aria-label')),
  }));
  assert.ok(layout.docW <= layout.w + 1 && layout.docH <= layout.h + 1 && layout.paneW <= layout.clientW + 1 && layout.y === 0 && !layout.clipped.length, JSON.stringify(layout));
}
/** 生成一张真实可解码的 PNG，用于上传。 */
async function png(color, p = page) {
  const data = await p.evaluate(fill => { const c = document.createElement('canvas'); c.width = 120; c.height = 160; const g = c.getContext('2d'); g.fillStyle = fill; g.fillRect(10, 10, 100, 140); return c.toDataURL('image/png'); }, color);
  return { name: 'shirt.png', mimeType: 'image/png', buffer: Buffer.from(data.split(',')[1], 'base64') };
}

try {
  await check('All default entrances open the VESPER entry with brand and settings', async () => {
    for (const route of ['/', '/design-preview', '/design-preview/core']) {
      assert.equal((await page.goto(base + route)).status(), 200); await core().waitFor();
    }
    assert.equal(await page.locator('.ar-label').textContent(), 'VESPER');
    assert.equal(await page.locator('.entry-card').getAttribute('inert'), '');
    await page.getByRole('button', { name: '浏览设置' }).waitFor(); await fits();
  });

  await check('Waking the core shows the sign-in card; a local profile enters the overview', async () => {
    await visit('arrival');
    assert.equal(await page.locator('.entry-orbit').evaluate(el => el.getAnimations()[0]?.playState), 'running');
    const box = await core().boundingBox();
    await page.mouse.move(box.x + box.width * .7, box.y + box.height * .5);
    await page.waitForFunction(() => document.querySelector('.entry-tilt').style.transform.includes('rotateY'));
    await core().click();
    await page.locator('.entry[data-stage="card"]').waitFor();
    await page.getByRole('heading', { name: '进入 MyLife' }).waitFor();
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '你的名字');
    await page.getByText('仅保存在此浏览器 · 更换称呼共用本机资料').waitFor();
    await page.keyboard.press('Escape'); await page.locator('.entry[data-stage="gate"]').waitFor();
    await page.waitForFunction(() => document.activeElement?.classList.contains('entry-core'));
    await page.keyboard.press('Enter'); await page.locator('.entry[data-stage="card"]').waitFor();
    await page.getByLabel('你的名字').fill('小V');
    await page.getByRole('button', { name: /进入/ }).click();
    await page.locator('.entry[data-stage="warp"]').waitFor();
    await heading('模块总览');
    assert.match(page.url(), /#space$/);
    assert.ok(await page.locator('#space-title').evaluate(el => el === document.activeElement));
    await page.getByText(/，小V · VESPER 在线/).waitFor();
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('mylife.profile')).name), '小V');
  });

  await check('Returning profile is greeted; switching clears it; back/forward keep screens', async () => {
    await page.getByRole('link', { name: 'MyLife，返回入口' }).click(); await core().waitFor();
    await core().click(); await page.getByRole('heading', { name: '欢迎回来，小V' }).waitFor();
    await page.getByRole('button', { name: '切换' }).click(); await page.getByRole('heading', { name: '进入 MyLife' }).waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('mylife.profile')), null);
    await page.getByLabel('你的名字').fill('小V'); await page.getByRole('button', { name: /进入/ }).click(); await heading('模块总览');
    await page.goBack(); await core().waitFor(); await page.goForward(); await heading('模块总览');
  });

  await check('Overview lists two same-level modules, quick actions and recent activity', async () => {
    await visit('space');
    assert.deepEqual(await page.locator('.module-card h2').allInnerTexts(), ['我的衣橱', '我的家']);
    await page.locator('.card-wardrobe .module-count').filter({ hasText: '1 件衣物' }).waitFor();
    for (const name of ['加衣物', '记一件', '去搭配', '找东西']) await page.locator('.ov-quick').getByRole('link', { name }).waitFor();
    await page.locator('.ov-recent').getByRole('link', { name: /赤陶色夹克/ }).waitFor();
    for (const [id, name] of [['wardrobe', '我的衣橱'], ['storage', '我的家']]) {
      await page.locator('.module-deck a[href="#' + id + '"]').click(); await heading(name);
      await page.reload(); await heading(name); await page.getByRole('link', {name:'返回模块总览'}).click(); await heading('模块总览');
    }
  });

  await check('Global search finds garments and stored items, opens them in place', async () => {
    await visit('space');
    await page.locator('body').press('/');
    const search = page.getByRole('searchbox', { name: '全局搜索' });
    assert.ok(await search.evaluate(el => el === document.activeElement));
    await search.fill('不存在的东西'); await page.getByText('没有找到「不存在的东西」').waitFor();
    await search.fill('夹克');
    await page.locator('.ov-results').getByRole('heading', { name: '我的衣橱' }).waitFor();
    await search.press('Enter'); await heading('我的衣橱');
    await dialog().getByRole('heading', { name: '赤陶色夹克' }).waitFor();
    assert.equal(new URL(page.url()).hash, '#wardrobe');
    await page.keyboard.press('Escape'); await dialog().waitFor({ state: 'detached' });
    await visit('space');
    await search.fill('备用钥匙');
    const hit = page.locator('.ov-results a', { hasText: '备用钥匙' });
    assert.match(await hit.getAttribute('href'), /^#storage\/locate\//);
    await hit.click(); await heading('我的家');
    await page.locator('.storage-item.is-hit', { hasText: '备用钥匙' }).waitFor({ timeout: 60000 });
    assert.equal(new URL(page.url()).hash, '#storage');
  });

  await check('Wardrobe: add a garment from a real photo, then filter, search and favorite it', async () => {
    await page.goto(url + '#space'); await heading('模块总览');
    await page.locator('.ov-quick').getByRole('link', { name: '加衣物' }).click(); await heading('我的衣橱');
    await dialog().getByRole('heading', { name: '加衣物' }).waitFor();
    await dialog().getByRole('button', { name: '保存衣物' }).click();
    await dialog().getByRole('alert').filter({ hasText: '请先选择一张衣物照片' }).waitFor();
    await dialog().getByLabel('衣物照片').setInputFiles(await png('#1d2f55'));
    await dialog().getByAltText('照片预览').waitFor();
    await dialog().getByLabel('衣物名称').fill('藏青衬衫');
    await dialog().getByLabel('衣物分类').selectOption('top');
    await dialog().getByLabel('衣物颜色').fill('藏青');
    await dialog().getByLabel('春').check();
    await dialog().getByLabel('衣物标签').fill('通勤，正式');
    await dialog().getByRole('button', { name: '保存衣物' }).click();
    await dialog().getByRole('heading', { name: '藏青衬衫' }).waitFor();
    await page.locator('.hud-toast', { hasText: '已保存到本机' }).waitFor();
    await dialog().getByText('通勤').waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: '查看藏青衬衫详情' }).waitFor();
    await page.getByText('共 2 件').waitFor();
    await page.getByRole('group', { name: '筛选衣物' }).getByRole('button', { name: '上装' }).click();
    assert.equal(await page.locator('.wd-card').count(), 1);
    await page.getByRole('group', { name: '筛选衣物' }).getByRole('button', { name: '全部' }).click();
    await page.getByRole('searchbox', { name: '搜索衣物' }).fill('正式');
    assert.equal(await page.locator('.wd-card').count(), 1);
    await page.getByRole('searchbox', { name: '搜索衣物' }).fill('');
    await page.getByRole('button', { name: '收藏 藏青衬衫' }).click();
    await page.getByRole('button', { name: '取消收藏 藏青衬衫' }).waitFor();
    await page.locator('.wardrobe-context').getByText('收藏 1').waitFor();
    await page.getByRole('group', { name: '筛选衣物' }).getByRole('button', { name: '收藏' }).click();
    assert.equal(await page.locator('.wd-card').count(), 1);
    await page.getByRole('group', { name: '筛选衣物' }).getByRole('button', { name: '全部' }).click();
  });

  await check('Wardrobe: edit, delete with undo, and survive a reload', async () => {
    const opener = page.getByRole('button', { name: '查看藏青衬衫详情' });
    await opener.click(); await dialog().getByRole('button', { name: '编辑' }).click();
    await dialog().getByRole('heading', { name: '编辑衣物' }).waitFor();
    await dialog().getByLabel('衣物名称').fill('藏青牛津衬衫');
    await dialog().getByRole('button', { name: '保存衣物' }).click();
    await dialog().getByRole('heading', { name: '藏青牛津衬衫' }).waitFor();
    await dialog().getByRole('button', { name: '删除', exact: true }).click();
    await dialog().getByRole('button', { name: '确认删除' }).click();
    await dialog().waitFor({ state: 'detached' });
    await page.getByRole('button', { name: '查看藏青牛津衬衫详情' }).waitFor({ state: 'detached' });
    await page.locator('.hud-toast', { hasText: '已删除「藏青牛津衬衫」' }).getByRole('button', { name: '撤销' }).click();
    await page.getByRole('button', { name: '查看藏青牛津衬衫详情' }).waitFor();
    await page.reload(); await heading('我的衣橱');
    await page.getByRole('button', { name: '查看藏青牛津衬衫详情' }).waitFor();
    await page.getByRole('button', { name: '取消收藏 藏青牛津衬衫' }).waitFor();
  });

  await check('Wardrobe: upload an avatar, crop it, build and save an outfit, then reload it', async () => {
    await visit('wardrobe/avatar');
    const before = await page.locator('.wd-avatar-list li').count();
    await page.getByLabel('上传形象参考照').setInputFiles(await png('#c0a080'));
    await page.locator('.hud-toast', { hasText: '已添加形象' }).waitFor();
    assert.equal(await page.locator('.wd-avatar-list li').count(), before + 1);
    await page.getByRole('button', { name: '局部' }).click(); assert.equal(await page.locator('.portrait-media.crop-active img').count(), 1);
    await page.getByRole('button', { name: '全身' }).click(); assert.equal(await page.locator('.crop-active').count(), 0);
    await page.getByRole('link', { name: '用于穿搭' }).click();
    await page.locator('nav[aria-label="衣橱分区"] a[aria-current="page"][href="#wardrobe/outfit"]').waitFor();
    await page.getByRole('button', { name: '加入搭配：藏青牛津衬衫' }).click();
    await page.getByRole('button', { name: '加入搭配：赤陶色夹克' }).click();
    await page.locator('.wardrobe-context').getByText('搭配中 · 2 件').waitFor();
    assert.equal(await page.locator('.wd-board-items li').count(), 2);
    await page.getByRole('button', { name: '移除赤陶色夹克' }).click();
    await page.locator('.wardrobe-context').getByText('搭配中 · 1 件').waitFor();
    await page.getByRole('button', { name: '保存搭配' }).click();
    await dialog().getByLabel('搭配名称').fill('周一通勤'); await dialog().getByRole('button', { name: '保存', exact: true }).click();
    await page.locator('.hud-toast', { hasText: '已保存搭配「周一通勤」' }).waitFor();
    await page.getByRole('button', { name: '清空' }).click(); await page.locator('.wardrobe-context').getByText('搭配为空').waitFor();
    await page.reload(); await heading('我的衣橱');
    await page.getByRole('button', { name: '载入搭配 周一通勤' }).click();
    await page.locator('.wardrobe-context').getByText('搭配中 · 1 件').waitFor();
    await visit('space'); await page.locator('.ov-recent').getByRole('link', { name: /周一通勤/ }).waitFor();
  });

  await check('Legacy avatar/outfit links land in My Wardrobe; intent links normalise the address', async () => {
    for (const [legacy, hash] of [['avatar', 'wardrobe/avatar'], ['outfit', 'wardrobe/outfit']]) {
      await page.goto(url + '#' + legacy); await heading('我的衣橱');
      await page.locator('nav[aria-label="衣橱分区"] a[aria-current="page"][href="#' + hash + '"]').waitFor();
      assert.equal(new URL(page.url()).hash, '#' + hash);
    }
    await page.goto(url + '#wardrobe/new'); await dialog().getByRole('heading', { name: '加衣物' }).waitFor();
    assert.equal(new URL(page.url()).hash, '#wardrobe'); await page.keyboard.press('Escape');
    await page.goto(url + '#storage/new'); await dialog().waitFor({ timeout: 60000 });
    assert.equal(new URL(page.url()).hash, '#storage'); await page.keyboard.press('Escape');
  });

  await check('Closing settings restores focus; system and manual reduced motion are respected', async () => {
    await visit('arrival'); const opener = page.getByRole('button', { name: '浏览设置' });
    await opener.click(); await page.getByLabel('减少动态效果').check(); await page.keyboard.press('Escape');
    assert.ok(await opener.evaluate(el => el === document.activeElement));
    assert.equal(await page.locator('.core-preview').getAttribute('data-reduced-motion'), 'true');
    assert.equal(await page.locator('.entry-orbit').evaluate(el => el.getAnimations().length), 0);
    await page.emulateMedia({ reducedMotion: 'reduce' }); await opener.click(); await page.getByLabel('减少动态效果').uncheck();
    await page.getByText('系统已要求减少动态效果。').waitFor(); await page.keyboard.press('Escape');
    await core().click(); await page.getByRole('button', { name: /进入/ }).click(); await heading('模块总览');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
  });

  await check('Every screen fits desktop, tablet, phone and landscape without document scrolling', async () => {
    const screens = ['arrival', 'space', 'wardrobe', 'wardrobe/avatar', 'wardrobe/outfit', 'storage'];
    for (const [width, height] of [[320, 568], [390, 844], [667, 375], [844, 390], [768, 1024], [1024, 600], [1440, 900], [1920, 1080]]) {
      await page.setViewportSize({ width, height });
      for (const id of screens) {
        await visit(id); await fits();
        const size = { 390: 'mobile', 768: 'tablet', 667: 'landscape', 1440: 'desktop' }[width];
        if (size && id !== 'storage') {
          for (const img of await page.locator('.hud-page img').all()) await img.evaluate(el => el.decode().catch(() => undefined));
          await page.screenshot({ path: output + '/' + id.replace('/', '-') + '-' + size + '.png', animations: 'disabled' });
        }
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  await check('Phone layout swaps the exit link for a bottom tab bar with 44px targets', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await visit('space');
    const tabs = page.getByRole('navigation', { name: '模块导航' });
    assert.deepEqual(await tabs.getByRole('link').allInnerTexts(), ['总览', '衣橱', '我的家']);
    for (const box of await tabs.getByRole('link').evaluateAll(els => els.map(el => el.getBoundingClientRect().height))) assert.ok(box >= 44, String(box));
    await tabs.getByRole('link', { name: '衣橱' }).click(); await heading('我的衣橱');
    assert.equal(await tabs.getByRole('link', { name: '衣橱' }).getAttribute('aria-current'), 'page');
    assert.equal(await page.locator('.hud-exit').isVisible(), false);
    await page.setViewportSize({ width: 1440, height: 900 });
    assert.equal(await tabs.isVisible(), false);
  });

  await check('Touch: wake the core, enter, open a module and dismiss a garment detail', async () => {
    const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const tab = await mobile.newPage(); watch(tab);
    await tab.goto(url); await core(tab).tap(); await tab.getByLabel('你的名字').fill('Touch');
    await tab.getByRole('button', { name: /进入/ }).tap(); await heading('模块总览', tab);
    await tab.locator('.card-wardrobe').tap(); await heading('我的衣橱', tab);
    await tab.getByRole('button', { name: '查看赤陶色夹克详情' }).tap(); await tab.getByRole('button', { name: '关闭弹窗' }).tap();
    await dialog(tab).waitFor({ state: 'detached' }); await fits(tab); await mobile.close();
  });

  assert.deepEqual(errors, []);
} finally {
  await fs.writeFile(output + '/browser-report.json', JSON.stringify({ date: new Date().toISOString(), browser: browser.version(), results, errors }, null, 2));
  await browser.close();
}
console.log('Passed ' + results.length + ' core-preview checks.');
