import GuardShiftSummary from './GuardShiftSummary';
import { hasGuardOnDuty, guardLoginTime } from "../utils/guardDuty";
import "./GuardStatus.css";
import { operationalDate, operationalDuration } from "../utils/guardOperational";

function GuardIcon({ type }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {type === "site" ? <><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></> : type === "time" ? <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></> : <><path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3Z" /><path d="m9 12 2 2 4-4" /></>}
    </svg>
  );
}

function GuardStatus({ guard, operational, verified = true, onHistory }) {
  const onDuty = hasGuardOnDuty(guard);
  const cause = operational?.causes?.[0];
  const sessions=(operational?.duty_sessions||[]).filter(s=>String(s.site_id)===String(guard?.site_id));
  const shift=sessions.length===1?sessions[0]:null;
  const severity = cause ? operational.severity : 'normal';
  const tone = severity !== 'normal' ? severity : !verified ? 'unknown' : onDuty ? 'on' : 'off';
  return (
    <article className={`guard-status-card guard-duty-card guard-duty-card--${tone}`}>
      <div className="guard-duty-card-top">
        <span className="guard-duty-card-icon"><GuardIcon /></span>
        <span className="guard-duty-card-badge"><span aria-hidden="true" />{severity !== "normal" ? `${onDuty?"ON DUTY":"NO DUTY"} · ${severity.toUpperCase()}` : onDuty ? "ON DUTY" : "NO DUTY"}</span>
      </div>
      <div className="guard-duty-card-identity">
        <h3>{onDuty ? guard.full_name : guard?.display_name || "No guard on duty"}</h3>
        <p className="guard-duty-card-site"><GuardIcon type="site" /><span>{guard?.site_name || (onDuty ? "Site unavailable" : "None")}</span></p>
      </div>
      {cause && <div className="guard-operational-cause">
        <p><strong>{cause.description}</strong>{cause.incident_id ? ` · Incident #${cause.incident_id}` : ''}</p>
        <p>{onDuty ? 'On Duty' : 'No Duty'} · {cause.site_name || guard?.site_name}</p>
        <p>Source start {operationalDate(cause.source_started_at)}</p>
        <p>Observed {operationalDate(cause.observed_at || cause.started_at)}</p>
        <p>Assessment age {operationalDuration(cause.started_at)}{cause.acknowledged_at ? ' · Acknowledged' : ''}</p>
        {operational.causes.length > 1 && <p>+{operational.causes.length - 1} additional active {operational.causes.length === 2 ? 'cause' : 'causes'}</p>}
      </div>}
      {onDuty&&<GuardShiftSummary shift={shift} compact/>}
      {!verified && <p className="guard-operational-verification">Operational assessment is not currently verified.</p>}
      {guard?.guard_id && onHistory && <button className="guard-operational-button" onClick={() => onHistory(guard.guard_id)}>View History</button>}
      <div className="guard-duty-card-login">
        <GuardIcon type="time" />
        <span>Logged in <strong>{onDuty ? guardLoginTime(guard.check_in_time) : "—"}</strong></span>
      </div>
    </article>
  );
}

export default GuardStatus;
