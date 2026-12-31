/* Both modes use the same screens and round transitions. */
(() => {
  'use strict';
  const time = window.TimeMode;
  const Core = time ? window.TimeImpostorCore : window.ImpostorCore;
  const WORD_SETS = time ? {} : {
    default: WORDS_DEFAULT, country: WORDS_COUNTRY, food: WORDS_FOOD, animal: WORDS_ANIMAL,
    objects: WORDS_OBJECTS, places: WORDS_PLACES, holidays: WORDS_HOLIDAYS
  };
  const el = id => document.getElementById(id);
  const copy = Core.clone;
  const escapeHtml = value => String(value).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' })[c]);
  let sequence = 0;
  const uuid = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${++sequence}-${Math.random().toString(36).slice(2)}`;
  const AVATARS = {
    adrian: 'avatars/normal/av_adi.png', kuba: 'avatars/normal/av_kub.png',
    wanessa: 'avatars/normal/av_wan.png', jula: 'avatars/normal/av_jul.png',
    dawid: 'avatars/normal/av_daw.png', nikt: 'avatars/normal/av_nikt.png'
  };
  const NAME_HINTS = {
    wanessa: ['wanessa', 'vanessa', 'wanes', 'vanes', 'wane', 'waneska', 'vannes', 'wan', 'wa'],
    jula: ['jula', 'julia', 'julka', 'julcia', 'jull', 'jul', 'dzjula', 'ju'],
    dawid: ['dawid', 'david', 'dawcio', 'daw', 'dawo', 'dawko', 'da'],
    adrian: ['adrian', 'adi', 'adik', 'adek', 'adri', 'adrix', 'adriano', 'ad'],
    kuba: ['kuba', 'qba', 'kub', 'kubus', 'kubuś', 'kubson', 'kubix', 'kubon', 'ku'],
  };
  const avatarAliases = Object.entries(NAME_HINTS).flatMap(([key, aliases]) =>
    aliases.map(alias => ({ key, alias }))).sort((a, b) => b.alias.length - a.alias.length);
  function avatarFor(player) {
    // Keep identity from the initial roster; if that was a number/placeholder, try the nick.
    for (const value of [player.orderName, player.name]) {
      const name = Core.normalize(value || '').replace(/[^a-ząćęłńóśźż]/g, '');
      const match = avatarAliases.find(a => name === a.alias) ||
        avatarAliases.find(a => a.alias.length >= 3 && name.includes(a.alias));
      if (match) return AVATARS[match.key];
    }
    // Accept only known local filenames from older saves, never arbitrary stored URLs.
    const savedFile = typeof player.avatar === 'string' ? player.avatar.split('/').pop().replace(/\.webp$/i, '.png').replace(/^(avatar_|avb_)/, 'av_') : '';
    return Object.values(AVATARS).find(src => src.split('/').pop() === savedFile) || AVATARS.nikt;
  }
  const img = (player, cls) => `<img class="${cls}" src="${avatarFor(player)}" alt="" decoding="async">`;
  function vibrate(ms) { try { navigator.vibrate?.(ms); } catch { } }
  let state = Core.emptyState();
  let activeScreen = '', activeDialog = null, resumeFocus = null;
  let setupDraft, orderDraft = [], manageDraft, resetHistoryDraft, resultRoundId;
  let secretVisible = false, heroTimer = 0, wheelTimer = 0, wheelToken = 0;
  const HOLD_MS = 900;
  let holding = null, holdFrame = 0, holdTimer = 0;
  const timer = time?.initTimer(() => activeScreen === 'view-lobby' && !activeDialog ? state.round : null);
  const store = createGameStore(Core, WORD_SETS, uuid, storageNotice, replaceSession);
  const initial = store.load();
  let fromV3 = initial.migrated;
  if (initial.current) state = initial.current;

  function storageNotice(message) {
    el('storage-notice').textContent = message;
    el('storage-notice').hidden = !message;
  }
  function updateMenu() {
    el('btn-continue').disabled = !state.players.length;
    if (!time) el('btn-import').hidden = !initial.legacy || !!state.players.length;
  }
  function commit(next) {
    if (!store.write(next)) return false;
    state = next;
    fromV3 = false;
    updateMenu();
    return true;
  }
  function replaceSession(current) {
    clearTimeout(wheelTimer);
    wheelToken++;
    protectSecret();
    if (activeDialog) overlay(activeDialog, false);
    setupDraft = manageDraft = resultRoundId = null;
    orderDraft = [];
    state = current || Core.emptyState();
    fromV3 = false;
    updateMenu();
    show('view-menu');
  }
  function show(id) {
    if (activeScreen === 'view-lobby' && id !== activeScreen) timer?.interrupt();
    activeScreen = id;
    document.querySelectorAll('.wrap > .screen').forEach(view => { view.style.display = view.id === id ? '' : 'none'; });
    window.scrollTo(0, 0);
  }
  function overlay(id, on) {
    const element = el(id);
    if (on) {
      timer?.interrupt();
      resumeFocus = document.activeElement;
      activeDialog = id;
    } else {
      if (id === 'overlay-result') hideReview();
      activeDialog = null;
    }
    element.classList.toggle('show', on);
    document.body.classList.toggle('lock-scroll', on);
    document.querySelector('.wrap').inert = on;
    if (on) {
      element.scrollTop = 0;
      element.querySelector('button:not([hidden]):not([disabled])')?.focus({ preventScroll: true });
    } else if (resumeFocus?.isConnected) resumeFocus.focus({ preventScroll: true });
  }

  // Events from a button on an old screen must never be able to advance the current one.
  function action(id, run) {
    const button = el(id);
    const owner = button.closest('.overlay, .screen').id;
    button.addEventListener('click', event => {
      if (button.hidden || button.disabled || owner !== (activeDialog || activeScreen)) return;
      if (!store.sync()) return;
      try { run(event); }
      catch (error) { alert(error.message); }
    });
  }
  document.addEventListener('keydown', event => {
    const dialog = document.querySelector('.overlay.show');
    if (!dialog || event.key !== 'Tab') return;
    const buttons = [...dialog.querySelectorAll('button:not([hidden]):not([disabled])')].filter(b => b.getClientRects().length);
    if (!buttons.length) return;
    const first = buttons[0], last = buttons.at(-1);
    if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
      event.preventDefault(); last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
      event.preventDefault(); first.focus();
    }
  });

  if (!time) action('btn-import', () => {
    if (!initial.legacy || state.players.length) return;
    if (confirm('Przenieść graczy i punkty z V2? Starej rundy nie można wznowić. Oryginał pozostanie bez zmian.') &&
        commit(initial.legacy)) renderLobby();
  });
  action('btn-continue', () => {
    if (fromV3 && !commit(state)) return;
    resumeRound();
  });

  // Settings only become active when a deal starts.
  function syncSettings(settings) {
    document.querySelectorAll('input[name="impostorInfo"]').forEach(n => { n.checked = n.value === settings.impostorInfo; });
    document.querySelectorAll('input[name="impostorCount"]').forEach(n => { n.checked = n.value === settings.impostorCount; });
    if (time) return time.syncSettings(settings);
    el('impostor-knows-role').checked = settings.impostorKnowsRole !== false;
    document.querySelectorAll('input[name="wordSet"]').forEach(n => {
      const count = Core.poolFor(WORD_SETS, [n.value]).length;
      n.disabled = !count;
      n.checked = !!count && settings.selectedWordSets.includes(n.value);
      el('words-count-' + n.value).textContent = count;
    });
    updateRoleOption();
  }
  function updateRoleOption() {
    if (time) return;
    const active = el('info-none').checked;
    el('impostor-knows-role').disabled = !active;
    el('role-option').hidden = !active;
  }
  document.querySelectorAll('input[name="impostorInfo"]').forEach(n => n.addEventListener('change', updateRoleOption));
  function readSettings() {
    const specific = time ? time.readSettings() : {
      impostorKnowsRole: el('impostor-knows-role').checked,
      selectedWordSets: [...document.querySelectorAll('input[name="wordSet"]:checked')].map(n => n.value)
    };
    const settings = {
      ...specific,
      impostorInfo: document.querySelector('input[name="impostorInfo"]:checked')?.value,
      impostorCount: document.querySelector('input[name="impostorCount"]:checked')?.value
    };
    if (!Core.settingsValid(settings, WORD_SETS)) throw new Error(time
      ? 'Wybierz zakres 0–60 s zawierający czas o podanej dokładności.'
      : 'Wybierz przynajmniej jeden dostępny zestaw haseł.');
    return settings;
  }
  function openSettings(edit) {
    syncSettings(state.settings);
    orderDraft = [];
    el('player-count-section').hidden = edit;
    ['btn-begin-entry', 'back-to-menu'].forEach(id => { el(id).hidden = edit; });
    ['setup-save', 'setup-cancel'].forEach(id => { el(id).hidden = !edit; });
    show('view-setup');
  }
  action('btn-test', () => openSettings(false));
  action('btn-settings', () => openSettings(true));
  action('back-to-menu', () => {
    if (time && !state.players.length) window.location.href = 'index.html';
    else show('view-menu');
  });
  action('setup-cancel', () => { syncSettings(state.settings); renderLobby(); });
  action('setup-save', () => {
    const next = copy(state);
    next.settings = readSettings();
    if (commit(next)) renderLobby();
  });
  document.querySelectorAll('input[name="wordSet"]').forEach(input => input.addEventListener('change', () => {
    if (!document.querySelector('input[name="wordSet"]:checked')) {
      input.checked = true; alert('Zostaw zaznaczony przynajmniej jeden zestaw haseł.');
    }
  }));
  for (let i = 3; i <= 12; i++) {
    const dot = document.createElement('div'); dot.className = 'player-dot'; dot.dataset.value = i; el('playerDots').appendChild(dot);
  }
  function updateSlider() {
    const n = Number(el('playerCount').value);
    el('playerCountValue').textContent = `${n} graczy`;
    document.querySelectorAll('.player-dot').forEach(dot => dot.classList.toggle('active', Number(dot.dataset.value) === n));
  }
  el('playerCount').addEventListener('input', updateSlider);
  action('btn-begin-entry', () => {
    setupDraft = readSettings();
    const total = Math.max(3, Math.min(12, Number(el('playerCount').value) || 5));
    el('order-list').innerHTML = Array.from({ length: total }, (_, i) =>
      `<div class="rowcard"><label for="order-${i}">Osoba ${i + 1}</label><input type="text" id="order-${i}" data-order="${i}" maxlength="40" placeholder="Imię" autocomplete="off"></div>`).join('');
    document.querySelectorAll('[data-order]').forEach((input, i) => { input.value = orderDraft[i] || ''; });
    show('view-order');
  });
  action('order-back', () => {
    orderDraft = [...document.querySelectorAll('[data-order]')].map(input => input.value);
    syncSettings(setupDraft);
    show('view-setup');
  });
  action('order-confirm', () => {
    const names = [...document.querySelectorAll('[data-order]')].map(n => n.value.normalize('NFC').trim());
    const next = Core.emptyState();
    next.settings = { ...setupDraft };
    next.usedWords = [...state.usedWords];
    next.players = names.map(orderName => ({ id: uuid(), orderName, name: '', points: 0 }));
    if (!Core.playersValid(next.players, true)) throw new Error('Wpisz unikalne imiona wszystkich osób (do 40 znaków).');
    if (state.players.length && !confirm('Rozpocząć nową grę? Dotychczasowy skład, punkty i runda zostaną zastąpione.')) return;
    if (commit(Core.createRound(next, WORD_SETS, uuid(), true))) resumeRound();
  });
  function renderEntry() {
    const r = state.round, player = r.players[r.cursor];
    el('entry-index').textContent = r.cursor + 1;
    el('entry-total').textContent = r.players.length;
    el('entry-person').textContent = player.orderName;
    el('entry-name').value = player.name || '';
    el('entry-list').innerHTML = r.players.map((p, i) => `<div class="rowcard"><div class="entry-player">
      ${img(p, 'entry-avatar')}<span class="chip entry-chip">${i + 1}</span><strong class="${p.name ? '' : 'entry-empty'}">${escapeHtml(p.name || '—')}</strong></div></div>`).join('');
    show('view-entry');
  }
  action('entry-confirm', () => {
    if (!commit(Core.recordName(state, el('entry-name').value))) return;
    el('entry-name').blur();
    openSecret();
  });
  el('entry-name').addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.isComposing || e.repeat) return;
    e.preventDefault();
    el('entry-confirm').click();
  });

  // Secret text only enters the DOM after a successful hold.
  function clearHero() {
    clearTimeout(heroTimer); heroTimer = 0;
    el('hero-current').style.transition = 'none';
    el('hero-next').style.transition = 'none';
    el('hero-current').className = 'hero-img is-current';
    el('hero-next').className = 'hero-img';
    el('hero-banner').setAttribute('aria-hidden', 'true');
    el('hero-next-name').textContent = '';
    void el('hero-current').offsetHeight;
    el('hero-current').style.transition = '';
    el('hero-next').style.transition = '';
  }
  function stopHold() {
    holding = null;
    clearTimeout(holdTimer);
    cancelAnimationFrame(holdFrame);
    revealButton.classList.remove('is-pressed');
    revealButton.style.setProperty('--holdp', 0);
  }
  function concealSecret() {
    secretVisible = false; stopHold(); clearHero();
    releaseHandoff();
    const current = state.round?.players[state.round.cursor];
    if (current) setHeroAvatar(el('hero-current'), current);
    el('overlay-secret').querySelector('.modal').classList.remove('secret-impostor');
    el('secret-word-label').hidden = false;
    el('secret-instruction').hidden = false;
    el('secret-show').hidden = false;
    ['secret-value', 'secret-category', 'secret-category-label', 'secret-imp-hint'].forEach(id => { el(id).textContent = ''; });
    el('secret-content').hidden = true;
    el('secret-hide').hidden = true;
    el('secret-show').querySelector('.label').textContent = 'Przytrzymaj, by odsłonić';
    el('secret-show').setAttribute('aria-expanded', 'false');
  }
  function setHeroAvatar(element, player) {
    element.style.backgroundImage = `url("${avatarFor(player)}")`;
  }
  function openSecret() {
    const r = state.round;
    if (!r || !['entry', 'reveal'].includes(r.phase)) return;
    const player = r.players[r.cursor];
    concealSecret();
    el('overlay-secret').scrollTop = 0;
    el('secret-player').textContent = player.name || player.orderName;
    el('secret-pos').textContent = `${r.cursor + 1} / ${r.players.length}`;
    el('hero-next').style.backgroundImage = 'none';
    el('secret-show').setAttribute('aria-label', `Przytrzymaj, by odsłonić rolę: ${player.name || player.orderName}`);
    if (!el('overlay-secret').classList.contains('show')) overlay('overlay-secret', true);
    else el('secret-show').focus({ preventScroll: true });
  }
  function revealSecret() {
    if (activeDialog !== 'overlay-secret' || secretVisible || document.hidden || !store.sync()) return;
    const secret = Core.secretFor(state), r = state.round;
    const isImp = secret.role === 'impostor', hasClue = isImp && secret.info !== 'none';
    secretVisible = true;
    stopHold();
    el('secret-word-label').hidden = isImp;
    el('secret-value').hidden = isImp;
    el('secret-value').textContent = isImp ? '' : secret.value;
    el('secret-imp-hint').hidden = !isImp;
    el('secret-imp-hint').textContent = isImp ? 'Jesteś impostorem!' : '';
    el('secret-category-label').hidden = !hasClue;
    el('secret-category').hidden = !hasClue;
    const labels = time ? { hint: 'Maska czasu:', category: 'Przedział czasu:' }
      : { hint: 'Podpowiedź:', category: 'Kategoria hasła:' };
    el('secret-category-label').textContent = hasClue ? labels[secret.info] : '';
    el('secret-category').textContent = hasClue ? secret.value : '';
    el('secret-content').hidden = false;
    el('overlay-secret').querySelector('.modal').classList.toggle('secret-impostor', isImp);
    el('secret-instruction').hidden = true;
    el('secret-show').hidden = true;
    el('secret-show').setAttribute('aria-expanded', 'true');
    el('secret-hide').hidden = false;
    vibrate(15);
    const next = r.players[r.cursor + 1];
    if (next) heroTimer = setTimeout(() => {
      if (!secretVisible || state.round !== r) return;
      setHeroAvatar(el('hero-next'), next);
      el('hero-next').className = 'hero-img from-right';
      void el('hero-next').offsetHeight;
      el('hero-current').classList.add('to-left');
      el('hero-next').classList.add('enter');
      el('hero-next-name').textContent = next.name || next.orderName;
      el('hero-banner').setAttribute('aria-hidden', 'false');
    }, 1200);
  }
  // Track one specific pointer/key and one player. A cancelled gesture cannot resume later.
  const revealButton = el('secret-show');
  function startHold(input) {
    if (activeDialog !== 'overlay-secret' || secretVisible || holding || document.hidden) return;
    holding = input;
    revealButton.classList.add('is-pressed');
    // Measure from contact. A delayed first paint must not extend the required hold.
    const start = performance.now();
    holdTimer = setTimeout(() => {
      if (holding !== input) return;
      if (document.hidden) return stopHold();
      revealSecret();
    }, HOLD_MS);
    function frame(time) {
      if (holding !== input) return;
      if (document.hidden) return stopHold();
      const progress = Math.min(1, Math.max(0, time - start) / HOLD_MS);
      revealButton.style.setProperty('--holdp', Math.round(progress * 100));
      if (progress < 1) holdFrame = requestAnimationFrame(frame);
    }
    holdFrame = requestAnimationFrame(frame);
  }
  function samePointer(e) {
    return holding?.pointerId !== undefined && (e.pointerId === undefined || e.pointerId === holding.pointerId);
  }
  revealButton.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.isPrimary === false || secretVisible || holding) return;
    e.preventDefault();
    revealButton.focus({ preventScroll: true });
    try { revealButton.setPointerCapture?.(e.pointerId); } catch { /* document still receives pointerup */ }
    // Measure before moving the face. A stationary finger at the top must stay inside.
    startHold({ pointerId: e.pointerId, bounds: revealButton.getBoundingClientRect() });
  });
  const release = e => { if (samePointer(e)) stopHold(); };
  document.addEventListener('pointerup', release, true);
  document.addEventListener('pointercancel', release, true);
  revealButton.addEventListener('lostpointercapture', release);
  revealButton.addEventListener('pointerleave', e => {
    if (samePointer(e) && !revealButton.hasPointerCapture?.(e.pointerId)) stopHold();
  });
  revealButton.addEventListener('pointermove', e => {
    if (!samePointer(e)) return;
    const rect = holding.bounds;
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) stopHold();
  });
  revealButton.addEventListener('contextmenu', e => e.preventDefault());
  revealButton.addEventListener('keydown', e => {
    if (![' ', 'Enter'].includes(e.key)) return;
    e.preventDefault();
    if (!e.repeat) startHold({ key: e.key });
  });
  document.addEventListener('keyup', e => { if (holding?.key && holding.key === e.key) stopHold(); });
  revealButton.addEventListener('blur', () => { if (holding) stopHold(); });
  // Touch can synthesize a click on the new button underneath the original finger.
  // Require a fresh press on this button, except for keyboard and assistive activation.
  const handoffButton = el('secret-hide');
  let handoffPointer = null;
  function releaseHandoff() {
    handoffPointer = null;
    handoffButton.classList.remove('is-pressed');
  }
  handoffButton.addEventListener('pointerdown', e => {
    if (!secretVisible || e.button !== 0 || e.isPrimary === false) return;
    handoffPointer = e.pointerId;
    handoffButton.classList.add('is-pressed');
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture']) {
    handoffButton.addEventListener(type, e => {
      if (e.pointerId !== handoffPointer) return;
      handoffButton.classList.remove('is-pressed');
      if (type === 'pointercancel') handoffPointer = null;
    });
  }
  action('secret-hide', event => {
    if (!secretVisible || ((event.detail > 0 || event.pointerType) && handoffPointer === null)) return;
    releaseHandoff();
    const next = Core.advanceReveal(state);
    if (!commit(next)) return;
    if (next.round.phase === 'reveal') {
      // Keep the dialog in place between players and reuse the incoming avatar layer.
      if (el('hero-next').classList.contains('enter')) {
        const outgoing = el('hero-current'), incoming = el('hero-next');
        outgoing.id = 'hero-swap'; incoming.id = 'hero-current'; outgoing.id = 'hero-next';
      }
      openSecret();
      return;
    }
    concealSecret();
    overlay('overlay-secret', false);
    if (!time && next.round.phase === 'playing') startAnimation();
    else resumeRound();
  });
  function protectSecret() {
    if (activeDialog === 'overlay-secret') concealSecret();
    if (activeDialog === 'overlay-result') hideReview();
  }
  window.addEventListener('blur', protectSecret);
  window.addEventListener('pagehide', protectSecret);
  document.addEventListener('visibilitychange', () => { if (document.hidden) protectSecret(); });

  function startAnimation() {
    clearTimeout(wheelTimer);
    const token = ++wheelToken, r = state.round;
    const target = r.players.findIndex(p => p.id === r.starterId);
    el('start-wheel').innerHTML = r.players.map(p => `<div class="p"><div class="start-player">${img(p, 'start-avatar')}<span class="n">${escapeHtml(p.name)}</span></div></div>`).join('');
    show('view-start');
    const items = [...el('start-wheel').children];
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let step = 0;
    const steps = items.length * 2 + target + 1;
    const baseDelay = 20;
    const slowdown = 2 * (2700 - (steps - 1) * baseDelay) / ((steps - 1) * steps);
    function tick() {
      if (token !== wheelToken) return;
      items.forEach(n => n.classList.remove('active'));
      items[reduce ? target : step % items.length].classList.add('active');
      step++;
      if (!reduce && step < steps) wheelTimer = setTimeout(tick, baseDelay + slowdown * step);
      else wheelTimer = setTimeout(() => { if (token === wheelToken) { vibrate(30); renderLobby(); } }, 300);
    }
    tick();
  }
  function renderStats() {
    el('stats-head').innerHTML = '<tr><th scope="col">Gracz</th><th scope="col">Punkty</th></tr>';
    el('stats-body').innerHTML = state.players.map(p => `<tr class="rowcard"><td><div class="player">${img(p, 'stat-ava')}
      <span class="name">${escapeHtml(p.name)}</span></div></td><td>${p.points}</td></tr>`).join('');
    const r = state.round;
    if (!time) {
      const starter = r && (state.players.find(p => p.id === r.starterId) || r.players.find(p => p.id === r.starterId));
      el('starter-name').textContent = starter?.name || '–';
    }
    el('btn-new-round').textContent = !r ? 'Rozdaj role' : time ? 'Zakończ rundę' : 'Nowa gra';
  }
  function renderLobby() {
    renderStats();
    timer?.reset();
    show('view-lobby');
  }
  function resumeRound() {
    const r = state.round;
    if (!r || r.phase === 'playing') return renderLobby();
    if (r.phase === 'entry') {
      renderEntry();
      if (r.players[r.cursor].name) openSecret();
    } else {
      renderLobby();
      openSecret();
    }
  }
  // When neither team knows its role, the group can verify the vote before scoring it.
  function hideReview() {
    if (time) return;
    el('round-roles').replaceChildren();
    el('round-roles').hidden = true;
    el('review-toggle').textContent = 'Pokaż role po głosowaniu';
    el('review-toggle').setAttribute('aria-expanded', 'false');
  }
  if (!time) action('review-toggle', () => {
    const r = state.round;
    if (r?.knowsRole !== false || r.id !== resultRoundId) return;
    const panel = el('round-roles');
    if (!panel.hidden) return hideReview();
    const names = r.players.filter(p => r.impostorIds.includes(p.id)).map(p => p.name);
    for (const text of [
      (names.length === 1 ? 'Impostor' : 'Impostorzy') + ' — ' + names.join(', '),
      'Hasło impostora — ' + r.impostorWord.word,
      'Hasło graczy — ' + r.word.word
    ]) {
      const line = document.createElement('div');
      line.textContent = text;
      panel.appendChild(line);
    }
    panel.hidden = false;
    el('review-toggle').textContent = 'Ukryj role';
    el('review-toggle').setAttribute('aria-expanded', 'true');
  });
  action('btn-new-round', () => {
    if (!state.round) {
      if (commit(Core.createRound(state, WORD_SETS, uuid()))) resumeRound();
      return;
    }
    if (state.round.phase !== 'playing') return;
    resultRoundId = state.round.id;
    if (!time) el('result-review').hidden = state.round.knowsRole !== false;
    overlay('overlay-result', true);
  });
  function submitResult(won) {
    const next = Core.settleAndDeal(state, resultRoundId, won, WORD_SETS, uuid());
    if (!commit(next)) return;
    resultRoundId = null;
    overlay('overlay-result', false);
    resumeRound();
  }
  action('res-yes', () => submitResult(true));
  action('res-no', () => submitResult(false));
  action('res-cancel', () => { resultRoundId = null; overlay('overlay-result', false); });

  // Roster editing and resets only affect a private draft until Save.
  function renderManage() {
    el('manage-list').innerHTML = manageDraft.map((p, i) => `<div class="rowcard manage-row"><div class="chip">${i + 1}</div>
      ${img(p, 'manage-avatar')}<input data-name="${i}" aria-label="Nazwa gracza ${i + 1}" maxlength="40" value="${escapeHtml(p.name)}">
      <button class="icon" data-up="${i}" aria-label="Przesuń gracza ${i + 1} wyżej" ${i === 0 ? 'disabled' : ''}>↑</button>
      <button class="icon" data-down="${i}" aria-label="Przesuń gracza ${i + 1} niżej" ${i === manageDraft.length - 1 ? 'disabled' : ''}>↓</button>
      <button class="icon danger" data-del="${i}" aria-label="Usuń gracza ${i + 1}" ${manageDraft.length <= 3 ? 'disabled' : ''}>✕</button></div>`).join('');
  }
  action('btn-manage', () => {
    if (state.round && state.round.phase !== 'playing') return;
    manageDraft = copy(state.players); resetHistoryDraft = false;
    el('manage-name').value = ''; renderManage(); show('view-manage');
  });
  el('manage-list').addEventListener('input', e => {
    const index = Number(e.target.dataset.name);
    if (manageDraft && Number.isInteger(index) && manageDraft[index]) manageDraft[index].name = e.target.value;
  });
  el('manage-list').addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button || !manageDraft) return;
    const d = button.dataset;
    if (d.del !== undefined) {
      if (manageDraft.length <= 3) return alert('Potrzeba co najmniej 3 graczy.');
      const i = Number(d.del);
      if (confirm(`Usunąć gracza ${manageDraft[i].name}?`)) manageDraft.splice(i, 1);
    } else {
      const i = Number(d.up ?? d.down), j = i + (d.up !== undefined ? -1 : 1);
      if (j >= 0 && j < manageDraft.length) [manageDraft[i], manageDraft[j]] = [manageDraft[j], manageDraft[i]];
    }
    renderManage();
  });
  action('manage-add', () => {
    const name = el('manage-name').value.normalize('NFC').trim();
    if (!name || name.length > 40) return alert('Podaj nazwę od 1 do 40 znaków.');
    if (manageDraft.length >= 12) return alert('Maksymalnie 12 graczy.');
    if (manageDraft.some(p => [p.name, p.orderName].some(value => Core.nameKey(value) === Core.nameKey(name))))
      return alert('To imię już istnieje.');
    manageDraft.push({ id: uuid(), name, orderName: name, points: 0 });
    el('manage-name').value = '';
    renderManage();
  });
  action('manage-save', () => {
    const players = manageDraft.map(p => ({ ...p, name: p.name.normalize('NFC').trim() }));
    const next = Core.replacePlayers(state, players);
    if (resetHistoryDraft) next.usedWords = [];
    if (!commit(next)) return;
    manageDraft = null;
    renderLobby();
  });
  action('manage-cancel', () => { manageDraft = null; resetHistoryDraft = false; renderLobby(); });
  action('reset-stats', () => {
    if (confirm('Wyzerować punkty po zapisaniu zmian?')) {
      manageDraft.forEach(p => { p.points = 0; });
      renderManage();
    }
  });
  action('reset-words', () => {
    const what = time ? 'czasów' : 'haseł';
    if (confirm('Wyczyścić historię ' + what + ' po zapisaniu zmian?')) resetHistoryDraft = true;
  });

  updateMenu();
  updateSlider();
  if (time && !state.players.length) openSettings(false);
  else {
    syncSettings(state.settings);
    show('view-menu');
  }
})();
