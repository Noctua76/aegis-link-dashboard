import {hasDashboardPermission, isSystemOwner} from '../utils/dashboardAuth.js';
import {hasGuardOnDuty} from '../utils/guardDuty.js';
import {currentSites} from '../utils/siteLifecycle.js';

const demoName = 'Aegis Link Demo Environment';
const requiredPermissions = ['dashboard.view', 'incidents.view', 'guards.view', 'sites.view', 'patrols.view'];
export const tabs = [['now', 'Τώρα'], ['incidents', 'Συμβάντα'], ['team', 'Ομάδα'], ['sites', 'Φυλάξεις']];
export const unavailable = 'Μη διαθέσιμο';
const id = value => String(value ?? '');

export function canOpenSupervisor(user) {
  if (!user || !/^[1-9]\d*$/.test(id(user.effective_company_id)) ||
      user.effective_company_name !== demoName || user.access_mode !== 'standard' ||
      !Array.isArray(user.permissions) ||
      !requiredPermissions.every(permission => hasDashboardPermission(user, permission))) return false;

  if (isSystemOwner(user)) {
    return user.tenant_context_active === true && user.tenant_context_company_name === demoName &&
      ['active', 'pilot'].includes(user.tenant_context_company_status) &&
      id(user.tenant_context_company_id) === id(user.effective_company_id);
  }
  return !user.tenant_context_active && user.tenant_type === 'demo' &&
    ['active', 'pilot'].includes(user.company_status) &&
    id(user.company_id) === id(user.effective_company_id);
}

export const authorizationIdentity = user => JSON.stringify([
  user?.user_id ?? user?.id, user?.session_id, user?.effective_company_id,
  user?.tenant_context_company_id, user?.tenant_context_started_at, user?.tenant_context_mode,
  user?.role_code, user?.role_id, user?.authorization_version, user?.access_mode,
  [...(user?.permissions || [])].sort(),
]);

export function supervisorRoute(hash) {
  const match = /^#supervisor(?:\/(now|incidents|team|sites)(?:\/([1-9]\d*)(?:\/(checkins|patrols|incidents))?)?)?$/.exec(hash);
  if (!match) return {tab: 'now', id: null, section: null};
  const [, tab = 'now', detail, section] = match;
  return {tab, id: tab === 'incidents' || tab === 'sites' ? detail ?? null : null, section: tab === 'sites' ? section ?? null : null};
}

export const supervisorLink = (tab = 'now', detail, section) =>
  ['#supervisor', tab, detail, section].filter(Boolean).join('/');

export function siteClock(value, zone, withDate = false) {
  if (!value || !Number.isFinite(Date.parse(value)) || !zone) return unavailable;
  try {
    return new Intl.DateTimeFormat('el-GR', {
      ...(withDate ? {dateStyle: 'short'} : {}), timeStyle: 'short', timeZone: zone, hourCycle: 'h23',
    }).format(new Date(value));
  } catch {
    return unavailable;
  }
}

// The legacy Live feed carries a site name. Only an unambiguous exact match is displayed at site level.
function incidentAtSite(row, sites) {
  const matches = sites.filter(site => site.name === row.site_name);
  return {...row, siteId: matches.length === 1 ? id(matches[0].id) : null};
}

export function currentShiftRows(data, now = Date.now()) {
  return data.shifts.filter(row => {
    const start = Date.parse(row.shift_start_at);
    const end = Date.parse(row.shift_end_at);
    const asOf = Date.parse(row.as_of);
    const observed = Number.isFinite(asOf) ? asOf : now;
    return start <= observed && observed < end;
  });
}

const dutyKey = row => id(row.guard_id) + ':' + id(row.site_id);
const onDutyCount = rows => rows && new Set(rows.map(row => id(row.guard_id))).size;
const priorityRank = priority => ({critical: 0, high: 1, medium: 2, normal: 3, low: 4})[priority?.toLowerCase()] ?? 5;
export const openIncidents = rows => rows
  .filter(row => ['active', 'in_progress'].includes(row.status))
  .map(row => ({id: id(row.id), reference: row.incident_ref, status: row.status, priority: row.priority,
    site_name: row.site_name, guard_name: row.guard_name, triggered_at: row.trigger_time}))
  .sort((a, b) => Number(a.status !== 'active') - Number(b.status !== 'active') ||
    priorityRank(a.priority) - priorityRank(b.priority) || (Date.parse(b.triggered_at) || 0) - (Date.parse(a.triggered_at) || 0));

