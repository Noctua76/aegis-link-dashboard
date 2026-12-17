import PageHeader from '../components/PageHeader';
import { useEffect, useId, useRef, useState } from "react";
import "./Analytics.css";
import { API_BASE_URL } from "../config/api";
import SiteAssessmentSummary from "../components/SiteAssessmentSummary";
import SiteAnalyticsChart from "../components/SiteAnalyticsChart";
import SiteAnalyticsReportActions from "../components/SiteAnalyticsReportActions";

const METRICS = [
  "trend",
  "coverage",
  "punctuality",
  "patrols",
  "incidents",
  "workload",
  "assessment",
];

const PERIODS = [7, 30, 90];

const PATROL_UNKNOWN_REASONS = {
  owner_not_unique: "No single verified guard assigned",
  limited_evidence: "Limited coverage evidence",
  assessment_incomplete: "Assessment not finished",
  observation_missing: "Observation missing",
  multiple_logs: "Conflicting patrol logs",
  eligibility_or_outcome_unverified: "Outcome or eligibility not verified",
  assessment_not_current: "Assessment data not current",
};

function number(value, suffix = "") {
  if (
    value === null ||
    value === undefined ||
    value === "" ||
    !Number.isFinite(Number(value))
  ) {
    return "No Data";
  }

  return `${Number(value).toLocaleString("en-GB", {
    maximumFractionDigits: 1,
  })}${suffix}`;
}

async function fetchAnalytics(path, token, signal) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
    cache: "no-store",
    signal,
  });

  if (!response.ok) {
    const error = new Error("Analytics unavailable");
    error.status = response.status;
    throw error;
  }

  const data = await response.json();

  if (data.status !== "ok") {
    throw new Error("Invalid analytics response");
  }

  return data;
}

function MetricCard({ label, value, suffix = "" }) {
  return (
    <div className="analytics-card">
      <span>{label}</span>
      <strong>{number(value, suffix)}</strong>
    </div>
  );
}

function MetricPanel({ title, data, summary, children }) {
  const dialog = useRef(null);
  const titleId = useId();
  return (
    <section className="analytics-table-card analytics-compact-panel">
      <h3>{title}</h3>
      {data ? <>
        <div className="analytics-compact-rows">{summary}</div>
        <button type="button" className="analytics-details-button"
          aria-haspopup="dialog" aria-label={`View details: ${title}`}
          onClick={() => dialog.current?.showModal()}>
          View Details
        </button>
        <dialog ref={dialog} className="analytics-details-modal" aria-labelledby={titleId}
          onClick={event => {
            if (event.target === dialog.current) dialog.current.close();
          }}>
          <div className="analytics-modal-content">
            <header>
              <h3 id={titleId}>{title}</h3>
              <button type="button" autoFocus onClick={() => dialog.current.close()}>Close</button>
            </header>
            {children}
          </div>
        </dialog>
      </> : <p>Data unavailable</p>}
    </section>
  );
}

function MetricRow({ label, value, suffix = "" }) {
  return (
    <div className="analytics-detail-row">
      <span>{label}</span>
      <strong>{number(value, suffix)}</strong>
    </div>
  );
}

