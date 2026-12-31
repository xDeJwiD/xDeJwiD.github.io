'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const root = path.join(__dirname, '..');

function loadGame(file, C) {
  const html = fs.readFileSync(path.join(root, file), 'utf8');
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)]
    .map(m => fs.readFileSync(path.join(root, m[1]), 'utf8')).join('\n');
  const url = 'https://impostor.test/game/impostor/v4/' + file;
  return { html, app: (saved, options) => app(C, html, scripts, url, saved, options) };
}

function app(C, html, scripts, url, saved = null, options = {}) {
  const dom = new JSDOM(html, { url, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window, alerts = [], errors = [];
  const el = id => w.document.getElementById(id);
  let time = 0, counter = 0;
  const frames = new Map(), timers = new Map();
  w.scrollTo = () => {};
  w.matchMedia = () => ({ matches: false });
  w.alert = s => alerts.push(s);
  w.confirm = () => true;
  Object.defineProperty(w.performance, 'now', { value: () => time, configurable: true });
  w.requestAnimationFrame = cb => { const id = ++counter; frames.set(id, cb); return id; };
  w.cancelAnimationFrame = id => frames.delete(id);
  w.setTimeout = (cb, delay) => { const id = ++counter; timers.set(id, { cb, at: time + delay }); return id; };
  w.clearTimeout = id => timers.delete(id);
  w.addEventListener('error', e => { errors.push(e.error); e.preventDefault(); });
  if (saved) w.localStorage.setItem(C.STORAGE_KEY, typeof saved === 'string' ? saved : JSON.stringify(saved));
  if (options.v3) w.localStorage.setItem(C.V3_KEY, JSON.stringify(options.v3));
  if (options.legacy) w.localStorage.setItem('impostorParty_v10', JSON.stringify(options.legacy));
  if (options.noStorage) Object.defineProperty(w, 'localStorage', { get() { throw new Error('No storage'); } });
  if (options.noWrite) w.Storage.prototype.setItem = () => { throw new Error('Quota exceeded'); };
  w.eval(scripts);
  function advance(ms) {
    const target = time + ms;
    while (time < target) {
      time = Math.min(time + 16, target);
      const ready = [...frames]; frames.clear(); ready.forEach(([, cb]) => cb(time));
      for (const [id, task] of [...timers]) if (task.at <= time) { timers.delete(id); task.cb(); }
    }
  }
  function event(id, type, props = {}) {
    const e = new w.Event(type, { bubbles: true, cancelable: true });
    Object.assign(e, props); el(id).dispatchEvent(e);
  }
  function input(id, value) { el(id).value = value; event(id, 'input'); }
  function visible(id) {
    const element = el(id);
    return !!element && !element.closest('[hidden], [inert]') &&
      element.closest('.screen')?.style.display !== 'none' && !element.closest('.overlay:not(.show)');
  }
  function click(id) {
    if (id === 'btn-continue') assert.ok(visible(id) && !el(id).disabled, 'continue must be visible and enabled');
    el(id).click();
  }
  function hold(ms = 1000) {
    event('secret-show', 'pointerdown', { button: 0, isPrimary: true, pointerId: 1 });
    advance(ms);
    event('secret-show', 'pointerup');
    event('secret-show', 'click');
  }
  function start(n = 3, names = ['Dawid', 'Kuba', 'Jula', 'Ola', 'Adam']) {
    if (visible('btn-test')) click('btn-test');
    assert.ok(visible('btn-begin-entry'));
    input('playerCount', String(n));
    click('btn-begin-entry');
    for (let i = 0; i < n; i++) input(`order-${i}`, names[i] || `Osoba ${i}`);
    click('order-confirm');
  }
  function finishEntry(n = 3) {
    for (let i = 0; i < n; i++) { input('entry-name', `Nick ${i}`); click('entry-confirm'); hold(); click('secret-hide'); }
    advance(5000);
  }
  return { dom, w, el, alerts, errors, visible, click, input, event, advance, hold, start, finishEntry,
    saved: () => JSON.parse(w.localStorage.getItem(C.STORAGE_KEY)), close: () => {
      dom.window.close();
      assert.deepEqual(errors, [], 'uncaught browser errors');
    } };
}

module.exports = { loadGame };
