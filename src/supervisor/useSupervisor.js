import {useEffect, useRef, useState} from 'react';
import {API_BASE_URL} from '../config/api';
import {getDashboardSessionToken, readDashboardSession} from '../utils/dashboardAuth.js';
import {historySearch, workspaceSearch, defaultIncidentQuery, validIncidentPage} from '../utils/liveIncidents.js';
import {normalizeOpenIncidentCounts} from '../utils/incidentAttention.js';
import {authorizationIdentity, canOpenSupervisor, currentShiftRows, updateSupervisorCoverage} from './model.js';

const storageKey = 'aegis-current-user';
const refreshMs = 20_000;
const timeoutMs = 8_000;
const empty = {gate: 'loading', resources: {}};

class RequestError extends Error {
  constructor(status) {
    super('Supervisor read unavailable');
    this.status = status;
  }
}

function readArray(data, field) {
  const values = field === undefined ? data : data?.[field];
  if ((field && data?.status !== 'ok') || !Array.isArray(values) ||
      !values.every(value => value && typeof value === 'object' && !Array.isArray(value))) {
    throw new RequestError();
  }
  return values;
}

function readHistory(data) {
  if (data?.status !== 'ok' || !validIncidentPage(data.history)) throw new RequestError();
  return data.history;
}

function readShiftSchedule(data, auth) {
  const shifts = sameCompany(readArray(data, 'shifts'), auth);
  if (!data.timezone || !shifts.every(row => {
    const start = Date.parse(row.shift_start_at);
    const end = Date.parse(row.shift_end_at);
    return Boolean(row.shift_key && row.site_id) && start < end && Number.isFinite(Date.parse(row.as_of)) &&
      ['scheduled', 'finished', 'on_duty', 'in_progress', 'no_guard'].includes(row.operational_status) &&
      Array.isArray(row.sessions);
  })) throw new RequestError();
  return {shifts, timezone: data.timezone, day: data.day};
}

function readDuty(data) {
  const rows = readArray(data, 'guards');
  if (!rows.every(row => row.site_id && typeof row.is_currently_online === 'boolean' &&
    (!row.is_currently_online || row.guard_id))) throw new RequestError();
  return rows;
}

function readPatrolQueue(data) {
  const sites = readArray(data, 'sites');
  if (data.scope !== 'supervisor' || !sites.every(site => site.site_id && Array.isArray(site.upcoming_patrols) &&
    site.upcoming_patrols.every(row => row?.occurrence_key && Number.isFinite(Date.parse(row.scheduled_at))))) {
    throw new RequestError();
  }
  return sites;
}

function sameCompany(rows, auth) {
  if (rows.some(row => String(row.company_id) !== String(auth.effective_company_id))) {
    throw new RequestError(403);
  }
  return rows;
}

async function loadOpenWorkspace(get, {site, offset, focus}) {
  const search = workspaceSearch({...defaultIncidentQuery, site, offset, focus});
  // The new route has no writer on any backend that exposes it.
  const data = await get('/incidents/workspace' + search);
  const page = data?.workspace;
  if (data?.status !== 'ok' || !validIncidentPage(page) || page.offset !== offset ||
      (page.focus && page.focus.id !== focus) ||
      !page.items.every(row => ['active', 'in_progress'].includes(row.status) &&
        /^[1-9]\d*$/.test(String(row.site_id)) && (!site || String(row.site_id) === site)) ||
      !page.site_counts || typeof page.site_counts !== 'object' || Array.isArray(page.site_counts) ||
      !Object.entries(page.site_counts).every(([key, count]) => /^[1-9]\d*$/.test(key) && Number.isSafeInteger(count) && count >= 0)) {
    throw new RequestError();
  }
  const counts = normalizeOpenIncidentCounts(data.open_incident_counts);
  if (page.total !== (site ? page.site_counts[site] ?? 0 : counts.total) ||
      Object.values(page.site_counts).reduce((sum, count) => sum + count, 0) !== counts.total) {
    throw new RequestError();
  }
  return {...page, counts};
}

function sameOpenQuery(left, right) {
  return left?.focus === right.focus && left?.site === right.site && left?.offset === right.offset;
}

async function loadClosedHistory(get, shifts) {
  const validDay = day => /^\d{4}-\d{2}-\d{2}$/.test(day || '');
  if (!validDay(shifts.day)) throw new RequestError();
  const days = new Set([shifts.day, ...currentShiftRows(shifts).map(shift => shift.shift_date).filter(validDay)]);
  const pages = await Promise.all([...days].map(async date => {
    const search = historySearch({...defaultIncidentQuery, date});
    return readHistory(await get('/incidents/history' + search + '&limit=50'));
  }));
  return {
    items: pages.flatMap(page => page.items),
    timezone: pages[0].timezone, partial: pages.some(page => page.next !== null),
  };
}

function nextSnapshot(previous, results) {
  const resources = {};
  for (const [key, result] of results) {
    const prior = previous[key];
    if (result.status === 'fulfilled') {
      resources[key] = {data: result.value, status: 'ready', at: result.at};
    } else if ([401, 403].includes(result.reason?.status)) {
      resources[key] = {data: null, status: 'unavailable'};
    } else {
      resources[key] = prior?.at ? {...prior, status: 'stale'} : {data: null, status: 'unavailable'};
    }
  }
  return resources;
}

