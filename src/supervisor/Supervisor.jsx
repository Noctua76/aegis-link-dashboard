import {useEffect, useRef, useState} from 'react';
import aegisLogo from '../assets/aegis-logo.png';
import {guardPhone, makeSupervisorView, siteClock, supervisorLink, supervisorRoute, tabs, unavailable} from './model.js';
import {fullDashboardLink} from './launch.js';
import {useSupervisor} from './useSupervisor.js';
import './Supervisor.css';

const incidentStatus = {active: 'Ενεργό', in_progress: 'Σε εξέλιξη', resolved: 'Κλειστό'};
const priorities = {critical: 'Κρίσιμη προτεραιότητα', high: 'Υψηλή προτεραιότητα',
  medium: 'Μεσαία προτεραιότητα', normal: 'Κανονική προτεραιότητα', low: 'Χαμηλή προτεραιότητα'};
const patrolStatus = {due_soon: 'Πλησιάζει', overdue: 'Εκπρόθεσμη'};
const resourceLabels = {sites: 'Φυλάξεις', shifts: 'Βάρδιες', duty: 'Υπηρεσία φυλάκων', contacts: 'Επικοινωνία',
  patrols: 'Περιπολίες', incidents: 'Ανοιχτά συμβάντα', history: 'Κλειστά συμβάντα'};
const themeKey = 'aegis-supervisor-theme';

