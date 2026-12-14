import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { readDashboardSession } from '../../utils/dashboardAuth.js';
import { LiveVideoContext } from '../shift-video/LiveVideoContext.js';
import { apiFor, LiveViewer, videoIdentity } from '../shift-video/ShiftReportVideo.jsx';
import { canReceiveNyraLive, createNyraTracker, nyraScope, parseNyraFeed } from './nyraLive.js';
import { createNyraTone } from './nyraTone.js';
import Nyra from './Nyra.jsx';

const empty = scope => ({ scope, captures: [], cards: [], enabled: false, available: false, loading: true, error: '' });

export default function LiveVideoProvider({ children, baseUrl, session, ready }) {
  const identity = videoIdentity(session), scope = nyraScope(session, ready);
  const allowed = canReceiveNyraLive(session, ready);
  const tracker = useMemo(() => createNyraTracker(), [scope]);
  const tone = useMemo(() => createNyraTone(), [scope]);
  const api = useMemo(() => apiFor(baseUrl, session, identity), [baseUrl, identity]);
  const [snapshot, setSnapshot] = useState(() => empty(scope)), [selected, setSelected] = useState(null);
  const [, recheckStorage] = useState(0);
  const current = scope === nyraScope(readDashboardSession(), ready);
  const state = current && snapshot.scope === scope ? snapshot : empty(scope);
  const companyId = session?.user?.effective_company_id ?? session?.user?.company_id;

  useEffect(() => {
    const changed = event => { if (!event.key || event.key === 'aegis-current-user') recheckStorage(n => n + 1); };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, []);
  useEffect(() => () => tone.close(), [tone]);
  useEffect(() => {
    if (!allowed || !current) {
      tracker.clear(); tone.disable(); setSelected(null);
      setSnapshot({ ...empty(scope), loading: false });
    }
  }, [scope, allowed, current, tracker, tone]);
  useEffect(() => {
    if (!allowed || !current) return;
    let active = true, busy = false, denied = false;
    const abort = new AbortController();
    const isCurrent = () => active && scope === nyraScope(readDashboardSession(), ready);
    const load = async () => {
      if (busy || denied) return;
      if (!isCurrent()) {
        tracker.clear(); tone.disable(); setSelected(null);
        if (active) setSnapshot({ ...empty(scope), loading: false, error: 'Η συνεδρία ή η εταιρεία άλλαξε.' });
        return;
      }
      busy = true;
      const request = new AbortController(), cancel = () => request.abort();
      const deadline = setTimeout(cancel, 10000);
      abort.signal.addEventListener('abort', cancel, { once: true });
      try {
        const out = parseNyraFeed(await api('/shift-reports/video/live', { signal: request.signal }), companyId);
        if (!isCurrent()) return;
        const updates = tracker.observe(out.captures, out.enabled);
        setSnapshot({ scope, ...out, cards: updates.cards, available: true, loading: false, error: '' });
        if (!out.enabled) { tone.disable(); setSelected(null); }
        for (const _id of updates.newLive) tone.play();
      } catch (error) {
        if (!isCurrent()) return;
        if ([401, 403].includes(error.status)) {
          denied = true; tracker.clear(); tone.disable(); setSelected(null);
          setSnapshot({ ...empty(scope), denied: true, loading: false, error: 'Η πρόσβαση στη ζωντανή εικόνα δεν είναι διαθέσιμη.' });
        } else {
          setSnapshot(previous => ({ ...(previous.scope === scope ? previous : empty(scope)), scope,
            available: false, loading: false, error: 'Η κατάσταση μετάδοσης δεν είναι επιβεβαιωμένη. Αναμένεται επανασύνδεση.' }));
        }
      } finally { clearTimeout(deadline); abort.signal.removeEventListener('abort', cancel); busy = false; }
    };
    void load();
    const timer = setInterval(load, 5000);
    return () => { active = false; abort.abort(); clearInterval(timer); tracker.clear(); };
  }, [api, scope, allowed, current, companyId, ready, tracker, tone]);

  const openViewer = useCallback(capture => {
    if (!allowed || !current || state.denied || scope !== nyraScope(readDashboardSession(), ready)) return;
    const fresh = state.captures.find(c => c.id === capture.id);
    if (!fresh || fresh.recording_state === 'STOPPED') return;
    setSelected({ scope, capture: fresh });
  }, [allowed, current, scope, ready, state.denied, state.captures]);
  const context = { ...state, allowed: allowed && current && !state.denied, openViewer };
  return <LiveVideoContext.Provider value={context}>
    {children}
    {createPortal(<>
      <Nyra key={scope} {...state} allowed={allowed && current && !state.denied} tone={tone} onView={openViewer} />
      {allowed && current && !state.denied && selected?.scope === scope && <LiveViewer capture={selected.capture} api={api} onClose={() => setSelected(null)} />}
    </>, document.body)}
  </LiveVideoContext.Provider>;
}
