import {LiveShiftVideo,StoredShiftVideo,videoIdentity} from '../components/shift-video/ShiftReportVideo';
import PageHeader from '../components/PageHeader';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { API_BASE_URL } from "../config/api";
import { hasDashboardPermission, readDashboardSession } from "../utils/dashboardAuth";
import { nyraScope } from '../components/nyra/nyraLive.js';
import { scopedReportRequest, startReportRefresh } from '../utils/shiftReportRefresh.js';
import "./ShiftReports.css";

const options = {
  category: ["OBSERVATION", "FACILITY_EQUIPMENT", "SECURITY_CONCERN", "HANDOVER_NOTE", "OTHER"],
  priority: ["NORMAL", "IMPORTANT"],
  status: ["NEW", "READ", "ACKNOWLEDGED"],
};

const label = (value) => String(value || "—").replaceAll("_", " ");
const when = (value) => value ? new Date(value).toLocaleString("el-GR", { dateStyle: "short", timeStyle: "short" }) : "—";
const shiftWhen = (value) => {
  if (!value) return "—";
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if (!match) return String(value);
  const [, year, month, day, hour, minute] = match;
  return `${day}/${month}/${year}, ${hour}:${minute}`;
};

function ShiftReportsBody({ onUnreadCountChange, permissions = null, reportRequest, onReportRequestHandled }) {
  const current = readDashboardSession();
  const scope = nyraScope(current);
  const request = useMemo(() => scopedReportRequest(API_BASE_URL, current), [scope]);
  const readOnly = current?.user?.access_mode === "read_only" ||
    (current?.user?.tenant_context_active && !current?.user?.tenant_context_can_mutate);
  const isSystemOwner = current?.user?.role === "system_owner" || current?.user?.role_code === "system_owner";
  const resolvedPermissions = permissions || current?.user?.permissions;
  const hasPermission = (permission) =>
    isSystemOwner || hasDashboardPermission(
      { ...current?.user, permissions: resolvedPermissions },
      permission
    );
  const canMarkRead = !readOnly && hasPermission("shift_reports.read");
  const canAcknowledge = !readOnly && hasPermission("shift_reports.acknowledge");
  const canExport = hasPermission("exports.view");
  const videoContext = videoIdentity(current);
  const canViewLive = !readOnly && hasPermission("shift_reports.live_view");
  const canViewVideo = !readOnly && canExport && hasPermission("shift_reports.video_view");
  const [reports, setReports] = useState([]);
  const [filterSites, setFilterSites] = useState([]);
  const [filterGuards, setFilterGuards] = useState([]);
  const [summary, setSummary] = useState({ NEW: 0, READ: 0, ACKNOWLEDGED: 0, TODAY: 0 });
  const [filters, setFilters] = useState({ site_id: "", guard_id: "", from: "", to: "", category: "", priority: "", status: "" });
  const [selected, setSelected] = useState(null);
  const [imageUrls, setImageUrls] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const refresh = useRef(null), detailEpoch = useRef(0), scrollPosition = useRef(null);
  useEffect(() => () => { detailEpoch.current++; }, []);

  const query = useMemo(() => {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => value && params.set(key, value));
    return params.toString();
  }, [filters]);

  const loadReports = useCallback(() => refresh.current?.refresh(), []);
  useEffect(() => {
    setLoading(true);
    setError("");
    const poll = startReportRefresh({
      load: signal => request(`/shift-reports${query ? `?${query}` : ""}`, { signal }),
      isCurrent: () => scope === nyraScope(readDashboardSession()),
      onData: data => {
        if (data.status !== 'ok' || !Array.isArray(data.reports)) throw Error('Shift Reports are temporarily unavailable.');
        // Keep the existing rows mounted during background refresh; never dismiss the detail viewer.
        scrollPosition.current = { x: window.scrollX, y: window.scrollY };
        setReports(previous => JSON.stringify(previous) === JSON.stringify(data.reports) ? previous : data.reports);
        setSummary(data.summary || {});
        setError(''); setLoading(false);
      },
      onError: err => {
        if ([401, 403].includes(err.status)) { setReports([]); setSelected(null); setImageUrls({}); detailEpoch.current++; }
        setError(err.message); setLoading(false);
      },
    });
    refresh.current = poll;
    return () => { poll.dispose(); if (refresh.current === poll) refresh.current = null; };
  }, [query, request, scope]);
  useLayoutEffect(() => {
    if (scrollPosition.current) {
      const { x, y } = scrollPosition.current; scrollPosition.current = null;
      window.scrollTo(x, y);
    }
  }, [reports]);

  useEffect(() => {
    const loadFilterOptions = async () => {
      try {
        const [sitesData, guardsData] = await Promise.all([
          hasPermission("sites.view") ? request("/sites?include_archived=history") : null,
          hasPermission("guards.view") ? request("/guards") : null,
        ]);
        setFilterSites(sitesData?.sites || []);
        setFilterGuards(guardsData?.guards || []);
      } catch (err) {
        setError(err.message);
      }
    };
    loadFilterOptions();
  }, [resolvedPermissions, request]);

  const availableGuards = useMemo(
    () => filters.site_id
      ? filterGuards.filter((guard) => String(guard.site_id) === String(filters.site_id))
      : filterGuards,
    [filterGuards, filters.site_id]
  );

  const refreshUnread = useCallback(async () => {
    try { const data = await request('/shift-reports/unread-count'); if (Number.isSafeInteger(data.unread) && data.unread >= 0) onUnreadCountChange?.(data.unread); } catch { /* the independent badge poll will retry */ }
  }, [request, onUnreadCountChange]);
  const openReport = useCallback(async (report) => {
    const epoch = ++detailEpoch.current;
    setError("");
    try {
      // NYRA supplies only an ID. Resolve it through the existing tenant-authorized detail endpoint.
      if (!report.status) report = (await request(`/shift-reports/${report.id}`)).report;
      if (epoch !== detailEpoch.current) return;
      let markReadError = null;
      if (report.status === "NEW" && canMarkRead) {
        try {
          await request(`/shift-reports/${report.id}/read`, { method: "PATCH" });
        } catch (err) {
          markReadError = err;
        }
      }
      const data = await request(`/shift-reports/${report.id}`);
      if (epoch !== detailEpoch.current) return;
      setSelected(data.report);
      setImageUrls({});
      if (report.status === "NEW" && canMarkRead) { await loadReports(); await refreshUnread(); }
      if (markReadError) setError(markReadError.message);
    } catch (err) {
      if (epoch === detailEpoch.current) setError(err.message);
    }
  }, [request, canMarkRead, loadReports, refreshUnread]);
  useEffect(() => {
    if (!reportRequest || reportRequest.scope !== scope || !hasPermission('shift_reports.view')) return;
    void openReport({ id: reportRequest.id }).finally(() => onReportRequestHandled?.(reportRequest));
  }, [reportRequest, scope, openReport, onReportRequestHandled]);
  const closeReport = () => { detailEpoch.current++; setSelected(null); };

  const acknowledge = async () => {
    if (!canAcknowledge) return;
    try {
      await request(`/shift-reports/${selected.id}/acknowledge`, { method: "PATCH" });
      const data = await request(`/shift-reports/${selected.id}`);
      setSelected(data.report);
      await loadReports();
      await refreshUnread();
    } catch (err) {
      setError(err.message);
    }
  };

  const showImage = async (attachment) => {
    try {
      const data = await request(`/shift-reports/${selected.id}/attachments/${attachment.id}/url`);
      setImageUrls((value) => ({ ...value, [attachment.id]: data.url }));
    } catch (err) {
      setError(err.message);
    }
  };

  const exportPdf = async (path, filename) => {
    if (!canExport) return;
    try {
      const blob = await request(path);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err.message);
    }
  };

  const previewPdf = async (path) => {
    if (!canExport) return;
    const previewWindow = window.open("", "_blank");
    try {
      const separator = path.includes("?") ? "&" : "?";
      const blob = await request(`${path}${separator}disposition=inline`);
      const url = URL.createObjectURL(blob);
      if (previewWindow) previewWindow.location.href = url;
      else window.open(url, "_blank");
      setTimeout(() => URL.revokeObjectURL(url), 300000);
    } catch (err) {
      previewWindow?.close();
      setError(err.message);
    }
  };

  return (
    <div className="shift-reports-page">
      <PageHeader divider className="shift-reports-header" eyebrow="OPERATIONAL NOTES" title="Shift Reports" subtitle="Immutable guard observations and handover notes, owned by the active shift." actions={canExport && <div className="shift-report-header-actions">
          <button type="button" onClick={() => previewPdf(`/shift-reports/report/pdf${query ? `?${query}` : ""}`)}>Preview / Print PDF</button>
          <button type="button" onClick={() => exportPdf(`/shift-reports/report/pdf${query ? `?${query}` : ""}`, "Aegis-Link-Shift-Reports.pdf")}>Download PDF</button>
        </div>} />

      <LiveShiftVideo key={"live:"+videoContext} baseUrl={API_BASE_URL} session={current} identity={videoContext} allowed={canViewLive}/>
      <section className="shift-report-kpis">
        {[['New', summary.NEW], ['Read', summary.READ], ['Acknowledged', summary.ACKNOWLEDGED], ['Today', summary.TODAY]].map(([name, value]) => <article key={name}><span>{name}</span><strong>{value || 0}</strong></article>)}
      </section>

      <section className="shift-report-filters">
        <label>Site<select value={filters.site_id} onChange={(event) => setFilters({ ...filters, site_id: event.target.value, guard_id: "" })}><option value="">All sites</option>{filterSites.map((site) => <option key={site.id} value={site.id}>{site.name}</option>)}</select></label>
        <label>Guard<select value={filters.guard_id} onChange={(event) => setFilters({ ...filters, guard_id: event.target.value })}><option value="">All guards</option>{availableGuards.map((guard) => <option key={guard.id} value={guard.id}>{guard.full_name}</option>)}</select></label>
        <label>From<input type="date" value={filters.from} onChange={(event) => setFilters({ ...filters, from: event.target.value })}/></label>
        <label>To<input type="date" value={filters.to} onChange={(event) => setFilters({ ...filters, to: event.target.value })}/></label>
        {Object.entries(options).map(([key, values]) => <label key={key}>{key}<select value={filters[key]} onChange={(event) => setFilters({ ...filters, [key]: event.target.value })}><option value="">All</option>{values.map((value) => <option key={value} value={value}>{label(value)}</option>)}</select></label>)}
      </section>

      {error && <div className="shift-report-error">{error}</div>}
      <section className="shift-report-list">
        {loading ? <div className="shift-report-empty">Loading Shift Reports…</div> : reports.length === 0 ? <div className="shift-report-empty">No Shift Reports match these filters.</div> : reports.map((report) => (
          <button className={`shift-report-row priority-${report.priority.toLowerCase()}`} key={report.id} type="button" onClick={() => openReport(report)}>
            <span className={`shift-report-status status-${report.status.toLowerCase()}`}>{label(report.status)}</span>
            <span><strong>{report.report_number}</strong><small>{report.site_name} · {report.guard_name}</small></span>
            <span><strong>{label(report.category)}</strong><small>{report.message}</small></span>
            <span><strong>{when(report.created_at)}</strong><small>Shift: {shiftWhen(report.scheduled_shift_start)} → {shiftWhen(report.scheduled_shift_end)} · {report.attachment_count} image(s)</small></span>
          </button>
        ))}
      </section>

      {selected && <div className="shift-report-modal" role="dialog" aria-modal="true" onMouseDown={(event) => event.target === event.currentTarget && closeReport()}>
        <article className="shift-report-detail">
          <button className="shift-report-close" type="button" onClick={closeReport}>×</button>
          <p className="shift-reports-eyebrow">{selected.report_number}</p><h2>{label(selected.category)}</h2>
          <div className="shift-report-detail-grid"><div><span>Status</span><strong>{label(selected.status)}</strong></div><div><span>Priority</span><strong>{label(selected.priority)}</strong></div><div><span>Company</span><strong>{selected.company_name}</strong></div><div><span>Site</span><strong>{selected.site_name}</strong></div><div><span>Guard</span><strong>{selected.guard_name}</strong></div><div><span>Session ID</span><strong>{selected.session_id}</strong></div><div><span>Created</span><strong>{when(selected.created_at)}</strong></div><div><span>Shift</span><strong>{shiftWhen(selected.scheduled_shift_start)} → {shiftWhen(selected.scheduled_shift_end)}</strong></div><div><span>Read</span><strong>{selected.read_by_admin_name || "—"} · {when(selected.read_at)}</strong></div><div><span>Acknowledged</span><strong>{selected.acknowledged_by_admin_name || "—"} · {when(selected.acknowledged_at)}</strong></div></div>
          <p className="shift-report-note">{selected.message}</p>
          {!!selected.attachments?.length && canExport && <div className="shift-report-images">{selected.attachments.map((attachment) => imageUrls[attachment.id] ? <a key={attachment.id} href={imageUrls[attachment.id]} target="_blank" rel="noreferrer"><img src={imageUrls[attachment.id]} alt={attachment.original_filename || "Shift Report"}/></a> : <button key={attachment.id} type="button" onClick={() => showImage(attachment)}>Load secure image</button>)}</div>}
          <StoredShiftVideo key={selected.id+":"+videoContext} baseUrl={API_BASE_URL} session={current} identity={videoContext} reportId={selected.id} allowed={canViewVideo}/>
          {(canExport || (selected.status === "READ" && canAcknowledge)) && <div className="shift-report-actions">{canExport && <><button type="button" onClick={() => previewPdf(`/shift-reports/${selected.id}/report/pdf`)}>Preview / Print PDF</button><button type="button" onClick={() => exportPdf(`/shift-reports/${selected.id}/report/pdf`, `Aegis-Link-Shift-Report-${selected.report_number}.pdf`)}>Download PDF</button></>}{selected.status === "READ" && canAcknowledge && <button className="primary" type="button" onClick={acknowledge}>Acknowledge</button>}</div>}
          <div className="shift-report-audit"><h3>Audit</h3>{selected.events?.map((event) => <p key={event.id}>{label(event.event_type)} · {when(event.created_at)}</p>)}</div>
        </article>
      </div>}
    </div>
  );
}

function ShiftReports(props){
  const session=readDashboardSession();
  return <ShiftReportsBody key={nyraScope(session)+JSON.stringify(props.permissions)} {...props}/>;
}
export default ShiftReports;
