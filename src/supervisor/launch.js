import {useEffect, useState} from 'react';
import {getDashboardSessionToken} from '../utils/dashboardAuth.js';
import {supervisorLink} from './model.js';

export const fullDashboardLink = '#dashboard';

function getLaunchMode() {
  const mobile = navigator.userAgentData?.mobile === true ||
    /\b(?:Android|iPhone|iPod)\b/i.test(navigator.userAgent);
  if (!mobile) return 'desktop';
  return navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches
    ? 'standalone' : 'mobile-tab';
}

function preferenceKey(accountId) {
  return 'aegis-mobile-dashboard-view:' + accountId;
}

function readPreference(accountId) {
  if (!accountId) return null;
  try {
    const view = window.localStorage.getItem(preferenceKey(accountId));
    return view === 'supervisor' || view === 'dashboard' ? view : null;
  } catch {
    return null;
  }
}

export function useSupervisorLaunch({session, ready, authorized, hash}) {
  const [mode] = useState(getLaunchMode);
  const [launch, setLaunch] = useState({token: null, view: null});
  const token = getDashboardSessionToken(session);
  const accountId = session?.user?.id;

  // Decide once for a verified session. A route or manual choice takes over from the launch default.
  if (!token && launch.token) {
    setLaunch({token: null, view: null});
  } else if (ready && token && launch.token !== token) {
    let view = null;
    if (authorized && !hash) {
      if (mode === 'standalone') view = 'supervisor';
      if (mode === 'mobile-tab') view = readPreference(accountId) ?? 'choose';
    }
    setLaunch({token, view});
  } else if (launch.view && (hash || !authorized)) {
    setLaunch({token: launch.token, view: null});
  }

  const useDefault = authorized && !hash && launch.token === token;
  const showChoice = useDefault && launch.view === 'choose';
  const openingSupervisor = useDefault && launch.view === 'supervisor';

  useEffect(() => {
    if (openingSupervisor && !window.location.hash) {
      window.location.replace(supervisorLink());
    }
  }, [openingSupervisor]);

  function rememberView(view) {
    if (!authorized) return;
    setLaunch({token, view: null});
    if (mode === 'mobile-tab' && accountId) {
      try {
        window.localStorage.setItem(preferenceKey(accountId), view);
      } catch {
        // The current navigation still works when storage is unavailable.
      }
    }
  }

  return {showChoice, openingSupervisor, rememberView, showSupervisorEntry: authorized && mode !== 'desktop'};
}
