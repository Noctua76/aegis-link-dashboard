import {useEffect, useMemo, useRef, useState} from 'react';
import {hasGuardOnDuty} from '../utils/guardDuty';
import {operationalDate,operationalDuration} from '../utils/guardOperational';
import GuardStatus from './GuardStatus';
import GuardDutyPanel from './GuardDutyPanel';
import GuardOperationalHistory from './GuardOperationalHistory';
import GuardOperationsDialog,{workspacePath,workspaceRequest} from './GuardOperationsDialog';
import './GuardsOperations.css';

const tabs = [
  ['duty','On Duty'],['attention','Attention'],['critical','Critical'],['reviews','Shift Review'],['assignments','Assignment Issues'],
];
const reviewKey = row => `${row.site_id}:${row.guard_id}:${row.session_id}:${row.revision}`;
const assignmentKey = row => `${row.site_id}:${row.day}`;
const emptyText = {
  attention:'No current Attention causes.',critical:'No active Critical causes.',
  reviews:'No pending shift reviews.',assignments:'No confirmed assignment issues.',
};

function CategoryCard({title, subtitle, kind, children}) {
  return <article className={`guard-duty-card guard-ops-card guard-ops-${kind}`}>
    <div><h3>{title}</h3>{subtitle&&<p className="guard-ops-site">{subtitle}</p>}</div>
    {children}
  </article>;
}

