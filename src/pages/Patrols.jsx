import {currentSites} from '../utils/siteLifecycle';
import PatrolSection from '../components/PatrolSection';
import PageHeader from '../components/PageHeader';
import QRCode from "qrcode";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import "./Patrols.css";
import { API_BASE_URL } from "../config/api";
import { companyPatrolDate, patrolDateTime, patrolStatusLabel, patrolTypeLabel } from "../utils/patrolPresentation";
import {
  getDashboardAuthHeaders,
  hasDashboardPermission,
  readDashboardSession,
} from "../utils/dashboardAuth";

const GUARD_PATROL_URL =
  "https://guard.aegislink.noctuacore.ai/patrol.html";
const getAuthHeaders = () => getDashboardAuthHeaders();

const nextPatrolStatuses = {
  scheduled: ["Scheduled", "scheduled"],
  due_soon: ["Due Soon", "due-soon"],
  overdue: ["Overdue", "overdue"],
};

function PatrolSummaryTile({ title, onClick, children }) {
  const Tile = onClick ? "button" : "div";
  return (
    <Tile className="patrol-summary-card" type={onClick ? "button" : undefined} onClick={onClick}>
      <span className="patrol-summary-title">{title}</span>
      {children}
    </Tile>
  );
}

function PatrolSummaryTime({ date, status, tone, timezone, type }) {
  const time = patrolDateTime(date, timezone, "time");
  if (time === "-") return <span className="patrol-summary-empty">–</span>;
  return <>
    <span className="patrol-summary-time">{time}</span>
    <span className="patrol-summary-meta">
      <span className="patrol-summary-date">{patrolDateTime(date, timezone, "date")}</span>
      {status && <span className={`patrol-summary-status ${tone}`}>● {status}</span>}
      {type && <span>{patrolTypeLabel(type)}</span>}
    </span>
  </>;
}

function recordedCoordinate(value, limit) {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const text = String(value).trim();
  return /^-?\d+(?:\.\d+)?$/.test(text) && Math.abs(Number(text)) <= limit ? text : null;
}

function historyPointOptions(site) {
  return site.patrol_points || [...new Map((site.upcoming_patrols || [])
    .filter(row => row.point_id).map(row => [row.point_id, row])).values()];
}

function findDisplayedOccurrence(sites, siteId, key) {
  const site = sites.find(item => item.site_id === siteId);
  return site?.upcoming_patrols?.find(row => row.occurrence_key === key) ||
    site?.completed_patrols?.find(row => row.occurrence_key === key);
}

function keepPatrolDialogTabInside(event, dialog) {
  if (event.key !== "Tab" || event.defaultPrevented) return;

  const controls = Array.from(dialog.querySelectorAll(
    'button, input, select, textarea, a[href], iframe, [tabindex]'
  )).filter((element) => element.tabIndex >= 0 && !element.matches(":disabled") &&
    element.getClientRects().length && getComputedStyle(element).visibility === "visible");
  if (!controls.length) return;

  const current = document.activeElement;
  const boundary = event.shiftKey ? controls[0] : controls.at(-1);
  if (current === boundary || !controls.includes(current)) {
    event.preventDefault();
    (event.shiftKey ? controls.at(-1) : controls[0]).focus();
  }
}

function usePatrolTopDialog(open, triggerRef) {
  const dialogRef = useRef(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;

    const opener = triggerRef.current;
    dialog.showModal();
    return () => {
      dialog.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open, triggerRef]);

  return dialogRef;
}

function Patrols({ permissions = [], initialMissedScope = null }) {
  const sessionUser = readDashboardSession()?.user || {};
  const canManagePatrols = hasDashboardPermission(
    { ...sessionUser, permissions },
    "patrols.manage"
  );
  const [patrolSites, setPatrolSites] = useState([]);
  const [archivedHistorySites,setArchivedHistorySites] = useState([]);
  const [archivedHistorySiteId,setArchivedHistorySiteId] = useState("");
  const [archivedHistoryNeedsSite, setArchivedHistoryNeedsSite] = useState(false);
  const archivedHistorySelect = useRef(null);
  const [loading, setLoading] = useState(true);
  const [selectedSiteDetails, setSelectedSiteDetails] = useState(null);
  const [selectedQrSiteDetails, setSelectedQrSiteDetails] = useState(null);
  const [selectedLastPatrol, setSelectedLastPatrol] = useState(null);
  const [scanLocationEnabled, setScanLocationEnabled] = useState(false);
  const [scanLocation, setScanLocation] = useState(null);
  const [selectedNextPatrol, setSelectedNextPatrol] = useState(null);
  const [selectedOverduePatrol, setSelectedOverduePatrol] = useState(null);
  const [selectedHistoryPatrol, setSelectedHistoryPatrol] = useState(null);
  const historyDetailsTriggerRef = useRef(null);
  const historyDetailsDialogRef = usePatrolTopDialog(Boolean(selectedHistoryPatrol), historyDetailsTriggerRef);
  const [missedHistoryModalOpen, setMissedHistoryModalOpen] = useState(false);
  const missedHistoryDialogRef = useRef(null);
  const missedHistoryCloseRef = useRef(null);
  const missedHistoryTriggerRef = useRef(null);
  const missedReportTriggerRef = useRef(null);
const [selectedMissedHistorySite, setSelectedMissedHistorySite] = useState(null);
const [missedHistory, setMissedHistory] = useState([]);
const [missedHistoryLoading, setMissedHistoryLoading] = useState(false);
const [missedHistoryFrom, setMissedHistoryFrom] = useState("");
const [missedHistoryTo, setMissedHistoryTo] = useState("");
const [missedHistoryPointId, setMissedHistoryPointId] = useState("");
const [missedHistoryType, setMissedHistoryType] = useState("all");
const [missedReportPreviewUrl, setMissedReportPreviewUrl] = useState("");
const [missedReportPreviewOpen, setMissedReportPreviewOpen] = useState(false);
const missedReportDialogRef = usePatrolTopDialog(missedReportPreviewOpen, missedReportTriggerRef);
const [completedHistoryModalOpen, setCompletedHistoryModalOpen] = useState(false);
const [selectedCompletedHistorySite, setSelectedCompletedHistorySite] = useState(null);
const [completedHistory, setCompletedHistory] = useState([]);
const [completedHistoryLoading, setCompletedHistoryLoading] = useState(false);
const [completedHistoryFrom, setCompletedHistoryFrom] = useState("");
const [completedHistoryTo, setCompletedHistoryTo] = useState("");
const [completedHistoryPointId, setCompletedHistoryPointId] = useState("");
const [completedHistoryType, setCompletedHistoryType] = useState("all");
const [completedHistoryStatus, setCompletedHistoryStatus] = useState("all");
const [completedReportPreviewUrl, setCompletedReportPreviewUrl] = useState("");
const [completedReportPreviewOpen, setCompletedReportPreviewOpen] = useState(false);
  const [patrolHistory, setPatrolHistory] = useState([]);
const [detailsLoading, setDetailsLoading] = useState(false);
const [selectedQr, setSelectedQr] = useState(null);
const [qrImageUrl, setQrImageUrl] = useState("");
const [randomScheduleSiteId, setRandomScheduleSiteId] = useState("");
const [randomScheduleDate, setRandomScheduleDate] = useState(() => companyPatrolDate());
const [randomSchedule, setRandomSchedule] = useState(null);
const [randomScheduleAction, setRandomScheduleAction] = useState("");
const [randomScheduleMessage, setRandomScheduleMessage] = useState("");
const randomScheduleRequest = useRef(null);
const randomScheduleSelection = useRef(null);
const randomDateEdited = useRef(false);
const companyDateInitialized = useRef(false);
const scheduleVisible = Boolean(randomSchedule?.days.length);
const recordedLatitude = recordedCoordinate(selectedLastPatrol?.last_patrol_latitude, 90);
const recordedLongitude = recordedCoordinate(selectedLastPatrol?.last_patrol_longitude, 180);
const recordedGpsUrl = recordedLatitude !== null && recordedLongitude !== null
  ? `https://maps.google.com/?${new URLSearchParams({ q: `${recordedLatitude},${recordedLongitude}` })}`
  : null;
const currentScanLocation = scanLocation?.scan === selectedLastPatrol ? scanLocation : null;

useLayoutEffect(() => {
  const closeButton = missedHistoryCloseRef.current;
  const page = document.scrollingElement;
  if (!missedHistoryModalOpen || !closeButton || !page) return;

  const previousOverflow = page.style.overflowY;
  const previousScrollTop = page.scrollTop;
  const previousFocus = missedHistoryTriggerRef.current;
  page.style.overflowY = "hidden";
  closeButton.focus({ preventScroll: true });

  return () => {
    page.style.overflowY = previousOverflow;
    page.scrollTo({ top: previousScrollTop, behavior: "instant" });
    if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
      previousFocus.focus({ preventScroll: true });
    }
  };
}, [missedHistoryModalOpen, selectedMissedHistorySite]);

useLayoutEffect(() => {
  const dialog = missedHistoryDialogRef.current;
  if (!missedHistoryModalOpen || !dialog || missedReportPreviewOpen || selectedHistoryPatrol) return;

  const handleTab = (event) => keepPatrolDialogTabInside(event, dialog);
  document.addEventListener("keydown", handleTab);
  return () => document.removeEventListener("keydown", handleTab);
}, [missedHistoryModalOpen, missedReportPreviewOpen, selectedHistoryPatrol]);

useEffect(() => {
  const siteId = selectedLastPatrol?.site_id;
  const scanId = selectedLastPatrol?.last_patrol_id;
  if (!scanLocationEnabled || !recordedGpsUrl || !/^[1-9]\d*$/.test(String(siteId)) || !/^[1-9]\d*$/.test(String(scanId))) {
    setScanLocation(null);
    return;
  }

  const controller = new AbortController();
  setScanLocation({ scan: selectedLastPatrol, label: "Looking up scan location…" });
  async function loadScanLocation() {
    let label = "Location unavailable";
    let kind = null;
    let source = null;
    try {
      const response = await fetch(`${API_BASE_URL}/patrols/sites/${siteId}/scans/${scanId}/location`, {
        headers: getAuthHeaders(), cache: "no-store", signal: controller.signal,
      });
      if (response.ok) {
        const data = await response.json();
        const location = data?.location;
        if (data?.status === "ok" && ["address", "area"].includes(location?.kind) &&
            typeof location.label === "string" && location.label.trim()) {
          label = location.label.trim();
          kind = location.kind;
          if (typeof location.source?.label === "string" && location.source.label.trim()) {
            source = { label: location.source.label.trim(),
              url: typeof location.source.url === "string" && location.source.url.startsWith("https://")
                ? location.source.url : null };
          }
        }
      }
    } catch {
      // Location lookup is optional to viewing the recorded scan itself.
    }
    if (!controller.signal.aborted) setScanLocation({ scan: selectedLastPatrol, label, kind, source });
  }
  void loadScanLocation();
  return () => controller.abort();
}, [selectedLastPatrol, recordedGpsUrl, scanLocationEnabled]);

