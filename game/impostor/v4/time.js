/* Time-specific settings and stopwatch. The shared UI owns the active round. */
window.TimeMode = (() => {
  'use strict';
  const el = id => document.getElementById(id);
  function syncSettings(settings) {
    el('timeMin').value = settings.timeMin;
    el('timeMax').value = settings.timeMax;
    el('time-live').checked = settings.timeLive === true;
    document.querySelectorAll('input[name="timePrecision"]').forEach(input => {
      input.checked = Number(input.value) === settings.timePrecision;
    });
  }
  function readSettings() {
    return {
      timeMin: el('timeMin').valueAsNumber,
      timeMax: el('timeMax').valueAsNumber,
      timePrecision: Number(document.querySelector('input[name="timePrecision"]:checked')?.value),
      timeLive: el('time-live').checked,
      selectedWordSets: ['time']
    };
  }

  // Subtract integer microseconds. Even an exact 1005 ms can become 1004.999… with a fractional start.
  const nowMicros = () => Math.round(performance.now() * 1000);
  function timerText(elapsedMicros, precision) {
    const scale = 10 ** precision;
    const units = Math.round(Math.max(0, elapsedMicros) / (1000000 / scale));
    return (units / scale).toFixed(precision).replace('.', ',') + ' s';
  }
  function initTimer(getActiveRound) {
    const pad = el('time-pad'), value = el('time-value'), help = el('time-help');
    let startedAt = null, frame = null, hasResult = false, touch = null;

    function stop() {
      if (frame !== null) cancelAnimationFrame(frame);
      startedAt = frame = null;
      pad.classList.remove('secondary');
    }
    function reset() {
      touch = null;
      stop();
      hasResult = false;
      value.textContent = 'START';
      help.textContent = 'Dotknij, aby rozpocząć pomiar';
      pad.setAttribute('aria-label', 'Rozpocznij pomiar');
    }
    function interrupt() {
      touch = null;
      if (startedAt === null) return;
      reset();
      help.textContent = 'Pomiar przerwany. Dotknij, aby zacząć ponownie.';
      pad.setAttribute('aria-label', 'Pomiar przerwany. Rozpocznij ponownie');
    }
    function draw() {
      if (startedAt === null) return;
      const round = getActiveRound();
      if (round?.phase !== 'playing' || document.hidden) return interrupt();
      const text = timerText(nowMicros() - startedAt, round.timePrecision);
      if (value.textContent !== text) value.textContent = text;
      frame = requestAnimationFrame(draw);
    }
    function press() {
      const round = getActiveRound();
      if (round?.phase !== 'playing' || document.hidden) return;
      if (hasResult) return reset();
      if (startedAt === null) {
        startedAt = nowMicros();
        pad.classList.add('secondary');
        help.textContent = 'Dotknij, aby zatrzymać';
        pad.setAttribute('aria-label', 'Zatrzymaj pomiar');
        if (round.timeLive) draw();
        else value.textContent = 'STOP';
      } else {
        const result = timerText(nowMicros() - startedAt, round.timePrecision);
        stop();
        hasResult = true;
        value.textContent = result;
        help.textContent = 'Dotknij, aby zresetować';
        pad.setAttribute('aria-label', 'Wynik ' + result + '. Zresetuj pomiar');
      }
    }

    // Measure on contact. A swipe to the statistics below must undo the tentative tap.
    pad.addEventListener('pointerdown', event => {
      if (event.button !== 0 || event.isPrimary === false) return;
      event.preventDefault();
      const before = event.pointerType === 'touch' ? {
        id: event.pointerId, startedAt, hasResult, text: value.textContent,
        help: help.textContent, label: pad.getAttribute('aria-label')
      } : null;
      press();
      touch = before;
    });
    pad.addEventListener('pointerup', event => {
      if (touch?.id === event.pointerId) touch = null;
    });
    pad.addEventListener('pointercancel', event => {
      if (!touch || touch.id !== event.pointerId) return;
      const round = getActiveRound();
      if (!round || document.hidden) return interrupt();
      stop();
      startedAt = touch.startedAt;
      hasResult = touch.hasResult;
      value.textContent = touch.text;
      help.textContent = touch.help;
      pad.setAttribute('aria-label', touch.label);
      touch = null;
      if (startedAt !== null) {
        pad.classList.add('secondary');
        if (round.timeLive) draw();
      }
    });
    pad.addEventListener('keydown', event => {
      if (!['Enter', ' '].includes(event.key)) return;
      event.preventDefault();
      if (!event.repeat && !touch) press();
    });
    pad.addEventListener('click', event => { if (event.detail === 0) press(); });
    window.addEventListener('blur', interrupt);
    window.addEventListener('pagehide', interrupt);
    window.addEventListener('pageshow', event => { if (event.persisted) interrupt(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) interrupt(); });
    reset();
    return { reset, interrupt };
  }

  return { syncSettings, readSettings, initTimer };
})();
