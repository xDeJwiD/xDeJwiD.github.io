const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const C = require('../game-core.js');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const html = read('index.html');
const selected = [...html.matchAll(/<input\b[^>]*\bname=["']wordSet["'][^>]*>/g)]
  .map(([tag]) => tag.match(/\bvalue=["'](\w+)["']/)[1]);
const scripts = [...html.matchAll(/<script\b[^>]*\bsrc=["'](words\/words_(\w+)\.js)["']/g)];
const sets = Object.fromEntries(scripts.map(([, file, key]) => [
  key, vm.runInNewContext(read(file) + `\n;WORDS_${key.toUpperCase()}`, {}, { filename: file })
]));
const pool = C.poolFor(sets, selected);

test('every word set in the menu loads once and has alternatives within each category', () => {
  assert.equal(scripts.length, Object.keys(sets).length);
  assert.deepEqual(selected.toSorted(), Object.keys(sets).sort());
  assert.equal(pool.length, 420);
  assert.equal(pool.length, Object.values(sets).flat().length);
  for (const key of selected) {
    assert.ok(sets[key].length, key);
    const categories = Object.groupBy(sets[key], w => C.normalize(w.category));
    for (const [category, words] of Object.entries(categories)) {
      assert.ok(new Set(words.map(w => C.normalize(w.word))).size >= 2, `${key}: ${category}`);
    }
  }
});

test('a full cycle uses every visible answer once and cannot repeat the last one on restart', () => {
  const remaining = new Set(pool.map(w => C.normalize(w.word)));
  let draw = { usedWords: [], word: null };
  for (let i = 0; i < pool.length; i++) {
    draw = C.pickWord(sets, selected, draw.usedWords, draw.word, () => 0);
    assert.ok(remaining.delete(C.normalize(draw.word.word)), `Draw ${i + 1}: ${draw.word.word}`);
  }
  assert.equal(remaining.size, 0);
  // Target the last pool entry again to force a repeat if the restart guard is missing.
  const next = C.pickWord(sets, selected, draw.usedWords, draw.word, () => 0.999999);
  assert.notEqual(C.wordKey(next.word), C.wordKey(draw.word));
  assert.deepEqual(next.usedWords, [C.wordKey(next.word)]);
  const restarted = C.pickWord(sets, selected, draw.usedWords, null, () => 0.999999);
  assert.notEqual(C.wordKey(restarted.word), C.wordKey(draw.word));
});

test('adding and removing sets preserves progress until the selected pool runs out', () => {
  const packs = { a: sets.animal.slice(0, 2), b: sets.food.slice(0, 2) };
  let draw = { usedWords: [], word: null };
  function pick(...keys) {
    draw = C.pickWord(packs, keys, draw.usedWords, draw.word, () => 0);
    return draw.word.word;
  }
  assert.equal(pick('a'), packs.a[0].word);
  assert.equal(pick('b'), packs.b[0].word);
  assert.equal(pick('a'), packs.a[1].word);
  assert.equal(pick('a', 'b'), packs.b[1].word);
  assert.equal(pick('b'), packs.b[0].word);
  assert.equal(draw.usedWords.length, 3);
  assert.equal(pick('b', 'a'), packs.b[1].word);
});

test('unaware rounds skip singletons and keep the alternate available as a main word', () => {
  const [single] = sets.food;
  const packs = { default: [single, ...sets.animal.slice(0, 2)] };
  const state = C.emptyState();
  state.players = ['A', 'B', 'C'].map(name => ({ id: name, name, orderName: name, points: 0 }));
  Object.assign(state.settings, { impostorInfo: 'none', impostorKnowsRole: false });
  const first = C.createRound(state, packs, 'first', false, () => 0);
  assert.notEqual(first.round.word.category, single.category);
  assert.deepEqual(first.usedWords, [C.wordKey(first.round.word)]);
  function nextRound(previous, id) {
    const playing = previous.players.reduce(s => C.advanceReveal(s), previous);
    return C.settleAndDeal(playing, previous.round.id, true, packs, id, () => 0);
  }
  const second = nextRound(first, 'second');
  assert.equal(C.wordKey(second.round.word), C.wordKey(first.round.impostorWord));
  second.settings.impostorKnowsRole = true;
  const third = nextRound(second, 'third');
  assert.equal(C.wordKey(third.round.word), C.wordKey(single));
});

test('missing hints and hints or categories spelling out the answer are excluded', () => {
  const entry = { word: 'Żółw', category: 'Zwierzęta', hint: 'Pancerz' };
  const answer = ' ŻÓŁW '.normalize('NFD');
  const items = [null, { ...entry, hint: ' ' }, { ...entry, hint: answer }, { ...entry, category: answer }];
  assert.deepEqual(C.poolFor({ items }, ['items']), []);
});
