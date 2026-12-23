import { useState } from 'react';
import { isSystemOwner } from '../utils/dashboardAuth.js';
import { DASHBOARD_METRICS, SITE_FILTERS, selectOverviewSites } from '../utils/dashboardOverview.js';
import PageHeader from './PageHeader';
import SiteCard from './SiteCard';
import './DashboardOverview.css';

const metricLabels = { loading: 'Loading…', unavailable: 'Unavailable', no_data: 'No data' };

export default function DashboardOverview({ metrics, sites, user, ready }) {
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(() => new Set());
  const toggleSite = id => setExpanded(previous => {
    const next = new Set(previous);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  const { counts, visible } = selectOverviewSites(sites.data ?? [], category, query);

  const ownerWorkspace = isSystemOwner(user) && !user?.tenant_context_active;
  const company = ownerWorkspace ? 'System Owner workspace' : user?.effective_company_name;
  const access = user?.access_mode === 'read_only' ? 'Read-only preview'
    : user?.tenant_context_active && !user?.tenant_context_can_mutate ? 'Read only'
    : user?.tenant_context_can_mutate ? 'Administrative access'
    : user?.role_name;

  return (
    <section className="dashboard-overview" aria-label="Dashboard overview">
      <PageHeader divider className="overview-header" title="Aegis Link Operations Console"
        subtitle="Live overview of incidents, personnel and sites"
        meta={ready && company && <p className="overview-context"><strong>{company}</strong>{access}</p>} />
      <section className="overview-metrics" aria-label="Operational metrics" aria-live="polite">
        {DASHBOARD_METRICS.map(([key, title, description]) => {
          const metric = metrics.data?.[key] ?? { status: metrics.status };
          const tone = metric.value > 0 && (key === 'activeIncidents' ? 'alert' : key === 'guardsOnDuty' ? 'duty' : '');
          return (
            <article key={key} className="overview-metric" data-tone={tone || undefined} data-metric={key} data-status={metric.status}>
              <h2>{title}</h2>
              <strong className={metric.status !== 'available' || key === 'responseTime' ? 'overview-metric-compact' : undefined}>
                {metric.status === 'available' ? metric.value : metricLabels[metric.status]}
              </strong>
              <p>{description}</p>
            </article>
          );
        })}
      </section>

      <section aria-labelledby="overview-sites-heading" aria-busy={sites.status === 'loading'}>
        <div className="overview-sites-heading">
          <h2 id="overview-sites-heading">Sites Overview</h2>
          {sites.data && <span role="status">{visible.length} of {counts.all} sites</span>}
        </div>
        <div className="overview-site-tools">
          <div className="overview-site-filters" role="group" aria-label="Site status">
            {SITE_FILTERS.map(([key, label]) => (
              <button type="button" key={key} aria-pressed={category === key} disabled={!sites.data}
                onClick={() => setCategory(key)}>
                {label}{sites.data ? ` · ${counts[key]}` : ''}
              </button>
            ))}
          </div>
          <input type="search" aria-label="Search sites" placeholder="Search sites…" value={query} disabled={!sites.data}
            onChange={event => setQuery(event.target.value)} />
        </div>
        {sites.status === 'stale' && <p className="overview-stale" role="status">Sites unavailable. Showing last confirmed data.</p>}
        {sites.status === 'loading' && <p className="overview-sites-empty" role="status">Loading sites…</p>}
        {sites.status === 'unavailable' && <p className="overview-sites-empty" role="status">Sites unavailable.</p>}
        {sites.data && (visible.length > 0 ? (
          <div className="overview-sites">
            {visible.map(site => <SiteCard key={site.id} site={site} scheduleAvailable={sites.status === 'ready'}
              open={expanded.has(site.id)} onToggle={() => toggleSite(site.id)} />)}
          </div>
        ) : (
          <p className="overview-sites-empty" role="status">{counts.all ? 'No sites match these filters.' : 'No sites available.'}</p>
        ))}
      </section>
    </section>
  );
}
