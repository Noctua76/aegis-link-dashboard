import { incidentAttentionDescription } from '../utils/incidentAttention.js';

export default function IncidentAttentionBadge({ attention, count, sidebar = false }) {
  const value = count ?? attention.counts?.total;
  if (sidebar && value === 0 && attention.freshness === 'current') return null;
  return <span className="incident-attention-indicator" title={incidentAttentionDescription(attention)}>
    <span className="incident-attention-count" aria-hidden="true">{value ?? (attention.freshness === 'loading' ? '…' : '?')}</span>
    {attention.freshness === 'stale' && <span className="incident-attention-stale" aria-hidden="true">!</span>}
    <span className="incident-attention-sr" role="status">{incidentAttentionDescription(attention)}</span>
  </span>;
}
