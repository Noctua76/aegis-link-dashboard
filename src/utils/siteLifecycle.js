// Only current operational collections use this boundary. History remains unfiltered.
export const isCurrentSite = row => !!row && (row.site_status ?? row.siteStatus ?? row.status) !== 'archived';
export const currentSites = rows => Array.isArray(rows) ? rows.filter(isCurrentSite) : [];
export function excludeArchivedOperational(snapshot, exclusions = {}) {
 if (!snapshot?.guards) return snapshot;
 const sites = new Set((exclusions.site_ids || []).map(String));
 const guards = new Set((exclusions.guard_ids || []).map(String));
 return {...snapshot, guards:snapshot.guards.filter(row => isCurrentSite(row) && !sites.has(String(row.site_id)) && !guards.has(String(row.guard_id)))};
}
