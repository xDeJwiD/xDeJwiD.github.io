/* Shared, deterministic game rules. No browser APIs, timers or persistent writes. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ImpostorCore = api;
})(globalThis, function () {
  'use strict';
  const VERSION = 4;
  const clone = value => JSON.parse(JSON.stringify(value));
  const normalize = value => String(value).normalize('NFC').trim().toLowerCase();
  const validText = (v, max = 80) => typeof v === 'string' && v.length <= max &&
    v.replace(/[\s\u200b\u200c\u200d\u2060\ufeff]/gu, '').length > 0;
  const nameKey = name => normalize(name).replace(/\s+/g, ' ').replace(/[\u200b\u2060\ufeff]/gu, '');
  const validInfo = info => ['none', 'category', 'hint'].includes(info);
  const optionalBool = v => v === undefined || typeof v === 'boolean';
  const validWord = w => w && validText(w.word, 120) && validText(w.category, 120) &&
    validText(w.hint, 160) && normalize(w.word) !== normalize(w.hint) && normalize(w.word) !== normalize(w.category);
  const wordKey = w => normalize(w.word) + '|' + normalize(w.category);

  function playersValid(players, allowEmpty = false) {
    if (!Array.isArray(players) || players.length < 3 || players.length > 12) return false;
    const ids = new Set(), names = new Set(), orderNames = new Set();
    for (const p of players) {
      if (!p || !validText(p.id) || ids.has(p.id) || !validText(p.orderName, 40) ||
          (!(allowEmpty && p.name === '') && !validText(p.name, 40)) ||
          !Number.isSafeInteger(p.points) || p.points < 0 || p.points >= Number.MAX_SAFE_INTEGER) return false;
      const order = nameKey(p.orderName), name = nameKey(p.name);
      if (orderNames.has(order) || (name && names.has(name))) return false;
      ids.add(p.id);
      orderNames.add(order);
      if (name) names.add(name);
    }
    return true;
  }

  function sample(random) {
    const value = random();
    if (!(value >= 0 && value <= 1) || !Number.isFinite(value)) throw new Error('Błąd losowania.');
    return value;
  }
  function randomIndex(n, random) {
    return Math.min(n - 1, Math.floor(sample(random) * n));
  }

  function chooseImpostors(total, mode, random = Math.random) {
    if (!Number.isInteger(total) || total < 3 || total > 12) throw new Error('Potrzeba od 3 do 12 graczy.');
    let count;
    if (mode === '1') count = 1;
    else if (mode === '2') count = 2;
    else if (mode === 'many') count = 2 + randomIndex(total - 2, random);
    else if (mode === 'default') {
      const roll = sample(random);
      count = roll < .05 ? total : roll < .13 ? 2 : 1;
    } else throw new Error('Nieprawidłowy tryb impostorów.');
    // Fisher-Yates: no retries, even when the source always returns the same value.
    const indices = Array.from({ length: total }, (_, i) => i);
    for (let i = total - 1; i > 0; i--) {
      const j = randomIndex(i + 1, random);
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    return indices.slice(0, count);
  }

  function poolFor(sets, selected) {
    const unique = new Map();
    for (const key of selected) {
      if (typeof key !== 'string' || !Object.hasOwn(sets, key) || !Array.isArray(sets[key])) continue;
      for (const w of sets[key]) if (validWord(w)) unique.set(wordKey(w), { ...w });
    }
    return [...unique.values()];
  }

  function draw(pool, history, previousWord, random) {
    if (!pool.length) throw new Error('Wybierz przynajmniej jeden dostępny zestaw haseł.');
    const used = new Set(history);
    let available = pool.filter(w => !used.has(wordKey(w)));
    if (!available.length) {
      // Only restart the selected cycle. Preserve progress in other sets.
      pool.forEach(w => used.delete(wordKey(w)));
      available = pool;
    }
    const last = previousWord ? wordKey(previousWord) : history.at(-1);
    if (available.length > 1 && last) available = available.filter(w => wordKey(w) !== last);
    const word = available[randomIndex(available.length, random)];
    used.add(wordKey(word));
    return { word: clone(word), usedWords: [...used] };
  }

  function pickWord(sets, selected, history, previousWord, random = Math.random) {
    return draw(poolFor(sets, selected), history, previousWord, random);
  }

  const classic = {
    mode: 'classic',
    defaults: { selectedWordSets: ['default'], impostorKnowsRole: true },
    settingsValid(s, sets) {
      const keys = s.selectedWordSets;
      return optionalBool(s.impostorKnowsRole) && Array.isArray(keys) && keys.length > 0 &&
        new Set(keys).size === keys.length && keys.every(k => poolFor(sets, [k]).length > 0);
    },
    pick(state, sets, random) {
      const s = state.settings;
      const pool = poolFor(sets, s.selectedWordSets);
      const knowsRole = s.impostorKnowsRole !== false || s.impostorInfo !== 'none';
      if (knowsRole) {
        return { ...draw(pool, state.usedWords, state.round?.word, random), knowsRole, impostorWord: null };
      }

      // Index the possible partners once. The main draw stays uniform over words.
      const groups = new Map();
      for (const w of pool) {
        const key = normalize(w.category);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(w);
      }
      const groupFor = w => groups.get(normalize(w.category));
      const eligible = pool.filter(w => groupFor(w).length > 1);
      if (!eligible.length) throw new Error('Tryb nieświadomego impostora wymaga dwóch różnych haseł w tej samej kategorii. Wybierz inny zestaw.');
      const picked = draw(eligible, state.usedWords, state.round?.word, random);
      const partners = groupFor(picked.word).filter(w => normalize(w.word) !== normalize(picked.word.word));
      return { ...picked, knowsRole, impostorWord: clone(partners[randomIndex(partners.length, random)]) };
    },
    roundValid(r) {
      if (!optionalBool(r.knowsRole) || r.timePrecision !== undefined) return false;
      if (r.knowsRole !== false) return r.impostorWord == null;
      return r.info === 'none' && validWord(r.impostorWord) &&
        normalize(r.impostorWord.word) !== normalize(r.word.word) &&
        normalize(r.impostorWord.category) === normalize(r.word.category);
    }
  };

  function recordName(state, name) {
    const r = state.round;
    if (r?.phase !== 'entry' || !r.players[r.cursor] || r.players[r.cursor].name)
      throw new Error('Nie można teraz wpisać imienia.');
    name = typeof name === 'string' ? name.normalize('NFC').trim() : '';
    if (!validText(name, 40) || state.players.some(p => nameKey(p.name) === nameKey(name)))
      throw new Error('Podaj unikalną nazwę, od 1 do 40 znaków.');
    const next = clone(state);
    next.round.players[r.cursor].name = name;
    next.players[r.cursor].name = name;
    return next;
  }

  function currentPlayer(r) {
    if (!r || !['entry', 'reveal'].includes(r.phase) || !r.players[r.cursor]?.name)
      throw new Error('Najpierw wpisz imię gracza.');
    return r.players[r.cursor];
  }

  // This is the only projection the secret view needs, even for an unaware impostor.
  function secretFor(state) {
    const r = state.round, player = currentPlayer(r);
    const impostor = r.impostorIds.includes(player.id);
    if (!impostor || r.knowsRole === false)
      return { role: 'player', value: impostor ? r.impostorWord.word : r.word.word };
    return { role: 'impostor', info: r.info, value: r.info === 'none' ? '' : r.word[r.info] };
  }

  function advanceReveal(state) {
    currentPlayer(state.round);
    const next = clone(state), r = next.round;
    if (++r.cursor === r.players.length) r.phase = 'playing';
    return next;
  }

  function replacePlayers(state, players) {
    if (state.round && state.round.phase !== 'playing') throw new Error('Dokończ rozdawanie ról.');
    if (!playersValid(players)) throw new Error('Potrzeba 3–12 graczy z unikalnymi, niepustymi nazwami (do 40 znaków).');
    const next = clone(state);
    next.players = clone(players);
    return next;
  }

  function validProgress(data, r) {
    if (r.phase !== 'playing') {
      // Until the last handoff the roster is immutable, including points and order.
      if (data.players.length !== r.players.length || data.players.some((p, i) => {
        const other = r.players[i];
        return p.id !== other.id || p.name !== other.name || p.orderName !== other.orderName || p.points !== other.points;
      })) return false;
    }
    if (r.phase === 'entry' && (r.players.slice(r.cursor + 1).some(p => p.name !== '') ||
        r.players.slice(0, r.cursor).some(p => !validText(p.name, 40)))) return false;
    return true;
  }

  function createEngine(rules) {
    const isTime = rules.mode === 'time';
    const prefix = isTime ? 'timeImpostor' : 'impostorParty';
    const STORAGE_KEY = prefix + '_v4', V3_KEY = prefix + '_v3';

    function emptyState() {
      return {
        version: VERSION, mode: rules.mode, players: [], round: null, usedWords: [],
        settings: {
          impostorInfo: 'category', impostorCount: 'default', ...clone(rules.defaults)
        }
      };
    }

    function settingsValid(s, sets) {
      return !!s && validInfo(s.impostorInfo) && ['default', '1', '2', 'many'].includes(s.impostorCount) &&
        rules.settingsValid(s, sets);
    }

    function deal(state, sets, id, first, random) {
      if (state.version !== VERSION || state.mode !== rules.mode || !playersValid(state.players, first) ||
          (first && state.players.some(p => p.name !== '')))
        throw new Error('Sprawdź liczbę graczy i unikalne nazwy (do 40 znaków).');
      if (!settingsValid(state.settings, sets)) throw new Error('Sprawdź ustawienia rozdania.');
      if (!validText(id) || id === state.round?.id) throw new Error('Nieprawidłowy identyfikator rundy.');
      const { usedWords, ...secret } = rules.pick(state, sets, random, randomIndex);
      const indices = chooseImpostors(state.players.length, state.settings.impostorCount, random);
      const next = clone(state);
      next.usedWords = usedWords;
      next.round = {
        id, players: clone(state.players), cursor: 0, phase: first ? 'entry' : 'reveal', settled: false,
        impostorIds: indices.map(i => state.players[i].id),
        starterId: isTime ? null : state.players[randomIndex(state.players.length, random)].id,
        info: state.settings.impostorInfo, ...secret
      };
      return next;
    }

    function createRound(state, sets, id, first = false, random = Math.random) {
      if (state.round) throw new Error('Najpierw zakończ poprzednią rundę.');
      return deal(state, sets, id, first, random);
    }

    function settleAndDeal(state, expectedRoundId, impostorWon, sets, newId, random = Math.random) {
      const r = state.round;
      if (!r || r.id !== expectedRoundId || r.phase !== 'playing' || r.settled !== false ||
          r.cursor !== r.players.length || typeof impostorWon !== 'boolean')
        throw new Error('Ta runda nie czeka na rozliczenie.');
      const participants = new Set(r.players.map(p => p.id)), imps = new Set(r.impostorIds);
      const scored = clone(state);
      for (const p of scored.players) {
        if (participants.has(p.id) && imps.has(p.id) === impostorWon) p.points++;
      }
      // Only a successful deal leaves this function. Never publish an intermediate score.
      return deal(scored, sets, newId, false, random);
    }

    function roundValid(data, r) {
      if (!validText(r.id) || !['entry', 'reveal', 'playing'].includes(r.phase) || r.settled !== false ||
          !playersValid(r.players, r.phase === 'entry') || !validWord(r.word) || !validInfo(r.info) ||
          !Number.isInteger(r.cursor) || r.cursor < 0 || r.cursor > r.players.length ||
          (r.phase === 'playing') !== (r.cursor === r.players.length)) return false;
      const ids = new Set(r.players.map(p => p.id));
      return (isTime ? r.starterId === null : ids.has(r.starterId)) &&
        Array.isArray(r.impostorIds) && r.impostorIds.length > 0 && r.impostorIds.length <= ids.size &&
        r.impostorIds.every(id => ids.has(id)) && new Set(r.impostorIds).size === r.impostorIds.length &&
        validProgress(data, r) && rules.roundValid(r);
    }

    function validateSave(data, sets) {
      try {
        if (!data || data.version !== VERSION || data.mode !== rules.mode) return null;
        const selected = data.settings?.selectedWordSets;
        if (!isTime && Array.isArray(selected) && selected.some(k => k === 'custom' || k === 'absurd')) {
          // The retired packs affect future draws only. Keep the actual dealt word and roles.
          data = clone(data);
          const active = selected.filter(k => k !== 'custom' && k !== 'absurd');
          data.settings.selectedWordSets = active.length ? active : ['default'];
        }
        if (!settingsValid(data.settings, sets) || !Array.isArray(data.usedWords) ||
            data.usedWords.length > 10000 || !data.usedWords.every(w => validText(w, 250)) ||
            (rules.historyValid && !rules.historyValid(data.usedWords))) return null;
        if (!playersValid(data.players, data.round?.phase === 'entry')) return null;
        if (data.round === null) {
          if (isTime) return null;
        } else if (!data.round || !roundValid(data, data.round)) return null;
        // Discard retired display options from V3 and early V4 without changing the deal.
        const restored = clone(data);
        delete restored.settings.avatarStyle;
        delete restored.settings.beachNextRound;
        if (restored.round) {
          delete restored.round.beachReveal;
          delete restored.round.beachRevealed;
        }
        return restored;
      } catch { return null; }
    }

    function migrateV3(data, sets) {
      if (data?.version !== 3 || !Array.isArray(data.usedWords) || data.usedWords.length > 10000 ||
          !data.settings || typeof data.settings !== 'object') return null;
      const next = clone(data);
      next.version = VERSION;
      next.mode = rules.mode;
      if (isTime) {
        if (!next.round || typeof next.round !== 'object') return null;
        next.round.starterId = null;
        next.round.timeLive ??= false;
        next.round.knowsRole ??= true;
        next.usedWords = rules.migrateHistory(next);
      } else {
        const allowed = new Set(poolFor(sets, Object.keys(sets)).map(wordKey));
        next.usedWords = [...new Set(next.usedWords.filter(w => allowed.has(w)))];
      }
      return validateSave(next, sets);
    }

    // V2 lacks a complete deal. Recover its roster and compatible history without awarding points.
    function migrateLegacy(data, sets, makeId) {
      if (isTime || !Array.isArray(data?.players) || data.players.length < 3 || data.players.length > 12) return null;
      const next = emptyState();
      next.players = data.players.map(p => {
        const name = typeof p?.name === 'string' ? p.name.trim() : '';
        const orderName = validText(p?.orderName, 40) ? p.orderName.trim() : name;
        const points = Number.isSafeInteger(p?.points) && p.points >= 0 ? p.points : 0;
        return { id: makeId(), name, orderName, points };
      });
      if (!playersValid(next.players)) next.players.forEach(p => { p.orderName = p.name; });
      if (!playersValid(next.players)) return null;
      const s = next.settings;
      if (validInfo(data.impostorInfo)) s.impostorInfo = data.impostorInfo;
      if (['default', '1', '2', 'many'].includes(data.impostorCount)) s.impostorCount = data.impostorCount;
      if (Array.isArray(data.selectedWordSets)) {
        const active = [...new Set(data.selectedWordSets)].filter(k => poolFor(sets, [k]).length);
        if (active.length) s.selectedWordSets = active;
      }
      const allowed = new Set(poolFor(sets, Object.keys(sets)).map(wordKey));
      const history = Array.isArray(data.usedWords) ? data.usedWords : [];
      next.usedWords = [...new Set(history.map(w => {
        if (typeof w === 'string') return normalize(w);
        return w?.word && w?.category ? wordKey(w) : '';
      }).filter(k => allowed.has(k)))];
      return validateSave(next, sets);
    }

    return {
      VERSION, STORAGE_KEY, V3_KEY, clone, normalize, nameKey, wordKey, poolFor, settingsValid, playersValid,
      chooseImpostors, pickWord, emptyState, createRound, recordName, secretFor, advanceReveal,
      settleAndDeal, replacePlayers, validateSave, migrateV3, migrateLegacy
    };
  }
  return { ...createEngine(classic), createEngine };
});