function Analytics({ token, canExport }) {
  const [overviewState, setOverview] = useState(null);
  const [selectedSite, setSelectedSite] = useState("");
  const [days, setDays] = useState(7);
  const [detailState, setDetailState] = useState(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (!token) return;

    const controller = new AbortController();
    let timer;

    async function load() {
      try {
        const data = await fetchAnalytics(
          `/analytics/sites?days=${days}`,
          token,
          controller.signal
        );

        if (controller.signal.aborted) return;

        if (data.days !== days) throw new Error("Period mismatch");
        setOverview({days,data});
        setError("");

      } catch {
        if (!controller.signal.aborted) {
          setOverview(null);
          setError("Unable to load authorized site analytics.");
        }
      } finally {
        if (!controller.signal.aborted) {
          timer = setTimeout(load, 60000);
        }
      }
    }

    load();

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [token, refresh, days]);

  const overview = overviewState?.days === days ? overviewState.data : null;

  const sites = Array.isArray(overview?.sites)
    ? overview.sites
    : [];

  const site =
    sites.find(
      (item) => String(item.site_id) === selectedSite
    ) || sites[0] || null;

  const siteId = site ? String(site.site_id) : "";

  const detailKey = `${siteId}:${days}:${refresh}`;

  useEffect(() => {
    if (!token || !siteId) return;

    const controller = new AbortController();

    async function loadDetails() {
      const results = {};

      for (const metric of METRICS) {
        try {
          const data = await fetchAnalytics(
            `/analytics/sites/${encodeURIComponent(siteId)}/${metric}?days=${days}`,
            token,
            controller.signal
          );

          if (
            data.days !== days || (data.site_id != null &&
            String(data.site_id) !== siteId)
          ) {
            throw new Error("Site mismatch");
          }

          results[metric] = data;

        } catch (err) {
          if (controller.signal.aborted) return;

          if ([401, 403, 404].includes(err.status)) {
            setDetailState({
              key: detailKey,
              data: {},
              denied: true,
            });
            return;
          }

          results[metric] = null;
        }

        if (controller.signal.aborted) return;
      }

      setDetailState({
        key: detailKey,
        data: results,
      });
    }

    loadDetails();

    return () => controller.abort();

  }, [token, siteId, days, detailKey]);

  const details =
    detailState?.key === detailKey
      ? detailState.data
      : null;

  const denied =
    detailState?.key === detailKey &&
    detailState.denied;

  const coverage = details?.coverage;
  const punctuality = details?.punctuality;
  const incidents = details?.incidents;
  const workload = details?.workload;
  const assessment = details?.assessment;

  return (
    <div className="site-analytics">

      <PageHeader divider title="Operational Analytics" subtitle="Site-level operational intelligence and recorded historical performance." />

      <div className="analytics-toolbar">

        <label>
          Select Site
          <select
            value={siteId}
            disabled={!sites.length}
            onChange={(event) =>
              setSelectedSite(event.target.value)
            }
          >
            {!sites.length && (
              <option value="">No available sites</option>
            )}

            {sites.map((item) => (
              <option
                key={item.site_id}
                value={String(item.site_id)}
              >
                {item.site_name}
              </option>
            ))}
          </select>
        </label>

        <div className="analytics-periods">
          {PERIODS.map((period) => (
            <button
              key={period}
              type="button"
              className={days === period ? "selected" : ""}
              aria-pressed={days === period}
              onClick={() => setDays(period)}
            >
              {period} Days
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setRefresh((value) => value + 1)}
        >
          Refresh
        </button>

      </div>

      {error && (
        <p role="alert">{error}</p>
      )}

      {!error && !overview && (
        <p>Loading site analytics...</p>
      )}

      {overview && (
        <section className="analytics-table-card">
          <h3>Sites Overview</h3>

          <div className="analytics-sites-list">

            {sites.map((item) => (
              <button
                type="button"
                key={item.site_id}
                className={
                  String(item.site_id) === siteId
                    ? "analytics-site selected"
                    : "analytics-site"
                }
                onClick={() =>
                  setSelectedSite(String(item.site_id))
                }
              >
                <strong>{item.site_name}</strong>

                <span>
                  Guards: {number(item.assigned_guards)}
                </span>

                <span>
                  Total incidents: {number(item.total_incidents)}
                </span>
              </button>
            ))}

          </div>
        </section>
      )}

      {site && !denied && (
        <>
          <header className="analytics-site-header">
            <h2>{site.site_name}</h2>
            <span>Operational Performance Overview</span>
          </header>
{canExport && (
  <SiteAnalyticsReportActions
    key={`${siteId}:${days}`}
    token={token}
    siteId={siteId}
    days={days}
  />
)}
          <section className="analytics-overview">

            <MetricCard
              label="Assigned Guards"
              value={site.assigned_guards}
            />

            <MetricCard
              label="Guard Performance Score"
              value={assessment?.guard_performance_score}
              suffix="/100"
            />
            <MetricCard
              label="Shift Coverage Rate"
              value={assessment?.shift_coverage_rate}
              suffix="%"
            />
            <MetricCard
              label="Total Incidents"
              value={site.total_incidents}
            />

          </section>

          <p className="analytics-note">The coverage score needs complete records for the selected period. Partial coverage is shown below. Guard Performance Score evaluates the team, not individual guards.</p>
          {!details && <p>Loading site metrics...</p>}

          {details && (
            <>
              <SiteAssessmentSummary assessment={assessment} siteName={site.site_name} days={days} />
              <section className="analytics-table-card analytics-staffing-panel">
                <h3>Historical Staffing · {days} Days</h3>
                <MetricRow label="Minimum historically assigned guards" value={coverage?.minimum_assigned_guards} />
                <MetricRow label="Average historically assigned guards" value={coverage?.average_assigned_guards} />
                <MetricRow label="Staffing Adequacy" value={assessment?.staffing_adequacy} suffix="%" />
                <p className="analytics-note">These figures use staffing and shift settings recorded during the selected period. Missing historical records are shown as No Data.</p>
              </section>
              <section className="analytics-table-card analytics-staffing-panel">
                <h3>Staffing Design · Settings Reference</h3>
                <MetricRow label="Required weekly hours" value={coverage?.current_staffing_design?.weekly_required_hours} suffix=" h" />
                <MetricRow label="Recommended minimum guards (8h × 5 days)" value={coverage?.current_staffing_design?.recommended_minimum_guards} />
                <MetricRow label="Staffing capacity" value={coverage?.current_staffing_design?.staffing_capacity_percent} suffix="%" />
                <MetricRow label="Planned shift quality" value={coverage?.current_staffing_design?.planned_shift_quality_percent} suffix="%" />
                <MetricRow label="Planned shifts over 8 hours" value={coverage?.current_staffing_design?.planned_extended_shifts} />
                <MetricRow label="Longest planned shift" value={coverage?.current_staffing_design?.longest_planned_shift_hours} suffix=" h" />
                <p className="analytics-note">This section evaluates the current staffing and shift configuration, regardless of the selected date range. An 8-hour shift and 40-hour week are planning benchmarks, not proof of actual rest or legal compliance.</p>
              </section>
              <section className="analytics-table-card">
                <h3>Operational Trends · {days} Days</h3>

                <div className="analytics-trend-container">
                  <SiteAnalyticsChart data={details.trend} />
                </div>
              </section>

              <div className="analytics-detail-grid analytics-balanced-grid" key={detailKey}>

                <MetricPanel
                  title="Shift Coverage"
                  data={coverage}
                  summary={<>
                    <MetricRow label="Verified coverage (recorded hours only)" value={coverage?.recorded_required_coverage_percent} suffix="%" />
                    <MetricRow label="Verified sessions" value={coverage?.verified_sessions} />
                    <MetricRow label="Unverified minutes" value={coverage?.unverified_required_minutes} suffix=" min" />
                    <MetricRow label="Possible shift extensions" value={coverage?.observed_continuations} />
                  </>}
                >
                  <MetricRow
                    label="Verified coverage (recorded hours only)"
                    value={coverage?.recorded_required_coverage_percent}
                    suffix="%"
                  />

                  <MetricRow
                    label="Verified sessions"
                    value={coverage?.verified_sessions}
                  />

                  <MetricRow
                    label="Unknown sessions"
                    value={coverage?.unknown_sessions}
                  />

                  <MetricRow label="Recorded required minutes" value={coverage?.recorded_required_minutes} />
                  <MetricRow label="Verified covered minutes" value={coverage?.verified_required_covered_minutes} />
                  <MetricRow label="Unverified minutes (not confirmed gaps)" value={coverage?.unverified_required_minutes} />
                  <MetricRow label="Possible shift extensions" value={coverage?.observed_continuations} />
                  <MetricRow label="Recorded extension minutes" value={coverage?.observed_continuation_minutes} />
                  <MetricRow label="Observed handover punctuality" value={coverage?.observed_handover_percent} suffix="%" />
                  <MetricRow label="Observed late replacements" value={coverage?.observed_late_replacements} />
                  <MetricRow label="Observed replacement delay" value={coverage?.observed_replacement_delay_minutes} suffix=" min" />
                  <p className="analytics-note">Only verified records are counted. Unverified time is not a confirmed gap in physical coverage. Possible shift extensions do not prove a replacement was late.</p>
                </MetricPanel>

                <MetricPanel
                  title="Shift Punctuality"
                  data={punctuality}
                  summary={<>
                    <MetricRow label="Punctuality" value={punctuality?.punctuality_percent} suffix="%" />
                    <MetricRow label="Sessions with known schedule" value={punctuality?.known_schedule_sessions} />
                    <MetricRow label="Late session starts" value={punctuality?.late} />
                    <MetricRow label="Average recorded lateness" value={punctuality?.average_late_minutes} suffix=" min" />
                  </>}
                >
                  <MetricRow
                    label="Punctuality"
                    value={punctuality?.punctuality_percent}
                    suffix="%"
                  />

                  <MetricRow
                    label="Late session starts"
                    value={punctuality?.late}
                  />

                  <MetricRow
                    label="Average lateness"
                    value={punctuality?.average_late_minutes}
                    suffix=" min"
                  />

                  <MetricRow label="Sessions with known schedule" value={punctuality?.known_schedule_sessions} />
                  <MetricRow label="Allowed start tolerance" value={punctuality?.tolerance_minutes} suffix=" min" />
                  <MetricRow label="Possible extensions excluded" value={punctuality?.continuation_candidates} />
                  <MetricRow
                    label="Unknown schedules"
                    value={punctuality?.schedule_unknown}
                  />
                  <p className="analytics-note">Measures recorded Web App session start against the scheduled start, not physical arrival. Only sessions with known schedules are included.</p>
                </MetricPanel>

                <MetricPanel
                  title="Incident Performance"
                  data={incidents}
                  summary={<>
                    <MetricRow label="Total recorded incidents" value={incidents?.recorded_incidents} />
                    <MetricRow label="High / critical priority" value={incidents?.high_priority_incidents} />
                    <MetricRow label="Acknowledged" value={incidents?.acknowledged_incidents} />
                    <MetricRow label="Resolved" value={incidents?.resolved_incidents} />
                  </>}
                >
                  <MetricRow
                    label="Total recorded incidents"
                    value={incidents?.recorded_incidents}
                  />

                  <MetricRow label="High / critical priority" value={incidents?.high_priority_incidents} />
                  <MetricRow label="Unknown priority" value={incidents?.unknown_priority_incidents} />
                  <MetricRow label="Records with date only (no verified time)" value={incidents?.legacy_calendar_date_incidents} />
                  <MetricRow
                    label="Acknowledged"
                    value={incidents?.acknowledged_incidents}
                  />

                  <MetricRow
                    label="Resolved"
                    value={incidents?.resolved_incidents}
                  />

                  <MetricRow
                    label="Average time to acknowledge"
                    value={
                      incidents?.average_acknowledgement_minutes
                    }
                    suffix=" min"
                  />

                  <MetricRow
                    label="Average time to resolve"
                    value={incidents?.average_resolution_minutes}
                    suffix=" min"
                  />
                  <MetricRow label="Acknowledgement time samples" value={incidents?.acknowledgement_samples} />
                  <MetricRow label="Resolution time samples" value={incidents?.resolution_samples} />
                  <p className="analytics-note">Counts all recorded incident statuses. Acknowledgement means an authorized user marked the alert as seen. Average times require verified start and end times. Test notifications are not incidents; a real Panic Alert used as a test is still an incident record.</p>
                </MetricPanel>

                <MetricPanel
                  title="Guard Workload"
                  data={workload}
                  summary={<>
                    <MetricRow label="Verified recorded hours" value={workload?.verified_guard_hours} suffix=" h" />
                    <MetricRow label="Recorded guards" value={workload?.recorded_guards} />
                    <MetricRow label="Longest verified session" value={workload?.longest_shift_minutes} suffix=" min" />
                    <MetricRow label="Shortest recorded same-site gap" value={workload?.shortest_recorded_gap_minutes} suffix=" min" />
                  </>}
                >
                  <MetricRow
                    label="Verified recorded hours"
                    value={workload?.verified_guard_hours}
                    suffix=" h"
                  />

                  <MetricRow
                    label="Recorded guards"
                    value={workload?.recorded_guards}
                  />

                  <MetricRow
                    label="Longest verified session"
                    value={workload?.longest_shift_minutes}
                    suffix=" min"
                  />

                  <MetricRow
                    label="Shortest same-site recorded gap"
                    value={
                      workload?.shortest_recorded_gap_minutes
                    }
                    suffix=" min"
                  />

                  <p className="analytics-note">These are verified Web App sessions, not proof of full shift duration, fatigue or rest between assignments.</p>
                </MetricPanel>

              </div>

              <section className="analytics-table-card">
                <h3>Patrol Performance</h3>

                {details.patrols?.patrols ? (
                  <div className="analytics-detail-grid">

                    {["recurring", "manual", "random"].map(
                      (type) => {
                        const patrol =
                          details.patrols.patrols[type];

                        return (
                          <div
                            className={`analytics-patrol-card${type === "random" ? " analytics-patrol-full-width" : ""}`}
                            key={type}
                          >
                            <h4>{type.toUpperCase()}</h4>

                            <MetricRow
                              label="Recorded"
                              value={patrol?.total}
                            />

                            <MetricRow
                              label="Completed"
                              value={patrol?.completed}
                            />

                            <MetricRow
                              label="Completed late"
                              value={patrol?.completed_late}
                            />

                            <MetricRow
                              label="Missed"
                              value={patrol?.missed}
                            />

                            <MetricRow
                              label="Pending"
                              value={patrol?.pending}
                            />

                            <MetricRow
                              label="Unknown"
                              value={patrol?.unknown}
                            />

                            <MetricRow label="Known final outcomes" value={patrol?.known_final_outcomes} />
                            <MetricRow
                              label="Verified Completion Rate"
                              value={patrol?.completion_percent}
                              suffix="%"
                            />
                            {patrol?.unknown > 0 && Object.keys(patrol.unknown_reasons || {}).length > 0 && (
                              <details className="analytics-unknown-reasons">
                                <summary>Why patrols are unknown</summary>
                                {Object.entries(patrol.unknown_reasons).map(([reason, count]) => (
                                  <MetricRow key={reason} label={PATROL_UNKNOWN_REASONS[reason] || "Unverified outcome"} value={count} />
                                ))}
                              </details>
                            )}
                          </div>
                        );
                      }
                    )}

                  </div>
                ) : (
                  <p>Patrol data unavailable</p>
                )}
                <p className="analytics-note">Completion rates use only known final outcomes (completed, completed late, or missed). Pending and unknown patrols are excluded. Unknown does not mean missed.</p>
              </section>

              <details className="analytics-table-card">
                <summary>Calculation Notes</summary>

                <p>All scores use records for the selected site and period. Missing or unverified information is shown as No Data, not zero.</p>
                <p>Team performance: 40% punctuality and 60% on-time patrols, with at least five known samples of each and no unknown outcomes.</p>
                <p>Site score: 25% shift coverage, 15% handover, 25% on-time patrols, 20% historical staffing quality and 15% incident resolution. If there are no recorded incidents, the remaining weights are adjusted proportionally. Every applicable component needs sufficient evidence.</p>
                <p>The risk indicator highlights recorded incidents and operational weaknesses for review. A Panic Alert does not itself reduce the guard performance score.</p>
                <p>Recorded sessions do not prove physical attendance, fatigue or rest outside the site.</p>
              </details>
            </>
          )}
        </>
      )}

      {denied && (
        <p role="alert">
          Site analytics access is unavailable.
        </p>
      )}

    </div>
  );
}

export default Analytics;
