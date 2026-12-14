import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { canReceiveNyraLive, confirmedLive, createNyraTracker, nyraScope, parseNyraFeed, nyraTime, NYRA_CARD_LIMIT, NYRA_SEEN_LIMIT } from '../src/components/nyra/nyraLive.js';
import { createNyraTone, nyraSoundKey, readNyraSound, saveNyraSound } from '../src/components/nyra/nyraTone.js';

const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const capture = (n = 1, extra = {}) => ({ id: id(n), mode: 'LIVE', connection_state: 'CONNECTED', recording_state: 'RECORDING', site_name: 'Synthetic ALD', guard_name: 'Synthetic Guard', started_at: '2026-12-14T08:45:00Z', ...extra });
const session = () => ({ session_token: 'SYNTHETIC-ONLY', user: { id: 11, company_id: 1, effective_company_id: 1, role: 'supervisor', access_mode: 'standard', permissions: ['shift_reports.view', 'shift_reports.live_view'] } });

test('NYRA requires an authenticated, verified, standard user and both existing view permissions', () => {
  assert.equal(canReceiveNyraLive(session(), true), true);
  for (const s of [null, { ...session(), session_token: null }, { ...session(), user: { ...session().user, permissions: ['shift_reports.view'] } },
    { ...session(), user: { ...session().user, permissions: ['shift_reports.live_view'] } },
    { ...session(), user: { ...session().user, access_mode: 'read_only' } },
    { ...session(), user: { ...session().user, tenant_context_active: true, tenant_context_can_mutate: false } }]) assert.equal(canReceiveNyraLive(s, true), false);
  assert.equal(canReceiveNyraLive(session(), false), false);
});

test('scope changes on tenant, session, actor, permission version, role and Preview transitions', () => {
  const s = session(), original = nyraScope(s);
  for (const change of [{ id: 12 }, { effective_company_id: 2 }, { tenant_context_company_id: 2 }, { permissions: [] }, { authorization_version: 2 }, { role: 'viewer' }, { access_mode: 'read_only' }]) assert.notEqual(nyraScope({ ...s, user: { ...s.user, ...change } }), original);
  assert.notEqual(nyraScope({ ...s, session_token: 'SYNTHETIC-SECOND' }), original);
  assert.notEqual(nyraScope(s, false), original);
});

test('only authoritative connected recording creates an initial notification', () => {
  const t = createNyraTracker();
  for (const c of [capture(1, { recording_state: 'STARTING' }), capture(1, { connection_state: 'DISCONNECTED' }), capture(1, { recording_state: 'STOPPED' })]) assert.deepEqual(t.observe([c]), { cards: [], newLive: [] });
  assert.deepEqual(t.observe([capture()]).newLive, [id(1)]);
  assert.equal(confirmedLive(capture(1, { recording_state: 'INTERRUPTED' })), false);
});

test('repeated polling and a new room for the same reconnected capture update one card without replay', () => {
  const t = createNyraTracker(); t.observe([capture()]);
  assert.deepEqual(t.observe([capture()]).newLive, []);
  t.observe([capture(1, { connection_state: 'DISCONNECTED', recording_state: 'INTERRUPTED' })]);
  const out = t.observe([capture(1, { live_room_id: 'changed-room', guard_name: 'Updated authorized name' })]);
  assert.equal(out.cards.length, 1); assert.equal(out.cards[0].guard_name, 'Updated authorized name'); assert.deepEqual(out.newLive, []);
});

test('two authorized users independently receive every new capture once', () => {
  const a = createNyraTracker(), b = createNyraTracker();
  for (const t of [a, b]) {
    assert.deepEqual(t.observe([capture(), capture(2)]).newLive, [id(1), id(2)]);
    assert.deepEqual(t.observe([capture(), capture(2)]).newLive, []);
    assert.deepEqual(t.observe([capture(2), capture(3)]).newLive, [id(3)]);
  }
});

test('missing telemetry or disappearance is unconfirmed, never fabricated completion', () => {
  const t = createNyraTracker(); t.observe([capture()]);
  const out = t.observe([]);
  assert.equal(out.cards.length, 1); assert.equal(out.cards[0].unconfirmed, true); assert.equal(out.cards[0].recording_state, 'RECORDING');
  assert.deepEqual(t.observe([capture()]).newLive, []);
});

test('explicit completion retains the original source time and report reference', () => {
  const t = createNyraTracker(); t.observe([capture()]);
  const c = t.observe([capture(1, { recording_state: 'STOPPED', connection_state: 'DISCONNECTED', report_id: 6, stopped_at: '2026-12-14T08:46:00Z' })]).cards[0];
  assert.equal(c.started_at, '2026-12-14T08:45:00Z'); assert.equal(c.report_id, 6); assert.equal(c.unconfirmed, false);
});

test('disabling the feature removes notifications while unchanged old captures cannot replay', () => {
  const t = createNyraTracker(); t.observe([capture()]); assert.deepEqual(t.observe([], false), { cards: [], newLive: [] });
  assert.deepEqual(t.observe([capture()]).newLive, []);
  t.clear(); assert.deepEqual(t.size(), { cards: 0, seen: 0 });
});

test('malformed or unavailable telemetry is rejected rather than confirmed empty', () => {
  for (const data of [{}, { status: 'error', enabled: true, captures: [] }, { status: 'ok', enabled: true, captures: null }, { status: 'ok', enabled: true, captures: Array(51).fill(capture()) }]) assert.throws(() => parseNyraFeed(data, 1), /NYRA_TELEMETRY_UNAVAILABLE/);
});

