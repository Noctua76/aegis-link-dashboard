import { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { readDashboardSession, getDashboardAuthHeaders, hasDashboardPermission } from '../../utils/dashboardAuth.js';
import { LiveVideoContext } from '../shift-video/LiveVideoContext.js';
import { apiFor, LiveViewer, videoIdentity } from '../shift-video/ShiftReportVideo.jsx';
import { canReceiveNyraLive, createNyraTracker, nyraScope, parseNyraFeed, nyraSeenKey, confirmedLive } from './nyraLive.js';
import { createNyraTone, nyraSoundKey, readNyraSound, saveNyraSound } from './nyraTone.js';
import Nyra from './Nyra.jsx';

const empty = scope => ({ scope, captures: [], cards: [], enabled: false, available: false, complete: false, loading: true, error: '' });

export default function LiveVideoProvider({ children, baseUrl, session, ready, onOpenReport }) {
  const identity = videoIdentity(session), scope = nyraScope(session, ready);
  const allowed = canReceiveNyraLive(session, ready);
  const tracker = useMemo(() => createNyraTracker({key:nyraSeenKey(session)}), [scope]);
  const soundKey = nyraSoundKey(session);
  const tone = useMemo(() => createNyraTone(undefined, {
    lockName: nyraSeenKey(session), wanted: readNyraSound(soundKey), persist: value => saveNyraSound(soundKey, value),
    canPlay: () => allowed && scope === nyraScope(readDashboardSession(), ready),
  }), [scope, soundKey, allowed, ready]);
  const api = useMemo(() => apiFor(baseUrl, session, identity), [baseUrl, identity]);
  const [snapshot, setSnapshot] = useState(() => empty(scope)), [selected, setSelected] = useState(null);
  const refresh = useRef(() => {}), refreshFromHint = useRef(() => {});
  const [notice, setNotice] = useState(null);
  const [, recheckStorage] = useState(0);
  const current = scope === nyraScope(readDashboardSession(), ready);
  const state = current && snapshot.scope === scope ? snapshot : empty(scope);
  const soundAvailable = allowed && current && !state.denied && (state.enabled || state.loading);
  const companyId = session?.user?.effective_company_id ?? session?.user?.company_id;

  useEffect(() => {
    const changed = event => { if (!event.key || event.key === 'aegis-current-user') recheckStorage(n => n + 1); };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, []);
  useEffect(() => () => tone.close(), [tone]);
  useEffect(() => {
    if (!soundAvailable) return;
    const unlock = event => {
      // The sound toggle handles its own gesture, so choosing mute cannot flush a pending tone.
      if (!event.target?.closest?.('.nyra-icon-button[aria-pressed], .nyra-test-sound')) void tone.unlock();
    };
    const preference = event => {
      if (event.key === soundKey || !event.key) tone.setPreference(readNyraSound(soundKey), false);
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    window.addEventListener('storage', preference);
    return () => {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
      window.removeEventListener('storage', preference);
    };
  }, [tone, soundKey, soundAvailable]);
  useEffect(() => {
    if (!allowed || !current) {
      tracker.clear(); tone.pause(); setSelected(null); setNotice(null);
      setSnapshot({ ...empty(scope), loading: false });
    }
  }, [scope, allowed, current, tracker, tone]);
  useEffect(() => {
    if (!allowed || !current) return;
    let active = true, busy = false, denied = false, dirty = false, after = null, scan = new Map();
    let hintTimer = null, pollTimer = null;
    const schedulePoll = () => {
      clearTimeout(pollTimer);
      if (!active || denied) return;
      pollTimer = setTimeout(function pollInbox() { return load(); }, 5000);
    };
    const scheduleHintRefresh = () => {
      if (!active || denied || hintTimer !== null) return;
      hintTimer = setTimeout(() => {
        hintTimer = null;
        void load(true);
      }, 200);
    };
    const abort = new AbortController();
    const isCurrent = () => active && scope === nyraScope(readDashboardSession(), ready);
    const load = async (changed = false) => {
      if (!active || denied) return;
      if (busy) {
        if (changed) dirty = true;
        return;
      }
      if (!changed && hintTimer !== null) return;
      clearTimeout(hintTimer); clearTimeout(pollTimer);
      hintTimer = null;
      if (!isCurrent()) {
        tracker.clear(); tone.pause(); setSelected(null); setNotice(null);
        if (active) setSnapshot({ ...empty(scope), loading: false, error: 'Η συνεδρία ή η εταιρεία άλλαξε.' });
        return;
      }
      busy = true;
      const request = new AbortController(), cancel = () => request.abort();
      const deadline = setTimeout(cancel, 10000);
      abort.signal.addEventListener('abort', cancel, { once: true });
      try {
        let out, updates;
        for (let page=0;page<4;page++) {
          const data=await api('/shift-reports/video/inbox'+(after?'?after='+encodeURIComponent(after):''), { signal: request.signal });
          out=parseNyraFeed(data,companyId);
          if (!isCurrent()) return;
          for(const c of out.captures)scan.set(c.id,c);
          after=data.next||null;
          updates=tracker.observe(after?out.captures:[...scan.values()],out.enabled,{complete:!after});
          setSnapshot({scope,...out,captures:updates.cards,cards:updates.cards,available:true,complete:!after,loading:false,error:''});
          if(updates.newLive.length)setNotice({scope,id:updates.newLive.at(-1)});
          if (out.enabled) tone.setCalls(updates.cards.filter(c=>confirmedLive(c)&&!c.first_viewed_at).map(c=>c.id));
          else tone.pause();
          if(!after){scan=new Map();break;}
        }
        if(!out.enabled){setSelected(null);setNotice(null);}
      } catch (error) {
        if (!isCurrent()) return;
        after = null; scan = new Map();
        if ([401, 403].includes(error.status)) {
          denied = true; tracker.clear(); tone.pause(); setSelected(null); setNotice(null);
          setSnapshot({ ...empty(scope), denied: true, loading: false, error: 'Η πρόσβαση στη ζωντανή εικόνα δεν είναι διαθέσιμη.' });
        } else {
          tone.setCalls([]);
          setSnapshot(previous => ({ ...(previous.scope === scope ? previous : empty(scope)), scope,
            available: false, complete: false, loading: false, error: 'Η κατάσταση μετάδοσης δεν είναι επιβεβαιωμένη. Αναμένεται επανασύνδεση.' }));
        }
      } finally {
        clearTimeout(deadline);
        abort.signal.removeEventListener('abort', cancel);
        busy = false;
        if (dirty) {
          dirty = false;
          scheduleHintRefresh();
        }
        schedulePoll();
      }
    };
    refresh.current = () => load(true);
    refreshFromHint.current = scheduleHintRefresh;
    void load();
    return () => {
      active = false; abort.abort(); clearTimeout(pollTimer); clearTimeout(hintTimer); tracker.clear();
      refresh.current = () => {}; refreshFromHint.current = () => {};
    };
  }, [api, scope, allowed, current, companyId, ready, tracker, tone]);

  useEffect(()=>{
    if(!allowed||!current)return;
    const abort=new AbortController();let retry;
    const connect=async()=>{
      try{
        const response=await fetch(baseUrl+'/shift-reports/video/hints',{headers:getDashboardAuthHeaders(session),signal:abort.signal,cache:'no-store',redirect:'error'});
        if(!response.ok||!response.body)return;
        const reader=response.body.getReader(),decoder=new TextDecoder();let pending='';
        while(!abort.signal.aborted){const {done,value}=await reader.read();if(done)break;pending+=decoder.decode(value,{stream:true});if(pending.length>8192)throw Error('NYRA_HINT_INVALID');let end;while((end=pending.indexOf('\n\n'))>=0){const event=pending.slice(0,end);pending=pending.slice(end+2);if(event.includes('event: refresh'))refreshFromHint.current();}}
      }catch{/* five-second authenticated polling remains authoritative */}
      if(!abort.signal.aborted)retry=setTimeout(connect,5000);
    };
    void connect();return()=>{abort.abort();clearTimeout(retry);};
  },[baseUrl,identity,allowed,current]);
  const acknowledge=useCallback(async capture=>{
    if(!allowed||!current)return;
    if(capture.report_status==='NEW')await api('/shift-reports/'+capture.report_id+'/read',{method:'PATCH'});
    await api('/shift-reports/'+capture.report_id+'/acknowledge',{method:'PATCH'});
    await refresh.current();
  },[api,allowed,current]);
  const canAcknowledge=hasDashboardPermission(session?.user,'shift_reports.acknowledge');
  const openViewer = useCallback(capture => {
    if (!allowed || !current || state.denied || scope !== nyraScope(readDashboardSession(), ready)) return;
    const fresh = state.captures.find(c => c.id === capture.id);
    if (!fresh || fresh.recording_state === 'STOPPED') return;
    setSelected({ scope, capture: fresh });
  }, [allowed, current, scope, ready, state.denied, state.captures]);
  const openReport = useCallback(capture => {
    if (!allowed || !current || state.denied || scope !== nyraScope(readDashboardSession(), ready)) return;
    const known = state.cards.find(c => c.id === capture.id);
    if (known?.recording_state !== 'STOPPED' || !/^[1-9]\d*$/.test(String(known.report_id || ''))) return;
    onOpenReport?.(String(known.report_id));
  }, [allowed, current, scope, ready, state.denied, state.cards, onOpenReport]);
  const context = { ...state, allowed: allowed && current && !state.denied, openViewer };
  return <LiveVideoContext.Provider value={context}>
    {children}
    {createPortal(<>
      <Nyra key={scope} {...state} allowed={allowed && current && !state.denied} tone={tone} onView={openViewer}
        newLiveId={notice?.scope === scope ? notice.id : null} onOpenReport={openReport} onAcknowledge={canAcknowledge?acknowledge:null} />
      {allowed && current && !state.denied && selected?.scope === scope && <LiveViewer capture={selected.capture} api={api} onClose={() => setSelected(null)} />}
    </>, document.body)}
  </LiveVideoContext.Provider>;
}
