import { getDashboardSessionToken, hasDashboardPermission } from '../../utils/dashboardAuth.js';

export const NYRA_CARD_LIMIT = 40;
export const NYRA_SEEN_LIMIT = 512;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const recordingStates = new Set(['PREPARED', 'STARTING', 'RECORDING', 'STOPPED', 'INTERRUPTED']);

export function nyraScope(session, ready = true) {
  const u = session?.user;
  return JSON.stringify([ready, getDashboardSessionToken(session), u?.id, u?.effective_company_id ?? u?.company_id,
    u?.tenant_context_company_id, u?.tenant_context_active, u?.tenant_context_can_mutate,
    u?.role, u?.role_code, u?.is_system_owner, u?.access_mode, u?.authorization_version, u?.permissions]);
}

export function canReceiveNyraLive(session, ready) {
  const u = session?.user;
  return Boolean(ready && getDashboardSessionToken(session) && u && u.access_mode === 'standard' &&
    !(u.tenant_context_active && !u.tenant_context_can_mutate) &&
    hasDashboardPermission(u, 'shift_reports.view') && hasDashboardPermission(u, 'shift_reports.live_view'));
}

export function confirmedLive(capture) {
  return capture?.connection_state === 'CONNECTED' && capture?.recording_state === 'RECORDING';
}

export function parseNyraFeed(data, companyId) {
  if (data?.status !== 'ok' || typeof data.enabled !== 'boolean' || !Array.isArray(data.captures) || data.captures.length > 50) {
    throw Error('NYRA_TELEMETRY_UNAVAILABLE');
  }
  const ids = new Set();
  const captures = data.captures.filter(c => {
    if (!c || !uuid.test(c.id || '') || c.mode !== 'LIVE' || !recordingStates.has(c.recording_state) ||
      !['CONNECTED', 'DISCONNECTED'].includes(c.connection_state) ||
      (c.company_id !== undefined && String(c.company_id) !== String(companyId)) || ids.has(c.id)) return false;
    ids.add(c.id);
    return true;
  });
  return { enabled: data.enabled, captures: data.enabled ? captures : [] };
}

// Bounded, memory-only state: no names, tokens, video or operational history are
// persisted in browser storage. A capture id, not a reconnect's room id, is its identity.
export function createNyraTracker() {
  const seen = new Map();
  const cards = new Map();
  return {
    observe(captures, enabled = true) {
      const newLive = [];
      if (!enabled) { cards.clear(); return { cards: [], newLive }; }
      const present = new Set(captures.map(c => c.id));
      for (const [id, c] of cards) if (!present.has(id)) cards.set(id, { ...c, unconfirmed: true });
      for (const capture of captures) {
        const live = confirmedLive(capture);
        if (live && !seen.has(capture.id)) {
          seen.set(capture.id, true);
          newLive.push(capture.id);
        }
        if (live || cards.has(capture.id)) cards.set(capture.id, { ...capture, unconfirmed: false });
      }
      while (cards.size > NYRA_CARD_LIMIT) cards.delete(cards.keys().next().value);
      while (seen.size > NYRA_SEEN_LIMIT) seen.delete(seen.keys().next().value);
      return { cards: [...cards.values()].reverse(), newLive };
    },
    clear() { seen.clear(); cards.clear(); },
    size() { return { cards: cards.size, seen: seen.size }; },
  };
}

export function nyraTime(value) {
  const date = value && new Date(value);
  return date && Number.isFinite(date.getTime())
    ? date.toLocaleTimeString('el-GR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    : 'Άγνωστη ώρα';
}
