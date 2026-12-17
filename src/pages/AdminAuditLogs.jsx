import PageHeader from '../components/PageHeader';
import { useEffect, useState } from "react";
import { API_BASE_URL } from "../config/api";
import {
  getDashboardSessionToken,
  hasDashboardPermission,
  readDashboardSession,
} from "../utils/dashboardAuth";


function formatDate(value) {
  if (!value) return "-";

  return new Date(value).toLocaleString("el-GR", {
    timeZone: "Europe/Athens",
  });
}

function formatDuration(value) {
  const totalSeconds = Number(value);

  if (
    !Number.isFinite(totalSeconds) ||
    totalSeconds < 0
  ) {
    return "-";
  }

  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor(
    (totalSeconds % 3600) / 60
  );
  const seconds = totalSeconds % 60;

  const parts = [];

  if (hours > 0) {
    parts.push(`${hours}h`);
  }

  if (minutes > 0 || hours > 0) {
    parts.push(`${minutes}m`);
  }

  parts.push(`${seconds}s`);

  return parts.join(" ");
}

function getSurfaceDetails(surface) {
  return surface === "guard_web_app"
    ? { label: "GUARD WEB APP", tone: "guard" }
    : { label: "DASHBOARD", tone: "dashboard" };
}

function getAccessLabel(session) {
  if (session.surface === "guard_web_app") {
    return "TEMPORARY GUARD PREVIEW";
  }

  return session.is_temporary
    ? "TEMPORARY PREVIEW"
    : "STANDARD";
}

