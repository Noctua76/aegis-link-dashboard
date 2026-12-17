import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {API_BASE_URL} from '../config/api';
import GuardQuestionnaireResponses from '../components/GuardQuestionnaireResponses';
import {nyraScope} from '../components/nyra/nyraLive';
import {getDashboardSessionToken, readDashboardSession} from '../utils/dashboardAuth';
import {createIncidentReportHtml} from '../utils/incidentReportHtml';
import reportLogo from '../assets/aegis-logo.png?inline';
import {defaultIncidentQuery, historySearch, incidentTime, validIncidentPage} from '../utils/liveIncidents';
import './LiveIncidents.css';

const views = [['open', 'Open'], ['active', 'Active'], ['in_progress', 'In Progress'], ['resolved', 'Resolved'], ['sites', 'Site status']];
const titles = {open:'Open incident queue', active:'Active incidents', in_progress:'Investigations in progress', resolved:'Resolved incident history'};
const labels = {active:'Active', in_progress:'In Progress', resolved:'Resolved', normal:'Normal', inactive:'Inactive'};
const reference = incident => incident.reference || `#${incident.id}`;
const unavailable = 'Unavailable';
const failureMessage = 'Resolution could not be confirmed. Your draft is still here. Try again.';
const isDenied = status => status === 401 || status === 403;

function IncidentDialog({title, onClose, children, wide = false}) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (trigger?.isConnected && !trigger.disabled) trigger.focus({preventScroll:true});
    };
  }, []);
  return <dialog ref={dialog} className={`li-dialog${wide ? ' li-dialog-wide' : ''}`} aria-label={title}
    onCancel={event => {event.preventDefault(); onClose();}}>
    <header className="li-section-head"><h2>{title}</h2><button type="button" onClick={onClose}>Close</button></header>
    <div className="li-dialog-body">{children}</div>
  </dialog>;
}

function IncidentBadge({status, children}) {
  return <span className="li-badge" data-status={status}>{children || labels[status]}</span>;
}

function Facts({pairs}) {
  return <dl className="li-facts">{pairs.map(([label, value]) => <div key={label}>
    <dt>{label}</dt><dd>{value ?? unavailable}</dd>
  </div>)}</dl>;
}

const resolutionFields = [
  ['Supervisor', 'Supervisor Name', 'supervisor_name', 'Supervisor Notes', 'supervisor_notes'],
  ['Guard Contact', 'Guard Contact Name', 'guard_contacted_name', 'Additional Guard Information', 'guard_notes'],
  ['Residence Contact', 'Residence Contact Name', 'residence_contacted_name', 'Residence Notes', 'residence_notes'],
  ['Admin Review', null, null, 'Admin Notes', 'admin_notes'],
];

function resolutionBody(form) {
  return {...form, supervisor_notified:true, guard_contacted:true, residence_contacted:true};
}

function IncidentInvestigation({incident, form, entry, onEdit, questionnaire, onLoad, canResolve, confirmed, onConfirm}) {
  const pending = entry?.status === 'pending';
  return <section className="li-investigation incident-resolution-fields" aria-label="Incident investigation">
    {!canResolve && <p className="li-muted">Investigation access · Read-only</p>}
    {resolutionFields.map(([section, nameLabel, name, notesLabel, notes]) => <section key={section} className="li-module">
      <h3>{section}</h3>
      <div className="li-module-body">
        {canResolve && <fieldset disabled={pending}>
          {name && <label>{nameLabel}<input value={form[name]} onChange={event => onEdit(name, event.target.value)} /></label>}
          <label>{notesLabel}<textarea rows={notes === 'admin_notes' ? 4 : 2} value={form[notes]}
            placeholder={notes === 'guard_notes' ? 'Additional information obtained during communication with the guard.' : undefined}
            onChange={event => onEdit(notes, event.target.value)} /></label>
        </fieldset>}
        {section === 'Guard Contact' && <GuardQuestionnaireResponses rows={questionnaire?.rows}
          state={questionnaire?.state} onLoad={onLoad}/>}
      </div>
    </section>)}
    {entry?.error && <p className="li-notice incident-resolution-error" role="alert">{entry.error}</p>}
    {canResolve && <div className="li-actions">
      {entry?.form && <span className="li-muted">Draft kept for this incident</span>}
      <button type="button" className="li-primary resolve-button" disabled={pending || !confirmed}
        aria-busy={pending} onClick={() => onConfirm(incident)}>{pending ? 'Resolving…' : 'Approve & Resolve'}</button>
    </div>}
  </section>;
}

