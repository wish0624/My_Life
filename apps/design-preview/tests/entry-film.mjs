import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { executablePath } from './browser-path.mjs';

const folder = '.qa/film';
const base = process.env.PREVIEW_URL || 'http://127.0.0.1:4173';
await mkdir(folder, { recursive: true });
const browser = await chromium.launch({ executablePath, headless: true });
const errors = [];
async function shoot(page, name) {
  await page.screenshot({ path: folder + '/' + name + '.png' });
}

async function check(phone) {
  const wide = { width: 1440, height: 900 };
  const tall = { width: 390, height: 844 };
  const mode = phone ? 'portrait' : 'worlds';
  const ctx = await browser.newContext({ viewport: phone ? tall : wide, hasTouch: phone, isMobile: phone });
  const page = await ctx.newPage();
  page.setDefaultTimeout(16000);
  page.on('pageerror', error => errors.push(error.message));
  const requests = [];
  page.on('request', r => { if (r.url().endsWith('.mp4')) requests.push(r.url()); });
  await page.goto(base + '/');
  const core = page.locator('.entry-core');
  await core.waitFor();
  await page.locator('.entry-still').evaluate(i => i.decode());
  await page.locator('.entry-light').waitFor();
  await shoot(page, mode + '-gate');
  assert.deepEqual(requests, []);
  if (phone) await core.tap();
  else await core.click();
  await page.waitForFunction(() => document.querySelector('video[data-playing="true"]')?.currentTime > .1);
  await shoot(page, mode + '-wake');
  const video = page.locator('video');
  assert.deepEqual(await video.evaluate(v => [v.duration, v.videoWidth, v.videoHeight, v.loop, v.muted]),
    [24, ...(phone ? [720, 900] : [1600, 900]), true, true]);
  assert.ok(requests.length && requests.every(url => url.endsWith('vesper-' + mode + '.mp4')));
  await page.waitForFunction(() => document.querySelector('video').currentTime > 1.8);
  for (const [name, t] of [['dawn', 1], ['flow', 3.8], ['cascade', 7.6], ['oculus', 13.7], ['orbit', 15.8], ['fjord', 19.5]]) {
    await video.evaluate(async (v, t) => {
      v.pause();
      await new Promise(resolve => {
        v.addEventListener('seeked', resolve, { once: true });
        v.currentTime = t;
      });
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }, t);
    await shoot(page, mode + '-' + name);
    assert.ok(await page.locator('.entry-card').evaluate(el => el.scrollWidth <= el.clientWidth));
  }
  console.log('PASS ' + mode + ' · 首帧、唤醒、单一视频源、四幕与粒子转场');
  await page.setViewportSize(phone ? wide : tall);
  await page.waitForFunction(width => document.querySelector('video')?.videoWidth === width &&
    document.querySelector('video')?.currentTime > .05, phone ? 1600 : 720);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('.entry-light').waitFor({ state: 'detached' });
  assert.equal(await video.getAttribute('src'), null);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.activeElement?.classList.contains('entry-core'));
  console.log('PASS ' + mode + ' · 转屏、减少动态效果和 Esc 返回');
  await ctx.close();
}

try {
  await check(false);
  await check(true);
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.route('**/*.mp4', route => route.abort());
  await page.goto(base);
  await page.locator('.entry-core').click();
  await page.waitForFunction(() => !!document.querySelector('video').error);
  await page.locator('.entry-still').evaluate(i => i.decode());
  await page.getByLabel('你的名字').fill('静态海报');
  await page.getByRole('button', { name: '进入', exact: true }).click();
  await page.locator('.card-storage').waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS 视频加载失败时仍可通过静态海报进入总览');
} finally {
  await browser.close();
}
