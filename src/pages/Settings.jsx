import {currentSites} from '../utils/siteLifecycle';
import SettingsWorkspace from '../components/SettingsWorkspace';
import SettingsIllustration from '../components/SettingsIllustration';
import { useEffect, useState, useRef } from "react";
import { useOperationalConfig } from "../hooks/useOperationalConfig";
import OperationalSettings from "../components/OperationalSettings";
import SystemIntegrationStatus from "../components/SystemIntegrationStatus";
import SettingsOverlay from "../components/SettingsOverlay";
import SettingsDialog from "../components/SettingsDialog";
import SiteIncidentQuestionnaire from "../components/SiteIncidentQuestionnaire";
import "./Settings.css";
import { API_BASE_URL } from "../config/api";
import { getAlertCapabilities } from "../utils/alertPermissions";
import {
  getDashboardAuthHeaders,
  getDashboardSessionToken,
  hasDashboardPermission,
  readDashboardSession,
} from "../utils/dashboardAuth";
import { getTenantOperationHistory } from "../utils/systemStatus";

const SITE_FILTERS = [
  ["current", "All Current"],
  ["active", "Active"],
  ["inactive", "Inactive"],
  ["archived", "Archived"],
];

const toDateInputValue = (date) => {
  const localDate = new Date(
    date.getTime() - date.getTimezoneOffset() * 60000
  );
  return localDate.toISOString().slice(0, 10);
};

const formatDispatchStatus = (status) =>
  String(status || "unknown")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

const pendingDeliveryStatuses = new Set([
  "submitted", "accepted", "buffered", "started", "ringing", "answered", "unknown",
]);

const generateGuardTemporaryPassword = () => {
  const groups = [
    "abcdefghijkmnopqrstuvwxyz",
    "ABCDEFGHJKLMNPQRSTUVWXYZ",
    "23456789",
    "!@#$%*-_+",
  ];
  const all = groups.join("");
  const randomIndex = (length) => {
    const values = new Uint32Array(1);
    const unbiasedLimit = Math.floor(0x100000000 / length) * length;
    do crypto.getRandomValues(values);
    while (values[0] >= unbiasedLimit);
    return values[0] % length;
  };
  const characters = groups.map((group) => group[randomIndex(group.length)]);
  while (characters.length < 16) characters.push(all[randomIndex(all.length)]);
  for (let index = characters.length - 1; index > 0; index -= 1) {
    const swapIndex = randomIndex(index + 1);
    [characters[index], characters[swapIndex]] = [characters[swapIndex], characters[index]];
  }
  return characters.join("");
};

const guardPasswordStatusLabel = (status) => ({
  active: "Password active",
  temporary_pending: "Temporary password pending",
  temporary_expired: "Temporary password expired",
}[status] || "Password status unknown");

function SettingsContent({ permissions = null, workspaceUser }) {
  const storedCurrentUser = readDashboardSession();

const isSystemOwner =
  !storedCurrentUser?.user?.tenant_context_active &&
  (storedCurrentUser?.user?.role === "system_owner" ||
  storedCurrentUser?.user?.role_code === "system_owner");
const hasPermission = (permission) =>
  hasDashboardPermission(
    { ...storedCurrentUser?.user, permissions: permissions || storedCurrentUser?.user?.permissions },
    permission
  );
const canManageRoles = isSystemOwner && hasPermission("roles.manage");
const canViewRoles = hasPermission("roles.view") && !storedCurrentUser?.user?.tenant_context_active;
const { canViewAlerts, canManageAlerts } = getAlertCapabilities(hasPermission);
  const getAuthHeaders = () => getDashboardAuthHeaders();
  const getSessionToken = () => getDashboardSessionToken(readDashboardSession());

  const [systemStatus, setSystemStatus] = useState(null);
  const operationalConfigState = useOperationalConfig(storedCurrentUser);
  const [alertConfig, setAlertConfig] = useState(null);
  const [recipients, setRecipients] = useState([]);
  const [showRecipientsModal, setShowRecipientsModal] = useState(false);
  const [sites, setSites] = useState([]);
  const [siteReadStatus, setSiteReadStatus] = useState("loading");
  const [siteFilter, setSiteFilter] = useState("current");
  const [siteSearch, setSiteSearch] = useState("");
  const operationalSites = currentSites(sites);
const [restoringSiteId, setRestoringSiteId] = useState(null);
const archivedSitesDialogRef = useRef(null);
const archivedSites = sites.filter(
  (site) => site.status === "archived"
);
const siteCounts = {
  current: operationalSites.length,
  active: operationalSites.filter(site => site.status === "active").length,
  inactive: operationalSites.filter(site => site.status === "inactive").length,
  archived: archivedSites.length,
};
const siteQuery = siteSearch.trim().toLocaleLowerCase();
const visibleSites = (siteFilter === "archived" ? archivedSites : operationalSites)
  .filter(site => siteFilter === "current" || site.status === siteFilter)
  .filter(site => [site.name, site.site_code, site.location].some(value =>
    String(value ?? "").toLocaleLowerCase().includes(siteQuery)
  ));
const [guards, setGuards] = useState([]);
const [guardSearch, setGuardSearch] = useState("");
const [userSearch, setUserSearch] = useState("");
const [showNewGuardModal, setShowNewGuardModal] = useState(false);
const [showIntegrationsModal, setShowIntegrationsModal] = useState(false);

const [users, setUsers] = useState([]);
const [dashboardRoles, setDashboardRoles] = useState([]);
const [rolePermissions, setRolePermissions] = useState([]);
const [roleManagementError, setRoleManagementError] = useState("");
const [editingRole, setEditingRole] = useState(null);
const [showRoleModal, setShowRoleModal] = useState(false);
const [loadingUsers, setLoadingUsers] = useState(false);
const [usersError, setUsersError] = useState("");
const [selectedUser, setSelectedUser] = useState(null);
const [isEditingUser, setIsEditingUser] = useState(false);
const [editingUser, setEditingUser] = useState(null);
const [showResetPasswordConfirm, setShowResetPasswordConfirm] = useState(false);
const [showTemporaryPasswordModal, setShowTemporaryPasswordModal] = useState(false);
const [temporaryPassword, setTemporaryPassword] = useState("");
const [isResettingPassword, setIsResettingPassword] = useState(false);
const [passwordCopied, setPasswordCopied] = useState(false);
const [showNewUserModal, setShowNewUserModal] = useState(false);
const [isCreatingUser, setIsCreatingUser] = useState(false);
const [newUserError, setNewUserError] = useState("");
const [
  temporaryAccessList,
  setTemporaryAccessList,
] = useState([]);

const [
  showTemporaryAccessModal,
  setShowTemporaryAccessModal,
] = useState(false);

const [
  temporaryAccessResult,
  setTemporaryAccessResult,
] = useState(null);

const [
  temporaryAccessError,
  setTemporaryAccessError,
] = useState("");

const [
  isCreatingTemporaryAccess,
  setIsCreatingTemporaryAccess,
] = useState(false);

const [
  revokingTemporaryAccessId,
  setRevokingTemporaryAccessId,
] = useState(null);

const [
  temporaryAccessCopied,
  setTemporaryAccessCopied,
] = useState(false);

const [
  temporaryAccessFieldCopied,
  setTemporaryAccessFieldCopied,
] = useState("");

const [
  temporaryAccessForm,
  setTemporaryAccessForm,
] = useState({
  label: "External Preview",
  site_id: "1",
  duration_hours: "48",
  dashboard_username:
    "preview.dashboard",
  guard_username: "preview.guard",
});

const [patrolCorrectionForm, setPatrolCorrectionForm] = useState(() => ({
  site_id: "",
  from: toDateInputValue(new Date()),
  to: toDateInputValue(new Date()),
  occurrence_key: "",
  corrected_value: "COMPLETED",
  reason: "",
}));
const [patrolCorrectionOccurrences, setPatrolCorrectionOccurrences] = useState([]);
const [patrolCorrectionLoading, setPatrolCorrectionLoading] = useState(false);
const [patrolCorrectionSaving, setPatrolCorrectionSaving] = useState(false);
const [patrolCorrectionMessage, setPatrolCorrectionMessage] = useState("");

const selectedCorrectionOccurrence = patrolCorrectionOccurrences.find(
  (occurrence) => occurrence.occurrence_key === patrolCorrectionForm.occurrence_key
) || null;

const [newUser, setNewUser] = useState({
  full_name: "",
  username: "",
  email: "",
  secondary_email: "",
  phone: "",
  mobile_phone: "",
  backup_phone: "",
  role: "viewer",
  status: "active",
});
const [loadingSelectedUser, setLoadingSelectedUser] = useState(false);
const [selectedUserError, setSelectedUserError] = useState("");
const [editingSite, setEditingSite] = useState(null);
const [profileSite, setProfileSite] = useState(null);
const [patrolSite, setPatrolSite] = useState(null);
const [activePatrolTab, setActivePatrolTab] = useState("points");
const [patrolScheduleScope, setPatrolScheduleScope] = useState("24_7");
const [patrolIntervalHours, setPatrolIntervalHours] = useState("1");
const [patrolStartTime, setPatrolStartTime] = useState("13:00");
const [patrolReminderMinutes, setPatrolReminderMinutes] = useState("5");
const [patrolScheduleSaveStatus, setPatrolScheduleSaveStatus] = useState("");
const [activeRecurringSchedule, setActiveRecurringSchedule] = useState(null);
const [manualPatrolDate, setManualPatrolDate] = useState("");
const [manualPatrolTime, setManualPatrolTime] = useState("");
const [manualPatrolSaveStatus, setManualPatrolSaveStatus] = useState("");
const [manualPatrolHistory, setManualPatrolHistory] = useState([]);
const [patrolPoints, setPatrolPoints] = useState([]);
const [randomPatrolConfig, setRandomPatrolConfig] = useState([]);
const [randomPatrolHistory, setRandomPatrolHistory] = useState([]);
const [randomSelectedPointIds, setRandomSelectedPointIds] = useState([]);
const [randomPatrolsPerDay, setRandomPatrolsPerDay] = useState("1");
const [randomPatrolEnabled, setRandomPatrolEnabled] = useState(true);
const [randomPatrolSaveStatus, setRandomPatrolSaveStatus] = useState("");

const [newPatrolPoint, setNewPatrolPoint] = useState({
  point_name: "",
  point_description: "",
});
const [profileGuard, setProfileGuard] = useState(null);
const [expandedSiteId, setExpandedSiteId] = useState(null);
const [guardProfileSaveStatus, setGuardProfileSaveStatus] = useState("");
const [sopFile, setSopFile] = useState(null);
const [isUploadingSop, setIsUploadingSop] = useState(false);
const [document1File, setDocument1File] = useState(null);
const [document2File, setDocument2File] = useState(null);

const [isUploadingDocument1, setIsUploadingDocument1] = useState(false);
const [isUploadingDocument2, setIsUploadingDocument2] = useState(false);

const [newSite, setNewSite] = useState({
  name: "",
  location: "",
  required_shifts: "",
});

const [newGuard, setNewGuard] = useState({
  full_name: "",
  username: "",
  phone: "",
  password: "",
  site_id: "",
});
const [showNewGuardPassword, setShowNewGuardPassword] = useState(false);
const [guardCredentialResult, setGuardCredentialResult] = useState(null);
useEffect(() => {
  if (guardCredentialResult) setShowNewGuardModal(false);
}, [guardCredentialResult]);
const [guardPasswordCopied, setGuardPasswordCopied] = useState(false);
const [guardActionError, setGuardActionError] = useState("");
const [resettingGuardId, setResettingGuardId] = useState(null);

const [newRecipient, setNewRecipient] = useState({
full_name:"",
phone:"",
sms_enabled:true,
voice_enabled:true,
});
  const [isTestingAlert, setIsTestingAlert] = useState(false);
  const [testAlertResult, setTestAlertResult] = useState(null);
  const [testAlertError, setTestAlertError] = useState("");
  const [testAlertPhase, setTestAlertPhase] = useState("");
  const [testAlertHistory, setTestAlertHistory] = useState([]);
  const [testAlertHistoryPage, setTestAlertHistoryPage] = useState(1);
  const [testAlertHistoryPagination, setTestAlertHistoryPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    total_pages: 1,
  });
  const [testAlertHistoryLoading, setTestAlertHistoryLoading] = useState(false);
  const [testAlertHistoryError, setTestAlertHistoryError] = useState("");
  const [expandedTestAlertId, setExpandedTestAlertId] = useState(null);
  const [showTestAlertHistoryModal, setShowTestAlertHistoryModal] = useState(false);
  const loadAlertConfiguration = async () => {
  if (!canViewAlerts) return null;
  try {
    const sessionToken = getSessionToken();
    if (!sessionToken) return;

    const response = await fetch(
      `${API_BASE_URL}/settings/alert-configuration`,
      { headers: { Authorization: `Bearer ${sessionToken}` } }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Failed to load alert configuration");
    }

    setAlertConfig(data);
    return data;
  } catch (err) {
    console.error("Alert configuration error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
    return null;
  }
};

const loadTestAlertHistory = async (page = 1) => {
  if (!canViewAlerts) return;
  setTestAlertHistoryLoading(true);
  setTestAlertHistoryError("");

  try {
    const sessionToken = getSessionToken();
    if (!sessionToken) throw new Error("Authentication required");

    const response = await fetch(
      `${API_BASE_URL}/settings/test-alert-history?page=${page}&limit=10`,
      { headers: { Authorization: `Bearer ${sessionToken}` } }
    );
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Failed to load test alert history");
    }

    setTestAlertHistory(data.items || []);
    setTestAlertHistoryPagination(data.pagination || {
      page,
      limit: 10,
      total: 0,
      total_pages: 1,
    });
    setTestAlertHistoryPage(page);
    setExpandedTestAlertId(null);
  } catch (err) {
    console.error("Test alert history error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
    setTestAlertHistoryError(err.message || "Failed to load test alert history");
  } finally {
    setTestAlertHistoryLoading(false);
  }
};

const loadTestAlertResult = async (testId) => {
  if (!canViewAlerts) throw new Error("Alert visibility permission required");
  const sessionToken = getSessionToken();
  if (!sessionToken) throw new Error("Authentication required");

  const response = await fetch(
    `${API_BASE_URL}/settings/test-alerts/${testId}`,
    { headers: { Authorization: `Bearer ${sessionToken}` } }
  );
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || "Failed to load test alert result");
  }

  return data.result;
};

const loadRecipients = async () => {
  if (!canViewAlerts) return;
  try {
    const storedUser = JSON.parse(
      localStorage.getItem("aegis-current-user") || "null"
    );

    const sessionToken =
      getDashboardSessionToken(storedUser);

    if (!sessionToken) {
      return;
    }

    const response = await fetch(
      `${API_BASE_URL}/settings/alert-recipients`,
      {
        headers: {
          Authorization: `Bearer ${sessionToken}`,
        },
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.message || "Unable to load alert recipients"
      );
    }

    setRecipients(data.recipients || []);
  } catch (err) {
    console.error("Recipients load error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
  }
};

const loadSites = async () => {
  if (!hasPermission("sites.view")) return;
  try {
    const storedUser = JSON.parse(
      localStorage.getItem("aegis-current-user") || "null"
    );

    const sessionToken =
      getDashboardSessionToken(storedUser);

    if (!sessionToken) {
      return;
    }

    const response = await fetch(
      `${API_BASE_URL}/settings/sites`,
      {
        headers: {
          Authorization: `Bearer ${sessionToken}`,
        },
      }
    );

    const data = await response.json();

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) setSites([]);
      throw new Error(
        data.message || "Unable to load sites"
      );
    }

    if (data.status !== "ok" || !Array.isArray(data.sites) || data.sites.some(site => !site || typeof site !== "object" || site.id == null)) {
      throw new Error("Invalid sites response");
    }
    setSites(data.sites);
    setSiteReadStatus("ready");
  } catch (err) {
    setSiteReadStatus("unavailable");
    console.error("Sites load error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
  }
};