export function useSupervisor(session, {includeHistory, focus, site, offset}) {
  const token = getDashboardSessionToken(session);
  const scope = authorizationIdentity(session?.user);
  const [snapshot, setSnapshot] = useState(empty);
  const trigger = useRef(null);
  const query = useRef({includeHistory, focus, site, offset});
  query.current = {includeHistory, focus, site, offset};

  useEffect(() => {
    if (!token) return undefined;
    let disposed = false;
    let inflight;
    let priorIdentity;
    const storedIsCurrent = () => {
      const current = readDashboardSession();
      return getDashboardSessionToken(current) === token && authorizationIdentity(current?.user) === scope;
    };

    const load = async () => {
      if (disposed || inflight) return;
      if (!storedIsCurrent()) {
        setSnapshot({gate: 'denied', resources: {}});
        return;
      }
      const controller = new AbortController();
      inflight = controller;
      const queryAtStart = query.current;
      const get = async endpoint => {
        const request = new AbortController();
        const abort = () => request.abort();
        if (controller.signal.aborted) abort();
        controller.signal.addEventListener('abort', abort, {once: true});
        const timer = setTimeout(abort, timeoutMs);
        try {
          const response = await fetch(API_BASE_URL + endpoint, {
            headers: {Authorization: 'Bearer ' + token}, signal: request.signal, cache: 'no-store',
          });
          if (!response.ok) throw new RequestError(response.status);
          return await response.json();
        } finally {
          clearTimeout(timer);
          controller.signal.removeEventListener('abort', abort);
        }
      };
      const usable = () => !disposed && inflight === controller && storedIsCurrent();
      try {
        const {auth} = await get('/auth/context');
        const identity = authorizationIdentity(auth);
        if (!usable()) return;
        if (!canOpenSupervisor(auth) ||
            String(auth.effective_company_id) !== String(session.user.effective_company_id) ||
            String(auth.user_id ?? auth.id) !== String(session.user.id ?? session.user.user_id) ||
            (priorIdentity && identity !== priorIdentity)) {
          setSnapshot({gate: 'denied', resources: {}});
          return;
        }
        const work = [
          ['sites', get('/sites').then(data => sameCompany(readArray(data, 'sites'), auth))],
          ['shifts', get('/guards/shifts/history').then(data => readShiftSchedule(data, auth))],
          ['duty', get('/guards/active').then(readDuty)],
          ['contacts', get('/guards').then(data => readArray(data, 'guards').map(({id, mobile_phone, phone, active}) =>
            ({id, mobile_phone, phone, active})))],
          ['patrols', get('/patrols/sites?scope=supervisor').then(readPatrolQueue)],
          ['incidents', loadOpenWorkspace(get, queryAtStart)],
        ];
        if (queryAtStart.includeHistory) {
          work.push(['history', work[1][1].then(shifts => loadClosedHistory(get, shifts))]);
        }
        const results = await Promise.all(work.map(async ([key, promise]) =>
          [key, await promise.then(value => ({status: 'fulfilled', value, at: Date.now()}), reason => ({status: 'rejected', reason}))]));
        if (!usable()) return;
        if (results.some(([, result]) => result.reason?.status === 401)) throw new RequestError(401);
        const confirmed = (await get('/auth/context')).auth;
        if (!usable()) return;
        if (!canOpenSupervisor(confirmed) || authorizationIdentity(confirmed) !== identity) {
          setSnapshot({gate: 'denied', resources: {}});
          return;
        }
        priorIdentity = identity;
        setSnapshot(previous => {
          const compatible = sameOpenQuery(previous.query, queryAtStart) ? previous.resources
            : {...previous.resources, incidents: undefined};
          const resources = nextSnapshot(compatible, results);
          return {gate: 'ready', scope, resources, query: queryAtStart,
            coverage: updateSupervisorCoverage(resources, previous.scope === scope ? previous.coverage : undefined)};
        });
      } catch (error) {
        if (!usable()) return;
        if ([401, 403].includes(error.status)) {
          setSnapshot({gate: 'denied', resources: {}});
        } else {
          setSnapshot(previous => {
            const retained = Object.entries(previous.resources).map(([key, result]) => [
              key, result.at ? {...result, status: 'stale'} : result,
            ]);
            const resources = previous.scope === scope ? Object.fromEntries(retained) : {};
            return {gate: previous.scope === scope && previous.gate === 'ready' ? 'ready' : 'error', scope,
              resources, query: previous.query, coverage: updateSupervisorCoverage(resources, previous.coverage)};
          });
        }
      } finally {
        if (inflight === controller) inflight = null;
        if (!disposed && query.current !== queryAtStart &&
            (query.current.includeHistory !== queryAtStart.includeHistory || !sameOpenQuery(queryAtStart, query.current))) load();
      }
    };
    const storageChanged = event => {
      if (event.key !== storageKey && event.key !== null || storedIsCurrent()) return;
      controllerCleanup();
      setSnapshot({gate: 'denied', resources: {}});
    };
    const controllerCleanup = () => {
      inflight?.abort();
      inflight = null;
    };
    const visible = () => {
      if (document.visibilityState === 'visible') load();
    };
    trigger.current = load;
    window.addEventListener('storage', storageChanged);
    document.addEventListener('visibilitychange', visible);
    load();
    const interval = setInterval(load, refreshMs);
    return () => {
      disposed = true;
      controllerCleanup();
      clearInterval(interval);
      window.removeEventListener('storage', storageChanged);
      document.removeEventListener('visibilitychange', visible);
      trigger.current = null;
    };
  // The token and authorization identity are the request boundary.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, token]);

  useEffect(() => { trigger.current?.(); }, [includeHistory, focus, site, offset]);
  if (!token) return {gate: "denied", resources: {}};
  const available = snapshot.scope && snapshot.scope !== scope ? empty : snapshot;
  const openReady = sameOpenQuery(available.query, query.current);
  const resources = {...available.resources};
  if (!openReady) delete resources.incidents;
  if (!includeHistory) delete resources.history;
  return {...available, resources, openReady, refresh: () => trigger.current?.()};
}
