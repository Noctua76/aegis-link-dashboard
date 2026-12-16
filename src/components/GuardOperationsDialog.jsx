import {useCallback, useEffect, useRef, useState} from 'react';
import {operationalDate} from '../utils/guardOperational';
import SettingsOverlay from './SettingsOverlay';

export const workspacePath = '/guards/operational/workspace';
const limitMessage = 'Report exceeds the export limits. Apply narrower filters.';

export async function workspaceRequest(api, path, signal, body) {
  const response = await fetch(api.base + path, {signal:AbortSignal.any([signal,AbortSignal.timeout(10000)]),headers:{
    Authorization:`Bearer ${api.token}`,...(body?{'Content-Type':'application/json'}:{}),
  },...(body?{method:'POST',body:JSON.stringify(body)}:{})});
  const data = await response.json();
  if (!response.ok || data.status!=='ok') throw Object.assign(new Error(data.code || 'WORKSPACE_UNAVAILABLE'),{status:response.status});
  return data;
}

const errorText = error => {
  if (error.status===401 || error.status===403) return 'This access no longer permits the requested operation.';
  if (error.message==='SHIFT_REVIEW_CHANGED') return 'The patrol records changed. Refresh the review and check the new revision. Your note is retained.';
  if (error.message==='SHIFT_REVIEW_ALREADY_COMPLETED') return 'Another request completed this revision. Refresh to see the recorded review. Your note is retained.';
  return 'The server did not confirm the request. Retry to recover the result. Your note is retained.';
};
const timestamp = (value, zone) => {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Unknown';
  if (!zone) return operationalDate(value);
  return new Date(value).toLocaleString('en-GB',{timeZone:zone,dateStyle:'medium',timeStyle:'short'});
};
const reviewLabel = item => `${item.shift_start?.slice(0,10)} · ${item.shift_start?.slice(11,16)}–${item.shift_end?.slice(11,16)}`;
const reviewRoute = item => `${workspacePath}/reviews/${item.site_id}/${item.guard_id}/${item.session_id}`;
const assignmentRoute = item => `${workspacePath}/assignments/${item.site_id}/${item.day}`;
const appendQuery = (path, params) => `${path}${path.includes('?')?'&':'?'}${new URLSearchParams(params)}`;

function ReviewContent({data, onHistory, onRevision}) {
  const {review,patrols,notes,revisions,receipt} = data;
  return <>
    <p>{reviewLabel(review)} · {review.timezone} · {review.patrol_count} missed patrols</p>
    {receipt ? <p>Reviewed by {receipt.actor_name} · {timestamp(receipt.at,review.timezone)}</p> : <p>Review pending</p>}
    {patrols.map(patrol=><article className="guard-history-entry" key={patrol.history_id}>
      <h3>{patrol.point_name|| (patrol.point_id?`Checkpoint #${patrol.point_id}`:'Checkpoint unavailable')}</h3>
      <p>{patrol.schedule_type} · {patrol.source_key} · MISSED</p>
      <p>Scheduled {timestamp(patrol.scheduled_at,patrol.timezone)} · Deadline {timestamp(patrol.missed_at,patrol.timezone)}</p>
      <p>{patrol.acknowledged_at?`Acknowledged ${timestamp(patrol.acknowledged_at,patrol.timezone)}`:'Unacknowledged'}</p>
      <button className="guard-operational-button" onClick={()=>onHistory({guard_id:review.guard_id,site_id:review.site_id,session_id:review.session_id,history_id:patrol.history_id})}>Patrol history and notes</button>
    </article>)}
    {(notes.length>0 || revisions.length>0)&&<section><h3>Review activity</h3>
      <ul>{[...notes,...revisions].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)).map(action=>
        <li key={action.id}>{action.actor_name} · {timestamp(action.at,review.timezone)} · {action.note||'Review completed'}
          {revisions.includes(action) && action.revision!==review.revision&&<button className="guard-operational-button" onClick={()=>onRevision(review,action.revision)}>Open revision</button>}
        </li>)}</ul>
    </section>}
  </>;
}

