import test from 'node:test';
import assert from 'node:assert/strict';
import { readOverviewMetrics, readOverviewSites, selectOverviewSites } from '../src/utils/dashboardOverview.js';

const zero = { companyId: 1, activeIncidents: 0, alertsToday: 0, guardsOnDuty: 0, responseTime: '0s' };
const states = { activeIncidents: 'available', alertsToday: 'available', responseTime: 'available', guardsOnDuty: 'available' };

test('metric states preserve confirmed zero and separate reads from absent history', () => {
  assert.deepEqual(readOverviewMetrics({ ...zero, metricStatus: states }, 1), {
    activeIncidents: { status: 'available', value: 0 },
    alertsToday: { status: 'available', value: 0 },
    guardsOnDuty: { status: 'available', value: 0 },
    responseTime: { status: 'available', value: '0s' },
  });
  const result = readOverviewMetrics({ ...zero, alertsToday: null, responseTime: null,
    metricStatus: { ...states, alertsToday: 'unavailable', responseTime: 'no_data' } }, 1);
  assert.deepEqual(result.alertsToday, { status: 'unavailable' });
  assert.deepEqual(result.responseTime, { status: 'no_data' });
  assert.throws(() => readOverviewMetrics({ ...zero, metricStatus: states }, 2), { scopeChanged: true });
});

test('legacy metrics keep verified-shape values and mark formerly ambiguous fallback zeroes unavailable', () => {
  const legacy = { activeIncidents: 0, alertsToday: 4, responseTime: '0s', guardsOnDuty: 0 };
  assert.deepEqual(readOverviewMetrics(legacy, 1), {
    activeIncidents: { status: 'unavailable' }, alertsToday: { status: 'available', value: 4 },
    responseTime: { status: 'unavailable' }, guardsOnDuty: { status: 'available', value: 0 },
  });
  assert.throws(() => readOverviewMetrics(legacy, 1, true), { scopeChanged: true });
  assert.equal(readOverviewMetrics({ ...zero, responseTime: 'invalid', metricStatus: states }, 1).responseTime.status, 'unavailable');
  assert.throws(() => readOverviewMetrics({ status: 'error' }, 1));
  assert.throws(() => readOverviewMetrics({ ...zero, metricStatus: [] }, 1));
});

const site = (id, name, location, status, on_duty) => ({ id, name, location, status, on_duty, guards_assigned: 2, company_id: 1 });
const sites = [
  site(1, 'North Gate', 'Athens', 'active', 2),
  site(2, 'West Gate', 'Πειραιάς', 'active', 0),
  site(3, 'Annex', 'Athens', 'inactive', 0),
  site(4, 'Historical', 'Athens', 'archived', 0),
];

test('site filters use active session counts and keep category counts independent of search', () => {
  const current = readOverviewSites({ status: 'ok', sites }, '1');
  for (const [category, query, ids] of [
    ['all', 'ATHENS', [1, 3]], ['on-duty', 'GATE', [1]], ['no-guard', 'πειραιας', [2]],
    ['inactive', '', [3]], ['all', 'Historical', []],
  ]) {
    const { counts, visible } = selectOverviewSites(current, category, query);
    assert.deepEqual(counts, { all: 3, 'on-duty': 1, 'no-guard': 1, inactive: 1 });
    assert.deepEqual(visible.map(row => row.id), ids);
  }
  assert.deepEqual(readOverviewSites({ status: 'ok', sites: [] }, 1), []);
});

test('malformed, duplicate and foreign site snapshots cannot be presented', () => {
  for (const rows of [[null], [sites[0], sites[0]], [{ ...sites[0], guards_assigned: '2' }]]) {
    assert.throws(() => readOverviewSites({ status: 'ok', sites: rows }, 1));
  }
  assert.throws(() => readOverviewSites({ status: 'ok', sites: [{ ...sites[0], company_id: 2 }] }, 1), { scopeChanged: true });
});
