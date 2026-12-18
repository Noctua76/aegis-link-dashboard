import PageHeader from '../components/PageHeader';
import { useEffect, useState } from "react";
import "./EventLogs.css";
import { API_BASE_URL } from "../config/api";
import {
  getDashboardSessionToken,
  hasDashboardPermission,
  readDashboardSession,
} from "../utils/dashboardAuth";


function statusClass(status = "") {
  return status.toLowerCase().replaceAll(" ", "-");
}

const shiftStatuses = {
  scheduled: "Scheduled",
  on_duty: "On Duty",
  in_progress: "In Progress",
  no_guard: "No Guard",
  completed: "Completed",
  partial_coverage: "Partial Coverage",
  missed: "Missed",
};

function formatDateTime(date, timezone) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date).replace(",", " ·");
}

function formatTime(value, timezone) {
  if (!value) return null;
  const wallTime = /^\d{4}-\d{2}-\d{2}T[\d:.]+$/.test(value);
  const instant = new Date(wallTime ? value + "Z" : value);
  if (!Number.isFinite(instant.getTime())) return null;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: wallTime ? "UTC" : timezone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(instant);
}

function formatMinutesDelay(minutes) {
  if (minutes === null || minutes === undefined) return "—";

  const value = Number(minutes);

  if (!Number.isFinite(value)) return "—";
  if (value <= 0) return "On Time";

  if (value < 60) return `+${value}m`;

  const hours = Math.floor(value / 60);
  const mins = value % 60;

  return `+${hours}h ${mins}m`;
}

function getShiftNotes(shift, status) {
  if (status === "Scheduled") {
    return "Scheduled shift awaiting start.";
  }

  if (status === "No Guard") {
    return "Shift is currently active, but no guard is logged in.";
  }

  if (status === "On Duty") {
    return "Guard is currently covering this scheduled shift.";
  }

  if (status === "In Progress") {
    return `Shift has partial activity so far. Coverage: ${shift.coverage_minutes || 0} minutes / ${shift.coverage_percent || 0}%.`;
  }

  if (status === "Completed") {
    return `Shift completed. Coverage: ${shift.coverage_percent || 0}%.`;
  }

  if (status === "Partial Coverage") {
    return `Shift partially covered. Coverage: ${shift.coverage_minutes || 0} minutes / ${shift.coverage_percent || 0}%.`;
  }

  if (status === "Missed") {
    return "Shift ended with no guard coverage.";
  }

  return "Shift status pending.";
}

