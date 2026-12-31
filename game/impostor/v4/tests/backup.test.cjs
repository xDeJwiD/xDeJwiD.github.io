'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadGame } = require('./dom.cjs');
const classic = require('../game-core.js');
const time = require('../time-core.js');

const source = fs.readFileSync(path.join(__dirname, '../session.js'), 'utf8');
const sets = { default: [{ word: 'Kot', category: 'Zwierzęta', hint: 'Wąsy' }] };
function deal(core, id) {
  const state = core.emptyState();
  state.players = ['A', 'B', 'C'].map(name => ({ id: name, name, orderName: name, points: 2 }));
  return core.createRound(state, sets, id, false, () => .5);
}

// Keep the same storage across page loads and independently fail either write.
function page(core, data, blocked = new Set()) {
  const window = new EventTarget();
  window.localStorage = {
    getItem: key => data.get(key) ?? null,
    setItem(key, value) {
      if (blocked.has(key)) throw Error('quota');
      data.set(key, value);
    }
  };
  vm.runInNewContext(source, { window, document: new EventTarget() });
  const notices = [], changes = [];
  const store = window.createGameStore(core, sets, () => 'id', msg => notices.push(msg), s => changes.push(s));
  return { ...store, notices, changes };
}

for (const [file, core, other] of [['index.html', classic, time], ['time.html', time, classic]]) {
  const key = core.STORAGE_KEY, backup = key + '_backup';
  const current = deal(core, 'current');
  const raw = JSON.stringify(current);
  const newer = core.advanceReveal(current);

  test(file + ': a missing or damaged primary recovers the latest complete handoff before V3', () => {
    const data = new Map([[key, raw]]);
    const a = page(core, data);
    assert.deepEqual(a.load().current, current);
    assert.equal(data.get(backup), raw);
    assert.equal(a.write(newer), true);
    assert.equal(data.get(backup), JSON.stringify(newer));
    const v3 = JSON.stringify({ ...current, version: 3, mode: undefined });
    data.set(core.V3_KEY, v3);
    for (const broken of [null, '{', JSON.stringify({ ...newer, players: [] })]) {
      if (broken === null) data.delete(key);
      else data.set(key, broken);
      const b = page(core, data);
      assert.deepEqual(b.load().current, newer);
      assert.match(b.notices.at(-1), /odzyskano.*kopii zapasowej/i);
      assert.equal(data.get(key), JSON.stringify(newer));
      assert.equal(data.get(backup), JSON.stringify(newer));
      assert.equal(data.get(core.V3_KEY), v3);
    }
  });

  test(file + ': invalid writes and wrong-mode data cannot replace a valid backup or be restored', () => {
    const wrong = deal(other, 'other');
    const foreign = JSON.stringify(wrong);
    const data = new Map([[key, raw], [other.STORAGE_KEY, foreign], [other.STORAGE_KEY + '_backup', foreign]]);
    const a = page(core, data);
    a.load();
    const snapshot = new Map(data);
    for (const invalid of [null, wrong, { ...current, round: { ...current.round, cursor: -1 } }]) {
      assert.equal(a.write(invalid), false);
      assert.deepEqual(data, snapshot);
    }
    data.set(key, '{');
    for (const invalid of ['{', foreign, JSON.stringify({ ...current, players: [] })]) {
      data.set(backup, invalid);
      assert.equal(page(core, data).load().current, null);
      assert.equal(data.get(key), '{');
      assert.equal(data.get(backup), invalid);
    }
    data.delete(backup);
    data.delete(key);
    assert.ok(!page(core, data).load().current);
    assert.equal(data.get(other.STORAGE_KEY + '_backup'), foreign);
  });

  test(file + ': copy quota never rolls back the primary and a failed primary does not advance the copy', () => {
    const data = new Map([[key, raw], [backup, raw]]);
    const blocked = new Set([key]);
    const a = page(core, data, blocked);
    a.load();
    assert.equal(a.write(newer), true); // UI can continue in memory.
    assert.equal(data.get(key), raw);
    assert.equal(data.get(backup), raw);
    assert.match(a.notices.at(-1), /nie udało się zapisać/i);
    blocked.delete(key);
    blocked.add(backup);
    assert.equal(a.write(newer), true);
    assert.equal(data.get(key), JSON.stringify(newer));
    assert.equal(data.get(backup), raw);
    assert.match(a.notices.at(-1), /kopii zapasowej/i);
    const b = page(core, data);
    assert.deepEqual(b.load().current, newer);
    assert.equal(data.get(backup), JSON.stringify(newer));
  });

  test(file + ': failed repair still resumes, detects a newer backup, and respects clearing both keys', () => {
    const data = new Map([[backup, raw]]);
    const a = page(core, data, new Set([key]));
    assert.deepEqual(a.load().current, current);
    assert.match(a.notices.at(-1), /nie udało się przywrócić/i);
    assert.equal(a.sync(), true);
    data.set(backup, JSON.stringify(newer));
    assert.equal(a.write(current), false);
    assert.deepEqual(a.changes, [newer]);
    data.clear();
    assert.equal(a.sync(), false);
    assert.equal(a.changes.at(-1), null);
    assert.equal(data.size, 0);
  });

  test(file + ': a newer tab winning between the two writes keeps its own backup', () => {
    const data = new Map([[key, raw], [backup, raw]]);
    const a = page(core, data);
    a.load();
    const latest = core.advanceReveal(newer);
    const set = data.set.bind(data);
    data.set = (name, value) => {
      set(name, value);
      if (name === key) {
        set(key, JSON.stringify(latest));
        set(backup, JSON.stringify(latest));
      }
    };
    a.write(newer);
    assert.equal(data.get(backup), JSON.stringify(latest));
    assert.equal(a.sync(), false);
    assert.deepEqual(a.changes, [latest]);
  });

  test(file + ': recovery in another tab hides an open secret, resumes concealed and preserves points', t => {
    const a = loadGame(file, core).app();
    t.after(a.close);
    a.start();
    a.finishEntry();
    a.click('btn-new-round');
    a.click('res-yes');
    const before = a.saved();
    a.hold();
    assert.equal(a.visible('secret-hide'), true);
    a.w.localStorage.removeItem(key);
    a.w.dispatchEvent(new a.w.StorageEvent('storage', { key }));
    assert.equal(a.el('secret-content').textContent.trim(), '');
    assert.equal(a.el('storage-notice').hidden, false);
    assert.match(a.el('storage-notice').textContent, /odzyskano/i);
    a.click('btn-continue');
    assert.equal(a.visible('secret-show'), true);
    assert.deepEqual(a.saved(), before);
    a.hold();
    a.click('secret-hide');
    assert.deepEqual(a.saved().players, before.players);
    assert.equal(a.saved().round.cursor, 1);
    assert.equal(a.w.localStorage.getItem(backup), JSON.stringify(a.saved()));
  });
}
