import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { executablePath } from './browser-path.mjs';

const base = (process.env.PREVIEW_URL || 'http://127.0.0.1:4173') + '/';
const browser = await chromium.launch({ executablePath, headless: true });
const output = '.qa/account';
const failures = [];
await mkdir(output, { recursive: true });

async function check(name, run, options = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 820 }, reducedMotion: 'reduce', ...options });
  const p = await ctx.newPage();
  p.on('pageerror', error => failures.push(error.message));
  p.setDefaultTimeout(10000);
  const button = name => p.getByRole('button', { name, exact: true });
  const shoot = name => p.screenshot({ path: output + '/' + name + '.png', animations: 'disabled' });
  const wake = async () => {
    await p.goto(base);
    await p.locator('.entry-core').click();
    await p.locator('.entry[data-stage=card]').waitFor();
  };
  try {
    await run(p, button, wake, shoot);
    console.log('PASS', name);
  } catch (e) { await shoot('failure'); throw e; }
  finally { await ctx.close(); }
}
try {
  await check('The gate is centered. Keyboard flow, input errors and focus return work without loading motion media', async (p, button, wake, shoot) => {
    const media = [];
    p.on('request', r => { if (r.url().endsWith('.mp4')) media.push(r.url()); });
    await p.goto(base);
    const core = button('唤醒 VESPER 能源核心');
    await core.waitFor();
    const rect = await core.boundingBox();
    assert.deepEqual(rect, { x: 571, y: 298, width: 224, height: 224 });
    assert.equal(await p.getByRole('textbox').count(), 0);
    await core.focus();
    await p.keyboard.press('Enter');
    const nickname = p.getByLabel('你的名字');
    await p.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '你的名字');
    assert.equal((await p.locator('.entry-card').boundingBox()).width, 430);
    for (const invalid of [' ', '\u200b', '\u200d \u200c', '\u2060', '']) {
      await nickname.fill(invalid);
      await nickname.press('Enter');
      await p.getByRole('alert').waitFor();
      assert.equal(await nickname.getAttribute('aria-invalid'), 'true');
      assert.equal(await p.evaluate(() => localStorage.getItem('mylife.profile')), null);
    }
    await shoot('empty');
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => document.activeElement?.classList.contains('entry-core'));
    assert.equal(await p.locator('.entry-card').getAttribute('inert'), '');
    await core.press('Space');
    await button('使用本机默认档案继续').click();
    await p.locator('#space-title').waitFor();
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('mylife.profile')).name), 'Vesper');
    assert.deepEqual(media, []);
  });

  await check('Rename, dialog tab wrapping, cross-tab update and sign-out preserve browser records', async (p, button, wake, shoot) => {
    await wake();
    await p.getByLabel('你的名字').fill('  星星  ');
    await button('进入').click();
    await p.getByText(/星星 · VESPER/).waitFor();
    const tab = await p.context().newPage();
    await tab.goto(base);
    await tab.locator('.entry-core').click();
    await tab.getByText('欢迎回来，星星').waitFor();
    await button('浏览设置').click();
    await p.keyboard.press('Shift+Tab');
    assert.ok(await p.getByRole('dialog').evaluate(el => el.contains(document.activeElement)));
    const name = p.getByLabel('我的称呼');
    await name.fill('  ');
    await button('保存称呼').click();
    await p.getByText(/请输入你的称呼/).waitFor();
    await name.fill('暮光');
    await button('保存称呼').click();
    await tab.getByText('欢迎回来，暮光').waitFor();
    await shoot('edit');
    await button('退出本机档案').click();
    await p.locator('.entry-core').waitFor();
    await tab.getByLabel('你的名字').waitFor();
    assert.equal(await p.evaluate(() => localStorage.getItem('mylife.profile')), null);
    await tab.close();
  });

  await check('Corrupt profile and write denial keep the card available and do not invent a login', async (p, button, wake) => {
    await p.addInitScript(() => {
      localStorage.setItem('mylife.profile', '{broken');
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'mylife.profile') throw new DOMException('blocked', 'SecurityError');
        original.call(this, key, value);
      };
    });
    await wake();
    await p.getByLabel('你的名字').fill('仍可重试');
    await button('进入').click();
    await p.getByRole('alert').filter({ hasText: '浏览器未允许保存' }).waitFor();
    assert.equal(await p.getByLabel('你的名字').inputValue(), '仍可重试');
    assert.equal(await p.locator('.overview-page').count(), 0);
  });

  await check('390 px touch, long name and short landscape keep controls reachable', async (p, button, wake, shoot) => {
    await p.goto(base);
    const core = p.locator('.entry-core');
    await core.waitFor();
    const rect = await core.boundingBox();
    assert.equal(rect.x + rect.width / 2, 195);
    assert.equal(rect.y + rect.height / 2, 422);
    await shoot('mobile-gate');
    await core.tap();
    await button('进入').tap();
    await p.getByRole('alert').waitFor();
    await shoot('mobile-validation');
    await p.getByLabel('你的名字').fill('布拉格和维也纳还有一段很长的旅行纪念文字');
    await button('进入').tap();
    await p.locator('.hud-brand').tap();
    await core.tap();
    await shoot('mobile-return');
    await p.setViewportSize({ width: 667, height: 375 });
    await shoot('landscape');
    assert.ok(await p.locator('.entry-card').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await button('切换称呼').tap();
    await p.getByLabel('你的名字').waitFor();
    await button('使用本机默认档案继续').tap();
    await p.locator('.card-storage').waitFor();
  }, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  assert.deepEqual(failures, []);
} finally { await browser.close(); }
