'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { origin, engine, setup, fits, start, enter } = require('./browser-env.cjs');

async function buttonMetrics(button) {
  return button.evaluate(el => {
    const rect = el.getBoundingClientRect();
    const css = getComputedStyle(el);
    const shadow = css.boxShadow.match(/-?[\d.]+px/g);
    return { top: rect.top, depth: parseFloat(shadow[1]), height: rect.height, color: css.backgroundColor };
  });
}
// Include the solid 3D base, which sits outside the element's bounding box.
async function checkButtonFit(page, selector) {
  const bounds = await page.locator(selector).evaluate(el => {
    const b = el.getBoundingClientRect();
    const panel = el.closest('.menu, .modal').getBoundingClientRect();
    const depth = parseFloat(getComputedStyle(el).boxShadow.match(/-?[\d.]+px/g)[1]);
    return {
      top: b.top, bottom: innerHeight - b.bottom - depth,
      sides: Math.min(b.left, innerWidth - b.right, b.left - panel.left, panel.right - b.right),
      base: panel.bottom - b.bottom - depth
    };
  });
  assert.ok(bounds.top >= 0 && bounds.bottom >= 0 && bounds.sides >= 9 && bounds.base >= 12,
    selector + ' at ' + JSON.stringify(page.viewportSize()) + ' has margins ' + JSON.stringify(bounds));
}
async function checkPress(page, selector, travel) {
  const button = page.locator(selector);
  await button.scrollIntoViewIfNeeded();
  const up = await buttonMetrics(button);
  const box = await button.boundingBox();
  const x = box.x + box.width / 2;
  await page.mouse.move(x, up.top + 2);
  await page.mouse.down();
  await page.mouse.move(x + 1, up.top + 2);
  const down = await buttonMetrics(button);
  assert.equal(up.depth, travel + 2);
  assert.equal(down.top - up.top, travel);
  assert.equal(down.depth, 2);
  assert.equal(down.height, up.height);
  assert.equal(down.color, up.color);
  await page.mouse.up();
  if (selector === '#secret-show') assert.deepEqual(await buttonMetrics(button), up);
}
for (const file of ['index.html', 'time.html']) {
  test(file + ': buttons stay within the panel on short phones and after rotation', async t => {
    const page = await setup(t, file, 568, 320);
    if (await page.locator('#view-menu').isVisible()) {
      await checkButtonFit(page, '#btn-continue');
      await page.locator('#btn-test').tap();
    }
    await page.setViewportSize({ width: 320, height: 568 });
    await page.locator('#playerCount').fill('6');
    await page.locator('#btn-begin-entry').tap();
    await checkButtonFit(page, '#order-back');
    await page.locator('#order-5').scrollIntoViewIfNeeded();
    await checkButtonFit(page, '#order-back');
    await page.locator('#order-back').tap();
    await start(page);
    for (const name of ['Dawid', 'Kuba', 'Jula']) {
      await enter(page, name);
      await checkButtonFit(page, '#secret-show');
      await reveal(page);
      await checkButtonFit(page, '#secret-hide');
      await handoff(page);
    }
    await page.locator('#view-lobby').waitFor();
    for (const [width, height] of [[320, 568], [568, 320], [844, 390], [390, 844], [360, 640]]) {
      await page.setViewportSize({ width, height });
      await fits(page, 'html');
      await checkButtonFit(page, '#btn-manage');
      if (file === 'time.html') {
        await checkButtonFit(page, '#time-pad');
        const stats = page.locator('#view-lobby summary');
        await stats.tap();
        await checkButtonFit(page, '#time-pad');
        await checkButtonFit(page, '#btn-manage');
        await stats.tap();
      }
    }
    await page.locator('#btn-manage').tap();
    await checkButtonFit(page, '#manage-save');
    await checkButtonFit(page, '#manage-cancel');
    await page.locator('#manage-cancel').tap();
    await page.locator('#btn-new-round').tap();
    await checkButtonFit(page, '#res-cancel');
  });

  test(file + ': 3D press keeps the bottom edge fixed and holds from the top edge', async t => {
    const page = await setup(t, file, 390, 844);
    await start(page);
    await enter(page, 'Ola');
    await checkPress(page, '#secret-show', 8);
    const reveal = page.locator('#secret-show');
    await reveal.focus();
    const up = await buttonMetrics(reveal);
    await page.keyboard.down('Space');
    const down = await buttonMetrics(reveal);
    assert.equal(down.top - up.top, 8);
    assert.equal(down.depth, 2);
    await page.keyboard.up('Space');
    assert.deepEqual(await buttonMetrics(reveal), up);
    await reveal.click({ position: { x: 25, y: 2 }, delay: 1100 });
    await page.locator('#secret-hide').waitFor();
    await checkPress(page, '#secret-hide', 4);
    await page.locator('#entry-confirm').waitFor();
    assert.equal(await page.locator('#entry-person').innerText(), 'Kuba');
  });
}

