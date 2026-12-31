'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { auditWords, readPacks } = require('./word-audit.cjs');

const item = (word, hint, category = 'Zwierzęta') => ({ word, category, hint });
const pair = [item('Kot', 'Wąsy'), item('Sowa', 'Noc')];

test('all shipped packs pass the audit before any runtime filtering', () => {
  const { errors } = auditWords(readPacks());
  assert.deepEqual(errors, []);
});

test('invalid packs and fields identify the file, entry and field to fix', () => {
  assert.ok(auditWords({}).errors.length);
  for (const demo of [null, {}, []]) assert.match(auditWords({ demo }).errors[0], /words_demo\.js/);
  for (const [field, value] of [
    ['word', undefined], ['word', ' |lampa'], ['word', 'TEST22'], ['word', 'x'.repeat(121)],
    ['category', 1], ['category', '\u200b'], ['category', 'x'.repeat(121)],
    ['hint', '   '], ['hint', '?!'], ['hint', 'dwie\nlinie'], ['hint', 'a'.repeat(161)]
  ]) {
    const bad = { ...item('Ryba', 'Woda'), [field]: value };
    const { errors } = auditWords({ demo: [bad, ...pair] });
    assert.ok(errors[0]?.includes('words_demo.js [1] ' + field), JSON.stringify(bad));
  }
  assert.ok(auditWords({ demo: [null, ...pair] }).errors.length);
});

test('the full answer cannot be embedded, spelled out or disguised by Polish spelling variants', () => {
  for (const [word, clue] of [
    ['Żółw', 'To ZOLW!'], ['Żółw', 'Ż. Ó. Ł. W.'], ['Bóbr', 'BÓBR'.normalize('NFD')],
    ['Łoś', 'ł\u200boś'], ['Hot dog', 'To HOT-DOG!'], ['Sri Lanka', 'Wyspa Srilanka']
  ]) {
    for (const field of ['hint', 'category']) {
      const bad = { ...item(word, 'Zagadka'), [field]: clue };
      const { errors } = auditWords({ demo: [bad, ...pair] });
      assert.ok(errors.some(e => e.includes(field + ' zdradza hasło')), clue);
    }
  }
});

test('word boundaries and legitimate shared hints do not trigger false alarms', () => {
  const demo = [item('Kot', 'Kotlet'), item('Las', 'Klasa'), item('Sowa', 'Noc'), item('Ćma', 'Noc')];
  const result = auditWords({ demo });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, []);
});

test('duplicates are global but each pack needs its own partners for unaware mode', () => {
  const { errors } = auditWords({ a: pair, b: [item(' KOT ', 'Miauczy', 'Domowe')] });
  assert.ok(errors.some(e => e.includes('powtórzone hasło') && e.includes('words_a.js [1]')));
  assert.ok(errors.some(e => e.includes('words_b.js') && e.includes('brak drugiego hasła')));
  const separated = auditWords({ a: [pair[0]], b: [pair[1]] });
  assert.equal(separated.errors.length, 2);
});

test('editorial warnings are non-blocking and repeated hints are grouped by category', () => {
  const demo = [
    item('Konik morski', 'Niewielki konik'), item('Pies', 'ZWIERZĘTA'),
    item('Bóbr', 'Rzeka'), item('Wydra', 'RZEKA'), item('Ryba', 'Rzeka!'),
    item('Łaska', 'Przebaczenie', 'Pojęcia'), item('Laska', 'Podpora', 'Pojęcia')
  ];
  const { errors, warnings } = auditWords({ demo });
  assert.deepEqual(errors, []);
  assert.equal(warnings.filter(w => w.includes('3 z 5')).length, 1);
  assert.ok(warnings.some(w => w.includes('część hasła')));
  assert.ok(warnings.some(w => w.includes('powtarza kategorię')));
  assert.ok(warnings.some(w => w.includes('podobna pisownia')));
});

test('category spelling variants are reported once while pairing follows the game rules', () => {
  const demo = [...pair, item('Wilk', 'Wataha', 'Zwierzeta'), item('Pies', 'Smycz', 'Zwierzeta')];
  const { categories, errors, warnings } = auditWords({ demo });
  assert.equal(categories, 2);
  assert.deepEqual(errors, []);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /pisownię kategorii/);
});
