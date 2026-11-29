// Backend system-status.js ALLOWED_STATUSES; preserve the backend's semantics.
const statuses = new Set(['operational', 'degraded', 'offline', 'unknown', 'not_configured']);
export default function SystemIntegrationStatus({ status }) {
  const value = status == null ? 'loading' : statuses.has(status) ? status : 'unknown';
  return <strong className="settings-service-status" data-status={value}>{value === 'loading' ? 'Loading' : value}</strong>;
}
