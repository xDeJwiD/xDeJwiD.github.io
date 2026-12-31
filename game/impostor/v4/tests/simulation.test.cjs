'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const classic = require('../game-core.js');
const time = require('../time-core.js');

// Small, disjoint pools exercise several history resets in a single session.
const pack = (category, words) => words.map(word => ({ word, category, hint: 'Wskazówka' }));
const words = {
  default: pack('Kolory', ['Błękit', 'Fiolet', 'Żółć']),
  animal: pack('Zwierzęta', ['Lis', 'Sowa', 'Bóbr'])
};
const counts = ['default', '1', '2', 'many'];

// xorshift32. Keep player actions independent of the number of draws made by the game.
function seeded(seed) {
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 2 ** 32;
  };
}

function transition(fn, state, ...args) {
  const before = JSON.stringify(state);
  try {
    return fn(state, ...args);
  } finally {
    assert.equal(JSON.stringify(state), before, `${fn.name} changed its input`);
  }
}

function rejected(fn, state, ...args) {
  const before = JSON.stringify(state);
  assert.throws(() => fn(state, ...args));
  assert.equal(JSON.stringify(state), before, `${fn.name} changed its input on failure`);
}

function resume(core, state, sets) {
  const stored = JSON.parse(JSON.stringify(state));
  const restored = transition(core.validateSave, stored, sets);
  assert.deepEqual(restored, state, `reload during ${state.round.phase} at player ${state.round.cursor}`);
  return restored;
}

function settingsFor(state, mode, n) {
  const settings = { ...state.settings, impostorCount: counts[n % 4],
    impostorInfo: ['none', 'hint', 'category'][n % 3] };
  if (mode === 'time') {
    const [timeMin, timeMax] = [[0, 3], [9.9, 10.1], [59.98, 60]][n % 3];
    return { ...settings, timeMin, timeMax, timePrecision: n % 3, timeLive: n % 2 === 0 };
  }
  return { ...settings, impostorKnowsRole: n % 2 === 0,
    selectedWordSets: [['default'], ['animal'], ['default', 'animal']][Math.floor(n / 4) % 3] };
}

function checkDeal(state, mode, settings, first, history) {
  const r = state.round;
  assert.equal(state.mode, mode);
  assert.equal(r.phase, first ? 'entry' : 'reveal');
  assert.deepEqual(r.players, state.players);
  assert.equal(r.info, settings.impostorInfo);
  const ids = new Set(r.players.map(p => p.id));
  const count = r.impostorIds.length;
  assert.equal(new Set(r.impostorIds).size, count);
  assert.ok(r.impostorIds.every(id => ids.has(id)));
  if (settings.impostorCount === 'many') assert.ok(count >= 2 && count < ids.size);
  else if (settings.impostorCount === 'default') assert.ok([1, 2, ids.size].includes(count));
  else assert.equal(count, Number(settings.impostorCount));
  if (mode === 'time') {
    assert.equal(r.starterId, null);
    assert.equal(r.timeLive, settings.timeLive);
    assert.equal(r.timePrecision, settings.timePrecision);
    const seconds = Number.parseFloat(r.word.word.replace(',', '.'));
    assert.ok(seconds >= settings.timeMin && seconds <= settings.timeMax);
    assert.equal(Number(seconds.toFixed(settings.timePrecision)), seconds);
  } else {
    assert.ok(ids.has(r.starterId));
    const pool = settings.selectedWordSets.flatMap(key => words[key]).map(w => w.word);
    assert.ok(pool.includes(r.word.word));
    if (pool.every(word => history.has(word))) pool.forEach(word => history.delete(word));
    assert.ok(!history.has(r.word.word), 'repeated a word before exhausting the selected packs');
    history.add(r.word.word);
    const aware = settings.impostorInfo !== 'none' || settings.impostorKnowsRole;
    assert.equal(r.knowsRole, aware);
    if (aware) assert.equal(r.impostorWord, null);
    else {
      assert.notEqual(r.impostorWord.word, r.word.word);
      assert.equal(r.impostorWord.category, r.word.category);
      assert.ok(pool.includes(r.impostorWord.word));
    }
  }
}

