import { getDashboardAuthHeaders, readDashboardSession } from './dashboardAuth.js';
import { nyraScope } from '../components/nyra/nyraLive.js';

// Four-second cadence leaves request time within the five-second foreground target.
// An unchanged unread count is never used as a proxy for an unchanged report list.
export const SHIFT_REPORT_REFRESH_MS = 4000;

export function scopedReportRequest(baseUrl, session, fetchImpl = globalThis.fetch, readSession = readDashboardSession) {
  const scope = nyraScope(session);
  const assertCurrent = () => {
    if (scope !== nyraScope(readSession())) throw Object.assign(Error('Η συνεδρία ή η εταιρεία άλλαξε.'), { scopeChanged: true });
  };
  return async (path, init = {}) => {
    assertCurrent();
    const response = await fetchImpl(baseUrl + path, { ...init, headers: { ...getDashboardAuthHeaders(session), ...init.headers }, cache: 'no-store', redirect: 'error' });
    const type = response.headers.get('content-type') || '';
    const data = type.includes('application/pdf') && response.ok ? await response.blob() : await response.json().catch(() => ({}));
    assertCurrent();
    if (!response.ok) throw Object.assign(Error(data.message || 'Request failed'), { status: response.status });
    return data;
  };
}

export function startReportRefresh({ load, onData, onError, isCurrent = () => true,
  doc = globalThis.document, win = globalThis.window, timeoutMs = 10000 }) {
  let disposed = false, denied = false, pending = null, controller;
  const current = () => !disposed && isCurrent();
  const refresh = () => {
    if (!current() || denied || doc?.visibilityState === 'hidden') return Promise.resolve();
    if (pending) return pending;
    controller = new AbortController();
    const request = controller;
    let deadline;
    pending = (async () => {
      try {
        const data = await Promise.race([
          load(request.signal),
          new Promise((_, reject) => { deadline = setTimeout(() => { request.abort(); reject(Error('Report refresh unavailable')); }, timeoutMs); }),
        ]);
        if (current()) onData(data);
      } catch (error) {
        if (!current() || error.scopeChanged) return;
        denied = [401, 403].includes(error.status);
        onError?.(error);
      } finally { clearTimeout(deadline); pending = null; }
    })();
    return pending;
  };
  const timer = setInterval(refresh, SHIFT_REPORT_REFRESH_MS);
  const foreground = () => { void refresh(); };
  doc?.addEventListener('visibilitychange', foreground);
  win?.addEventListener('focus', foreground);
  win?.addEventListener('online', foreground);
  void refresh();
  return {
    refresh,
    dispose() {
      disposed = true; clearInterval(timer); controller?.abort();
      doc?.removeEventListener('visibilitychange', foreground);
      win?.removeEventListener('focus', foreground);
      win?.removeEventListener('online', foreground);
    },
  };
}