function CauseCard({row, kind, onHistory, onIncident, canViewIncidents}) {
  const {operational:guard} = row;
  return <CategoryCard title={guard.guard_name||row.guard?.full_name} subtitle={guard.site_name} kind={kind}>
    <p>{guard.causes.length} active {guard.causes.length===1?'cause':'causes'}</p>
    <ul className="guard-ops-causes">{guard.causes.map(cause=><li key={cause.id}>
      <strong>{cause.description}</strong>{cause.site_name&&cause.site_name!==guard.site_name?` · ${cause.site_name}`:''}
      <p>{operationalDate(cause.started_at)} · {operationalDuration(0,Number(cause.assessment_duration_seconds??cause.duration_seconds)*1000)}</p>
      <p>{cause.acknowledged_at?`Acknowledged · ${operationalDate(cause.acknowledged_at)}`:'Unacknowledged'}</p>
      <div className="guard-history-actions">
        {cause.incident_id&&canViewIncidents&&<button className="guard-operational-button" onClick={()=>onIncident(cause.incident_id)}>Live Incident #{cause.incident_id}</button>}
        <button className="guard-operational-button" onClick={()=>onHistory({guard_id:guard.guard_id,site_id:cause.site_id||guard.site_id,
          ...(cause.incident_id?{incident_id:cause.incident_id}:{severity:cause.severity})})}>View History</button>
      </div>
    </li>)}</ul>
  </CategoryCard>;
}

export default function GuardsOperations({duty,operations,apiBase,token,allowed,canManage,canExport,canViewIncidents,onIncident,onPatrols,reviewPageLoading,onReviewPage}) {
  const [selected,setSelected] = useState('duty'),[dialog,setDialog] = useState(null),[history,setHistory] = useState(null);
  const [assignmentPage,setAssignmentPage] = useState(null);
  const [queueError,setQueueError] = useState(''),[loading,setLoading] = useState(false),[notice,setNotice] = useState('');
  const request = useRef(null), tabButtons = useRef({});
  const api=useMemo(()=>({base:apiBase,token}),[apiBase,token]);
  useEffect(()=>()=>request.current?.abort(),[]);
  const seen = new Set();
  const onDuty = duty.guards.filter(guard=>{
    if(!hasGuardOnDuty(guard))return false;
    const id=String(guard.guard_id);
    if(seen.has(id))return false;
    seen.add(id);
    return true;
  });
  const dutyCards = duty.guards.filter(guard=>!hasGuardOnDuty(guard)||onDuty.includes(guard));
  const operationalById = new Map(operations.rows.filter(row=>row.operational).map(row=>[String(row.operational.guard_id),row.operational]));
  const queues = duty.operational?.workspace;
  const reviews = queues?.reviews;
  const counts = {
    duty:duty.hasSnapshot?onDuty.length:null,
    attention:operations.hasConfirmation||operations.attention>0?operations.attention:null,
    critical:operations.hasConfirmation||operations.critical>0?operations.critical:null,
    reviews:Number.isInteger(reviews?.count)?reviews.count:null,
    assignments:Number.isInteger(queues?.assignments?.count)?queues.assignments.count:null,
  };
  if(!operations.verified) {
    for(const category of ['attention','critical','assignments'])if(counts[category]===0)counts[category]=null;
    if(counts.reviews===0 && (duty.status!=='ready' || !duty.reviewWorkspaceConfirmed))counts.reviews=null;
  }
  const assignments = queues?.assignments;
  const assignmentSignature = assignments ? JSON.stringify([assignments.count,assignments.items]) : '';
  const loaded = assignmentPage?.signature === assignmentSignature ? assignmentPage : null;
  const assignmentEntries = [...new Map([...(assignments?.items||[]),...(loaded?.items||[])]
    .map(item=>[assignmentKey(item),item])).values()];
  const nextAssignment = loaded ? loaded.next : assignments?.next;
  const showHistory = (scope=null) => setHistory({scope});
  const open = target => {
    setHistory(null);
    if (target.type==='history'&&target.kind==='operational') {setDialog(null);showHistory();return;}
    setDialog(target);
  };
  const changeTab = (next,focus=false) => {
    if(request.current)request.current.abort();
    request.current=null;setLoading(false);setQueueError('');
    setSelected(next);
    if(focus)tabButtons.current[next]?.focus();
  };
  const arrowKey = event => {
    const index=tabs.findIndex(([key])=>key===selected),last=tabs.length-1;
    const keys={ArrowRight:(index+1)%tabs.length,ArrowLeft:(index+last)%tabs.length,Home:0,End:last};
    if(Object.hasOwn(keys,event.key)){event.preventDefault();changeTab(tabs[keys[event.key]][0],true);}
  };
  const loadMore = async () => {
    if (request.current||!allowed||nextAssignment==null) return;
    const controller=new AbortController();
    request.current=controller;
    setLoading(true);
    setQueueError('');
    try {
      const result=await workspaceRequest(api,`${workspacePath}/queue/assignments?offset=${nextAssignment}`,controller.signal);
      if(!controller.signal.aborted)setAssignmentPage({signature:assignmentSignature,next:result.next,items:[...(loaded?.items||[]),...result.items]});
    } catch {
      if(!controller.signal.aborted)setQueueError('Unable to load additional records. Retry when the server is available.');
    } finally {
      if (request.current===controller) {request.current=null;setLoading(false);}
    }
  };
  const refreshReviews = () => onReviewPage(reviews?.offset ?? 0);
  const finish = (_row,receipt) => {
    refreshReviews();
    setDialog(null);
    setNotice(`Review completed by ${receipt.actor_name}.`);
  };
  const severityCards=operations.rows.filter(row=>row.operational?.severity===selected);
  const severityGuards=[...new Map(severityCards.map(row=>[String(row.operational.guard_id),row])).values()];
  return <section className="guard-duty-section guard-ops" aria-labelledby="guard-duty-title" aria-busy={duty.status==='loading'}>
    <div className="guard-duty-heading"><h2 id="guard-duty-title">Guards &amp; Operations</h2></div>
    <div className="guard-ops-tabs" role="tablist" aria-label="Guards and Operations categories" onKeyDown={arrowKey}>
      {tabs.map(([key,label])=><button ref={node=>{tabButtons.current[key]=node;}} type="button" className={`guard-ops-tab guard-ops-${key}`}
        role="tab" id={`guard-ops-tab-${key}`} aria-controls="guard-ops-cards" aria-selected={selected===key}
        tabIndex={selected===key?0:-1} key={key} onClick={()=>changeTab(key)}>
        {label} · {counts[key]??(duty.status==='loading'?'…':'Unknown')}
      </button>)}
    </div>
    {notice&&<p role="status">{notice}</p>}
    {duty.status==='loading'&&<p role="status">Loading guard duty information…</p>}
    {duty.status!=='loading' && (!operations.verified || duty.status!=='ready')&&
      <p className="guard-duty-notice" role="status">Operational assessment is {duty.hasSnapshot?'unconfirmed. Showing last confirmed data where available.':'unavailable.'}</p>}
    <div id="guard-ops-cards" role="tabpanel" aria-labelledby={`guard-ops-tab-${selected}`} tabIndex={0}>
      <div className="guard-ops-subheading">
        <h3 className="guard-ops-selection">{tabs.find(([key])=>key===selected)[1]}</h3>
        <button className="guard-operational-button" disabled={!allowed} onClick={()=>showHistory()}>View History</button>
      </div>
      {selected==='duty'&&duty.hasSnapshot&&<GuardDutyPanel key={selected} label="On Duty cards">
        {dutyCards.map(guard=><GuardStatus key={hasGuardOnDuty(guard)?`guard:${guard.guard_id}`:`site:${guard.site_id}`} guard={guard}
          operational={operationalById.get(String(guard.guard_id))} verified={operations.verified} summary
          onFocusSeverity={category=>changeTab(category,true)}
          onHistory={guardId=>showHistory({guard_id:guardId})}/>)}
        {dutyCards.length===0&&<GuardStatus guard={null} verified={operations.verified} summary/>}
      </GuardDutyPanel>}
      {(selected==='attention'||selected==='critical')&&(severityGuards.length
        ? <GuardDutyPanel key={selected} label={`${selected} cards`} scrollLabel={`Scroll ${selected} cards`}>{severityGuards.map(row=>
            <CauseCard key={row.operational.guard_id} row={row} kind={selected} canViewIncidents={canViewIncidents} onIncident={onIncident} onHistory={showHistory}/>)}</GuardDutyPanel>
        : <p>{counts[selected]===0?emptyText[selected]:'Current assessment unavailable.'}</p>)}
      {selected==='reviews'&&(reviews?.items?.length
        ? <GuardDutyPanel key={selected} label="Shift Review cards" scrollLabel="Scroll Shift Review cards">{reviews.items.map(row=>
          <CategoryCard key={reviewKey(row)} title={row.guard_name} subtitle={row.site_name} kind="reviews">
            <p>{row.shift_start.slice(0,10)} · {row.shift_start.slice(11,16)}–{row.shift_end.slice(11,16)}</p>
            <dl><dt>Missed patrols</dt><dd>{row.patrol_count}</dd></dl>
            <p>Review pending</p>
            <div className="guard-history-actions">
              <button className="guard-operational-button" onClick={()=>open({type:'review',item:row})}>Review Shift</button>
              <button className="guard-operational-button" onClick={()=>open({type:'review',item:row,viewHistory:true})}>View History</button>
            </div>
          </CategoryCard>)}</GuardDutyPanel>
        : <p>{counts.reviews===0?emptyText.reviews:'Shift review queue unavailable.'}</p>)}
      {selected==='assignments'&&(assignmentEntries.length
        ? <GuardDutyPanel key={selected} label="Assignment Issues cards" scrollLabel="Scroll Assignment Issues cards">{assignmentEntries.map(row=>
          <CategoryCard key={assignmentKey(row)} title={row.site_name} subtitle={row.day} kind="assignments">
            <p>Multiple eligible guard sessions</p><dl><dt>Affected patrols</dt><dd>{row.patrol_count}</dd></dl>
            <div className="guard-history-actions">
              <button className="guard-operational-button" onClick={()=>open({type:'assignment',item:row})}>Investigate</button>
              <button className="guard-operational-button" onClick={()=>open({type:'assignment',item:row,viewHistory:true})}>View History</button>
            </div>
          </CategoryCard>)}</GuardDutyPanel>
        : <p>{counts.assignments===0?emptyText.assignments:'Assignment assessment unavailable.'}</p>)}
      {queueError&&<p role="alert">{queueError}</p>}
      {selected==='assignments'&&nextAssignment!=null&&<button className="guard-operational-button" disabled={loading} onClick={loadMore}>Load more</button>}
      {selected==='reviews'&&(reviews?.previous!=null||reviews?.next!=null)&&<nav className="guard-history-actions" aria-label="Shift Review pages">
        {reviews.previous!=null&&<button className="guard-operational-button" disabled={reviewPageLoading} onClick={()=>onReviewPage(reviews.previous)}>Previous page</button>}
        {reviews.next!=null&&<button className="guard-operational-button" disabled={reviewPageLoading} onClick={()=>onReviewPage(reviews.next)}>Next page</button>}
        {reviewPageLoading&&<span role="status">Refreshing shift reviews…</span>}
      </nav>}
    </div>
    {allowed&&dialog&&<div hidden={!!history}>
      <GuardOperationsDialog key={JSON.stringify([dialog.type,dialog.kind,dialog.item?.session_id,dialog.item?.site_id,dialog.item?.day,dialog.revision,dialog.viewHistory])} dialog={dialog}
        api={api} canManage={canManage} canExport={canExport} onClose={()=>setDialog(null)} onHistory={showHistory}
        onOpen={open} onReceipt={finish} onReviewConfirmed={refreshReviews} onPatrols={onPatrols}/>
    </div>}
    {allowed&&history&&<GuardOperationalHistory key={JSON.stringify(history.scope)} apiBase={apiBase} token={token}
      scope={history.scope} canManage={canManage} canExport={canExport} onClose={()=>setHistory(null)}
      onWorkspaceHistory={kind=>open({type:'history',kind})}/>}
  </section>;
}
