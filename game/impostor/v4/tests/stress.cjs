'use strict';
// Long-running, reproducible checks. Run explicitly with node tests/stress.cjs.
const assert = require('node:assert/strict');
const classic = require('../game-core.js');
const time = require('../time-core.js');

const sessions = 1000, rounds = 100;
const seats = ['A', 'B', 'C', 'D', 'E'];
const words = ['Kot', 'Lis', 'Sowa', 'Bóbr', 'Żubr'];
const sets = { default: words.map(word => ({ word, category: 'Zwierzęta', hint: 'Fauna' })) };
const times = ['9,8 s', '9,9 s', '10,0 s', '10,1 s', '10,2 s'];
const zeros = n => Array(n).fill(0);

function seeded(seed) {
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 2 ** 32;
  };
}

// A broad regression guard, not a proof of randomness. Seeds and sample sizes are fixed.
function statistics() {
  let peak = 0;
  function check(label, actual, n, probability) {
    const expected = n * probability;
    const sigma = Math.sqrt(expected * (1 - probability));
    const z = Math.abs(actual - expected) / sigma;
    assert.ok(z <= 6, `${label}: observed ${actual}/${n}, expected ${expected}, z=${z}`);
    peak = Math.max(peak, z);
  }
  function uniform(label, counts) {
    const total = counts.reduce((a, b) => a + b, 0);
    counts.forEach((value, i) => check(`${label}[${i}]`, value, total, 1 / counts.length));
  }
  return { check, uniform, maxZ: () => peak.toFixed(2) };
}

function handOff(core, state, ids, first, aware) {
  const r = state.round;
  assert.equal(r.phase, first ? 'entry' : 'reveal');
  assert.equal(r.knowsRole, aware);
  if (!aware) assert.ok(words.includes(r.impostorWord.word) && r.impostorWord.word !== r.word.word);
  const clue = r.info === 'none' ? '' : r.word[r.info];
  for (const id of ids) {
    assert.equal(state.round.players[state.round.cursor].id, id);
    if (first) state = core.recordName(state, 'Nick ' + id);
    const secret = core.secretFor(state), impostor = r.impostorIds.includes(id);
    assert.equal(secret.role, impostor && aware ? 'impostor' : 'player');
    assert.equal(secret.value, !impostor ? r.word.word : aware ? clue : r.impostorWord.word);
    state = core.advanceReveal(state);
  }
  assert.equal(state.round.phase, 'playing');
  return state;
}

