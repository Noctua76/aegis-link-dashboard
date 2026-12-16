export function normalizeOperationalSnapshot(value) {
  const valid = value && ['ready','stale','unavailable'].includes(value.status) && Array.isArray(value.guards) && value.guards.every(row => row && row.guard_id && Array.isArray(row.causes) && row.causes.every(c => c && c.id && ['critical','attention'].includes(c.severity) && Number.isFinite(Date.parse(c.started_at))));
  return valid ? value : {status:'unavailable'};
}
// A failed/partial assessment cannot certify resolution of a previous cause.
export function retainOperationalSnapshot(previous, incoming) {
  const next=normalizeOperationalSnapshot(incoming);
  if(next.status==='ready')return {...next,has_confirmed_snapshot:true};
  if(!previous?.guards)return next;
  const rows=new Map();
  for(const row of [...previous.guards,...(next.guards||[])]){
    const key=String(row.guard_id)+':'+String(row.site_id);
    const old=rows.get(key);const causes=new Map((old?.causes||[]).map(c=>[String(c.id),c]));
    for(const cause of row.causes||[])causes.set(String(cause.id),cause);
    rows.set(key,{...row,causes:[...causes.values()]});
  }
  return {...next,workspace:next.workspace?.reviews ? {...(previous.workspace||next.workspace),reviews:next.workspace.reviews} : previous.workspace||next.workspace,coverage:next.coverage||previous.coverage,ambiguous_patrols:next.ambiguous_patrols??previous.ambiguous_patrols,has_confirmed_snapshot:previous.has_confirmed_snapshot||previous.status==='ready'||!!previous.checked_at,guards:[...rows.values()]};
}
// The backend owns severity; the client only joins explicit guard identities.
export function operationalView(dutyRows, operational, dutyStatus = 'ready') {
  operational = normalizeOperationalSnapshot(operational);
  const verified = dutyStatus === 'ready' && operational?.status === 'ready';
  const map = new Map();
  for (const row of operational?.guards || []) {
    if (!row?.guard_id) continue;
    const prior = map.get(String(row.guard_id)) || { ...row, causes: [], duty_sessions: [] };
    prior.duty_sessions=[...prior.duty_sessions,...(row.duty_sessions||[])].filter((s,i,all)=>all.findIndex(x=>String(x.session_id)===String(s.session_id))===i);
    prior.causes = [...prior.causes, ...(row.causes || [])].filter((c, i, all) => all.findIndex(x => String(x.id) === String(c.id)) === i);
    prior.causes.sort((a,b) => (a.severity === 'critical' ? 0 : 1) - (b.severity === 'critical' ? 0 : 1) || String(a.started_at).localeCompare(String(b.started_at)));
    prior.severity = prior.causes.some(c => c.severity === 'critical') ? 'critical' : prior.causes.length ? 'attention' : 'normal';
    map.set(String(row.guard_id), prior);
  }
  const present = new Set(dutyRows.filter(r => r?.full_name?.trim()).map(r => String(r.guard_id)));
  const rows = dutyRows.map(guard => ({ guard, operational: map.get(String(guard?.guard_id)), verified }));
  for (const row of map.values()) if (!present.has(String(row.guard_id)) && row.causes.length) rows.push({guard:{guard_id:row.guard_id,site_id:row.site_id,site_name:row.site_name,display_name:row.guard_name},operational:row,verified});
  rows.sort((a,b) => (a.operational?.severity==='critical'?0:a.operational?.severity==='attention'?1:2)-(b.operational?.severity==='critical'?0:b.operational?.severity==='attention'?1:2));
  return { rows, verified, hasConfirmation:verified||!!operational.has_confirmed_snapshot||!!operational.checked_at, attention: [...map.values()].filter(r => r.severity === 'attention').length, critical: [...map.values()].filter(r => r.severity === 'critical').length };
}
export function operationalDate(value) {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Unknown';
  return new Date(value).toLocaleString(undefined, {timeZoneName:'short'});
}
export function operationalDuration(start, end = Date.now()) {
  const seconds = Math.max(0, Math.floor((new Date(end) - new Date(start)) / 1000));
  if (!Number.isFinite(seconds)) return 'Unknown';
  return `${Math.floor(seconds / 3600)}h ${Math.floor(seconds % 3600 / 60)}m ${seconds % 60}s`;
}

export function operationalTime24(value) {
  if (!value || !Number.isFinite(new Date(value).getTime())) return 'Unknown';
  return new Date(value).toLocaleTimeString(undefined, {hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
}
