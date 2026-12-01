import { useState } from 'react';
import SettingsDialog from './SettingsDialog';
import { notificationChangeDetails } from '../utils/notificationHistory';
import { tenantPushEvidence, settingValue, statusTone } from '../utils/operationalSettings';

const Badge = ({ value }) => <strong className="operational-setting-status" data-tone={statusTone(value)}>{value}</strong>;
const Row = ({ label, value }) => <div className="settings-item"><span>{label}</span><Badge value={value} /></div>;
const when = value => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('el-GR') : 'Unknown';

export default function OperationalSettings({ section, session, configState, canReadTelemetry }) {
  const companyId = Number(session?.user?.effective_company_id || session?.user?.company_id);
  const [details, setDetails] = useState(false);
  const data = configState.data;
  const unavailable = configState.loading ? 'Loading' : 'Unavailable';
  const telemetry = session?.operationalStatus;
  const push = tenantPushEvidence(telemetry, companyId, canReadTelemetry);
  const rules = data?.incident_rules;
  const ai = data?.ai;
  const implementation = value => value === true ? 'Implemented' : value === false ? 'Not implemented' : unavailable;
  const trace = (id, value) => {
    const detail = notificationChangeDetails(data?.notification_history, id, value);
    return <div className="notification-change-metadata" data-parameter-id={id}><span>Last changed: <time>{detail.lastChanged}</time></span><span>Changed by: {detail.changedBy}</span></div>;
  };
  const notificationRows = (withHistory = false) => <>
    <h4>Operations Dashboard</h4>
    <Row label="In-App Alerts" value={implementation(data?.notifications?.dashboard?.in_app?.implemented)} />
    {withHistory && trace("dashboard.in_app_alerts", data?.notifications?.dashboard?.in_app?.implemented)}
    <Row label="Desktop Notifications" value={implementation(data?.notifications?.dashboard?.desktop?.implemented)} />
    {withHistory && trace("dashboard.desktop_notifications", data?.notifications?.dashboard?.desktop?.implemented)}
    <Row label="Sound Alerts" value={implementation(data?.notifications?.dashboard?.sound?.implemented)} />
    {withHistory && trace("dashboard.sound_alerts", data?.notifications?.dashboard?.sound?.implemented)}
    <h4>Guard Web App</h4>
    <Row label="Push Notifications" value={push.status} />
    <Row label="Patrol Reminders" value={implementation(data?.notifications?.guard?.patrol_reminders?.implemented)} />
    {withHistory && trace("guard.patrol_reminders", data?.notifications?.guard?.patrol_reminders?.implemented)}
  </>;
  if (section === 'notifications') return <div className="settings-card settings-operational-card" data-section="notifications">
    <div className="settings-section-heading"><h3>Notifications</h3><button type="button" className="secondary-button" aria-label="View notification details" onClick={() => setDetails(true)}>View Details</button></div>
    {notificationRows()}
    {details && <SettingsDialog title="Notification Details" onClose={() => setDetails(false)}>
      {notificationRows(true)}
      <p className="settings-muted-text">Implemented describes available code, not current permission, configuration or confirmed delivery. Dashboard in-app panels use authenticated polling and follow permissions.</p>
      <p className="settings-muted-text" data-history-verification={data?.notification_history?.verification?.status || 'unknown'}>History verification: {data?.notification_history?.verification?.status === 'current' ? 'Checkpoint retrieved' : data?.notification_history?.verification?.status === 'pending' ? 'Checking latest checkpoint; last confirmed changes retained' : 'Latest checkpoint unavailable; last confirmed changes retained'}. This does not change the last confirmed change date.</p>
      <p className="settings-muted-text">Change times use Europe/Athens. Missing historical evidence remains Unknown. Commit authors and status publishers are not assumed to be change actors.</p>
      <h4>Guard Push Evidence</h4>
      <Row label="VAPID Configuration" value={push.configured} />
      <Row label="Tenant Push Status" value={push.status} />
      <Row label="Active subscriptions" value={settingValue(push.activeSubscriptions)} />
      <Row label="Subscribed guards" value={settingValue(push.subscribedGuards)} />
      <Row label="Last subscription activity" value={when(push.lastSubscriptionSeen)} />
      <Row label="Last provider submission success" value={when(push.lastSuccess)} />
      <Row label="Last failure" value={when(push.lastFailure)} />
      <Row label="Patrol reminder before schedule" value={settingValue(data?.notifications?.guard?.patrol_reminders?.reminder_minutes_before, ' minutes')} />
      {trace("guard.patrol_reminder_minutes", data?.notifications?.guard?.patrol_reminders?.reminder_minutes_before)}
      <Row label="Patrol scan opens before schedule" value={settingValue(data?.notifications?.guard?.patrol_reminders?.scan_open_minutes_before, ' minutes')} />
      {trace("guard.patrol_scan_open_minutes", data?.notifications?.guard?.patrol_reminders?.scan_open_minutes_before)}
      <p className="settings-muted-text">Provider acceptance is not confirmed receipt on a device. Missing tenant telemetry remains Unknown or Unavailable. This view does not subscribe devices or send notifications.</p>
    </SettingsDialog>}
  </div>;
  if (section === 'rules') return <div className="settings-card settings-operational-card" data-section="rules">
    <h3>Incident Rules</h3>
    <Row label="Active → In Progress" value={rules ? settingValue(rules.activeToInProgressMinutes, ' minutes') : unavailable} />
    <Row label="Resolved Timeline Visibility" value={rules ? settingValue(rules.resolvedTimelineVisibilityHours, ' hours') : unavailable} />
    <Row label="Default Panic Priority" value={rules?.defaultPanicPriority || unavailable} />
    <Row label="Rules Management" value={rules?.management === 'protected_read_only' ? 'Protected / Read-only' : unavailable} />
    <p className="settings-muted-text">Site Monitoring applies the transition when it runs after the interval. Timeline visibility does not delete history or resolve incidents.</p>
  </div>;
  return <div className="settings-card settings-operational-card" data-section="ai">
    <h3>AI Configuration</h3>
    <Row label="AI Provider" value={ai?.provider || unavailable} />
    <Row label="API Configuration" value={ai ? (ai.api_configured === true ? 'Configured' : ai.api_configured === false ? 'Not configured' : 'Unknown') : unavailable} />
    <Row label="Model" value={ai?.model || unavailable} />
    <Row label="AI Intake" value={ai?.intake === 'limited' ? 'Limited' : unavailable} />
    <Row label="Auto Summary" value={ai?.auto_summary === 'not_integrated' ? 'Not integrated' : unavailable} />
    <Row label="Operational Status" value="Unknown" />
    <p className="settings-muted-text">Configuration is not proof of operation. Existing intake permits only a generic event; no questionnaire answers, identities or SOPs. No AI status probe is performed.</p>
  </div>;
}
