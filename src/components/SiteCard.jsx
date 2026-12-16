import { useId } from 'react';
import { overviewSiteStatus } from '../utils/dashboardOverview.js';

const statusLabels = {
  'on-duty': 'Guard on duty',
  'no-guard': 'No guard on duty',
  inactive: 'Inactive',
};

export default function SiteCard({ site, open, onToggle }) {
  const detailId = useId();
  const status = overviewSiteStatus(site);
  const location = site.location?.trim() || '—';
  const guard = site.active_guard?.trim();
  const hasLatest = status === 'on-duty' && guard && !['No active guard', 'Guarding suspended'].includes(guard);

  return (
    <article className={`site-card overview-site overview-site--${status}`}>
      <div>
        <h3>{site.name}</h3>
        <p className="overview-site-location">{location}</p>
        <span className="overview-site-status">{statusLabels[status]}</span>
      </div>
      <dl className="overview-site-numbers">
        <div><dt>On Duty</dt><dd>{site.on_duty}</dd></div>
        <div><dt>Assigned</dt><dd>{site.guards_assigned}</dd></div>
      </dl>
      <dl className="overview-site-guard">
        <dt>{hasLatest ? 'Latest active guard' : 'Active guard'}</dt>
        <dd>{hasLatest ? guard : status === 'on-duty' ? 'Unavailable' : 'No active guard'}</dd>
      </dl>
      <button type="button" className="overview-site-more" aria-expanded={open} aria-controls={detailId}
        onClick={onToggle}>
        Site Details <span aria-hidden="true">{open ? '−' : '+'}</span>
      </button>
      <dl id={detailId} className="overview-site-details" hidden={!open}>
        <dt>Company Phone</dt><dd>{site.site_phone?.trim() || '—'}</dd>
        <dt>Location</dt><dd>{location}</dd>
      </dl>
    </article>
  );
}
