'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadGame } = require('./dom.cjs');
const classic = require('../game-core.js');
const time = require('../time-core.js');

function seeded(seed) {
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 2 ** 32;
  };
}

// Pick actions from the expected screen, not from whatever the DOM happens to show.
// Repeated entries weight the paths that make progress through a handoff.
const commands = {
  entry: ['name', 'name', 'invalid'],
  covered: ['hold', 'hold', 'keyboard', 'short', 'cancel', 'interrupt'],
  revealed: ['pass', 'pass', 'pass', 'interrupt', 'wait'],
  animation: ['finish', 'finish', 'reload'],
  lobby: ['end', 'end', 'end', 'settings', 'reorder', 'cancelDraft'],
  result: ['yes', 'no', 'cancelResult']
};
const controls = {
  entry: 'entry-confirm', covered: 'secret-show', revealed: 'secret-hide',
  animation: 'view-start', lobby: 'btn-new-round', result: 'res-yes'
};

const steps = 400;
function exercise(app, isTime, seed, size) {
  const actions = seeded(seed), draws = seeded(seed ^ 0x347812ef);
  const pick = list => list[Math.floor(actions() * list.length)];
  let serial = 0, clock = 0;
  function open(saved) {
    const a = app(saved);
    // Keep game draws, identifiers, timers and the test driver independent.
    a.w.Math.random = draws;
    Object.defineProperty(a.w.crypto, 'randomUUID', { value: () => 'fuzz-' + ++serial });
    Object.defineProperty(a.w.performance, 'now', { value: () => clock });
    return a;
  }
  let a = open(), view = 'entry', cursor = 0, settled = 0, reloads = 0, interrupts = 0;
  const trace = [];

  function interrupt() {
    const w = a.w, kind = pick(['blur', 'pagehide', 'visibilitychange']);
    if (kind === 'visibilitychange') {
      for (const hidden of [true, false]) {
        Object.defineProperty(w.document, 'hidden', { value: hidden, configurable: true });
        w.document.dispatchEvent(new w.Event(kind));
      }
    } else {
      w.dispatchEvent(new w.Event(kind));
      w.dispatchEvent(new w.Event(kind === 'blur' ? 'focus' : 'pageshow'));
    }
    interrupts++;
  }
  function checkView(state) {
    const r = state.round;
    assert.deepEqual(a.errors, []);
    assert.deepEqual(a.alerts, []);
    assert.equal(r.cursor, cursor);
    assert.equal(r.phase, cursor === size ? 'playing' : settled === 0 ? 'entry' : 'reveal');
    assert.ok(a.visible(controls[view]), 'expected ' + view);
    if (view === 'covered' || view === 'revealed') {
      assert.equal(a.el('secret-player').textContent, r.players[cursor].name);
    }
    if (view === 'revealed') {
      const impostor = r.impostorIds.includes(r.players[cursor].id);
      const aware = impostor && r.knowsRole;
      assert.equal(a.el('secret-content').hidden, false);
      assert.equal(a.el('secret-value').textContent, aware ? '' : impostor ? r.impostorWord.word : r.word.word);
      assert.equal(a.el('secret-category').textContent, aware && r.info !== 'none' ? r.word[r.info] : '');
      assert.equal(a.el('secret-imp-hint').hidden, !aware);
    } else {
      assert.equal(a.el('secret-content').hidden, true);
      assert.equal(a.el('secret-content').textContent.trim(), '');
    }
    if (!isTime) assert.equal(a.el('round-roles').textContent, '');
  }

  try {
    a.start(size);
    checkView(a.saved());
    for (let step = 0; step < steps; step++) {
      const before = a.saved(), roll = actions();
      const command = roll < .04 ? 'reload' : roll < .12 ? 'stale' :
        isTime && view === 'lobby' && roll < .4 ? 'timer' : pick(commands[view]);
      trace.push(`${step}.${view}:${command}`);
      // Unless a transition explicitly updates this copy, storage must remain identical.
      const expected = structuredClone(before);
      switch (command) {
        case 'reload':
          a.close();
          a = open(before);
          a.click('btn-continue');
          view = cursor === size ? 'lobby' : view === 'entry' ? 'entry' : 'covered';
          reloads++;
          break;
        case 'stale':
          a.click(pick(['order-confirm', 'manage-save', 'setup-save', view === 'result' ? 'btn-new-round' : 'res-yes']));
          break;
        case 'invalid':
          a.input('entry-name', cursor ? 'NICK 0' : '   ');
          a.click('entry-confirm');
          assert.ok(a.alerts.pop());
          break;
        case 'name': {
          const name = 'Nick ' + cursor;
          a.input('entry-name', name);
          if (pick([true, false])) a.event('entry-name', 'keydown', { key: 'Enter' });
          else a.click('entry-confirm');
          expected.players[cursor].name = expected.round.players[cursor].name = name;
          view = 'covered';
          break;
        }
        case 'short':
          a.hold(Math.floor(actions() * 890));
          a.advance(1200);
          break;
        case 'cancel':
        case 'interrupt':
          if (view === 'covered') {
            a.event('secret-show', 'pointerdown', { pointerId: 7, button: 0 });
            a.advance(Math.floor(actions() * 890));
          }
          if (command === 'cancel') a.event('secret-show', 'pointercancel', { pointerId: 7 });
          else interrupt();
          a.advance(1500);
          a.click('secret-hide');
          view = 'covered';
          break;
        case 'hold':
          a.hold();
          view = 'revealed';
          break;
        case 'keyboard': {
          const key = pick(['Enter', ' ']);
          a.event('secret-show', 'keydown', { key });
          a.advance(1000);
          a.event('secret-show', 'keyup', { key });
          view = 'revealed';
          break;
        }
        case 'wait':
          a.advance(1600);
          break;
        case 'pass':
          a.click('secret-hide');
          a.click('secret-hide');
          expected.round.cursor = ++cursor;
          if (cursor === size) {
            expected.round.phase = 'playing';
            view = isTime ? 'lobby' : 'animation';
          } else view = settled === 0 ? 'entry' : 'covered';
          break;
        case 'finish':
          a.advance(5000);
          view = 'lobby';
          break;
        case 'timer':
          a.click('time-pad');
          clock += Math.floor(actions() * 2500);
          a.advance(50);
          if (pick([true, false])) interrupt();
          else { a.click('time-pad'); a.click('time-pad'); }
          assert.equal(a.el('time-value').textContent, 'START');
          break;
        case 'settings':
          a.click('btn-settings');
          expected.settings.impostorInfo = pick(['none', 'category', 'hint']);
          a.click('info-' + expected.settings.impostorInfo);
          expected.settings.impostorCount = pick(['1', '2', 'many', 'default']);
          a.click('count-' + expected.settings.impostorCount);
          if (isTime) {
            a.click('time-live');
            expected.settings.timeLive = !before.settings.timeLive;
          } else if (expected.settings.impostorInfo === 'none') {
            a.click('impostor-knows-role');
            expected.settings.impostorKnowsRole = !before.settings.impostorKnowsRole;
          }
          a.click('setup-save');
          break;
        case 'reorder':
        case 'cancelDraft': {
          a.click('btn-manage');
          const i = Math.floor(actions() * (size - 1));
          a.w.document.querySelector('[data-down="' + i + '"]').click();
          if (command === 'cancelDraft') {
            a.click('reset-stats');
            a.click('reset-words');
            a.click('manage-cancel');
          } else {
            const p = expected.players;
            [p[i], p[i + 1]] = [p[i + 1], p[i]];
            a.click('manage-save');
          }
          break;
        }
        case 'end':
          a.click('btn-new-round');
          if (!isTime && !before.round.knowsRole) {
            a.click('review-toggle');
            assert.ok(a.el('round-roles').textContent.includes(before.round.word.word));
            interrupt();
          }
          view = 'result';
          break;
        case 'cancelResult':
          a.click('res-cancel');
          a.click('res-no');
          view = 'lobby';
          break;
        case 'yes':
        case 'no': {
          a.click('res-' + command);
          const dealt = a.saved();
          a.click('res-yes');
          a.click('res-no');
          assert.deepEqual(a.saved(), dealt);
          assert.notEqual(dealt.round.id, before.round.id);
          for (const p of expected.players) {
            if (before.round.impostorIds.includes(p.id) === (command === 'yes')) p.points++;
          }
          assert.deepEqual(dealt.players, expected.players);
          assert.deepEqual(dealt.round.players, expected.players);
          assert.equal(dealt.round.info, before.settings.impostorInfo);
          assert.deepEqual(dealt.settings, before.settings);
          settled++;
          cursor = 0;
          view = 'covered';
          checkView(dealt);
          continue;
        }
        default: assert.fail(command);
      }
      const after = a.saved();
      assert.deepEqual(after, expected);
      checkView(after);
    }
    assert.ok(settled >= 3 && reloads >= 2 && interrupts >= 3, 'insufficient sequence coverage');
  } catch (error) {
    throw new Error('Seed ' + seed + ', recent actions: ' + trace.slice(-10).join(' → '), { cause: error });
  } finally { a.close(); }
}

for (const [file, core] of [['index.html', classic], ['time.html', time]]) {
  const { app } = loadGame(file, core);
  for (const [seed, size] of [[1709, 3], [11009, 5], [11001, 12]]) {
    test(`${file} seed ${seed}: ${steps} UI actions with ${size} players, interruptions and reloads`, () => {
      exercise(app, core === time, seed, size);
    });
  }
}
