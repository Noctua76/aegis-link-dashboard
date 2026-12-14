import { useEffect, useId, useRef, useState } from 'react';
import owl from '../../assets/nyra-owl.webp';
import { confirmedLive, nyraTime } from './nyraLive.js';
import './Nyra.css';

function SoundIcon({ on }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" />{on ? <path d="M17 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" /> : <path d="m17 9 5 6m0-6-5 6" />}</svg>;
}

export default function Nyra({ cards, loading, enabled, available, error, allowed, tone, onView, newLiveId, onOpenReport, onAcknowledge }) {
  const [open, setOpen] = useState(false), [audio, setAudio] = useState(tone.status), [soundError, setSoundError] = useState(''), [ackBusy,setAckBusy]=useState(null), [ackError,setAckError]=useState('');
  const sound = audio.wanted;
  const launcher = useRef(null), closeButton = useRef(null), focusOnOpen = useRef(false), id = useId();
  useEffect(() => tone.subscribe(setAudio), [tone]);
  useEffect(() => { if (newLiveId && allowed) { focusOnOpen.current = false; setOpen(true); } }, [newLiveId, allowed]);
  useEffect(() => { if (open && focusOnOpen.current) closeButton.current?.focus(); }, [open]);
  const close = () => { setOpen(false); launcher.current?.focus(); };
  const toggleSound = async () => {
    if (sound) { tone.disable(); setSoundError(''); }
    else setSoundError(await tone.enable() ? '' : 'Ο ήχος αναμένει άδεια αναπαραγωγής από τον φυλλομετρητή.');
  };
  return <div className="nyra-widget" onKeyDown={event => { if (event.key === 'Escape' && open) { event.stopPropagation(); close(); } }}>
    {open && <section id={id} className="nyra-panel" role="dialog" aria-modal="false" aria-label="NYRA — Ενημερώσεις βάρδιας">
      <header className="nyra-header">
        <img className="nyra-avatar" src={owl} alt="" />
        <div className="nyra-title"><h2>NYRA</h2><p>Ενημερώσεις βάρδιας</p></div>
        <button type="button" className="nyra-icon-button" onClick={toggleSound} disabled={!allowed} aria-label={sound ? 'Απενεργοποίηση ήχου NYRA' : 'Ενεργοποίηση ήχου NYRA'} aria-pressed={sound} title={sound ? audio.ready ? 'Ήχος NYRA ενεργός' : 'Ήχος NYRA ενεργός · αναμονή αλληλεπίδρασης' : 'Ήχος NYRA ανενεργός'}><SoundIcon on={sound} /></button>
        <button ref={closeButton} type="button" className="nyra-icon-button nyra-close" onClick={close} aria-label="Κλείσιμο NYRA">×</button>
      </header>
      <div className="nyra-messages" role="log" aria-label="Ενημερώσεις ζωντανής εικόνας" aria-live="polite" aria-relevant="additions text">
        <div className="nyra-date">Εκκρεμείς ενημερώσεις <button type="button" className="nyra-test-sound" onClick={async()=>setSoundError(await tone.test()?'':'Ο browser δεν επέτρεψε τη δοκιμή ήχου. Ελέγξτε την άδεια ήχου της σελίδας.')} disabled={!allowed}>Test Sound</button></div>
        {sound&&!audio.ready&&<p className="nyra-notice" role="status">Ο ήχος αναμένει επιτρεπόμενη αλληλεπίδραση ή άδεια ήχου του browser.</p>}
        {ackError&&<p role="alert" className="nyra-notice">{ackError}</p>}
        {!allowed && <p className="nyra-empty">Δεν έχεις πρόσβαση σε ζωντανή εικόνα με την τρέχουσα εξουσιοδότηση.</p>}
        {allowed && loading && <p className="nyra-empty" role="status">Έλεγχος ενημερώσεων…</p>}
        {allowed && error && <p className="nyra-notice" role="status">{error}</p>}
        {soundError && !audio.ready && <p className="nyra-notice" role="status">{soundError}</p>}
        {allowed && !loading && !error && !cards.length && <p className="nyra-empty">{enabled ? 'Δεν υπάρχει επιβεβαιωμένη ζωντανή μετάδοση.' : 'Η ζωντανή εικόνα δεν είναι ενεργοποιημένη για αυτή την εταιρεία.'}</p>}
        {allowed && cards.map(c => {
          const uncertain = !available || c.unconfirmed;
          // A verified terminal state/report link remains a historical fact after the live feed window expires.
          const live = !uncertain && confirmedLive(c), ended = c.recording_state === 'STOPPED';
          return <article className={`nyra-message ${live ? 'nyra-message-live' : ''}`} key={c.id} data-capture-id={c.id}>
            <div className="nyra-message-meta"><span className={live ? 'nyra-live-label' : 'nyra-state-label'}>{live ? '● LIVE' : ended ? 'Τερματίστηκε' : uncertain ? 'Μη επιβεβαιωμένη κατάσταση' : 'Εκτός μετάδοσης'}</span><time dateTime={c.recording_started_at || c.started_at || undefined}>{nyraTime(c.recording_started_at || c.started_at)}</time></div>
            <h3>{live ? 'Ξεκίνησε ζωντανή εικόνα' : ended ? 'Η μετάδοση έληξε' : uncertain ? 'Η κατάσταση μετάδοσης είναι άγνωστη' : 'Η μετάδοση διακόπηκε'}</h3>
            <p className="nyra-message-source">{c.site_name || 'Άγνωστη φύλαξη'} · {c.guard_name || 'Άγνωστος φύλακας'}</p>
            {c.retention_version===1&&!c.live_confirmed_at&&<p className="nyra-report-ref">Ιστορική λήψη · η προηγούμενη σύνδεση live δεν έχει διατηρημένο αποδεικτικό.</p>}
            {c.first_viewed_at&&<p className="nyra-report-ref">Προβλήθηκε · {c.first_viewed_by_name||'Εξουσιοδοτημένος χρήστης'} · {nyraTime(c.first_viewed_at)}</p>}
            {live && <button type="button" className="nyra-view" onClick={() => onView(c)}>Προβολή τώρα <span aria-hidden="true">→</span></button>}
            {ended && (/^[1-9]\d*$/.test(String(c.report_id || ''))
              ? <><p className="nyra-report-ref">Αναφορά #{c.report_id}</p><button type="button" className="nyra-view nyra-open-report" onClick={() => onOpenReport(c)}>Άνοιγμα αναφοράς <span aria-hidden="true">→</span></button></>
              : <p className="nyra-report-ref">Αναφορά υπό σύνταξη</p>)}
            {ended&&c.report_id&&onAcknowledge&&<button type="button" className="nyra-view" disabled={ackBusy===c.id} onClick={async()=>{setAckBusy(c.id);setAckError('');try{await onAcknowledge(c);}catch{setAckError('Το acknowledgement δεν επιβεβαιώθηκε. Η κάρτα παραμένει εκκρεμής.');}finally{setAckBusy(null);}}}>{ackBusy===c.id?'Καταχώριση…':'Acknowledge'}</button>}
          </article>;
        })}
      </div>
    </section>}
    <button ref={launcher} type="button" className="nyra-launcher" onClick={() => { focusOnOpen.current = !open; setOpen(value => !value); }} aria-label={open ? 'Κλείσιμο NYRA' : 'Άνοιγμα NYRA'} aria-expanded={open} aria-controls={open ? id : undefined}>
      <img src={owl} alt="" />
    </button>
  </div>;
}
