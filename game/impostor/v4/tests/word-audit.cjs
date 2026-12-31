'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { normalize } = require('../game-core.js');

// Inspect the raw entries before poolFor can filter them out or merge duplicates.
function readPacks() {
  const dir = path.join(__dirname, '../words');
  const packs = Object.create(null);
  for (const file of fs.readdirSync(dir).sort()) {
    const key = /^words_(\w+)\.js$/.exec(file)?.[1];
    if (!key) continue;
    const code = fs.readFileSync(path.join(dir, file), 'utf8');
    packs[key] = vm.runInNewContext(code + '\n;WORDS_' + key.toUpperCase(), {}, { filename: file });
  }
  return packs;
}

// Ł does not decompose under NFKD. Keep token boundaries so "kot" does not match "kotlet".
const tokens = text => text.normalize('NFKD').toLowerCase().replace(/ł/g, 'l')
  .replace(/[\p{M}\p{Cf}]/gu, '').match(/[\p{L}\p{N}]+/gu) || [];
const spelling = text => tokens(text).join('');

function reveals(answer, words) {
  for (let i = 0; i < words.length; i++) {
    let joined = '';
    for (let j = i; j < words.length && joined.length < answer.length; j++) {
      joined += words[j];
      if (joined === answer) return true;
      if (!answer.startsWith(joined)) break;
    }
  }
  return false;
}

const limits = { word: 120, category: 120, hint: 160 };
function auditWords(packs) {
  const errors = [], warnings = [];
  const answers = new Map(), spellings = new Map();
  const categories = new Set(), labels = new Map();
  const sets = Object.keys(packs).length;
  let entries = 0;
  if (!sets) errors.push('Brak zestawów haseł.');

  for (const [key, pack] of Object.entries(packs)) {
    const file = 'words_' + key + '.js';
    if (!Array.isArray(pack) || !pack.length) {
      errors.push(file + ' — oczekiwano niepustej tablicy.');
      continue;
    }
    const groups = new Map();
    for (const [i, entry] of pack.entries()) {
      entries++;
      const location = file + ' [' + (i + 1) + ']';
      let valid = true;
      for (const [field, max] of Object.entries(limits)) {
        const value = entry?.[field];
        const at = location + ' ' + field;
        if (typeof value !== 'string' || value.length > max || !spelling(value)) {
          errors.push(at + ' — wymagany tekst zawierający litery lub cyfry, do ' + max + ' znaków.');
          valid = false;
        } else if (/[\p{Cc}\p{Cf}\uFFFD]/u.test(value) || (field !== 'hint' && value.includes('|'))) {
          errors.push(at + ' — znak sterujący, uszkodzony lub zarezerwowany.');
        } else if (/^(test\d+|todo|tbd)$/i.test(value.trim())) {
          errors.push(at + ' — pozostał tekst testowy „' + value + '”.');
        } else if (value !== value.trim().replace(/\s+/gu, ' ')) {
          warnings.push(at + ' — sprawdź odstępy.');
        }
      }
      if (!valid) continue;
      const { word, category, hint } = entry;
      const at = location + ' „' + word + '”';
      const name = normalize(word).replace(/\s+/gu, ' ');
      const answer = spelling(word);
      if (answers.has(name)) {
        errors.push(at + ' — powtórzone hasło z ' + answers.get(name));
      } else if (spellings.has(answer)) {
        warnings.push(at + ' — podobna pisownia do ' + spellings.get(answer));
      }
      answers.set(name, at);
      spellings.set(answer, at);
      for (const field of ['hint', 'category']) {
        const parts = tokens(entry[field]);
        if (reveals(answer, parts)) {
          errors.push(at + ' — ' + field + ' zdradza hasło „' + entry[field] + '”.');
        } else if (field === 'hint' && tokens(word).some(t => t.length >= 4 && parts.includes(t))) {
          warnings.push(at + ' — podpowiedź „' + hint + '” powtarza część hasła.');
        }
      }
      if (spelling(category) === spelling(hint)) {
        warnings.push(at + ' — podpowiedź powtarza kategorię „' + category + '”.');
      }

      // The game pairs words by the original category, including Polish diacritics.
      const group = normalize(category);
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(entry);
      if (!categories.has(group)) {
        categories.add(group);
        const other = labels.get(spelling(category));
        if (other) warnings.push(at + ' — sprawdź pisownię kategorii „' + category + '” i „' + other + '”.');
        else labels.set(spelling(category), category);
      }
    }

    for (const group of groups.values()) {
      const at = file + ' „' + group[0].category + '”';
      if (new Set(group.map(w => normalize(w.word))).size < 2) {
        errors.push(at + ' — brak drugiego hasła dla nieświadomego impostora.');
      }
      // A shared hint may be intentional. Report only substantial clusters, once each.
      for (const same of Object.values(Object.groupBy(group, w => spelling(w.hint)))) {
        if (same.length >= 3 && same.length * 10 >= group.length) {
          warnings.push(at + ' — podpowiedź „' + same[0].hint + '” występuje w ' +
            same.length + ' z ' + group.length + ' wpisów.');
        }
      }
    }
  }
  return { sets, entries, categories: categories.size, errors, warnings };
}

if (require.main === module) {
  const result = auditWords(readPacks());
  for (const message of result.errors) console.error('BŁĄD', message);
  for (const message of result.warnings) console.warn('UWAGA', message);
  console.log('Zestawy', result.sets, '| Wpisy', result.entries, '| Kategorie', result.categories,
    '| Błędy', result.errors.length, '| Uwagi', result.warnings.length);
  if (result.errors.length) process.exitCode = 1;
}

module.exports = { auditWords, readPacks };
