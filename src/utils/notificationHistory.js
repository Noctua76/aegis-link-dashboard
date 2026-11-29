import catalog from '../config/notification-parameters.json' with { type: 'json' };
const repositories = { dashboard: 'Noctua76/aegis-link-dashboard', guard: 'Noctua76/noctua-panic-backend' };
export function notificationChangeDetails(history, id, currentValue) {
  const entry = history?.status === 'available' ? history.parameters?.[id] : null;
  const expected = repositories[id.split('.')[0]];
  const local = catalog.parameters[id];
  if (!entry || entry.status !== 'verified_change' || entry.parameter_id !== id || entry.source_repository !== expected ||
      !/^[a-f0-9]{40}$/.test(entry.commit_sha || '') || !Number.isSafeInteger(entry.release_reference?.deployment_id) ||
      entry.current?.value !== currentValue || (local && entry.current?.behavior_revision !== local.behavior_revision) ||
      entry.time_basis !== 'successful_deployment_observed_at' || typeof entry.last_changed_at !== 'string' || !Number.isFinite(Date.parse(entry.last_changed_at))) {
    return { lastChanged: 'Unknown', changedBy: 'Unknown' };
  }
  return { lastChanged: new Date(entry.last_changed_at).toLocaleString('el-GR', { timeZone: 'Europe/Athens' }),
    changedBy: entry.actor_verified === true && entry.actor_type === 'deployment_automation' && entry.changed_by === (id.startsWith('dashboard.') ? 'GitHub Pages deployment automation' : 'Railway deployment automation') && entry.status_publisher?.id === (id.startsWith('dashboard.') ? 41898282 : 68434857) && entry.status_publisher?.login === (id.startsWith('dashboard.') ? 'github-actions[bot]' : 'railway-app[bot]') ? entry.changed_by : 'Unknown' };
}
