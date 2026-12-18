const fallbackZone = "Europe/Athens";

const typeLabels = {
  recurring: "Routine Patrol",
  manual: "Extra Patrol",
  random: "Random Patrol",
};

const statusLabels = {
  scheduled: "Scheduled",
  due_soon: "Due Soon",
  overdue: "Overdue",
  missed: "Missed",
  completed: "Completed",
  completed_late: "Completed Late",
  active: "Active",
  not_scheduled: "Not Scheduled",
};

export const patrolTypeLabel = (type) => typeLabels[type] || "-";
export const patrolStatusLabel = (status) => statusLabels[status] || "-";

export function companyPatrolDate(timezone = fallbackZone, now = new Date()) {
  const date = new Intl.DateTimeFormat("en", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  return ["year", "month", "day"].map(type => date.find(part => part.type === type).value).join("-");
}

export function patrolDateTime(value, timezone = fallbackZone, part = "dateTime") {
  if (!value) return "-";
  // Older history and Random payloads carry a local wall time with no offset.
  // Format that literal value without interpreting it in the browser's zone.
  const wallTime = typeof value === "string" && /^\d{4}-\d{2}-\d{2}T[\d:.]+$/.test(value);
  const timestamp = new Date(wallTime ? `${value}Z` : value);
  if (!Number.isFinite(timestamp.getTime())) return "-";
  const date = { year: "numeric", month: "2-digit", day: "2-digit" };
  const time = { hour: "2-digit", minute: "2-digit" };
  const format = part === "date" ? date : part === "time" ? time : { ...date, ...time, second: "2-digit" };
  return new Intl.DateTimeFormat("el-GR", {
    timeZone: wallTime ? "UTC" : timezone, ...format,
  }).format(timestamp);
}