function getSessionEndDetails(
  session,
  activeNow
) {
  if (activeNow) {
    return {
      label: "Active session",
      detail:
        session.is_temporary &&
        session.access_expires_at
          ? `Expires ${formatDate(
              session.access_expires_at
            )}`
          : null,
      tone: "active",
    };
  }

  switch (session.session_end_reason) {
    case "logout":
      return {
        label: "Logged out",
        detail: session.logout_time
          ? `Ended ${formatDate(
              session.logout_time
            )}`
          : null,
        tone: "logout",
      };

    case "temporary_access_expired":
      return {
        label: "Preview expired",
        detail:
          session.access_expires_at ||
          session.logout_time
            ? `Expired ${formatDate(
                session.access_expires_at ||
                  session.logout_time
              )}`
            : null,
        tone: "expired",
      };

    case "temporary_access_revoked":
      return {
        label: "Preview revoked",
        detail:
          session.temporary_access_revoked_at ||
          session.logout_time
            ? `Revoked ${formatDate(
                session.temporary_access_revoked_at ||
                  session.logout_time
              )}`
            : null,
        tone: "revoked",
      };

    case "auto_closed":
      return {
        label: "Closed automatically",
        detail: session.logout_time
          ? `Ended ${formatDate(session.logout_time)}`
          : null,
        tone: "inactive",
      };

    case "stale":
      return {
        label: "No recent heartbeat",
        detail: session.last_seen
          ? `Last seen ${formatDate(session.last_seen)}`
          : null,
        tone: "inactive",
      };

    default:
      return {
        label: session.is_active
          ? "No recent heartbeat"
          : "Closed session",
        detail: session.last_seen
          ? `Last seen ${formatDate(
              session.last_seen
            )}`
          : null,
        tone: "inactive",
      };
  }
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function AdminAuditLogs({ permissions = [] }) {
  const storedSession = readDashboardSession();
  const canExport = hasDashboardPermission(
    { ...storedSession?.user, permissions },
    "exports.view"
  );
  const [sessions, setSessions] = useState([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [fromDate, setFromDate] = useState(todayISO());
  const [toDate, setToDate] = useState(todayISO());

  const loadSessions = () => {
  const sessionToken = getDashboardSessionToken(readDashboardSession());

  if (!sessionToken) {
    return;
  }

  fetch(
    `${API_BASE_URL}/admin/sessions/history?from=${fromDate}&to=${toDate}`,
    {
      headers: {
        Authorization: `Bearer ${sessionToken}`,
      },
    }
  )
    .then((res) => res.json())
    .then((data) => {
      if (data.status === "ok") {
        setSessions(data.sessions);
      }
    });
};

  useEffect(() => {
  loadSessions();

  const interval = setInterval(() => {
    loadSessions();
  }, 10000);

  return () => clearInterval(interval);
}, [fromDate, toDate]);

  const filteredSessions = sessions.filter((session) => {
  const activeNow = session.is_currently_online === true;

  if (statusFilter === "active") return activeNow;
  if (statusFilter === "closed") return !activeNow;

  return true;
});

  const exportSessions = async () => {
  try {
    const sessionToken = getDashboardSessionToken(readDashboardSession());

    if (!sessionToken) {
      return;
    }

    const response = await fetch(
      `${API_BASE_URL}/admin/sessions/export?from=${fromDate}&to=${toDate}`,
      {
        headers: {
          Authorization: `Bearer ${sessionToken}`,
        },
      }
    );

    if (!response.ok) {
      throw new Error("Session export failed");
    }

    const blob = await response.blob();
    const downloadUrl = window.URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.href = downloadUrl;
    link.download = "admin_sessions.csv";

    document.body.appendChild(link);
    link.click();
    link.remove();

    window.URL.revokeObjectURL(downloadUrl);
  } catch (error) {
    console.error("Admin session export error:", {code: /^[0-9A-Z]{5}$/.test(error?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(error?.code) ? error.code : 'INTERNAL'});
  }
};

  return (
        <section className="admin-audit-page">
      <PageHeader title="Admin Audit Logs" subtitle="View and monitor Dashboard and Preview access sessions." divider />

      <div className="audit-toolbar">
        <label>From</label>
        <input
          type="date"
          value={fromDate}
          onChange={(e) => setFromDate(e.target.value)}
          style={{
            padding: "10px",
            borderRadius: "8px",
            background: "var(--dashboard-page-field)",
            color: "var(--dashboard-page-text)",
            border: "1px solid var(--dashboard-page-control-border)",
          }}
        />

        <label>To</label>
        <input
          type="date"
          value={toDate}
          onChange={(e) => setToDate(e.target.value)}
          style={{
            padding: "10px",
            borderRadius: "8px",
            background: "var(--dashboard-page-field)",
            color: "var(--dashboard-page-text)",
            border: "1px solid var(--dashboard-page-control-border)",
          }}
        />

        <button
  onClick={() => setStatusFilter("all")}
  style={{
    cursor: "pointer",
    background: statusFilter === "all" ? "var(--dashboard-page-selected)" : "var(--dashboard-page-control)",
    color: "var(--dashboard-page-text)",
    border: `1px solid var(--dashboard-page-${statusFilter === "all" ? "selected-border" : "control-border"})`,
    padding: "10px 18px",
    borderRadius: "8px",
    opacity: statusFilter === "all" ? 1 : 0.8,
    transition: "all .2s ease",
  }}
>
  All
</button>

<button
  onClick={() => setStatusFilter("active")}
  style={{
    cursor: "pointer",
    background:
      statusFilter === "active"
        ? "#166534"
        : "rgba(22,101,52,.75)",

    color: "#fff",
    border: "1px solid #22c55e",
    padding: "10px 22px",
    borderRadius: "8px",

    boxShadow:
      statusFilter === "active"
        ? "0 0 12px rgba(34,197,94,.35)"
        : "none",

    opacity: statusFilter === "active" ? 1 : 0.8,
    transition: "all .2s ease",
  }}
>
  Active
</button>

<button
  onClick={() => setStatusFilter("closed")}
  style={{
    cursor: "pointer",
    background:
      statusFilter === "closed"
        ? "#991b1b"
        : "#7f1d1d",

    color: "#fff",
    border: "1px solid #ef4444",
    padding: "10px 22px",
    borderRadius: "8px",

    opacity: statusFilter === "closed" ? 1 : 0.8,
    transition: "all .2s ease",
  }}
>
  Closed
</button>

        {canExport && <button
  type="button"
  onClick={exportSessions}
  style={{
    marginLeft: "auto",
    color: "var(--dashboard-page-text)",
    background: "var(--dashboard-page-control)",
    border: "1px solid var(--dashboard-page-control-border)",
    padding: "10px 22px",
    borderRadius: "8px",
    cursor: "pointer",
  }}
>
  Export CSV
</button>}
      </div>

      <div className="audit-table-container">
  <table className="audit-table">
    <thead>
      <tr>
        <th>Date / Login</th>
        <th>User</th>
        <th>Surface</th>
        <th>Role</th>
        <th>Access</th>
        <th>Logout</th>
        <th>Duration</th>
        <th>Status</th>
        <th>Session End</th>
      </tr>
    </thead>

    <tbody>
      {filteredSessions.length === 0 ? (
        <tr>
          <td
            colSpan={9}
            className="audit-empty-state"
          >
            No access sessions found for the
            selected period.
          </td>
        </tr>
      ) : (
        filteredSessions.map((session) => {
          const activeNow =
            session.is_currently_online === true;

          const endDetails =
            getSessionEndDetails(
              session,
              activeNow
            );
          const surfaceDetails =
            getSurfaceDetails(session.surface);

          return (
            <tr
              key={session.session_key || `${session.surface || "dashboard"}:${session.id}`}
              className={
                session.is_temporary
                  ? "audit-row-temporary"
                  : ""
              }
            >
              <td>
                {formatDate(session.login_time)}
              </td>

              <td>{session.username}</td>

              <td>
                <span className={`audit-surface-badge ${surfaceDetails.tone}`}>
                  {surfaceDetails.label}
                </span>
              </td>

              <td>{session.role || "-"}</td>

              <td>
                <span
                  className={`audit-access-badge ${
                    session.is_temporary
                      ? "temporary"
                      : "standard"
                  }`}
                >
                  {getAccessLabel(session)}
                </span>

                {session.is_temporary &&
                  session.temporary_access_label && (
                    <small className="audit-access-label">
                      {
                        session.temporary_access_label
                      }
                    </small>
                  )}
              </td>

              <td>
                {formatDate(session.logout_time)}
              </td>

              <td>
                {formatDuration(
                  session.session_duration_seconds
                )}
              </td>

              <td>
                <span
                  className={`audit-status-badge ${
                    activeNow
                      ? "active"
                      : "closed"
                  }`}
                >
                  {activeNow
                    ? "ACTIVE"
                    : "CLOSED"}
                </span>
              </td>

              <td>
                <span
                  className={`audit-session-end ${endDetails.tone}`}
                >
                  {endDetails.label}
                </span>

                {endDetails.detail && (
                  <small className="audit-session-detail">
                    {endDetails.detail}
                  </small>
                )}
              </td>
            </tr>
          );
        })
      )}
    </tbody>
  </table>
</div>

      <div style={{ marginTop: "14px", color: "var(--dashboard-page-muted)" }}>
        Total: {filteredSessions.length}
      </div>
    </section>
  );
}

export default AdminAuditLogs;
