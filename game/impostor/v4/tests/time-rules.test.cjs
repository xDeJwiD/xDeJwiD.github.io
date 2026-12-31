'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../time-core.js');

function game(timeMin, timeMax, timePrecision) {
  const state = C.emptyState();
  Object.assign(state.settings, { timeMin, timeMax, timePrecision, impostorCount: '1' });
  state.players = ['A', 'B', 'C'].map(name => ({ id: name, name, orderName: name, points: 0 }));
  return state;
}
function deal(state, roll = 0) {
  if (!state.round) return C.createRound(state, {}, '1', false, () => roll);
  while (state.round.phase !== 'playing') state = C.advanceReveal(state);
  const id = state.round.id;
  return C.settleAndDeal(state, id, true, {}, String(Number(id) + 1), () => roll);
}

test('Time accepts every centisecond, rejects gaps and includes both representable boundaries', () => {
  const s = game(0, 60, 2).settings;
  for (let i = 0; i <= 6000; i++) {
    s.timeMin = s.timeMax = i / 100;
    for (const precision of [0, 1, 2]) {
      s.timePrecision = precision;
      assert.equal(C.settingsValid(s, {}), i % (100 / 10 ** precision) === 0);
    }
  }
  for (const [low, high, precision] of [[-1, 2, 1], [1, 0, 0], [1, 61, 0], [1, 3, 1.5],
    [0.01, 0.09, 1], [NaN, 5, 1], [1, Infinity, 2], [0, 60, 3]]) {
    assert.throws(() => deal(game(low, high, precision)));
  }
  assert.equal(deal(game(.07, .29, 2)).round.word.word, '0,07 s');
  assert.equal(deal(game(.07, .29, 2), 1).round.word.word, '0,29 s');
  assert.equal(deal(game(.07, .29, 1), 1).round.word.word, '0,2 s');
  assert.throws(() => deal(game(0, 60, 2), NaN));
});

test('Time interval does not single out either endpoint when at least two targets are available', () => {
  for (const [min, max, precision] of [[0, 60, 0], [1, 30, 0], [9, 20, 0], [9.9, 10.1, 1],
    [9.99, 10, 2], [59.99, 60, 2], [9.1, 20.7, 0], [0, 60, 1]]) {
    let s = game(min, max, precision);
    const bands = new Map(), targets = new Set(), scale = 10 ** precision;
    const count = Math.floor(max * scale) - Math.ceil(min * scale) + 1;
    for (let i = 0; i < count; i++) {
      s = deal(s);
      const { word, category, hint } = s.round.word;
      const t = parseFloat(word.replace(',', '.'));
      const [a, b] = category.split('–').map(x => parseFloat(x.replace(',', '.')));
      assert.ok(min <= a && a <= t && t <= b && b <= max);
      assert.equal(hint, word.replace(/\d/g, 'X'));
      targets.add(t);
      bands.set(category, (bands.get(category) || 0) + 1);
    }
    assert.equal(targets.size, count);
    assert.ok([...bands.values()].every(n => n >= 2));
    if (max === 60 && min === 0) assert.equal(s.round.word.category, '50,00–60,00 s');
    assert.notEqual(deal(s, 1).round.word.word, s.round.word.word);
  }
});

test('Time remembers duration across precision and range edits, only clearing the exhausted subset', () => {
  let s = deal(game(3, 4, 0));
  assert.equal(s.round.word.word, '3 s');
  Object.assign(s.settings, { timeMin: 3, timeMax: 3.2, timePrecision: 1 });
  s = deal(s);
  assert.equal(s.round.word.word, '3,1 s');
  s = deal(s);
  assert.equal(s.round.word.word, '3,2 s');
  s = deal(s, 1);
  assert.equal(s.round.word.word, '3,1 s');
  Object.assign(s.settings, { timeMin: 4, timeMax: 4, timePrecision: 2 });
  s = deal(deal(s));
  assert.equal(s.round.word.word, '4,00 s');
  Object.assign(s.settings, { timeMin: 3.1, timeMax: 4, timePrecision: 2 });
  s = deal(s);
  assert.equal(s.round.word.word, '3,11 s');
  assert.deepEqual(C.validateSave(s, {}), s);
});

test('Time shows one shared target only to players and the selected clue only to impostors', () => {
  for (const [info, clue] of [['category', '10,00–15,00 s'], ['hint', 'XX,X s'], ['none', '']]) {
    let s = game(3, 15, 1);
    s.settings.impostorInfo = info;
    s = deal(s, 1);
    s.settings.impostorInfo = info === 'none' ? 'hint' : 'none';
    for (const p of s.players) {
      const expected = s.round.impostorIds.includes(p.id)
        ? { role: 'impostor', info, value: clue }
        : { role: 'player', value: '15,0 s' };
      assert.deepEqual(C.secretFor(s), expected);
      s = C.advanceReveal(s);
    }
    assert.throws(() => C.secretFor(s));
  }
});

