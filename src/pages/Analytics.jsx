import { useEffect, useState } from "react";
import "./Analytics.css";
import { API_BASE_URL } from "../config/api";
import SiteAnalyticsChart from "../components/SiteAnalyticsChart";
import SiteAnalyticsReportActions from "../components/SiteAnalyticsReportActions";

const METRICS = [
  "trend",
  "coverage",
  "punctuality",
  "patrols",
  "incidents",
  "workload",
];

const PERIODS = [7, 30, 90];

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

function MetricPanel({ title, data, children }) {
  return (
    <section className="analytics-table-card">
      <h3>{title}</h3>
      {data ? children : <p>Data unavailable</p>}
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
  const [overview, setOverview] = useState(null);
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
          "/analytics/sites",
          token,
          controller.signal
        );

        if (controller.signal.aborted) return;

        setOverview(data);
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
  }, [token, refresh]);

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
            data.site_id != null &&
            String(data.site_id) !== siteId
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

  return (
    <div className="site-analytics">

      <header className="analytics-header">
        <h1>Operational Analytics</h1>
        <p>
          Site-level operational intelligence and recorded
          historical performance.
        </p>
      </header>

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
                  Required shifts: {number(item.required_shifts)}
                </span>

                <span>
                  Active incidents: {number(item.active_incidents)}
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
            <span>Current Operational Overview</span>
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
              label="Currently On Duty"
              value={
                coverage?.current_duty_status === "fresh"
                  ? coverage.guards_on_duty
                  : null
              }
            />

            <MetricCard
              label="Required Shifts"
              value={site.required_shifts}
            />

            <MetricCard
              label="Active Incidents"
              value={site.active_incidents}
            />

          </section>

          {!details && <p>Loading site metrics...</p>}

          {details && (
            <>
              <section className="analytics-table-card">
                <h3>Operational Trends · {days} Days</h3>

                <div className="analytics-trend-container">
                  <SiteAnalyticsChart data={details.trend} />
                </div>
              </section>

              <div className="analytics-detail-grid">

                <MetricPanel
                  title="Shift Coverage"
                  data={coverage}
                >
                  <MetricRow
                    label="Verified session coverage"
                    value={coverage?.verified_coverage_percent}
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

                  <p className="analytics-note">
                    Coverage of verified recorded sessions only,
                    not total required site coverage.
                  </p>
                </MetricPanel>

                <MetricPanel
                  title="Shift Punctuality"
                  data={punctuality}
                >
                  <MetricRow
                    label="Punctuality"
                    value={punctuality?.punctuality_percent}
                    suffix="%"
                  />

                  <MetricRow
                    label="Late arrivals"
                    value={punctuality?.late}
                  />

                  <MetricRow
                    label="Average lateness"
                    value={punctuality?.average_late_minutes}
                    suffix=" min"
                  />

                  <MetricRow
                    label="Unknown schedules"
                    value={punctuality?.schedule_unknown}
                  />
                </MetricPanel>

                <MetricPanel
                  title="Incident Performance"
                  data={incidents}
                >
                  <MetricRow
                    label="Recorded incidents"
                    value={incidents?.recorded_incidents}
                  />

                  <MetricRow
                    label="Acknowledged"
                    value={incidents?.acknowledged_incidents}
                  />

                  <MetricRow
                    label="Resolved"
                    value={incidents?.resolved_incidents}
                  />

                  <MetricRow
                    label="Average acknowledgement"
                    value={
                      incidents?.average_acknowledgement_minutes
                    }
                    suffix=" min"
                  />

                  <MetricRow
                    label="Average resolution"
                    value={incidents?.average_resolution_minutes}
                    suffix=" min"
                  />
                </MetricPanel>

                <MetricPanel
                  title="Guard Workload"
                  data={workload}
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
                    label="Longest recorded shift"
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

                  <MetricRow
                    label="Fatigue Risk"
                    value={null}
                  />

                  <MetricRow
                    label="Stability Score"
                    value={null}
                  />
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
                            className="analytics-patrol-card"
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

                            <MetricRow
                              label="Completion rate"
                              value={patrol?.completion_percent}
                              suffix="%"
                            />
                          </div>
                        );
                      }
                    )}

                  </div>
                ) : (
                  <p>Patrol data unavailable</p>
                )}
              </section>

              <details className="analytics-table-card">
                <summary>Calculation Notes</summary>

                <p>
                  Historical metrics use recorded operational data.
                  Complete historical coverage is not guaranteed.
                </p>

                <p>
                  Missing or unverified information is shown as
                  No Data.
                </p>

                <p>
                  Acknowledgement records awareness and does not
                  prove physical response.
                </p>

                <p>
                  Workload records do not establish actual fatigue
                  or rest outside the selected site.
                </p>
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