function AssignmentContent({data,onPatrols}) {
  return <>
    {data.items.map(item=><article className="guard-history-entry" key={item.occurrence_id}>
      <h3>{item.point_name||(item.point_id?`Checkpoint #${item.point_id}`:'Checkpoint unavailable')}</h3>
      <p>{item.source_key} · {item.schedule_type} · {timestamp(item.scheduled_at,item.timezone)}</p>
      <p>{item.active?'Multiple eligible guard sessions':'Reassessed'}</p>
      {item.candidates?.length>1 ? <ul>{item.candidates.map(c=><li key={c.session_id}>{c.full_name} · Shift #{c.session_id}</li>)}</ul>
        : item.active && <p>Current candidate evidence is unavailable.</p>}
      {item.candidates_more && <p>More candidate sessions exist.</p>}
    </article>)}
    {data.history.length>0&&<section><h3>Assignment history</h3><ul>{data.history.map(event=>
      <li key={event.id}>Patrol #{event.occurrence_id} · {event.active?'Ambiguity recorded':'Reassessed'} · {operationalDate(event.at)}</li>)}</ul></section>}
    {data.corrections.length>0&&<section><h3>Patrol corrections</h3><ul>{data.corrections.map(event=>
      <li key={event.id}>{event.occurrence_key} · {event.original_value} → {event.corrected_value} · {event.actor_name||`User #${event.corrected_by}`} · {operationalDate(event.corrected_at)} · {event.reason}</li>)}</ul></section>}
    {onPatrols&&<button className="guard-operational-button" onClick={onPatrols}>Open Patrol History</button>}
  </>;
}

function HistoryContent({kind,data,onOpen}) {
  return data.items.map(item=><article className="guard-history-entry" key={kind==='reviews'?`${item.session_id}:${item.revision}`:item.occurrence_id}>
    <h3>{kind==='reviews'?`${item.guard_name} · ${item.site_name}`:item.site_name}</h3>
    <p>{kind==='reviews'?`${reviewLabel(item)} · ${item.patrol_count} missed patrols`:`${item.source_key} · ${timestamp(item.scheduled_at,item.timezone)}`}</p>
    <p>{item.state==='pending'?'Pending':kind==='reviews'?`Reviewed by ${item.actor_name} · ${timestamp(item.reviewed_at,item.timezone)}`:'Reassessed'}</p>
    <button className="guard-operational-button" onClick={()=>onOpen(item)}>{kind==='reviews'?'View review':'Investigate'}</button>
  </article>);
}
const historyFields = {site_id:'',guard_id:'',state:'',from:'',to:''};

export default function GuardOperationsDialog({api,dialog,canManage,canExport,onClose,onHistory,onOpen,onReceipt,onReviewConfirmed,onPatrols}) {
  const [data,setData] = useState(null), [loading,setLoading] = useState(true), [problem,setProblem] = useState('');
  const [draft,setDraft] = useState(''), [busy,setBusy] = useState(false), [filters,setFilters] = useState(historyFields);
  const [applied,setApplied] = useState(historyFields);
  const inFlight = useRef(false), retry = useRef(null), controllers = useRef(new Set()), urls = useRef(new Set());
  const closeButton = useRef(null), previewWindow = useRef(null);
  const confirmedReview = useRef(null), notifyReviewConfirmed = useRef(onReviewConfirmed);
  notifyReviewConfirmed.current = onReviewConfirmed;
  const {type,kind,item,revision} = dialog;
  const isReview = type==='review', isHistory = type==='history';
  const base = isReview?reviewRoute(item):isHistory?`${workspacePath}/history/${kind}`:assignmentRoute(item);
  const select = isHistory?Object.fromEntries(Object.entries(applied).filter(([,v])=>v).map(([k,v])=>[k,k==='from'||k==='to'?new Date(v).toISOString():v])):revision?{revision}:{};
  const query = new URLSearchParams(select).toString();
  const path = query?`${base}?${query}`:base;
  const load = useCallback(async (next=null) => {
    const controller = new AbortController();
    const pending = controllers.current;
    pending.add(controller);
    setLoading(true);
    setProblem('');
    try {
      const result = await workspaceRequest(api,next===null?path:appendQuery(path,{offset:next}),controller.signal);
      if (controller.signal.aborted) return;
      if (isReview && !revision && result.receipt?.id && result.receipt.revision===result.review?.revision &&
          confirmedReview.current!==result.receipt.id) {
        confirmedReview.current=result.receipt.id;
        notifyReviewConfirmed.current();
      }
      setData(previous=>{
        if(next===null || !previous) return result;
        if(result.review?.revision!==previous.review?.revision) return result;
        const listKeys = isReview?['patrols','notes','revisions']:isHistory?['items']:['items','history','corrections'];
        return {...result,...Object.fromEntries(listKeys.map(key=>[key,[...new Map([...previous[key],...result[key]].map(value=>[
          value.history_id??value.id??value.occurrence_id??`${value.session_id}:${value.revision}`,value,
        ])).values()]]))};
      });
    } catch (error) {
      if (!controller.signal.aborted) {
        if(error.status===401||error.status===403||error.status===404)setData(null);
        setProblem(errorText(error));
      }
    } finally {pending.delete(controller);if(!controller.signal.aborted)setLoading(false);}
  },[api,path,isReview,isHistory,revision]);
  useEffect(()=>{
    const active = controllers.current, activeUrls = urls.current;
    closeButton.current?.focus();
    return ()=>{
      active.forEach(c=>c.abort());
      activeUrls.forEach(url=>URL.revokeObjectURL(url));
      previewWindow.current?.close();
    };
  },[]);
  useEffect(()=>{
    load();
    const active=controllers.current;
    return ()=>active.forEach(c=>c.abort());
  },[load]);
  const mutate = async action => {
    if (!canManage || inFlight.current || !data || data.receipt) return;
    if (retry.current?.action!==action||retry.current?.note!==draft||retry.current?.revision!==data.review.revision) {
      retry.current={action,note:draft,revision:data.review.revision,request_id:crypto.randomUUID()};
    }
    const controller = new AbortController();
    controllers.current.add(controller);
    inFlight.current = true;
    setBusy(true);
    setProblem('');
    try {
      const result = await workspaceRequest(api,base,controller.signal,retry.current);
      if (controller.signal.aborted) return;
      if (!result.receipt?.id || result.receipt.action!==action || result.receipt.revision!==retry.current.revision) throw new Error('RECEIPT_REQUIRED');
      retry.current=null;
      setDraft('');
      if (action==='completed') onReceipt(data.review,result.receipt);
      else await load();
    } catch (error) {
      if (!controller.signal.aborted) {
        if(error.status===401||error.status===403||error.status===404)setData(null);
        setProblem(errorText(error));
      }
    } finally {
      controllers.current.delete(controller);
      inFlight.current=false;
      if(!controller.signal.aborted)setBusy(false);
    }
  };
  const exportPdf = async show => {
    if (inFlight.current || !canExport) return;
    const viewer = show?window.open('','_blank'):null;
    if(show && !viewer) {setProblem('Allow the PDF viewer popup to show the report.');return;}
    if(viewer){viewer.opener=null;previewWindow.current=viewer;}
    const controller=new AbortController();
    controllers.current.add(controller);
    inFlight.current=true;
    setBusy(true);
    setProblem('');
    try {
      const parameters = {...select,disposition:show?'inline':'attachment'};
      if(isReview&&data?.receipt)parameters.revision=data.review.revision;
      const response=await fetch(api.base+appendQuery(base+'/pdf',parameters),{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(60000)]),headers:{Authorization:`Bearer ${api.token}`}});
      if(!response.ok)throw Object.assign(new Error('PDF_UNAVAILABLE'),{status:response.status});
      if(!response.headers.get('content-type')?.includes('application/pdf'))throw new Error('INVALID_PDF');
      const blob=await response.blob();
      if(controller.signal.aborted)return;
      const url=URL.createObjectURL(blob);
      urls.current.add(url);
      if(viewer) {viewer.location.replace(url);previewWindow.current=null;}
      else {const link=document.createElement('a');link.href=url;link.download='Aegis-Link-Operations.pdf';link.click();}
      setTimeout(()=>{URL.revokeObjectURL(url);urls.current.delete(url);},viewer?300000:1000);
    } catch(error) {
      viewer?.close();
      if(!controller.signal.aborted)setProblem(error.status===413?limitMessage:'The secure PDF could not be generated. Try again.');
    } finally {controllers.current.delete(controller);inFlight.current=false;if(!controller.signal.aborted)setBusy(false);}
  };
  const title=dialog.viewHistory?'View History':isReview?'Review Shift':isHistory?'Guard Operational History':'Investigate Assignment Issues';
  return <SettingsOverlay onClick={event=>{if(event.target===event.currentTarget&&!busy)onClose();}}>
    <div className="guard-history-panel" aria-busy={loading||busy}
      onKeyDown={event=>{if(event.key==='Escape'&&!busy)onClose();}}>
      <div className="guard-history-heading"><h2>{title}</h2><button ref={closeButton} className="guard-operational-button" onClick={onClose} disabled={busy}>Close</button></div>
      {isReview&&<h3>{item.guard_name} · {item.site_name}</h3>}
      {!isReview&&!isHistory&&<p>{item.site_name} · {item.day}</p>}
      {isHistory&&<form className="guard-history-filters" onSubmit={event=>{event.preventDefault();setApplied({...filters});}}>
        <label>Category<select value={kind} onChange={event=>onOpen({type:'history',kind:event.target.value})}><option value="operational">Operational records</option><option value="reviews">Shift Review</option><option value="assignments">Assignment Issues</option></select></label>
        <label>Site ID<input type="number" min="1" value={filters.site_id} onChange={event=>setFilters({...filters,site_id:event.target.value})}/></label>
        {kind==='reviews'&&<label>Guard ID<input type="number" min="1" value={filters.guard_id} onChange={event=>setFilters({...filters,guard_id:event.target.value})}/></label>}
        <label>From<input type="datetime-local" value={filters.from} onChange={event=>setFilters({...filters,from:event.target.value})}/></label>
        <label>To<input type="datetime-local" min={filters.from||undefined} value={filters.to} onChange={event=>setFilters({...filters,to:event.target.value})}/></label>
        <label>Status<select value={filters.state} onChange={event=>setFilters({...filters,state:event.target.value})}><option value="">All</option><option value="pending">Pending</option><option value="completed">Completed</option></select></label>
        <button className="guard-operational-button" disabled={loading||busy}>Apply Filters</button>
      </form>}
      {problem&&<p className="guard-history-error" role="alert">{problem}</p>}
      {loading&&<p role="status">Loading operational records…</p>}
      {problem&&!loading&&<button className="guard-operational-button" disabled={busy} onClick={()=>load()}>Refresh</button>}
      {canExport&&data&&<div className="guard-history-actions"><button className="guard-operational-button" disabled={busy||loading} onClick={()=>exportPdf(true)}>Show Report</button><button className="guard-operational-button" disabled={busy||loading} onClick={()=>exportPdf(false)}>Download PDF</button></div>}
      {isReview && data && <ReviewContent data={data} onHistory={onHistory} onRevision={(row,rev)=>onOpen({type:'review',item:row,revision:rev})}/>}
      {isHistory && data && <HistoryContent kind={kind} data={data} onOpen={row=>onOpen(kind==='reviews'?{type:'review',item:row,revision:row.state==='completed'?row.revision:null}:{type:'assignment',item:row})}/>}
      {!isReview&&!isHistory&&data&&<AssignmentContent data={data} onPatrols={onPatrols?()=>onPatrols(item):null}/>}
      {data?.items?.length===0&&<p>No records match.</p>}
      {data?.next!=null&&<button className="guard-operational-button" disabled={loading||busy} onClick={()=>load(data.next)}>Load more</button>}
      {isReview&&canManage&&data&&!dialog.viewHistory&&!revision&&!data.receipt&&<div className="guard-history-note">
        <label>Review note<textarea maxLength={2000} value={draft} disabled={busy} onChange={event=>setDraft(event.target.value)}/></label>
        <div className="guard-history-actions"><button className="guard-operational-button" disabled={busy||loading||!draft.trim()} onClick={()=>mutate('note')}>Save Note</button>
          <button className="guard-operational-button" disabled={busy||loading} onClick={()=>mutate('completed')}>Complete Review</button></div>
      </div>}
    </div>
  </SettingsOverlay>;
}
