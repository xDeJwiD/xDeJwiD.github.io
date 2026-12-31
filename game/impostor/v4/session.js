/* A primary save and its latest validated copy per mode. Never write to older versions. */
window.createGameStore = function (core, sets, makeId, notice, onExternalChange) {
  'use strict';
  const key = core.STORAGE_KEY, backupKey = key + '_backup';
  // Watch the backup for external changes only while there is no usable primary.
  let lastRaw = null, fallbackRaw, available = true;
  const memoryWarning = 'Pamięć przeglądarki jest niedostępna. Możesz grać dalej, ale nie odświeżaj strony.';
  function read(name) {
    try { return window.localStorage.getItem(name); }
    catch {
      available = false;
      notice(memoryWarning);
      return null;
    }
  }

  function parse(raw, convert) {
    if (!raw) return null;
    try { return convert(JSON.parse(raw), sets, makeId); }
    catch { return null; }
  }

  function saveCopy(raw, primary = raw) {
    // A competing tab may already have published a newer primary and copy.
    if (read(key) !== primary) return available ? '' : memoryWarning;
    try { window.localStorage.setItem(backupKey, raw); }
    catch { return 'Gra została zapisana, ale nie udało się zaktualizować kopii zapasowej.'; }
    return '';
  }

  function readSession(raw) {
    lastRaw = raw;
    const current = parse(raw, core.validateSave);
    if (current) {
      fallbackRaw = undefined;
      // Protect sessions created before backups were introduced, too.
      const clean = JSON.stringify(current);
      if (read(backupKey) !== clean && available) return { current, warning: saveCopy(clean, raw) };
      return { current };
    }

    fallbackRaw = read(backupKey);
    const restored = parse(fallbackRaw, core.validateSave);
    if (!restored) return { current: null };
    const message = 'Odzyskano grę z kopii zapasowej.';
    const clean = JSON.stringify(restored);
    // Do not repair over a newer game that another tab just committed.
    if (read(key) === raw && available && read(backupKey) === fallbackRaw) {
      try {
        window.localStorage.setItem(key, clean);
        lastRaw = clean;
        fallbackRaw = undefined;
      } catch {
        return { current: restored, warning: message + ' Nie udało się przywrócić głównego zapisu.' };
      }
    }
    return { current: restored, warning: message };
  }

  function load() {
    const raw = read(key);
    if (!available) return {};
    const { current, warning } = readSession(raw);
    if (warning) notice(warning);
    if (current || raw !== null) {
      if (!current && available) notice('Nie udało się odczytać zapisu V4. Możesz rozpocząć nową grę.');
      return { current };
    }
    if (!available) return {};
    if (fallbackRaw !== null) notice('Nie udało się odczytać kopii zapasowej V4.');
    const previous = read(core.V3_KEY);
    if (!available) return {};
    if (previous !== null) {
      const current = parse(previous, core.migrateV3);
      if (current) return { current, migrated: true };
      notice('Nie udało się przenieść zapisu V3. Oryginał pozostał bez zmian.');
    }
    if (core.V3_KEY === 'impostorParty_v3') {
      return { legacy: parse(read('impostorParty_v10'), core.migrateLegacy) };
    }
    return {};
  }

  // Read the latest value, not event.newValue: storage events may be queued while a tab sleeps.
  function sync() {
    if (!available) return true;
    const raw = read(key);
    if (raw === lastRaw && (fallbackRaw === undefined || read(backupKey) === fallbackRaw)) return true;
    if (!available) return true;
    const { current, warning } = readSession(raw);
    onExternalChange(current);
    if (warning) notice(warning);
    else if (current) notice('Gra zmieniła się w innej karcie. Wybierz „Kontynuuj”, aby wrócić do aktualnej rundy.');
    else if (raw === null) notice('Zapis gry został usunięty w innej karcie.');
    else notice('Zapis z innej karty jest nieprawidłowy. Możesz rozpocząć nową grę.');
    return false;
  }

  function write(next) {
    const valid = core.validateSave(next, sets);
    if (!valid) {
      notice('Nie można zapisać nieprawidłowego stanu gry. Poprzedni zapis pozostał bez zmian.');
      return false;
    }
    if (!sync()) return false;
    if (available) {
      const raw = JSON.stringify(valid);
      try {
        window.localStorage.setItem(key, raw);
      } catch {
        // Keep playing in memory. Retry next time in case storage was temporarily full.
        notice('Nie udało się zapisać gry. Możesz grać dalej, ale nie zamykaj ani nie odświeżaj tej strony.');
        return true;
      }
      lastRaw = raw;
      fallbackRaw = undefined;
      notice(saveCopy(raw));
    }
    return true;
  }

  window.addEventListener('storage', e => {
    if (e.key === key || e.key === backupKey || e.key === null) sync();
  });
  window.addEventListener('pageshow', sync);
  window.addEventListener('focus', sync);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
  return { load, sync, write };
};
