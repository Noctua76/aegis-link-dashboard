import GuardShiftSummary from './GuardShiftSummary';
import { useCallback, useEffect, useRef, useState } from 'react';
import SettingsOverlay from './SettingsOverlay';
import { operationalDate, operationalDuration } from '../utils/guardOperational';

export default function GuardOperationalHistory({ apiBase, token, initialGuard, scope, onWorkspaceHistory, canManage, canExport = false, onClose }) {
  const [filters,setFilters]=useState({guard:'',site:'',from:'',to:'',severity:'',state:'',guard_id:initialGuard||'',...scope});
  const [query,setQuery]=useState(filters),[page,setPage]=useState({items:[],next_cursor:null}),[status,setStatus]=useState('loading'),[error,setError]=useState('');
  const [note,setNote]=useState({id:null,text:'',request_id:null}),[busy,setBusy]=useState(false);
  const [technical,setTechnical]=useState(false),[exportBusy,setExportBusy]=useState(false);
  const exportGeneration=useRef(0),exportControllers=useRef(new Set()),exportUrls=useRef(new Set()),exportWindows=useRef(new Set());
  useEffect(()=>{setExportBusy(false);return ()=>{exportGeneration.current++;exportControllers.current.forEach(c=>c.abort());exportUrls.current.forEach(u=>URL.revokeObjectURL(u));exportUrls.current.clear();exportWindows.current.forEach(w=>{try{w.close();}catch{}});exportWindows.current.clear();};},[canExport]);
  const closeRef=useRef(onClose);closeRef.current=onClose;
  const generation=useRef(0),controllers=useRef(new Set()),mounted=useRef(true),mutationKeys=useRef(new Map());
  useEffect(()=>{mounted.current=true;const activeControllers=controllers.current;return()=>{mounted.current=false;activeControllers.forEach(c=>c.abort());};},[]);
  const request=useCallback(async (path,body) => {
    const controller=new AbortController();controllers.current.add(controller);
    const deadline=setTimeout(()=>controller.abort(),10000);
    try {
      const response=await fetch(apiBase+path,{signal:controller.signal,headers:{Authorization:`Bearer ${token}`,...(body?{'Content-Type':'application/json'}:{})},...(body?{method:'POST',body:JSON.stringify(body)}:{})});
      if(response.status===401||response.status===403){if(mounted.current){setPage({items:[],next_cursor:null});setNote({id:null,text:'',request_id:null});closeRef.current();}throw new Error('authorization revoked');}
      const data=await response.json();if(!response.ok||data.status!=='ok')throw new Error('unavailable');return data;
    } finally {clearTimeout(deadline);controllers.current.delete(controller);}
  },[apiBase,token]);
  const load=useCallback(async (cursor=null,selected=query) => {
    const version=++generation.current;setStatus('loading');setError('');
    const params=new URLSearchParams({limit:'20'});
    try {
    for(const [key,value] of Object.entries(selected))if(value)params.set(key,['from','to'].includes(key)?new Date(value).toISOString():value);
    if(cursor)params.set('cursor',cursor);
    const data=await request('/guards/operational/history?'+params);if(!Array.isArray(data.items))throw new Error('invalid history');if(mounted.current&&version===generation.current){setPage(old=>({...data,items:cursor?[...old.items,...data.items]:data.items}));setStatus('ready');}}
    catch {if(mounted.current&&version===generation.current){setStatus('unavailable');setError('History could not be refreshed. Previously loaded entries are retained; they are not current verification.');}}
  },[query,request]);
  useEffect(()=>{load();},[load]); // explicit query changes only; history is never polled
  async function mutate(item,kind) {
    if(!canManage||busy)return;
    const key=kind+':'+item.id;
    if(!mutationKeys.current.has(key))mutationKeys.current.set(key,crypto.randomUUID());
    const body=kind==='notes'?{request_id:note.request_id,note:note.text}:{request_id:mutationKeys.current.get(key)};
    setBusy(true);setError('');
    try {await request(`/guards/operational/history/${item.id}/${kind}`,body);if(!mounted.current)return;mutationKeys.current.delete(key);setNote({id:null,text:'',request_id:null});await load();}
    catch {if(mounted.current)setError('Action not confirmed. Retry safely; acknowledgement does not resolve an operational cause.');}
    finally {if(mounted.current)setBusy(false);}
  }
  async function moreActions(item) {
    setBusy(true);setError('');
    try {const result=await request(`/guards/operational/history/${item.id}/actions?before=${encodeURIComponent(item.actions.at(-1)?.id||'')}`);if(mounted.current)setPage(old=>({...old,items:old.items.map(h=>h.id===item.id?{...h,actions:[...h.actions,...result.items],actions_more:!!result.next_cursor}:h)}));}
    catch {if(mounted.current)setError('Additional actions are unavailable.');}finally{if(mounted.current)setBusy(false);}
  }
  async function exportReport(item=null,show=false) {
    if(!canExport||exportBusy)return;
    const version=exportGeneration.current,controller=new AbortController();exportControllers.current.add(controller);
    const preview=show?window.open('','_blank'):null;
    if(show&&!preview){setError('Allow the secure PDF viewer popup to show the report.');exportControllers.current.delete(controller);return;}
    if(preview){preview.opener=null;exportWindows.current.add(preview);}
    const deadline=setTimeout(()=>controller.abort(),60000);setExportBusy(true);setError('');
    try{
      const params=new URLSearchParams({technical:String(technical),disposition:show?'inline':'attachment'});
      if(!item)for(const [key,value] of Object.entries(query))if(value)params.set(key,['from','to'].includes(key)?new Date(value).toISOString():value);
      const path='/guards/operational/history/'+(item?`${item.id}/`:'')+'report/pdf?'+params;
      const response=await fetch(apiBase+path,{signal:controller.signal,headers:{Authorization:`Bearer ${token}`}});
      if(response.status===401||response.status===403){closeRef.current();throw new Error('Report export is not authorized.');}
      if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(response.status===413?'Report exceeds the export limit (50 records, 2,000 actions or 2 MB). Apply narrower filters; no partial report was exported.':data.code==='EXPORT_BUSY'?'Report renderer is busy. Please retry.':'Report could not be generated. Please retry.');}
      if(!response.headers.get('content-type')?.includes('application/pdf'))throw new Error('The server did not return a valid PDF.');
      const blob=await response.blob();if(!mounted.current||version!==exportGeneration.current)return;
      const url=URL.createObjectURL(blob);exportUrls.current.add(url);
      if(show)preview.location.replace(url);
      else{const link=document.createElement('a');link.href=url;link.download=`Aegis-Link-Guard-Operational-${item?.id||'History'}.pdf`;document.body.append(link);link.click();link.remove();}
      setTimeout(()=>{URL.revokeObjectURL(url);exportUrls.current.delete(url);},show?300000:1000);
    }catch(error){preview?.close();if(mounted.current&&version===exportGeneration.current)setError(error.name==='AbortError'?'Report generation was interrupted. Retry safely.':error.message);}
    finally{clearTimeout(deadline);exportControllers.current.delete(controller);if(mounted.current&&version===exportGeneration.current)setExportBusy(false);}
  }
  return <SettingsOverlay onClick={e=>{if(e.target===e.currentTarget&&!busy&&!exportBusy)onClose();}}>
    <div className="guard-history-panel" aria-busy={status==='loading'||busy||exportBusy}>
      <div className="guard-history-heading"><h2>Guard Operational History</h2><button className="guard-operational-button" onClick={onClose} disabled={busy||exportBusy}>Close</button></div>
      <p>UTC records shown in your local time. Acknowledgement records awareness; it does not resolve a cause.</p>
      {onWorkspaceHistory && !scope && <label>Category <select aria-label="History category" value={filters.severity} onChange={event=>{
        const choice=event.target.value;
        if(choice==='reviews'||choice==='assignments')onWorkspaceHistory(choice);
        else {const next={...filters,severity:choice};setFilters(next);setQuery(next);}
      }}><option value="">All operational records</option><option value="normal">On Duty</option><option value="attention">Attention</option><option value="critical">Critical</option><option value="reviews">Shift Review</option><option value="assignments">Assignment Issues</option></select></label>}
      <form className="guard-history-filters" onSubmit={e=>{e.preventDefault();setNote({id:null,text:'',request_id:null});setQuery({...filters});}}>
        <label>Guard<input disabled={!!scope?.guard_id} value={filters.guard} maxLength={120} onChange={e=>setFilters({...filters,guard:e.target.value,guard_id:''})}/></label>
        <label>Site<input disabled={!!scope?.site_id} value={filters.site} maxLength={120} onChange={e=>setFilters({...filters,site:e.target.value})}/></label>
        <label>From<input type="datetime-local" value={filters.from} onChange={e=>setFilters({...filters,from:e.target.value})}/></label>
        <label>To<input type="datetime-local" value={filters.to} min={filters.from||undefined} onChange={e=>setFilters({...filters,to:e.target.value})}/></label>
        <label>Severity<select disabled={!!scope?.severity} value={filters.severity} onChange={e=>setFilters({...filters,severity:e.target.value})}><option value="">All</option><option value="normal">Normal</option><option value="attention">Attention</option><option value="critical">Critical</option></select></label>
        <label>Status<select value={filters.state} onChange={e=>setFilters({...filters,state:e.target.value})}><option value="">All</option><option value="active">Active</option><option value="completed">Completed</option></select></label>
        <button className="guard-operational-button" disabled={busy||status==='loading'}>Apply Filters</button>
      </form>
      {canExport&&<div className="guard-history-export">
        <label><input type="checkbox" checked={technical} onChange={e=>setTechnical(e.target.checked)} disabled={exportBusy}/>Include Technical Details appendix</label>
        <div className="guard-history-actions"><button className="guard-operational-button" disabled={exportBusy||busy} onClick={()=>exportReport(null,true)}>Show Report</button><button className="guard-operational-button" disabled={exportBusy||busy} onClick={()=>exportReport()}>Download PDF</button></div>
        <p>Applied filters · Max 50 records / 2,000 actions / 2 MiB. Narrow filters for larger results; no truncation. Print from the PDF viewer.</p>
      </div>}
      {exportBusy&&<p role="status">Preparing secure PDF report…</p>}
      {initialGuard&&filters.guard_id&&!scope&&<p>Guard #{initialGuard} · <button className="guard-operational-button" onClick={()=>{const all={...filters,guard_id:''};setFilters(all);setQuery(all);}}>All guards, including off duty</button></p>}
      {status==='loading'&&<p role="status">Loading operational history…</p>}
      {error&&<p className="guard-history-error" role="alert">{error}</p>}
      {status==='unavailable'&&<button className="guard-operational-button" onClick={()=>load()}>Retry</button>}
      {status==='ready'&&!page.items.length&&<p>No recorded states match these filters. No history is inferred before activation.</p>}
      {page.items.map(item=><article key={item.id} className={`guard-history-entry guard-history-entry--${item.severity}`}>
        <div className="guard-history-card-heading"><div><h3>{item.guard_name}</h3><p>{item.site_name}</p></div><span className="guard-history-state">{item.operational_state.replaceAll('_',' ').toUpperCase()}</span></div>
        <p className="guard-history-event"><strong>{item.description}</strong> · {item.ended_at?'Completed assessment':'Active assessment'}</p>
        {item.reason_code==='DUTY_SESSION'?<GuardShiftSummary shift={item.shift}/>:<dl className="guard-history-operational-times">
          <div><dt>Event start</dt><dd>{operationalDate(item.source_started_at)}</dd></div>
          <div><dt>Event end</dt><dd>{operationalDate(item.source_ended_at)}</dd></div>
          <div><dt>{item.source_ended_at?'Event duration':'Time since source start'}</dt><dd>{item.source_started_at&&(item.source_ended_at||!item.ended_at)?operationalDuration(item.source_started_at,item.source_ended_at||Date.now()):'Unknown'}</dd></div>
        </dl>}
        <p>Acknowledged {item.acknowledged_at?operationalDate(item.acknowledged_at):'No'}{item.resolution_reason?` · Resolution: ${item.resolution_reason}`:''}</p>
        <details className="guard-history-technical"><summary>Technical Details</summary>
        <p>Session {item.session_id||'Unknown'} · Source {item.source_type||'Unknown'} / {item.source_key||'Unknown'}{item.incident_id?` · Incident #${item.incident_id}`:''} · {item.reason_code}</p>
        <p>Backend observed {operationalDate(item.observed_at || item.started_at)} · {item.ended_at?`Assessment ended ${operationalDate(item.ended_at)}`:'Active'} · Assessment duration {operationalDuration(item.started_at,item.ended_at||Date.now())}</p>
        <p>Source start {operationalDate(item.source_started_at)} · Source end {operationalDate(item.source_ended_at)}</p>
        <p>Actual source duration {typeof item.source_duration_seconds === 'number' ? `${item.source_duration_seconds}s` : 'Unknown — no authoritative completed interval'}{item.source_end_basis ? ` · ${item.source_end_basis.replaceAll('_',' ')}` : ''}</p>
        <p>Source timestamp basis: {item.source_start_basis||'Unknown'} · End basis: {item.source_end_basis||'Unknown'}</p>
        <p>Outbox captured start {operationalDate(item.source_start_captured_at)} · end {operationalDate(item.source_end_captured_at)}</p>
        <p>Backend assessment measures observation, not event duration or card visibility.</p>
        <ol>{(item.actions||[]).map(a=><li key={a.id}>{operationalDate(a.at)} · {a.action} · {a.actor_name||'Backend source monitor'}{a.state?` · ${a.state}`:''}{a.note?`\n${a.note}`:''}</li>)}</ol>
        {item.actions_more&&<button className="guard-operational-button" disabled={busy} onClick={()=>moreActions(item)}>Load earlier actions</button>}
        {item.shift&&<p>Schedule basis: {item.shift.schedule_basis} · Receipt {item.shift.receipt_id||'Unknown'}. Existing punctuality tolerance: {item.shift.tolerance_seconds}s.</p>}
        </details>
        {canExport&&<div className="guard-history-actions"><button className="guard-operational-button" disabled={exportBusy||busy} onClick={()=>exportReport(item,true)}>Show Report</button><button className="guard-operational-button" disabled={exportBusy||busy} onClick={()=>exportReport(item)}>Download PDF</button></div>}
        {canManage&&<div className="guard-history-actions">
          <button className="guard-operational-button" disabled={busy||!!item.acknowledged_at} onClick={()=>mutate(item,'acknowledge')}>{item.acknowledged_at?'Acknowledged':'Acknowledge'}</button>
          <button className="guard-operational-button" disabled={busy} onClick={()=>setNote({id:item.id,text:'',request_id:crypto.randomUUID()})}>Add Note</button>
        </div>}
        {canManage&&note.id===item.id&&<form onSubmit={e=>{e.preventDefault();mutate(item,'notes');}}>
          <label>Administrator note<textarea value={note.text} maxLength={2000} required disabled={busy} onChange={e=>setNote({...note,text:e.target.value,request_id:crypto.randomUUID()})}/></label>
          <p>{note.text.length}/2000</p><button className="guard-operational-button" disabled={busy||!note.text.trim()}>Save Note</button>
        </form>}
      </article>)}
      {page.next_cursor&&<button className="guard-operational-button" disabled={busy||status==='loading'} onClick={()=>load(page.next_cursor)}>Load older states</button>}
    </div>
  </SettingsOverlay>;
}