test('Time V3 migration retains the secret and deduplicates history including old band labels', () => {
  const legacy = deal(game(0, 60, 1), 1);
  delete legacy.mode;
  legacy.version = 3;
  legacy.settings.impostorKnowsRole = true;
  legacy.round.starterId = 'B';
  legacy.round.word.category = '60,00–60,00 s';
  delete legacy.round.knowsRole;
  delete legacy.round.timeLive;
  legacy.usedWords = ['5 s|0,00–10,00 s', '5,00 s|3,00–10,00 s', '60,0 s|60,00–60,00 s'];
  const before = structuredClone(legacy);
  const migrated = C.migrateV3(legacy, {});
  assert.deepEqual(legacy, before);
  assert.equal(migrated.round.starterId, null);
  assert.equal(migrated.round.timeLive, false);
  assert.deepEqual(migrated.round.word, legacy.round.word);
  assert.deepEqual(migrated.usedWords, ['500', '6000']);
  Object.assign(migrated.settings, { timeMin: 5, timeMax: 6, timePrecision: 0 });
  assert.equal(deal(migrated).round.word.word, '6 s');
});

test('Time save validation checks the frozen secret independently of next round settings', () => {
  const s = deal(game(3, 15, 1));
  Object.assign(s.settings, { timeMin: 0, timeMax: 1, timePrecision: 2, timeLive: true });
  assert.deepEqual(C.validateSave(s, {}), s);
  for (const fields of [{ word: '3' }, { word: '03,0 s' }, { word: '3,00 s' }, { word: '3.0 s' },
    { category: '4,00–5,00 s' }, { category: '0,00–61,00 s' }, { hint: 'X,0 s' }]) {
    const bad = structuredClone(s);
    Object.assign(bad.round.word, fields);
    assert.equal(C.validateSave(bad, {}), null);
  }
  for (const attrs of [{ timePrecision: 0 }, { timeLive: 1 }, { knowsRole: false }, { starterId: 'A' }]) {
    assert.equal(C.validateSave({ ...s, round: { ...s.round, ...attrs } }, {}), null);
  }
  for (const usedWords of [['-1'], ['6001'], ['1', '1'], ['003'], ['3,0 s']]) {
    assert.equal(C.validateSave({ ...s, usedWords }, {}), null);
  }
});

function stopwatch(t) {
  const { JSDOM } = require('jsdom');
  const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const dom = new JSDOM(read('time.html'), { runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window, el = id => w.document.getElementById(id);
  t.after(() => w.close());
  const round = { phase: 'playing', timePrecision: 2, timeLive: true };
  let now = 0, pending = null, active = true;
  Object.defineProperty(w.performance, 'now', { value: () => now });
  w.requestAnimationFrame = cb => { pending = cb; return 0; };
  w.cancelAnimationFrame = () => { pending = null; };
  w.eval(read('time.js'));
  w.TimeMode.initTimer(() => active ? round : null);
  return {
    w, round, pad: el('time-pad'), text: () => el('time-value').textContent,
    setTime(ms) { now = ms; pending?.(); },
    setActive(on) { active = on; },
    hasFrame: () => pending !== null
  };
}

test('Time settings round-trip without interpreting an empty bound or missing precision as zero', t => {
  const { w } = stopwatch(t);
  const expected = { timeMin: 0, timeMax: 10.01, timePrecision: 0, timeLive: true, selectedWordSets: ['time'] };
  w.TimeMode.syncSettings(expected);
  assert.deepEqual(structuredClone(w.TimeMode.readSettings()), expected);
  w.document.getElementById('timeMin').value = '';
  assert.ok(Number.isNaN(w.TimeMode.readSettings().timeMin));
  w.document.querySelector('input[name="timePrecision"]:checked').checked = false;
  assert.ok(Number.isNaN(w.TimeMode.readSettings().timePrecision));
});

test('Stopwatch rounds ties up from fractional start instants, including very short live measurements', t => {
  const a = stopwatch(t);
  for (const [precision, start, duration, result] of [[0, 0, 500, '1 s'], [1, 1746.4, 2350, '2,4 s'],
    [1, 898.2, 1150, '1,2 s'], [2, 19.1, 1005, '1,01 s'], [2, 3.2, 5, '0,01 s'],
    [2, 0, 4.999, '0,00 s'], [2, 0, 0, '0,00 s'], [2, 0, 61000, '61,00 s']]) {
    a.round.timePrecision = precision;
    a.setTime(start);
    a.pad.click();
    a.setTime(start + duration);
    assert.equal(a.text(), result);
    a.pad.click();
    assert.equal(a.text(), result);
    assert.equal(a.hasFrame(), false);
    a.pad.click();
    assert.equal(a.text(), 'START');
  }
});

test('Stopwatch ignores hidden controls, repeated keys and pointer clicks after contact, aborts on page changes', t => {
  const a = stopwatch(t);
  const key = repeat => a.pad.dispatchEvent(new a.w.KeyboardEvent('keydown', { key: ' ', repeat }));
  a.setActive(false);
  a.pad.click();
  assert.equal(a.text(), 'START');
  a.setActive(true);
  key(false);
  key(true);
  a.pad.dispatchEvent(new a.w.MouseEvent('click', { detail: 1 }));
  assert.equal(a.hasFrame(), true);
  a.w.dispatchEvent(new a.w.Event('pagehide'));
  assert.equal(a.hasFrame(), false);
  assert.equal(a.text(), 'START');
  key(false);
  a.w.dispatchEvent(new a.w.PageTransitionEvent('pageshow', { persisted: true }));
  assert.equal(a.text(), 'START');
  key(false);
  a.setActive(false);
  a.setTime(300);
  assert.equal(a.text(), 'START');
  assert.equal(a.hasFrame(), false);
});