useEffect(() => {
  const controller = new AbortController();
  let reading = false;
  let readingSchedule = false;
  let readingLegacyHistory = false;
  const readSchedule = async () => {
    const selection = randomScheduleSelection.current;
    if (!selection || randomScheduleRequest.current || readingSchedule) return;
    readingSchedule = true;
    try {
      const response = await fetch(`${API_BASE_URL}/patrols/random-schedules?${selection}`, {
        headers: getAuthHeaders(), signal: controller.signal,
      });
      if (!response.ok) return;
      const data = await response.json();
      if (!controller.signal.aborted && selection === randomScheduleSelection.current &&
          data.status === "ok" && Array.isArray(data.days) && Array.isArray(data.occurrences)) {
        setRandomSchedule(data);
        if (!data.days.length) {
          randomScheduleSelection.current = null;
          setRandomScheduleMessage("No Random Patrol schedule was generated for this Site and Date.");
        }
      }
    } catch {
      // Retain the last successful view during an automatic refresh failure.
    } finally {
      readingSchedule = false;
    }
  };
  const loadLegacyPatrolHistory = async () => {
    if (readingLegacyHistory) return;
    readingLegacyHistory = true;
    try {
      const response = await fetch(`${API_BASE_URL}/patrols/completed-history`, {
        headers: getAuthHeaders(), signal: controller.signal,
      });
      if (!response.ok) return;
      const data = await response.json();
      if (!controller.signal.aborted && data.status === "ok") {
        setPatrolHistory(data.history || []);
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        console.error("Failed loading patrol history:", { code: /^[0-9A-Z]{5}$/.test(error?.code || '') ? error.code : 'INTERNAL' });
      }
    } finally {
      readingLegacyHistory = false;
    }
  };
  const loadPatrolSites = async () => {
    if (reading) return;
    reading = true;
    try {
      const response = await fetch(`${API_BASE_URL}/patrols/sites`, {
        headers: getAuthHeaders(), signal: controller.signal,
      });
      const data = await response.json();
      if (controller.signal.aborted) return;
      const available = response.ok && data.status === "ok";
      setScanLocationEnabled(available && data.scan_location_enabled === true);
      if (available) {
        const sites = currentSites(data.sites);
        setPatrolSites(sites);
        setSelectedNextPatrol(selection => {
          if (!selection?.next_patrol_occurrence_key) return selection;
          const row = findDisplayedOccurrence(sites, selection.site_id, selection.next_patrol_occurrence_key);
          return row ? { ...selection, patrol_status: row.status || row.display_status } : null;
        });
        setSelectedOverduePatrol(selection => {
          if (!selection?.occurrence_key) return selection;
          const row = findDisplayedOccurrence(sites, selection.site_id, selection.occurrence_key);
          return row ? { ...selection, status: row.status || row.display_status, delay_minutes: row.delay_minutes } : null;
        });
        setArchivedHistorySites(Array.isArray(data.archived_history_sites) ? data.archived_history_sites : []);
        if (!companyDateInitialized.current && sites[0]?.local_date) {
          if (!randomDateEdited.current) setRandomScheduleDate(sites[0].local_date);
          companyDateInitialized.current = true;
        }

        if (sites.some(site => site.completed_count == null)) void loadLegacyPatrolHistory();
        void readSchedule();
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setScanLocationEnabled(false);
        console.error("Failed loading patrol sites:", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
      }
    } finally {
      reading = false;
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  loadPatrolSites();
  const interval = setInterval(loadPatrolSites, 5000);
  return () => {
    clearInterval(interval);
    controller.abort();
    randomScheduleRequest.current?.abort();
  };
}, []);

  const openSiteDetails = async (siteId) => {
  setDetailsLoading(true);

  try {
    const response = await fetch(
  `${API_BASE_URL}/patrols/sites/${siteId}/details`,
  {
    headers: getAuthHeaders(),
  }
);
    const data = await response.json();

    if (data.status === "ok") {
      setSelectedSiteDetails(data);
    }
  } catch (err) {
    console.error("Failed loading patrol site details:", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
  } finally {
    setDetailsLoading(false);
  }
};

const openQrSiteDetails = async (siteId) => {
  setDetailsLoading(true);

  try {
    const response = await fetch(
      `${API_BASE_URL}/patrols/sites/${siteId}/details`,
      {
        headers: getAuthHeaders(),
      }
    );

    const data = await response.json();

    if (data.status === "ok") {
      setSelectedQrSiteDetails(data);
    }
  } catch (err) {
    console.error("Failed loading QR site details:", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
  } finally {
    setDetailsLoading(false);
  }
};

const openQrModal = async (pointId) => {
  try {
    const response = await fetch(`${API_BASE_URL}/patrol-points/${pointId}/qr`, {
      headers: getAuthHeaders(),
    });
    const data = await response.json();

    if (!response.ok || data.status !== "ok") {
      throw new Error("Failed to load QR");
    }

    const qrPayload = `${GUARD_PATROL_URL}?token=${data.point.qr_token}`;

    const imageUrl = await QRCode.toDataURL(qrPayload, {
      width: 320,
      margin: 2,
    });

    setSelectedQr({
      ...data.point,
      qr_payload: qrPayload,
    });

    setQrImageUrl(imageUrl);
  } catch (err) {
    console.error("Failed opening QR modal:", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
    alert("Failed to load QR");
  }
};

const printQrCard = async (pointId) => {
  try {
    const response = await fetch(`${API_BASE_URL}/patrol-points/${pointId}/qr`, {
      headers: getAuthHeaders(),
    });
    const data = await response.json();

    if (!response.ok || data.status !== "ok") {
      throw new Error("Failed to load QR");
    }

    const qrPayload = `${GUARD_PATROL_URL}?token=${data.point.qr_token}`;

    const imageUrl = await QRCode.toDataURL(qrPayload, {
      width: 420,
      margin: 2,
    });

    const printWindow = window.open("", "_blank");

    printWindow.document.write(`
      <html>
        <head>
          <title>Aegis Link Patrol QR</title>
          <style>
  @page {
    size: A4 portrait;
    margin: 10mm;
  }

  body {
    font-family: Arial, sans-serif;
    margin: 0;
    padding: 20px;
    text-align: center;
    color: #111827;
    display: flex;
    justify-content: center;
    align-items: center;
    min-height: 100vh;
  }

  .card {
    border: 3px solid #111827;
    border-radius: 18px;
    padding: 28px;
    width: 500px;
    margin: 0 auto;
    page-break-inside: avoid;
    break-inside: avoid;
  }

  h1 {
    margin: 0;
    font-size: 30px;
    letter-spacing: 1px;
  }

  h2 {
    margin-top: 20px;
    font-size: 24px;
  }

  .subtitle {
    color: #4b5563;
    margin-top: 8px;
    font-size: 16px;
  }

  img {
    width: 320px;
    height: 320px;
    margin: 24px auto;
    display: block;
  }

  .meta {
    margin-top: 16px;
    font-size: 14px;
    color: #374151;
    word-break: break-all;
  }

  .footer {
    margin-top: 20px;
    font-size: 13px;
    color: #6b7280;
  }
</style>
        </head>

        <body>
          <div class="card">
            <h1>AEGIS LINK</h1>
            <div class="subtitle">Patrol Checkpoint QR</div>

            <h2>${data.point.point_name}</h2>

            <img src="${imageUrl}" />

            <div class="meta">
              Token: ${data.point.qr_token}
            </div>

            <div class="footer">
              Scan this QR only during an assigned patrol round.
            </div>
          </div>

          <script>
            window.onload = function() {
              window.print();
            };
          </script>
        </body>
      </html>
    `);

    printWindow.document.close();
  } catch (err) {
    console.error("Failed printing QR:", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
    alert("Failed to print QR");
  }
};

const clearRandomSchedule = () => {
  randomScheduleSelection.current = null;
  randomScheduleRequest.current?.abort();
  randomScheduleRequest.current = null;
  setRandomSchedule(null);
  setRandomScheduleAction("");
  setRandomScheduleMessage("");
};

const runRandomScheduleAction = async (action) => {
  if (!randomScheduleSiteId || !randomScheduleDate) {
    setRandomScheduleMessage("Select a Site and Date.");
    return;
  }
  const isPdf = action !== "view";
  const download = action === "download";
  if (randomScheduleRequest.current || (isPdf && !scheduleVisible)) return;

  const controller = new AbortController();
  randomScheduleRequest.current = controller;
  setRandomScheduleAction(action);
  setRandomScheduleMessage("");
  if (!isPdf) setRandomSchedule(null);
  const params = new URLSearchParams({ site_id: randomScheduleSiteId, date: randomScheduleDate });
  if (isPdf) params.set("preview", String(!download));
  const route = isPdf ? "/patrols/random-schedules/report/pdf" : "/patrols/random-schedules";
  const failureMessage = isPdf ? "Unable to generate Random Patrol PDF." : "Unable to load Random Patrol schedule.";
  try {
    const response = await fetch(`${API_BASE_URL}${route}?${params}`, {
      headers: getAuthHeaders(), signal: controller.signal,
    });
    if (!response.ok) throw new Error(failureMessage);
    if (!isPdf) {
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (data.status !== "ok" || !Array.isArray(data.days) || !Array.isArray(data.occurrences)) {
        throw new Error(failureMessage);
      }
      setRandomSchedule(data);
      if (data.days.length) randomScheduleSelection.current = params;
      if (!data.days.length) {
        setRandomScheduleMessage("No Random Patrol schedule was generated for this Site and Date.");
      } else if (!data.occurrences.length) {
        setRandomScheduleMessage("The schedule contains no patrol occurrences for this Site and Date.");
      }
      return;
    }

    const pdf = await response.blob();
    if (controller.signal.aborted) return;
    if (pdf.type !== "application/pdf" || !pdf.size) throw new Error(failureMessage);
    const url = URL.createObjectURL(pdf);
    if (download) {
      const link = document.createElement("a");
      link.href = url;
      link.download = `random-patrols-${randomScheduleDate}.pdf`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } else {
      window.open(url, "_blank", "noopener,noreferrer");
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
  } catch {
    if (!controller.signal.aborted) setRandomScheduleMessage(failureMessage);
  } finally {
    if (randomScheduleRequest.current === controller) {
      randomScheduleRequest.current = null;
      setRandomScheduleAction("");
    }
  }
};

const downloadQr = async (pointId) => {
  try {
    const response = await fetch(`${API_BASE_URL}/patrol-points/${pointId}/qr`, {
      headers: getAuthHeaders(),
    });
    const data = await response.json();

    if (!response.ok || data.status !== "ok") {
      throw new Error("Failed to load QR");
    }

    const qrPayload = `${GUARD_PATROL_URL}?token=${data.point.qr_token}`;

    const imageUrl = await QRCode.toDataURL(qrPayload, {
      width: 640,
      margin: 2,
    });

    const link = document.createElement("a");
    link.href = imageUrl;
    link.download = `aegis-link-${data.point.point_name}-qr.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } catch (err) {
    console.error("Failed downloading QR:", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
    alert("Failed to download QR");
  }
};

const loadMissedHistory = async ({
  siteId,
  from = "",
  to = "",
  pointId = "",
  type = "all",
}) => {
  setMissedHistoryLoading(true);

  try {
    const params = new URLSearchParams();

    if (siteId) params.append("site_id", siteId);
    if (from) params.append("from", from);
    if (to) params.append("to", to);
    if (pointId) params.append("point_id", pointId);
    if (type) params.append("type", type);

    console.log("MISSED HISTORY REQUEST:");

    const response = await fetch(
  `${API_BASE_URL}/patrols/missed-history?${params.toString()}`,
  {
    headers: getAuthHeaders(),
  }
);

    const data = await response.json();

    if (data.status === "ok") {
      setMissedHistory(data.history || []);
    }
  } catch (err) {
    console.error("Failed loading missed patrol history:", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
  } finally {
    setMissedHistoryLoading(false);
  }
};

// A link from Assignment Issues opens the existing, authorized history for that site and day.
const [openedInvestigation, setOpenedInvestigation] = useState(null);
useEffect(()=>{
  if(!initialMissedScope||initialMissedScope===openedInvestigation)return;
  const site=patrolSites.find(row=>String(row.site_id)===String(initialMissedScope.siteId));
  if(!site)return;
  const {day}=initialMissedScope;
  setOpenedInvestigation(initialMissedScope);
  missedHistoryTriggerRef.current = document.activeElement;
  setSelectedMissedHistorySite(site);
  setMissedHistoryModalOpen(true);
  setMissedHistoryType("all");
  setMissedHistoryFrom(day);
  setMissedHistoryTo(day);
  setMissedHistoryPointId("");
  loadMissedHistory({siteId:site.site_id,from:day,to:day});
},[initialMissedScope,openedInvestigation,patrolSites]);

const loadCompletedHistory = async ({
  siteId,
  from = "",
  to = "",
  pointId = "",
  type = "all",
  status = "all",
}) => {
  setCompletedHistoryLoading(true);

  try {
    const params = new URLSearchParams();

    if (siteId) params.append("site_id", siteId);
    if (from) params.append("from", from);
    if (to) params.append("to", to);
    if (pointId) params.append("point_id", pointId);
    if (type) params.append("type", type);
    if (status) params.append("status", status);

    const response = await fetch(
  `${API_BASE_URL}/patrols/completed-history?${params.toString()}`,
  {
    headers: getAuthHeaders(),
  }
);

    const data = await response.json();

    if (data.status === "ok") {
      setCompletedHistory(data.history || []);
    }
  } catch (err) {
    console.error("Failed loading completed patrol history:", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
  } finally {
    setCompletedHistoryLoading(false);
  }
};

const openMissedReportPreview = async (event) => {
  if (!selectedMissedHistorySite) return;
  const opener = event.currentTarget;

  try {
    const params = new URLSearchParams();

    params.append("site_id", selectedMissedHistorySite.site_id);

    if (missedHistoryFrom) params.append("from", missedHistoryFrom);
    if (missedHistoryTo) params.append("to", missedHistoryTo);
    if (missedHistoryPointId) {
      params.append("point_id", missedHistoryPointId);
    }
    if (missedHistoryType) {
      params.append("type", missedHistoryType);
    }

    params.append("preview", "true");

    const response = await fetch(
      `${API_BASE_URL}/patrols/missed-history/report/pdf?${params.toString()}`,
      {
        headers: getAuthHeaders(),
      }
    );

    if (!response.ok) {
      throw new Error("Failed to load missed patrol report");
    }

    const pdfBlob = await response.blob();
    if (!opener.isConnected) return;
    const previewUrl = URL.createObjectURL(pdfBlob);

    if (missedReportPreviewUrl) {
      URL.revokeObjectURL(missedReportPreviewUrl);
    }

    missedReportTriggerRef.current = opener;
    setMissedReportPreviewUrl(previewUrl);
    setMissedReportPreviewOpen(true);
  } catch (err) {
    console.error("Failed loading missed patrol report:", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
    alert("Failed to load missed patrol report");
  }
};

const closeMissedReportPreview = () => {
  if (missedReportPreviewUrl) URL.revokeObjectURL(missedReportPreviewUrl);
  setMissedReportPreviewOpen(false);
  setMissedReportPreviewUrl("");
};

const openHistoryDetails = (entry, opener) => {
  historyDetailsTriggerRef.current = opener;
  opener.focus({ preventScroll: true });
  setSelectedHistoryPatrol(entry);
};

const downloadMissedReport = async () => {
  if (!selectedMissedHistorySite) return;

  try {
    const params = new URLSearchParams();

    params.append("site_id", selectedMissedHistorySite.site_id);

    if (missedHistoryFrom) params.append("from", missedHistoryFrom);
    if (missedHistoryTo) params.append("to", missedHistoryTo);
    if (missedHistoryPointId) {
      params.append("point_id", missedHistoryPointId);
    }
    if (missedHistoryType) {
      params.append("type", missedHistoryType);
    }

    const response = await fetch(
      `${API_BASE_URL}/patrols/missed-history/report/pdf?${params.toString()}`,
      {
        headers: getAuthHeaders(),
      }
    );

    if (!response.ok) {
      throw new Error("Failed to download missed patrol report");
    }

    const pdfBlob = await response.blob();
    const downloadUrl = URL.createObjectURL(pdfBlob);

    const link = document.createElement("a");
    link.href = downloadUrl;
    link.download = "missed-patrol-history-report.pdf";

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    URL.revokeObjectURL(downloadUrl);
  } catch (err) {
    console.error("Failed downloading missed patrol report:", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
    alert("Failed to download missed patrol report");
  }
};

const openCompletedReportPreview = async () => {
  if (!selectedCompletedHistorySite) return;

  try {
    const params = new URLSearchParams();

    params.append(
      "site_id",
      selectedCompletedHistorySite.site_id
    );

    if (completedHistoryFrom) {
      params.append("from", completedHistoryFrom);
    }

    if (completedHistoryTo) {
      params.append("to", completedHistoryTo);
    }

    if (completedHistoryPointId) {
      params.append(
        "point_id",
        completedHistoryPointId
      );
    }

    if (completedHistoryType) {
      params.append("type", completedHistoryType);
    }

    if (completedHistoryStatus) {
      params.append("status", completedHistoryStatus);
    }

    params.append("preview", "true");

    const response = await fetch(
      `${API_BASE_URL}/patrols/completed-history/report/pdf?${params.toString()}`,
      {
        headers: getAuthHeaders(),
      }
    );

    if (!response.ok) {
      throw new Error(
        "Failed to load completed patrol report"
      );
    }

    const pdfBlob = await response.blob();
    const previewUrl = URL.createObjectURL(pdfBlob);

    if (completedReportPreviewUrl) {
      URL.revokeObjectURL(
        completedReportPreviewUrl
      );
    }

    setCompletedReportPreviewUrl(previewUrl);
    setCompletedReportPreviewOpen(true);
  } catch (err) {
    console.error("Failed loading completed patrol report:", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});

    alert("Failed to load completed patrol report");
  }
};

const downloadCompletedReport = async () => {
  if (!selectedCompletedHistorySite) return;

  try {
    const params = new URLSearchParams();

    params.append(
      "site_id",
      selectedCompletedHistorySite.site_id
    );

    if (completedHistoryFrom) {
      params.append("from", completedHistoryFrom);
    }

    if (completedHistoryTo) {
      params.append("to", completedHistoryTo);
    }

    if (completedHistoryPointId) {
      params.append(
        "point_id",
        completedHistoryPointId
      );
    }

    if (completedHistoryType) {
      params.append("type", completedHistoryType);
    }

    if (completedHistoryStatus) {
      params.append("status", completedHistoryStatus);
    }

    const response = await fetch(
      `${API_BASE_URL}/patrols/completed-history/report/pdf?${params.toString()}`,
      {
        headers: getAuthHeaders(),
      }
    );

    if (!response.ok) {
      throw new Error(
        "Failed to download completed patrol report"
      );
    }

    const pdfBlob = await response.blob();
    const downloadUrl = URL.createObjectURL(pdfBlob);

    const link = document.createElement("a");

    link.href = downloadUrl;
    link.download =
      "completed-patrol-history-report.pdf";

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    URL.revokeObjectURL(downloadUrl);
  } catch (err) {
    console.error("Failed downloading completed patrol report:", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});

    alert(
      "Failed to download completed patrol report"
    );
  }
};

  const openArchivedPatrolHistory = (kind, opener) => {
    const site = archivedHistorySites.find((item) => String(item.site_id) === archivedHistorySiteId);
    if (!site) {
      setArchivedHistoryNeedsSite(true);
      archivedHistorySelect.current?.focus();
      return;
    }

    setArchivedHistoryNeedsSite(false);
    const historySite = { ...site, upcoming_patrols: [] };
    if (kind === "missed") {
      missedHistoryTriggerRef.current = opener;
      setSelectedMissedHistorySite(historySite);
      setMissedHistory([]);
      setMissedHistoryModalOpen(true);
      setMissedHistoryType("all");
      setMissedHistoryFrom("");
      setMissedHistoryTo("");
      setMissedHistoryPointId("");
      loadMissedHistory({ siteId: site.site_id, type: "all" });
    } else {
      setSelectedCompletedHistorySite(historySite);
      setCompletedHistory([]);
      setCompletedHistoryModalOpen(true);
      setCompletedHistoryType("all");
      setCompletedHistoryStatus("all");
      setCompletedHistoryFrom("");
      setCompletedHistoryTo("");
      setCompletedHistoryPointId("");
      loadCompletedHistory({ siteId: site.site_id, type: "all", status: "all" });
    }
  };

  useEffect(()=>{
    const present=id=>patrolSites.some(site=>String(site.site_id)===String(id));
    if(randomScheduleSiteId&&!present(randomScheduleSiteId)){setRandomScheduleSiteId("");clearRandomSchedule();}
    if(selectedSiteDetails&&!present(selectedSiteDetails.site?.site_id))setSelectedSiteDetails(null);
    if(selectedQrSiteDetails&&!present(selectedQrSiteDetails.site?.site_id))setSelectedQrSiteDetails(null);
  },[patrolSites]);

  return (
    <div className="page patrols-page">
      <PageHeader divider title="Patrols" subtitle="Operational center for patrol points, QR codes, and patrol monitoring." />

      {archivedHistorySites.length > 0 && <section className="analytics-table-card archived-patrol-history" aria-label="Archived patrol history">
        <h3>Archived Site History</h3>
        <p className="archived-patrol-description">Review completed or missed patrols for archived sites. These sites are excluded from current operations.</p>
        <div className="archived-patrol-controls">
          <label>Archived site <select ref={archivedHistorySelect} aria-label="Archived patrol history site"
            aria-invalid={archivedHistoryNeedsSite || undefined}
            aria-describedby={archivedHistoryNeedsSite ? "archived-patrol-history-prompt" : undefined}
            value={archivedHistorySiteId} onChange={(event) => {
              setArchivedHistorySiteId(event.target.value);
              setArchivedHistoryNeedsSite(false);
            }}>
            <option value="">Select archived site</option>
            {archivedHistorySites.map(site=><option key={site.site_id} value={site.site_id}>{site.site_name} · Archived</option>)}
          </select></label>
          <button type="button" onClick={(event) => openArchivedPatrolHistory("missed", event.currentTarget)}>Missed Patrol History</button>
          <button type="button" onClick={() => openArchivedPatrolHistory("completed")}>Completed Patrol History</button>
        </div>
        {archivedHistoryNeedsSite && <p id="archived-patrol-history-prompt" className="patrol-filter-message" role="alert">Select an archived site to view its patrol history.</p>}
      </section>}
      <section className="analytics-table-card random-schedule-viewer">
        <div className="random-schedule-heading">
          <div>
            <h3>Random Daily Schedule</h3>
            <p>View generated Random Patrols by Site and Date. Each Patrol Point has its own independent schedule.</p>
          </div>
          <span className="random-schedule-badge">Full day 00:01 · First activation immediate</span>
        </div>
        <div className="random-schedule-filters">
          <label>
            <span>Site</span>
            <select value={randomScheduleSiteId} onChange={(event) => {
              setRandomScheduleSiteId(event.target.value);
              const site = patrolSites.find(candidate => String(candidate.site_id) === event.target.value);
              if (!randomDateEdited.current && site?.local_date) setRandomScheduleDate(site.local_date);
              clearRandomSchedule();
            }}>
              <option value="">Select Site</option>
              {patrolSites.map((site) => <option key={site.site_id} value={site.site_id}>{site.site_name}</option>)}
            </select>
          </label>
          <label>
            <span>Date</span>
            <input type="date" value={randomScheduleDate} onChange={(event) => {
              randomDateEdited.current = true;
              setRandomScheduleDate(event.target.value);
              clearRandomSchedule();
            }} />
          </label>
          <button type="button" onClick={() => scheduleVisible ? clearRandomSchedule() : runRandomScheduleAction("view")}
            aria-expanded={scheduleVisible} aria-controls="random-patrol-schedule-results" disabled={randomScheduleAction === "view"}>
            {randomScheduleAction === "view" ? "Loading..." : scheduleVisible ? "Hide Schedule" : "View Schedule"}
          </button>
          <button type="button" onClick={() => runRandomScheduleAction("preview")} disabled={!scheduleVisible || Boolean(randomScheduleAction)}>Print / Preview PDF</button>
          <button type="button" onClick={() => runRandomScheduleAction("download")} disabled={!scheduleVisible || Boolean(randomScheduleAction)}>Download PDF</button>
        </div>
        {randomScheduleMessage && <p className="patrol-filter-message" role="status">{randomScheduleMessage}</p>}
        <div id="random-patrol-schedule-results" hidden={!scheduleVisible}>
        {scheduleVisible && (
          <div className="random-schedule-metadata-wrap">
            <div className="random-schedule-metadata">
              <span><strong>Configured daily patrols:</strong> {Number(randomSchedule.configured_daily_patrols || 0)}</span>
              <span><strong>Generated:</strong> {Number(randomSchedule.generated_count || 0)}</span>
              <span><strong>Schedule type:</strong> {randomSchedule.schedule_type === "partial_first_day" ? "Partial first day" : "Full day"}</span>
            </div>
            <div className="random-schedule-point-summary">
              {randomSchedule.days.map((day) => (
                <div key={day.day_id}>
                  <strong>{day.point_name}</strong>
                  <span>{day.configured_count}/day configured · {day.generated_count} generated · {day.generation_type === "partial_first_day" ? "Partial first day" : "Full day"}</span>
                </div>
              ))}
            </div>
          </div>
        )}
        {scheduleVisible && randomSchedule.occurrences.length > 0 && (
          <div className="random-schedule-table-wrap">
            <table>
              <thead><tr><th>Patrol Point</th><th>Type</th><th>Scheduled</th><th>Status</th><th>Completed</th><th>Delay</th><th>Guard</th></tr></thead>
              <tbody>
                {randomSchedule.occurrences.map((occurrence) => (
                  <tr key={occurrence.occurrence_id}>
                    <td>{occurrence.point_name}</td>
                    <td>{patrolTypeLabel(occurrence.schedule_type || "random")}</td>
                    <td>{patrolDateTime(occurrence.scheduled_at_utc || occurrence.scheduled_at,
                      occurrence.timezone || randomSchedule.site?.timezone)}</td>
                    <td>{patrolStatusLabel(occurrence.status)}</td>
                    <td>{patrolDateTime(occurrence.completed_at, occurrence.timezone || randomSchedule.site?.timezone)}</td>
                    <td>{occurrence.delay_minutes == null ? "-" : `${occurrence.delay_minutes} min`}</td>
                    <td>{occurrence.guard_name || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        </div>
      </section>

      {loading ? (
        <div className="analytics-table-card">
          <h3>Loading Patrol Operations...</h3>
        </div>
      ) : patrolSites.length === 0 ? (
        <div className="analytics-table-card">
          <h3>No Patrol Sites</h3>
          <p style={{ color: "#9ca3af" }}>
            No sites with patrol points have been configured yet.
          </p>
        </div>
      ) : (
        <div style={{ display: "grid", gap: "16px" }}>
          {patrolSites.map((site) => {
  const activePatrols = (site.upcoming_patrols || []).filter(
  (patrol) => patrol.status === "scheduled" || patrol.status === "due_soon"
);

const overduePatrols = (site.upcoming_patrols || []).filter(
  (patrol) => patrol.status === "overdue"
);

const now = new Date();

const missedPatrols = (site.upcoming_patrols || []).filter((patrol) => patrol.status === "missed");

const visibleMissedPatrols = missedPatrols.slice(-5).reverse();
const completedPatrolsForSite = site.completed_patrols || patrolHistory.filter((entry) => {
  if (Number(entry.site_id) !== Number(site.site_id)) return false;

  const patrolTime = new Date(entry.patrol_time);
  const diffHours = (now - patrolTime) / (1000 * 60 * 60);

  return diffHours <= 24;
});

const visibleCompletedPatrols = completedPatrolsForSite.slice(0, 6);
const completedCount = site.completed_count ?? completedPatrolsForSite.length;

  return (
            <div
  key={site.site_id}
  className="analytics-table-card"
>
              <h3>
                {site.site_code} |{" "}
                {site.site_name}
              </h3>

              <p style={{ color: "#9ca3af" }}>
                {site.site_location} · {site.site_status}
              </p>


              <div className="patrol-summary-grid">
                <PatrolSummaryTile title="Patrol Points" onClick={() => openSiteDetails(site.site_id)}>
                  <span className="patrol-kpi-value">{site.active_points ?? "–"}</span>
                </PatrolSummaryTile>
                <PatrolSummaryTile title="QR Codes" onClick={() => openQrSiteDetails(site.site_id)}>
                  <span className="patrol-kpi-value">{site.generated_qrs ?? "–"}</span>
                </PatrolSummaryTile>
                <PatrolSummaryTile title="Last Patrol" onClick={site.last_patrol ? () => setSelectedLastPatrol(site) : undefined}>
                  <PatrolSummaryTime date={site.last_patrol_utc || site.last_patrol} timezone={site.timezone}
                    type={site.last_patrol_type} status={patrolStatusLabel(site.last_patrol_status || "completed")} tone="completed" />
                </PatrolSummaryTile>
                <PatrolSummaryTile title="Next Patrol" onClick={site.next_patrol ? () => setSelectedNextPatrol(site) : undefined}>
                  <PatrolSummaryTime date={site.next_patrol} timezone={site.timezone} type={site.next_patrol_type}
                    status={nextPatrolStatuses[site.patrol_status]?.[0]} tone={nextPatrolStatuses[site.patrol_status]?.[1]} />
                </PatrolSummaryTile>
              </div>

              <div className="patrol-site-sections" data-site-id={site.site_id}>
<PatrolSection key={`${site.site_id}:active`} siteId={site.site_id} sectionId="active" title="Active Patrol Queue" count={activePatrols.length}><div
    style={{
      padding: "16px",
      borderRadius: "16px",
      background: "rgba(255,255,255,0.03)",
      border: "1px solid rgba(255,255,255,0.08)",
    }}
  >
    <div
    className="patrol-section-header"
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        gap: "12px",
        marginBottom: "14px",
      }}
    >
      <div>

        <p
          style={{
            margin: "4px 0 0",
            color: "#9ca3af",
            fontSize: "13px",
          }}
        >
          Scheduled and due patrols awaiting completion.
        </p>
      </div>

      <span
        style={{
          padding: "6px 10px",
          borderRadius: "999px",
          background: "rgba(96,165,250,0.12)",
          border: "1px solid rgba(96,165,250,0.35)",
          color: "#bfdbfe",
          fontSize: "12px",
          fontWeight: 800,
        }}
      >
        {activePatrols.length} Active
      </span>
    </div>

    {activePatrols.length ? (
      <div style={{ display: "grid", gap: "10px" }}>
        {activePatrols.map((patrol, index) => (
          <div
            key={patrol.occurrence_key || `active-${patrol.schedule_type}-${patrol.point_id}-${index}`}
            className="patrol-queue-row"
            style={{
              display: "grid",
              gridTemplateColumns: "minmax(90px, 120px) 1fr auto",
              gap: "12px",
              alignItems: "center",
              padding: "12px",
              borderRadius: "14px",
              background: "rgba(255,255,255,0.04)",
              border: "1px solid rgba(255,255,255,0.08)",
            }}
          >
            <span
              style={{
                padding: "5px 9px",
                borderRadius: "999px",
                textAlign: "center",
                fontSize: "11px",
                fontWeight: 800,
                textTransform: "uppercase",
                color:
                  patrol.schedule_type === "manual"
                    ? "#fcd34d"
                    : "#bfdbfe",
                background:
                  patrol.schedule_type === "manual"
                    ? "rgba(245,158,11,0.12)"
                    : "rgba(96,165,250,0.12)",
                border:
                  patrol.schedule_type === "manual"
                    ? "1px solid rgba(245,158,11,0.35)"
                    : "1px solid rgba(96,165,250,0.35)",
              }}
            >
              {patrolTypeLabel(patrol.schedule_type)}
            </span>

            <div>
              <strong>{patrol.point_name || "Patrol Point"}</strong>

              <div
                style={{
                  color: "#9ca3af",
                  fontSize: "13px",
                  marginTop: "3px",
                }}
              >
                {patrolDateTime(patrol.scheduled_at, patrol.timezone || site.timezone)}
              </div>
            </div>

            <span
              style={{
                color:
                  patrol.status === "due_soon" ? "#f59e0b" : "#22c55e",
                fontSize: "12px",
                fontWeight: 800,
                whiteSpace: "nowrap",
              }}
            >
              ● {patrolStatusLabel(patrol.status)}
            </span>
          </div>
        ))}
      </div>
    ) : (
      <div
        style={{
          padding: "14px",
          borderRadius: "14px",
          color: "#9ca3af",
          background: "rgba(255,255,255,0.03)",
          border: "1px dashed rgba(255,255,255,0.12)",
        }}
      >
        No active patrols scheduled.
      </div>
    )}
  </div></PatrolSection>
<PatrolSection key={`${site.site_id}:overdue`} siteId={site.site_id} sectionId="overdue" title="Overdue Patrols" count={overduePatrols.length}><div
    style={{
      padding: "16px",
      borderRadius: "16px",
      background: "rgba(239,68,68,0.05)",
      border: "1px solid rgba(239,68,68,0.22)",
    }}
  >
    <div
      className="patrol-section-header"
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        gap: "12px",
        marginBottom: "14px",
      }}
    >
      <div>

        <p
          style={{
            margin: "4px 0 0",
            color: "#9ca3af",
            fontSize: "13px",
          }}
        >
          Patrols that were scheduled but not completed on time.
        </p>
      </div>

      <span
        style={{
          padding: "6px 10px",
          borderRadius: "999px",
          background: "rgba(239,68,68,0.12)",
          border: "1px solid rgba(239,68,68,0.35)",
          color: "#fecaca",
          fontSize: "12px",
          fontWeight: 800,
        }}
      >
        {overduePatrols.length} Overdue
      </span>
    </div>

    {overduePatrols.length ? (
      <div style={{ display: "grid", gap: "10px" }}>
        {overduePatrols.map((patrol, index) => (
          <div
  key={patrol.occurrence_key || `overdue-${patrol.schedule_type}-${patrol.point_id}-${index}`}
  onClick={() =>
    setSelectedOverduePatrol({
      assigned_guard: patrol.assigned_guard,
guard_session_login: patrol.guard_session_login,
shift_label: patrol.shift_label,
      site_id: site.site_id,
      site_code: site.site_code,
      site_name: site.site_name,
      site_location: site.site_location,
      point_name: patrol.point_name,
      schedule_type: patrol.schedule_type,
      scheduled_at: patrol.scheduled_at,
      occurrence_key: patrol.occurrence_key,
      timezone: patrol.timezone || site.timezone,
      delay_minutes: patrol.delay_minutes,
      status: patrol.status,
    })
  }
  style={{
    cursor: "pointer",
              display: "grid",
              gridTemplateColumns: "minmax(90px, 120px) 1fr auto",
              gap: "12px",
              alignItems: "center",
              padding: "12px",
              borderRadius: "14px",
              background: "rgba(255,255,255,0.04)",
              border: "1px solid rgba(239,68,68,0.18)",
            }}
          >
            <span
              style={{
                padding: "5px 9px",
                borderRadius: "999px",
                textAlign: "center",
                fontSize: "11px",
                fontWeight: 800,
                textTransform: "uppercase",
                color:
                  patrol.schedule_type === "manual"
                    ? "#fcd34d"
                    : "#bfdbfe",
                background:
                  patrol.schedule_type === "manual"
                    ? "rgba(245,158,11,0.12)"
                    : "rgba(96,165,250,0.12)",
                border:
                  patrol.schedule_type === "manual"
                    ? "1px solid rgba(245,158,11,0.35)"
                    : "1px solid rgba(96,165,250,0.35)",
              }}
            >
              {patrolTypeLabel(patrol.schedule_type)}
            </span>

            <div>
              <strong>{patrol.point_name || "Patrol Point"}</strong>

              <div
                style={{
                  color: "#9ca3af",
                  fontSize: "13px",
                  marginTop: "3px",
                }}
              >
                {patrolDateTime(patrol.scheduled_at, patrol.timezone || site.timezone)}
              </div>
            </div>

            <span
              style={{
                color: "#ef4444",
                fontSize: "12px",
                fontWeight: 800,
                whiteSpace: "nowrap",
              }}
            >
              ● Overdue
            </span>
          </div>
                ))}
      </div>
    ) : (
      <div
        style={{
          padding: "14px",
          borderRadius: "14px",
          color: "#9ca3af",
          background: "rgba(255,255,255,0.03)",
          border: "1px dashed rgba(255,255,255,0.12)",
        }}
      >
              No overdue patrols.
    </div>
  )}



</div></PatrolSection>
<PatrolSection key={`${site.site_id}:missed`} siteId={site.site_id} sectionId="missed" title="Missed Patrols" count={missedPatrols.length}><div
  style={{
    marginTop: "20px",
    padding: "16px",
    borderRadius: "16px",
    background: "rgba(239,68,68,0.08)",
    border: "1px solid rgba(239,68,68,0.35)",
  }}
>
  <div
  className="patrol-section-header"
    style={{
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: "14px",
    }}
  >
    <div>


      <p
        style={{
          margin: "4px 0 0",
          color: "#9ca3af",
          fontSize: "13px",
        }}
      >
        Patrols that were not completed within the allowed time window.
      </p>
    </div>

    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
  <button
    type="button"
    onClick={(event) => {
  const now = new Date();
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  const from = yesterday.toISOString().slice(0, 10);
  const to = now.toISOString().slice(0, 10);

  missedHistoryTriggerRef.current = event.currentTarget;
  setSelectedMissedHistorySite(site);
  setMissedHistoryModalOpen(true);
  setMissedHistoryType("all");
  setMissedHistoryFrom(from);
  setMissedHistoryTo(to);
  setMissedHistoryPointId("");

  loadMissedHistory({
    siteId: site.site_id,
    from,
    to,
    pointId: "",
    type: "all",
  });
}}
    style={{
      padding: "6px 10px",
      borderRadius: "999px",
      background: "rgba(255,255,255,0.06)",
      border: "1px solid rgba(255,255,255,0.14)",
      color: "#e5e7eb",
      fontSize: "12px",
      fontWeight: 800,
      cursor: "pointer",
    }}
  >
    View History
  </button>

  <span
    style={{
      padding: "6px 10px",
      borderRadius: "999px",
      background: "rgba(239,68,68,0.15)",
      color: "#fecaca",
      fontSize: "12px",
      fontWeight: 800,
    }}
  >
    {missedPatrols.length} Missed
  </span>
</div>
  </div>

  {missedPatrols.length ? (
    <div style={{ display: "grid", gap: "10px" }}>
      {visibleMissedPatrols.map((patrol, index) => (
        <div
          key={patrol.occurrence_key || `missed-${patrol.schedule_type}-${patrol.point_id}-${index}`}
          style={{
            padding: "12px",
            borderRadius: "14px",
            background: "rgba(255,255,255,0.04)",
            border: "1px solid rgba(239,68,68,0.25)",
          }}
        >
          <strong>{patrol.point_name}</strong>

          <div
            style={{
              marginTop: "4px",
              color: "#9ca3af",
              fontSize: "13px",
            }}
          >
            {patrolDateTime(patrol.scheduled_at, patrol.timezone || site.timezone)}
          </div>

          <div
            style={{
              marginTop: "6px",
              color: "#ef4444",
              fontSize: "12px",
              fontWeight: 800,
            }}
          >
            ● {patrolStatusLabel(patrol.status)} · {patrolTypeLabel(patrol.schedule_type)}
          </div>
        </div>
      ))}
    </div>
  ) : (
    <div
      style={{
        padding: "14px",
        borderRadius: "14px",
        color: "#9ca3af",
        background: "rgba(255,255,255,0.03)",
        border: "1px dashed rgba(255,255,255,0.12)",
      }}
    >
      No missed patrols.
    </div>
  )}

</div></PatrolSection>
<PatrolSection key={`${site.site_id}:completed`} siteId={site.site_id} sectionId="completed" title="Completed Patrols" count={completedCount}><div
  style={{
    marginTop: "20px",
    padding: "16px",
    borderRadius: "16px",
    background: "rgba(34,197,94,0.06)",
    border: "1px solid rgba(34,197,94,0.25)",
  }}
>
  <div
  className="patrol-section-header"
    style={{
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: "14px",
    }}
  >
    <div>


      <p
        style={{
          margin: "4px 0 0",
          color: "#9ca3af",
          fontSize: "13px",
        }}
      >
        {site.completed_count == null ? "Completed patrols recorded within the last 24 hours." :
          "Completed patrols for the site’s current day."}
      </p>
    </div>

    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
      <button
        type="button"
        onClick={() => {
          setSelectedCompletedHistorySite(site);
  setCompletedHistoryModalOpen(true);
  setCompletedHistoryType("all");
  setCompletedHistoryStatus("all");
  setCompletedHistoryFrom("");
  setCompletedHistoryTo("");
  setCompletedHistoryPointId("");

  loadCompletedHistory({
    siteId: site.site_id,
    type: "all",
    status: "all",
  });
}}
        style={{
          padding: "6px 10px",
          borderRadius: "999px",
          background: "rgba(255,255,255,0.06)",
          border: "1px solid rgba(255,255,255,0.14)",
          color: "#e5e7eb",
          fontSize: "12px",
          fontWeight: 800,
          cursor: "pointer",
        }}
      >
        View Completed
      </button>

      <span
        style={{
          padding: "6px 10px",
          borderRadius: "999px",
          background: "rgba(34,197,94,0.15)",
          color: "#bbf7d0",
          fontSize: "12px",
          fontWeight: 800,
        }}
      >
        {completedCount} Completed
      </span>
    </div>
  </div>

  {visibleCompletedPatrols.length ? (
    <div style={{ display: "grid", gap: "10px" }}>
      {visibleCompletedPatrols.map((entry) => (
        <div
          key={`completed-${entry.id}`}
          tabIndex={-1}
          onClick={(event) => openHistoryDetails(entry, event.currentTarget)}
          style={{
            padding: "12px",
            borderRadius: "14px",
            background: "rgba(255,255,255,0.04)",
            border: "1px solid rgba(34,197,94,0.22)",
            cursor: "pointer",
          }}
        >
          <strong>{entry.point_name || "Patrol Point"}</strong>

          <div
            style={{
              marginTop: "4px",
              color: "#9ca3af",
              fontSize: "13px",
            }}
          >
            {patrolDateTime(entry.completed_at_utc || entry.patrol_time, entry.timezone || site.timezone)}
            {entry.scheduled_at_utc && <div>
              Scheduled: {patrolDateTime(entry.scheduled_at_utc, entry.timezone || site.timezone)}
            </div>}


            <div
  style={{
    marginTop: "6px",
    color: entry.schedule_type === "manual" ? "#fcd34d" : "#bfdbfe",
    fontSize: "12px",
    fontWeight: 800,
    textTransform: "uppercase",
  }}
>
  {patrolTypeLabel(entry.schedule_type)}
</div>
          </div>

          <div
            style={{
              marginTop: "6px",
              color:
                entry.display_status === "completed_late"
                  ? "#facc15"
                  : "#22c55e",
              fontSize: "12px",
              fontWeight: 800,
            }}
          >
            ●{" "}
            {entry.display_status === "completed_late"
              ? "Completed Late"
              : "Completed"}
          </div>
        </div>
      ))}
    </div>
  ) : (
    <div
      style={{
        padding: "14px",
        borderRadius: "14px",
        color: "#9ca3af",
        background: "rgba(255,255,255,0.03)",
        border: "1px dashed rgba(255,255,255,0.12)",
      }}
    >
      {site.completed_count == null ? "No completed patrols in the last 24 hours." :
        "No completed patrols for the site’s current day."}
    </div>
  )}
</div></PatrolSection>
</div>
</div>
);

})}
</div>
)}

{selectedSiteDetails && (
  <div className="report-modal-overlay patrol-points-modal-overlay">
    <div className="report-modal patrol-points-modal" role="dialog" aria-labelledby="patrol-points-modal-title">
      <div className="report-modal-header">
        <h2 id="patrol-points-modal-title">
          {selectedSiteDetails.site.site_code} |{" "}
          {selectedSiteDetails.site.site_name}
        </h2>

        <button
          type="button"
          aria-label="Close patrol points"
          onClick={() => setSelectedSiteDetails(null)}
        >
          ✕
        </button>
      </div>

      <div className="patrol-points-modal-content" tabIndex={0} role="region" aria-label="Patrol Points">
        <p style={{ color: "#9ca3af" }}>
          {selectedSiteDetails.site.site_location} ·{" "}
          {selectedSiteDetails.site.site_status}
        </p>

        <h3>Patrol Points</h3>

        <div style={{ display: "grid", gap: "12px", marginTop: "16px" }}>
          {selectedSiteDetails.points.map((point, index) => (
            <div key={point.id} className="analytics-table-card">
              <h4>
                PT-{String(index + 1).padStart(3, "0")} | {point.point_name}
              </h4>

              <div style={{ display: "flex", gap: "10px", justifyContent: "center" }}>
  <span className="site-status normal">
    {point.qr_generated ? "QR GENERATED" : "QR PENDING"}
  </span>

  <span className={point.active ? "site-status normal" : "site-status inactive"}>
    {point.active ? "ACTIVE" : "INACTIVE"}
  </span>
</div>


              <p style={{ color: "#9ca3af", fontSize: "13px" }}>
                Created:{" "}
                {point.created_at
                  ? new Date(point.created_at).toLocaleString("el-GR")
                  : "-"}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  </div>
)}

{selectedOverduePatrol && (
  <div className="report-modal-overlay">
    <div className="report-modal">
      <div className="report-modal-header">
        <h2>
          Overdue Patrol | {selectedOverduePatrol.site_code} |{" "}
          {selectedOverduePatrol.site_name}
        </h2>

        <button
          type="button"
          onClick={() => setSelectedOverduePatrol(null)}
        >
          ✕
        </button>
      </div>

      <div style={{ padding: "24px" }}>
        <p style={{ color: "#9ca3af" }}>
          {selectedOverduePatrol.site_location}
        </p>

        <div className="analytics-table-card">
          <h3>Overdue Patrol Details</h3>

          <p>
            <strong>Checkpoint:</strong>{" "}
            {selectedOverduePatrol.point_name || "-"}
          </p>

          <p>
            <strong>Type:</strong>{" "}
            {patrolTypeLabel(selectedOverduePatrol.schedule_type)}
          </p>

          <p>
            <strong>Scheduled:</strong>{" "}
            {patrolDateTime(selectedOverduePatrol.scheduled_at, selectedOverduePatrol.timezone)}
          </p>

          <p>
            <strong>Status:</strong>{" "}
            {patrolStatusLabel(selectedOverduePatrol.status)}
          </p>

          <p>
            <strong>Assigned Guard:</strong>{" "}
{selectedOverduePatrol.assigned_guard || "No logged-in guard found"}
          </p>

          <p>
            <strong>Current Shift:</strong>{" "}
{selectedOverduePatrol.shift_label || "24/7 Coverage"}
          </p>

          <p>
            <strong>Minutes Late:</strong>{" "}
            {selectedOverduePatrol.delay_minutes ?? (selectedOverduePatrol.scheduled_at
              ? Math.max(
                  0,
                  Math.floor(
                    (Date.now() -
                      new Date(selectedOverduePatrol.scheduled_at).getTime()) /
                      60000
                  )
                )
              : "-")}
          </p>

          <p>
            <strong>Site:</strong>{" "}
            {selectedOverduePatrol.site_name || "-"}
          </p>
        </div>
      </div>
    </div>
  </div>
)}

{missedHistoryModalOpen && selectedMissedHistorySite && (
  <div className="report-modal-overlay missed-history-overlay">
    <div className="report-modal missed-history-modal" ref={missedHistoryDialogRef}
      role="dialog" aria-modal="true" aria-labelledby="missed-history-title">
      <div className="report-modal-header">
        <h2 id="missed-history-title">
          Missed Patrol History | {selectedMissedHistorySite.site_code} |{" "}
          {selectedMissedHistorySite.site_name}
        </h2>

        <button
          ref={missedHistoryCloseRef}
          type="button"
          aria-label="Close Missed Patrol History"
          onClick={() => {
            setMissedHistoryModalOpen(false);
            setSelectedMissedHistorySite(null);
            setMissedHistory([]);
          }}
        >
          ✕
        </button>
      </div>

      <div className="missed-history-body" tabIndex={0} role="region" aria-label="Missed Patrol History contents">
        <p style={{ color: "#9ca3af" }}>
          {selectedMissedHistorySite.site_location}
        </p>

        <div className="analytics-table-card">
  <h3 style={{ marginBottom: "18px" }}>History Filters</h3>

  <div className="missed-history-filters">
    <div>
      <label htmlFor="missed-history-from" style={{ display: "block", marginBottom: "8px" }}>
        From Date
      </label>
      <input
        id="missed-history-from"
        type="date"
        value={missedHistoryFrom}
        onChange={(e) => setMissedHistoryFrom(e.target.value)}
        style={{ width: "100%" }}
      />
    </div>

    <div>
      <label htmlFor="missed-history-to" style={{ display: "block", marginBottom: "8px" }}>
        To Date
      </label>
      <input
        id="missed-history-to"
        type="date"
        value={missedHistoryTo}
        onChange={(e) => setMissedHistoryTo(e.target.value)}
        style={{ width: "100%" }}
      />
    </div>

    <div>
      <label htmlFor="missed-history-point" style={{ display: "block", marginBottom: "8px" }}>
        Patrol Point
      </label>
      <select
        id="missed-history-point"
        value={missedHistoryPointId}
        onChange={(e) => setMissedHistoryPointId(e.target.value)}
        style={{ width: "100%" }}
      >
        <option value="">All Points</option>
        {historyPointOptions(selectedMissedHistorySite).map((patrol) => (
            <option key={patrol.point_id} value={patrol.point_id}>
              {patrol.point_name}
            </option>
          ))}
      </select>
    </div>

    <div>
      <label htmlFor="missed-history-type" style={{ display: "block", marginBottom: "8px" }}>
        Patrol Type
      </label>
      <select
        id="missed-history-type"
        value={missedHistoryType}
        onChange={(e) => setMissedHistoryType(e.target.value)}
        style={{ width: "100%" }}
      >
        <option value="all">All Patrols</option>
        <option value="recurring">Routine Patrols</option>
        <option value="manual">Extra Patrols</option>
        <option value="random">Random Patrols</option>
      </select>
    </div>
  </div>

  <div className="missed-history-actions">
    <button
      type="button"
      onClick={() =>
        loadMissedHistory({
          siteId: selectedMissedHistorySite.site_id,
          from: missedHistoryFrom,
          to: missedHistoryTo,
          pointId: missedHistoryPointId,
          type: missedHistoryType,
        })
      }
      style={{
        padding: "9px 18px",
        borderRadius: "999px",
        background: "rgba(96,165,250,0.16)",
        border: "1px solid rgba(96,165,250,0.45)",
        color: "#bfdbfe",
        fontSize: "13px",
        fontWeight: 800,
        cursor: "pointer",
      }}
    >
      View Results
    </button>

    <button
      type="button"
      onClick={openMissedReportPreview}
      style={{
        padding: "9px 18px",
        borderRadius: "999px",
        background: "rgba(34,197,94,0.16)",
        border: "1px solid rgba(34,197,94,0.45)",
        color: "#bbf7d0",
        fontSize: "13px",
        fontWeight: 800,
        cursor: "pointer",
      }}
    >
      Print Report
    </button>
  </div>
</div>

        <div className="analytics-table-card" style={{ marginTop: "18px" }}>
          <h3>Missed Patrol Results</h3>

          {missedHistoryLoading ? (
            <p style={{ color: "#9ca3af" }}>
              Loading missed patrol history...
            </p>
          ) : missedHistory.length ? (
            <div className="missed-history-results">
              {missedHistory.map((entry) => (
                <div
                  key={entry.id}
                  className="missed-history-result"
                  style={{
                    padding: "12px",
                    borderRadius: "14px",
                    background: "rgba(255,255,255,0.04)",
                    border: "1px solid rgba(239,68,68,0.22)",
                  }}
                >
                  <div>
                    <strong>{entry.point_name || "Patrol Point"}</strong>

                    <div
                      style={{
                        marginTop: "4px",
                        color: "#9ca3af",
                        fontSize: "13px",
                      }}
                    >
                      {patrolDateTime(entry.scheduled_at_utc || entry.scheduled_at_display, entry.timezone)}
                    </div>
                  </div>

                  <div
  style={{
    color: "#9ca3af",
    fontSize: "13px",
  }}
>
  <div>Guard: {entry.guard_name || "-"}</div>
  <div>Shift: {entry.shift_label || "-"}</div>
  {entry.guard_session_id && (
    <div>Session: #{entry.guard_session_id}</div>
  )}
  <div>
    Type:{" "}
    {patrolTypeLabel(entry.schedule_type)}
  </div>
</div>

                  <span
                    style={{
                      color: "#ef4444",
                      fontSize: "12px",
                      fontWeight: 800,
                      textAlign: "right",
                    }}
                  >
                    ● Missed
                    {entry.missed_reason === "shift_end" && " · Shift ended"}
                    {entry.corrected && (
                      <button type="button" className="patrol-corrected-badge missed-history-details-trigger"
                        aria-label={`View corrected patrol details for ${entry.point_name || "Patrol Point"}`}
                        onClick={(event) => openHistoryDetails(entry, event.currentTarget)}>
                        CORRECTED
                      </button>
                    )}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p style={{ color: "#9ca3af" }}>
              Select filters and press View Results.
            </p>
          )}
        </div>
      </div>
    </div>
  </div>
)}

{completedHistoryModalOpen && selectedCompletedHistorySite && (
  <div className="report-modal-overlay">
    <div
  className="report-modal"
  style={{
    maxHeight: "90vh",
    overflowY: "auto",
  }}
>
      <div className="report-modal-header">
        <h2>
          Completed Patrol History | {selectedCompletedHistorySite.site_code} |{" "}
          {selectedCompletedHistorySite.site_name}
        </h2>

        <button
          type="button"
          onClick={() => {
            setCompletedHistoryModalOpen(false);
            setSelectedCompletedHistorySite(null);
            setCompletedHistory([]);
          }}
        >
          ✕
        </button>
      </div>

      <div style={{ padding: "24px" }}>
        <p style={{ color: "#9ca3af" }}>
          {selectedCompletedHistorySite.site_location}
        </p>

        <div className="analytics-table-card">
          <h3 style={{ marginBottom: "18px" }}>History Filters</h3>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(5, minmax(150px, 1fr))",
              gap: "18px",
              alignItems: "end",
            }}
          >
            <div>
              <label style={{ display: "block", marginBottom: "8px" }}>
                From Date
              </label>
              <input
                type="date"
                value={completedHistoryFrom}
                onChange={(e) => setCompletedHistoryFrom(e.target.value)}
                style={{ width: "100%" }}
              />
            </div>

            <div>
              <label style={{ display: "block", marginBottom: "8px" }}>
                To Date
              </label>
              <input
                type="date"
                value={completedHistoryTo}
                onChange={(e) => setCompletedHistoryTo(e.target.value)}
                style={{ width: "100%" }}
              />
            </div>

            <div>
              <label style={{ display: "block", marginBottom: "8px" }}>
                Patrol Point
              </label>
              <select
                value={completedHistoryPointId}
                onChange={(e) => setCompletedHistoryPointId(e.target.value)}
                style={{ width: "100%" }}
              >
                <option value="">All Points</option>
                {historyPointOptions(selectedCompletedHistorySite).map((patrol) => (
                    <option key={patrol.point_id} value={patrol.point_id}>
                      {patrol.point_name}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label style={{ display: "block", marginBottom: "8px" }}>
                Patrol Type
              </label>
              <select
                value={completedHistoryType}
                onChange={(e) => setCompletedHistoryType(e.target.value)}
                style={{ width: "100%" }}
              >
                <option value="all">All Patrols</option>
                <option value="recurring">Routine Patrols</option>
                <option value="manual">Extra Patrols</option>
                <option value="random">Random Patrols</option>
              </select>
            </div>

            <div>
              <label style={{ display: "block", marginBottom: "8px" }}>
                Completion Status
              </label>
              <select
                value={completedHistoryStatus}
                onChange={(e) => setCompletedHistoryStatus(e.target.value)}
                style={{ width: "100%" }}
              >
                <option value="all">All Completed</option>
                <option value="completed">Completed</option>
                <option value="completed_late">Completed Late</option>
              </select>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "center",
              gap: "12px",
              marginTop: "22px",
            }}
          >
            <button
              type="button"
              onClick={() =>
                loadCompletedHistory({
                  siteId: selectedCompletedHistorySite.site_id,
                  from: completedHistoryFrom,
                  to: completedHistoryTo,
                  pointId: completedHistoryPointId,
                  type: completedHistoryType,
                  status: completedHistoryStatus,
                })
              }
              style={{
                padding: "9px 18px",
                borderRadius: "999px",
                background: "rgba(96,165,250,0.16)",
                border: "1px solid rgba(96,165,250,0.45)",
                color: "#bfdbfe",
                fontSize: "13px",
                fontWeight: 800,
                cursor: "pointer",
              }}
            >
              View Results
            </button>

            <button
              type="button"
              onClick={openCompletedReportPreview}
              style={{
                padding: "9px 18px",
                borderRadius: "999px",
                background: "rgba(34,197,94,0.10)",
                border: "1px solid rgba(34,197,94,0.25)",
                color: "#86efac",
                fontSize: "13px",
                fontWeight: 800,
                opacity: 1,
cursor: "pointer",
              }}
            >
              Print Report
            </button>
          </div>
        </div>

        <div className="analytics-table-card" style={{ marginTop: "18px" }}>
          <h3>Completed Patrol Results</h3>

          {completedHistoryLoading ? (
            <p style={{ color: "#9ca3af" }}>
              Loading completed patrol history...
            </p>
          ) : completedHistory.length ? (
            <div
              style={{
                display: "grid",
                gap: "10px",
                marginTop: "14px",
                maxHeight: "420px",
                overflowY: "auto",
                paddingRight: "6px",
              }}
            >
              {completedHistory.map((entry) => (
                <div
                  key={entry.id}
                  style={{
                    padding: "14px",
                    borderRadius: "14px",
                    background: "rgba(255,255,255,0.04)",
                    border: "1px solid rgba(34,197,94,0.22)",
                  }}
                >
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1.1fr 1.1fr 1fr",
                      gap: "12px",
                      alignItems: "start",
                    }}
                  >
                    <div>
                      <strong>{entry.point_name || "Patrol Point"}</strong>

                      <div
                        style={{
                          marginTop: "6px",
                          color: "#9ca3af",
                          fontSize: "13px",
                        }}
                      >
                        Site: {entry.site_name || "-"}
                      </div>

                      <div
                        style={{
                          marginTop: "4px",
                          color: "#9ca3af",
                          fontSize: "13px",
                        }}
                      >
                        Guard: {entry.guard_name || "-"}
                      </div>
                    </div>

                    <div
                      style={{
                        color: "#e5e7eb",
                        fontSize: "13px",
                      }}
                    >
                      <div>
                        Completed:{" "}
                        {patrolDateTime(entry.completed_at_utc || entry.patrol_time, entry.timezone)}
                      </div>

                      {entry.scheduled_at_utc && <div style={{ marginTop: "4px" }}>
                        Scheduled: {patrolDateTime(entry.scheduled_at_utc, entry.timezone)}
                      </div>}

                      <div style={{ marginTop: "4px" }}>
                        Delay:{" "}
                        {entry.delay_minutes !== null &&
                        entry.delay_minutes !== undefined
                          ? `${entry.delay_minutes} minutes`
                          : "-"}
                      </div>

                      <div style={{ marginTop: "4px" }}>
                        Shift: {entry.shift_label || "-"}
                      </div>

                      <div style={{ marginTop: "4px" }}>
                        Type:{" "}
                        {patrolTypeLabel(entry.schedule_type)}
                      </div>
                    </div>

                    <div
                      style={{
                        textAlign: "right",
                        fontSize: "13px",
                      }}
                    >
                      <div
                        style={{
                          color:
                            entry.display_status === "completed_late"
                              ? "#facc15"
                              : "#22c55e",
                          fontWeight: 800,
                        }}
                      >
                        ● {patrolStatusLabel(entry.display_status)}
                      </div>

                      {entry.corrected && (
                        <button
                          type="button"
                          className="patrol-corrected-button"
                          onClick={(event) => openHistoryDetails(entry, event.currentTarget)}
                        >
                          CORRECTED · View amendment
                        </button>
                      )}

                      <div
                        style={{
                          marginTop: "8px",
                          color: "#9ca3af",
                        }}
                      >
                        GPS Accuracy:{" "}
                        {entry.accuracy
                          ? `${Number(entry.accuracy).toFixed(2)} m`
                          : "-"}
                      </div>

                      <div
                        style={{
                          marginTop: "4px",
                          color: "#9ca3af",
                        }}
                      >
                        Lat: {entry.latitude || "-"}
                      </div>

                      <div
                        style={{
                          marginTop: "4px",
                          color: "#9ca3af",
                        }}
                      >
                        Lon: {entry.longitude || "-"}
                      </div>

                      {entry.latitude && entry.longitude && (
                        <div style={{ marginTop: "10px" }}>
                          <a
                            href={`https://maps.google.com/?q=${entry.latitude},${entry.longitude}`}
                            target="_blank"
                            rel="noreferrer"
                            className="action-button"
                          >
                            View Location
                          </a>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p style={{ color: "#9ca3af" }}>
              No completed patrols found for the selected filters.
            </p>
          )}
        </div>
      </div>
    </div>
  </div>
)}

{missedReportPreviewOpen && missedReportPreviewUrl && (
    <dialog className="report-modal missed-report-preview" ref={missedReportDialogRef}
      aria-labelledby="missed-report-preview-title"
      onKeyDown={(event) => keepPatrolDialogTabInside(event, event.currentTarget)}
      onCancel={(event) => { event.preventDefault(); closeMissedReportPreview(); }}>
      <div className="report-modal-header">
        <h2 id="missed-report-preview-title">Missed Patrol History Report Preview</h2>

        <button
          type="button"
          aria-label="Close Missed Patrol History Report Preview"
          onClick={closeMissedReportPreview}
        >
          ✕
        </button>
      </div>

      <div className="missed-report-preview-body">
        <iframe
          src={missedReportPreviewUrl}
          title="Missed Patrol History Report Preview"
          style={{
            width: "100%",
            border: "1px solid rgba(255,255,255,0.12)",
            borderRadius: "12px",
            background: "#fff",
          }}
        />
        <div
  style={{
    display: "flex",
    justifyContent: "flex-end",
    gap: "12px",
    marginTop: "16px",
  }}
>
  <button
    type="button"
    onClick={downloadMissedReport}
  >
    Download / Print Report
  </button>
</div>
      </div>
    </dialog>
)}

{completedReportPreviewOpen && (
  <div className="modal-overlay">
    <div
      className="analytics-table-card"
      style={{
        width: "95%",
        maxWidth: "1400px",
        height: "90vh",
        position: "relative",
      }}
    >
      <button
        onClick={() => {
  if (completedReportPreviewUrl) {
    URL.revokeObjectURL(
      completedReportPreviewUrl
    );
  }

  setCompletedReportPreviewOpen(false);
  setCompletedReportPreviewUrl("");
}}

        style={{
          position: "absolute",
          top: "16px",
          right: "16px",
          background: "transparent",
          border: "none",
          color: "#fff",
          fontSize: "28px",
          cursor: "pointer",
        }}
      >
        ×
      </button>

      <h2
        style={{
          marginBottom: "16px",
          textAlign: "center",
        }}
      >
        Completed Patrol Report Preview
      </h2>

      <iframe
        src={completedReportPreviewUrl}
        title="Completed Patrol Report"
        style={{
          width: "100%",
          height: "calc(100% - 70px)",
          border: "none",
          borderRadius: "12px",
          background: "#fff",
        }}
      />
      <div
  style={{
    display: "flex",
    justifyContent: "flex-end",
    gap: "12px",
    marginTop: "16px",
  }}
>
  <button
    type="button"
    onClick={downloadCompletedReport}
  >
    Download / Print Report
  </button>
</div>
    </div>
  </div>
)}

{selectedNextPatrol && (
  <div className="report-modal-overlay">
    <div className="report-modal">
      <div className="report-modal-header">
        <h2>
          Next Patrol | {selectedNextPatrol.site_code} |{" "}
          {selectedNextPatrol.site_name}
        </h2>

        <button
          type="button"
          onClick={() => setSelectedNextPatrol(null)}
        >
          ✕
        </button>
      </div>

      <div style={{ padding: "24px" }}>
        <p style={{ color: "#9ca3af" }}>
          {selectedNextPatrol.site_location}
        </p>

        <div className="analytics-table-card">
          <h3>Scheduled Patrol Details</h3>

          <p>
            <strong>Checkpoint:</strong>{" "}
            {selectedNextPatrol.next_patrol_point || "-"}
          </p>

          <p>
            <strong>Type:</strong>{" "}
            {patrolTypeLabel(selectedNextPatrol.next_patrol_type)}
          </p>

          <p>
            <strong>Scheduled:</strong>{" "}
            {patrolDateTime(selectedNextPatrol.next_patrol, selectedNextPatrol.timezone)}
          </p>

          <p>
            <strong>Status:</strong>{" "}
            {patrolStatusLabel(selectedNextPatrol.patrol_status)}
          </p>
        </div>
      </div>
    </div>
  </div>
)}

{selectedLastPatrol && (
  <div className="report-modal-overlay">
    <div className="report-modal last-patrol-modal" role="dialog" aria-labelledby="last-patrol-modal-title">
      <div className="report-modal-header">
        <h2 id="last-patrol-modal-title">
          Last Patrol | {selectedLastPatrol.site_code} |{" "}
          {selectedLastPatrol.site_name}
        </h2>

        <button
          type="button"
          aria-label="Close last patrol"
          onClick={() => setSelectedLastPatrol(null)}
        >
          ✕
        </button>
      </div>

      <div className="last-patrol-modal-content" tabIndex={0} role="region" aria-label="Last Patrol details">
        <p style={{ color: "#9ca3af" }}>
          {selectedLastPatrol.site_location}
        </p>

        <div className="analytics-table-card">
          <h3>Completed Patrol Details</h3>

          {scanLocationEnabled && <p>
            <strong>Scan Location:</strong>{" "}
            <span className="last-patrol-scan-location" role="status">
              {currentScanLocation?.kind && <strong>{currentScanLocation.kind === "address" ? "Address" : "Area"}</strong>}
              {currentScanLocation?.kind && " · "}
              {currentScanLocation?.label || "Location unavailable"}
            </span>
            {currentScanLocation?.kind && <small className="last-patrol-geocode-attributions">
              Powered by <a className="last-patrol-geocode-credit" href="https://www.geoapify.com/"
                target="_blank" rel="noreferrer">Geoapify</a>
              {currentScanLocation.source && <>
                {" · "}
                {currentScanLocation.source.url
                  ? <a className="last-patrol-geocode-credit" href={currentScanLocation.source.url}
                    target="_blank" rel="noreferrer">{currentScanLocation.source.label}</a>
                  : currentScanLocation.source.label}
              </>}
            </small>}
          </p>}

          {selectedLastPatrol.last_patrol_type && <p>
            <strong>Type:</strong>{" "}
            {patrolTypeLabel(selectedLastPatrol.last_patrol_type)}
          </p>}

          <p>
            <strong>Checkpoint:</strong>{" "}
            {selectedLastPatrol.last_patrol_point || "-"}
          </p>

          <p>
            <strong>Guard:</strong>{" "}
            {selectedLastPatrol.last_patrol_guard || "-"}
          </p>

          <p>
            <strong>Completed:</strong>{" "}
            {patrolDateTime(selectedLastPatrol.last_patrol_utc || selectedLastPatrol.last_patrol, selectedLastPatrol.timezone)}
          </p>

          <p>
            <strong>GPS Accuracy:</strong>{" "}
            {selectedLastPatrol.last_patrol_accuracy
              ? `${selectedLastPatrol.last_patrol_accuracy}m`
              : "-"}
          </p>

          <p>
            <strong>Latitude:</strong>{" "}
            {recordedLatitude ?? "-"}
          </p>

          <p>
            <strong>Longitude:</strong>{" "}
            {recordedLongitude ?? "-"}
          </p>
          {recordedGpsUrl && (
            <a href={recordedGpsUrl} target="_blank" rel="noreferrer" className="last-patrol-gps-link">View Recorded GPS</a>
          )}
        </div>
      </div>
    </div>
  </div>
)}

{selectedHistoryPatrol && (
    <dialog className="report-modal patrol-history-details" ref={historyDetailsDialogRef}
      aria-labelledby="patrol-history-details-title"
      onKeyDown={(event) => keepPatrolDialogTabInside(event, event.currentTarget)}
      onCancel={(event) => { event.preventDefault(); setSelectedHistoryPatrol(null); }}>
      <div className="report-modal-header">
        <h2 id="patrol-history-details-title">Patrol History Details</h2>

        <button
          type="button"
          aria-label="Close Patrol History Details"
          onClick={() => setSelectedHistoryPatrol(null)}
        >
          ✕
        </button>
      </div>

      <div className="patrol-history-details-body" tabIndex={0} role="region" aria-label="Patrol History Details contents">
        <div className="analytics-table-card">
          <h3>Completed Patrol Details</h3>

          <p>
            <strong>Checkpoint:</strong>{" "}
            {selectedHistoryPatrol.point_name || "-"}
          </p>

          <p>
            <strong>Site:</strong>{" "}
            {selectedHistoryPatrol.site_name || "-"}
          </p>

          <p>
            <strong>Guard:</strong>{" "}
            {selectedHistoryPatrol.guard_name || "-"}
          </p>

          <p>
  <strong>Patrol Type:</strong>{" "}
  {patrolTypeLabel(selectedHistoryPatrol.schedule_type)}
</p>

          <p>
            <strong>Scheduled:</strong>{" "}
            {patrolDateTime(selectedHistoryPatrol.scheduled_at_utc ||
              selectedHistoryPatrol.scheduled_at_display || selectedHistoryPatrol.scheduled_at, selectedHistoryPatrol.timezone)}
          </p>
          {selectedHistoryPatrol.patrol_time && <p>
            <strong>Completed:</strong>{" "}
            {patrolDateTime(selectedHistoryPatrol.completed_at_utc || selectedHistoryPatrol.patrol_time,
              selectedHistoryPatrol.timezone)}
          </p>}

<p>
  <strong>Status:</strong>{" "}
  {patrolStatusLabel(selectedHistoryPatrol.original_operational_outcome?.toLowerCase() ||
    selectedHistoryPatrol.display_status || selectedHistoryPatrol.status)}
</p>

{selectedHistoryPatrol.corrected && (
  <div className="patrol-correction-evidence">
    <span className="patrol-corrected-badge">CORRECTED</span>
    <h4>Original Record</h4>
    <p>
      <strong>Original operational outcome:</strong>{" "}
      {selectedHistoryPatrol.original_operational_outcome}
    </p>
    <p>
      <strong>Final interpreted value:</strong>{" "}
      {selectedHistoryPatrol.final_interpreted_value}
    </p>
    <h4>Correction / Amendment History</h4>
    {selectedHistoryPatrol.corrections.map((correction) => (
      <div className="patrol-correction-entry" key={correction.id}>
        <strong>{correction.original_value} → {correction.corrected_value}</strong>
        <span>{correction.reason}</span>
        <small>
          {correction.corrected_by_name || "System Owner"} ·{" "}
          {new Date(correction.corrected_at).toLocaleString("el-GR")}
        </small>
      </div>
    ))}
  </div>
)}

<p>
  <strong>Delay:</strong>{" "}
  {selectedHistoryPatrol.delay_minutes !== null &&
  selectedHistoryPatrol.delay_minutes !== undefined
    ? `${selectedHistoryPatrol.delay_minutes} minutes`
    : "-"}
</p>

<p>
  <strong>Shift:</strong>{" "}
  {selectedHistoryPatrol.shift_label || "-"}
</p>

          <p>
            <strong>GPS Accuracy:</strong>{" "}
            {selectedHistoryPatrol.accuracy
  ? `${Number(selectedHistoryPatrol.accuracy).toFixed(2)} m`
  : "-"}
          </p>

          <p>
            <strong>Latitude:</strong>{" "}
            {selectedHistoryPatrol.latitude || "-"}
          </p>

          <p>
            <strong>Longitude:</strong>{" "}
            {selectedHistoryPatrol.longitude || "-"}
          </p>

          {selectedHistoryPatrol.latitude &&
            selectedHistoryPatrol.longitude && (
              <div style={{ marginTop: "20px" }}>
                <a
                  href={`https://maps.google.com/?q=${selectedHistoryPatrol.latitude},${selectedHistoryPatrol.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="action-button"
                >
                  View Location
                </a>
              </div>
            )}
        </div>
      </div>
    </dialog>
)}

{selectedQrSiteDetails && (
  <div className="report-modal-overlay qr-site-modal-overlay">
    <div className="report-modal qr-site-modal">
      <div className="report-modal-header">
        <h2>
          QR Codes | {selectedQrSiteDetails.site.site_code} |{" "}
          {selectedQrSiteDetails.site.site_name}
        </h2>

        <button
          type="button"
          onClick={() => setSelectedQrSiteDetails(null)}
        >
          ✕
        </button>
      </div>

      <div className="qr-site-modal-content">
        <p style={{ color: "#9ca3af" }}>
          {selectedQrSiteDetails.site.site_location} ·{" "}
          {selectedQrSiteDetails.site.site_status}
        </p>

        <h3>Checkpoint QR Codes</h3>

        <div className="qr-site-point-list">
          {selectedQrSiteDetails.points.map((point, index) => (
            <div key={point.id} className="analytics-table-card">
              <h4>
                PT-{String(index + 1).padStart(3, "0")} | {point.point_name}
              </h4>

              <div
                style={{
                  display: "flex",
                  gap: "10px",
                  justifyContent: "center",
                }}
              >
                <span className="site-status normal">
                  {point.qr_generated ? "QR GENERATED" : "QR PENDING"}
                </span>

                <span
                  className={
                    point.active ? "site-status normal" : "site-status inactive"
                  }
                >
                  {point.active ? "ACTIVE" : "INACTIVE"}
                </span>
              </div>

              {canManagePatrols && point.qr_generated && <div
                className="qr-site-actions"
                style={{
                  display: "flex",
                  gap: "10px",
                  justifyContent: "center",
                  marginTop: "16px",
                }}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openQrModal(point.id);
                  }}
                >
                  View QR
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    downloadQr(point.id);
                  }}
                >
                  Download QR
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    printQrCard(point.id);
                  }}
                >
                  Print QR
                </button>
              </div>}
            </div>
          ))}
        </div>
      </div>
    </div>
  </div>
)}

{selectedQr && (
  <div className="report-modal-overlay">
    <div className="report-modal">
      <div className="report-modal-header">
        <h2>QR Code | {selectedQr.point_name}</h2>

        <button
          type="button"
          onClick={() => {
            setSelectedQr(null);
            setQrImageUrl("");
          }}
        >
          ✕
        </button>
      </div>

      <div style={{ padding: "24px", textAlign: "center" }}>
        {qrImageUrl && (
          <img
            src={qrImageUrl}
            alt={`QR Code for ${selectedQr.point_name}`}
            style={{
              width: "320px",
              height: "320px",
              background: "#ffffff",
              padding: "12px",
              borderRadius: "12px",
            }}
          />
        )}

        <h3 style={{ marginTop: "20px" }}>{selectedQr.point_name}</h3>

        <p style={{ color: "#9ca3af", wordBreak: "break-all" }}>
          {selectedQr.qr_payload}
        </p>

        <p style={{ color: "#9ca3af", wordBreak: "break-all" }}>
          Token: {selectedQr.qr_token}
        </p>
      </div>
    </div>
  </div>
)}

    </div>
  );
}

export default Patrols;
