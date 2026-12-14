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

// Durable cards come from the Backend. Browser storage contains capture IDs only.
export function nyraSeenKey(session) { return `aegis-nyra-seen:v2:${session?.user?.id}:${session?.user?.effective_company_id??session?.user?.company_id}`; }
export function createNyraTracker({key=null,storage=globalThis.localStorage}={}) {
  const seen=new Map(),cards=new Map();
  try { for(const id of JSON.parse(storage?.getItem(key)||'[]'))if(uuid.test(id))seen.set(id,true); } catch { /* unavailable preference storage */ }
  return {
    observe(captures,enabled=true,{complete=false}={}) {
      const newLive=[];if(!enabled){cards.clear();return{cards:[],newLive};}
      if(complete)cards.clear();
      for(const capture of captures){
        if(confirmedLive(capture)&&!seen.has(capture.id)) {seen.set(capture.id,true);newLive.push(capture.id);}
        cards.set(capture.id,{...capture,unconfirmed:false});
      }
      if(complete)for(const id of seen.keys())if(!cards.has(id))seen.delete(id);
      try{if(key)storage?.setItem(key,JSON.stringify([...seen.keys()]));}catch{/* no operational payload persisted */}
      return {cards:[...cards.values()].sort((a,b)=>Number(confirmedLive(b))-Number(confirmedLive(a))||String(b.started_at).localeCompare(String(a.started_at))),newLive};
    },
    clear(){cards.clear();},size(){return{cards:cards.size,seen:seen.size};}
  };
}

export function nyraTime(value) {
  const date = value && new Date(value);
  return date && Number.isFinite(date.getTime())
    ? date.toLocaleTimeString('el-GR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    : 'Άγνωστη ώρα';
}
