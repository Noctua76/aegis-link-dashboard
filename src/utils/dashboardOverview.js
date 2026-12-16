import { currentSites } from './siteLifecycle.js';

const isObject = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const isCount = value => Number.isSafeInteger(value) && value >= 0;
const isId = value => (typeof value === 'number' || typeof value === 'string') && /^[1-9]\d*$/.test(String(value));
const isDuration = value => typeof value === 'string' && /^(?:\d+h )?(?:\d+m )?\d+s$/.test(value);
const optionalText = value => value == null || typeof value === 'string';

export const DASHBOARD_METRICS = [
  ['activeIncidents', 'Active Incidents', 'Active & in progress'],
  ['alertsToday', 'Alerts Today', 'Incidents created today'],
  ['responseTime', 'Last Resolution Time', 'Last resolved incident'],
  ['guardsOnDuty', 'Guards On Duty', 'Current duty sessions'],
];

export const SITE_FILTERS = [
  ['all', 'All Sites'],
  ['on-duty', 'On Duty'],
  ['no-guard', 'No Guard'],
  ['inactive', 'Inactive'],
];

function scopeChanged() {
  return Object.assign(new Error('Dashboard company context changed'), { scopeChanged: true });
}

export function readOverviewMetrics(data, companyId, requireCompany) {
  if (!isObject(data) || data.status === 'error') throw Error('Invalid dashboard metrics response');
  const hasStatus = Object.hasOwn(data, 'metricStatus');
  if (Object.hasOwn(data, 'companyId')) {
    if (String(data.companyId) !== String(companyId)) throw scopeChanged();
  } else if (hasStatus || requireCompany) {
    throw scopeChanged();
  }
  if (hasStatus && !isObject(data.metricStatus)) throw Error('Invalid metric states');

  return Object.fromEntries(DASHBOARD_METRICS.map(([key]) => {
    const value = data[key];
    const duration = key === 'responseTime';
    const valid = duration ? isDuration(value) : isCount(value);
    const status = data.metricStatus?.[key];
    if (hasStatus) {
      if (valid && status === 'available') return [key, { status, value }];
      if (duration && status === 'no_data' && value === null) return [key, { status }];
    } else if (valid && (key === 'guardsOnDuty' || (value !== 0 && value !== '0s'))) {
      // The former API could return 0/0s after failed incident reads or absent history.
      return [key, { status: 'available', value }];
    }
    return [key, { status: 'unavailable' }];
  }));
}

export function readOverviewSites(data, companyId) {
  if (!isObject(data) || data.status !== 'ok' || !Array.isArray(data.sites) ||
      data.sites.some(site => !isObject(site))) throw Error('Invalid sites response');
  if (data.sites.some(site => String(site.company_id) !== String(companyId))) throw scopeChanged();

  const sites = currentSites(data.sites);
  const ids = new Set();
  for (const site of sites) {
    const id = String(site.id);
    if (!isId(site.id) || ids.has(id) || !['active', 'inactive'].includes(site.status) ||
        typeof site.name !== 'string' || !site.name.trim() ||
        !isCount(site.on_duty) || !isCount(site.guards_assigned) ||
        !optionalText(site.location) || !optionalText(site.active_guard) || !optionalText(site.site_phone)) {
      throw Error('Invalid site data');
    }
    ids.add(id);
  }
  return sites;
}

export function overviewSiteStatus(site) {
  if (site.status === 'inactive') return 'inactive';
  return site.on_duty > 0 ? 'on-duty' : 'no-guard';
}

const normalizeSearch = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export function selectOverviewSites(sites, category, query) {
  const counts = { all: sites.length, 'on-duty': 0, 'no-guard': 0, inactive: 0 };
  const search = normalizeSearch(query);
  const visible = sites.filter(site => {
    const status = overviewSiteStatus(site);
    counts[status]++;
    return (category === 'all' || status === category) &&
      normalizeSearch(`${site.name} ${site.location ?? ''}`).includes(search);
  });
  return { counts, visible };
}
