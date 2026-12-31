/* Time uses the same round and score transitions as the word game. */
(function (root, factory) {
  const commonJS = typeof module === 'object' && module.exports;
  const core = commonJS ? require('./game-core.js') : root.ImpostorCore;
  const api = core.createEngine(factory());
  if (commonJS) module.exports = api;
  else root.TimeImpostorCore = api;
})(globalThis, function () {
  'use strict';
  const defaults = {
    timeMin: 3, timeMax: 15, timePrecision: 1, timeLive: false, selectedWordSets: ['time']
  };
  const maxTicks = 6000;
  const validPrecision = p => Number.isInteger(p) && p >= 0 && p <= 2;
  const format = (seconds, precision) => seconds.toFixed(precision).replace('.', ',');
  const mask = label => label.replace(/\d/g, 'X');

  // Use hundredths of a second throughout, including history. 5 s and 5,00 s are the same draw.
  function bounds({ timeMin, timeMax, timePrecision }) {
    const scale = 10 ** timePrecision;
    const step = 100 / scale;
    // Compare back in seconds so e.g. 0.07 * 100 rounding above 7 never drops the endpoint.
    let low = Math.round(timeMin * scale), high = Math.round(timeMax * scale);
    if (low / scale < timeMin) low++;
    if (high / scale > timeMax) high--;
    return { low: low * step, high: high * step, step };
  }
  function settingsValid(s) {
    if (!validPrecision(s.timePrecision) || !Number.isFinite(s.timeMin) || !Number.isFinite(s.timeMax) ||
        s.timeMin < 0 || s.timeMin > s.timeMax || s.timeMax > 60 ||
        (s.timeLive !== undefined && typeof s.timeLive !== 'boolean') ||
        (s.impostorKnowsRole !== undefined && s.impostorKnowsRole !== true) ||
        !Array.isArray(s.selectedWordSets) || s.selectedWordSets.length !== 1 || s.selectedWordSets[0] !== 'time') return false;
    const { low, high } = bounds(s);
    return low <= high;
  }

  function parseTime(label, precision) {
    if (typeof label !== 'string') return NaN;
    const parts = /^(0|[1-9]\d?)(?:,(\d{1,2}))? s$/.exec(label);
    if (!parts) return NaN;
    const fraction = parts[2] || '';
    if (precision !== undefined && fraction.length !== precision) return NaN;
    const ticks = Number(parts[1]) * 100 + Number(fraction.padEnd(2, '0'));
    return ticks <= maxTicks ? ticks : NaN;
  }
  function roundValid(r) {
    if (!validPrecision(r.timePrecision) || typeof r.timeLive !== 'boolean' || r.knowsRole !== true ||
        r.impostorWord != null || typeof r.word?.category !== 'string') return false;
    const ticks = parseTime(r.word.word, r.timePrecision);
    if (!Number.isFinite(ticks) || r.word.hint !== mask(r.word.word)) return false;
    const band = r.word.category.split('–');
    return band.length === 2 && parseTime(band[0] + ' s', 2) <= ticks && ticks <= parseTime(band[1], 2);
  }

  function historyValid(history) {
    return Array.isArray(history) && history.length <= maxTicks + 1 &&
      history.every(key => typeof key === 'string' && /^(0|[1-9]\d{0,3})$/.test(key) && Number(key) <= maxTicks) &&
      new Set(history).size === history.length;
  }
  function migrateHistory(data) {
    const used = new Set();
    for (const key of data.usedWords) {
      // V3 stored "5,0 s|3,00–10,00 s". The old band no longer affects identity.
      if (typeof key !== 'string') continue;
      const ticks = parseTime(key.split('|', 1)[0]);
      if (Number.isFinite(ticks)) used.add(String(ticks));
    }
    return [...used];
  }

  function interval(ticks, settings, { low, high, step }) {
    let from = settings.timeMin, to = settings.timeMax;
    // Skip a split for the whole band if it would leave one possible target on a side.
    // In particular, 60 s belongs to the same band as 59 s when playing from 0 to 60.
    for (let edge = 1000; edge <= maxTicks; edge += 1000) {
      if (edge <= low + step || edge >= high) continue;
      if (ticks < edge) { to = edge / 100; break; }
      from = edge / 100;
    }
    return format(from, 2) + '–' + format(to, 2) + ' s';
  }
  function pick(state, sets, random, randomIndex) {
    const range = bounds(state.settings);
    const { low, high, step } = range;
    const used = new Set(state.usedWords);
    const previous = state.round ? parseTime(state.round.word.word) : Number(state.usedWords.at(-1));
    const available = [];
    for (let t = low; t <= high; t += step) {
      if (!used.has(String(t)) && t !== previous) available.push(t);
    }
    if (!available.length) {
      // Only clear candidates at this precision inside the exhausted range.
      for (let t = low; t <= high; t += step) {
        used.delete(String(t));
        if (t !== previous || low === high) available.push(t);
      }
    }
    const ticks = available[randomIndex(available.length, random)];
    used.add(String(ticks));
    const { timePrecision, timeLive } = state.settings;
    const label = format(ticks / 100, timePrecision) + ' s';
    return {
      word: { word: label, category: interval(ticks, state.settings, range), hint: mask(label) },
      usedWords: [...used], timePrecision, timeLive: timeLive === true, knowsRole: true, impostorWord: null
    };
  }
  return { mode: 'time', defaults, settingsValid, roundValid, historyValid, migrateHistory, pick };
});