export function makeSupervisorView(resources) {
  const sites = currentSites(resources.sites?.data);
  const eligible = sites.filter(site => site.status === 'active');
  const eligibleIds = new Set(eligible.map(site => id(site.id)));
  const shifts = resources.shifts?.data;
  const current = shifts ? currentShiftRows(shifts).filter(row => eligibleIds.has(id(row.site_id))) : [];
  const incidentRows = resources.incidents?.data?.map(row => incidentAtSite(row, sites));
  const open = incidentRows;
  const dutyRows = resources.sites?.data && resources.duty?.data?.filter(row => row.guard_id && hasGuardOnDuty(row) && eligibleIds.has(id(row.site_id)));
  const dutyKeys = new Set(dutyRows?.map(dutyKey));
  const pending = current.filter(row => row.operational_status === 'no_guard' && !row.check_in_at && !row.check_in_time &&
    !row.sessions?.some(session => session.login_at || session.login_time));
  const pendingKeys = new Set(pending.map(row => row.shift_key));
  const guards = new Map(resources.contacts?.data?.map(row => [id(row.id), row]));
  const team = new Map();
  for (const shift of current) {
    const linked = (shift.sessions || []).filter(session => session.guard_id);
    const members = linked.length ? linked : shift.guard_id
      ? [{guard_id: shift.guard_id, guard_name: shift.full_name, login_at: shift.check_in_at}] : [];
    for (const member of members) {
      const key = dutyKey({...member, site_id: shift.site_id});
      const previous = team.get(key);
      const hasLogin = member.login_at && (!previous?.checkIn || Date.parse(member.login_at) > Date.parse(previous.checkIn));
      team.set(key, {
        key, guardId: id(member.guard_id), siteId: id(shift.site_id), name: member.guard_name,
        site: shift.site_name, checkIn: hasLogin ? member.login_at : previous?.checkIn,
        onDuty: dutyRows ? dutyKeys.has(key) : null,
        pending: !dutyKeys.has(key) && (pendingKeys.has(shift.shift_key) || previous?.pending === true),
      });
    }
  }
  for (const guard of dutyRows || []) {
    const key = dutyKey(guard);
    const previous = team.get(key);
    // The active endpoint supplies a legacy Athens wall clock. Show it as supplied,
    // without parsing it in the device timezone or treating it as an absolute instant.
    const loggedAt = /^\d{4}-\d{2}-\d{2}T(\d{2}:\d{2})/.exec(guard.check_in_time || '')?.[1];
    team.set(key, {
      key, guardId: id(guard.guard_id), siteId: id(guard.site_id), name: guard.full_name,
      site: guard.site_name, onDuty: true, pending: false, checkIn: previous?.checkIn, loggedAt,
    });
  }
  const patrolSites = new Map(resources.patrols?.data?.map(row => [id(row.site_id), row]));
  const summaries = eligible.map(site => {
    const siteId = id(site.id);
    const siteShifts = current.filter(row => id(row.site_id) === siteId);
    const patrol = patrolSites.get(siteId);
    const withinShift = row => siteShifts.some(shift =>
      Date.parse(shift.shift_start_at) <= Date.parse(row.scheduled_at) &&
      Date.parse(row.scheduled_at) < Date.parse(shift.shift_end_at));
    const queue = patrol ? patrol.upcoming_patrols : resources.patrols?.data && [];
    const patrols = siteShifts.length && Array.isArray(queue)
      ? queue.filter(row => ['due_soon', 'overdue'].includes(row.status) && withinShift(row)) : null;
    return {
      ...site, siteId, shifts: siteShifts, patrols,
      open: open?.filter(row => row.siteId === siteId),
      openComplete: open?.every(row => row.siteId !== null) ?? false,
      pending: pending.filter(row => id(row.site_id) === siteId),
      dutyCount: onDutyCount(dutyRows?.filter(row => id(row.site_id) === siteId)),
    };
  });

  return {sites: summaries, team: [...team.values()], guards, open,
    pending, dutyCount: onDutyCount(dutyRows), zone: shifts?.timezone, current};
}

export function guardPhone(guard) {
  for (const value of [guard?.mobile_phone, guard?.phone]) {
    const number = typeof value === 'string' ? value.replace(/[\s().-]/g, '') : '';
    if (/^\+?[0-9]{5,15}$/.test(number)) return 'tel:' + number;
  }
  return null;
}
