import { useEffect, useState } from 'react';
import { API_BASE_URL } from '../config/api';
import { getDashboardSessionToken } from '../utils/dashboardAuth';
export function useOperationalConfig(session) {
  const token = getDashboardSessionToken(session);
  const companyId = Number(session?.user?.effective_company_id || session?.user?.company_id);
  const [state, setState] = useState({ loading: true, data: null });
  useEffect(() => {
    let active = true, pending;
    const load = async () => {
      if (!token || !Number.isSafeInteger(companyId) || companyId <= 0) {
        setState({ loading: false, data: null }); return;
      }
      pending?.abort();
      const controller = new AbortController(); pending = controller;
      const deadline = setTimeout(() => controller.abort(), 10000);
      try {
        const response = await fetch(`${API_BASE_URL}/settings/operational-config`, {
          headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: controller.signal,
        });
        const data = await response.json();
        if (!response.ok || data.status !== 'ok' || data.contract_version !== 1 || data.scope !== 'tenant' || Number(data.company_id) !== companyId) throw new Error('CONFIGURATION_UNAVAILABLE');
        if (active && pending === controller) setState({ loading: false, data });
      } catch {
        if (active && pending === controller) setState({ loading: false, data: null });
      } finally { clearTimeout(deadline); }
    };
    load();
    const timer = setInterval(load, 30000);
    return () => { active = false; pending?.abort(); clearInterval(timer); };
  }, [token, companyId]);
  return state;
}