export default function LiveIncidents({scope, session, company, draftStore, query, onQuery, attention, feed, refresh, canResolve, canExport, canAudit, onDenied}) {
  const token = getDashboardSessionToken(session);
  const clients = useRef(new Map());
  const alive = useRef(false);
  const queryRef = useRef(query);
  queryRef.current = query;
  const detailTitle = useRef(null);
  const detailPanel = useRef(null);
  const queueTitle = useRef(null);
  const focusRow = useRef(null);
  const pendingFocus = useRef(null);
  const [detailOnly, setDetailOnly] = useState(false);
  const [drafts, setDrafts] = useState(() => Object.fromEntries(
    Object.entries(draftStore.entries).map(([id, entry]) => [id, entry.status === 'pending'
      ? {...entry, status:'failed', error:failureMessage} : entry])
  ));
  useEffect(() => {draftStore.entries = drafts;}, [drafts, draftStore]);
  const [answers, setAnswers] = useState({});
  const [history, setHistory] = useState(null);
  const [revision, setRevision] = useState(0);
  const [modal, setModal] = useState(null);
  const [activity, setActivity] = useState(null);
  const [notice, setNotice] = useState('');
  const [searchText, setSearchText] = useState(query.search);
  const onDeniedRef = useRef(onDenied);
  onDeniedRef.current = onDenied;

  useLayoutEffect(() => {
    alive.current = true;
    const requests = clients.current;
    return () => {
      alive.current = false;
      requests.forEach(controller => controller.abort());
      requests.clear();
    };
  }, []);

  const scopeCurrent = () => alive.current && !draftStore.revoked && nyraScope(readDashboardSession(), true) === scope;
  const request = async (key, endpoint, {method = 'GET', body, blob = false, acceptConflict = false} = {}) => {
    if (!scopeCurrent() || clients.current.has(key)) return null;
    const controller = new AbortController();
    clients.current.set(key, controller);
    const current = () => scopeCurrent() && clients.current.get(key) === controller;
    let timer;
    try {
      const result = await Promise.race([
        (async () => {
          const response = await fetch(API_BASE_URL + endpoint, {
            method, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store', signal:controller.signal,
            headers:{Authorization:`Bearer ${token}`, ...(body === undefined ? {} : {'Content-Type':'application/json'})},
          });
          let data;
          if (response.ok || acceptConflict && response.status === 409) {
            data = blob ? await response.blob() : await response.json();
          }
          return {response, data};
        })(),
        new Promise((_, reject) => {
          timer = setTimeout(() => { controller.abort(); reject(new Error('Incident request deadline')); }, 15000);
        }),
      ]);
      if (!current()) return null;
      if (isDenied(result.response.status)) {
        draftStore.revoked = true;
        onDeniedRef.current();
        return null;
      }
      return result;
    } catch (error) {
      if (!current()) return null;
      throw error;
    } finally {
      clearTimeout(timer);
      if (clients.current.get(key) === controller) clients.current.delete(key);
    }
  };

  function cancel(key) {
    clients.current.get(key)?.abort();
    clients.current.delete(key);
  }

  const historyKey = query.view === 'resolved' ? historySearch(query) : '';
  useEffect(() => {
    if (!historyKey || feed?.denied) return;
    let disposed = false;
    request('history', '/incidents/history' + historyKey).then(result => {
      if (!result || disposed || !scopeCurrent()) return;
      if (!result.response.ok || result.data?.status !== 'ok' || !validIncidentPage(result.data.history)) throw new Error('Invalid history');
      setHistory({key:historyKey, page:result.data.history, freshness:'current'});
    }).catch(() => {
      if (disposed || !scopeCurrent()) return;
      setHistory(previous => {
        const retained = previous?.key === historyKey ? previous.page : null;
        return {key:historyKey, page:retained, freshness:retained ? 'stale' : 'unavailable'};
      });
    });
    return () => { disposed = true; cancel('history'); };
  }, [historyKey, revision, feed?.denied]);

  const activityOpen = modal?.kind === 'activity';
  useEffect(() => {
    if (!activityOpen || !canAudit || feed?.denied) return;
    let disposed = false;
    async function readActivity() {
      try {
        const result = await request('activity', '/event-logs');
        if (disposed || !result || !scopeCurrent()) return;
        if (!result.response.ok || result.data?.status !== 'ok' || !Array.isArray(result.data.logs)) throw new Error('Invalid activity');
        setActivity({rows:result.data.logs.slice(0, 5), checked:new Date().toISOString(), stale:false});
      } catch {
        if (!disposed && scopeCurrent()) setActivity(previous => ({...previous, stale:true}));
      }
    }
    readActivity();
    const interval = setInterval(readActivity, 5000);
    return () => { disposed = true; clearInterval(interval); cancel('activity'); };
  }, [activityOpen, canAudit, feed?.denied]);

  useEffect(() => {
    if (searchText === query.search) return;
    const current = query;
    const timer = setTimeout(() => {
      if (queryRef.current === current) onQuery({...current, search:searchText, offset:0, focus:null, direct:false});
    }, 275);
    return () => clearTimeout(timer);
  }, [searchText, query]);

  const page = query.view === 'resolved' ? (history?.key === historyKey ? history.page : null) : feed?.data;
  const queueState = query.view === 'resolved' ? (history?.key === historyKey ? history.freshness : 'loading') : feed?.freshness || 'loading';
  const timezone = page?.timezone || feed?.data?.timezone;
  const rows = (page?.items || []).filter(row => query.view === 'resolved' || !['confirmed','conflict'].includes(drafts[row.id]?.status));
  const selectedSummary = rows.find(row => row.id === query.focus);
  const focused = page?.focus?.id === query.focus ? page.focus : null;
  const savedInvestigation = drafts[query.focus];
  const waitingForReceipt = ['failed','pending'].includes(savedInvestigation?.status);
  const incident = query.direct ? focused
    : selectedSummary ? focused || selectedSummary
    : waitingForReceipt ? focused || savedInvestigation.record : null;
  const id = incident?.id;
  const entry = drafts[id];
  const retryResolution = id && entry?.status === 'failed' && entry.attempt && incident.status === 'resolved';
  const confirmed = Boolean(focused && feed?.freshness === 'current');
  const attentionState = attention.freshness;
  const liveStatus = feed?.denied ? 'unavailable' : attentionState;
  const counts = attention.counts;
  const selectedVersion = focused?.status;

  useEffect(() => {
    if ((!query.direct && !(waitingForReceipt && selectedVersion === 'resolved')) || !selectedVersion) return;
    const nextView = selectedVersion === 'resolved' ? 'resolved' : selectedVersion;
    if (nextView !== query.view) {
      setSearchText('');
      onQuery({...defaultIncidentQuery, view:nextView, focus:query.focus, direct:true});
    }
  }, [query.direct, query.view, query.focus, selectedVersion, waitingForReceipt]);

  useLayoutEffect(() => {
    if (!id) return;
    const selection = pendingFocus.current?.id === id ? pendingFocus.current : null;
    if (!selection && !query.direct) return;
    pendingFocus.current = null;
    const mobile = window.matchMedia('(max-width: 850px)').matches;
    if (mobile) {
      setDetailOnly(true);
      detailTitle.current?.focus();
    } else if (selection?.keyboard && document.activeElement === detailPanel.current) {
      detailTitle.current?.focus();
    }
  }, [id, query.direct]);

  function selectView(view) {
    if (query.view === view && !query.focus) return;
    pendingFocus.current = null;
    if (view === 'resolved' || query.view === 'resolved' || view === 'sites') setSearchText('');
    setDetailOnly(false);
    setNotice('');
    const preserve = view !== 'resolved' && query.view !== 'resolved' && view !== 'sites';
    onQuery({...defaultIncidentQuery, view, search:preserve ? query.search : '', site:preserve ? query.site : ''});
  }

  function selectRow(row, keyboard) {
    const mobile = window.matchMedia('(max-width: 850px)').matches;
    focusRow.current = row.id;
    if (query.focus === row.id) {
      if (mobile) setDetailOnly(true);
      if (keyboard || mobile) (detailTitle.current || detailPanel.current)?.focus();
    } else {
      pendingFocus.current = {id:row.id, keyboard};
      // The focused row may unmount while its details are fetched.
      if (keyboard) detailPanel.current?.focus({preventScroll:true});
      onQuery({...query, focus:row.id, direct:false});
    }
  }

  function goBack() {
    pendingFocus.current = null;
    setDetailOnly(false);
    if (query.direct) {
      setSearchText('');
      onQuery(defaultIncidentQuery);
    }
    requestAnimationFrame(() => {
      const row = focusRow.current && document.getElementById(`incident-row-${focusRow.current}`);
      (row || queueTitle.current)?.focus();
    });
  }

  function setFilter(changes) {
    pendingFocus.current = null;
    setDetailOnly(false);
    onQuery({...query, ...changes, offset:0, focus:null, direct:false});
  }

  const currentUser = session.user;
  function formFor(record) {
    return {
      supervisor_name:currentUser.username || '', supervisor_notes:'',
      guard_contacted_name:record.guard_name || '', guard_notes:'',
      residence_contacted_name:record.site_name || '', residence_notes:'', admin_notes:'',
      ...drafts[record.id]?.form,
    };
  }

  async function loadAnswers(incidentId) {
    if (clients.current.has('answers:' + incidentId)) return;
    setAnswers(previous => ({...previous, [incidentId]:{state:'loading'}}));
    try {
      const result = await request('answers:' + incidentId, `/incidents/${incidentId}/guard-responses`);
      if (!result || !scopeCurrent()) return;
      if (!result.response.ok || result.data?.status !== 'ok' || !Array.isArray(result.data.responses)) throw new Error('Invalid answers');
      setAnswers(previous => ({...previous, [incidentId]:{state:'loaded', rows:result.data.responses}}));
    } catch {
      if (scopeCurrent()) setAnswers(previous => ({...previous, [incidentId]:{state:'error'}}));
    }
  }

  async function resolve(record, body, retry = false) {
    const incidentId = record.id;
    const key = 'resolve:' + incidentId;
    if (!canResolve || !scopeCurrent() || clients.current.has(key) || !confirmed || focused.id !== incidentId ||
        (!retry && focused.status !== 'in_progress')) return;
    setModal(null);
    const form = formFor(record);
    setDrafts(previous => ({...previous, [incidentId]:{form, attempt:body, record, status:'pending'}}));
    try {
      const result = await request(key, `/incidents/${incidentId}/resolve`, {method:'POST', body, acceptConflict:true});
      if (!result || !scopeCurrent()) return;
      const {response, data} = result;
      const exact = String(data?.incident_id) === incidentId;
      const success = response.ok && data?.status === 'ok' && data.message === 'Incident resolved' && exact;
      const conflict = response.status === 409 && data?.code === 'INCIDENT_ALREADY_RESOLVED' && exact;
      if (!success && !conflict) throw new Error('Unconfirmed resolution');
      const message = conflict ? 'Another operator resolved this incident. Your changes were not applied.' : 'Incident resolved.';
      setDrafts(previous => ({...previous, [incidentId]:conflict ? {status:'conflict', form, error:message} : {status:'confirmed'}}));
      setNotice(message);
      setSearchText('');
      onQuery({...defaultIncidentQuery, view:'resolved', focus:incidentId, direct:true});
      setRevision(value => value + 1);
      if (queryRef.current.view === 'resolved') refresh();
    } catch {
      if (scopeCurrent()) setDrafts(previous => ({...previous, [incidentId]:{form, attempt:body, status:'failed', record, error:failureMessage}}));
    }
  }

  async function showReport(record, download) {
    const key = download ? 'download' : 'report';
    if (!canExport || clients.current.has(key)) return;
    setNotice('');
    try {
      const result = await request(key, `/incidents/${record.id}/report${download ? '/pdf' : ''}`, {blob:download});
      if (!result || !scopeCurrent() || queryRef.current.focus !== record.id) return;
      if (!result.response.ok || (!download && result.data?.status !== 'ok')) throw new Error('Report unavailable');
      if (!download) {
        setModal({kind:'report', html:createIncidentReportHtml(result.data, session, reportLogo)});
        return;
      }
      const url = URL.createObjectURL(result.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${record.reference || 'incident-report'}.pdf`;
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      if (scopeCurrent() && queryRef.current.focus === record.id) setNotice('Incident report could not be loaded.');
    }
  }

  function renderDetails(record) {
    const form = formFor(record);
    const stored = record.resolution;
    const coordinates = record.latitude != null && record.longitude != null ? `${record.latitude}, ${record.longitude}` : null;
    const showsInvestigation = record.status === 'in_progress';
    return <>
      <header className="li-detail-head">
        <div className="li-actions"><IncidentBadge status={record.status}/>
          <IncidentBadge>{record.priority ? `${record.priority} priority` : 'Priority unavailable'}</IncidentBadge></div>
        <h2 ref={detailTitle} tabIndex={-1}>{record.site_name}</h2>
        <p>{reference(record)} · {record.guard_name || 'Unknown guard'}</p>
      </header>
      <div className="li-detail-body">
        <Facts pairs={[
          ['Triggered', incidentTime(record.triggered_at, timezone)], ['Recorded guard', record.guard_name || 'Unknown'],
          ['Incident location', record.address || coordinates], ['Accuracy', record.accuracy == null ? null : `${record.accuracy} m`],
          ['Battery', record.battery == null ? null : `${record.battery}%`],
          ['Location recorded', incidentTime(record.location_at, timezone)],
        ]}/>
        {coordinates && <a className="li-map" href={`https://www.google.com/maps?q=${encodeURIComponent(coordinates)}`}
          target="_blank" rel="noopener noreferrer">Open Map</a>}
        <section className="li-module"><h3>Alert activity</h3><div className="li-module-body">
          <Facts pairs={[['Trigger', record.triggered_at ? 'Received' : null], ['SMS', record.sms],
            ['Voice', record.voice], ['AI Intake', record.ai_summary], ['Escalation', record.needs_support ? 'Supervisor required' : null]]}/>
        </div></section>
        {showsInvestigation && <IncidentInvestigation key={id} incident={record} form={form} entry={entry} canResolve={canResolve}
          confirmed={confirmed} questionnaire={answers[id]} onLoad={() => loadAnswers(id)}
          onEdit={(field, value) => setDrafts(previous => ({...previous, [id]:{
            ...previous[id], form:{...form, [field]:value},
          }}))}
          onConfirm={() => setModal({kind:'resolve', record, body:resolutionBody(form)})}/>}
        {record.status === 'resolved' && <>
          <Facts pairs={[
            ['Resolved', incidentTime(record.resolved_at, timezone)], ['Approved by', stored?.approved_by],
            ['Supervisor', stored?.supervisor_name], ['Supervisor notes', stored?.supervisor_notes],
            ['Guard contact', stored?.guard_contacted_name], ['Guard notes', stored?.guard_notes],
            ['Residence contact', stored?.residence_contacted_name], ['Residence notes', stored?.residence_notes],
            ['Admin notes', stored?.admin_notes],
          ]}/>
          {canExport && <div className="li-actions">
            <button type="button" onClick={() => showReport(record, false)}>Preview Report / Print</button>
            <button type="button" onClick={() => showReport(record, true)}>Download PDF</button>
          </div>}
          {entry?.status === 'conflict' && <p className="li-notice incident-resolution-error" role="alert">{entry.error}</p>}
          {entry?.form && ['conflict','failed','pending'].includes(entry.status) && <details className="li-module">
            <summary>Your unsaved draft</summary>
            <div className="li-module-body"><Facts pairs={resolutionFields.map(([section, , , , field]) => [section, entry.form[field]])}/></div>
          </details>}
          {retryResolution && canResolve && !feed?.denied && <button type="button"
            onClick={() => setModal({kind:'resolve', record, body:entry.attempt, retry:true})}>Retry confirmation of prior submission</button>}
        </>}
        <button type="button" className={query.direct ? '' : 'li-back'} onClick={goBack}>Back to queue</button>
      </div>
    </>;
  }

  const listControls = [
    ['open','Open incidents',counts?.total], ['active','Active',counts?.active], ['in_progress','In Progress',counts?.inProgress],
  ];
  const readLabel = {
    loading:'Loading live feed', current:counts?.total === 0 ? 'Live feed current · No open incidents' : 'Live feed current',
    stale:'Live feed stale', unavailable:'Live feed unavailable',
  };

  return <section className={`live-incidents${detailOnly && incident ? ' li-detail-only' : ''}`}>
    <header className="aegis-page-header li-heading">
      <div className="aegis-page-heading">
        <p className="li-company">{company}</p>
        <h1 className="aegis-page-title">Live Incidents</h1>
        <p className="aegis-page-subtitle">Monitor alerts, manage investigations and review resolved incidents.</p>
      </div>
      <p className="li-feed" data-status={liveStatus} role="status">{readLabel[liveStatus]}</p>
    </header>
    <div className="li-counts" role="group" aria-label="Open incident counts">
      {listControls.map(([view, label, count]) => <button type="button" key={view} aria-pressed={query.view === view}
        className="li-metric" data-status={view} onClick={() => selectView(view)}><strong>{count ?? '—'}</strong><span>{label}</span></button>)}
    </div>
    {liveStatus === 'stale' && <p className="li-notice" role="status">Last confirmed at {incidentTime(attention.lastConfirmedAt, timezone)}. Resolution is paused until the feed recovers.</p>}
    {liveStatus === 'unavailable' && <p className="li-notice" role="status">Live incident counts could not be confirmed. <button type="button" onClick={refresh}>Retry feed</button></p>}
    {notice && <p className="li-notice" role="status">{notice}</p>}
    <div className="li-toolbar">
      <nav className="li-tabs" aria-label="Incident views">{views.map(([view,label]) =>
        <button type="button" key={view} aria-pressed={query.view === view} onClick={() => selectView(view)}>{label}</button>)}</nav>
      {canAudit && !feed?.denied && <button type="button" onClick={() => setModal({kind:'activity'})}>Recent Alert Activity</button>}
    </div>
    {query.view === 'sites' ? <section className="li-panel">
      <header className="li-section-head"><h2>Site status</h2></header>
      {!page ? <p className="li-empty" role="status">{queueState === 'loading' ? 'Loading site status…' : 'Site status could not be confirmed.'}</p>
        : page.sites.map(site => {
          const count = page.site_counts[site.id] || 0;
          return <div key={site.id} className="li-site-row"><div><strong>{site.name}</strong><p>{site.location}</p></div>
            <div className="li-actions">
              <IncidentBadge status={site.status !== 'active' ? 'inactive' : count ? 'active' : 'normal'}>
                {site.status !== 'active' ? 'Inactive' : count ? 'Open incidents' : 'Normal'}
              </IncidentBadge>
              <button type="button" onClick={() => onQuery({...defaultIncidentQuery, site:String(site.id)})}>
                {count} open · View queue
              </button>
            </div></div>;
        })}
    </section> : <div className="li-layout">
      <section className="li-panel li-queue" aria-label={titles[query.view]}>
        <header className="li-section-head">
          <h2 ref={queueTitle} tabIndex={-1}>{titles[query.view]}</h2>
          {page && <span role="status">{page.total} result{page.total === 1 ? '' : 's'}</span>}
        </header>
        <div className="li-filters">
          <input type="search" aria-label="Search by site, guard or incident reference" maxLength={120}
            placeholder="Search site, guard or reference" value={searchText} onChange={event => setSearchText(event.target.value)} />
          <select aria-label="Filter by site" value={query.site} onChange={event => setFilter({site:event.target.value})}>
            <option value="">All sites</option>
            {(page?.sites || (query.view !== 'resolved' ? feed?.data?.sites : []) || []).map(site =>
              <option key={site.id} value={site.id}>{site.name}{site.status === 'archived' ? ' · Archived' : ''} · #{site.id}</option>)}
          </select>
          {query.view === 'resolved' && <label>Resolved date{timezone && ` (${timezone})`}<input type="date" value={query.date}
            onChange={event => setFilter({date:event.target.value})} /></label>}
          {(query.search || query.site || query.date || searchText) && <button type="button" onClick={() => {
            setSearchText(''); setFilter({search:'',site:'',date:''});
          }}>Clear filters</button>}
        </div>
        {queueState === 'loading' && <p className="li-empty" role="status">Loading {query.view === 'resolved' ? 'incident history' : 'incidents'}…</p>}
        {queueState === 'unavailable' && <p className="li-empty" role="status">Results could not be confirmed. <button type="button"
          onClick={query.view === 'resolved' ? () => setRevision(value => value + 1) : refresh}>Retry</button></p>}
        {queueState === 'stale' && <p className="li-notice" role="status">Showing the last confirmed results for these filters.</p>}
        {page && rows.length === 0 && <p className="li-empty">
          {page.total ? 'There are no incidents on this page.' : 'No incidents match the current filters.'}
        </p>}
        <ul className="li-rows">{rows.map(row => <li key={row.id}><button type="button" id={`incident-row-${row.id}`}
          className="li-row" aria-current={row.id === query.focus ? 'true' : undefined} onClick={event => selectRow(row, event.detail === 0)}>
          <span><strong>{row.site_name}</strong><small>{reference(row)} · {row.guard_name || 'Unknown guard'}</small></span>
          <span><IncidentBadge status={row.status}/><small>{row.priority || 'Priority unavailable'} · {incidentTime(
            row.status === 'resolved' ? row.resolved_at : row.triggered_at, timezone)}</small></span>
        </button></li>)}</ul>
        {(page?.previous !== null && page?.previous !== undefined || page?.next != null) && <div className="li-pagination">
          <button type="button" disabled={page.previous === null} onClick={() => onQuery({...query, offset:page.previous, focus:null, direct:false})}>Previous</button>
          <button type="button" disabled={page.next === null} onClick={() => onQuery({...query, offset:page.next, focus:null, direct:false})}>Next</button>
        </div>}
      </section>
      <section ref={detailPanel} tabIndex={-1} className="li-panel li-detail" data-status={incident?.status} aria-label="Selected incident">
        {incident && !feed?.denied ? renderDetails(incident) : query.focus
          ? <div className="li-empty"><p role="status">{queueState === 'loading' ? 'Loading incident…' : 'Unable to confirm this incident.'}</p>
            <button type="button" onClick={goBack}>Back to queue</button></div>
          : <p className="li-empty">Select an incident to see its details.</p>}
      </section>
    </div>}
    {modal?.kind === 'resolve' && <IncidentDialog title="Approve & Resolve" onClose={() => setModal(null)}>
      <p>Confirm resolution for <strong>{reference(modal.record)}</strong> at <strong>{modal.record.site_name}</strong>.</p>
      <Facts pairs={[['Supervisor notified', modal.body.supervisor_name || 'Confirmed'], ['Guard contacted', modal.body.guard_contacted_name || 'Confirmed'],
        ['Residence contacted', modal.body.residence_contacted_name || 'Confirmed']]}/>
      <div className="li-actions"><button type="button" onClick={() => setModal(null)}>Cancel</button>
        <button type="button" className="li-primary" disabled={!canResolve || !confirmed}
          onClick={() => resolve(modal.record, modal.body, modal.retry)}>Confirm resolution</button></div>
    </IncidentDialog>}
    {modal?.kind === 'report' && <IncidentDialog title="Incident Report Preview" wide onClose={() => setModal(null)}>
      <iframe title="Incident Report Preview" sandbox="allow-scripts allow-modals" referrerPolicy="no-referrer"
        className="report-preview-frame" srcDoc={modal.html}/>
    </IncidentDialog>}
    {activityOpen && canAudit && <IncidentDialog title="Recent Alert Activity" onClose={() => {setModal(null);setActivity(null);}}>
      <p className="li-muted">Dashboard test alerts and escalation activity</p>
      {!activity && <p role="status">Loading recent alert activity…</p>}
      {activity?.stale && <p role="status">Latest alert activity could not be confirmed.</p>}
      {activity?.rows?.length === 0 && <p>No recent activity.</p>}
      {activity?.rows?.map((row, index) => <Facts key={row.id || `${row.created_at}:${index}`} pairs={[
        ['Event', row.event_type], ['Source', row.source], ['Status', row.status], ['Time', incidentTime(row.created_at, timezone)],
        ['SMS sent / failed', `${row.sms_sent ?? '—'} / ${row.sms_failed ?? '—'}`], ['Voice status', row.voice_status],
      ]}/>)}
    </IncidentDialog>}
  </section>;
}
