import {hasDashboardPermission, isSystemOwner} from '../utils/dashboardAuth.js';
import {currentSites} from '../utils/siteLifecycle.js';

const demoName = 'Aegis Link Demo Environment';
const requiredPermissions = ['dashboard.view', 'incidents.view', 'guards.view', 'sites.view', 'patrols.view'];
export const tabs = [['now', 'Τώρα'], ['incidents', 'Συμβάντα'], ['team', 'Ομάδα'], ['sites', 'Φυλάξεις'], ['settings', 'Ρυθμίσεις']];
export const unavailable = 'Μη διαθέσιμο';
const id = value => String(value ?? '');

export function canOpenSupervisor(user) {
  if (!user || !/^[1-9]\d*$/.test(id(user.effective_company_id)) ||
      user.effective_company_name !== demoName || user.access_mode !== 'standard' ||
      !Array.isArray(user.permissions) ||
      !requiredPermissions.every(permission => hasDashboardPermission(user, permission))) return false;

  if (user.tenant_context_active === false) {
    return user.company_name === demoName && user.tenant_type === 'demo' &&
      ['active', 'pilot'].includes(user.company_status) &&
      id(user.company_id) === id(user.effective_company_id);
  }

  return isSystemOwner(user) &&
    user.tenant_context_active === true && user.tenant_context_company_name === demoName &&
    ['active', 'pilot'].includes(user.tenant_context_company_status) &&
    id(user.tenant_context_company_id) === id(user.effective_company_id);
}

export const authorizationIdentity = user => JSON.stringify([
  user?.user_id ?? user?.id, user?.session_id, user?.effective_company_id,
  user?.tenant_context_company_id, user?.tenant_context_started_at, user?.tenant_context_mode,
  user?.role_code, user?.role_id, user?.authorization_version, user?.access_mode,
  [...(user?.permissions || [])].sort(),
]);

export function supervisorRoute(hash) {
  const match = /^#supervisor(?:\/(now|incidents|team|sites|settings)(?:\/([1-9]\d*)(?:\/(checkins|patrols|incidents))?)?)?$/.exec(hash);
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

const activeSites = rows => currentSites(rows).filter(site => site.status === 'active');
const activeDuty = (rows, eligibleIds) => rows?.filter(row =>
  row.guard_id && row.is_currently_online === true && eligibleIds.has(id(row.site_id)));

export function updateSupervisorCoverage(resources, previous) {
  const {sites, shifts, duty} = resources;
  const eligibleIds = new Set(activeSites(sites?.data).map(site => id(site.id)));
  const metric = (resource, last, count) => {
    if (!sites?.data || !resource?.data) return null;
    if (sites.status !== 'ready' || resource.status !== 'ready') {
      return last ? {...last, stale: true} : null;
    }
    return {value: count(resource.data), at: Math.min(sites.at, resource.at)};
  };
  return {
    required: metric(shifts, previous?.required, data =>
      currentShiftRows(data).filter(row => eligibleIds.has(id(row.site_id))).length),
    onDuty: metric(duty, previous?.onDuty, rows => onDutyCount(activeDuty(rows, eligibleIds))),
  };
}

export function makeSupervisorView(resources) {
  const eligible = activeSites(resources.sites?.data);
  const eligibleIds = new Set(eligible.map(site => id(site.id)));
  const shifts = resources.shifts?.data;
  const current = shifts ? currentShiftRows(shifts).filter(row => eligibleIds.has(id(row.site_id))) : [];
  const incidentPage = resources.incidents?.data;
  const open = incidentPage?.items;
  const dutyRows = resources.sites?.data && activeDuty(resources.duty?.data, eligibleIds);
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
      ? queue.filter(row => ['due_soon', 'overdue'].includes(row.status) && withinShift(row))
      : shifts && !siteShifts.length ? [] : null;
    return {
      ...site, siteId, shifts: siteShifts, patrols,
      open: open?.filter(row => id(row.site_id) === siteId),
      openCount: incidentPage ? incidentPage.site_counts[siteId] ?? 0 : null,
      pending: pending.filter(row => id(row.site_id) === siteId),
      dutyCount: onDutyCount(dutyRows?.filter(row => id(row.site_id) === siteId)),
    };
  });

  const patrols = summaries.flatMap(site => (site.patrols || []).map(row => ({...row, site})));
  const ready = key => resources[key]?.status === 'ready';
  const pendingTotal = ready('sites') && ready('shifts') && ready('incidents') &&
    (!current.length || ready('patrols') && summaries.every(site => site.patrols !== null))
    ? incidentPage.counts.total + pending.length + patrols.length : null;

  return {sites: summaries, team: [...team.values()], guards, open, incidentPage, patrols, pendingTotal,
    pending, dutyCount: onDutyCount(dutyRows), zone: shifts?.timezone || incidentPage?.timezone, current};
}

export function guardPhone(guard) {
  for (const value of [guard?.mobile_phone, guard?.phone]) {
    const number = typeof value === 'string' ? value.replace(/[\s().-]/g, '') : '';
    if (/^\+?[0-9]{5,15}$/.test(number)) return 'tel:' + number;
  }
  return null;
}