// Playwright's cross-browser tap has no separate touch-down and touch-up events.
// Chromium can also emulate a finger that stays down while the face is moving.
if (engine === 'chromium') for (const file of ['index.html', 'time.html']) {
  test(file + ': held touch at the edge, cancellation and release over the handoff', async t => {
    const page = await setup(t, file, 390, 844);
    await start(page);
    await enter(page, 'Ola');
    const button = page.locator('#secret-show');
    await button.scrollIntoViewIfNeeded();
    const up = await buttonMetrics(button), box = await button.boundingBox();
    const cdp = await page.context().newCDPSession(page);
    const finger = { x: box.x + box.width / 2, y: up.top + 2, id: 1 };
    const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    await touch('touchStart', finger);
    assert.deepEqual(await buttonMetrics(button), { ...up, top: up.top + 8, depth: 2 });
    await touch('touchCancel');
    assert.deepEqual(await buttonMetrics(button), up);
    await touch('touchStart', finger);
    await touch('touchMove', { ...finger, x: finger.x + 2 });
    await page.locator('#secret-hide').waitFor({ timeout: 2200 });
    await touch('touchEnd');
    assert.ok(await page.locator('#secret-content').isVisible());
    assert.equal(await page.locator('#secret-player').innerText(), 'Ola');
    await handoff(page);
    assert.equal(await page.locator('#entry-person').innerText(), 'Kuba');
  });
}

async function reveal(page) {
  const button = page.locator('#secret-show');
  await button.scrollIntoViewIfNeeded();
  await button.click({ delay: 1050 });
  await page.locator('#secret-hide').waitFor();
  assert.ok(await page.locator('#secret-content').isVisible());
  await fits(page, '#overlay-secret');
}
async function handoff(page) {
  await page.locator('#secret-hide').tap();
  assert.equal(await page.locator('#secret-value').textContent(), '');
  assert.equal(await page.locator('#secret-category').textContent(), '');
}
async function resume(page) {
  await page.reload();
  const button = page.locator('#btn-continue');
  assert.ok(await button.isVisible() && await button.isEnabled(), 'continue must be reachable after refresh');
  await button.tap();
}

for (const file of ['index.html', 'time.html']) {
  test(file + ': party backdrop and all six avatars load across screens and on resume', async t => {
    const page = await setup(t, file, 390, 844);
    const names = ['Dawid', 'Kuba', 'Jula', 'Adrian', 'Wanessa', 'Ola'];
    const urls = ['daw', 'kub', 'jul', 'adi', 'wan', 'nikt'].map(id => origin + 'avatars/normal/av_' + id + '.png');
    const backdrop = origin + 'avatars/party-night.webp';

    async function checkList(selector) {
      const actual = await page.locator(selector).evaluateAll(async images => Promise.all(images.map(async img => {
        await img.decode();
        return [img.currentSrc, getComputedStyle(img).backgroundImage];
      })));
      assert.deepEqual(actual.map(([src]) => src), urls);
      for (const [, background] of actual) assert.ok(background.includes(backdrop), selector);
    }

    await start(page, names.length, names);
    await checkList('.entry-avatar');
    for (let i = 0; i < names.length; i++) {
      await enter(page, names[i]);
      if (i === 1) await resume(page);
      const portrait = page.locator('#hero-current');
      assert.ok((await portrait.evaluate(el => getComputedStyle(el).backgroundImage)).includes(urls[i]));
      assert.ok((await page.locator('.secret-hero').evaluate(el => getComputedStyle(el).backgroundImage)).includes(backdrop));
      await reveal(page);
      if (i === 0) {
        const next = page.locator('#hero-next.enter');
        await next.waitFor();
        assert.ok((await next.evaluate(el => getComputedStyle(el).backgroundImage)).includes(urls[1]));
      }
      await handoff(page);
    }
    await page.locator('#view-lobby').waitFor();
    if (file === 'index.html') await checkList('.start-avatar');
    else await page.locator('#view-lobby summary').tap();
    await checkList('.stat-ava');
    await page.locator('#btn-manage').tap();
    await checkList('.manage-avatar');
  });
}

