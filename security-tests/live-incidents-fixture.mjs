export const timestamp = '2026-12-17T17:59:00Z';
export const syntheticSites = [
  {id:101,name:'Synthetic Gate',location:'West Gate',status:'active'},
  {id:102,name:'Synthetic Gate',location:'West Annex',status:'inactive'},
  {id:103,name:'Synthetic Archive',location:'Former Premises',status:'archived'},
  {id:104,name:'Synthetic Office',location:'Administration',status:'active'},
];
export const makeIncident = (id, status, site = syntheticSites[0], detail = {}) => ({
  id:String(id), reference:'SYN-' + id, site_id:site.id, site_name:site.name, guard_name:'Synthetic Recorded Guard ' + id,
  status, priority:'High', triggered_at:timestamp, resolved_at:status === 'resolved' ? timestamp : null,
  sms:'Sent', voice:'Answered', ai_summary:'Synthetic intake', needs_support:true, ...detail,
});
export function fixturePage(url, records, sites = syntheticSites, limit = 2, focus) {
  const offset = Number(url.searchParams.get('offset')) || 0;
  const view = url.searchParams.get('workspace') || (url.pathname.endsWith('/history') ? 'resolved' : 'open');
  const source = records.filter(record => view === 'resolved' ? record.status === 'resolved'
    : ['active','in_progress'].includes(record.status));
  const filters = url.searchParams;
  const search = (filters.get('search') || '').toLowerCase();
  const items = source.filter(row => (view === 'open' || view === row.status) &&
    (!filters.has('site_id') || String(row.site_id) === filters.get('site_id')) &&
    (!search || [row.reference,row.site_name,row.guard_name].some(value => value?.toLowerCase().includes(search))));
  items.sort((a,b) => Number(a.status !== 'active') - Number(b.status !== 'active') || Number(b.id)-Number(a.id));
  const focusedId = filters.get('focused_incident_id');
  const site_counts = {};
  for (const row of source) site_counts[row.site_id] = (site_counts[row.site_id] || 0) + 1;
  return {timezone:'Europe/Athens', items:items.slice(offset,offset+limit), total:items.length, limit, offset,
    previous:offset === 0 ? null : Math.max(0,offset-limit), next:offset+limit<items.length?offset+limit:null,
    focus:focus !== undefined ? focus : records.find(row => row.id === focusedId) || null,
    site_counts, sites:sites.filter(site=>view==='resolved'||site.status!=='archived'), confirmed_at:timestamp};
}