const loadGuards = async () => {
  if (!hasPermission("guards.view")) return;
  try {
    const storedUser = JSON.parse(
      localStorage.getItem("aegis-current-user") || "null"
    );

    const sessionToken =
      getDashboardSessionToken(storedUser);

    const response = await fetch(`${API_BASE_URL}/settings/guards`, {
      headers: {
        Authorization: `Bearer ${sessionToken}`,
      },
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Failed to load guards");
    }

    setGuards(data.guards || []);
  } catch (err) {
    console.error("Guards load error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
  }
};

const loadUsers = async (showLoader = true) => {
  if (!hasPermission("users.view")) return;
  if (showLoader) {
    setLoadingUsers(true);
  }

  setUsersError("");

  try {
    const sessionToken = getSessionToken();

    if (!sessionToken) {
      throw new Error("Authentication required");
    }

    const response = await fetch(`${API_BASE_URL}/admin/users`, {
      headers: {
        Authorization: `Bearer ${sessionToken}`,
      },
    });

    const data = await response.json();

    console.log("Users API:");

    if (!response.ok) {
      throw new Error(data.message || "Users load failed");
    }

    setUsers(data.users || []);
  } catch (err) {
    console.error("Users load error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
    setUsersError(err.message || "Users load failed");
  } finally {
    if (showLoader) {
      setLoadingUsers(false);
    }
  }
};

const loadDashboardRoles = async () => {
  if (!hasPermission("users.view") && !hasPermission("roles.view")) return;
  try {
    const response = await fetch(`${API_BASE_URL}/admin/roles`, { headers: getAuthHeaders() });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Roles load failed");
    setDashboardRoles(data.roles || []);
  } catch (error) {
    setRoleManagementError(error.message || "Roles load failed");
  }
};

const loadRolePermissions = async () => {
  if (!hasPermission("roles.view")) return;
  try {
    const response = await fetch(`${API_BASE_URL}/admin/roles/permissions`, { headers: getAuthHeaders() });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Permissions load failed");
    setRolePermissions(data.permissions || []);
  } catch (error) {
    setRoleManagementError(error.message || "Permissions load failed");
  }
};

const openNewRole = () => {
  if (!canManageRoles) return;
  setEditingRole({ name: "", description: "", permissions: [], is_active: true });
  setShowRoleModal(true);
};

const saveDashboardRole = async () => {
  if (!canManageRoles || !editingRole?.name?.trim()) return;
  setRoleManagementError("");
  try {
    const isExisting = Boolean(editingRole.id);
    const response = await fetch(
      `${API_BASE_URL}/admin/roles${isExisting ? `/${editingRole.id}` : ""}`,
      { method: isExisting ? "PUT" : "POST", headers: { ...getAuthHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ name: editingRole.name, description: editingRole.description,
          permissions: editingRole.permissions, is_active: editingRole.is_active }) }
    );
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Role save failed");
    setShowRoleModal(false);
    setEditingRole(null);
    await loadDashboardRoles();
  } catch (error) {
    setRoleManagementError(error.message || "Role save failed");
  }
};

const cloneDashboardRole = async () => {
  if (!canManageRoles || !editingRole?.id) return;
  try {
    const response = await fetch(`${API_BASE_URL}/admin/roles/${editingRole.id}/clone`, {
      method: "POST", headers: { ...getAuthHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ name: `${editingRole.name} Copy` }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Role clone failed");
    setShowRoleModal(false);
    setEditingRole(null);
    await loadDashboardRoles();
  } catch (error) { setRoleManagementError(error.message || "Role clone failed"); }
};

const loadTemporaryAccess = async () => {
  if (!isSystemOwner) {
    return;
  }

  try {
    const response = await fetch(
      `${API_BASE_URL}/admin/temporary-access`,
      {
        headers: getAuthHeaders(),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.message ||
          "Unable to load temporary access"
      );
    }

    setTemporaryAccessList(
      data.temporary_access || []
    );
  } catch (err) {
    console.error("Temporary access load error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
  }
};

const loadPatrolCorrectionOccurrences = async () => {
  if (!patrolCorrectionForm.site_id) {
    setPatrolCorrectionMessage("Select a site.");
    return;
  }

  setPatrolCorrectionLoading(true);
  setPatrolCorrectionMessage("");

  try {
    const params = new URLSearchParams({
      site_id: patrolCorrectionForm.site_id,
      from: patrolCorrectionForm.from,
      to: patrolCorrectionForm.to,
    });
    const response = await fetch(
      `${API_BASE_URL}/admin/patrol-corrections/occurrences?${params.toString()}`,
      { headers: getAuthHeaders() }
    );
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Unable to load patrol occurrences");
    }

    setPatrolCorrectionOccurrences(data.occurrences || []);
    setPatrolCorrectionForm((current) => ({
      ...current,
      occurrence_key: "",
      reason: "",
    }));

    if (!(data.occurrences || []).length) {
      setPatrolCorrectionMessage("No patrol occurrences found for this period.");
    }
  } catch (err) {
    setPatrolCorrectionOccurrences([]);
    setPatrolCorrectionMessage(err.message || "Unable to load patrol occurrences");
  } finally {
    setPatrolCorrectionLoading(false);
  }
};

const createPatrolCorrection = async () => {
  if (!selectedCorrectionOccurrence) {
    setPatrolCorrectionMessage("Select a patrol occurrence.");
    return;
  }

  setPatrolCorrectionSaving(true);
  setPatrolCorrectionMessage("");

  try {
    const response = await fetch(`${API_BASE_URL}/admin/patrol-corrections`, {
      method: "POST",
      headers: {
        ...getAuthHeaders(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        occurrence_key: selectedCorrectionOccurrence.occurrence_key,
        field: "outcome",
        corrected_value: patrolCorrectionForm.corrected_value,
        reason: patrolCorrectionForm.reason,
      }),
    });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Unable to create patrol correction");
    }

    await loadPatrolCorrectionOccurrences();
    setPatrolCorrectionMessage("Correction recorded. The original record was not changed.");
  } catch (err) {
    setPatrolCorrectionMessage(err.message || "Unable to create patrol correction");
  } finally {
    setPatrolCorrectionSaving(false);
  }
};

const createTemporaryAccess = async () => {
  setTemporaryAccessError("");
  setTemporaryAccessResult(null);
  setTemporaryAccessCopied(false);
  setTemporaryAccessFieldCopied("");

  if (!temporaryAccessForm.site_id) {
    setTemporaryAccessError(
      "Select a site."
    );
    return;
  }

  setIsCreatingTemporaryAccess(true);

  try {
    const response = await fetch(
      `${API_BASE_URL}/admin/temporary-access`,
      {
        method: "POST",

        headers: {
          ...getAuthHeaders(),
          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          ...temporaryAccessForm,

          site_id: Number(
            temporaryAccessForm.site_id
          ),

          duration_hours: Number(
            temporaryAccessForm.duration_hours
          ),
        }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.message ||
          "Unable to create temporary access"
      );
    }

    setTemporaryAccessResult(data);

    await loadTemporaryAccess();
  } catch (err) {
    console.error("Temporary access creation error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});

    setTemporaryAccessError(
      err.message ||
        "Unable to create temporary access"
    );
  } finally {
    setIsCreatingTemporaryAccess(false);
  }
};

const copyTemporaryAccessCredentials =
  async () => {
    if (
      !temporaryAccessResult?.credentials
    ) {
      return;
    }

    const dashboard =
      temporaryAccessResult.credentials
        .dashboard;

    const webApp =
      temporaryAccessResult.credentials
        .web_app;

    const duration =
      temporaryAccessResult.duration_hours;

    const credentialsText = [
      "Aegis Link — Temporary read-only preview",
      "",
      "Dashboard",
      "https://dashboard.aegislink.noctuacore.ai/",
      `Username: ${dashboard.username}`,
      `Password: ${dashboard.password}`,
      "",
      "Guard Web App",
      "https://guard.aegislink.noctuacore.ai/",
      `Username: ${webApp.username}`,
      `Password: ${webApp.password}`,
      "",
      `Access duration: ${duration} hours for each account, starting from its own first successful login.`,
      "Each account must be activated within 14 days of issue.",
      "Read-only access. Operational actions are disabled.",
    ].join("\n");

    try {
      await navigator.clipboard.writeText(
        credentialsText
      );

      setTemporaryAccessCopied(true);
    } catch (err) {
      console.error("Temporary credentials copy error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});

      setTemporaryAccessError(
        "Unable to copy credentials."
      );
    }
  };

const copyTemporaryAccessValue = async (
  value,
  fieldKey
) => {
  if (!value) {
    return;
  }

  try {
    await navigator.clipboard.writeText(value);
    setTemporaryAccessFieldCopied(fieldKey);

    setTimeout(() => {
      setTemporaryAccessFieldCopied(
        (currentField) =>
          currentField === fieldKey
            ? ""
            : currentField
      );
    }, 2000);
  } catch (err) {
    console.error("Temporary credential value copy error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});

    setTemporaryAccessError(
      "Unable to copy credential."
    );
  }
};

  const revokeTemporaryAccess = async (
  groupId
) => {
  const confirmed = window.confirm(
    "Revoke both temporary accounts immediately?"
  );

  if (!confirmed) {
    return;
  }

  setRevokingTemporaryAccessId(groupId);
  setTemporaryAccessError("");

  try {
    const response = await fetch(
      `${API_BASE_URL}/admin/temporary-access/${groupId}/revoke`,
      {
        method: "POST",
        headers: getAuthHeaders(),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.message ||
          "Unable to revoke temporary access"
      );
    }

    setTemporaryAccessResult(null);

    await loadTemporaryAccess();
  } catch (err) {
    console.error("Temporary access revoke error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});

    setTemporaryAccessError(
      err.message ||
        "Unable to revoke temporary access"
    );
  } finally {
    setRevokingTemporaryAccessId(null);
  }
};

const loadUserDetails = async (
  userId,
  showLoader = true,
  resetEditMode = true
) => {
  if (showLoader) {
    setLoadingSelectedUser(true);
    setSelectedUserError("");
  }

  try {
    const sessionToken = getSessionToken();

    if (!sessionToken) {
      throw new Error("Authentication required");
    }

    const response = await fetch(
      `${API_BASE_URL}/admin/users/${userId}`,
      {
        headers: {
          Authorization: `Bearer ${sessionToken}`,
        },
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "User details load failed");
    }

    setSelectedUser(data.user);
    setEditingUser(data.user);

    if (resetEditMode) {
      setIsEditingUser(false);
    }
  } catch (err) {
    console.error("User details load error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});

    if (showLoader) {
      setSelectedUserError(
        err.message || "User details load failed"
      );
    }
  } finally {
    if (showLoader) {
      setLoadingSelectedUser(false);
    }
  }
};

const saveUserChanges = async () => {
  if (!editingUser?.id) return;

  try {
    const sessionToken = getSessionToken();

    if (!sessionToken) {
      throw new Error("Authentication required");
    }

    const response = await fetch(
      `${API_BASE_URL}/admin/users/${editingUser.id}`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({
          full_name: editingUser.full_name,
          username: editingUser.username,
          email: editingUser.email,
          secondary_email: editingUser.secondary_email,
          phone: editingUser.phone,
          mobile_phone: editingUser.mobile_phone,
          backup_phone: editingUser.backup_phone,
          role_id: editingUser.role_id,
          status: editingUser.status,
        }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "User update failed");
    }

    setSelectedUser(data.user);
    setEditingUser(data.user);
    setIsEditingUser(false);

    await loadUsers(false);
  } catch (err) {
    console.error("User update error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
    alert(err.message || "User update failed");
  }
};

const resetUserPassword = async () => {
  if (!selectedUser?.id) return;

  try {
    setIsResettingPassword(true);

    const sessionToken = getSessionToken();

    if (!sessionToken) {
      throw new Error("Authentication required");
    }

    const response = await fetch(
      `${API_BASE_URL}/admin/users/${selectedUser.id}/reset-password`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${sessionToken}`,
        },
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Password reset failed");
    }

    setShowResetPasswordConfirm(false);
    setTemporaryPassword(data.temporary_password);
    setSelectedUser(data.user);
    setEditingUser(data.user);

    await loadUsers(false);

    setShowTemporaryPasswordModal(true);
  } catch (err) {
    console.error("Password reset error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
    alert(err.message || "Password reset failed");
  } finally {
    setIsResettingPassword(false);
  }
};

const copyTemporaryPassword = async () => {
  if (!temporaryPassword) return;

  try {
    await navigator.clipboard.writeText(temporaryPassword);
    setPasswordCopied(true);

    setTimeout(() => {
      setPasswordCopied(false);
    }, 2000);
  } catch (err) {
    console.error("Password copy error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
  }
};

const createNewUser = async () => {
  const fullName = newUser.full_name.trim();
  const username = newUser.username.trim();

  if (!fullName || !username) {
    setNewUserError("Full name and username are required.");
    return;
  }

  try {
    setIsCreatingUser(true);
    setNewUserError("");
    setPasswordCopied(false);

    const sessionToken = getSessionToken();

    if (!sessionToken) {
      throw new Error("Authentication required");
    }

    const response = await fetch(`${API_BASE_URL}/admin/users`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${sessionToken}`,
      },
      body: JSON.stringify({
        full_name: fullName,
        username,
        email: newUser.email.trim(),
        secondary_email: newUser.secondary_email.trim(),
        phone: newUser.phone.trim(),
        mobile_phone: newUser.mobile_phone.trim(),
        backup_phone: newUser.backup_phone.trim(),
        role_id: newUser.role,
        status: newUser.status,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "User creation failed");
    }

    setShowNewUserModal(false);
    setTemporaryPassword(data.temporary_password);
    setSelectedUser(data.user);
    setEditingUser(data.user);
    setShowTemporaryPasswordModal(true);

    await loadUsers(false);
  } catch (err) {
    console.error("Create user error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
    setNewUserError(err.message || "User creation failed");
  } finally {
    setIsCreatingUser(false);
  }
};

const formatUserRole = (role) => {
  if (!role) return "-";

  return role
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
};

const formatUserStatus = (status) => {
  if (!status) return "-";

  return status.charAt(0).toUpperCase() + status.slice(1);
};

const formatUserDateTime = (value) => {
  if (!value) return "-";

  return new Date(value).toLocaleString("el-GR", {
    dateStyle: "short",
    timeStyle: "short",
  });
};

const loadPatrolPoints = async (siteId) => {
  try {
    const sessionToken = getSessionToken();

    if (!sessionToken) {
      throw new Error("Authentication required");
    }

    const response = await fetch(
      `${API_BASE_URL}/settings/sites/${siteId}/patrol-points`,
      {
        headers: {
          Authorization: `Bearer ${sessionToken}`,
        },
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.message || "Unable to load patrol points"
      );
    }

    setPatrolPoints(data.points || []);
  } catch (err) {
    console.error("Patrol points load error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
  }
};

const loadRandomPatrolConfig = async (siteId) => {
  if (!siteId) return;
  try {
    const sessionToken = getSessionToken();
    const [configResponse, historyResponse] = await Promise.all([
      fetch(`${API_BASE_URL}/settings/sites/${siteId}/random-patrol-config`, {
        headers: { Authorization: `Bearer ${sessionToken}` },
      }),
      fetch(`${API_BASE_URL}/settings/sites/${siteId}/random-patrol-config/history`, {
        headers: { Authorization: `Bearer ${sessionToken}` },
      }),
    ]);
    const configData = await configResponse.json();
    const historyData = await historyResponse.json();
    if (!configResponse.ok) throw new Error(configData.message || "Unable to load Random Patrol configuration");
    setRandomPatrolConfig(configData.points || []);
    setRandomPatrolHistory(historyResponse.ok ? historyData.history || [] : []);
  } catch (err) {
    console.error("Random Patrol configuration load error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
    setRandomPatrolSaveStatus(err.message || "Load failed");
  }
};

const saveRandomPatrolConfig = async () => {
  if (!patrolSite || randomSelectedPointIds.length === 0) {
    setRandomPatrolSaveStatus("Select at least one Patrol Point.");
    return;
  }
  setRandomPatrolSaveStatus("Saving...");
  try {
    const response = await fetch(
      `${API_BASE_URL}/settings/sites/${patrolSite.id}/random-patrol-config`,
      {
        method: "PUT",
        headers: { ...getAuthHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({
          point_ids: randomSelectedPointIds,
          enabled: randomPatrolEnabled,
          patrols_per_day: Number(randomPatrolsPerDay),
        }),
      }
    );
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Unable to save Random Patrol configuration");
    await loadRandomPatrolConfig(patrolSite.id);
    setRandomSelectedPointIds([]);
    const newlyGenerated = (data.generated_schedules || []).filter((item) => item.created);
    const generatedCount = newlyGenerated.reduce(
      (total, item) => total + Number(item.generated_count || 0),
      0
    );
    setRandomPatrolSaveStatus(
      newlyGenerated.length > 0
        ? `Saved and active today. Generated ${generatedCount} feasible Random Patrol${generatedCount === 1 ? "" : "s"} for the remaining day.`
        : randomPatrolEnabled
          ? "Saved. Today's existing schedule was not changed; the new value applies to the next full-day generation."
          : "Random Patrols disabled for the selected points."
    );
  } catch (err) {
    setRandomPatrolSaveStatus(err.message || "Save failed");
  }
};

const loadManualPatrolHistory = async (siteId) => {
  if (!siteId) return;

  try {
    const sessionToken = getSessionToken();

    if (!sessionToken) {
      throw new Error("Authentication required");
    }

    const response = await fetch(
      `${API_BASE_URL}/patrols/manual-history?site_id=${siteId}`,
      {
        headers: {
          Authorization: `Bearer ${sessionToken}`,
        },
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.message || "Failed to load manual patrol history"
      );
    }

    if (data.status === "ok") {
      setManualPatrolHistory(data.manual_history || []);
    }
  } catch (err) {
    console.error("Manual patrol history load error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
    setManualPatrolHistory([]);
  }
};

const addPatrolPoint = async () => {
  if (!patrolSite || !newPatrolPoint.point_name) return;

  try {
    const sessionToken = getSessionToken();

    if (!sessionToken) {
      throw new Error("Authentication required");
    }

    const response = await fetch(
      `${API_BASE_URL}/settings/sites/${patrolSite.id}/patrol-points`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify(newPatrolPoint),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.message || "Unable to add patrol point"
      );
    }

    setNewPatrolPoint({
      point_name: "",
      point_description: "",
    });

    await loadPatrolPoints(patrolSite.id);
  } catch (err) {
    console.error("Add patrol point error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
  }
};

const addRecipient = async () => {
  if (!canManageAlerts) return;
  try {
    const storedUser = JSON.parse(
      localStorage.getItem("aegis-current-user") || "null"
    );

    const sessionToken =
      getDashboardSessionToken(storedUser);

    if (!sessionToken) {
      return;
    }

    const response = await fetch(
      `${API_BASE_URL}/settings/alert-recipients`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify(newRecipient),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.message || "Unable to add alert recipient"
      );
    }

    setNewRecipient({
      full_name: "",
      phone: "",
      sms_enabled: true,
      voice_enabled: true,
    });

    await loadRecipients();
  } catch (err) {
    console.error("Add recipient error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
  }
};

const addSite = async () => {
  try {
    const storedUser = JSON.parse(
      localStorage.getItem("aegis-current-user") || "null"
    );

    const sessionToken =
      getDashboardSessionToken(storedUser);

    if (!sessionToken) {
      throw new Error("Authentication required");
    }

    const response = await fetch(
      `${API_BASE_URL}/settings/sites`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify(newSite),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.message || "Unable to create site"
      );
    }

    setNewSite({
      name: "",
      location: "",
      required_shifts: "",
    });

    await loadSites();

    alert("Site created successfully.");

  } catch (err) {
    console.error("Add site error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
    alert(err.message || "Unable to create site.");
  }
};

const updateSite = async () => {
  if (!editingSite) return;

  try {
    const storedUser = JSON.parse(
      localStorage.getItem("aegis-current-user") || "null"
    );

    const sessionToken =
      getDashboardSessionToken(storedUser);

    if (!sessionToken) {
      return;
    }

    const response = await fetch(
      `${API_BASE_URL}/settings/sites/${editingSite.id}`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify(editingSite),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.message || "Unable to update site"
      );
    }

    setEditingSite(null);
    await loadSites();
  } catch (err) {
    console.error("Update site error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
  }
};

const openPrivateSop = async (download = false) => {
  if (!profileSite?.id) return;
  try {
    const response = await fetch(`${API_BASE_URL}/settings/sites/${profileSite.id}/sop/file`, {
      headers: getAuthHeaders(),
      cache: "no-store",
    });
    if (!response.ok) throw new Error("Unable to open SOP");
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url;
    if (download) link.download = `site-${profileSite.id}-sop.pdf`;
    else link.target = "_blank";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    alert(error.message || "Unable to open SOP");
  }
};

const uploadSopFile = async () => {
  if (!profileSite || !sopFile) return;

  try {
    setIsUploadingSop(true);

    const storedUser = JSON.parse(
      localStorage.getItem("aegis-current-user") || "null"
    );

    const sessionToken =
      getDashboardSessionToken(storedUser);

    if (!sessionToken) {
      throw new Error("Authentication session is missing");
    }

    const formData = new FormData();
    formData.append("sop_file", sopFile);

    const response = await fetch(
      `${API_BASE_URL}/settings/sites/${profileSite.id}/sop/upload`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${sessionToken}`,
        },
        body: formData,
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.message || "SOP upload failed"
      );
    }

    setProfileSite({
      ...profileSite,
      sop_file_url: null,
      sop_storage_path: data.sop_available ? "available" : null,
      sop_updated_at: data.site?.sop_updated_at,
    });

    setSopFile(null);
    await loadSites();
    if (data.legacy_public_copy_pending) {
      alert("The private SOP is available, but an older public copy still requires removal.");
    }
  } catch (err) {
    console.error("SOP upload error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
    alert(err.message || "SOP upload failed");
  } finally {
    setIsUploadingSop(false);
  }
};

const uploadSiteDocument = async (slot, file) => {
  if (!profileSite || !file) return;

  try {
    if (slot === 1) {
      setIsUploadingDocument1(true);
    } else {
      setIsUploadingDocument2(true);
    }

    const storedUser = JSON.parse(
      localStorage.getItem("aegis-current-user") || "null"
    );

    const sessionToken =
      getDashboardSessionToken(storedUser);

    if (!sessionToken) {
      throw new Error("Authentication session is missing");
    }

    const formData = new FormData();
    formData.append("site_document", file);

    const response = await fetch(
      `${API_BASE_URL}/settings/sites/${profileSite.id}/documents/${slot}/upload`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${sessionToken}`,
        },
        body: formData,
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.message || "Upload failed"
      );
    }

    setProfileSite({
      ...profileSite,
      [`document_${slot}_url`]: data.document_url,
    });

    await loadSites();
  } catch (err) {
    console.error("Document upload error:", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
    alert(err.message || "Upload failed");
  } finally {
    setIsUploadingDocument1(false);
    setIsUploadingDocument2(false);
  }
};

const updateSiteProfile = async () => {
  if (!profileSite) return;

  try {
    const storedUser = JSON.parse(
      localStorage.getItem("aegis-current-user") || "null"
    );

    const sessionToken =
      getDashboardSessionToken(storedUser);

    if (!sessionToken) {
      return;
    }

    const response = await fetch(
      `${API_BASE_URL}/settings/sites/${profileSite.id}`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify(profileSite),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.message || "Unable to update site profile"
      );
    }

    setProfileSite(null);
    await loadSites();
  } catch (err) {
    console.error("Update site profile error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
  }
};

const saveGuardProfile = async () => {
  if (!profileGuard) return;

  setGuardProfileSaveStatus("Saving.");

  try {
    const storedUser = JSON.parse(
      localStorage.getItem("aegis-current-user") || "null"
    );

    const sessionToken =
      getDashboardSessionToken(storedUser);

    if (!sessionToken) {
      throw new Error("Authentication session is missing");
    }

    const response = await fetch(
      `${API_BASE_URL}/guards/${profileGuard.id}/profile`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({
          ...profileGuard,
          mobile_phone:
            profileGuard.mobile_phone || profileGuard.phone || "",
          phone:
            profileGuard.mobile_phone || profileGuard.phone || "",
        }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.message || "Failed to save guard profile"
      );
    }

    await loadGuards();

    setProfileGuard(data.guard);
    setGuardProfileSaveStatus("Saved");
  } catch (err) {
    console.error("Guard profile save error:", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});

    setGuardProfileSaveStatus("Save failed");
    alert(err.message);
  }
};

const addGuard = async () => {
  try {
    setGuardActionError("");
    const storedUser = JSON.parse(
      localStorage.getItem("aegis-current-user") || "null"
    );

    const sessionToken =
      getDashboardSessionToken(storedUser);

    const response = await fetch(`${API_BASE_URL}/settings/guards`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${sessionToken}`,
      },
      body: JSON.stringify({
        ...newGuard,
        site_id: newGuard.site_id === "trial" ? null : newGuard.site_id,
        assignment_status:
          newGuard.site_id === "trial" ? "trial" : "assigned",
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Failed to add guard");
    }

    setGuardCredentialResult({
      full_name: data.guard.full_name,
      username: data.guard.username,
      temporary_password: data.temporary_password,
      expires_at: data.temporary_password_expires_at,
    });
    setGuardPasswordCopied(false);

    setNewGuard({
      full_name: "",
      username: "",
      phone: "",
      password: "",
      site_id: "",
    });

    await loadGuards();
  } catch (err) {
    console.error("Add guard error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
    setGuardActionError(err.message || "Failed to add guard");
  }
};

const resetGuardPassword = async (guard) => {
  const confirmed = window.confirm(
    `Reset the password for ${guard.full_name}? Active guard sessions and push subscriptions will be revoked.`
  );
  if (!confirmed) return;

  try {
    setResettingGuardId(guard.id);
    setGuardActionError("");
    const response = await fetch(
      `${API_BASE_URL}/settings/guards/${guard.id}/reset-password`,
      { method: "POST", headers: getAuthHeaders() }
    );
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Failed to reset guard password");

    setGuardCredentialResult({
      full_name: data.guard.full_name,
      username: data.guard.username,
      temporary_password: data.temporary_password,
      expires_at: data.temporary_password_expires_at,
    });
    setGuardPasswordCopied(false);
    if (profileGuard?.id === guard.id) {
      setProfileGuard(null);
    }
    await loadGuards();
  } catch (error) {
    setGuardActionError(error.message || "Failed to reset guard password");
  } finally {
    setResettingGuardId(null);
  }
};

const copyGuardCredentials = async () => {
  if (!guardCredentialResult) return;
  await navigator.clipboard.writeText(
    `Username: ${guardCredentialResult.username}\nTemporary password: ${guardCredentialResult.temporary_password}`
  );
  setGuardPasswordCopied(true);
};

const downloadGuardCredentials = () => {
  if (!guardCredentialResult) return;

  const expiresAt = formatUserDateTime(guardCredentialResult.expires_at);
  const content = [
    "AEGIS LINK — GUARD TEMPORARY CREDENTIALS",
    "",
    `Guard: ${guardCredentialResult.full_name}`,
    `Username: ${guardCredentialResult.username}`,
    `Temporary password: ${guardCredentialResult.temporary_password}`,
    `Expires: ${expiresAt}`,
    "Guard Web App: https://guard.aegislink.noctuacore.ai/",
    "",
    "The guard must create a permanent password at first login.",
    "This file contains sensitive credentials. Store it securely and delete it after handover.",
  ].join("\r\n");

  const safeUsername = String(guardCredentialResult.username || "guard")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "guard";
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `Aegis-Link-Guard-Credentials-${safeUsername}.txt`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};


  useEffect(() => {
    

if (canViewAlerts) {
  loadAlertConfiguration();
  loadTestAlertHistory(1);
  loadRecipients();
}
loadSites();
loadGuards();
loadUsers();
loadDashboardRoles();
loadRolePermissions();
    async function loadSystemStatus() {
      try {
        const response = await fetch(`${API_BASE_URL}/system/status/tenant`, {
          headers: getAuthHeaders(),
          cache: "no-store",
        });
        const data = await response.json();

        setSystemStatus(data);
      } catch (err) {
        console.error("Settings system status error:", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});

        setSystemStatus({
          overall_status: "offline",
          services: {
            web_app: { status: "offline" },
            backend_api: { status: "offline" },
            sms_gateway: { status: "unknown" },
            voice_calls: { status: "unknown" },
            database: { status: "unknown" },
          },
        });
      }
    }

    if (hasPermission("system_status.tenant")) loadSystemStatus();

    const interval = setInterval(() => {
if (hasPermission("system_status.tenant")) loadSystemStatus();
if (canViewAlerts) {
  loadAlertConfiguration();
  loadRecipients();
}
loadSites();
loadGuards();
loadUsers(false);
loadDashboardRoles();
}, 5000);

    
    return () => clearInterval(interval);
  }, [canViewAlerts, permissions]);

  useEffect(() => {
  if (!isSystemOwner) {
    return undefined;
  }

  loadTemporaryAccess();

  const interval = setInterval(
    loadTemporaryAccess,
    30000
  );

  return () => {
    clearInterval(interval);
  };
}, [isSystemOwner]);

  useEffect(() => {
  if (!selectedUser?.id || isEditingUser) {
    return;
  }

  const selectedUserInterval = setInterval(() => {
    loadUserDetails(selectedUser.id, false, false);
  }, 5000);

  return () => clearInterval(selectedUserInterval);
}, [selectedUser?.id, isEditingUser]);

  const handleTestAlert = async () => {
  if (!canManageAlerts) return;
  setIsTestingAlert(true);
  setTestAlertPhase("sending");
  setTestAlertError("");
  setTestAlertResult(null);

  try {
    const storedUser = JSON.parse(
      localStorage.getItem("aegis-current-user") || "null"
    );

    const sessionToken =
      getDashboardSessionToken(storedUser);

    if (!sessionToken) {
      throw new Error("Authentication required");
    }

    const response = await fetch(`${API_BASE_URL}/alerts/test`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${sessionToken}`,
      },
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Test alert failed");
    }

    const testId = data.result?.test_id;
    if (!testId) {
      throw new Error("Test alert did not return a tracking ID");
    }

    setTestAlertResult(data.result);
    setTestAlertPhase("verifying");

    for (let attempt = 0; attempt < 15; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      const currentResult = await loadTestAlertResult(testId);
      if (!currentResult) continue;

      setTestAlertResult(currentResult);
      const notifications = [
        ...(currentResult.notifications?.sms || []),
        ...(currentResult.notifications?.voice || []),
      ];
      const hasPendingDelivery = notifications.some((notification) =>
        pendingDeliveryStatuses.has(String(notification.status || "unknown").toLowerCase())
      );
      if (!hasPendingDelivery) break;
    }

    await Promise.all([
      loadAlertConfiguration(),
      loadTestAlertHistory(1),
    ]);
  } catch (err) {
    console.error("Test alert error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
    setTestAlertError(err.message || "Test alert failed");
  } finally {
    setIsTestingAlert(false);
    setTestAlertPhase("");
  }
};

const createDefaultShiftRules = (requiredShifts = 1) => {
  const templates = {
    1: [
      { name: "Shift 1", start: "07:00", end: "19:00" },
    ],
    2: [
      { name: "Shift 1", start: "07:00", end: "19:00" },
      { name: "Shift 2", start: "19:00", end: "07:00" },
    ],
    3: [
      { name: "Shift 1", start: "07:00", end: "15:00" },
      { name: "Shift 2", start: "15:00", end: "23:00" },
      { name: "Shift 3", start: "23:00", end: "07:00" },
    ],
  };

  return {
    shifts: templates[requiredShifts] || Array.from(
      { length: requiredShifts },
      (_, index) => ({
        name: `Shift ${index + 1}`,
        start: "",
        end: "",
      })
    ),
  };
};

const printSiteProfile = (site) => {
  if (!site) return;

  const formatValue = (value) => value || "-";

  const shiftsHtml = site.shift_rules?.shifts?.length
    ? site.shift_rules.shifts
        .map(
          (shift) => `
            <tr>
              <td>${formatValue(shift.name)}</td>
              <td>${formatValue(shift.start)}</td>
              <td>${formatValue(shift.end)}</td>
            </tr>
          `
        )
        .join("")
    : `
      <tr>
        <td colspan="3">No shift rules configured</td>
      </tr>
    `;

  const printWindow = window.open("", "_blank");

  printWindow.document.write(`
    <html>
      <head>
        <title>Aegis Link Site Operational Profile</title>

        <style>
          body {
            font-family: Arial, sans-serif;
            color: #111;
            padding: 32px;
          }

          .report-header {
            display: flex;
            justify-content: space-between;
            border-bottom: 3px solid #111827;
            padding-bottom: 18px;
            margin-bottom: 28px;
          }

          .brand-title h1 {
            margin: 0;
            font-size: 28px;
            letter-spacing: 1px;
          }

          .brand-title p {
            margin: 4px 0 0;
            color: #555;
            font-size: 14px;
          }

          .report-meta {
            text-align: right;
            font-size: 13px;
            color: #444;
          }

          h2 {
            margin-top: 28px;
            border-bottom: 1px solid #ddd;
            padding-bottom: 8px;
            font-size: 18px;
          }

          .grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 10px 28px;
          }

          .item {
            border-bottom: 1px solid #eee;
            padding-bottom: 8px;
          }

          .label {
            display: block;
            font-size: 11px;
            text-transform: uppercase;
            color: #666;
            letter-spacing: .6px;
            margin-bottom: 3px;
          }

          .value {
            font-size: 15px;
            font-weight: 600;
          }

          table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 10px;
          }

          th, td {
            border-bottom: 1px solid #eee;
            padding: 9px 8px;
            text-align: left;
            font-size: 14px;
          }

          .notes {
            white-space: pre-line;
            line-height: 1.5;
          }

          .footer {
            margin-top: 36px;
            padding-top: 14px;
            border-top: 1px solid #ddd;
            font-size: 12px;
            color: #555;
            display: flex;
            justify-content: space-between;
          }
        </style>
      </head>

      <body>
        <div class="report-header">
          <div class="brand-title">
            <h1>AEGIS LINK</h1>
            <p>Security Operations Platform</p>
          </div>

          <div class="report-meta">
            <strong>Site Operational Profile</strong><br/>
            Site ID: ${formatValue(site.site_code)}<br/>
            Generated: ${new Date().toLocaleString("el-GR")}<br/>
            Generated By: elias_admin
          </div>
        </div>

        <h2>Site Information</h2>
        <div class="grid">
          <div class="item"><span class="label">Site Name</span><span class="value">${formatValue(site.name)}</span></div>
          <div class="item"><span class="label">Location</span><span class="value">${formatValue(site.location)}</span></div>
          <div class="item"><span class="label">Full Address</span><span class="value">${formatValue(site.full_address)}</span></div>
          <div class="item"><span class="label">Site Phone</span><span class="value">${formatValue(site.site_phone)}</span></div>
          <div class="item"><span class="label">Status</span><span class="value">${formatValue(site.status)}</span></div>
          <div class="item"><span class="label">Required Shifts</span><span class="value">${formatValue(site.required_shifts)}</span></div>
        </div>

        <h2>Coverage & Shift Rules</h2>
        <div class="grid">
          <div class="item"><span class="label">Coverage Type</span><span class="value">${formatValue(site.coverage_type)}</span></div>
          <div class="item"><span class="label">Schedule Mode</span><span class="value">${formatValue(site.shift_rules?.schedule_mode)}</span></div>
        </div>

        <table>
          <thead>
            <tr>
              <th>Shift</th>
              <th>Start</th>
              <th>End</th>
            </tr>
          </thead>
          <tbody>
            ${shiftsHtml}
          </tbody>
        </table>

        <h2>Contacts</h2>
        <div class="grid">
          <div class="item"><span class="label">Residence Contact</span><span class="value">${formatValue(site.residence_contact_name)}</span></div>
          <div class="item"><span class="label">Residence Phone</span><span class="value">${formatValue(site.residence_contact_phone)}</span></div>
          <div class="item"><span class="label">Supervisor Contact</span><span class="value">${formatValue(site.supervisor_contact_name)}</span></div>
          <div class="item"><span class="label">Supervisor Phone</span><span class="value">${formatValue(site.supervisor_contact_phone)}</span></div>
        </div>

        <h2>Operational Notes</h2>
        <p><strong>General Notes:</strong><br/><span class="notes">${formatValue(site.general_notes)}</span></p>
        <p><strong>Access Instructions:</strong><br/><span class="notes">${formatValue(site.access_instructions)}</span></p>
        <p><strong>Patrol Instructions:</strong><br/><span class="notes">${formatValue(site.patrol_instructions)}</span></p>
        <p><strong>Emergency Instructions:</strong><br/><span class="notes">${formatValue(site.emergency_instructions)}</span></p>
        <p><strong>Special Warnings:</strong><br/><span class="notes">${formatValue(site.special_warnings)}</span></p>

        <h2>SOP Documentation</h2>

<div class="grid">
  <div class="item">
    <span class="label">SOP Title</span>
    <span class="value">${formatValue(site.sop_title)}</span>
  </div>

  <div class="item">
    <span class="label">SOP Version</span>
    <span class="value">${formatValue(site.sop_version)}</span>
  </div>
</div>

<p>
  <strong>SOP Text:</strong><br/>
  <span class="notes">${formatValue(site.sop_text)}</span>
</p>

<p>
  <strong>SOP File URL:</strong><br/>
  <span class="notes">${site.sop_storage_path ? "Private file available" : "No private file uploaded"}</span>
</p>

        <div class="footer">
          <span>Aegis Link Security Operations Platform</span>
          <span>Generated Automatically</span>
        </div>
      </body>
    </html>
  `);

  printWindow.document.close();
  printWindow.focus();
  printWindow.print();
};

const printGuardProfile = (guard) => {
  if (!guard) return;

  const formatValue = (value) => value || "-";

  const assignedSite =
    sites.find((site) => String(site.id) === String(guard.site_id))?.name ||
    guard.site_name ||
    "Trial / Unassigned";

  const printWindow = window.open("", "_blank");

  printWindow.document.write(`
    <html>
      <head>
        <title>Aegis Link Guard Profile</title>

        <style>
          body {
            font-family: Arial, sans-serif;
            color: #111;
            padding: 32px;
          }

          .report-header {
            display: flex;
            justify-content: space-between;
            border-bottom: 3px solid #111827;
            padding-bottom: 18px;
            margin-bottom: 28px;
          }

          .brand-title h1 {
            margin: 0;
            font-size: 28px;
            letter-spacing: 1px;
          }

          .brand-title p {
            margin: 4px 0 0;
            color: #555;
            font-size: 14px;
          }

          .report-meta {
            text-align: right;
            font-size: 13px;
            color: #444;
          }

          h2 {
            margin-top: 28px;
            border-bottom: 1px solid #ddd;
            padding-bottom: 8px;
            font-size: 18px;
          }

          .grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 10px 28px;
          }

          .item {
            border-bottom: 1px solid #eee;
            padding-bottom: 8px;
          }

          .label {
            display: block;
            font-size: 11px;
            text-transform: uppercase;
            color: #666;
            letter-spacing: .6px;
            margin-bottom: 3px;
          }

          .value {
            font-size: 15px;
            font-weight: 600;
          }

          .notes {
            white-space: pre-line;
            line-height: 1.5;
          }

          .footer {
            margin-top: 36px;
            padding-top: 14px;
            border-top: 1px solid #ddd;
            font-size: 12px;
            color: #555;
            display: flex;
            justify-content: space-between;
          }
        </style>
      </head>

      <body>
        <div class="report-header">
          <div class="brand-title">
            <h1>AEGIS LINK</h1>
            <p>Security Operations Platform</p>
          </div>

          <div class="report-meta">
            <strong>Guard Operational Profile</strong><br/>
            Guard ID: GUARD-${String(guard.id).padStart(3, "0")}<br/>
            Generated: ${new Date().toLocaleString("el-GR")}<br/>
            Generated By: elias_admin
          </div>
        </div>

        <h2>Basic Information</h2>

        <div class="grid">
          <div class="item"><span class="label">Full Name</span><span class="value">${formatValue(guard.full_name)}</span></div>
          <div class="item"><span class="label">Username</span><span class="value">${formatValue(guard.username)}</span></div>
          <div class="item"><span class="label">Mobile Phone</span><span class="value">${formatValue(guard.mobile_phone || guard.phone)}</span></div>
          <div class="item"><span class="label">Landline Phone</span><span class="value">${formatValue(guard.landline_phone)}</span></div>
          <div class="item"><span class="label">Tax ID / ΑΦΜ</span><span class="value">${formatValue(guard.tax_id)}</span></div>
          <div class="item"><span class="label">Home Address</span><span class="value">${formatValue(guard.home_address)}</span></div>
        </div>

        <h2>Assignment</h2>

        <div class="grid">
          <div class="item"><span class="label">Assigned Site</span><span class="value">${formatValue(assignedSite)}</span></div>
          <div class="item"><span class="label">Assignment Status</span><span class="value">${formatValue(guard.assignment_status)}</span></div>
          <div class="item"><span class="label">Employment Status</span><span class="value">${formatValue(guard.employment_status)}</span></div>
          <div class="item"><span class="label">Operational Status</span><span class="value">${guard.active ? "Active" : "Inactive"}</span></div>
        </div>

        <h2>Training & Experience</h2>

        <div class="grid">
          <div class="item"><span class="label">Education Level</span><span class="value">${formatValue(guard.education_level)}</span></div>
          <div class="item"><span class="label">Foreign Languages</span><span class="value">${formatValue(guard.foreign_languages)}</span></div>
          <div class="item"><span class="label">Security Experience</span><span class="value">${formatValue(guard.security_experience_range)}</span></div>
        </div>

        <h2>Guard Notes</h2>

        <p>
          <span class="notes">${formatValue(guard.guard_notes)}</span>
        </p>

        <div class="footer">
          <span>Aegis Link Security Operations Platform</span>
          <span>Generated Automatically</span>
        </div>
      </body>
    </html>
  `);

  printWindow.document.close();
  printWindow.focus();
  printWindow.print();
};

const formatGreekDateTime = (value) => {
  if (!value) return "-";

  return new Date(value).toLocaleString("el-GR", {
    timeZone: "Europe/Athens",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
};

const smsTenantHistory = getTenantOperationHistory(systemStatus, "sms_gateway");
const voiceTenantHistory = getTenantOperationHistory(systemStatus, "voice_calls");

const saveRecurringPatrolSchedule = async () => {
  if (!patrolSite) return;

  setPatrolScheduleSaveStatus("Saving...");

  try {
    const sessionToken = getSessionToken();

    if (!sessionToken) {
      throw new Error("Authentication required");
    }

    const response = await fetch(
      `${API_BASE_URL}/settings/sites/${patrolSite.id}/patrol-schedules/recurring`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({
          interval_hours: Number(patrolIntervalHours),
          start_time: patrolStartTime,
          reminder_minutes_before: Number(patrolReminderMinutes),
          schedule_scope: patrolScheduleScope,
        }),
      }
    );

    const data = await response.json();

    if (!response.ok || data.status !== "ok") {
      throw new Error(
        data.message || "Failed to save patrol schedule"
      );
    }

    await loadPatrolPoints(patrolSite.id);
    await loadActiveRecurringSchedule(patrolSite.id);

    setPatrolScheduleSaveStatus("Saved");
  } catch (err) {
    console.error("Save recurring patrol schedule error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
    setPatrolScheduleSaveStatus("Save failed");
    alert(err.message || "Failed to save patrol schedule");
  }
};

const loadActiveRecurringSchedule = async (siteId) => {
  if (!siteId) return;

  try {
    const sessionToken = getSessionToken();

    if (!sessionToken) {
      throw new Error("Authentication required");
    }

    const response = await fetch(
      `${API_BASE_URL}/settings/sites/${siteId}/patrol-schedules`,
      {
        headers: {
          Authorization: `Bearer ${sessionToken}`,
        },
      }
    );

    const data = await response.json();

    if (!response.ok || data.status !== "ok") {
      throw new Error(
        data.message || "Failed to load patrol schedules"
      );
    }

    const activeRecurring = (data.schedules || []).find(
      (schedule) =>
        schedule.schedule_type === "recurring" &&
        schedule.active === true
    );

    setActiveRecurringSchedule(activeRecurring || null);
  } catch (err) {
    console.error("Load active recurring schedule error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
    setActiveRecurringSchedule(null);
  }
};

const addManualPatrolSchedule = async () => {
  if (!patrolSite) return;

  if (!manualPatrolDate || !manualPatrolTime) {
    alert("Please select date and time.");
    return;
  }

  setManualPatrolSaveStatus("Saving...");

  try {
    const sessionToken = getSessionToken();

    if (!sessionToken) {
      throw new Error("Authentication required");
    }

    const response = await fetch(
      `${API_BASE_URL}/settings/sites/${patrolSite.id}/patrol-schedules/manual`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({
          scheduled_date: manualPatrolDate,
          scheduled_time: manualPatrolTime,
          reminder_minutes_before: Number(patrolReminderMinutes),
        }),
      }
    );

    const data = await response.json();

    if (!response.ok || data.status !== "ok") {
      throw new Error(
        data.message || "Failed to add manual patrol."
      );
    }

    setManualPatrolDate("");
    setManualPatrolTime("");
    setManualPatrolSaveStatus("Saved");

    await loadPatrolPoints(patrolSite.id);
    await loadManualPatrolHistory(patrolSite.id);
  } catch (err) {
    console.error("Add manual patrol error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
    setManualPatrolSaveStatus("Save failed");
    alert(err.message || "Failed to add manual patrol.");
  }
};

const cancelManualPatrol = async (item) => {
  if (!item?.id || !patrolSite) return;

  const confirmed = window.confirm(
    "Cancel this manual patrol? The record will remain in history."
  );

  if (!confirmed) return;

  try {
    const sessionToken = getSessionToken();

    if (!sessionToken) {
      throw new Error("Authentication required");
    }

    const response = await fetch(
      `${API_BASE_URL}/patrols/manual/${item.id}/cancel`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({
          cancel_reason:
            "Cancelled from Settings manual patrol history",
        }),
      }
    );

    const data = await response.json();

    if (!response.ok || data.status !== "ok") {
      throw new Error(
        data.message || "Failed to cancel manual patrol."
      );
    }

    await loadManualPatrolHistory(patrolSite.id);
  } catch (err) {
    console.error("Cancel manual patrol error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
    alert(err.message || "Failed to cancel manual patrol.");
  }
};

  const renderArchivedSites = records => (
  <div className="archived-sites-list">
    {records.length === 0 && (
      <p className="archived-sites-empty">
        {siteReadStatus === "ready" ? "No archived sites match this view." : siteReadStatus === "loading" ? "Loading sites…" : "Sites unavailable."}
      </p>
    )}

    {records.map((site) => (
      <div key={site.id} className="archived-site-row">
        <div className="archived-site-info">

          <div className="archived-site-title">
            {site.site_code} | {site.name}
          </div>

          <div className="archived-site-location">
            {site.location}
          </div>

          <span className="archived-site-status">
            Archived
          </span>

        </div>

        {hasPermission("sites.manage") && (
          <button
            type="button"
            className="archived-restore-button"
            disabled={restoringSiteId !== null}
            onClick={async () => {
              const confirmed = window.confirm(
                `Restore ${site.site_code} | ${site.name}? The site will remain inactive until you activate it.`
              );

              if (!confirmed) return;

              setRestoringSiteId(site.id);

              try {
                const sessionToken = getSessionToken();

                if (!sessionToken) {
                  throw new Error("Authentication required");
                }

                const response = await fetch(
                  `${API_BASE_URL}/settings/sites/${site.id}/restore`,
                  {
                    method: "PUT",
                    headers: {
                      Authorization: `Bearer ${sessionToken}`,
                    },
                  }
                );

                const data = await response.json();

                if (!response.ok) {
                  throw new Error(
                    data.message || "Unable to restore site"
                  );
                }

                if (
                  data.status !== "ok" ||
                  data.site?.id !== site.id ||
                  data.site.status !== "inactive"
                ) {
                  throw new Error(
                    "Restore status could not be confirmed. Refresh before trying again."
                  );
                }

                setSites((current) =>
                  current.map((item) =>
                    item.id === site.id
                      ? { ...item, ...data.site }
                      : item
                  )
                );

                setExpandedSiteId(null);
                await loadSites();

                alert(
                  "Site restored successfully as Inactive. Review its configuration before activation."
                );
              } catch (err) {
                console.error("Site restore failed", {
                  code: "RESTORE_FAILED",
                });

                alert(
                  err.message || "Unable to restore site."
                );
              } finally {
                setRestoringSiteId(null);
              }
            }}
          >
            {restoringSiteId === site.id
              ? "Restoring..."
              : "Restore Site"}
          </button>
        )}
      </div>
    ))}
  </div>
);

  return (
    <>
      <SettingsWorkspace workspaceUser={workspaceUser} panels={{
        owner: isSystemOwner && <>
          {isSystemOwner && (
  <section className="temporary-access-panel">
    <div className="temporary-access-heading">
      <div>
        <span className="temporary-access-eyebrow">
          System Owner
        </span>

        <h2>Temporary Preview Access</h2>

        <p>
          Create a linked Dashboard and Guard Web App account.
          Each 48-hour timer starts on that surface's first
          successful login. Unused credentials auto-expire
          after 14 days.
        </p>
      </div>

      <span className="temporary-access-security-badge">
        Read only
      </span>
    </div>

    <div className="temporary-access-form-grid">
      <label className="settings-field">
        <span>Viewer label</span>

        <input
          value={temporaryAccessForm.label}
          onChange={(event) =>
            setTemporaryAccessForm({
              ...temporaryAccessForm,
              label: event.target.value,
            })
          }
          placeholder="External Preview"
        />
      </label>

      <label className="settings-field">
        <span>Guard site</span>

        <select
          value={temporaryAccessForm.site_id}
          onChange={(event) =>
            setTemporaryAccessForm({
              ...temporaryAccessForm,
              site_id: event.target.value,
            })
          }
        >
          <option value="">
            Select site
          </option>

          {operationalSites.map((site) => (
            <option
              key={site.id}
              value={site.id}
            >
              {site.name}
            </option>
          ))}
        </select>
      </label>

      <label className="settings-field">
        <span>Duration in hours</span>

        <input
          type="number"
          min="1"
          max="168"
          value={
            temporaryAccessForm.duration_hours
          }
          onChange={(event) =>
            setTemporaryAccessForm({
              ...temporaryAccessForm,
              duration_hours:
                event.target.value,
            })
          }
        />
      </label>

      <label className="settings-field">
        <span>Dashboard username</span>

        <input
          value={
            temporaryAccessForm.dashboard_username
          }
          onChange={(event) =>
            setTemporaryAccessForm({
              ...temporaryAccessForm,
              dashboard_username:
                event.target.value,
            })
          }
        />
      </label>

      <label className="settings-field">
        <span>Web App username</span>

        <input
          value={
            temporaryAccessForm.guard_username
          }
          onChange={(event) =>
            setTemporaryAccessForm({
              ...temporaryAccessForm,
              guard_username:
                event.target.value,
            })
          }
        />
      </label>
    </div>

    <div className="temporary-access-actions">
      <button
        type="button"
        onClick={createTemporaryAccess}
        disabled={isCreatingTemporaryAccess}
      >
        {isCreatingTemporaryAccess
          ? "Creating..."
          : "Create Temporary Access"}
      </button>

      <button
        type="button"
        className="secondary-button temporary-access-history-button"
        disabled={temporaryAccessList.length === 0}
        onClick={() =>
          setShowTemporaryAccessModal(true)
        }
      >
        View Issued Preview Access (
        {temporaryAccessList.length})
      </button>
    </div>

    {temporaryAccessError && (
      <p className="settings-error-text">
        {temporaryAccessError}
      </p>
    )}

    {temporaryAccessResult?.credentials && (
  <div className="temporary-credentials-result">
    <div className="temporary-credentials-warning">
      Save these passwords now. They will not
      be displayed again.
    </div>

    <div className="temporary-credentials-grid">
      <div>
        <strong>Dashboard</strong>

        <div className="temporary-credential-row">
          <span>
            Username:{" "}
            <code>
              {
                temporaryAccessResult
                  .credentials.dashboard
                  .username
              }
            </code>
          </span>

          <button
            type="button"
            className="temporary-credential-copy-button"
            aria-label="Copy Dashboard username"
            onClick={() =>
              copyTemporaryAccessValue(
                temporaryAccessResult
                  .credentials.dashboard
                  .username,
                "dashboard-username"
              )
            }
          >
            {temporaryAccessFieldCopied ===
            "dashboard-username"
              ? "Copied"
              : "Copy"}
          </button>
        </div>

        <div className="temporary-credential-row">
          <span>
            Password:{" "}
            <code>
              {
                temporaryAccessResult
                  .credentials.dashboard
                  .password
              }
            </code>
          </span>

          <button
            type="button"
            className="temporary-credential-copy-button"
            aria-label="Copy Dashboard password"
            onClick={() =>
              copyTemporaryAccessValue(
                temporaryAccessResult
                  .credentials.dashboard
                  .password,
                "dashboard-password"
              )
            }
          >
            {temporaryAccessFieldCopied ===
            "dashboard-password"
              ? "Copied"
              : "Copy"}
          </button>
        </div>
      </div>

      <div>
        <strong>Guard Web App</strong>

        <div className="temporary-credential-row">
          <span>
            Username:{" "}
            <code>
              {
                temporaryAccessResult
                  .credentials.web_app
                  .username
              }
            </code>
          </span>

          <button
            type="button"
            className="temporary-credential-copy-button"
            aria-label="Copy Guard Web App username"
            onClick={() =>
              copyTemporaryAccessValue(
                temporaryAccessResult
                  .credentials.web_app
                  .username,
                "web-app-username"
              )
            }
          >
            {temporaryAccessFieldCopied ===
            "web-app-username"
              ? "Copied"
              : "Copy"}
          </button>
        </div>

        <div className="temporary-credential-row">
          <span>
            Password:{" "}
            <code>
              {
                temporaryAccessResult
                  .credentials.web_app
                  .password
              }
            </code>
          </span>

          <button
            type="button"
            className="temporary-credential-copy-button"
            aria-label="Copy Guard Web App password"
            onClick={() =>
              copyTemporaryAccessValue(
                temporaryAccessResult
                  .credentials.web_app
                  .password,
                "web-app-password"
              )
            }
          >
            {temporaryAccessFieldCopied ===
            "web-app-password"
              ? "Copied"
              : "Copy"}
          </button>
        </div>
      </div>
    </div>

    <button
      type="button"
      className="secondary-button temporary-credentials-message-copy"
      onClick={
        copyTemporaryAccessCredentials
      }
    >
      {temporaryAccessCopied
        ? "Credentials copied"
        : "Copy message with credentials"}
    </button>
  </div>
)}

{showTemporaryAccessModal && (
  <SettingsOverlay onClick={() => setShowTemporaryAccessModal(false)}>
    <div
      className="recipients-modal temporary-access-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="temporary-access-modal-title"
      onClick={(event) =>
        event.stopPropagation()
      }
    >
      <div className="modal-header">
        <div>
          <h3 id="temporary-access-modal-title">
            Issued Preview Access
          </h3>

          <p className="temporary-access-modal-subtitle">
            Review and revoke previously issued
            temporary preview accounts.
          </p>
        </div>

        <button
          type="button"
          className="modal-close"
          aria-label="Close issued preview access"
          onClick={() =>
            setShowTemporaryAccessModal(false)
          }
        >
          ×
        </button>
      </div>

      <div className="temporary-access-modal-list">
        {temporaryAccessList.length === 0 ? (
          <p className="temporary-access-modal-empty">
            No preview access has been issued.
          </p>
        ) : (
          temporaryAccessList.map((access) => (
            <div
              className="temporary-access-list-item"
              key={access.group_id}
            >
              <div>
                <strong>{access.label}</strong>

                <span>
                  {access.company_name} ·{" "}
                  {access.site_name}
                </span>

                <small>
                  {access.dashboard.username} /{" "}
                  {access.web_app?.username}
                </small>

                <div className="temporary-surface-statuses">
                  <div>
                    <span className={`temporary-access-status ${access.dashboard.status}`}>
                      Dashboard: {access.dashboard.status.replace("_", "-")}
                    </span>
                    <small>{access.dashboard.status_reason}</small>
                    <small>
                      {access.dashboard.expires_at
                        ? `Access deadline: ${formatGreekDateTime(access.dashboard.expires_at)}`
                        : `Activation deadline: ${formatGreekDateTime(access.dashboard.activation_deadline)}`}
                    </small>
                  </div>

                  {access.web_app && (
                    <div>
                      <span className={`temporary-access-status ${access.web_app.status}`}>
                        Guard Web App: {access.web_app.status.replace("_", "-")}
                      </span>
                      <small>{access.web_app.status_reason}</small>
                      <small>
                        {access.web_app.expires_at
                          ? `Access deadline: ${formatGreekDateTime(access.web_app.expires_at)}`
                          : `Activation deadline: ${formatGreekDateTime(access.web_app.activation_deadline)}`}
                      </small>
                    </div>
                  )}
                </div>
              </div>

              <div className="temporary-access-list-actions">
                <span
                  className={
                    `temporary-access-status ${access.status}`
                  }
                >
                  {access.status}
                </span>

                {(access.status === "pending" ||
                  access.status === "active") && (
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={
                      revokingTemporaryAccessId ===
                      access.group_id
                    }
                    onClick={() =>
                      revokeTemporaryAccess(
                        access.group_id
                      )
                    }
                  >
                    {revokingTemporaryAccessId ===
                    access.group_id
                      ? "Revoking..."
                      : "Revoke"}
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  </SettingsOverlay>
)}

  </section>
)}
          {isSystemOwner && (
  <SettingsIllustration theme="owner">
  <section className="patrol-corrections-panel">
    <div className="temporary-access-heading">
      <div>
        <span className="temporary-access-eyebrow">System Owner</span>
        <h2>Patrol Management · Patrol Corrections</h2>
        <p>
          Create an append-only outcome amendment. The original operational
          patrol evidence always remains unchanged and visible.
        </p>
      </div>
      <span className="patrol-corrections-immutable-badge">Immutable history</span>
    </div>

    <div className="patrol-corrections-filter-grid">
      <label className="settings-field">
        <span>Site</span>
        <select
          value={patrolCorrectionForm.site_id}
          onChange={(event) => setPatrolCorrectionForm({
            ...patrolCorrectionForm,
            site_id: event.target.value,
            occurrence_key: "",
          })}
        >
          <option value="">Select site</option>
          {operationalSites.map((site) => (
            <option key={site.id} value={site.id}>{site.name}</option>
          ))}
        </select>
      </label>

      <label className="settings-field">
        <span>From</span>
        <input
          type="date"
          value={patrolCorrectionForm.from}
          onChange={(event) => setPatrolCorrectionForm({
            ...patrolCorrectionForm,
            from: event.target.value,
          })}
        />
      </label>

      <label className="settings-field">
        <span>To</span>
        <input
          type="date"
          value={patrolCorrectionForm.to}
          onChange={(event) => setPatrolCorrectionForm({
            ...patrolCorrectionForm,
            to: event.target.value,
          })}
        />
      </label>

      <button
        type="button"
        onClick={loadPatrolCorrectionOccurrences}
        disabled={patrolCorrectionLoading}
      >
        {patrolCorrectionLoading ? "Loading..." : "Load Occurrences"}
      </button>
    </div>

    {patrolCorrectionOccurrences.length > 0 && (
      <div className="patrol-corrections-workspace">
        <label className="settings-field">
          <span>Patrol occurrence</span>
          <select
            value={patrolCorrectionForm.occurrence_key}
            onChange={(event) => setPatrolCorrectionForm({
              ...patrolCorrectionForm,
              occurrence_key: event.target.value,
            })}
          >
            <option value="">Select occurrence</option>
            {patrolCorrectionOccurrences.map((occurrence) => (
              <option
                key={occurrence.occurrence_key}
                value={occurrence.occurrence_key}
              >
                {occurrence.point_name || "Patrol Point"} · {new Date(
                  occurrence.patrol_time || occurrence.scheduled_at
                ).toLocaleString("el-GR")} · {occurrence.final_interpreted_value}
              </option>
            ))}
          </select>
        </label>

        {selectedCorrectionOccurrence && (
          <div className="patrol-correction-original-record">
            <h3>Original Record</h3>
            <dl>
              <div><dt>Occurrence ID</dt><dd>{selectedCorrectionOccurrence.occurrence_key}</dd></div>
              <div><dt>Checkpoint</dt><dd>{selectedCorrectionOccurrence.point_name || "-"}</dd></div>
              <div><dt>Guard</dt><dd>{selectedCorrectionOccurrence.guard_name || "-"}</dd></div>
              <div><dt>Original operational outcome</dt><dd>{selectedCorrectionOccurrence.original_operational_outcome}</dd></div>
              <div><dt>Final interpreted value</dt><dd>{selectedCorrectionOccurrence.final_interpreted_value}</dd></div>
            </dl>

            {selectedCorrectionOccurrence.corrections?.length > 0 && (
              <div className="patrol-correction-history">
                <h4>Correction / Amendment History</h4>
                {selectedCorrectionOccurrence.corrections.map((correction) => (
                  <p key={correction.id}>
                    <strong>{correction.original_value} → {correction.corrected_value}</strong>
                    {" · "}{correction.reason}{" · "}
                    {correction.corrected_by_name || "System Owner"}
                  </p>
                ))}
              </div>
            )}

            <div className="patrol-correction-form">
              <label className="settings-field">
                <span>Administrative amendment</span>
                <select
                  value={patrolCorrectionForm.corrected_value}
                  onChange={(event) => setPatrolCorrectionForm({
                    ...patrolCorrectionForm,
                    corrected_value: event.target.value,
                  })}
                >
                  <option value="COMPLETED">COMPLETED</option>
                  <option value="COMPLETED_LATE">COMPLETED LATE</option>
                  <option value="MISSED">MISSED</option>
                </select>
              </label>

              <label className="settings-field patrol-correction-reason">
                <span>Reason (required)</span>
                <textarea
                  minLength="10"
                  maxLength="1000"
                  value={patrolCorrectionForm.reason}
                  onChange={(event) => setPatrolCorrectionForm({
                    ...patrolCorrectionForm,
                    reason: event.target.value,
                  })}
                  placeholder="Explain why this administrative amendment is required."
                />
              </label>

              <button
                type="button"
                onClick={createPatrolCorrection}
                disabled={patrolCorrectionSaving || patrolCorrectionForm.reason.trim().length < 10}
              >
                {patrolCorrectionSaving ? "Recording..." : "Create Correction"}
              </button>
            </div>
          </div>
        )}
      </div>
    )}

    {patrolCorrectionMessage && (
      <p className="patrol-correction-message">{patrolCorrectionMessage}</p>
    )}
  </section>
  </SettingsIllustration>
)}
        </>,
        alerts: <>
          {canViewAlerts && <div className="settings-workspace-stack">
            <article className="settings-card">
              <h3>Alert Configuration</h3>

  <div className="settings-workspace-recipient-counts">

  <div className="settings-item">
    <span>SMS Recipients</span>
    <strong>
      {alertConfig?.sms?.enabled_count ?? "-"} enabled
      {alertConfig?.sms?.recipients_count != null
        ? ` / ${alertConfig.sms.recipients_count} active`
        : ""}
    </strong>
  </div>

  <div className="settings-item">
    <span>Voice Call Recipients</span>
    <strong>
      {alertConfig?.voice?.enabled_count ?? "-"} enabled
      {alertConfig?.voice?.recipients_count != null
        ? ` / ${alertConfig.voice.recipients_count} active`
        : ""}
    </strong>
  </div>

  </div>

  <div className="settings-item">
    <span>Escalation Order</span>
    <strong>{alertConfig?.escalation?.order ?? "-"}</strong>
  </div>

  <div className="settings-item">
    <span>SMS Status</span>
    <strong>{formatDispatchStatus(alertConfig?.last_test?.sms?.status || "-")}</strong>
  </div>

  <div className="settings-item">
    <span>Voice Status</span>
    <strong>{formatDispatchStatus(alertConfig?.last_test?.voice?.status || "-")}</strong>
  </div>

  <div className="settings-item">
    <span>Last Test</span>
    <strong>{formatGreekDateTime(alertConfig?.last_test?.tested_at)}</strong>
  </div>
            </article>
            <article className="settings-card">
              <div className="settings-section-heading">
                <h3>Recipients</h3>
                <button type="button" className="secondary-button" onClick={() => setShowRecipientsModal(true)}>
                  {canManageAlerts ? "Manage Recipients" : "View Recipients"}
                </button>
              </div>

              {canManageAlerts && <div className="settings-recipient-fields">
                <label className="settings-field">
                  <span>Name</span>
                  <input placeholder="Name" value={newRecipient.full_name}
                    onChange={event => setNewRecipient({ ...newRecipient, full_name: event.target.value })} />
                </label>
                <label className="settings-field">
                  <span>Phone</span>
                  <input type="tel" placeholder="+3069..." value={newRecipient.phone}
                    onChange={event => setNewRecipient({ ...newRecipient, phone: event.target.value })} />
                </label>
                <button type="button" className="settings-workspace-primary" onClick={addRecipient}>
                  Add Recipient
                </button>
              </div>}
            </article>
            {canManageAlerts && <article className="settings-card">
              <div className="settings-section-heading">
                <h3>Test Alert</h3>
                <button type="button" className="settings-workspace-primary" onClick={handleTestAlert} disabled={isTestingAlert}>
                  {testAlertPhase === "sending"
                    ? "Sending..."
                    : testAlertPhase === "verifying"
                      ? "Verifying delivery..."
                      : "Send Test Alert"}
                </button>
              </div>

  {testAlertError && (
    <div className="alert-test-result alert-test-result--failed" role="alert">
      <div className="alert-test-result-header">
        <h4>Test Alert Failed</h4>
        <button
          type="button"
          className="alert-test-dismiss"
          onClick={() => setTestAlertError("")}
        >
          Close
        </button>
      </div>
      <p>{testAlertError}</p>
    </div>
  )}

  {testAlertResult && (
    <div
      className={`alert-test-result alert-test-result--${testAlertResult.status}`}
      aria-live="polite"
    >
      <div className="alert-test-result-header">
        <h4>Test Alert {formatDispatchStatus(testAlertResult.status)}</h4>
        <button
          type="button"
          className="alert-test-dismiss"
          onClick={() => setTestAlertResult(null)}
        >
          Close
        </button>
      </div>
      <p>
        Recipients: <strong>{testAlertResult.recipients_count}</strong>
        {testAlertResult.fallback_used ? " · Environment fallback used" : ""}
      </p>
      {testAlertResult.reason && <p>{testAlertResult.reason}</p>}

      <div className="alert-test-channels">
        {["sms", "voice"].map((channel) => {
          const summary = testAlertResult[channel];
          return (
            <div className="alert-test-channel" key={channel}>
              <span>{channel.toUpperCase()}</span>
              <strong>{formatDispatchStatus(summary.status)}</strong>
              <small>
                {summary.successful == null
                  ? `${summary.submitted} submitted · ${summary.failed} failed`
                  : `${summary.successful} confirmed · ${summary.pending} pending · ${summary.failed} failed`}
                {` · ${summary.attempted} attempted`}
              </small>
            </div>
          );
        })}
      </div>

      <div className="alert-test-notifications">
        {["sms", "voice"].flatMap((channel) =>
          (testAlertResult.notifications?.[channel] || []).map((notification) => (
            <div
              className="alert-test-notification"
              key={`${channel}-${notification.phone}`}
            >
              <span>{notification.phone}</span>
              <strong className={`notification-status notification-status--${notification.status}`}>
                {channel.toUpperCase()}: {formatDispatchStatus(notification.status)}
              </strong>
              {notification.error_message && <small>{notification.error_message}</small>}
            </div>
          ))
        )}
      </div>

      <small>Tested: {formatGreekDateTime(testAlertResult.tested_at)}</small>
      <p className="settings-muted-text">Completed describes the test workflow. Per-recipient rows show the available provider evidence.</p>
    </div>
  )}
  </article>}
            <article className="settings-card">
              <div className="alert-test-history-launcher">
    <div>
      <h3>Test Alert History</h3>
      <small>{testAlertHistoryPagination.total} recorded tests</small>
    </div>
    <button
      type="button"
      className="secondary-button alert-test-history-open"
      onClick={() => {
        setShowTestAlertHistoryModal(true);
        loadTestAlertHistory(1);
      }}
    >
      Open History
    </button>
  </div>

  {showTestAlertHistoryModal && (
    <SettingsOverlay onMouseDown={() => setShowTestAlertHistoryModal(false)}>
      <div
        className="test-alert-history-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="test-alert-history-modal-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-header test-alert-history-modal-header">
          <div>
            <h3 id="test-alert-history-modal-title">Test Alert History</h3>
            <small>{testAlertHistoryPagination.total} recorded tests</small>
          </div>
          <button
            type="button"
            className="modal-close"
            aria-label="Close test alert history"
            onClick={() => {
              setShowTestAlertHistoryModal(false);
              setExpandedTestAlertId(null);
            }}
          >
            ×
          </button>
        </div>

  <section className="alert-test-history" aria-labelledby="test-alert-history-title">
    <div className="alert-test-history-header">
      <div>
        <h4 id="test-alert-history-title">Recorded Tests</h4>
        <small>Newest first</small>
      </div>
      <button
        type="button"
        className="secondary-button alert-test-history-refresh"
        onClick={() => loadTestAlertHistory(testAlertHistoryPage)}
        disabled={testAlertHistoryLoading}
      >
        {testAlertHistoryLoading ? "Loading..." : "Refresh"}
      </button>
    </div>

    {testAlertHistoryError && (
      <p className="alert-test-history-error">{testAlertHistoryError}</p>
    )}

    {!testAlertHistoryLoading && !testAlertHistoryError && testAlertHistory.length === 0 && (
      <p className="alert-test-history-empty">No test alerts recorded yet.</p>
    )}

    <div className="alert-test-history-list">
      {testAlertHistory.map((test) => {
        const isExpanded = expandedTestAlertId === test.test_id;
        return (
          <article className="alert-test-history-item" key={test.test_id}>
            <div className="alert-test-history-summary">
              <div>
                <strong>{formatGreekDateTime(test.tested_at)}</strong>
                <small>{test.recipients_count} recipients</small>
              </div>
              <span className={`alert-test-history-status alert-test-history-status--${test.status}`}>
                {formatDispatchStatus(test.status)}
              </span>
            </div>

            <div className="alert-test-history-channels">
              {['sms', 'voice'].map((channel) => (
                <div key={channel}>
                  <span>{channel.toUpperCase()}</span>
                  <strong>{formatDispatchStatus(test[channel]?.status)}</strong>
                  <small>
                    {test[channel]?.successful ?? test[channel]?.submitted ?? 0} confirmed
                    {` · ${test[channel]?.failed ?? 0} failed`}
                  </small>
                </div>
              ))}
            </div>

            <button
              type="button"
              className="secondary-button alert-test-history-details-button"
              onClick={() => setExpandedTestAlertId(isExpanded ? null : test.test_id)}
            >
              {isExpanded ? "Hide Details" : "View Details"}
            </button>

            {isExpanded && (
              <div className="alert-test-history-details">
                {test.reason && <p>{test.reason}</p>}
                {['sms', 'voice'].flatMap((channel) =>
                  (test.notifications?.[channel] || []).map((notification) => (
                    <div
                      className="alert-test-notification"
                      key={`${test.test_id}-${channel}-${notification.phone}`}
                    >
                      <span>{notification.phone}</span>
                      <strong className={`notification-status notification-status--${notification.status}`}>
                        {channel.toUpperCase()}: {formatDispatchStatus(notification.status)}
                      </strong>
                      {notification.error_message && (
                        <small>{notification.error_message}</small>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </article>
        );
      })}
    </div>

    {testAlertHistoryPagination.total_pages > 1 && (
      <div className="alert-test-history-pagination">
        <button
          type="button"
          className="secondary-button"
          onClick={() => loadTestAlertHistory(testAlertHistoryPage - 1)}
          disabled={testAlertHistoryLoading || testAlertHistoryPage <= 1}
        >
          Previous
        </button>
        <span>
          Page {testAlertHistoryPage} of {testAlertHistoryPagination.total_pages}
        </span>
        <button
          type="button"
          className="secondary-button"
          onClick={() => loadTestAlertHistory(testAlertHistoryPage + 1)}
          disabled={
            testAlertHistoryLoading ||
            testAlertHistoryPage >= testAlertHistoryPagination.total_pages
          }
        >
          Next
        </button>
      </div>
    )}
  </section>
      </div>
    </SettingsOverlay>
  )}
            </article>
          </div>}
          <SettingsIllustration theme="alerts">
            <OperationalSettings configState={operationalConfigState} section="notifications" session={{ ...storedCurrentUser, operationalStatus: systemStatus }} canReadTelemetry={hasPermission("system_status.tenant")} />
          </SettingsIllustration>
        </>,
        sites: (hasPermission("sites.view") || hasPermission("sites.manage")) && <>
          {hasPermission("sites.view") && <article className="settings-card">
            <div className="settings-section-heading"><h3>Sites</h3>
              {siteReadStatus === "ready" && <span role="status">{visibleSites.length} {visibleSites.length === 1 ? "site" : "sites"}</span>}
            </div>
            <div className="settings-workspace-filters" role="group" aria-label="Site lifecycle filters">
              {SITE_FILTERS.map(([key, label]) => (
                <button key={key} type="button" aria-pressed={siteFilter === key} onClick={() => setSiteFilter(key)}>
                  {label}{siteReadStatus === "ready" ? ` · ${siteCounts[key]}` : ""}
                </button>
              ))}
            </div>
            <div className="settings-list-toolbar">
              <input type="search" aria-label="Search sites" placeholder="Search site name, code or location"
                value={siteSearch} onChange={event => setSiteSearch(event.target.value)} />
            </div>
            {siteReadStatus !== "ready" && <p className="settings-muted-text" role="status">
              {siteReadStatus === "loading" ? "Loading sites…" : "Sites unavailable."}
              {siteReadStatus === "unavailable" && sites.length > 0 && " Showing previously loaded sites."}
            </p>}
            <div className="settings-sites-list" role="region" aria-label="Sites list">
  {siteFilter === "archived" ? renderArchivedSites(visibleSites) : visibleSites.map((site) => (
  <div
    key={site.id}
    className="settings-item"
    style={{
      display: "flex",
      flexDirection: "column",
      alignItems: "stretch",
      gap: "10px",
    }}
  >
    <button
      type="button"
      className="settings-site-toggle"
      aria-expanded={expandedSiteId === site.id}
      aria-controls={expandedSiteId === site.id ? `settings-site-actions-${site.id}` : undefined}
      onClick={() =>
        setExpandedSiteId(
          expandedSiteId === site.id ? null : site.id
        )
      }
    >
      <span>
        <strong>
          {site.site_code} | {site.name}
        </strong>

        <br />

        <small>{site.location}</small>

        <br />

        <small>
          <span className={
  site.status === "active"
    ? "status-badge active"
    : site.status === "inactive"
      ? "status-badge inactive"
      : ""
}>
  {site.status === "active"
    ? "Active"
    : site.status === "inactive"
      ? "Inactive"
      : "Unknown status"}
</span>
          {" • "}
          {site.required_shifts || 1}
          {" "}
          {(site.required_shifts || 1) === 1
            ? "shift"
            : "shifts"}
        </small>
      </span>

      <strong aria-hidden="true">
        {expandedSiteId === site.id ? "▲" : "▼"}
      </strong>
    </button>

    {expandedSiteId === site.id && (
      <div id={`settings-site-actions-${site.id}`}
        style={{
          display: "flex",
          gap: "6px",
          flexWrap: "wrap",
        }}
      >
        <SiteIncidentQuestionnaire key={`${storedCurrentUser?.user?.effective_company_id}:${storedCurrentUser?.user?.tenant_context_company_id}:${site.id}`} site={site} session={storedCurrentUser} />
        {hasPermission("sites.manage") && <button
          type="button"
          className="secondary-button"
          onClick={() => {
            setEditingSite(site);
          }}
        >
          Edit
        </button>}

        {hasPermission("sites.manage") && <button
  type="button"
  className="secondary-button"
  onClick={() => {
    setProfileSite({
      ...site,
      shift_rules:
        site.shift_rules ||
        createDefaultShiftRules(site.required_shifts || 1),
    });
  }}
>
  Profile
</button>}

        {hasPermission("patrols.manage") && <button
  type="button"
  className="secondary-button"
  onClick={() => {
  setPatrolSite(site);
  loadPatrolPoints(site.id);
  loadActiveRecurringSchedule(site.id);
  loadManualPatrolHistory(site.id);
  loadRandomPatrolConfig(site.id);
}}
>
  Patrols
</button>}

        {hasPermission("sites.manage") && ["active", "inactive"].includes(site.status) && <button
  type="button"
  className="secondary-button"
  onClick={async () => {
    try {
      const response = await fetch(
        `${API_BASE_URL}/settings/sites/${site.id}/toggle-active`,
        {
          method: "PUT",
          headers: getAuthHeaders(),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to change site status");
      }

      if (data.site?.id !== site.id || !["active", "inactive"].includes(data.site.status)) {
        throw new Error("Unexpected site status. Refresh before trying again.");
      }

      setSites((current) => current.map((item) =>
        item.id === site.id ? { ...item, ...data.site } : item
      ));

      await loadSites();

      alert(data.site.status === "active"
        ? "Site activated successfully."
        : "Site deactivated successfully.");

    } catch (err) {
      console.error("Toggle site active error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
      alert(err.message || "Unable to change site status.");
    }
  }}
>
  {site.status === "active"
    ? "Deactivate"
    : "Activate"}
</button>}

{hasPermission("sites.manage") && <button
  type="button"
  className="secondary-button danger-button"
  onClick={async () => {
    const confirmed = window.confirm(
      "Archive this site? It will be moved to Archived Sites in Settings. Historical records will not be deleted."
    );

    if (!confirmed) return;

    try {
      const storedUser = JSON.parse(
        localStorage.getItem("aegis-current-user") || "null"
      );

      const sessionToken =
        getDashboardSessionToken(storedUser);

      if (!sessionToken) {
        throw new Error("Authentication required");
      }

      const response = await fetch(
        `${API_BASE_URL}/settings/sites/${site.id}/archive`,
        {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${sessionToken}`,
          },
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to archive site");
      }

      if (data.site?.id !== site.id || data.site.status !== "archived") {
        throw new Error("Archive status could not be confirmed. Refresh before trying again.");
      }

      setSites((current) => current.map((item) =>
        item.id === site.id ? { ...item, ...data.site } : item
      ));

      setExpandedSiteId(null);
      await loadSites();

      alert("Site archived successfully.");

    } catch (err) {
      console.error("Archive site error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
      alert(err.message || "Unable to archive site. Please refresh before trying again.");
    }
  }}
>
  Archive
</button>}
      </div>
    )}
  </div>
))}
{siteFilter !== "archived" && siteReadStatus === "ready" && visibleSites.length === 0 && (
  <p className="settings-workspace-empty">No sites match these filters.</p>
)}
</div>
            {siteFilter === "archived" && <p className="settings-muted-text">Restored sites remain inactive until explicitly activated.</p>}
            <button
  type="button"
  className="archived-sites-trigger"
  aria-haspopup="dialog"
  onClick={() => archivedSitesDialogRef.current?.showModal()}
>
  <span>Archived Sites</span>

  <span className="archived-sites-count">
    {siteReadStatus === "ready" ? archivedSites.length : "—"}
  </span>

  <span className="archived-sites-chevron" aria-hidden="true">
    ›
  </span>
</button>
            <dialog
  ref={archivedSitesDialogRef}
  className="archived-sites-dialog"
  aria-labelledby="archived-sites-title"
  aria-describedby="archived-sites-description"
>
  <div className="archived-dialog-header">
    <div>
      <h3 id="archived-sites-title">Archived Sites</h3>

      <p id="archived-sites-description">
        {siteReadStatus === "ready" ? `${archivedSites.length} archived sites · ` : ""}Preserved operational history
      </p>
    </div>

    <button
      type="button"
      className="archived-dialog-close"
      aria-label="Close archived sites"
      onClick={() => archivedSitesDialogRef.current?.close()}
    >
      ×
    </button>
  </div>

  {renderArchivedSites(archivedSites)}

  <div className="archived-dialog-footer">
    Restored sites remain inactive until explicitly activated.
  </div>
</dialog>
          </article>}
          {hasPermission("sites.manage") && <SettingsIllustration theme="sites">
          <article className="settings-card settings-add-site">
  <h3>Add Site</h3>

  <label className="settings-field">
    <span>Site name</span>
  <input
    placeholder="Site name"
    value={newSite.name}
    onChange={(e) =>
      setNewSite({
        ...newSite,
        name: e.target.value,
      })
    }
  />
  </label>

  <label className="settings-field">
    <span>Location</span>
  <input
    placeholder="Location"
    value={newSite.location}
    onChange={(e) =>
      setNewSite({
        ...newSite,
        location: e.target.value,
      })
    }
  />
  </label>

  <label className="settings-field">
  <span>Required Shifts</span>

  <select
    value={newSite.required_shifts}
    onChange={(e) =>
      setNewSite({
        ...newSite,
        required_shifts: Number(e.target.value),
      })
    }
  >
    <option value="">Select shifts</option>
    <option value={1}>1 Shift</option>
    <option value={2}>2 Shifts</option>
    <option value={3}>3 Shifts</option>
    <option value={4}>4 Shifts</option>
    <option value={5}>5 Shifts</option>
  </select>
</label>

  <button type="button" className="settings-workspace-primary" onClick={addSite}>Add Site</button>
  </article>
          </SettingsIllustration>}
        </>,
        guards: <>
          {(hasPermission("guards.view") || hasPermission("guards.manage")) && <div className="settings-card">
  <div className="settings-section-heading"><h3>Guards Management</h3>
  {hasPermission("guards.manage") && <button type="button" className="secondary-button" onClick={() => setShowNewGuardModal(true)}>+ New Guard</button>}</div>
  <div className="settings-list-toolbar">
    <label htmlFor="settings-guard-search">Guards <span>{guards.length} total</span></label>
    <input id="settings-guard-search" type="search" placeholder="Search name, username or site" value={guardSearch} onChange={(event) => setGuardSearch(event.target.value)} />
  </div>

  {guardActionError && <p className="settings-error-text">{guardActionError}</p>}

  {guardCredentialResult && (
    <div className="guard-credentials-panel" role="status">
      <strong>Save these credentials now</strong>
      <p>This temporary password is shown once and cannot be retrieved later.</p>
      <dl>
        <div><dt>Guard</dt><dd>{guardCredentialResult.full_name}</dd></div>
        <div><dt>Username</dt><dd>{guardCredentialResult.username}</dd></div>
        <div><dt>Temporary password</dt><dd>{guardCredentialResult.temporary_password}</dd></div>
        <div><dt>Expires</dt><dd>{new Date(guardCredentialResult.expires_at).toLocaleString()}</dd></div>
      </dl>
      <div className="guard-password-actions">
        <button type="button" onClick={copyGuardCredentials}>
          {guardPasswordCopied ? "Copied" : "Copy credentials"}
        </button>
        <button type="button" className="secondary-button" onClick={downloadGuardCredentials}>
          Download credentials
        </button>
        <button type="button" className="secondary-button" onClick={() => setGuardCredentialResult(null)}>
          Close
        </button>
      </div>
    </div>
  )}

  <hr />

  <div className="settings-guards-list" role="region" aria-label="Guards list">
  {guards.length > 0 && !guards.some((guard) => [guard.full_name, guard.username, guard.site_name].some((value) => String(value || "").toLocaleLowerCase().includes(guardSearch.trim().toLocaleLowerCase()))) && <p className="settings-muted-text">No matching guards.</p>}
  {[...guards]
  .filter((guard) => [guard.full_name, guard.username, guard.site_name].some((value) => String(value || "").toLocaleLowerCase().includes(guardSearch.trim().toLocaleLowerCase())))
  .sort((a, b) =>
    (a.full_name || "").localeCompare(b.full_name || "")
  )
  .map((guard, index) => (
    <div
  key={guard.id}
  className="settings-item"
  style={{ cursor: "pointer" }}
  role="button"
  tabIndex={0}
  onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setProfileGuard(guard); } }}
  onClick={() => setProfileGuard(guard)}
>
      <span>
        {index + 1}. {guard.full_name}
        <br />
        <small>
          {guard.username} · {guard.site_name || "No site"}
        </small>
      </span>

      <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
  <strong>
    {guard.active ? "Active" : "Inactive"}
  </strong>
  <span className={`guard-password-status ${guard.password_status || "unknown"}`}>
    {guardPasswordStatusLabel(guard.password_status)}
  </span>


</div>
    </div>
  ))}
</div>
</div>}
          <SettingsIllustration theme="guards">
          <div className="settings-card">
          <div className="settings-section-heading">
            <h3>Guard Sessions</h3><span className="settings-workspace-chip">Read-only</span>
          </div>

          <div className="settings-item">
            <span>Heartbeat</span>
            <strong>30 sec</strong>
          </div>

          <div className="settings-item">
            <span>Offline Timeout</span>
            <strong>90 sec</strong>
          </div>

          <div className="settings-item">
            <span>Auto Close</span>
            <strong>Enabled</strong>
          </div>
        </div>
          </SettingsIllustration>
        </>,
        users: (hasPermission("users.view") || canViewRoles) && <>
          {hasPermission("users.view") && (
  <div className="settings-card users-management-card">
    <h3>Users Management</h3>

    {hasPermission("users.manage") && <button
  type="button"
  className="secondary-button"
  onClick={() => {
    setNewUser({
      full_name: "",
      username: "",
      email: "",
      secondary_email: "",
      phone: "",
      mobile_phone: "",
      backup_phone: "",
      role: dashboardRoles.find((role) => role.code === "viewer")?.id || "viewer",
      status: "active",
    });

    setNewUserError("");
    setShowNewUserModal(true);
  }}
>
  + New User
</button>}

<hr />

<div className="settings-list-toolbar">
  <label htmlFor="settings-user-search">Users <span>{users.length} total</span></label>
  <input id="settings-user-search" type="search" placeholder="Search name, username or role" value={userSearch} onChange={(event) => setUserSearch(event.target.value)} />
</div>
<div className="users-list" role="region" aria-label="Users list">
{loadingUsers && (
  <p className="settings-muted-text">Loading users...</p>
)}

{usersError && (
  <p className="settings-error-text">{usersError}</p>
)}

{!loadingUsers && !usersError && users.length === 0 && (
  <p className="settings-muted-text">No users found.</p>
)}

{!loadingUsers && !usersError && users.length > 0 && !users.some((user) => [user.full_name, user.username, user.role_name, user.role_code, user.role].some((value) => String(value || "").toLocaleLowerCase().includes(userSearch.trim().toLocaleLowerCase()))) && <p className="settings-muted-text">No matching users.</p>}
{!loadingUsers &&
  !usersError &&
  [...users]
    .filter((user) => [user.full_name, user.username, user.role_name, user.role_code, user.role].some((value) => String(value || "").toLocaleLowerCase().includes(userSearch.trim().toLocaleLowerCase())))
    .sort((a, b) =>
      (a.full_name || "").localeCompare(b.full_name || "")
    )
    .map((user, index) => (
  <div
  key={user.id}
  className="settings-item"
  style={{ cursor: "pointer" }}
  role="button"
  tabIndex={0}
  onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); loadUserDetails(user.id); } }}
  onClick={() => loadUserDetails(user.id)}
>
    <span>
  {index + 1}. {user.full_name}
  <br />

  <small>
    {user.role_name || formatUserRole(user.role_code || user.role)}
  </small>

  <br />

  <small className="settings-user-username">
    Username: {user.username}
  </small>
</span>

    <span
  className={
    user.status === "active"
      ? "status-badge active"
      : "status-badge inactive"
  }
>
  {user.status === "active" ? "Active" : "Inactive"}
</span>
  </div>
))}
</div>
</div>
  )}
          {hasPermission("roles.view") && !storedCurrentUser?.user?.tenant_context_active && (
    <SettingsIllustration theme="users">
    <div className="settings-card role-management-card">
      <div className="role-management-header">
        <div>
          <h3>Role Management</h3>
          <p className="settings-muted-text">Roles organize backend-enforced permissions.</p>
        </div>
        {canManageRoles && (
          <button type="button" className="secondary-button" onClick={openNewRole}>+ New Role</button>
        )}
      </div>
      {roleManagementError && <p className="settings-error-text">{roleManagementError}</p>}
      <div className="role-management-list" role="region" aria-label="Roles list">
        {dashboardRoles.map((role) => (
          <button
            type="button"
            className="role-management-row"
            key={role.id}
            disabled={!canManageRoles || role.code === "system_owner"}
            onClick={() => {
              setEditingRole({ ...role, permissions: role.permissions || [] });
              setShowRoleModal(true);
            }}
          >
            <span><strong>{role.name}</strong><small>{role.user_count} user(s) · {role.permissions?.length || 0} permissions</small></span>
            <span className={`status-badge ${role.is_active ? "active" : "inactive"}`}>
              {role.code === "system_owner" ? "Protected" : role.is_active ? "Active" : "Inactive"}
            </span>
          </button>
        ))}
      </div>
    </div>
    </SettingsIllustration>
  )}
        </>,
        system: <>
          <SettingsIllustration theme="system">
          <div className="settings-card settings-integrations-card">
  <div className="settings-section-heading"><h3>System Integrations</h3>
    <button type="button" className="secondary-button" onClick={() => setShowIntegrationsModal(true)}>View Details</button>
  </div>
  <div className="settings-integration-summary">
    {[["web_app", "Web App"], ["backend_api", "Backend API"], ["sms_gateway", "SMS Gateway"], ["voice_calls", "Voice Calls"], ["database", "Database"]].map(([key, label]) => (
      <div className="settings-item" key={key}><span>{label}</span><SystemIntegrationStatus status={systemStatus?.services?.[key]?.status} /></div>
    ))}
  </div>
</div>
          </SettingsIllustration>
          <div className="settings-workspace-stack">
            <OperationalSettings configState={operationalConfigState} section="rules" session={{ ...storedCurrentUser, operationalStatus: systemStatus }} canReadTelemetry={hasPermission("system_status.tenant")} />
            <OperationalSettings configState={operationalConfigState} section="ai" session={{ ...storedCurrentUser, operationalStatus: systemStatus }} canReadTelemetry={hasPermission("system_status.tenant")} />
          </div>
        </>,
      }} />

      {showNewGuardModal && hasPermission("guards.manage") && (
        <SettingsDialog title="Create New Guard" onClose={() => setShowNewGuardModal(false)} actions={<button type="button" onClick={addGuard}>Add Guard</button>}>
          <div className="settings-new-guard-fields">
  {hasPermission("guards.manage") && <>

  <input
    type="text"
    name="new_guard_full_name"
    autoComplete="off"
    aria-label="Full name"
    placeholder="Full name"
    value={newGuard.full_name}
    onChange={(e) =>
      setNewGuard({
        ...newGuard,
        full_name: e.target.value,
      })
    }
  />

  <input
    type="text"
    name="new_guard_username"
    autoComplete="off"
    aria-label="Username"
    placeholder="Username"
    value={newGuard.username}
    onChange={(e) =>
      setNewGuard({
        ...newGuard,
        username: e.target.value,
      })
    }
  />

  <input
    type="tel"
    name="new_guard_phone"
    autoComplete="tel"
    aria-label="Phone"
    placeholder="Phone"
    value={newGuard.phone}
    onChange={(e) =>
      setNewGuard({
        ...newGuard,
        phone: e.target.value,
      })
    }
  />

  <div className="settings-password-row">
    <input
      type={showNewGuardPassword ? "text" : "password"}
      name="new_guard_temporary_password"
      autoComplete="new-password"
    aria-label="Temporary password"
      placeholder="Temporary password"
      value={newGuard.password}
      onChange={(e) =>
        setNewGuard({
          ...newGuard,
          password: e.target.value,
        })
      }
    />
    <button
      type="button"
      className="settings-password-toggle"
      aria-label={showNewGuardPassword ? "Hide temporary password" : "Show temporary password"}
      aria-pressed={showNewGuardPassword}
      onClick={() => setShowNewGuardPassword((visible) => !visible)}
    >
      {showNewGuardPassword ? "Hide" : "Show"}
    </button>
  </div>
  <div className="guard-password-actions">
    <button
      type="button"
      className="secondary-button"
      onClick={() => setNewGuard({ ...newGuard, password: generateGuardTemporaryPassword() })}
    >
      Generate secure password
    </button>
    <button
      type="button"
      className="secondary-button"
      disabled={!newGuard.password}
      onClick={() => navigator.clipboard.writeText(newGuard.password)}
    >
      Copy password
    </button>
  </div>
  <small className="guard-password-help">
    Minimum 12 characters with uppercase, lowercase, number and symbol.
  </small>

  <select
    aria-label="Assign guard to site"
    value={newGuard.site_id}
    onChange={(e) =>
      setNewGuard({
        ...newGuard,
        site_id: e.target.value,
      })
    }
  >
    <option value="">Assign to site</option>
    <option value="trial">Trial / Unassigned</option>

    {operationalSites.map((site) => (
      <option key={site.id} value={site.id}>
        {site.name}
      </option>
    ))}
  </select>

  </>}
          {guardActionError && <p role="alert" className="settings-error-text">{guardActionError}</p>}
          </div>
        </SettingsDialog>
      )}
      {showIntegrationsModal && (
        <SettingsDialog title="System Integrations" onClose={() => setShowIntegrationsModal(false)}>

  <div className="integration-status">
    <strong>Web App</strong>

    <div className="settings-integration-status-line">
      Status: <SystemIntegrationStatus status={systemStatus?.services?.web_app?.status} />
    </div>
  </div>

  <div className="integration-status">
    <strong>Backend API</strong>

    <div className="settings-integration-status-line">
      Status: <SystemIntegrationStatus status={systemStatus?.services?.backend_api?.status} />
    </div>

    <div style={{ fontSize: "12px", color: "#6b7280" }}>
      {systemStatus?.services?.backend_api?.message}
    </div>
  </div>

  <div className="integration-status">
    <strong>SMS Gateway</strong>

    <div className="settings-integration-status-line">
      Status: <SystemIntegrationStatus status={systemStatus?.services?.sms_gateway?.status} />
    </div>

    <div style={{ fontSize: "12px", color: "#6b7280" }}>
      Configured:
      {" "}
      {systemStatus?.services?.sms_gateway?.configured
        ? "Yes"
        : "No"}
    </div>
    <div style={{ fontSize: "12px", color: "#6b7280" }}>
      Last success: {formatGreekDateTime(smsTenantHistory.last_success_at)}
    </div>
    <div style={{ fontSize: "12px", color: "#6b7280" }}>
      Last failure: {formatGreekDateTime(smsTenantHistory.last_failure_at)}
    </div>
  </div>

  <div className="integration-status">
    <strong>Voice Calls</strong>

    <div className="settings-integration-status-line">
      Status: <SystemIntegrationStatus status={systemStatus?.services?.voice_calls?.status} />
    </div>

    <div style={{ fontSize: "12px", color: "#6b7280" }}>
      Configured:
      {" "}
      {systemStatus?.services?.voice_calls?.configured
        ? "Yes"
        : "No"}
    </div>
    <div style={{ fontSize: "12px", color: "#6b7280" }}>
      Last success: {formatGreekDateTime(voiceTenantHistory.last_success_at)}
    </div>
    <div style={{ fontSize: "12px", color: "#6b7280" }}>
      Last failure: {formatGreekDateTime(voiceTenantHistory.last_failure_at)}
    </div>
  </div>

  <div className="integration-status">
    <strong>Database</strong>

    <div className="settings-integration-status-line">
      Status: <SystemIntegrationStatus status={systemStatus?.services?.database?.status} />
    </div>

    <div style={{ fontSize: "12px", color: "#6b7280" }}>
      Server:
      {" "}
      {formatGreekDateTime(systemStatus?.services?.database?.server_time)}
    </div>
  </div>

  <div
    style={{
      marginTop: "16px",
      paddingTop: "12px",
      borderTop: "1px solid #242424",
      fontSize: "12px",
      color: "#9ca3af",
    }}
  >
    Last checked:
    {" "}
    {formatGreekDateTime(systemStatus?.checked_at)}

    <br />

    Response:
    {" "}
    {systemStatus?.response_time_ms || "-"} ms
  </div>

        </SettingsDialog>
      )}

      {showRoleModal && editingRole && canManageRoles && (
        <SettingsOverlay>
          <div className="recipients-modal role-management-modal">
            <div className="modal-header">
              <div><h3>{editingRole.id ? "Edit Role" : "Create Role"}</h3>
                <p className="settings-muted-text">Permission changes revoke affected active sessions immediately.</p></div>
              <button type="button" className="modal-close" onClick={() => setShowRoleModal(false)}>×</button>
            </div>
            <label className="settings-field"><span>Role name</span>
              <input value={editingRole.name || ""} onChange={(event) => setEditingRole({ ...editingRole, name: event.target.value })} />
            </label>
            <label className="settings-field"><span>Description</span>
              <textarea value={editingRole.description || ""} onChange={(event) => setEditingRole({ ...editingRole, description: event.target.value })} />
            </label>
            {editingRole.id && !editingRole.is_system_role && (
              <label className="role-active-toggle"><input type="checkbox" checked={editingRole.is_active !== false}
                onChange={(event) => setEditingRole({ ...editingRole, is_active: event.target.checked })} /> Active role</label>
            )}
            <div className="permission-catalogue">
              {Object.entries(rolePermissions.reduce((groups, permission) => {
                (groups[permission.category] ||= []).push(permission); return groups;
              }, {})).map(([category, categoryPermissions]) => (
                <fieldset key={category}><legend>{category}</legend>
                  {categoryPermissions.map((permission) => (
                    <label key={permission.code}><input type="checkbox"
                      checked={(editingRole.permissions || []).includes(permission.code)}
                      onChange={(event) => setEditingRole({ ...editingRole,
                        permissions: event.target.checked
                          ? [...new Set([...(editingRole.permissions || []), permission.code])]
                          : (editingRole.permissions || []).filter((code) => code !== permission.code) })} />
                      <span>{permission.name}<small>{permission.code}</small></span>
                    </label>
                  ))}
                </fieldset>
              ))}
            </div>
            <div className="user-modal-actions">
              {editingRole.id && <button type="button" className="secondary-button" onClick={cloneDashboardRole}>Clone Role</button>}
              <button type="button" className="secondary-button" onClick={() => setShowRoleModal(false)}>Cancel</button>
              <button type="button" className="primary-button" onClick={saveDashboardRole}>Save Role</button>
            </div>
          </div>
        </SettingsOverlay>
      )}

      {showNewUserModal && (
  <SettingsOverlay>
    <div className="recipients-modal new-user-modal">
      <div className="modal-header">
        <div>
          <h3>Create New User</h3>
          <p className="settings-muted-text">
            Add a new user to the Aegis Link platform.
          </p>
        </div>

        <button
          type="button"
          className="modal-close user-modal-close"
          onClick={() => {
            setShowNewUserModal(false);
            setNewUserError("");
          }}
          disabled={isCreatingUser}
        >
          ×
        </button>
      </div>

      <div className="new-user-grid">
        <div className="user-details-section">
          <h4>Identity</h4>

          <label className="settings-field">
            <span>Full Name *</span>
            <input
              value={newUser.full_name}
              onChange={(e) =>
                setNewUser({
                  ...newUser,
                  full_name: e.target.value,
                })
              }
            />
          </label>

          <label className="settings-field">
            <span>Username *</span>
            <input
              value={newUser.username}
              onChange={(e) =>
                setNewUser({
                  ...newUser,
                  username: e.target.value,
                })
              }
            />
          </label>

          <label className="settings-field">
            <span>Role</span>
            <select
              value={newUser.role}
              onChange={(e) =>
                setNewUser({
                  ...newUser,
                  role: e.target.value,
                })
              }
            >
              {dashboardRoles
                .filter((role) => role.is_active && (isSystemOwner || role.code !== "system_owner"))
                .map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
            </select>
          </label>

          <label className="settings-field">
            <span>Status</span>
            <select
              value={newUser.status}
              onChange={(e) =>
                setNewUser({
                  ...newUser,
                  status: e.target.value,
                })
              }
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </label>
        </div>

        <div className="user-details-section">
          <h4>Contact Information</h4>

          <label className="settings-field">
            <span>Email</span>
            <input
              type="email"
              value={newUser.email}
              onChange={(e) =>
                setNewUser({
                  ...newUser,
                  email: e.target.value,
                })
              }
            />
          </label>

          <label className="settings-field">
            <span>Secondary Email</span>
            <input
              type="email"
              value={newUser.secondary_email}
              onChange={(e) =>
                setNewUser({
                  ...newUser,
                  secondary_email: e.target.value,
                })
              }
            />
          </label>

          <label className="settings-field">
            <span>Phone</span>
            <input
              value={newUser.phone}
              onChange={(e) =>
                setNewUser({
                  ...newUser,
                  phone: e.target.value,
                })
              }
            />
          </label>

          <label className="settings-field">
            <span>Mobile Phone</span>
            <input
              value={newUser.mobile_phone}
              onChange={(e) =>
                setNewUser({
                  ...newUser,
                  mobile_phone: e.target.value,
                })
              }
            />
          </label>

          <label className="settings-field">
            <span>Backup Phone</span>
            <input
              value={newUser.backup_phone}
              onChange={(e) =>
                setNewUser({
                  ...newUser,
                  backup_phone: e.target.value,
                })
              }
            />
          </label>
        </div>
      </div>

      {newUserError && (
        <p className="settings-error-text">{newUserError}</p>
      )}

      <div className="user-modal-actions">
        <button
          type="button"
          className="secondary-button"
          onClick={() => {
            setShowNewUserModal(false);
            setNewUserError("");
          }}
          disabled={isCreatingUser}
        >
          Cancel
        </button>

        <button
          type="button"
          className="primary-button"
          onClick={createNewUser}
          disabled={isCreatingUser}
        >
          {isCreatingUser ? "Creating..." : "Create User"}
        </button>
      </div>
    </div>
  </SettingsOverlay>
)}

      {selectedUser && (
  <SettingsOverlay>
    <div className="recipients-modal">
      <div className="modal-header user-modal-header">
  <div>
    <h3>{selectedUser.full_name || "User Details"}</h3>
    <p className="modal-subtitle">User Details</p>
  </div>

  <button
    className="modal-close user-modal-close"
    onClick={() => {
      setSelectedUser(null);
      setEditingUser(null);
      setIsEditingUser(false);
    }}
  >
    ×
  </button>
</div>

<div className="user-modal-actions">
  {!isEditingUser ? (
  <>
    {hasPermission("users.reset_password") && <button
      className="secondary-button"
      onClick={() => setShowResetPasswordConfirm(true)}
    >
      Reset Password
    </button>}

    {hasPermission("users.manage") && <button
      className="primary-button"
      onClick={() => {
        setEditingUser({ ...selectedUser });
        setIsEditingUser(true);
      }}
    >
      Edit User
    </button>}
  </>
) : (
    <>
      <button
        className="secondary-button"
        onClick={() => {
          setEditingUser(selectedUser);
          setIsEditingUser(false);
        }}
      >
        Cancel
      </button>

      <button
        className="primary-button"
        onClick={saveUserChanges}
      >
        Save Changes
      </button>
    </>
  )}
</div>

      {loadingSelectedUser && (
        <p className="settings-muted-text">Loading user details...</p>
      )}

      {selectedUserError && (
        <p className="settings-error-text">{selectedUserError}</p>
      )}

      {!loadingSelectedUser && !selectedUserError && (
        <>
          <div className="user-details-grid">
  <div className="user-details-section">
    <h4>Identity</h4>

    <div className="settings-item">
  <span>Full Name</span>

  {isEditingUser ? (
    <input
      className="user-edit-input"
      value={editingUser?.full_name || ""}
      onChange={(e) =>
        setEditingUser({
          ...editingUser,
          full_name: e.target.value,
        })
      }
    />
  ) : (
    <strong>{selectedUser.full_name || "-"}</strong>
  )}
</div>

    <div className="settings-item">
  <span>Username</span>

  {isEditingUser ? (
    <input
      className="user-edit-input"
      value={editingUser?.username || ""}
      onChange={(e) =>
        setEditingUser({
          ...editingUser,
          username: e.target.value,
        })
      }
    />
  ) : (
    <strong>{selectedUser.username || "-"}</strong>
  )}
</div>

    <div className="settings-item">
  <span>Role</span>

  {isEditingUser ? (
    <select
      className="user-edit-input"
      value={editingUser?.role_id || ""}
      onChange={(e) =>
        setEditingUser({
          ...editingUser,
          role_id: e.target.value,
        })
      }
    >
      {dashboardRoles
        .filter((role) => role.is_active && (isSystemOwner || role.code !== "system_owner"))
        .map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
    </select>
  ) : (
    <strong className="user-detail-badge">
      {selectedUser.role_name || formatUserRole(selectedUser.role_code || selectedUser.role)}
    </strong>
  )}
</div>

    <div className="settings-item">
  <span>Status</span>

  {isEditingUser ? (
    <select
      className="user-edit-input"
      value={editingUser?.status || "active"}
      onChange={(e) =>
        setEditingUser({
          ...editingUser,
          status: e.target.value,
        })
      }
    >
      <option value="active">Active</option>
      <option value="inactive">Inactive</option>
    </select>
  ) : (
    <strong className="user-detail-badge">
      {formatUserStatus(selectedUser.status)}
    </strong>
  )}
</div>
  </div>

  <div className="user-details-section">
    <h4>Contact Information</h4>

    <div className="settings-item">
  <span>Email</span>

  {isEditingUser ? (
    <input
      className="user-edit-input"
      type="email"
      value={editingUser?.email || ""}
      onChange={(e) =>
        setEditingUser({
          ...editingUser,
          email: e.target.value,
        })
      }
    />
  ) : (
    <strong>{selectedUser.email || "-"}</strong>
  )}
</div>

<div className="settings-item">
  <span>Secondary Email</span>

  {isEditingUser ? (
    <input
      className="user-edit-input"
      type="email"
      value={editingUser?.secondary_email || ""}
      onChange={(e) =>
        setEditingUser({
          ...editingUser,
          secondary_email: e.target.value,
        })
      }
    />
  ) : (
    <strong>{selectedUser.secondary_email || "-"}</strong>
  )}
</div>

<div className="settings-item">
  <span>Phone</span>

  {isEditingUser ? (
    <input
      className="user-edit-input"
      value={editingUser?.phone || ""}
      onChange={(e) =>
        setEditingUser({
          ...editingUser,
          phone: e.target.value,
        })
      }
    />
  ) : (
    <strong>{selectedUser.phone || "-"}</strong>
  )}
</div>

<div className="settings-item">
  <span>Mobile Phone</span>

  {isEditingUser ? (
    <input
      className="user-edit-input"
      value={editingUser?.mobile_phone || ""}
      onChange={(e) =>
        setEditingUser({
          ...editingUser,
          mobile_phone: e.target.value,
        })
      }
    />
  ) : (
    <strong>{selectedUser.mobile_phone || "-"}</strong>
  )}
</div>

<div className="settings-item">
  <span>Backup Phone</span>

  {isEditingUser ? (
    <input
      className="user-edit-input"
      value={editingUser?.backup_phone || ""}
      onChange={(e) =>
        setEditingUser({
          ...editingUser,
          backup_phone: e.target.value,
        })
      }
    />
  ) : (
    <strong>{selectedUser.backup_phone || "-"}</strong>
  )}
</div>
  </div>

  <div className="user-details-section">
    <h4>Security</h4>

    <div className="settings-item">
      <span>Password Status</span>
      <strong className="user-detail-badge">
  {selectedUser.must_change_password
    ? "Password Reset Required"
    : "Password OK"}
</strong>
    </div>
  </div>
  <div className="user-details-section">
  <h4>System Information</h4>

  <div className="settings-item">
    <span>User ID</span>
    <strong>{selectedUser.id || "-"}</strong>
  </div>

  <div className="settings-item">
    <span>Created At</span>
    <strong>{formatUserDateTime(selectedUser.created_at)}</strong>
  </div>

  <div className="settings-item">
    <span>Last Updated</span>
    <strong>{formatUserDateTime(selectedUser.updated_at)}</strong>
  </div>

  <div className="settings-item">
    <span>Company</span>
    <strong>{selectedUser.company_name || selectedUser.company || "-"}</strong>
  </div>
</div>
</div>
        </>
      )}
    </div>
  </SettingsOverlay>
)}

{showResetPasswordConfirm && selectedUser && (
  <SettingsOverlay>
    <div className="recipients-modal reset-password-modal">
      <div className="modal-header">
        <div>
          <h3>Reset Password</h3>
          <p className="settings-muted-text">
            Confirm password reset for this user.
          </p>
        </div>

        <button
          type="button"
          className="user-modal-close"
          onClick={() => setShowResetPasswordConfirm(false)}
          disabled={isResettingPassword}
        >
          ×
        </button>
      </div>

      <div className="reset-password-user">
        <div className="settings-item">
          <span>Full Name</span>
          <strong>{selectedUser.full_name || "-"}</strong>
        </div>

        <div className="settings-item">
          <span>Username</span>
          <strong>{selectedUser.username || "-"}</strong>
        </div>

        <div className="settings-item">
          <span>Role</span>
          <strong>{selectedUser.role_name || formatUserRole(selectedUser.role_code || selectedUser.role)}</strong>
        </div>
      </div>

      <div className="reset-password-warning">
        The current password will stop working immediately. A new temporary
        password will be generated, and the user will be required to change it
        after login.
      </div>

      <div className="user-modal-actions">
        <button
          type="button"
          className="secondary-button"
          onClick={() => setShowResetPasswordConfirm(false)}
          disabled={isResettingPassword}
        >
          Cancel
        </button>

        <button
          type="button"
          className="primary-button"
          onClick={resetUserPassword}
          disabled={isResettingPassword}
        >
          {isResettingPassword ? "Resetting..." : "Reset Password"}
        </button>
      </div>
    </div>
  </SettingsOverlay>
)}

{showTemporaryPasswordModal && selectedUser && (
  <SettingsOverlay>
    <div className="recipients-modal reset-password-modal">
      <div className="modal-header">
        <div>
          <h3>Password Reset Successfully</h3>
          <p className="settings-muted-text">
            A new temporary password has been generated.
          </p>
        </div>

        <button
          type="button"
          className="modal-close user-modal-close"
          onClick={() => {
            setShowTemporaryPasswordModal(false);
            setTemporaryPassword("");
            setPasswordCopied(false);
          }}
        >
          ×
        </button>
      </div>

      <div className="reset-password-user">
        <div className="settings-item">
          <span>User</span>
          <strong>{selectedUser.full_name || "-"}</strong>
        </div>

        <div className="settings-item">
          <span>Username</span>
          <strong>{selectedUser.username || "-"}</strong>
        </div>
      </div>

      <div className="temporary-password-box">
        <span>Temporary Password</span>

        <strong>{temporaryPassword}</strong>
      </div>

      <p className="reset-password-warning">
        Copy this password now. It will not be available again after this
        window is closed.
      </p>

      <div className="user-modal-actions">
        <button
          type="button"
          className="secondary-button"
          onClick={copyTemporaryPassword}
        >
          {passwordCopied ? "Password Copied" : "Copy Password"}
        </button>

        <button
          type="button"
          className="primary-button"
          onClick={() => {
            setShowTemporaryPasswordModal(false);
            setTemporaryPassword("");
            setPasswordCopied(false);
          }}
        >
          Close
        </button>
      </div>
    </div>
  </SettingsOverlay>
)}

      {showRecipientsModal && canViewAlerts && (

<SettingsOverlay>

<div className="recipients-modal">

<div className="modal-header">

<h3>
Alert Recipients
</h3>

<button
className="modal-close"

onClick={()=>
setShowRecipientsModal(
false
)
}
>

×

</button>

</div>

<div className="recipients-list-modal">

{recipients.map(
(item)=>(

<div
key={item.id}

className="
recipient-row-modal
"
>

<div>

<strong>
{item.full_name}
</strong>

<span>
{item.phone}
</span>

</div>

{canManageAlerts && item.source !== "env" && Number.isInteger(Number(item.id)) && (
  <button
    className="danger-btn"
    onClick={async () => {
      try {
        const storedUser = JSON.parse(
          localStorage.getItem("aegis-current-user") || "null"
        );

        const sessionToken =
          getDashboardSessionToken(storedUser);

        if (!sessionToken) {
          return;
        }

        const response = await fetch(
          `${API_BASE_URL}/settings/alert-recipients/${item.id}`,
          {
            method: "DELETE",
            headers: {
              Authorization: `Bearer ${sessionToken}`,
            },
          }
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.message || "Unable to delete alert recipient"
          );
        }

        await loadRecipients();
      } catch (err) {
        console.error("Delete recipient error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
      }
    }}
  >
    Delete
  </button>
)}

</div>

)

)}

</div>

</div>

</SettingsOverlay>

)}

{editingSite && (
  <SettingsOverlay>
    <div className="recipients-modal">
      <div className="modal-header">
        <h3>Edit Site</h3>

        <button
          className="modal-close"
          onClick={() => setEditingSite(null)}
        >
          ×
        </button>
      </div>

      <input
        placeholder="Site name"
        value={editingSite.name || ""}
        onChange={(e) =>
          setEditingSite({
            ...editingSite,
            name: e.target.value,
          })
        }
      />

      <input
        placeholder="Location"
        value={editingSite.location || ""}
        onChange={(e) =>
          setEditingSite({
            ...editingSite,
            location: e.target.value,
          })
        }
      />

      <input
        type="number"
        min="1"
        placeholder="Required shifts"
        value={editingSite.required_shifts || 1}
        onChange={(e) =>
          setEditingSite({
            ...editingSite,
            required_shifts: Number(e.target.value),
          })
        }
      />

      <div
        style={{
          display: "flex",
          gap: "10px",
          marginTop: "16px",
        }}
      >
        <button onClick={updateSite}>
          Save Changes
        </button>

        <button
          className="secondary-button"
          onClick={() => setEditingSite(null)}
        >
          Cancel
        </button>
      </div>
    </div>
  </SettingsOverlay>
)}
{profileSite && (
  <SettingsOverlay>
    <div className="recipients-modal site-profile-modal">
      <div className="modal-header">
        <h3>Site Profile</h3>

        <button
          className="modal-close"
          onClick={() => setProfileSite(null)}
        >
          ×
        </button>
      </div>

      <div style={{ textAlign: "center", marginBottom: "24px" }}>
  <h2 style={{ marginBottom: "10px" }}>
    {profileSite.site_code} | {profileSite.name}
  </h2>

  <div
    style={{
      display: "inline-block",
      padding: "6px 14px",
      borderRadius: "999px",
      fontWeight: "600",
      marginBottom: "14px",
      background:
        profileSite.status === "active"
          ? "rgba(34, 197, 94, 0.15)"
          : "rgba(239, 68, 68, 0.15)",
      color:
        profileSite.status === "active"
          ? "#22c55e"
          : "#ef4444",
    }}
  >
    {profileSite.status === "active" ? "Active" : "Inactive"}
  </div>

  {profileSite.active_changed_at && (
    <div style={{ marginTop: "10px", lineHeight: "1.6" }}>
      <div>
        <strong>
          {profileSite.status === "active"
            ? "Active since:"
            : "Inactive since:"}
        </strong>
      </div>

      <div>
        {new Date(profileSite.active_changed_at).toLocaleString("el-GR", {
          timeZone: "Europe/Athens",
        })}
      </div>

      <div style={{ marginTop: "8px" }}>
        <strong>Changed by:</strong>
      </div>

      <div>
        {profileSite.active_changed_by_name || "Unknown user"}
        {profileSite.active_changed_by_role
          ? ` (${profileSite.active_changed_by_role})`
          : ""}
      </div>
    </div>
  )}
</div>

      <h4>Site Information</h4>

<label className="settings-field">
  <span>Site ID</span>
  <input aria-label="Site ID" value={profileSite.site_code || ""} readOnly />
</label>

<label className="settings-field">
  <span>Location</span>
  <input value={profileSite.location || ""} onChange={(event) =>
    setProfileSite({ ...profileSite, location: event.target.value })
  } />
</label>

<label className="settings-field">
  <span>Full Address</span>

  <input
    placeholder="Full address"
    value={profileSite.full_address || ""}
    onChange={(e) =>
      setProfileSite({
        ...profileSite,
        full_address: e.target.value,
      })
    }
  />
</label>

<label className="settings-field">
  <span>Site Phone</span>

  <input
    placeholder="Site phone"
    value={profileSite.site_phone || ""}
    onChange={(e) =>
      setProfileSite({
        ...profileSite,
        site_phone: e.target.value,
      })
    }
  />
</label>

<label className="settings-field">
  <span>Coverage Type</span>

  <select
    value={profileSite.coverage_type || "24_7"}
    onChange={(e) =>
      setProfileSite({
        ...profileSite,
        coverage_type: e.target.value,
        shift_rules:
          profileSite.shift_rules ||
          createDefaultShiftRules(profileSite.required_shifts || 1),
      })
    }
  >
    <option value="24_7">24/7 Coverage</option>
    <option value="custom">Custom Hours</option>
  </select>
</label>

<div className="settings-field">
  <span>Schedule Mode</span>

  <select
    value={profileSite.shift_rules?.schedule_mode || "daily"}
    onChange={(e) =>
      setProfileSite({
        ...profileSite,
        shift_rules: {
          ...(profileSite.shift_rules || {}),
          schedule_mode: e.target.value,
          shifts:
            profileSite.shift_rules?.shifts ||
            createDefaultShiftRules(
              profileSite.required_shifts || 1
            ).shifts,
        },
      })
    }
  >
    <option value="daily">Daily</option>
    <option value="weekly">Specific Days of Week</option>
    <option value="monthly">Specific Days of Month</option>
  </select>
</div>

{profileSite.shift_rules?.schedule_mode === "weekly" && (
  <div className="settings-field">
    <span>Days of Week</span>

    <input
      placeholder="Mon,Tue,Wed,Thu,Fri"
      value={
        profileSite.shift_rules?.days_of_week?.join(",") || ""
      }
      onChange={(e) =>
        setProfileSite({
          ...profileSite,
          shift_rules: {
            ...profileSite.shift_rules,
            days_of_week: e.target.value
              .split(",")
              .map((d) => d.trim()),
          },
        })
      }
    />
  </div>
)}

{profileSite.shift_rules?.schedule_mode === "monthly" && (
  <div className="settings-field">
    <span>Days of Month</span>

    <input
      placeholder="1,5,10,15,20"
      value={
        profileSite.shift_rules?.days_of_month?.join(",") || ""
      }
      onChange={(e) =>
        setProfileSite({
          ...profileSite,
          shift_rules: {
            ...profileSite.shift_rules,
            days_of_month: e.target.value
              .split(",")
              .map((d) => d.trim()),
          },
        })
      }
    />
  </div>
)}

<div className="settings-field site-shift-rules">
  <span>Shift Rules</span>

  <div className="site-shift-rule-header" aria-hidden="true">
    <span>Shift</span><span>Start</span><span>End</span><span></span>
  </div>

  {(profileSite.shift_rules?.shifts ||
    createDefaultShiftRules(profileSite.required_shifts || 1).shifts
  ).map((shift, index) => (
    <div key={index} className="site-shift-rule-row">
      <input
        aria-label={`Shift ${index + 1} name`}
        placeholder="Shift name"
        value={shift.name}
        onChange={(e) => {
          const updated = [...(profileSite.shift_rules?.shifts || [])];

          updated[index] = {
            ...updated[index],
            name: e.target.value,
          };

          setProfileSite({
            ...profileSite,
            shift_rules: {
              ...profileSite.shift_rules,
              shifts: updated,
            },
          });
        }}
      />

      <label className="site-shift-time-field">
        <span className="site-shift-mobile-label">Start</span>
        <input
          type="time"
          aria-label={`Shift ${index + 1} start time`}
          value={shift.start}
          onChange={(e) => {
            const updated = [...(profileSite.shift_rules?.shifts || [])];

            updated[index] = {
              ...updated[index],
              start: e.target.value,
            };

            setProfileSite({
              ...profileSite,
              shift_rules: {
                ...profileSite.shift_rules,
                shifts: updated,
              },
            });
          }}
        />
      </label>

      <label className="site-shift-time-field">
        <span className="site-shift-mobile-label">End</span>
        <input
          type="time"
          aria-label={`Shift ${index + 1} end time`}
          value={shift.end}
          onChange={(e) => {
            const updated = [...(profileSite.shift_rules?.shifts || [])];

            updated[index] = {
              ...updated[index],
              end: e.target.value,
            };

            setProfileSite({
              ...profileSite,
              shift_rules: {
                ...profileSite.shift_rules,
                shifts: updated,
              },
            });
          }}
        />
      </label>

      <button
        type="button"
        className="site-shift-remove"
        aria-label={`Remove shift ${index + 1}`}
        onClick={() => {
          const updated =
            profileSite.shift_rules.shifts.filter(
              (_, i) => i !== index
            );

          setProfileSite({
            ...profileSite,
            shift_rules: {
              ...profileSite.shift_rules,
              shifts: updated,
            },
          });
        }}
      >
        ✕
      </button>
    </div>
  ))}

  <button
    type="button"
    className="secondary-button"
    onClick={() => {
      const current =
        profileSite.shift_rules?.shifts || [];

      setProfileSite({
        ...profileSite,
        shift_rules: {
          ...profileSite.shift_rules,
          shifts: [
            ...current,
            {
              name: `Shift ${current.length + 1}`,
              start: "",
              end: "",
            },
          ],
        },
      });
    }}
  >
    Add Shift
  </button>
</div>

      <h4>Residence Contact</h4>

      <input
        placeholder="Contact name"
        value={profileSite.residence_contact_name || ""}
        onChange={(e) =>
          setProfileSite({
            ...profileSite,
            residence_contact_name: e.target.value,
          })
        }
      />

      <input
        placeholder="Contact phone"
        value={profileSite.residence_contact_phone || ""}
        onChange={(e) =>
          setProfileSite({
            ...profileSite,
            residence_contact_phone: e.target.value,
          })
        }
      />

      <h4>Supervisor Contact</h4>

      <input
        placeholder="Supervisor name"
        value={profileSite.supervisor_contact_name || ""}
        onChange={(e) =>
          setProfileSite({
            ...profileSite,
            supervisor_contact_name: e.target.value,
          })
        }
      />

      <input
        placeholder="Supervisor phone"
        value={profileSite.supervisor_contact_phone || ""}
        onChange={(e) =>
          setProfileSite({
            ...profileSite,
            supervisor_contact_phone: e.target.value,
          })
        }
      />

      <h4>Operational Notes</h4>

<label className="settings-field">
  <span>General Notes</span>

  <textarea
    rows="3"
    value={profileSite.general_notes || ""}
    onChange={(e) =>
      setProfileSite({
        ...profileSite,
        general_notes: e.target.value,
      })
    }
  />
</label>

<label className="settings-field">
  <span>Access Instructions</span>

  <textarea
    rows="3"
    value={profileSite.access_instructions || ""}
    onChange={(e) =>
      setProfileSite({
        ...profileSite,
        access_instructions: e.target.value,
      })
    }
  />
</label>

<label className="settings-field">
  <span>Patrol Instructions</span>

  <textarea
    rows="3"
    value={profileSite.patrol_instructions || ""}
    onChange={(e) =>
      setProfileSite({
        ...profileSite,
        patrol_instructions: e.target.value,
      })
    }
  />
</label>

<label className="settings-field">
  <span>Emergency Instructions</span>

  <textarea
    rows="3"
    value={profileSite.emergency_instructions || ""}
    onChange={(e) =>
      setProfileSite({
        ...profileSite,
        emergency_instructions: e.target.value,
      })
    }
  />
</label>

<label className="settings-field">
  <span>Special Warnings</span>

  <textarea
    rows="3"
    value={profileSite.special_warnings || ""}
    onChange={(e) =>
      setProfileSite({
        ...profileSite,
        special_warnings: e.target.value,
      })
    }
  />
</label>

<h4>SOP Documentation</h4>

<div className="sop-panel">
  <label className="settings-field">
    <span>SOP Title</span>
    <input
      placeholder="Standard Operating Procedure"
      value={profileSite.sop_title || ""}
      onChange={(e) =>
        setProfileSite({
          ...profileSite,
          sop_title: e.target.value,
        })
      }
    />
  </label>

  <label className="settings-field">
    <span>SOP Version</span>
    <input
      placeholder="v1.0"
      value={profileSite.sop_version || ""}
      onChange={(e) =>
        setProfileSite({
          ...profileSite,
          sop_version: e.target.value,
        })
      }
    />
  </label>

  <label className="settings-field">
    <span>SOP Text</span>
    <textarea
      rows="5"
      value={profileSite.sop_text || ""}
      onChange={(e) =>
        setProfileSite({
          ...profileSite,
          sop_text: e.target.value,
        })
      }
    />
  </label>

  <div className="sop-current-file">
    <span>Current SOP File</span>

    {profileSite.sop_storage_path ? (
      <div className="sop-actions-row">
        <button
          type="button"
          className="secondary-button"
          onClick={() => openPrivateSop(false)}
        >
          View SOP
        </button>

        <button
          type="button"
          className="secondary-button"
          onClick={() => openPrivateSop(true)}
        >
          Download PDF
        </button>
      </div>
    ) : (
      <small>No private SOP PDF uploaded</small>
    )}
  </div>

  <label className="settings-field">
    <span>Replace SOP PDF</span>

    <input
      type="file"
      accept="application/pdf"
      onChange={(e) => {
        setSopFile(e.target.files?.[0] || null);
      }}
    />
  </label>

  {sopFile && (
    <button
      type="button"
      className="secondary-button"
      disabled={isUploadingSop}
      onClick={uploadSopFile}
    >
      {isUploadingSop ? "Uploading..." : "Upload Selected PDF"}
    </button>
  )}
</div>

<h4>Additional Site Documents</h4>

<div className="sop-panel">
  <label className="settings-field">
    <span>Document 1 Title</span>

    <input
      placeholder="e.g. Guarding Contract"
      value={profileSite.document_1_title || ""}
      onChange={(e) =>
        setProfileSite({
          ...profileSite,
          document_1_title: e.target.value,
        })
      }
    />
  </label>

  <div className="sop-current-file">
    <span>Document 1 File</span>

    {profileSite.document_1_url ? (
      <div className="sop-actions-row">
        <button
          type="button"
          className="secondary-button"
          onClick={() => window.open(profileSite.document_1_url, "_blank")}
        >
          View
        </button>

        <a
          className="secondary-button"
          href={profileSite.document_1_url}
          target="_blank"
          rel="noreferrer"
          download
        >
          Download
        </a>
      </div>
    ) : (
      <small>No document uploaded</small>
    )}
  </div>

  <label className="settings-field">
    <span>Replace Document 1 PDF</span>

    <input
      type="file"
      accept="application/pdf"
      onChange={(e) => {
        setDocument1File(e.target.files?.[0] || null);
      }}
    />
  </label>

  {document1File && (
    <button
      type="button"
      className="secondary-button"
      disabled={isUploadingDocument1}
      onClick={() => uploadSiteDocument(1, document1File)}
    >
      {isUploadingDocument1 ? "Uploading..." : "Upload Document 1"}
    </button>
  )}

  <hr />

  <label className="settings-field">
    <span>Document 2 Title</span>

    <input
      placeholder="e.g. Emergency Plan"
      value={profileSite.document_2_title || ""}
      onChange={(e) =>
        setProfileSite({
          ...profileSite,
          document_2_title: e.target.value,
        })
      }
    />
  </label>

  <div className="sop-current-file">
    <span>Document 2 File</span>

    {profileSite.document_2_url ? (
      <div className="sop-actions-row">
        <button
          type="button"
          className="secondary-button"
          onClick={() => window.open(profileSite.document_2_url, "_blank")}
        >
          View
        </button>

        <a
          className="secondary-button"
          href={profileSite.document_2_url}
          target="_blank"
          rel="noreferrer"
          download
        >
          Download
        </a>
      </div>
    ) : (
      <small>No document uploaded</small>
    )}
  </div>

  <label className="settings-field">
    <span>Replace Document 2 PDF</span>

    <input
      type="file"
      accept="application/pdf"
      onChange={(e) => {
        setDocument2File(e.target.files?.[0] || null);
      }}
    />
  </label>

  {document2File && (
    <button
      type="button"
      className="secondary-button"
      disabled={isUploadingDocument2}
      onClick={() => uploadSiteDocument(2, document2File)}
    >
      {isUploadingDocument2 ? "Uploading..." : "Upload Document 2"}
    </button>
  )}
</div>

<div
  style={{
    display: "flex",
    gap: "10px",
    marginTop: "20px",
    flexWrap: "wrap",
  }}
>
  <button onClick={updateSiteProfile}>
    Save Profile
  </button>

  <button
    type="button"
    onClick={() => printSiteProfile(profileSite)}
  >
    Print Profile
  </button>

  <button
    className="secondary-button"
    onClick={() => setProfileSite(null)}
  >
    Cancel
  </button>
</div>
    </div>
  </SettingsOverlay>
)}

{profileGuard && (
  <SettingsDialog title="Guard Profile" className="settings-guard-profile" onClose={() => setProfileGuard(null)} actions={<>
      <div className="settings-profile-actions">
        <button
  type="button"
  onClick={saveGuardProfile}
>
  Save Guard Profile
</button>

{guardProfileSaveStatus && (
  <div className="profile-save-status">
    {guardProfileSaveStatus}
  </div>
)}

        <button
  type="button"
  onClick={() => printGuardProfile(profileGuard)}
>
  Print Guard Profile
</button>

        <button
          type="button"
          className="secondary-button"
          onClick={() => setProfileGuard(null)}
        >
          Cancel
        </button>
      </div>
</>}>
    <div className="settings-profile-status">
      <strong>{profileGuard.active ? "Active" : "Inactive"}</strong>
      <span className={`guard-password-status ${profileGuard.password_status || "unknown"}`}>{guardPasswordStatusLabel(profileGuard.password_status)}</span>
  {hasPermission("guards.manage") && <button
  type="button"
  className="secondary-button"
  onClick={async (e) => {
    e.stopPropagation();
    const guard = profileGuard;

    try {
      const storedUser = JSON.parse(
        localStorage.getItem("aegis-current-user") || "null"
      );

      const sessionToken =
        getDashboardSessionToken(storedUser);

      if (!sessionToken) {
        throw new Error("Authentication session is missing");
      }

      const response = await fetch(
        `${API_BASE_URL}/settings/guards/${guard.id}/toggle-active`,
        {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${sessionToken}`,
          },
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "Failed to update guard status"
        );
      }

      await loadGuards();
      setProfileGuard((current) => current?.id === guard.id
        ? { ...current, active: data.guard.active } : current);
    } catch (err) {
      console.error("Toggle guard active error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
      alert(err.message);
    }
  }}
>
    {profileGuard.active ? "Deactivate" : "Activate"}
  </button>}
      {guardActionError && <p role="alert" className="settings-error-text">{guardActionError}</p>}
    </div>
      <h4>Basic Information</h4>

      <label className="settings-field">
        <span>Full Name</span>
        <input
          value={profileGuard.full_name || ""}
          onChange={(e) =>
            setProfileGuard({
              ...profileGuard,
              full_name: e.target.value,
            })
          }
        />
      </label>

      <label className="settings-field">
        <span>Username</span>
        <input
          value={profileGuard.username || ""}
          onChange={(e) =>
            setProfileGuard({
              ...profileGuard,
              username: e.target.value,
            })
          }
        />
      </label>

      <label className="settings-field">
        <span>Mobile Phone</span>
        <input
          value={profileGuard.mobile_phone || profileGuard.phone || ""}
          onChange={(e) =>
            setProfileGuard({
              ...profileGuard,
              mobile_phone: e.target.value,
              phone: e.target.value,
            })
          }
        />
      </label>

      <label className="settings-field">
        <span>Landline Phone</span>
        <input
          value={profileGuard.landline_phone || ""}
          onChange={(e) =>
            setProfileGuard({
              ...profileGuard,
              landline_phone: e.target.value,
            })
          }
        />
      </label>

      <label className="settings-field">
        <span>Tax ID / ΑΦΜ</span>
        <input
          value={profileGuard.tax_id || ""}
          onChange={(e) =>
            setProfileGuard({
              ...profileGuard,
              tax_id: e.target.value,
            })
          }
        />
      </label>

      <label className="settings-field">
        <span>Home Address</span>
        <input
          value={profileGuard.home_address || ""}
          onChange={(e) =>
            setProfileGuard({
              ...profileGuard,
              home_address: e.target.value,
            })
          }
        />
      </label>

      <h4>Assignment</h4>

      <label className="settings-field">
        <span>Assigned Site</span>

        <select
          value={profileGuard.site_id || "trial"}
          onChange={(e) =>
            setProfileGuard({
              ...profileGuard,
              site_id: e.target.value === "trial" ? null : e.target.value,
              assignment_status:
                e.target.value === "trial" ? "trial" : "assigned",
            })
          }
        >
          <option value="trial">Trial / Unassigned</option>

          {operationalSites.map((site) => (
            <option key={site.id} value={site.id}>
              {site.name}
            </option>
          ))}
        </select>
      </label>

      <h4>Security</h4>

      <div className="guard-profile-security">
        <div className="settings-item">
          <span>Password Status</span>
          <strong className={`guard-password-status ${profileGuard.password_status || "unknown"}`}>
            {guardPasswordStatusLabel(profileGuard.password_status)}
          </strong>
        </div>

        <div className="settings-item">
          <span>Last Password Change</span>
          <strong>
            {profileGuard.password_changed_at
              ? formatUserDateTime(profileGuard.password_changed_at)
              : "Not completed"}
          </strong>
        </div>

        {profileGuard.must_change_password && (
          <div className="settings-item">
            <span>Temporary Password Expires</span>
            <strong>{formatUserDateTime(profileGuard.temporary_password_expires_at)}</strong>
          </div>
        )}

        {hasPermission("guards.reset_password") && (
          <button
            type="button"
            className="secondary-button guard-profile-reset-button"
            disabled={resettingGuardId === profileGuard.id}
            onClick={() => resetGuardPassword(profileGuard)}
          >
            {resettingGuardId === profileGuard.id ? "Resetting..." : "Reset Password"}
          </button>
        )}
      </div>

      <h4>Training & Experience</h4>

      <label className="settings-field">
        <span>Education Level</span>

        <select
          value={profileGuard.education_level || ""}
          onChange={(e) =>
            setProfileGuard({
              ...profileGuard,
              education_level: e.target.value,
            })
          }
        >
          <option value="">Select education</option>
          <option value="secondary">Secondary Education</option>
          <option value="tertiary">Tertiary Education</option>
        </select>
      </label>

      <label className="settings-field">
        <span>Foreign Languages</span>
        <input
          placeholder="English, German, French..."
          value={profileGuard.foreign_languages || ""}
          onChange={(e) =>
            setProfileGuard({
              ...profileGuard,
              foreign_languages: e.target.value,
            })
          }
        />
      </label>

      <label className="settings-field">
        <span>Security Experience</span>

        <select
          value={profileGuard.security_experience_range || ""}
          onChange={(e) =>
            setProfileGuard({
              ...profileGuard,
              security_experience_range: e.target.value,
            })
          }
        >
          <option value="">Select experience</option>
          <option value="1-2">1–2 years</option>
          <option value="2-5">2–5 years</option>
          <option value="5-8">5–8 years</option>
          <option value="9-13">9–13 years</option>
          <option value="14-18">14–18 years</option>
          <option value="18+">18+ years</option>
        </select>
      </label>

      <label className="settings-field">
        <span>Guard Notes</span>
        <textarea
          rows="4"
          value={profileGuard.guard_notes || ""}
          onChange={(e) =>
            setProfileGuard({
              ...profileGuard,
              guard_notes: e.target.value,
            })
          }
        />
      </label>


  </SettingsDialog>
)}

{patrolSite && (
  <SettingsOverlay>
    <div className="recipients-modal">
      <div className="modal-header">
        <h3>Patrol Points V1.2</h3>

        <button
          className="modal-close"
          onClick={() => setPatrolSite(null)}
        >
          ×
        </button>
      </div>

      <p>
        {patrolSite.site_code} | {patrolSite.name}
      </p>

      <hr />

      <div style={{ marginBottom: "16px" }}>
  <strong>
    {patrolSite.site_code}
  </strong>
</div>

<div
  style={{
    display: "flex",
    gap: "10px",
    marginBottom: "20px",
    flexWrap: "wrap"
  }}
>
  <button
  className={`patrol-tab ${activePatrolTab === "points" ? "active" : ""}`}
  onClick={() => setActivePatrolTab("points")}
>
  Patrol Points
</button>

<button
  className={`patrol-tab ${activePatrolTab === "schedule" ? "active" : ""}`}
  onClick={() => setActivePatrolTab("schedule")}
>
  Patrol Schedule
</button>

<button
  className={`patrol-tab ${activePatrolTab === "qr" ? "active" : ""}`}
  onClick={() => setActivePatrolTab("qr")}
>
  QR Codes
</button>
</div>

<div
  style={{
    padding: "16px",
    border: "1px solid rgba(255,255,255,0.1)",
    borderRadius: "12px"
  }}
>
  {activePatrolTab === "points" && (
  <>
    <p>
  <strong>Total Points:</strong> {patrolPoints.length}
</p>

<label className="settings-field">
  <span>Point Name</span>
  <input
    placeholder="Main Gate"
    value={newPatrolPoint.point_name}
    onChange={(e) =>
      setNewPatrolPoint({
        ...newPatrolPoint,
        point_name: e.target.value,
      })
    }
  />
</label>

<label className="settings-field">
  <span>Description</span>
  <input
    placeholder="North entrance / garage / perimeter"
    value={newPatrolPoint.point_description}
    onChange={(e) =>
      setNewPatrolPoint({
        ...newPatrolPoint,
        point_description: e.target.value,
      })
    }
  />
</label>

<button
  className="primary-button"
  onClick={addPatrolPoint}
>
  Save Patrol Point
</button>

<div style={{ marginTop: "16px" }}>
  {patrolPoints.length === 0 ? (
    <div>No patrol points configured.</div>
  ) : (
    patrolPoints.map((point, index) => (
      <div
        key={point.id}
        className="settings-item"
        style={{ marginTop: "10px" }}
      >
        <span>
  <strong>
    PT-{String(index + 1).padStart(3, "0")} | {point.point_name}
  </strong>
  <br />
  <small>{point.point_description || "No description"}</small>  
</span>

<button
  type="button"
  className="patrol-point-action danger"
  onClick={async () => {
    try {
      const sessionToken = getSessionToken();

      if (!sessionToken) {
        throw new Error("Authentication required");
      }

      const response = await fetch(
        `${API_BASE_URL}/settings/patrol-points/${point.id}/deactivate`,
        {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${sessionToken}`,
          },
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "Unable to deactivate patrol point"
        );
      }

      await loadPatrolPoints(patrolSite.id);
      await loadManualPatrolHistory(patrolSite.id);
    } catch (err) {
      console.error("Deactivate patrol point error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
    }
  }}
>
  Deactivate
</button>
      </div>
    ))
  )}
</div>
  </>
)}

{activePatrolTab === "schedule" && (
  <>
    <p><strong>Patrol Schedule V1.3</strong></p>

    <div className="patrol-schedule-box random-patrol-config">
      <h4>Random Daily Patrols</h4>
      <p className="random-patrol-help">
        Select one, several or all Patrol Points. The selected daily count is applied independently to every selected point. Times are generated by the backend at 00:01 and remain hidden from guards until 15 minutes before each patrol.
      </p>

      <div className="random-patrol-points">
        <label className="random-patrol-point select-all">
          <input
            type="checkbox"
            checked={randomPatrolConfig.length > 0 && randomSelectedPointIds.length === randomPatrolConfig.length}
            onChange={(event) => setRandomSelectedPointIds(
              event.target.checked ? randomPatrolConfig.map((point) => Number(point.patrol_point_id)) : []
            )}
          />
          <strong>All active points</strong>
        </label>
        {randomPatrolConfig.map((point) => {
          const pointId = Number(point.patrol_point_id);
          return (
            <label className="random-patrol-point" key={pointId}>
              <input
                type="checkbox"
                checked={randomSelectedPointIds.includes(pointId)}
                onChange={(event) => setRandomSelectedPointIds((current) =>
                  event.target.checked
                    ? [...new Set([...current, pointId])]
                    : current.filter((id) => id !== pointId)
                )}
              />
              <span>
                <strong>{point.point_name}</strong>
                <small>
                  {point.enabled == null
                    ? "Not configured"
                    : `${point.enabled ? "Enabled" : "Disabled"} · ${point.patrols_per_day}/day · effective ${new Date(point.effective_from_date).toLocaleDateString("el-GR")}`}
                </small>
              </span>
            </label>
          );
        })}
      </div>

      <div className="random-patrol-controls">
        <label className="settings-field">
          <span>Patrols per selected point / 24h</span>
          <input
            type="number"
            min="1"
            max="20"
            value={randomPatrolsPerDay}
            onChange={(event) => setRandomPatrolsPerDay(event.target.value)}
          />
        </label>
        <label className="random-patrol-enabled">
          <input
            type="checkbox"
            checked={randomPatrolEnabled}
            onChange={(event) => setRandomPatrolEnabled(event.target.checked)}
          />
          Enabled for selected points
        </label>
        <button type="button" className="primary-button" onClick={saveRandomPatrolConfig}>
          Apply to Selected Points
        </button>
      </div>

      {randomPatrolSaveStatus && <div className="profile-save-status">{randomPatrolSaveStatus}</div>}

      <details className="random-patrol-history">
        <summary>Configuration Audit History ({randomPatrolHistory.length})</summary>
        {randomPatrolHistory.slice(0, 50).map((entry) => (
          <div key={entry.id} className="random-patrol-history-row">
            <strong>{entry.point_name}</strong>
            <span>
              {new Date(entry.changed_at).toLocaleString("el-GR")} · {entry.admin_username || "Administrator"} · {entry.previous_patrols_per_day ?? "—"} → {entry.new_patrols_per_day} patrols/day · {entry.new_enabled ? "Enabled" : "Disabled"}
            </span>
          </div>
        ))}
      </details>
    </div>

    <div className="patrol-schedule-box">
      <h4>Recurring Patrol</h4>
      {activeRecurringSchedule && (
  <div
    style={{
      padding: "12px",
      borderRadius: "12px",
      background: "rgba(255,255,255,0.03)",
      border: "1px solid rgba(255,255,255,0.08)",
      marginBottom: "14px",
      fontSize: "13px",
      color: "#9ca3af",
    }}
  >
    <div>
      <strong style={{ color: "#f9fafb" }}>Current Active Schedule</strong>
    </div>

    <div style={{ marginTop: "6px" }}>
      Start Time: {activeRecurringSchedule.start_time || "-"}
    </div>

    <div>
      Every:{" "}
      {activeRecurringSchedule.interval_hours
        ? `${activeRecurringSchedule.interval_hours} hour${
            Number(activeRecurringSchedule.interval_hours) === 1 ? "" : "s"
          }`
        : "-"}
    </div>

    <div>
      Reminder:{" "}
      {activeRecurringSchedule.reminder_minutes_before
        ? `${activeRecurringSchedule.reminder_minutes_before} minutes before`
        : "-"}
    </div>

    <div style={{ marginTop: "8px" }}>
      Last Updated By: {activeRecurringSchedule.created_by_username || "-"}
    </div>

    <div>
      Role: {activeRecurringSchedule.created_by_role || "-"}
    </div>

    <div>
      Updated At:{" "}
      {activeRecurringSchedule.created_at
        ? new Date(
  activeRecurringSchedule.created_at.replace("Z", "")
).toLocaleString("el-GR")
        : "-"}
    </div>
  </div>
)}

      <label className="settings-field">
  <span>Schedule Scope</span>

  <select
    value={patrolScheduleScope}
    onChange={(e) => setPatrolScheduleScope(e.target.value)}
  >
    <option value="24_7">24/7 Patrol</option>
    <option value="custom">Custom Days & Hours</option>
  </select>
</label>

<label className="settings-field">
  <span>Start Time</span>

  <input
    type="time"
    value={patrolStartTime}
    onChange={(e) => setPatrolStartTime(e.target.value)}
  />
</label>

<label className="settings-field">
  <span>Every</span>
  <select
  value={patrolIntervalHours}
  onChange={(e) => setPatrolIntervalHours(e.target.value)}
>
    <option value="1">Every 1 hour</option>
    <option value="2">Every 2 hours</option>
    <option value="3">Every 3 hours</option>
    <option value="4">Every 4 hours</option>
  </select>
</label>

{patrolScheduleScope === "custom" && (
  <>
    <div className="patrol-days-box">
      <strong>Custom Days</strong>

      <div className="patrol-days-grid">
        <label><input type="checkbox" /> Mon</label>
        <label><input type="checkbox" /> Tue</label>
        <label><input type="checkbox" /> Wed</label>
        <label><input type="checkbox" /> Thu</label>
        <label><input type="checkbox" /> Fri</label>
        <label><input type="checkbox" /> Sat</label>
        <label><input type="checkbox" /> Sun</label>
      </div>
    </div>

    <label className="settings-field">
      <span>Start Time</span>
      <input type="time" />
    </label>

    <label className="settings-field">
      <span>End Time</span>
      <input type="time" />
    </label>
  </>
)}

<label className="settings-field">
  <span>Reminder</span>
  <select
  value={patrolReminderMinutes}
  onChange={(e) => setPatrolReminderMinutes(e.target.value)}
>
    <option value="5">5 minutes before</option>
    <option value="10">10 minutes before</option>
    <option value="15">15 minutes before</option>
  </select>
</label>

<button
  type="button"
  className="primary-button"
  onClick={saveRecurringPatrolSchedule}
>
  Save Recurring Schedule
</button>

{patrolScheduleSaveStatus && (
  <div className="profile-save-status">
    {patrolScheduleSaveStatus}
  </div>
)}
    </div>

    <div className="patrol-schedule-box">
      <h4>Manual Patrol</h4>

      <label className="settings-field">
        <span>Date</span>
        <input
  type="date"
  value={manualPatrolDate}
  onChange={(e) => setManualPatrolDate(e.target.value)}
/>
      </label>

      <label className="settings-field">
        <span>Time</span>
        <input
  type="time"
  value={manualPatrolTime}
  onChange={(e) => setManualPatrolTime(e.target.value)}
/>
      </label>

      <button
  type="button"
  className="secondary-button"
  onClick={addManualPatrolSchedule}
>
  Add Manual Patrol
</button>

{manualPatrolSaveStatus && (
  <div className="profile-save-status">
    {manualPatrolSaveStatus}
  </div>
)}

<div style={{ marginTop: "22px" }}>
  <h4>Manual Patrol History</h4>

  {manualPatrolHistory.length === 0 ? (
    <div className="patrol-empty-state">
      No manual patrols found.
    </div>
  ) : (
    <div
      style={{
        display: "grid",
        gap: "10px",
        marginTop: "12px",
      }}
    >
      {manualPatrolHistory.slice(0, 6).map((item) => (
        <div
          key={item.id}
          style={{
            padding: "12px",
            borderRadius: "12px",
            background: "rgba(255,255,255,0.03)",
            border: "1px solid rgba(255,255,255,0.08)",
          }}
        >
          <strong>{item.point_name || "Patrol Point"}</strong>

          <div style={{ fontSize: "13px", color: "#9ca3af", marginTop: "6px" }}>
  Scheduled:{" "}
  {item.scheduled_date && item.scheduled_time
    ? `${new Date(item.scheduled_date).toLocaleDateString("el-GR")}, ${item.scheduled_time}`
    : "-"}
</div>

          <div style={{ fontSize: "13px", color: "#9ca3af" }}>
            Created By: {item.created_by_username || "-"}
          </div>

          <div style={{ fontSize: "13px", color: "#9ca3af" }}>
            Created At:{" "}
            {item.created_at
              ? new Date(item.created_at).toLocaleString("el-GR", {
                  timeZone: "Europe/Athens",
                })
              : "-"}
          </div>

          <div style={{ fontSize: "13px", color: "#9ca3af" }}>
            Status: {item.computed_status || item.manual_status || "-"}
          </div>

          {item.computed_status === "pending" && (
  <button
    type="button"
    className="secondary-button danger-button"
    style={{ marginTop: "10px" }}
    onClick={() => cancelManualPatrol(item)}
  >
    Cancel Manual Patrol
  </button>
)}

{item.computed_status === "cancelled" && (
  <div style={{ fontSize: "13px", color: "#9ca3af", marginTop: "6px" }}>
    Cancelled By: {item.cancelled_by_username || "-"}
  </div>
)}
        </div>
      ))}
    </div>
  )}
</div>

      </div>
  </>
)}

{activePatrolTab === "qr" && (
  <>
    <p><strong>QR Codes V1.5</strong></p>

    {patrolPoints.length === 0 ? (
      <div>No patrol points configured.</div>
    ) : (
      patrolPoints.map((point, index) => (
        <div
          key={point.id}
          className="settings-item"
          style={{
            marginTop: "10px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div>
            <strong>
              PT-{String(index + 1).padStart(3, "0")} | {point.point_name}
            </strong>

            <br />

            <small>
              {point.qr_generated
                ? "QR Generated"
                : "QR Not Generated"}
            </small>
          </div>

          <button
  className="primary-button"
  onClick={async () => {
    try {
      const sessionToken = getSessionToken();

      if (!sessionToken) {
        throw new Error("Authentication required");
      }

      const response = await fetch(
        `${API_BASE_URL}/settings/patrol-points/${point.id}/generate-qr`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${sessionToken}`,
          },
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "Unable to generate QR token"
        );
      }

      await loadPatrolPoints(patrolSite.id);
    } catch (err) {
      console.error("Generate QR error", {code: /^[0-9A-Z]{5}$/.test(err?.code || '') || ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND'].includes(err?.code) ? err.code : 'INTERNAL'});
    }
  }}
>
  {point.qr_generated
    ? "Regenerate QR"
    : "Generate QR"}
</button>
        </div>
      ))
    )}
  </>
)}
</div>

<div style={{ marginTop: "20px" }}>
  <button
    className="secondary-button"
    onClick={() => setPatrolSite(null)}
  >
    Close
  </button>
</div>
    </div>
  </SettingsOverlay>
)}

    </>
  );
}

// A change of authenticated scope invalidates the whole Settings presentation.
// Unmounted requests cannot repopulate the next tenant's forms or credentials.
export default function Settings({ permissions = null, workspaceUser = null }) {
  const session = readDashboardSession();
  const user = session?.user || {};
  const scope = JSON.stringify([
    getDashboardSessionToken(session), user.id, user.company_id,
    user.effective_company_id, user.tenant_context_company_id,
    user.tenant_context_active, user.tenant_context_mode,
    user.tenant_context_can_mutate, user.role, user.role_code,
    user.actor_company_id, user.is_system_owner, user.access_mode,
    [...(permissions || user.permissions || [])].sort(),
  ]);
  return <SettingsContent key={scope} permissions={permissions} workspaceUser={workspaceUser} />;
}
