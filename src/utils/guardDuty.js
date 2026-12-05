export function hasGuardOnDuty(guard) {
  return typeof guard?.full_name === "string" && guard.full_name.trim().length > 0;
}

export function countGuardsOnDuty(guards) {
  return guards.filter(hasGuardOnDuty).length;
}

export function guardLoginTime(value) {
  if (!value) return "Unknown";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unknown" : date.toLocaleTimeString();
}