for (const [file, key] of [['index.html', 'impostorParty_v4'], ['time.html', 'timeImpostor_v4']]) {
  test(file + ': a corrupted primary recovers the same deal with the secret hidden', async t => {
    const page = await setup(t, file, 390, 844);
    await start(page);
    await enter(page, 'Ola');
    await reveal(page);
    const secret = await page.locator('#secret-content').innerText();
    const saved = await page.evaluate(key => {
      const current = localStorage.getItem(key);
      localStorage.setItem(key, '{');
      return current;
    }, key);
    assert.ok(saved);
    await resume(page);
    assert.match(await page.locator('#storage-notice').innerText(), /Odzyskano/);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), key), saved);
    assert.equal(await page.locator('#secret-player').innerText(), 'Ola');
    assert.equal(await page.locator('#secret-value').textContent(), '');
    assert.equal(await page.locator('#secret-content').isVisible(), false);
    await reveal(page);
    assert.equal(await page.locator('#secret-content').innerText(), secret);
  });
}

for (const file of ['index.html', 'time.html']) {
  test(file + ': touch, short/long hold, mid-deal reload, scoring and next round', async t => {
    const isTime = file === 'time.html';
    const page = await setup(t, file, ...(isTime ? [390, 844] : [360, 640]));
    await fits(page, 'html');
    await start(page);
    for (let i = 0; i < 3; i++) {
      await enter(page, 'Nick ' + i);
      if (i === 0) {
        await page.locator('#secret-show').tap();
        assert.equal(await page.locator('#secret-content').isVisible(), false);
      }
      await reveal(page);
      if (i === 1) {
        const previous = await page.locator('#secret-content').innerText();
        await resume(page);
        assert.equal(await page.locator('#secret-content').isVisible(), false);
        assert.equal(await page.locator('#secret-player').innerText(), 'Nick 1');
        await reveal(page);
        assert.equal(await page.locator('#secret-content').innerText(), previous);
      }
      await handoff(page);
    }
    await page.locator('#view-lobby').waitFor();
    if (isTime) {
      const pad = page.locator('#time-pad'), text = page.locator('#time-value');
      await pad.tap();
      assert.equal(await text.innerText(), 'STOP');
      await pad.tap();
      assert.match(await text.innerText(), /^\d+,\d s$/);
      await pad.tap();
      assert.equal(await text.innerText(), 'START');
    } else assert.match(await page.locator('#starter-name').innerText(), /^Nick \d$/);
    await page.locator('#btn-manage').tap();
    await page.locator('[data-down="0"]').tap();
    await page.locator('#manage-save').tap();
    await page.locator('#btn-new-round').tap();
    await page.locator('#res-yes').tap();
    await resume(page);
    assert.equal(await page.locator('#secret-player').innerText(), 'Nick 1');
    assert.equal(await page.locator('#secret-content').isVisible(), false);
    for (let i = 0; i < 3; i++) {
      await reveal(page);
      await handoff(page);
    }
    await page.locator('#view-lobby').waitFor();
    const points = await page.locator('#stats-body tr td:last-child').allTextContents();
    assert.equal(points.length, 3);
    assert.ok(points.includes('1') && points.every(p => p === '0' || p === '1'));
  });
}

