// Local browser audio only. Store a preference, never session or operational data.
export function nyraSoundKey(session) {
  const id = session?.user?.id;
  return id === undefined || id === null ? null : `aegis-nyra-sound:v1:${encodeURIComponent(String(id))}`;
}

export function readNyraSound(key, storage = globalThis.localStorage) {
  try { return !key || storage?.getItem(key) !== 'muted'; } catch { return true; }
}

export function saveNyraSound(key, wanted, storage = globalThis.localStorage) {
  try { if (key) storage?.setItem(key, wanted ? 'enabled' : 'muted'); } catch { /* browser storage may be unavailable */ }
}

export function createNyraTone(getAudioContext = () => globalThis.AudioContext || globalThis.webkitAudioContext,
  { wanted: initial = true, persist = () => {} } = {}) {
  let context = null, wanted = initial, generation = 0, unlocking = null;
  const listeners = new Set(), oscillators = new Set(), pending = new Set();
  const enabled = () => Boolean(wanted && context?.state === 'running');
  const status = () => ({ wanted, ready: enabled() });
  const notify = () => listeners.forEach(fn => fn(status()));
  function stop() {
    pending.clear();
    for (const oscillator of oscillators) { try { oscillator.stop(); } catch { /* already ended */ } }
    oscillators.clear();
  }
  function playNow() {
    if (!enabled()) return false;
    try {
      const oscillator = context.createOscillator(), gain = context.createGain(), now = context.currentTime;
      oscillator.type = 'sine'; oscillator.frequency.setValueAtTime(660, now);
      gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(.07, now + .015);
      gain.gain.exponentialRampToValueAtTime(.001, now + .18);
      oscillator.connect(gain); gain.connect(context.destination);
      oscillators.add(oscillator);
      oscillator.onended = () => { oscillators.delete(oscillator); oscillator.disconnect(); gain.disconnect(); };
      oscillator.start(now); oscillator.stop(now + .2);
      return true;
    } catch { return false; }
  }
  function setPreference(value, save = true) {
    generation++;
    wanted = value === true;
    if (!wanted) stop();
    if (save) persist(wanted);
    notify();
  }
  const api = {
    enabled, status,
    subscribe(fn) { listeners.add(fn); fn(status()); return () => listeners.delete(fn); },
    setPreference,
    async unlock() {
      if (!wanted) return false;
      if (enabled()) return true;
      if (unlocking) return unlocking;
      const request = generation;
      unlocking = (async () => {
        try {
          const Audio = getAudioContext();
          if (!Audio) return false;
          if (!context || context.state === 'closed') context = new Audio({ latencyHint: 'interactive' });
          const audio = context;
          audio.onstatechange = notify;
          await audio.resume();
          if (request !== generation || context !== audio || !enabled()) return false;
          // A blocked new-live tone can run once when the first permitted gesture unlocks audio.
          for (const id of pending) { pending.delete(id); playNow(); }
          return true;
        } catch { return false; }
        finally { notify(); }
      })();
      const active = unlocking;
      try { return await active; } finally { if (unlocking === active) unlocking = null; }
    },
    enable() { setPreference(true); return api.unlock(); },
    disable() { setPreference(false); },
    play(id) {
      if (!wanted) return false;
      if (enabled()) return playNow();
      if (id) { pending.add(id); while (pending.size > 40) pending.delete(pending.values().next().value); }
      return false;
    },
    pause() {
      generation++; stop(); unlocking = null;
      const old = context; context = null;
      if (old) { old.onstatechange = null; void old.close().catch(() => {}); }
      notify();
    },
    close() { api.pause(); listeners.clear(); },
  };
  return api;
}
