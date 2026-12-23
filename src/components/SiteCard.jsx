import { useId } from 'react';
import { overviewSiteStatus } from '../utils/dashboardOverview.js';

function statusLabel(status, schedule, assigned) {
  if (status === 'inactive') return 'Inactive';
  if (status === 'on-duty') return 'Guard on duty';
  if (schedule === 'unconfigured') {
    return assigned ? 'Shift schedule not configured' : 'No guards assigned · No shift schedule';
  }
  if (schedule === 'outside') return 'No shift scheduled now';
  if (schedule === 'current') return 'No guard on duty';
  return 'Shift schedule unavailable';
}

export default function SiteCard({ site, scheduleAvailable, open, onToggle }) {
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
        <span className="overview-site-status">{statusLabel(status, scheduleAvailable ? site.shift_schedule_status : null, site.guards_assigned)}</span>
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