test('small phone: 12 players, long names and landscape handoff', async t => {
  const page = await setup(t, 'index.html', 320, 568);
  await start(page, 12);
  await enter(page, 'W'.repeat(40));
  await fits(page, '#overlay-secret');
  await checkButtonFit(page, '#secret-show');
  await page.setViewportSize({ width: 568, height: 320 });
  await checkButtonFit(page, '#secret-show');
  await reveal(page);
  await checkButtonFit(page, '#secret-hide');
  await handoff(page);
  await page.setViewportSize({ width: 320, height: 568 });
  await fits(page, 'html');
  await fits(page, '#view-entry');
  for (let i = 1; i < 12; i++) {
    await enter(page, String(i).padEnd(40, 'W'));
    await reveal(page);
    await handoff(page);
  }
  await page.locator('#view-lobby').waitFor();
  await fits(page, 'html');
  await checkButtonFit(page, '#btn-manage');
  await page.setViewportSize({ width: 568, height: 320 });
  await checkButtonFit(page, '#btn-manage');
  await page.locator('#stats-body tr').last().scrollIntoViewIfNeeded();
  await checkButtonFit(page, '#btn-manage');
  await page.setViewportSize({ width: 320, height: 568 });
  await page.locator('#btn-manage').tap();
  await fits(page, 'html');
  await fits(page, '#manage-list');
  assert.ok((await page.locator('[data-name="11"]').boundingBox()).width >= 100);
  await page.locator('[data-name="11"]').scrollIntoViewIfNeeded();
  await checkButtonFit(page, '#manage-cancel');
  await page.locator('#manage-cancel').tap();
  await page.locator('#btn-new-round').tap();
  await page.locator('#res-no').tap();
  await fits(page, '#overlay-secret');
});

test('second tab takes over a handoff without exposing the secret in the first', async t => {
  const page = await setup(t, 'index.html', 390, 844);
  await start(page);
  await enter(page, 'Nick 0');
  await reveal(page);
  const other = await page.context().newPage();
  await other.goto(origin + 'index.html');
  await other.locator('#btn-continue').tap();
  await reveal(other);
  await handoff(other);
  await page.locator('#btn-continue').waitFor();
  assert.equal(await page.locator('#secret-value').textContent(), '');
  await page.locator('#btn-continue').tap();
  assert.equal(await page.locator('#entry-person').innerText(), 'Kuba');
});

test('desktop: keyboard hold, starter animation and private team review', async t => {
  const page = await setup(t, 'index.html', 1280, 800, { reducedMotion: 'no-preference', isMobile: false });
  await page.locator('#btn-test').click();
  await page.locator('label[for="count-2"]').click();
  await page.locator('label[for="info-none"]').click();
  await page.locator('#impostor-knows-role').uncheck();
  await start(page, 4);
  const secrets = [];
  for (let i = 0; i < 4; i++) {
    await enter(page, 'Osoba ' + i);
    await page.locator('#secret-show').focus();
    await page.keyboard.down('Space');
    try { await page.locator('#secret-hide').waitFor({ timeout: 2200 }); }
    finally { await page.keyboard.up('Space'); }
    assert.equal(await page.locator('#secret-imp-hint').textContent(), '');
    secrets.push(await page.locator('#secret-value').innerText());
    await handoff(page);
  }
  assert.equal(new Set(secrets).size, 2);
  assert.equal(secrets.filter(word => word === secrets[0]).length, 2);
  await page.locator('#view-start').waitFor();
  await page.locator('#btn-new-round').click({ timeout: 7000 });
  assert.equal(await page.locator('#round-roles').textContent(), '');
  await page.locator('#review-toggle').click();
  const summary = await page.locator('#round-roles').innerText();
  assert.ok(secrets.every(word => summary.includes(word)));
  await page.locator('#res-cancel').click();
  assert.equal(await page.locator('#round-roles').textContent(), '');
});

async function switchMode(page, file) {
  await page.reload();
  await page.locator('a[href="' + file + '"]').tap();
  await page.waitForURL(origin + file);
}

test('both modes preserve their own game when switching and reloading the same tab', async t => {
  const page = await setup(t, 'index.html', 360, 640);
  await start(page);
  await enter(page, 'Słowa');
  await switchMode(page, 'time.html');
  await start(page);
  await enter(page, 'Czas');
  await switchMode(page, 'index.html');
  await page.locator('#btn-continue').tap();
  assert.equal(await page.locator('#secret-player').innerText(), 'Słowa');
  await switchMode(page, 'time.html');
  await page.locator('#btn-continue').tap();
  assert.equal(await page.locator('#secret-player').innerText(), 'Czas');
});
