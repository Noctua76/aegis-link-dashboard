const statuses = new Map([['operational', 'Operational'], ['degraded', 'Degraded'], ['offline', 'Offline'], ['unknown', 'Unknown'], ['not_configured', 'Not configured']]);
export function statusTone(value) {
  if (['Operational', 'Implemented', 'Configured'].includes(value)) return 'positive';
  if (['Limited', 'Degraded'].includes(value)) return 'limited';
  if (value === 'Offline') return 'failure';
  return 'neutral';
}
export function settingValue(value, suffix = '') {
  return Number.isFinite(value) && value >= 0 ? `${value}${suffix}` : 'Unknown';
}
export function tenantPushEvidence(status, companyId, allowed) {
  const empty = { status: allowed ? 'Unknown' : 'Unavailable', configured: 'Unknown' };
  if (!Number.isSafeInteger(companyId) || companyId <= 0 || !allowed || status?.scope !== 'tenant' || Number(status?.company_id) !== companyId) return empty;
  const item = status.tenant?.find(item => item.name === 'push_notifications');
  const platform = status.platform?.find(item => item.name === 'push_notifications');
  return { status: statuses.get(item?.status) || 'Unknown',
    configured: platform?.configured === true ? 'Configured' : platform?.configured === false ? 'Not configured' : 'Unknown',
    activeSubscriptions: item?.active_subscriptions, subscribedGuards: item?.subscribed_guards,
    lastSubscriptionSeen: item?.last_subscription_seen, lastSuccess: item?.last_success_at, lastFailure: item?.last_failure_at,
  };
}
