import test from 'node:test';
import assert from 'node:assert/strict';
import { scopedReportRequest, startReportRefresh, SHIFT_REPORT_REFRESH_MS } from '../src/utils/shiftReportRefresh.js';

const session = () => ({ session_token: 'SYNTHETIC', user: { id: 1, company_id: 1, effective_company_id: 1, access_mode: 'standard', permissions: ['shift_reports.view'] } });
const response = (data, status = 200) => ({ ok: status < 400, status, headers: new Headers({ 'Content-Type': 'application/json' }), json: async () => data });
const settle = () => new Promise(resolve => setImmediate(resolve));
const environment = () => ({ doc: Object.assign(new EventTarget(), { visibilityState: 'visible' }), win: new EventTarget() });

test('report requests use the authenticated token without a client-selected company and reject changed tenant before and after transport', async () => {
  let current = session(), release; const calls = [];
  const request = scopedReportRequest('https://synthetic.invalid', current, async (url, init) => { calls.push({ url, init }); await new Promise(r => { release = r; }); return response({ report: { company_id: 1 } }); }, () => current);
  const pending = request('/shift-reports/7');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer SYNTHETIC');
  assert.equal(calls[0].init.cache, 'no-store');
  assert.equal(calls[0].url, 'https://synthetic.invalid/shift-reports/7');
  current = { ...current, user: { ...current.user, effective_company_id: 2 } };
  release(); await assert.rejects(pending, error => error.scopeChanged === true);
  await assert.rejects(request('/shift-reports/7'), error => error.scopeChanged === true);
  assert.equal(calls.length, 1, 'a stale company cannot make another request');
});

test('report request preserves server authorization errors and PDF binary output', async () => {
  const s = session();
  for (const status of [401, 403, 404]) await assert.rejects(scopedReportRequest('', s, async () => response({ message: 'Unavailable' }, status), () => s)('/shift-reports/7'), error => error.status === status);
  const pdf = new Blob(['%PDF synthetic only'], { type: 'application/pdf' });
  const request = scopedReportRequest('', s, async () => ({ ok: true, headers: new Headers({ 'content-type': 'application/pdf' }), blob: async () => pdf }), () => s);
  assert.equal(await request('/shift-reports/7/report/pdf'), pdf);
});

test('foreground polling discovers new reports even with an unchanged unread count, using a bounded cadence', async t => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  assert(SHIFT_REPORT_REFRESH_MS <= 4000);
  const updates = [], env = environment(); let data = { unread: 2, reports: [1] };
  const poll = startReportRefresh({ ...env, load: async () => data, onData: value => updates.push(value) });
  await settle(); data = { unread: 2, reports: [2, 1] };
  t.mock.timers.tick(SHIFT_REPORT_REFRESH_MS); await settle();
  assert.deepEqual(updates.at(-1), data); assert.equal(updates.length, 2);
  poll.dispose(); t.mock.timers.reset();
});

test('refresh is single-flight, aborts on disposal and cannot publish a previous filter or tenant response', async t => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  let release, signal, calls = 0; const updates = [];
  const poll = startReportRefresh({ ...environment(), load: async s => { signal = s; calls++; return new Promise(r => { release = r; }); }, onData: value => updates.push(value) });
  const a = poll.refresh(), b = poll.refresh(); assert.equal(a, b);
  t.mock.timers.tick(2 * SHIFT_REPORT_REFRESH_MS); assert.equal(calls, 1);
  poll.dispose(); assert.equal(signal.aborted, true);
  release({ reports: ['OLD-TENANT'] }); await a;
  assert.deepEqual(updates, []); t.mock.timers.reset();
});

test('hidden tabs defer requests; foreground, focus and network recovery refresh immediately', async () => {
  const env = environment(); env.doc.visibilityState = 'hidden'; let calls = 0;
  const poll = startReportRefresh({ ...env, load: async () => ++calls, onData() {} });
  await settle(); assert.equal(calls, 0);
  env.doc.visibilityState = 'visible'; env.doc.dispatchEvent(new Event('visibilitychange')); await settle();
  env.win.dispatchEvent(new Event('focus')); await settle();
  env.win.dispatchEvent(new Event('online')); await settle(); assert.equal(calls, 3);
  poll.dispose(); env.win.dispatchEvent(new Event('focus')); await settle(); assert.equal(calls, 3);
});

test('a transient failure preserves the last snapshot; permission denial stops further polling', async () => {
  let status = 200, last, error, calls = 0;
  const poll = startReportRefresh({ ...environment(), load: async () => { calls++; if (status !== 200) throw Object.assign(Error('unavailable'), { status }); return { reports: [7] }; }, onData: data => { last = data; }, onError: e => { error = e; } });
  await settle(); status = 503; await poll.refresh();
  assert.deepEqual(last, { reports: [7] }); assert.equal(error.status, 503);
  status = 200; await poll.refresh();
  status = 403; await poll.refresh(); const before = calls;
  status = 200; await poll.refresh(); assert.equal(calls, before); poll.dispose();
});

test('a hung refresh has a deadline and recovers without accepting its late result', async t => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const updates = [], errors = []; let release, oldSignal, calls = 0;
  const poll = startReportRefresh({ ...environment(), timeoutMs: 1000, load: async s => { calls++; if (calls === 1) { oldSignal = s; return new Promise(r => { release = r; }); } return { reports: [8] }; }, onData: data => updates.push(data), onError: e => errors.push(e) });
  t.mock.timers.tick(1000); await settle(); assert.equal(oldSignal.aborted, true); assert.equal(errors.length, 1);
  await poll.refresh(); release({ reports: [7] }); await settle();
  assert.deepEqual(updates, [{ reports: [8] }]); poll.dispose(); t.mock.timers.reset();
});