function readTheme() {
  try {
    return window.localStorage.getItem(themeKey) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function Arrow({back = false}) {
  return <i className={back ? 'supervisor-chevron supervisor-left' : 'supervisor-chevron'} aria-hidden="true"/>;
}

function Title({headingRef, name, subtitle}) {
  return <header><h1 ref={headingRef} tabIndex={-1}>{name}</h1>{subtitle && <p className="supervisor-page-subtitle">{subtitle}</p>}</header>;
}

function Filters({options, selected, onChange}) {
  return <div className="supervisor-pills" role="group" aria-label="Φίλτρα">
    {options.map(([value, name]) => <button key={value} type="button" className="supervisor-pill"
      aria-pressed={selected === value} onClick={() => onChange(value)}>{name}</button>)}
  </div>;
}

function Row({name, description, status, href}) {
  const contents = <><span className="supervisor-row-main"><strong>{name}</strong>{description && <small>{description}</small>}</span>
    <span className="supervisor-row-end">{status}{href && <Arrow/>}</span></>;
  return href ? <a className="supervisor-item-row" href={href}>{contents}</a> : <div className="supervisor-item-row">{contents}</div>;
}

function IncidentCard({row, zone}) {
  const detail = supervisorLink('incidents', row.id);
  if (row.status === 'resolved') {
    return <Row href={detail} name={row.reference || 'Συμβάν #' + row.id}
      description={[row.site_name, siteClock(row.resolved_at, zone, true)].filter(Boolean).join(' · ')} status="Κλειστό"/>;
  }
  return <a className="supervisor-panic-card" href={detail}>
    <div className="supervisor-alert-top">
      <span className="supervisor-flag"><i className="supervisor-signal" aria-hidden="true"/>{incidentStatus[row.status]}
        {row.priority && ' · ' + (priorities[row.priority.toLowerCase()] || row.priority)}</span>
      <time dateTime={row.triggered_at}>{siteClock(row.triggered_at, zone)}</time>
    </div>
    <h3>{row.reference || 'Συμβάν #' + row.id}</h3>
    <p>{[row.site_name, row.guard_name].filter(Boolean).join(' · ') || unavailable}</p>
    <span className="supervisor-alert-link">Άνοιγμα συμβάντος <Arrow/></span>
  </a>;
}

function Coverage({coverage, zone}) {
  const rows = [['Απαιτούμενες θέσεις', coverage?.required], ['Φύλακες σε υπηρεσία', coverage?.onDuty]];
  return <a className="supervisor-coverage" href={supervisorLink('sites')}>
    <div className="supervisor-coverage-top"><strong>Επιβεβαιωμένη κάλυψη</strong><Arrow/></div>
    {rows.map(([label, count]) => <p key={label}>{label} · {count?.value ?? unavailable}
      {count?.stale && <small> · Τελευταία επιβεβαίωση <RefreshTime at={count.at} zone={zone}/></small>}
    </p>)}
  </a>;
}

function RefreshTime({at, zone}) {
  const instant = new Date(at).toISOString();
  const timezone = zone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  return <time dateTime={instant}>{siteClock(instant, timezone, true)}</time>;
}

function RefreshWarning({resources, refresh, zone}) {
  const entries = Object.entries(resources);
  const stale = entries.filter(([, value]) => value.status === 'stale');
  const missing = entries.filter(([, value]) => value.status === 'unavailable');
  if (!stale.length && !missing.length) return null;
  return <div className="supervisor-notice supervisor-refresh-warning" role="status">
    <strong>{stale.length ? 'Καθυστέρηση ενημέρωσης' : 'Η ενημέρωση δεν ολοκληρώθηκε'}</strong>
    {stale.map(([key, value]) => <p key={key}>{resourceLabels[key]} · Τελευταία επιτυχής ενημέρωση <RefreshTime at={value.at} zone={zone}/></p>)}
    {missing.length > 0 && <p>{unavailable} · {missing.map(([key]) => resourceLabels[key]).join(', ')}</p>}
    <button type="button" onClick={refresh}>Επανάληψη ενημέρωσης</button>
  </div>;
}

function LatestRefresh({resources, zone}) {
  const times = Object.values(resources).map(value => value.at).filter(Boolean);
  return times.length > 0 && <p className="supervisor-updated">
    Τελευταία επιτυχής ενημέρωση <RefreshTime at={Math.max(...times)} zone={zone}/>
  </p>;
}

function PersonRow({person, contacts, guards, zone}) {
  const guard = guards.get(person.guardId);
  const phone = contacts?.status === 'ready' && guard?.active === true ? guardPhone(guard) : null;
  const name = person.name || 'Φύλακας';
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('');
  return <div className="supervisor-person-row">
    <span className={person.pending ? 'supervisor-avatar supervisor-pending' : 'supervisor-avatar'} aria-hidden="true">{initials}</span>
    <span className="supervisor-row-main"><strong>{name}</strong><small>{person.site}</small>
      <small>{person.checkIn ? 'Check-in ' + siteClock(person.checkIn, zone) : person.loggedAt
        ? 'Check-in ' + person.loggedAt + ' (Αθήνα)' : person.pending ? 'Εκκρεμεί επιβεβαίωση έναρξης' : 'Check-in · ' + unavailable}</small>
    </span>
    {phone && <a className="supervisor-call-small" href={phone} aria-label={'Κλήση φύλακα ' + name}>Κλήση</a>}
  </div>;
}

function IncidentPagination({page, setOffset}) {
  if (!page || (page.previous === null && page.next === null)) return null;
  return <nav className="supervisor-pills" aria-label="Σελίδες συμβάντων">
    <button className="supervisor-pill" type="button" disabled={page.previous === null}
      onClick={() => setOffset(page.previous)}>Προηγούμενη</button>
    <button className="supervisor-pill" type="button" disabled={page.next === null}
      onClick={() => setOffset(page.next)}>Επόμενη</button>
  </nav>;
}

function SiteCard({site}) {
  return <article className="supervisor-site-card">
    <div className="supervisor-site-title"><h2>{site.name}</h2><span className="supervisor-site-stat">Απαιτούμενες θέσεις · {unavailable}</span></div>
    <p>Φύλακες σε υπηρεσία · {site.dutyCount ?? unavailable}</p>
    <p className={site.patrols?.length ? 'supervisor-warning' : ''}>Εκκρεμείς περιπολίες · {site.patrols?.length ?? unavailable}</p>
    <p className={site.openCount > 0 ? 'supervisor-urgent' : ''}>Ανοιχτά συμβάντα · {site.openCount ?? unavailable}</p>
    <a className="supervisor-site-link" href={supervisorLink('sites', site.siteId)}>Στοιχεία φύλαξης <Arrow/></a>
  </article>;
}

function SiteDetail({site, view, resources, headingRef, section, setOffset}) {
  return <>
    <Title headingRef={headingRef} name={site.name} subtitle={site.location}/>
    <dl className="supervisor-info">
      <div><dt>Απαιτούμενες θέσεις</dt><dd>{unavailable}</dd></div>
      <div><dt>Φύλακες σε υπηρεσία</dt><dd>{site.dutyCount ?? unavailable}</dd></div>
    </dl>
    <h2 className="supervisor-section-title" data-current-section={section === 'checkins' ? '' : undefined} tabIndex={-1}>Βάρδια και check-in</h2>
    {!site.shifts.length && <p className="supervisor-empty">{resources.shifts?.data ? 'Δεν υπάρχουν στοιχεία τρέχουσας βάρδιας.' : unavailable}</p>}
    {site.shifts.map(shift => <Row key={shift.shift_key} name={shift.shift_label || 'Προγραμματισμένη βάρδια'}
      description={siteClock(shift.shift_start_at, view.zone) + '–' + siteClock(shift.shift_end_at, view.zone)}
      status={shift.check_in_at ? 'Check-in ' + siteClock(shift.check_in_at, view.zone)
        : site.pending.includes(shift) ? 'Εκκρεμεί' : unavailable}/>)}
    <h2 className="supervisor-section-title">Φύλακες</h2>
    {view.team.filter(person => person.siteId === site.siteId).map(person =>
      <PersonRow key={person.key} person={person} {...{contacts: resources.contacts, guards: view.guards, zone: view.zone}}/>)}
    <h2 className="supervisor-section-title" data-current-section={section === 'patrols' ? '' : undefined} tabIndex={-1}>Εκκρεμείς περιπολίες</h2>
    {site.patrols === null ? <p className="supervisor-empty">{unavailable}</p>
      : site.patrols.length === 0 ? <p className="supervisor-empty">Δεν υπάρχουν εκκρεμείς περιπολίες.</p>
        : site.patrols.map(row => <Row key={row.occurrence_key} name={row.point_name || 'Περιπολία'}
          description={[siteClock(row.scheduled_at, row.timezone || view.zone), row.assigned_guard].filter(Boolean).join(' · ')}
          status={patrolStatus[row.status]}/>)}
    <h2 className="supervisor-section-title" data-current-section={section === 'incidents' ? '' : undefined} tabIndex={-1}>Ανοιχτά συμβάντα</h2>
    {site.open?.map(row => <IncidentCard key={row.id} row={row} zone={view.zone}/>)}
    {!site.open?.length && <p className="supervisor-empty">{site.openCount === 0 ? 'Δεν υπάρχουν ανοιχτά συμβάντα.' : view.incidentPage ? 'Δεν υπάρχουν συμβάντα σε αυτή τη σελίδα.' : unavailable}</p>}
    <IncidentPagination page={view.incidentPage} setOffset={setOffset}/>
  </>;
}

function IncidentDetail({row, zone, headingRef, openFullIncidents}) {
  const operator = row.resolution?.approved_by;
  const timeline = [
    [row.resolved_at, operator ? 'Κλείσιμο συμβάντος · ' + operator : 'Κλείσιμο συμβάντος'],
    [row.triggered_at, 'Καταγραφή συμβάντος'],
  ].filter(([at]) => at);
  return <>
    <p className="supervisor-flag">{incidentStatus[row.status]}</p>
    <Title headingRef={headingRef} name={row.reference || 'Συμβάν #' + row.id}
      subtitle={[row.site_name, siteClock(row.triggered_at, zone, true)].filter(Boolean).join(' · ')}/>
    <dl className="supervisor-info">
      <div><dt>Φύλακας</dt><dd>{row.guard_name || unavailable}</dd></div>
      <div><dt>Χειριστής</dt><dd>{operator || unavailable}</dd></div>
      <div><dt>Τελευταίο check-in</dt><dd>{unavailable}</dd></div>
    </dl>
    <h2 className="supervisor-section-title">Χρονολόγιο</h2>
    {timeline.length ? <ol className="supervisor-timeline">{timeline.map(([at, event]) => <li key={event}>
      <time dateTime={at}>{siteClock(at, zone)}</time><span>{event}</span>
    </li>)}</ol> : <p className="supervisor-empty">{unavailable}</p>}
    <a className="supervisor-site-link" href={fullDashboardLink} onClick={openFullIncidents}>Live Incidents στο πλήρες Dashboard <Arrow/></a>
  </>;
}

function CurrentSiteShifts({view, resources}) {
  const [expanded, setExpanded] = useState(false);
  if (!resources.sites?.data) return <p className="supervisor-empty">Φυλάξεις · {unavailable}</p>;
  if (!view.sites.length) return <p className="supervisor-empty">Δεν υπάρχουν επιλέξιμες φυλάξεις.</p>;

  const withShift = view.sites.filter(site => site.shifts.length);
  const ordered = [...withShift, ...view.sites.filter(site => !site.shifts.length)];
  const count = view.sites.length;
  const subtitle = resources.shifts?.data
    ? `${withShift.length} από ${count} φυλάξεις με τρέχουσα βάρδια`
    : 'Τρέχουσες βάρδιες · ' + unavailable;
  return <section className="supervisor-current-shifts" aria-label="Βάρδιες ανά φύλαξη">
    {count > 1 && <p className="supervisor-page-subtitle">{subtitle}</p>}
    <div id="supervisor-current-site-list">
      {(expanded ? ordered : ordered.slice(0, 1)).map(site => <Row key={site.siteId} name={site.name}
        description={site.shifts.length ? site.shifts.map(shift =>
          siteClock(shift.shift_start_at, view.zone) + '–' + siteClock(shift.shift_end_at, view.zone)).join(' · ')
          : resources.shifts?.data ? 'Χωρίς τρέχουσα βάρδια' : 'Τρέχουσα βάρδια · ' + unavailable}/>)}
    </div>
    {count > 1 && <button className="supervisor-more" type="button" aria-expanded={expanded}
      aria-controls="supervisor-current-site-list" onClick={() => setExpanded(value => !value)}>
      {expanded ? 'Σύμπτυξη λίστας' : 'Όλες οι φυλάξεις (' + count + ')'} <Arrow/>
    </button>}
  </section>;
}

function Overview({view, resources, coverage, headingRef}) {
  const {pendingTotal, patrols} = view;
  return <>
    <Title headingRef={headingRef} name="Τώρα"/>
    <CurrentSiteShifts {...{view, resources}}/>
    <div className="supervisor-section-heading"><h2>Χρειάζονται ενέργεια</h2>
      <span>· {pendingTotal === null ? 'Σύνολο μη διαθέσιμο' : pendingTotal === 1 ? '1 εκκρεμότητα' : pendingTotal + ' εκκρεμότητες'}</span>
    </div>
    {view.open?.map(row => <IncidentCard key={row.id} row={row} zone={view.zone}/>)}
    {view.incidentPage?.next != null && <a className="supervisor-site-link" href={supervisorLink('incidents')}>Όλα τα ανοιχτά συμβάντα <Arrow/></a>}
    {view.pending.map(row => <Row key={row.shift_key} name="Βάρδια χωρίς check-in"
      description={row.site_name + ' · Έναρξη ' + siteClock(row.shift_start_at, view.zone)}
      href={supervisorLink('sites', row.site_id, 'checkins')}/>)}
    {patrols.map(row => <Row key={row.occurrence_key} name="Εκκρεμής περιπολία"
      description={row.site.name + ' · ' + siteClock(row.scheduled_at, row.timezone || view.zone)}
      status={patrolStatus[row.status]} href={supervisorLink('sites', row.site.siteId, 'patrols')}/>)}
    {pendingTotal === 0 && <p className="supervisor-quiet-box">Καμία καταγεγραμμένη εκκρεμότητα</p>}
    <Coverage {...{coverage}} zone={view.zone}/>
  </>;
}

function Team({view, resources, headingRef, subtitle}) {
  const [filter, setFilter] = useState('all');
  const [expanded, setExpanded] = useState(false);
  const pending = view.team.filter(person => person.pending);
  const onDuty = view.team.filter(person => person.onDuty);
  const assigned = view.team.filter(person => !person.pending && !person.onDuty);
  const render = people => people.map(person => <PersonRow key={person.key} person={person}
    {...{contacts: resources.contacts, guards: view.guards, zone: view.zone}}/>);
  return <>
    <Title headingRef={headingRef} name="Ομάδα" subtitle={subtitle}/>
    <Filters options={[[ 'all', 'Όλη η βάρδια'], ['onduty', 'Σε υπηρεσία'], ['pending', 'Εκκρεμότητες']]}
      selected={filter} onChange={setFilter}/>
    {filter !== 'onduty' && <>
      <h2 className="supervisor-subheading">Χωρίς επιβεβαιωμένη έναρξη</h2>
      {pending.length ? render(pending) : <p className="supervisor-empty">{resources.shifts?.data ? 'Δεν υπάρχουν καταγεγραμμένες εκκρεμότητες ανάθεσης.' : unavailable}</p>}
    </>}
    {filter !== 'pending' && <>
      <h2 className="supervisor-subheading">Σε υπηρεσία</h2>
      {onDuty.length ? render(filter === 'all' && !expanded ? onDuty.slice(0, 3) : onDuty)
        : <p className="supervisor-empty">{resources.duty?.data ? 'Κανένας φύλακας σε υπηρεσία.' : unavailable}</p>}
      {filter === 'all' && onDuty.length > 3 && <button className="supervisor-more" type="button"
        aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? 'Σύμπτυξη λίστας' : 'Άλλοι ' + (onDuty.length - 3) + ' φύλακες σε υπηρεσία'} <Arrow/>
      </button>}
      {filter === 'all' && assigned.length > 0 && <><h2 className="supervisor-subheading">Άλλες αναθέσεις βάρδιας</h2>{render(assigned)}</>}
    </>}
  </>;
}

function SessionMessage({gate, refresh}) {
  if (gate === 'loading') return <p className="supervisor-empty" role="status">Φόρτωση επιχειρησιακών στοιχείων…</p>;
  if (gate === 'denied') return <p className="supervisor-empty" role="status">Η Προβολή Επόπτη είναι διαθέσιμη σε εξουσιοδοτημένους λογαριασμούς του Demo.</p>;
  return <div className="supervisor-notice" role="status"><strong>{unavailable}</strong>
    <p>Η αρχική ενημέρωση απέτυχε.</p><button type="button" onClick={refresh}>Επανάληψη ενημέρωσης</button>
  </div>;
}

function Settings({headingRef, theme, changeTheme, signingOut, signOut}) {
  return <>
    <Title headingRef={headingRef} name="Ρυθμίσεις"/>
    <fieldset className="supervisor-theme-options">
      <legend>Εμφάνιση</legend>
      {[['light', 'Φωτεινή'], ['dark', 'Σκοτεινή']].map(([value, name]) =>
        <label key={value}>
          <input type="radio" name="supervisor-theme" value={value} checked={theme === value}
            onChange={() => changeTheme(value)}/>
          {name}
        </label>)}
    </fieldset>
    <button className="supervisor-logout" type="button" disabled={signingOut}
      onClick={signOut}>Έξοδος</button>
  </>;
}

export default function Supervisor({session, hash, returnToDashboard, openFullIncidents, onLogout}) {
  const route = supervisorRoute(hash);
  const [filter, setFilter] = useState('open');
  const [pagination, setPagination] = useState(null);
  const [theme, setTheme] = useState(readTheme);
  const [signingOut, setSigningOut] = useState(false);
  const headingRef = useRef(null);
  const scroller = useRef(null);
  const {tab, id, section} = route;
  const settingsOpen = tab === 'settings' && Boolean(onLogout);
  const focus = tab === 'incidents' ? id : null;
  const siteFilter = tab === 'sites' ? id || '' : '';
  const pageKey = tab + ':' + siteFilter;
  const paginate = !focus && (tab === 'incidents' || Boolean(siteFilter));
  const offset = paginate && pagination?.key === pageKey ? pagination.offset : 0;
  const setOffset = value => setPagination({key: pageKey, offset: value});
  const includeHistory = tab === 'incidents' && !id && filter !== 'open';
  const snapshot = useSupervisor(session, {includeHistory, focus, site: siteFilter, offset});
  const {resources, gate, refresh, openReady, coverage} = snapshot;
  const view = makeSupervisorView(resources);
  const historyReady = snapshot.query?.includeHistory;
  const history = historyReady ? resources.history?.data : null;
  const closed = history?.items.filter(row => view.current.some(shift =>
    String(shift.site_id) === String(row.site_id) && Date.parse(shift.shift_start_at) <= Date.parse(row.resolved_at) &&
    Date.parse(row.resolved_at) < Date.parse(shift.shift_end_at)));
  const detail = view.incidentPage?.focus;
  const site = view.sites.find(row => row.siteId === id);
  const zone = view.zone || history?.timezone;
  const windows = [...new Set(view.current.map(row =>
    siteClock(row.shift_start_at, view.zone) + '–' + siteClock(row.shift_end_at, view.zone)))];
  const subtitle = [
    windows.length === 1 ? 'Εποπτεία ' + windows[0] : windows.length > 1 ? 'Τρέχουσες βάρδιες' : 'Στοιχεία βάρδιας · ' + unavailable,
    resources.sites?.data && view.sites.length + ' φυλάξεις',
  ].filter(Boolean).join(' · ');

  const detailAvailable = Boolean(site || detail);
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
    const target = scroller.current?.querySelector('[data-current-section]') || headingRef.current;
    target?.focus({preventScroll: true});
    if (target !== headingRef.current) target?.scrollIntoView({block: 'start'});
  }, [tab, id, section, gate, detailAvailable]);

  const focusedMissing = <><Title headingRef={headingRef} name={tab === 'sites' ? 'Φύλαξη' : 'Συμβάν'}/>
    <p className="supervisor-empty" role="status">{tab === 'incidents' && !openReady  ? 'Φόρτωση συμβάντος…' : unavailable}</p></>;

  function changeTheme(value) {
    setTheme(value);
    try {
      window.localStorage.setItem(themeKey, value);
    } catch {
      // The selected theme still applies for this visit.
    }
  }

  async function signOut() {
    setSigningOut(true);
    try {
      await onLogout();
    } finally {
      setSigningOut(false);
    }
  }

  return <div className="supervisor" data-theme={theme} lang="el">
    <div className="supervisor-shell">
      <header className="supervisor-app-header">
        {id ? <a className="supervisor-back" href={supervisorLink(tab)}><Arrow back/>{tab === 'sites' ? 'Φυλάξεις' : 'Συμβάντα'}</a>
          : <a className="supervisor-brand" href={supervisorLink()}>
            <img src={aegisLogo} alt="" width={28} height={28}/>Aegis Link
          </a>}
        <a className="supervisor-dashboard-return" href={fullDashboardLink} onClick={returnToDashboard}>
          <span>ALD Demo</span><strong>Πλήρες Dashboard</strong>
        </a>
      </header>
      {gate === 'ready' && !settingsOpen && <RefreshWarning {...{resources, refresh, zone}}/>}
      <main className="supervisor-app-scroll" ref={scroller}>
        <div className="supervisor-app-page">
          {settingsOpen ? <Settings {...{headingRef, theme, changeTheme, signingOut, signOut}}/> :
          gate !== 'ready' ? <><Title headingRef={headingRef} name="Προβολή Επόπτη"/><SessionMessage {...{gate, refresh}}/></> : <>
            {tab === 'now' && <Overview {...{view, resources, coverage, headingRef}}/>}
            {tab === 'team' && <Team {...{view, resources, headingRef, subtitle}}/>}
            {tab === 'sites' && (id ? site ? <SiteDetail {...{site, view, resources, headingRef, section, setOffset}}/> : focusedMissing : <>
              <Title headingRef={headingRef} name="Φυλάξεις" subtitle={subtitle}/>
              {view.sites.map(row => <SiteCard key={row.siteId} site={row}/>)}
              {!view.sites.length && <p className="supervisor-empty">{resources.sites?.data ? 'Δεν υπάρχουν επιλέξιμες φυλάξεις.' : unavailable}</p>}
            </>)}
            {tab === 'incidents' && (id ? detail ? <IncidentDetail row={detail} {...{zone, headingRef, openFullIncidents}}/> : focusedMissing : <>
              <Title headingRef={headingRef} name="Συμβάντα" subtitle={subtitle}/>
              <Filters options={[[ 'open', 'Ανοιχτά'], ['all', 'Όλα'], ['closed', 'Κλειστά']]}
                selected={filter} onChange={setFilter}/>
              {filter !== 'closed' && <>
                {view.open?.length ? view.open.map(row => <IncidentCard key={row.id} row={row} zone={zone}/>)
                  : <p className="supervisor-empty">{view.incidentPage?.total === 0 ? 'Δεν υπάρχουν ανοιχτά συμβάντα.'
                    : view.incidentPage ? 'Δεν υπάρχουν συμβάντα σε αυτή τη σελίδα.'
                      : openReady ? unavailable : 'Φόρτωση συμβάντων…'}</p>}
                <IncidentPagination page={view.incidentPage} setOffset={setOffset}/>
              </>}
              {filter !== 'open' && <>
                {filter === 'all' && <h2 className="supervisor-subheading">Κλειστά</h2>}
                {closed?.map(row => <IncidentCard key={row.id} row={row} zone={zone}/>)}
                {!closed?.length && <p className="supervisor-empty" role="status">{!historyReady ? 'Φόρτωση ιστορικού…'
                  : !history || !view.current.length || history.partial ? unavailable : 'Δεν υπάρχουν κλειστά συμβάντα στην τρέχουσα βάρδια.'}</p>}
                {history?.partial && <p className="supervisor-updated">Μερικά αποτελέσματα · <a href={fullDashboardLink} onClick={openFullIncidents}>Πλήρες ιστορικό στο Dashboard</a></p>}
              </>}
            </>)}
            <LatestRefresh {...{resources, zone}}/>
          </>}
        </div>
      </main>
      {onLogout && <nav className="supervisor-tabs" aria-label="Πλοήγηση επόπτη">
        {tabs.map(([key, label]) => <a key={key} className="supervisor-tab" href={supervisorLink(key)}
          aria-current={tab === key ? 'page' : undefined}><i className={'supervisor-tab-icon supervisor-' + key} aria-hidden="true"/>{label}</a>)}
      </nav>}
    </div>
  </div>;
}
