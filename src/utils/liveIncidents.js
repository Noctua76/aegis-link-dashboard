export const defaultIncidentQuery = {view: 'open', search: '', site: '', date: '', offset: 0, focus: null, direct: false};
const incidentStates = ['active', 'in_progress', 'resolved'];
export const normalizeIncidentId = value => /^[1-9]\d*$/.test(String(value)) ? String(value) : null;

function addFilters(params, query) {
  if (query.search.trim()) params.set('search', query.search.trim());
  if (query.site) params.set('site_id', query.site);
  if (query.offset) params.set('offset', String(query.offset));
}

export function workspaceSearch(query) {
  const usesOpenQueue = !['resolved', 'sites'].includes(query.view);
  const params = new URLSearchParams({workspace: usesOpenQueue ? query.view : 'open'});
  if (usesOpenQueue) addFilters(params, query);
  if (query.focus && query.view !== 'resolved') params.set('focused_incident_id', query.focus);
  return '?' + params;
}

export function historySearch(query) {
  const params = new URLSearchParams();
  addFilters(params, query);
  if (query.date) params.set('date', query.date);
  if (query.focus) params.set('focused_incident_id', query.focus);
  return '?' + params;
}

export function validIncidentPage(page) {
  return typeof page?.timezone === 'string' && Array.isArray(page?.sites) && Array.isArray(page?.items) &&
    Number.isSafeInteger(page.total) && page.total >= 0 &&
    Number.isSafeInteger(page.offset) && page.offset >= 0 &&
    (page.next === null || Number.isSafeInteger(page.next) && page.next > page.offset) &&
    (page.previous === null || Number.isSafeInteger(page.previous) && page.previous < page.offset) &&
    new Set(page.items.map(row => normalizeIncidentId(row?.id))).size === page.items.length &&
    page.items.every(row => normalizeIncidentId(row?.id) && incidentStates.includes(row.status)) &&
    (page.focus == null || normalizeIncidentId(page.focus.id) && incidentStates.includes(page.focus.status));
}

export function incidentTime(value, timezone) {
  if (!value || !Number.isFinite(Date.parse(value)) || !timezone) return 'Unavailable';
  try {
    return new Intl.DateTimeFormat('en-GB', {dateStyle: 'medium', timeStyle: 'medium', timeZone: timezone}).format(new Date(value));
  } catch {
    return 'Unavailable';
  }
}