export default function EventLogs({ permissions = [] }) {
  const [selectedSiteId, setSelectedSiteId] = useState("all");
  const [selectedLogId, setSelectedLogId] = useState(null);
  const [selectedDay, setSelectedDay] = useState("");
  const [sites, setSites] = useState([]);
  const [logs, setLogs] = useState([]);
  const [now, setNow] = useState(new Date());
  const [timezone, setTimezone] = useState("Europe/Athens");

  useEffect(() => {
    const controller = new AbortController();
    const loadData = async () => {
      try {
        const currentUser = readDashboardSession();
        const sessionToken = getDashboardSessionToken(currentUser);
        const user = { ...currentUser?.user, permissions };
        if (!sessionToken) return;

        const options = { headers: { Authorization: `Bearer ${sessionToken}` }, signal: controller.signal };
        const dayQuery = selectedDay ? `?date=${encodeURIComponent(selectedDay)}` : "";
        const [sitesRes, logsRes] = await Promise.all([
          hasDashboardPermission(user, "sites.view")
            ? fetch(`${API_BASE_URL}/sites?include_archived=history`, options) : null,
          hasDashboardPermission(user, "audit_logs.view")
            ? fetch(`${API_BASE_URL}/guards/shifts/history${dayQuery}`, options) : null,
        ]);
        if ((sitesRes && !sitesRes.ok) || (logsRes && !logsRes.ok)) return;
        const sitesData = sitesRes ? await sitesRes.json() : { sites: [] };
        const logsData = logsRes ? await logsRes.json() : { shifts: [] };
        if (controller.signal.aborted) return;
        setSites(sitesData.sites || []);
        const companyTimezone = logsData.timezone || logsData.shifts?.[0]?.timezone || "Europe/Athens";
        setTimezone(companyTimezone);
        setLogs((logsData.shifts || []).map((shift) => {
          const zone = shift.timezone || companyTimezone;
          const sessions = shift.sessions || [];
          const latest = sessions.at(-1);
          const login = latest ? latest.login_at || latest.login_time : shift.check_in_at || shift.check_in_time;
          const logout = latest ? latest.logout_at || latest.logout_time : shift.check_out_at || shift.check_out_time;
          const start = formatTime(shift.shift_start_at || shift.shift_start, zone);
          const end = formatTime(shift.shift_end_at || shift.shift_end, zone);
          const status = shiftStatuses[shift.display_status] || "—";
          const coverageMinutes = shift.live_coverage_minutes ?? shift.coverage_minutes ?? 0;
          const coveragePercent = shift.live_coverage_percent ?? shift.coverage_percent ?? 0;
          return {
            id: shift.shift_key ?? shift.id,
            guard: { fullName: shift.full_name || "Unknown Guard" },
            site: {
              name: shift.site_name || "Unknown Site",
              location: shift.site_location || "—",
            },
            siteId: shift.site_id,
            timezone: zone,
            date: shift.shift_date || shift.shift_start?.slice(0, 10) || "—",
            shift: start && end ? `${start} – ${end}` : shift.shift_label || "—",
            loginAt: formatTime(login, zone) || "—",
            logoutAt: formatTime(logout, zone),
            shiftDelay: formatMinutesDelay(shift.login_delay_minutes),
            status,
            notes: getShiftNotes({ coverage_minutes: coverageMinutes, coverage_percent: coveragePercent }, status),
            sessions,
            sessionStatus: latest?.session_status || (shift.online ? "active" : null),
            coverageMinutes,
            coveragePercent,
            shiftMinutes: shift.shift_minutes ?? 0,
            uncoveredMinutes: Math.max(0, (shift.shift_minutes ?? 0) - coverageMinutes),
            earlyLogoutMinutes: shift.early_logout_minutes,
            loginDelayMinutes: shift.login_delay_minutes,
          };
        }));
      } catch (err) {
        if (err.name !== "AbortError") {
          console.error("Event logs load error:", { code: /^[0-9A-Z]{5}$/.test(err?.code || "") ? err.code : "INTERNAL" });
        }
      }
    };
    loadData();
    const timer = setInterval(() => {
      setNow(new Date());
      loadData();
    }, 10000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [selectedDay, permissions]);

  const selectedLog = logs.find(log => log.id === selectedLogId);
  const filteredLogs =
    selectedSiteId === "all"
      ? logs
      : logs.filter((log) => String(log.siteId) === String(selectedSiteId));

  const activeSessionsCount = new Set(filteredLogs.flatMap(log =>
    log.sessions.filter(session => session.session_status === "active")
      .map(session => session.guard_session_id)
  )).size + filteredLogs.filter(log => log.sessionStatus === "active" &&
    log.sessions.every(session => !session.session_status)).length;

const completedShifts = filteredLogs.filter(
  (log) => log.status === "Completed"
).length;

const lateLogins = filteredLogs.filter(
  (log) => Number(log.loginDelayMinutes) > 0
).length;

const missedLogouts = filteredLogs.filter(
  (log) =>
    ["Completed", "Partial Coverage", "Missed"].includes(log.status) &&
    Number(log.earlyLogoutMinutes) > 0
).length;

  const selectedSite =
    selectedSiteId === "all"
      ? null
      : sites.find((site) => String(site.id) === String(selectedSiteId));

  return (
    <div className="event-logs-page">
      <PageHeader divider title="Event Logs" subtitle="Guard login, logout and shift attendance history by site." meta={<div className="eventlogs-live-clock"><span>Live Clock and Date</span><strong>{formatDateTime(now, timezone)}</strong></div>} />

      <section className="event-site-tabs">
        <button
          className={selectedSiteId === "all" ? "active" : ""}
          onClick={() => setSelectedSiteId("all")}
        >
          All Sites
        </button>

        {sites.map((site) => (
          <button
            key={site.id}
            className={String(selectedSiteId) === String(site.id) ? "active" : ""}
            onClick={() => setSelectedSiteId(site.id)}
          >
            {site.name}
          </button>
        ))}
      </section>

      <section className="event-logs-context">
        <div className="event-logs-day-filter">
          <label>
            Shift date{" "}
            <input type="date" value={selectedDay} onChange={(event) => {
              setLogs([]);
              setSelectedLogId(null);
              setSelectedDay(event.target.value);
            }} />
          </label>
          {selectedDay && <button type="button" onClick={() => {
            setLogs([]);
            setSelectedLogId(null);
            setSelectedDay("");
          }}>Today</button>}
        </div>
        <h2>{selectedSite ? selectedSite.name : "All Sites"}</h2>
        <p>
          {selectedSite
            ? selectedSite.location
            : "Combined attendance view across all protected locations."}
        </p>
      </section>

      <section className="event-logs-summary-grid">
        <div className="event-summary-card">
          <span>Active Sessions</span>
          <strong>{activeSessionsCount}</strong>
        </div>

        <div className="event-summary-card">
          <span>Completed Shifts</span>
          <strong>{completedShifts}</strong>
        </div>

        <div className="event-summary-card">
          <span>Late Logins</span>
          <strong>{lateLogins}</strong>
        </div>

        <div className="event-summary-card">
          <span>Missed Logouts</span>
          <strong>{missedLogouts}</strong>
        </div>
      </section>

      <section className="event-logs-table">
        <div className="event-logs-table-header">
          <span>Guard</span>
          <span>Site</span>
          <span>Date</span>
          <span>Shift</span>
          <span>Login</span>
          <span>Logout</span>
          <span>Shift Delay</span>
          <span>Status</span>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="event-log-row">
            <span>No guard shift history yet</span>
          </div>
        ) : (
          filteredLogs.map((log) => (
            <div
              key={log.id}
              className="event-log-row"
              onClick={() => setSelectedLogId(log.id)}
            >
              <span>{log.guard.fullName}</span>
              <span>{log.site.name}</span>
              <span>{log.date}</span>
              <span>{log.shift}</span>
              <span>{log.loginAt}</span>
              <span>{log.logoutAt || "—"}</span>
              <span
                className={
                  log.shiftDelay === "On Time"
                    ? "delay-pill on-time"
                    : "delay-pill late"
                }
              >
                {log.shiftDelay}
              </span>
              <span className={`status-pill ${statusClass(log.status)}`}>
                {log.status}
              </span>
            </div>
          ))
        )}
      </section>

      {selectedLog && (
        <div className="modal-backdrop" onClick={() => setSelectedLogId(null)}>
          <div className="event-log-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{selectedLog.guard.fullName}</h2>
              <button onClick={() => setSelectedLogId(null)}>×</button>
            </div>

            <div className="event-log-modal-grid">
              <p><span>Site</span>{selectedLog.site.name}</p>
              <p><span>Location</span>{selectedLog.site.location}</p>
              <p><span>Date</span>{selectedLog.date}</p>
              <p><span>Scheduled Shift</span>{selectedLog.shift}</p>
              <p><span>Login Time</span>{selectedLog.loginAt}</p>
              <p>
                <span>Logout Time</span>
                {selectedLog.logoutAt ||
  (selectedLog.sessionStatus === "active" ? "Still active" : selectedLog.sessionStatus === "expired" ? "Access expired" : "—")}
              </p>
              <p><span>Shift Delay</span>{selectedLog.shiftDelay}</p>
              <p><span>Status</span>{selectedLog.status}</p>
            </div>

            <div className="event-log-notes">
  <span>Notes</span>
  <p>{selectedLog.notes}</p>
</div>

<div className="event-log-notes">
  <span>Coverage Summary</span>

  <div className="coverage-summary-block">

  <div className="coverage-item">
    <div className="coverage-label">Total Coverage</div>

    <div className="coverage-value">
      {selectedLog.coverageMinutes ?? 0} / {selectedLog.shiftMinutes ?? 0} min
    </div>

    <div className="coverage-percent">
      {selectedLog.coveragePercent ?? 0}%
    </div>
  </div>

  <hr />

  <div className="coverage-item">
    <div className="coverage-label">Uncovered</div>

    <div className="coverage-value">
      {selectedLog.uncoveredMinutes ?? 0} / {selectedLog.shiftMinutes ?? 0} min
    </div>

    <div className="coverage-percent">
      {(100 - Number(selectedLog.coveragePercent ?? 0)).toFixed(2)}%
    </div>
  </div>

</div>
</div>

<div className="event-log-notes">
  <span>Guard Sessions</span>

  {selectedLog.sessions && selectedLog.sessions.length > 0 ? (
    selectedLog.sessions.map((session, index) => (
      <div key={session.guard_session_id || index} style={{ marginTop: "10px" }}>
        <p><strong>Session {index + 1}</strong></p>
        <p>Guard: {session.guard_name || "Unknown Guard"}</p>
        <p>Login: {formatTime(session.login_at || session.login_time, selectedLog.timezone) || "—"}</p>
        <p>
          Logout:{" "}
          {formatTime(session.logout_at || session.logout_time, selectedLog.timezone) ||
            (session.session_status === "expired" ? "Access expired" : session.session_status === "closed" ? "—" : "Active")}
        </p>
        <p>
  Coverage: {session.coverage_minutes ?? 0} / {selectedLog.shiftMinutes ?? 0} min (
{(
  ((session.coverage_minutes ?? 0) /
    (selectedLog.shiftMinutes || 1)) *
  100
).toFixed(2)}%)
</p>

{index < selectedLog.sessions.length - 1 && <hr />}

      </div>
    ))
  ) : (
    <p>No sessions recorded for this shift.</p>
  )}
</div>
          </div>
        </div>
      )}
    </div>
  );
}
