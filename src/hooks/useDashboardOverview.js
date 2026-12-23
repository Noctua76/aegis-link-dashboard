import { useEffect, useState } from 'react';
import { getDashboardSessionToken, readDashboardSession, isSystemOwner } from '../utils/dashboardAuth.js';
import { nyraScope } from '../components/nyra/nyraLive.js';
import { readOverviewMetrics, readOverviewSites } from '../utils/dashboardOverview.js';

const REFRESH_MS = 15000;
const TIMEOUT_MS = 10000;
const METRICS = { path: '/dashboard/metrics', read: readOverviewMetrics };
const SITES = { path: '/sites?include_shift_schedule=overview', read: readOverviewSites, retainOnFailure: true };

function useOverviewEndpoint(baseUrl, session, enabled, endpoint) {
  const scope = nyraScope(session);
  const token = getDashboardSessionToken(session);
  const companyId = session?.user?.effective_company_id ?? session?.user?.company_id;
  const requireCompany = isSystemOwner(session?.user);
  const allowed = Boolean(enabled && token && companyId);
  const [snapshot, setSnapshot] = useState(null);

  useEffect(() => {
    if (!allowed) {
      setSnapshot(null);
      return;
    }
    let disposed = false;
    let pending = null;
    const matchesSession = () => scope === nyraScope(readDashboardSession());

    const clearIfContextChanged = () => {
      if (matchesSession()) return false;
      pending?.abort();
      setSnapshot({ scope, status: 'unavailable', data: null });
      return true;
    };
    const load = async () => {
      if (disposed || clearIfContextChanged() || pending) return;

      const controller = new AbortController();
      pending = controller;
      const deadline = setTimeout(() => controller.abort(), TIMEOUT_MS);
      try {
        const response = await fetch(baseUrl + endpoint.path, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
          cache: 'no-store',
          redirect: 'error',
        });
        if (!response.ok) throw Object.assign(Error('Dashboard data unavailable'), { status: response.status });

        const data = endpoint.read(await response.json(), companyId, requireCompany);
        if (!disposed && !clearIfContextChanged() && !controller.signal.aborted) {
          setSnapshot({ scope, status: 'ready', data });
        }
      } catch (error) {
        if (disposed || clearIfContextChanged()) return;
        const mayRetain = endpoint.retainOnFailure && !error.scopeChanged && ![401, 403].includes(error.status);
        setSnapshot(previous => mayRetain && previous?.scope === scope && previous.data
          ? { ...previous, status: 'stale' }
          : { scope, status: 'unavailable', data: null });
      } finally {
        clearTimeout(deadline);
        pending = null;
      }
    };

    const storageChanged = event => {
      if (!event.key || event.key === 'aegis-current-user') clearIfContextChanged();
    };

    window.addEventListener('storage', storageChanged);
    void load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      disposed = true;
      pending?.abort();
      clearInterval(timer);
      window.removeEventListener('storage', storageChanged);
    };
  }, [allowed, baseUrl, companyId, endpoint, requireCompany, scope, token]);

  if (!allowed) return { status: 'unavailable', data: null };
  return snapshot?.scope === scope ? snapshot : { status: 'loading', data: null };
}

export function useDashboardOverview(baseUrl, session, ready, capabilities) {
  const metrics = useOverviewEndpoint(baseUrl, session, ready && capabilities.dashboard, METRICS);
  const sites = useOverviewEndpoint(baseUrl, session, ready && capabilities.sites, SITES);
  return { metrics, sites };
}
