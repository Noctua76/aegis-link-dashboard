// The approved, unmodified recording. No synthetic oscillator or generated substitute.
export const NYRA_RING_URL = new URL('../../assets/nyra-incoming-video-call.wav', import.meta.url).href;
export const NYRA_RING_PERIOD_MS = 10000; // Original file rings at 0s and 5s; duration 7s.
export function nyraSoundKey(session) { const id=session?.user?.id;return id==null?null:`aegis-nyra-sound:v1:${encodeURIComponent(String(id))}`; }
export function readNyraSound(key,storage=globalThis.localStorage){try{return !key||storage?.getItem(key)!=='muted';}catch{return true;}}
export function saveNyraSound(key,wanted,storage=globalThis.localStorage){try{if(key)storage?.setItem(key,wanted?'enabled':'muted');}catch{/* preference storage may be unavailable */}}
export function createNyraTone(getAudioContext = () => globalThis.AudioContext || globalThis.webkitAudioContext, {
  wanted: initial = true,
  persist = () => {},
  load = async () => {
    const response = await fetch(NYRA_RING_URL);
    if (!response.ok) throw Error('NYRA_SOUND_UNAVAILABLE');
    return response.arrayBuffer();
  },
  locks = globalThis.navigator?.locks,
  lockName = 'aegis-nyra-ring',
  clock = globalThis,
  canPlay = () => true,
} = {}) {
  let context = null, buffer = null, unlocking = null, blocked = false, wanted = initial;
  let source = null, timer = null, lease = null, lockRequest = null;
  let testRun = null, testState = 'idle';
  const calls = new Set(), listeners = new Set();
  const audioReady = () => Boolean(context?.state === 'running' && buffer);
  const enabled = () => wanted && audioReady();
  const status = () => ({ wanted, ready: enabled(), blocked, ringing: Boolean(source), pending: calls.size > 0, testState });
  const notify = () => listeners.forEach(fn => fn(status()));

  function halt() {
    clock.clearTimeout(timer);
    timer = null;
    if (!source) return;
    const node = source;
    source = null;
    node.onended = null;
    try { node.stop(); } catch { /* The source may have already ended. */ }
    node.disconnect();
  }

  function release() {
    lockRequest = null;
    const held = lease;
    lease = null;
    held?.release();
  }

  function acquire(manual = false) {
    if (lease) return Promise.resolve('granted');
    if (!locks) {
      // Preserve the single focused-tab behavior for automatic playback without Web Locks.
      if (!manual && globalThis.document?.hasFocus?.() === false) return Promise.resolve('unavailable');
      lease = { release() {} };
      return Promise.resolve('granted');
    }
    if (lockRequest) return lockRequest.result;

    let resolve;
    const request = { result: new Promise(done => { resolve = done; }) };
    lockRequest = request;
    const failed = () => {
      if (lockRequest === request) lockRequest = null;
      resolve('unavailable');
    };
    try {
      void locks.request(lockName, { ifAvailable: true }, lock => {
        if (lockRequest !== request || !canPlay() || (!testRun && (!wanted || !calls.size))) {
          failed();
          return;
        }
        lockRequest = null;
        if (!lock) {
          resolve('busy');
          return;
        }
        return new Promise(release => {
          lease = { release };
          resolve('granted');
        });
      }).catch(failed);
    } catch {
      failed();
    }
    return request.result;
  }

  function queue(delay) {
    timer = clock.setTimeout(() => {
      timer = null;
      schedule();
    }, delay);
  }

  function completeTest(result) {
    testRun = null;
    testState = result;
    if (!locks) release();
    if (wanted && calls.size && canPlay()) {
      if (result === 'idle') queue(Math.max(0, NYRA_RING_PERIOD_MS - buffer.duration * 1000));
      else schedule();
    } else release();
    notify();
  }

  function playNow(manual) {
    if (!audioReady() || !canPlay() || source) return false;
    try {
      const node = context.createBufferSource();
      source = node;
      node.buffer = buffer;
      node.connect(context.destination);
      node.onended = () => {
        if (source !== node) return;
        source = null;
        node.disconnect();
        if (manual) completeTest('idle');
        else notify();
      };
      node.start();
      return true;
    } catch {
      halt();
      return false;
    }
  }

  function startAutomatic() {
    if (!lease || timer !== null || testRun || !calls.size || !enabled() || !canPlay()) return;
    if (!source && playNow(false)) notify();
    queue(NYRA_RING_PERIOD_MS);
  }

  function schedule() {
    if (testRun || !calls.size || !enabled() || !canPlay()) return;
    if (lease) startAutomatic();
    else {
      const acquiring = acquire();
      if (lease) startAutomatic();
      else void acquiring.then(result => { if (result === 'granted') startAutomatic(); });
    }
  }

  function unlock(force = false) {
    if ((!wanted && !force) || !canPlay()) return Promise.resolve(false);
    if (audioReady()) {
      schedule();
      return Promise.resolve(true);
    }
    if (unlocking) return unlocking.result;

    const operation = {};
    unlocking = operation;
    const run = async () => {
      try {
        const Audio = getAudioContext();
        if (!Audio) throw Error('NYRA_AUDIO_CONTEXT_UNAVAILABLE');
        if (!context || context.state === 'closed') {
          buffer = null;
          context = new Audio({ latencyHint: 'interactive' });
        }
        const audio = context;
        audio.onstatechange = notify;
        await audio.resume();
        if (unlocking !== operation || !canPlay()) return false;
        let decoded = buffer;
        if (!decoded) {
          const bytes = await load();
          if (unlocking !== operation || !canPlay()) return false;
          decoded = await audio.decodeAudioData(bytes);
        }
        if (unlocking !== operation || audio !== context || !canPlay()) return false;
        buffer = decoded;
        blocked = !audioReady();
        notify();
        schedule();
        return !blocked;
      } catch {
        if (unlocking === operation) {
          blocked = true;
          notify();
        }
        return false;
      }
    };
    operation.result = run().finally(() => { if (unlocking === operation) unlocking = null; });
    return operation.result;
  }

  function cancelPlayback() {
    unlocking = null;
    testRun = null;
    testState = 'idle';
    halt();
    release();
  }

  const api = {
    enabled, status, unlock,
    subscribe(fn) {
      listeners.add(fn);
      fn(status());
      return () => listeners.delete(fn);
    },
    setPreference(value, save = true) {
      wanted = value === true;
      if (!wanted) cancelPlayback();
      if (save) persist(wanted);
      notify();
      if (wanted) schedule();
    },
    enable() { api.setPreference(true); return unlock(); },
    disable() { api.setPreference(false); },
    setCalls(ids) {
      calls.clear();
      for (const id of ids) calls.add(id);
      if (!calls.size && !testRun) {
        halt();
        release();
      } else schedule();
      notify();
    },
    play(id) {
      if (id) calls.add(id);
      schedule();
      return Boolean(source);
    },
    async test() {
      if (testRun || !canPlay()) return false;
      const attempt = {};
      testRun = attempt;
      testState = 'starting';
      halt();
      notify();
      // Resume during the trusted gesture. A source may start only after both permissions resolve.
      const unlocked = unlock(true);
      const lockResult = await acquire(true);
      if (testRun !== attempt) return false;
      if (lockResult !== 'granted') {
        completeTest(lockResult);
        return false;
      }
      const ready = await unlocked;
      if (testRun !== attempt) return false;
      if (!ready || !playNow(true)) {
        completeTest('unavailable');
        return false;
      }
      testState = 'playing';
      notify();
      return true;
    },
    pause() {
      calls.clear();
      cancelPlayback();
      const old = context;
      context = null;
      buffer = null;
      blocked = false;
      if (old) {
        old.onstatechange = null;
        void old.close().catch(() => {});
      }
      notify();
    },
    close() { api.pause(); listeners.clear(); },
  };
  return api;
}
