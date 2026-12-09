import {isSystemOwner, getDashboardSessionToken} from './dashboardAuth.js';

// Display-only: consume the server-hydrated effective context, never cached names.
export function workspaceIdentityLabel(user, ready) {
  if (!ready || !user) return 'Resolving workspace…';
  if (isSystemOwner(user) && !user.tenant_context_active) return 'System Owner workspace';
  if (user.tenant_context_active && String(user.effective_company_id) !== String(user.tenant_context_company_id)) {
    return 'Operational workspace · Unknown';
  }
  const name = typeof user.effective_company_name === 'string' ? user.effective_company_name.trim() : '';
  return `Operational workspace · ${name || 'Unknown'}`;
}

// A presentation fence, not an authorization decision. Keep the original
// server-hydrated object reference; heartbeat storage merges are not identity evidence.
export function hasVerifiedWorkspaceContext(current, verified) {
  return Boolean(current && verified &&
    getDashboardSessionToken(current) === getDashboardSessionToken(verified) &&
    String(current.user?.id) === String(verified.user?.id) &&
    String(current.user?.effective_company_id) === String(verified.user?.effective_company_id) &&
    current.user?.tenant_context_active === verified.user?.tenant_context_active);
}
