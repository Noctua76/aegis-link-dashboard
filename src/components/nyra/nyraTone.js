// Local, opt-in NYRA sound only. No audio file, provider, microphone or network.
export function createNyraTone(getAudioContext = () => globalThis.AudioContext || globalThis.webkitAudioContext) {
  let context = null, wanted = false, generation = 0;
  const listeners = new Set(), oscillators = new Set();
  const enabled = () => Boolean(wanted && context?.state === 'running');
  const notify = () => listeners.forEach(fn => fn(enabled()));
  function disable() {
    generation++;
    wanted = false;
    for (const oscillator of oscillators) { try { oscillator.stop(); } catch { /* already ended */ } }
    oscillators.clear();
    notify();
  }
  return {
    enabled,
    subscribe(fn) { listeners.add(fn); fn(enabled()); return () => listeners.delete(fn); },
    async enable() {
      const request = ++generation;
      try {
        const Audio = getAudioContext();
        if (!Audio) return false;
        if (!context || context.state === 'closed') context = new Audio({ latencyHint: 'interactive' });
        context.onstatechange = notify;
        await context.resume();
        if (request !== generation) return false;
        wanted = context.state === 'running';
      } catch { wanted = false; }
      notify();
      return enabled();
    },
    disable,
    play() {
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
      } catch { disable(); return false; }
    },
    close() { disable(); listeners.clear(); const old = context; context = null; if (old) { old.onstatechange = null; void old.close().catch(() => {}); } },
  };
}
