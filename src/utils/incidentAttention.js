// Counts come from the complete tenant-scoped /incidents/live response, never site cards.
export const emptyIncidentAttention = () => ({ counts: null, freshness: 'loading', lastConfirmedAt: null });

export function countOpenIncidents(rows) {
  if (!Array.isArray(rows)) throw new Error('Invalid incident list');
  const incidents = new Map();
  for (const row of rows) {
    if (!row || !/^[1-9]\d*$/.test(String(row.id)) || !['active', 'in_progress', 'resolved'].includes(row.status)) {
      throw new Error('Invalid incident record');
    }
    const id = String(row.id);
    if (incidents.has(id) && incidents.get(id) !== row.status) throw new Error('Conflicting incident records');
    incidents.set(id, row.status);
  }
  let active = 0, inProgress = 0;
  for (const status of incidents.values()) {
    if (status === 'active') active++;
    if (status === 'in_progress') inProgress++;
  }
  return { active, inProgress, total: active + inProgress };
}

// The caller uses the existing five-second site-monitoring polling cadence.
// This tracker has no independent interval and stores no incident contents or credentials.
export function createIncidentAttentionTracker({ url, headers, onChange, fetchImpl = globalThis.fetch, now = () => new Date().toISOString(), timeoutMs = 12000 }) {
  let state = emptyIncidentAttention(), disposed = false, pending = null, controller;
  const publish = next => { if (!disposed) { state = next; onChange(next); } };
  return {
    refresh() {
      if (disposed || pending) return pending;
      controller = new AbortController();
      let deadline;
      pending = (async () => {
        try {
          const counts = await Promise.race([
            (async () => {
              const response = await fetchImpl(url, { headers, cache: 'no-store', signal: controller.signal });
              if (!response.ok) throw Object.assign(new Error('Incident refresh unavailable'), { status: response.status });
              return countOpenIncidents(await response.json());
            })(),
            new Promise((_, reject) => { deadline = setTimeout(() => { controller.abort(); reject(new Error('Incident refresh deadline')); }, timeoutMs); }),
          ]);
          publish({ counts, freshness: 'current', lastConfirmedAt: now() });
        } catch (error) {
          publish([401, 403].includes(error?.status)
            ? { counts: null, freshness: 'unavailable', lastConfirmedAt: null }
            : { ...state, freshness: state.counts ? 'stale' : 'unavailable' });
        } finally { clearTimeout(deadline); pending = null; }
      })();
      return pending;
    },
    dispose() { disposed = true; controller?.abort(); },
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
