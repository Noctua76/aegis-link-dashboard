import {useEffect, useRef, useState} from 'react';
import {API_BASE_URL} from '../config/api';
import {getDashboardSessionToken, readDashboardSession} from '../utils/dashboardAuth.js';
import {historySearch, defaultIncidentQuery, validIncidentPage} from '../utils/liveIncidents.js';
import {authorizationIdentity, canOpenSupervisor, currentShiftRows, openIncidents} from './model.js';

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

function sameCompany(rows, auth) {
  if (rows.some(row => String(row.company_id) !== String(auth.effective_company_id))) {
    throw new RequestError(403);
  }
  return rows;
}

async function loadClosedHistory(get, shifts, focus) {
  const validDay = day => /^\d{4}-\d{2}-\d{2}$/.test(day || '');
  if (!validDay(shifts.day)) throw new RequestError();
  const days = new Set([shifts.day, ...currentShiftRows(shifts).map(shift => shift.shift_date).filter(validDay)]);
  const pages = await Promise.all([...days].map(async date => {
    const search = historySearch({...defaultIncidentQuery, date, focus});
    return readHistory(await get('/incidents/history' + search + '&limit=50'));
  }));
  return {
    items: pages.flatMap(page => page.items), focus: pages.find(page => page.focus)?.focus || null,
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

export function useSupervisor(session, {includeHistory, focus}) {
  const token = getDashboardSessionToken(session);
  const scope = authorizationIdentity(session?.user);
  const [snapshot, setSnapshot] = useState(empty);
  const trigger = useRef(null);
  const query = useRef({includeHistory, focus});
  query.current = {includeHistory, focus};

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
          ['shifts', get('/guards/shifts/history').then(data => ({
            shifts: sameCompany(readArray(data, 'shifts'), auth), timezone: data.timezone, day: data.day,
          }))],
          ['duty', get('/guards/active').then(data => readArray(data, 'guards'))],
          ['contacts', get('/guards').then(data => readArray(data, 'guards').map(({id, mobile_phone, phone, active}) =>
            ({id, mobile_phone, phone, active})))],
          ['patrols', get('/patrols/sites').then(data => readArray(data, 'sites'))],
          ['incidents', get('/incidents/live').then(data => openIncidents(readArray(data)))],
        ];
        if (queryAtStart.includeHistory) {
          work.push(['history', work[1][1].then(shifts => loadClosedHistory(get, shifts, queryAtStart.focus))]);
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
          const compatible = previous.query?.focus === queryAtStart.focus ? previous.resources
            : {...previous.resources, history: undefined};
          return {gate: 'ready', scope, resources: nextSnapshot(compatible, results), query: queryAtStart};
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
            return {gate: previous.gate === 'ready' ? 'ready' : 'error', scope,
              resources: Object.fromEntries(retained), query: previous.query};
          });
        }
      } finally {
        if (inflight === controller) inflight = null;
        if (!disposed && query.current !== queryAtStart &&
            (query.current.includeHistory !== queryAtStart.includeHistory || query.current.focus !== queryAtStart.focus)) load();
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

  useEffect(() => { trigger.current?.(); }, [includeHistory, focus]);
  if (!token) return {gate: "denied", resources: {}};
  return {...(snapshot.scope && snapshot.scope !== scope ? empty : snapshot), refresh: () => trigger.current?.()};
}