test('feed filters duplicate ids, foreign-company data, record-only and invalid entries', () => {
  const out = parseNyraFeed({ status: 'ok', enabled: true, captures: [null, capture(), capture(), capture(2, { company_id: 2 }), capture(3, { mode: 'RECORD' }), capture(4, { id: 'invalid' })] }, 1);
  assert.deepEqual(out.captures.map(c => c.id), [id(1)]);
});

test('long sessions have bounded notification and deduplication memory', () => {
  const t = createNyraTracker();
  for (let n = 1; n <= 10000; n++) t.observe([capture(n)]);
  assert.deepEqual(t.size(), { cards: NYRA_CARD_LIMIT, seen: NYRA_SEEN_LIMIT });
});

test('unknown source times remain unknown and valid times use a 24-hour clock', () => {
  assert.equal(nyraTime(null), 'Άγνωστη ώρα'); assert.equal(nyraTime('invalid'), 'Άγνωστη ώρα'); assert.match(nyraTime('2026-12-14T08:45:00Z'), /^\d{2}:\d{2}$/);
});

class Audio {
  static starts = 0;
  constructor() { this.state = 'suspended'; this.currentTime = 0; this.destination = {}; }
  async resume() { this.state = 'running'; }
  async close() { this.state = 'closed'; }
  createGain() { return { gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, disconnect() {} }; }
  createOscillator() { return { frequency: { setValueAtTime() {} }, connect() {}, disconnect() {}, start() { Audio.starts++; }, stop() {} }; }
}

test('default sound preference is on; each newly confirmed capture creates one short local oscillator after audio unlock', async () => {
  Audio.starts = 0; const t = createNyraTracker(), tone = createNyraTone(() => Audio);
  assert.equal(tone.play(), false); assert.equal(Audio.starts, 0); assert.equal(await tone.enable(), true);
  for (const c of [capture(), capture(), capture(1, { connection_state: 'DISCONNECTED' }), capture(), capture(2)]) for (const _id of t.observe([c]).newLive) tone.play();
  assert.equal(Audio.starts, 2); tone.disable(); assert.equal(tone.play(), false); tone.close();
});

test('mute is stored by verified user ID, persists across sessions and does not affect a different user', () => {
  const data = new Map(), storage = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) };
  const a = nyraSoundKey(session()), b = nyraSoundKey({ user: { id: 12 } });
  assert.equal(readNyraSound(a, storage), true);
  saveNyraSound(a, false, storage);
  assert.equal(readNyraSound(nyraSoundKey({ ...session(), session_token: 'NEW-SESSION' }), storage), false);
  assert.equal(readNyraSound(b, storage), true);
  assert.deepEqual([...data.values()], ['muted']);
  assert.equal(nyraSoundKey(null), null);
  assert.equal(readNyraSound(a, { getItem() { throw Error('unavailable'); } }), true);
  assert.doesNotThrow(() => saveNyraSound(a, false, { setItem() { throw Error('unavailable'); } }));
});

test('a default-on blocked new-live tone waits for the permitted gesture and is played once', async () => {
  Audio.starts = 0;
  const tone = createNyraTone(() => Audio);
  assert.deepEqual(tone.status(), { wanted: true, ready: false });
  tone.play(id(1)); tone.play(id(1));
  assert.equal(Audio.starts, 0);
  assert.equal(await tone.unlock(), true);
  assert.equal(Audio.starts, 1);
  await tone.unlock(); assert.equal(Audio.starts, 1);
  tone.close();
});

test('mute clears queued tones and enabling later does not replay old or muted live events', async () => {
  Audio.starts = 0; const saved = [], tone = createNyraTone(() => Audio, { persist: value => saved.push(value) });
  tone.play(id(1)); tone.disable(); tone.play(id(2));
  assert.equal(await tone.unlock(), false);
  await tone.enable(); assert.equal(Audio.starts, 0);
  tone.play(id(3)); assert.equal(Audio.starts, 1);
  tone.pause(); assert.deepEqual(saved, [false, true]);
  assert.deepEqual(tone.status(), { wanted: true, ready: false });
  tone.close(); assert.deepEqual(saved, [false, true], 'scope cleanup never silently persists mute');
});

test('browser-denied or missing audio support never claims enabled sound', async () => {
  class Blocked extends Audio { async resume() {} }
  const t = createNyraTone(() => Blocked); assert.equal(await t.enable(), false); assert.equal(t.play(), false); t.close();
  assert.equal(await createNyraTone(() => null).enable(), false);
});

test('audio cleanup supports StrictMode remount and cancels pending enable', async () => {
  const tone = createNyraTone(() => Audio); assert.equal(await tone.enable(), true); tone.close(); assert.equal(await tone.enable(), true); tone.close();
  let release; class Slow extends Audio { async resume() { await new Promise(r => { release = r; }); this.state = 'running'; } }
  const pending = createNyraTone(() => Slow), enable = pending.enable(); pending.disable(); release(); assert.equal(await enable, false); assert.equal(pending.enabled(), false); pending.close();
});

test('NYRA asset is the unchanged original WebP; circular masking is presentation only', () => {
  const bytes = fs.readFileSync(new URL('../src/assets/nyra-owl.webp', import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), 'deff2ffa0d55b85f557d94f1ef83262cf77df6c8de2f59fe5e607b0fe7543106'); assert.equal(bytes.length, 33288);
});
