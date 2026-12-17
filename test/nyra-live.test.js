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

test('pending ended captures survive first load; only connected recordings auto-open', () => {
 const t=createNyraTracker();for(const state of ['STARTING','STOPPED','INTERRUPTED']){const out=t.observe([capture(1,{recording_state:state})],true,{complete:true});assert.equal(out.cards.length,1);assert.deepEqual(out.newLive,[]);}assert.deepEqual(t.observe([capture()]).newLive,[id(1)]);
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

test('only a complete authoritative pending snapshot removes an acknowledged card',()=>{
 const t=createNyraTracker();t.observe([capture()]);assert.equal(t.observe([]).cards.length,1);assert.equal(t.observe([],true,{complete:true}).cards.length,0);
});

test('explicit completion retains the original source time and report reference', () => {
  const t = createNyraTracker(); t.observe([capture()]);
  const c = t.observe([capture(1, { recording_state: 'STOPPED', connection_state: 'DISCONNECTED', report_id: 6, stopped_at: '2026-12-14T08:46:00Z' })]).cards[0];
  assert.equal(c.started_at, '2026-12-14T08:45:00Z'); assert.equal(c.report_id, 6); assert.equal(c.unconfirmed, false);
});

test('disabling the feature removes notifications while unchanged old captures cannot replay', () => {
  const t = createNyraTracker(); t.observe([capture()]); assert.deepEqual(t.observe([], false), { cards: [], newLive: [] });
  assert.deepEqual(t.observe([capture()]).newLive, []);
  t.clear(); assert.deepEqual(t.size(), { cards: 0, seen: 1 });
});

test('malformed or unavailable telemetry is rejected rather than confirmed empty', () => {
  for (const data of [{}, { status: 'error', enabled: true, captures: [] }, { status: 'ok', enabled: true, captures: null }, { status: 'ok', enabled: true, captures: Array(51).fill(capture()) }]) assert.throws(() => parseNyraFeed(data, 1), /NYRA_TELEMETRY_UNAVAILABLE/);
});

test('feed filters duplicate ids, foreign-company data, record-only and invalid entries', () => {
  const out = parseNyraFeed({ status: 'ok', enabled: true, captures: [null, capture(), capture(), capture(2, { company_id: 2 }), capture(3, { mode: 'RECORD' }), capture(4, { id: 'invalid' })] }, 1);
  assert.deepEqual(out.captures.map(c => c.id), [id(1)]);
});

test('all pending cards persist, complete snapshots prune acknowledged IDs, reload does not reopen a dismissed capture',()=>{
 const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};let t=createNyraTracker({key:'user1:tenant1',storage});
 const pending=Array.from({length:600},(_,n)=>capture(n+1));assert.equal(t.observe(pending,true,{complete:true}).cards.length,600);
 t=createNyraTracker({key:'user1:tenant1',storage});assert.deepEqual(t.observe(pending,true,{complete:true}).newLive,[]);
 assert.equal(t.observe([capture(1,{recording_state:'STOPPED'})],true,{complete:true}).cards.length,1);assert.equal(t.size().seen,1);
 assert.deepEqual(createNyraTracker({key:'user2:tenant1',storage}).observe([capture()]).newLive,[id(1)]);
});

test('unknown source times remain unknown and valid times use a 24-hour clock', () => {
  assert.equal(nyraTime(null), 'Άγνωστη ώρα'); assert.equal(nyraTime('invalid'), 'Άγνωστη ώρα'); assert.match(nyraTime('2026-12-14T08:45:00Z'), /^\d{2}:\d{2}$/);
});

class Audio {
 static starts=0;static nodes=[];
 constructor(){this.state='suspended';this.currentTime=0;this.destination={};}
 async resume(){this.state='running';}async close(){this.state='closed';}
 async decodeAudioData(){return{duration:7};}
 createBufferSource(){const node={connect(){},disconnect(){},start(){Audio.starts++;},stop(){},onended:null};Audio.nodes.push(node);return node;}
}
const toneOptions=extra=>({load:async()=>new ArrayBuffer(16),locks:null,...extra});
test('approved WAV rings without overlapping; two original bursts per ten-second playback cycle',async()=>{
 Audio.starts=0;Audio.nodes=[];let tick;const tone=createNyraTone(()=>Audio,toneOptions({clock:{setTimeout:fn=>{tick=fn;return 1;},clearTimeout:()=>{}}}));
 tone.setCalls([id(1),id(2)]);assert.equal(Audio.starts,0);await tone.unlock();assert.equal(Audio.starts,1);tone.setCalls([id(2)]);assert.equal(Audio.starts,1);Audio.nodes.at(-1).onended();tick();assert.equal(Audio.starts,2);tone.setCalls([]);assert.equal(tone.status().ringing,false);tone.close();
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

test('blocked sound is truthful; first permitted gesture starts pending incoming calls',async()=>{
 Audio.starts=0;const tone=createNyraTone(()=>Audio,toneOptions());tone.setCalls([id(1)]);assert.equal(tone.status().ready,false);await tone.unlock();assert.equal(Audio.starts,1);await tone.unlock();assert.equal(Audio.starts,1);tone.close();
});
test('mute stops ringing immediately; re-enable resumes only currently unviewed calls',async()=>{
 Audio.starts=0;const saved=[],tone=createNyraTone(()=>Audio,toneOptions({persist:v=>saved.push(v)}));tone.setCalls([id(1)]);await tone.enable();tone.disable();assert.equal(tone.status().ringing,false);tone.setCalls([]);await tone.enable();assert.equal(Audio.starts,1);assert.deepEqual(saved,[true,false,true]);tone.close();
});
test('Test Sound uses the same recording once, preserves mute and never overlaps ringtone',async()=>{
 Audio.starts=0;Audio.nodes=[];const saved=[],tone=createNyraTone(()=>Audio,toneOptions({wanted:false,persist:v=>saved.push(v)}));assert.equal(await tone.test(),true);assert.equal(Audio.starts,1);assert.equal(tone.status().wanted,false);assert.deepEqual(saved,[]);Audio.nodes.at(-1).onended();assert.equal(Audio.starts,1);tone.close();
});
test('browser denied, missing decoder and unavailable asset never claim ready',async()=>{
 class Blocked extends Audio{async resume(){}}
 const a=createNyraTone(()=>Blocked,toneOptions());assert.equal(await a.enable(),false);a.close();
 const b=createNyraTone(()=>null,toneOptions());assert.equal(await b.enable(),false);b.close();
 const c=createNyraTone(()=>Audio,toneOptions({load:async()=>{throw Error('offline');}}));assert.equal(await c.enable(),false);assert.equal(c.status().blocked,true);c.close();
});
test('cleanup supports StrictMode remount and pending unlock cancellation',async()=>{
 const tone=createNyraTone(()=>Audio,toneOptions());await tone.enable();tone.close();assert.equal(await tone.enable(),true);tone.close();
 let release;class Slow extends Audio{async resume(){await new Promise(r=>release=r);this.state='running';}}
 const pending=createNyraTone(()=>Slow,toneOptions()),promise=pending.enable();pending.disable();release();assert.equal(await promise,false);pending.close();
});
test('approved incoming-call WAV is byte-identical to the Owner-selected source',()=>{
 const bytes=fs.readFileSync(new URL('../src/assets/nyra-incoming-video-call.wav',import.meta.url));assert.equal(bytes.length,617444);assert.equal(createHash('sha256').update(bytes).digest('hex'),'c0a34cac97ef57c0e9ef121c868bd630ea2c5e0cfd29c4d89e71f2aaaa946619');assert.equal(bytes.toString('ascii',0,4),'RIFF');
});

test('NYRA asset is the unchanged original WebP; circular masking is presentation only', () => {
  const bytes = fs.readFileSync(new URL('../src/assets/nyra-owl.webp', import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), 'deff2ffa0d55b85f557d94f1ef83262cf77df6c8de2f59fe5e607b0fe7543106'); assert.equal(bytes.length, 33288);
});
test('one browser lock owns ringing across tabs, including Test Sound',async()=>{
 let held=false;const locks={async request(_name,_options,fn){if(held)return fn(null);held=true;try{return await fn({name:'synthetic'});}finally{held=false;}}};
 Audio.starts=0;const options=toneOptions({locks}),a=createNyraTone(()=>Audio,options),b=createNyraTone(()=>Audio,options);a.setCalls([id(1)]);await a.unlock();await new Promise(r=>setImmediate(r));assert.equal(Audio.starts,1);b.setCalls([id(1)]);await b.unlock();assert.equal(Audio.starts,1);assert.equal(await b.test(),false);assert.equal(Audio.starts,1);a.close();b.close();
});

test('empty polls leave a manual test pending through decoding and playing through its natural end', async () => {
  let finishDecode;
  class DecodingAudio extends Audio {
    async decodeAudioData() { return new Promise(resolve => { finishDecode = resolve; }); }
  }
  Audio.starts = 0;
  Audio.nodes = [];
  const tone = createNyraTone(() => DecodingAudio, toneOptions({ wanted: false }));
  const test = tone.test();
  assert.equal(tone.status().testState, 'starting');
  assert.equal(await tone.test(), false, 'pending duplicate does not start another source');
  tone.setCalls([]);
  await new Promise(resolve => setImmediate(resolve));
  tone.setCalls([]);
  finishDecode({ duration: 7 });
  assert.equal(await test, true);
  assert.equal(tone.status().testState, 'playing');
  const source = Audio.nodes[0];
  assert.equal(source.buffer.duration, 7);
  let interrupted = false;
  source.stop = () => { interrupted = true; };
  for (let poll = 0; poll < 3; poll++) tone.setCalls([]);
  assert.equal(Audio.starts, 1);
  assert.equal(await tone.test(), false);
  assert.equal(interrupted, false);
  source.onended();
  assert.equal(tone.status().testState, 'idle');
  assert.equal(tone.status().wanted, false);
  assert.equal(Audio.starts, 1);
  tone.close();
});

test('an incoming tone waits for the manual source to end and respects the 10-second cycle', async () => {
  Audio.starts = 0;
  Audio.nodes = [];
  let tick;
  const tone = createNyraTone(() => Audio, toneOptions({
    clock: { setTimeout(fn, delay) { tick = { fn, delay }; return 1; }, clearTimeout() { tick = null; } },
  }));
  assert.equal(await tone.test(), true);
  tone.setCalls([id(1)]);
  assert.equal(tone.status().pending, true);
  assert.equal(Audio.starts, 1);
  assert.equal(tick, null);
  Audio.nodes[0].onended();
  assert.equal(tick.delay, 3000);
  tick.fn();
  assert.equal(Audio.starts, 2);
  assert.equal(tick.delay, 10000);
  tone.setCalls([]);
  assert.equal(tone.status().ringing, false);
  assert.equal(tick, null);
  tone.close();
});

test('a late lock grant from a cancelled scope cannot restart or release a newer sound', async () => {
  Audio.starts = 0;
  const requests = [];
  const locks = { request(_name, _options, callback) {
    return new Promise(resolve => requests.push(lock => resolve(callback(lock))));
  } };
  const tone = createNyraTone(() => Audio, toneOptions({ locks }));
  const previous = tone.test();
  tone.pause();
  const current = tone.test();
  requests[0]({ name: 'previous' });
  assert.equal(await previous, false);
  assert.equal(tone.status().testState, 'starting');
  requests[1]({ name: 'current' });
  assert.equal(await current, true);
  assert.equal(Audio.starts, 1);
  tone.close();
});

test('cancellation during unlock or decoding prevents late playback and stale error feedback', async () => {
  let resume, decode;
  class DeferredAudio extends Audio {
    async resume() { await new Promise(resolve => { resume = resolve; }); this.state = 'running'; }
    async decodeAudioData() { return new Promise(resolve => { decode = resolve; }); }
  }
  for (const stage of ['resume', 'decode']) {
    Audio.starts = 0;
    const tone = createNyraTone(() => DeferredAudio, toneOptions());
    const test = tone.test();
    if (stage === 'decode') {
      resume();
      await new Promise(resolve => setImmediate(resolve));
    }
    tone.disable();
    if (stage === 'resume') resume();
    else decode({ duration: 7 });
    assert.equal(await test, false);
    assert.equal(tone.status().testState, 'idle');
    assert.equal(Audio.starts, 0);
    tone.close();
  }
});

test('manual audio reports a blocked browser, an occupied lock and a lost scope separately', async () => {
  class BlockedAudio extends Audio { async resume() {} }
  const blocked = createNyraTone(() => BlockedAudio, toneOptions());
  assert.equal(await blocked.test(), false);
  assert.equal(blocked.status().testState, 'unavailable');
  blocked.close();
  const occupied = createNyraTone(() => Audio, toneOptions({ locks: {
    async request(_name, _options, callback) { return callback(null); },
  } }));
  assert.equal(await occupied.test(), false);
  assert.equal(occupied.status().testState, 'busy');
  occupied.close();
  let current = true, deliver;
  Audio.starts = 0;
  const stale = createNyraTone(() => Audio, toneOptions({
    canPlay: () => current, load: () => new Promise(resolve => { deliver = resolve; }),
  }));
  const test = stale.test();
  await new Promise(resolve => setImmediate(resolve));
  current = false;
  deliver(new ArrayBuffer(16));
  assert.equal(await test, false);
  assert.equal(Audio.starts, 0);
  stale.close();
});

test('without Web Locks, a manual test grants no automatic playback ownership to a background tab', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { hasFocus: () => false } });
  Audio.starts = 0;
  let tick;
  const tone = createNyraTone(() => Audio, toneOptions({
    clock: { setTimeout(fn) { tick = fn; return 1; }, clearTimeout() { tick = null; } },
  }));
  try {
    assert.equal(await tone.test(), true);
    tone.setCalls([id(1)]);
    Audio.nodes.at(-1).onended();
    tick();
    assert.equal(Audio.starts, 1);
  } finally {
    tone.close();
    if (descriptor) Object.defineProperty(globalThis, 'document', descriptor);
    else delete globalThis.document;
  }
});