// Each short game starts from an empty state and its own reproducible RNG stream.
// No history, points, player data or RNG position carry over from another game.
function freshGames(core, seed) {
  const isTime = core === time, packs = isTime ? {} : sets;
  const perSize = 10000, modes = ['default', '1', '2', 'many'];
  const ranges = [
    [8, 12, ['8 s', '9 s', '10 s', '11 s', '12 s']],
    [9.8, 10.2, times],
    [9.98, 10.02, ['9,98 s', '9,99 s', '10,00 s', '10,01 s', '10,02 s']]
  ];
  const openings = zeros(5), stat = statistics();
  let games = 0, handoffs = 0, wins = 0;
  for (let size = 3; size <= 12; size++) {
    const ids = Array.from({ length: size }, (_, i) => 'p' + i);
    for (let trial = 0; trial < perSize; trial++) {
      const draw = seeded(Math.imul(seed ^ games, 0x9e3779b9));
      const mode = modes[trial % 4], won = trial % 8 < 4;
      const knowledge = Math.floor(trial / 8) % 4, aware = isTime || knowledge !== 3;
      const precision = trial % 3, [timeMin, timeMax, ticks] = ranges[precision];
      let s = core.emptyState();
      assert.equal(s.round, null);
      assert.equal(s.usedWords.length, 0);
      s.players = ids.map(id => ({ id, orderName: 'Seat ' + id, name: '', points: 0 }));
      s.settings.impostorCount = mode;
      s.settings.impostorInfo = ['none', 'category', 'hint', 'none'][knowledge];
      if (isTime) Object.assign(s.settings, { timeMin, timeMax, timePrecision: precision, timeLive: trial % 2 === 0 });
      else s.settings.impostorKnowsRole = aware;
      s = core.createRound(s, packs, 'first', true, draw);
      const r = s.round, impostors = new Set(r.impostorIds);
      assert.equal(r.info, s.settings.impostorInfo);
      assert.equal(impostors.size, r.impostorIds.length);
      for (const id of impostors) assert.ok(ids.includes(id));
      if (mode === 'default') assert.ok([1, 2, size].includes(impostors.size));
      else if (mode === 'many') assert.ok(impostors.size >= 2 && impostors.size < size);
      else assert.equal(impostors.size, Number(mode));
      assert.ok(isTime ? r.starterId === null : ids.includes(r.starterId));
      // Each time range contains exactly five ticks centred on 10 seconds.
      const index = (isTime ? ticks : words).indexOf(r.word.word);
      assert.ok(index >= 0);
      openings[index]++;

      s = handOff(core, s, ids, true, aware);
      const next = core.settleAndDeal(s, r.id, won, packs, 'second', draw);
      assert.equal(next.round.phase, 'reveal');
      assert.equal(next.round.cursor, 0);
      assert.notEqual(next.round.word.word, r.word.word);
      assert.equal(next.players.length, size);
      for (let i = 0; i < size; i++) {
        assert.equal(s.players[i].points, 0);
        assert.equal(next.players[i].id, ids[i]);
        assert.equal(next.players[i].name, 'Nick ' + ids[i]);
        assert.equal(next.players[i].points, Number(impostors.has(ids[i]) === won));
      }
      assert.ok(core.validateSave(next, packs));
      games++;
      handoffs += size;
      if (won) wins++;
    }
  }
  assert.equal(games, 100000);
  assert.equal(wins, games / 2);
  assert.equal(handoffs, 750000);
  stat.uniform('fresh game target', openings);
  console.log(`${isTime ? 'time' : 'classic'}: ${games} fresh games, ${handoffs} handoffs, openings=${openings}, max |z|=${stat.maxZ()}`);
}

