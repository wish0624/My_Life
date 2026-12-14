import { chromium } from 'playwright-core';
import { executablePath } from './browser-path.mjs';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

const output = '.qa/viewport';
const base = (process.env.PREVIEW_URL || 'http://127.0.0.1:4173') + '/';
const browser = await chromium.launch({ executablePath, headless: true, args: ['--enable-unsafe-swiftshader'] });
const failures = [];
await mkdir(output, { recursive: true });
const p = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
p.setDefaultTimeout(18000);
p.on('pageerror', e => failures.push(e.message));
const tap = name => p.getByRole('button', { name, exact: true }).tap();
async function capture(name) {
  await p.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.querySelectorAll('img:not([loading=lazy])')].map(img => img.decode()));
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
  await p.screenshot({ path: output + '/' + name + '.png', animations: 'disabled' });
  const issues = await p.evaluate(() => {
    const found = [];
    if (document.documentElement.scrollWidth > innerWidth + 1 || document.documentElement.scrollHeight > innerHeight + 1) found.push('page');
    for (const el of document.querySelectorAll('.storage-topbar button,.storage-topbar input,.storage-inspector,.storage-arrange-dock,.storage-arrange-bar button,.dialog[open]')) {
      const r = el.getBoundingClientRect();
      if (r.width && (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1)) found.push(el.ariaLabel || el.className);
    }
    return found;
  });
  if (issues.length) failures.push({ name, issues });
}
try {
  await p.goto(base + '#storage/manage');
  const canvas = p.locator('canvas[data-rendered]');
  await canvas.waitFor({ timeout: 45000 });
  await capture('mobile-3d');
  await tap('布置');
  await capture('mobile-arrange');
  await tap('精确位置');
  await capture('mobile-coordinate');
  await tap('关闭弹窗');
  await tap('完成布置');
  await p.locator('.storage-hotspot').first().tap();
  await capture('mobile-inspector');
  await tap('放入物品');
  await p.getByLabel('物品名称').fill('手机收纳袋');
  await p.getByLabel('物品说明').fill('蓝色编织物');
  await capture('mobile-edit');
  await tap('保存物品');
  await p.locator('.storage-item.is-hit').waitFor();
  await tap('收起抽屉');
  await p.getByLabel('全屋搜索', { exact: true }).fill('手机 编织物');
  await capture('mobile-results');
  await p.locator('.storage-results button').first().tap();
  assert.match(await p.locator('.storage-item.is-hit').innerText(), /手机收纳袋/);
  console.log('PASS 390 px touch, arrangement, recording, search and location');

  await canvas.evaluate(el => el.dispatchEvent(new Event('webglcontextlost', { cancelable: true })));
  await p.locator('.storage-gallery').waitFor();
  await p.locator('.storage-item.is-hit').waitFor();
  await p.locator('.storage-status').filter({ hasText: '3D 暂不可用' }).waitFor();
  await tap('增加 手机收纳袋 数量');
  await p.locator('.storage-item.is-hit .storage-qty span', { hasText: '2' }).waitFor();
  await tap('收起抽屉');
  await capture('mobile-gallery');
  console.log('PASS Recover from WebGL context loss without losing selection or writes');

  for (const [width, height] of [[320, 568], [667, 375], [844, 390], [768, 1024], [1024, 600], [1366, 820]]) {
    await p.setViewportSize({ width, height });
    await capture('gallery-' + width);
    await p.locator('.gallery-card').first().tap();
    await capture('inspect-' + width);
    await tap('收起抽屉');
    await tap('清单');
    await p.getByLabel('筛选全屋清单').fill('手机收纳袋');
    await p.locator('.storage-overview-item').waitFor();
    await capture('collection-' + width);
    await tap('关闭弹窗');
  }
  console.log('PASS Gallery, inspector and list are operable across viewport and orientation changes');

  await p.setViewportSize({ width: 390, height: 844 });
  await p.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
      if (type.startsWith('webgl')) return null;
      return original.call(this, type, ...args);
    };
  });
  await p.reload();
  await p.locator('.storage-gallery').waitFor();
  await p.getByLabel('全屋搜索', { exact: true }).fill('手机收纳袋');
  await p.locator('.storage-results button').first().tap();
  await p.locator('.storage-item.is-hit .storage-qty span', { hasText: '2' }).waitFor();
  assert.deepEqual(failures, []);
  console.log('PASS Reload without WebGL and locate prior records in the gallery');
} finally { await browser.close(); }
