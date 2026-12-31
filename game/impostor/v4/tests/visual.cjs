'use strict';
// Capture the same scenes twice in one engine. No machine-specific bitmaps are committed.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { PNG } = require('pngjs');
const pixelmatch = require('pixelmatch').default;
const { setup, engine } = require('./browser-env.cjs');

const baseline = path.resolve(process.env.REFERENCE_DIR || path.join(__dirname, '../../v3'));
// V3 has a different palette. An explicit reference also checks the actual paint.
const comparePixels = Boolean(process.env.REFERENCE_DIR);
const output = path.join(__dirname, '.visual-diffs', engine);
const sizes = [[360, 640], [390, 844], [1280, 800]];

async function measureScene(checkMenuBackdrop) {
  window.scrollTo(0, 0);
  await document.fonts.ready;
  const root = document.querySelector('.overlay.show') || document;
  const images = [...document.images].filter(img => img.src);
  const urls = new Set();
  for (const el of document.querySelectorAll('body, #view-menu, .menu-logo, .entry-avatar, .secret-hero, #hero-current')) {
    if (!el.getClientRects().length) continue;
    const sources = [null, '::before', '::after'].flatMap(pseudo => {
      const css = getComputedStyle(el, pseudo);
      if (pseudo && css.content === 'none') return [];
      return [...css.backgroundImage.matchAll(/url\(["']?([^"')]+)["']?\)/g)].map(match => match[1]);
    });
    if (el.matches('.entry-avatar, .secret-hero, #hero-current') && !sources.length) {
      throw Error('Missing backdrop for ' + (el.id || el.className));
    }
    for (const url of sources) urls.add(url);
  }
  if (checkMenuBackdrop && !urls.size) throw Error('Missing party backdrop on the main menu');
  for (const url of urls) {
    const img = new Image();
    img.src = url;
    images.push(img);
  }
  await Promise.all(images.map(img => img.decode()));
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

  const controls = 'button, a, input, label, h2, .settings-title, .player-count-value, .chip, .muted, .entry-player';
  const layout = [];
  for (const el of root.querySelectorAll(controls + ', img, .menu, .card, .rowcard, .modal, .secret-hero, #hero-current, .divider')) {
    const { x, y, width, height } = el.getBoundingClientRect();
    const css = getComputedStyle(el);
    if (!width || !height || css.visibility === 'hidden' || css.opacity === '0') continue;
    layout.push({
      element: el.id || el.localName,
      box: [x, y, width, height].map(Math.round),
      radius: css.borderRadius,
      text: el.matches(controls) ? el.innerText.replace(/\s+/g, ' ').trim() : undefined
    });
  }
  return layout;
}

async function capture(t, file, width, height, root) {
  const page = await setup(t, file, width, height, { isMobile: false, hasTouch: false }, root);
  const screens = {};
  async function snapshot(scene, selector) {
    await page.locator(selector).waitFor();
    await page.mouse.move(0, 0);
    const layout = await page.evaluate(measureScene, !root && scene === 'menu');
    assert.ok(layout.length, 'Expected visible controls on ' + scene);
    const png = await page.screenshot({ fullPage: true, animations: 'disabled', caret: 'hide' });
    screens[scene] = { layout, png };
  }
  if (file === 'index.html') {
    await snapshot('menu', '#btn-test');
    await page.locator('#btn-test').click();
  }
  await snapshot('settings', '#playerCount');
  await page.locator('#playerCount').fill('3');
  await page.locator('#btn-begin-entry').click();
  await snapshot('order', '#order-0');
  for (const [i, name] of ['Dawid', 'Kuba', 'Jula'].entries()) await page.locator('#order-' + i).fill(name);
  await page.locator('#order-confirm').click();
  await snapshot('entry', '#entry-name');
  await page.locator('#entry-name').fill('Dawid');
  await page.locator('#entry-confirm').click();
  await snapshot('covered', '#secret-show');
  await page.close();
  return screens;
}

function compare(name, expected, actual) {
  const a = PNG.sync.read(expected.png), b = PNG.sync.read(actual.png);
  const { width, height } = a;
  let diff, message;
  if (width !== b.width || height !== b.height) {
    message = width + 'x' + height + ' -> ' + b.width + 'x' + b.height;
  } else if (comparePixels) {
    diff = new PNG({ width, height });
    const pixels = pixelmatch(a.data, b.data, diff.data, width, height, { threshold: 0.1 });
    const ratio = pixels / (width * height);
    if (ratio > 0.0005) message = pixels + ' pixels (' + (100 * ratio).toFixed(3) + '%)';
  }
  if (!message) {
    for (let i = 0; i < Math.max(expected.layout.length, actual.layout.length); i++) {
      const before = JSON.stringify(expected.layout[i]), after = JSON.stringify(actual.layout[i]);
      if (before === after) continue;
      message = before + ' -> ' + after;
      break;
    }
  }
  if (!message) return;
  fs.mkdirSync(output, { recursive: true });
  const base = path.join(output, name);
  fs.writeFileSync(base + '-reference.png', expected.png);
  fs.writeFileSync(base + '-actual.png', actual.png);
  if (diff) fs.writeFileSync(base + '-diff.png', PNG.sync.write(diff));
  return name + ' ' + message;
}

for (const [w, h] of sizes) for (const file of ['index.html', 'time.html']) {
  const prefix = file.replace('.html', '') + '-' + w + 'x' + h;
  test(prefix + ' matches reference screens', async t => {
    const expected = await capture(t, file, w, h, baseline);
    const actual = await capture(t, file, w, h);
    const scenes = Object.keys(expected);
    const errors = scenes.map(scene => compare(prefix + '-' + scene, expected[scene], actual[scene])).filter(Boolean);
    console.log(prefix, scenes.length + (comparePixels ? ' layout + pixel comparisons' : ' layout comparisons'), errors.length ? errors.join(', ') : 'OK');
    assert.deepEqual(errors, [], 'Visual differences in ' + output + ': ' + errors.join(', '));
  });
}