function simulate(core, seed) {
  const isTime = core === time;
  const targets = isTime ? times : words, packs = isTime ? {} : sets;
  const draw = seeded(seed), outcome = seeded(seed ^ 0x9e3779b9);
  const stat = statistics(), counts = zeros(seats.length + 1);
  const starters = zeros(seats.length), singles = zeros(seats.length), pairs = new Map();
  const startsBySingle = seats.map(() => zeros(seats.length));
  const ranks = Array.from({ length: targets.length + 1 }, (_, n) => zeros(n));
  const frequencies = zeros(targets.length);
  let repeatStarter = 0, settled = 0;

  for (let session = 0; session < sessions; session++) {
    let s = core.emptyState();
    s.players = seats.map(id => ({ id, orderName: id, name: '', points: 0 }));
    s.settings.impostorInfo = ['none', 'category', 'hint', 'none'][session % 4];
    if (isTime) Object.assign(s.settings, { timeMin: 9.8, timeMax: 10.2, timePrecision: 1 });
    else s.settings.impostorKnowsRole = session % 4 !== 3;
    const scores = new Map(seats.map(id => [id, 0]));
    const used = new Set();
    let previous, lastStarter;
    s = core.createRound(s, packs, '0', true, draw);

    for (let i = 0; i < rounds; i++) {
      const r = s.round, impostors = new Set(r.impostorIds);
      assert.equal(r.id, String(i));
      assert.equal(impostors.size, r.impostorIds.length);
      assert.ok([1, 2, seats.length].includes(impostors.size));
      for (const id of impostors) assert.ok(seats.includes(id));
      counts[impostors.size]++;
      const solo = seats.indexOf(r.impostorIds[0]);
      if (impostors.size === 1) singles[solo]++;
      if (impostors.size === 2) {
        const key = [...impostors].sort().join('');
        pairs.set(key, (pairs.get(key) || 0) + 1);
      }
      if (isTime) assert.equal(r.starterId, null);
      else {
        const start = seats.indexOf(r.starterId);
        assert.ok(start >= 0);
        starters[start]++;
        if (start === lastStarter) repeatStarter++;
        if (impostors.size === 1) startsBySingle[solo][start]++;
        lastStarter = start;
      }

      // Full cycles always have equal totals. Test the rank among eligible choices
      // as well, so an implementation which simply cycles in order cannot pass.
      if (used.size === targets.length) used.clear();
      const pool = targets.filter(t => t !== previous && !used.has(t));
      const target = r.word.word, rank = pool.indexOf(target);
      assert.ok(rank >= 0, `Invalid or repeated target at ${session}/${i}: ${target}`);
      ranks[pool.length][rank]++;
      frequencies[targets.indexOf(target)]++;
      used.add(target);
      previous = target;
      s = handOff(core, s, seats, i === 0, isTime || session % 4 !== 3);
      if (i % 25 === 0) {
        const resumed = core.validateSave(JSON.parse(JSON.stringify(s)), packs);
        assert.deepEqual(resumed, s);
        s = resumed;
      }
      const won = outcome() < .5;
      for (const id of seats) if (impostors.has(id) === won) scores.set(id, scores.get(id) + 1);
      s = core.settleAndDeal(s, r.id, won, packs, String(i + 1), draw);
      assert.equal(s.round.phase, 'reveal');
      assert.equal(s.round.cursor, 0);
      assert.equal(s.players.length, seats.length);
      for (const player of s.players) assert.equal(player.points, scores.get(player.id));
      settled++;
    }
  }

  assert.equal(settled, sessions * rounds);
  for (const [k, p] of [[1, .87], [2, .08], [seats.length, .05]]) stat.check('role count ' + k, counts[k], settled, p);
  stat.uniform('single impostor', singles);
  assert.equal(pairs.size, seats.length * (seats.length - 1) / 2);
  stat.uniform('pair of impostors', [...pairs.values()]);
  if (!isTime) {
    stat.uniform('starter', starters);
    startsBySingle.forEach((row, i) => stat.uniform('starter given impostor ' + seats[i], row));
    stat.check('consecutive starts', repeatStarter, settled - sessions, 1 / seats.length);
  }
  for (let size = 2; size <= targets.length; size++) stat.uniform('rank in pool of ' + size, ranks[size]);
  assert.ok(frequencies.every(n => n === settled / targets.length));
  const starts = isTime ? '' : `, starters=${starters}`;
  console.log(`${isTime ? 'time' : 'classic'}: ${settled} settled, 1/2/all=${counts[1]}/${counts[2]}/${counts[seats.length]}, solo=${singles}${starts}, opening targets=${ranks[targets.length]}, max |z|=${stat.maxZ()}`);
}

function roleModes() {
  const draw = seeded(0x43c18d29), stat = statistics(), samples = 10000;
  let total = 0;
  for (let n = 3; n <= 12; n++) for (const mode of ['1', '2', 'many']) {
    const seats = zeros(n), counts = zeros(n - 2);
    for (let i = 0; i < samples; i++) {
      const roles = classic.chooseImpostors(n, mode, draw);
      assert.equal(new Set(roles).size, roles.length);
      if (mode === 'many') {
        assert.ok(roles.length >= 2 && roles.length < n);
        counts[roles.length - 2]++;
      } else assert.equal(roles.length, Number(mode));
      for (const seat of roles) {
        assert.ok(Number.isInteger(seat) && seat >= 0 && seat < n);
        seats[seat]++;
      }
      total++;
    }
    // In 2+ the count is uniform on [2, n - 1], with mean (n + 1) / 2.
    const average = mode === 'many' ? (n + 1) / 2 : Number(mode);
    seats.forEach((hits, i) => stat.check(`${n}/${mode}/seat${i}`, hits, samples, average / n));
    if (mode === 'many' && counts.length > 1) stat.uniform('2+ count for ' + n, counts);
  }
  console.log(`shared roles: ${total} extra draws for 3–12 players in 1/2/2+, max |z|=${stat.maxZ()}`);
}

freshGames(classic, 0x32d4f135);
freshGames(time, 0x79a731c5);
simulate(classic, 0x13268ac1);
simulate(time, 0x2d0b1ece);
roleModes();
