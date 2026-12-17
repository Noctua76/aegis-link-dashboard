// Counts come only from the tenant aggregate in the existing site-monitoring response.
export const emptyIncidentAttention = () => ({ counts: null, freshness: 'loading', lastConfirmedAt: null });

export function normalizeOpenIncidentCounts(counts) {
  if (!counts || typeof counts !== 'object' || Array.isArray(counts) ||
      !Number.isSafeInteger(counts.active) || counts.active < 0 ||
      !Number.isSafeInteger(counts.in_progress) || counts.in_progress < 0 ||
      !Number.isSafeInteger(counts.active + counts.in_progress)) throw new Error('Invalid incident aggregate');
  return { active: counts.active, inProgress: counts.in_progress, total: counts.active + counts.in_progress };
}

// The caller uses the existing five-second site-monitoring polling cadence.
// This tracker has no independent interval and stores no incident contents or credentials.
export function createIncidentAttentionTracker({ url, headers, onChange, onMonitoring, fetchImpl = globalThis.fetch, now = () => new Date().toISOString(), timeoutMs = 12000 }) {
  let state = emptyIncidentAttention(), disposed = false, pending = null;
  const publish = next => { state = next; onChange(next); };
  return {
    refresh(requestUrl = url, onSnapshot, {replace = false, onFailure} = {}) {
      if (disposed) return;
      if (pending?.url === requestUrl && !replace) return pending.promise;
      pending?.controller.abort();
      const request = {url: requestUrl, controller: new AbortController()};
      pending = request;
      const isCurrent = () => !disposed && pending === request;
      request.promise = (async () => {
        let received = false, deadline;
        try {
          const data = await Promise.race([
            (async () => {
              const response = await fetchImpl(requestUrl, { headers, cache: 'no-store', signal: request.controller.signal });
              if (!response.ok) throw Object.assign(new Error('Incident refresh unavailable'), { status: response.status });
              return response.json();
            })(),
            new Promise((_, reject) => {
              const signal = request.controller.signal;
              const canceled = () => reject(new Error('Incident refresh canceled'));
              if (signal.aborted) canceled();
              else signal.addEventListener('abort', canceled, {once:true});
              deadline = setTimeout(() => request.controller.abort(), timeoutMs);
            }),
          ]);
          if (!isCurrent()) return;
          received = true;
          onSnapshot?.(data);
          if (Array.isArray(data?.cards)) onMonitoring?.(data.cards);
          const counts = normalizeOpenIncidentCounts(data?.open_incident_counts);
          publish({ counts, freshness: 'current', lastConfirmedAt: data?.workspace?.confirmed_at || now() });
        } catch (error) {
          if (!isCurrent()) return;
          if (!received) onSnapshot?.(null);
          const denied = [401, 403].includes(error?.status);
          publish(denied ? { counts: null, freshness: 'unavailable', lastConfirmedAt: null }
            : { ...state, freshness: state.counts ? 'stale' : 'unavailable' });
          onFailure?.(denied);
        } finally {
          clearTimeout(deadline);
          if (pending === request) pending = null;
        }
      })();
      return request.promise;
    },
    dispose() { disposed = true; pending?.controller.abort(); },
  };
}

export function incidentAttentionTone(attention) {
  return attention.counts?.active > 0 ? 'active' : attention.counts?.inProgress > 0 ? 'progress' : '';
}

export function incidentAttentionDescription(attention) {
  if (!attention.counts) return attention.freshness === 'loading' ? 'Incident counts loading' : 'Incident counts unavailable';
  const { active, inProgress, total } = attention.counts;
  return `${total} open incidents: ${active} Active, ${inProgress} In Progress${attention.freshness === 'stale' ? '. Refresh unavailable; last confirmed counts' : ''}`;
}
