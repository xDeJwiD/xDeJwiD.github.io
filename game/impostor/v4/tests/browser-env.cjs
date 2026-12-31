'use strict';
// All game responses come from local files, with no external network or persistent profile.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { before, after } = require('node:test');
if (fs.existsSync(path.join(__dirname, 'node_modules/playwright-core/.local-browsers'))) {
  process.env.PLAYWRIGHT_BROWSERS_PATH ??= '0';
}
const engine = process.env.ENGINE || 'chromium';
if (!['chromium', 'firefox', 'webkit'].includes(engine)) throw Error('Unsupported engine: ' + engine);
const driver = require('playwright')[engine];

let browser;
before(async () => {
  const executablePath = engine === 'chromium' ? process.env.CHROME_PATH : undefined;
  browser = await driver.launch({ headless: true, executablePath, timeout: 20000 });
  console.log(engine, browser.version());
});
after(async () => browser?.close());

const origin = 'https://impostor.test/';
async function setup(t, file, width, height, overrides = {}, root = path.resolve(__dirname, '..')) {
  const context = await browser.newContext({
    viewport: { width, height }, hasTouch: true, isMobile: engine !== 'firefox', reducedMotion: 'reduce', locale: 'pl-PL',
    ...overrides
  });
  const errors = [];
  t.after(async () => {
    await context.close();
    assert.deepEqual(errors, []);
  });
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    const file = path.resolve(root, '.' + url.pathname);
    if (url.origin + '/' !== origin || !file.startsWith(root + path.sep)) return route.abort();
    return route.fulfill({ path: file });
  });
  context.on('page', p => {
    p.setDefaultTimeout(6000);
    p.on('pageerror', e => errors.push(e.message));
    p.on('dialog', async d => {
      if (d.type() !== 'confirm') errors.push(d.message());
      await d.accept();
    });
  });
  const page = await context.newPage();
  await page.goto(origin + file);
  await page.locator('#view-menu:visible, #view-setup:visible').first().waitFor();
  return page;
}

async function fits(page, selector) {
  const overflow = await page.locator(selector).evaluate(el => el.scrollWidth - el.clientWidth);
  assert.ok(overflow <= 1, selector + ' overflows by ' + overflow + 'px');
}
async function start(page, count = 3, names = ['Dawid', 'Kuba', 'Jula']) {
  if (await page.locator('#view-menu').isVisible()) await page.locator('#btn-test').tap();
  await page.locator('#playerCount').fill(String(count));
  await page.locator('#btn-begin-entry').tap();
  for (let i = 0; i < count; i++) await page.locator('#order-' + i).fill(names[i] || 'Osoba ' + i);
  await page.locator('#order-confirm').tap();
}
async function enter(page, nick) {
  await page.locator('#entry-name').fill(nick);
  await page.locator('#entry-confirm').tap();
  await page.locator('#secret-show').waitFor();
}
module.exports = { origin, engine, setup, fits, start, enter };