function playSession(core, mode, seed) {
  const sets = mode === 'time' ? {} : words;
  const actions = seeded(seed), draws = seeded(seed ^ 0x9e3779b9);
  const scores = new Map(), history = new Set();
  let serial = 0;
  function join(first) {
    const id = `p${++serial}`;
    scores.set(id, 0);
    return { id, orderName: `Osoba ${serial}`, name: first ? '' : `Nick ${serial}`, points: 0 };
  }
  const initial = core.emptyState();
  initial.players = Array.from({ length: 3 + seed % 10 }, () => join(true));
  initial.settings = settingsFor(initial, mode, 0);
  // Force the rare all-impostor case once per session, then use seeded draws.
  let state = transition(core.createRound, initial, sets, 'r0', true, () => 0);
  assert.equal(state.round.impostorIds.length, initial.players.length);
  let pending = initial.settings, previousId = null;
  for (let n = 0; n <= 40; n++) {
    checkDeal(state, mode, pending, n === 0, history);
    state = resume(core, state, sets);
    for (let i = 0; i < state.players.length; i++) {
      assert.equal(state.round.cursor, i);
      if (n === 0) {
        state = transition(core.recordName, state, `Nick ${i + 1}`);
        state = resume(core, state, sets);
      }
      assert.equal(typeof core.secretFor(state).value, 'string');
      state = transition(core.advanceReveal, state);
      state = resume(core, state, sets);
    }
    assert.equal(state.round.phase, 'playing');
    if (n === 40) break;

    // Shuffle seats, then add or remove people. Keep a score ledger by identity.
    const played = state.round;
    const roster = state.players.map(p => ({ ...p }));
    for (let i = roster.length - 1; i > 0; i--) {
      const j = Math.floor(actions() * (i + 1));
      [roster[i], roster[j]] = [roster[j], roster[i]];
    }
    const size = 3 + (seed + (n + 1) * 3) % 10;
    roster.splice(size);
    while (roster.length < size) roster.push(join(false));
    roster[0].name = `Zmieniony ${n}`;
    state = transition(core.replacePlayers, state, roster);
    pending = settingsFor(state, mode, n + 1);
    state = resume(core, { ...state, settings: pending }, sets);
    assert.deepEqual(state.round, played);
    if (previousId) rejected(core.settleAndDeal, state, previousId, false, sets, 'stale', draws);
    const invalid = mode === 'time' ? { timeMax: -1 } : { selectedWordSets: [] };
    const broken = { ...state, settings: { ...pending, ...invalid } };
    rejected(core.settleAndDeal, broken, played.id, true, sets, 'invalid', draws);

    const won = n === 0 ? seed % 2 === 0 : actions() < 0.5;
    for (const { id } of played.players) {
      if (played.impostorIds.includes(id) === won) scores.set(id, scores.get(id) + 1);
    }
    previousId = played.id;
    state = transition(core.settleAndDeal, state, played.id, won, sets, `r${n + 1}`, draws);
    assert.notEqual(state.round.id, previousId);
    assert.deepEqual(state.players, roster.map(p => ({ ...p, points: scores.get(p.id) })));
  }
}

for (const [mode, core] of Object.entries({ classic, time })) {
  for (const seed of [170, 389]) {
    test(`${mode} seed ${seed}: 40 settlements with roster edits, setting changes and reloads`, () => {
      playSession(core, mode, seed);
    });
  }

  test(`${mode}: role thresholds and reachability for every roster size`, () => {
    const random = seeded(0xdecafbad);
    const replay = seeded(0xdecafbad);
    for (let size = 3; size <= 12; size++) {
      for (const [roll, count] of [[0, size], [.049999, size], [.05, 2], [.129999, 2], [.13, 1], [.999999, 1]]) {
        let draws = 0;
        const roles = core.chooseImpostors(size, 'default', () => {
          assert.ok(++draws <= 100, 'unbounded retry with constant randomness');
          return roll;
        });
        assert.equal(roles.length, count);
        assert.equal(new Set(roles).size, count);
      }
      const seats = new Set(), manyCounts = new Set();
      for (let i = 0; i < 256; i++) {
        const single = core.chooseImpostors(size, '1', random);
        const many = core.chooseImpostors(size, 'many', random);
        assert.deepEqual(single, core.chooseImpostors(size, '1', replay));
        assert.deepEqual(many, core.chooseImpostors(size, 'many', replay));
        seats.add(single[0]);
        manyCounts.add(many.length);
      }
      assert.deepEqual(seats, new Set(Array.from({ length: size }, (_, i) => i)));
      assert.deepEqual(manyCounts, new Set(Array.from({ length: size - 2 }, (_, i) => i + 2)));
    }
  });
}
