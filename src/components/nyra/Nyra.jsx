import { useEffect, useId, useRef, useState } from 'react';
import owl from '../../assets/nyra-owl.webp';
import { confirmedLive, nyraTime } from './nyraLive.js';
import './Nyra.css';

function SoundIcon({ on }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" />{on ? <path d="M17 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" /> : <path d="m17 9 5 6m0-6-5 6" />}</svg>;
}

export default function Nyra({ cards, loading, enabled, available, error, allowed, tone, onView }) {
  const [open, setOpen] = useState(false), [sound, setSound] = useState(false), [soundError, setSoundError] = useState('');
  const launcher = useRef(null), closeButton = useRef(null), id = useId();
  useEffect(() => tone.subscribe(setSound), [tone]);
  useEffect(() => { if (open) closeButton.current?.focus(); }, [open]);
  const close = () => { setOpen(false); launcher.current?.focus(); };
  const toggleSound = async () => {
    if (sound) { tone.disable(); setSoundError(''); }
    else setSoundError(await tone.enable() ? '' : 'Ο ήχος δεν είναι διαθέσιμος. Έλεγξε την άδεια ήχου του φυλλομετρητή.');
  };
  return <div className="nyra-widget" onKeyDown={event => { if (event.key === 'Escape' && open) { event.stopPropagation(); close(); } }}>
    {open && <section id={id} className="nyra-panel" role="dialog" aria-modal="false" aria-label="NYRA — Ενημερώσεις βάρδιας">
      <header className="nyra-header">
        <img className="nyra-avatar" src={owl} alt="" />
        <div className="nyra-title"><h2>NYRA</h2><p>Ενημερώσεις βάρδιας</p></div>
        <button type="button" className="nyra-icon-button" onClick={toggleSound} disabled={!allowed} aria-label={sound ? 'Απενεργοποίηση ήχου NYRA' : 'Ενεργοποίηση ήχου NYRA'} aria-pressed={sound} title={sound ? 'Ήχος NYRA ενεργός' : 'Ήχος NYRA ανενεργός'}><SoundIcon on={sound} /></button>
        <button ref={closeButton} type="button" className="nyra-icon-button nyra-close" onClick={close} aria-label="Κλείσιμο NYRA">×</button>
      </header>
      <div className="nyra-messages" role="log" aria-label="Ενημερώσεις ζωντανής εικόνας" aria-live="polite" aria-relevant="additions text">
        <p className="nyra-date">Τρέχουσα συνεδρία</p>
        {!allowed && <p className="nyra-empty">Δεν έχεις πρόσβαση σε ζωντανή εικόνα με την τρέχουσα εξουσιοδότηση.</p>}
        {allowed && loading && <p className="nyra-empty" role="status">Έλεγχος ενημερώσεων…</p>}
        {allowed && error && <p className="nyra-notice" role="status">{error}</p>}
        {soundError && <p className="nyra-notice" role="status">{soundError}</p>}
        {allowed && !loading && !error && !cards.length && <p className="nyra-empty">{enabled ? 'Δεν υπάρχει επιβεβαιωμένη ζωντανή μετάδοση.' : 'Η ζωντανή εικόνα δεν είναι ενεργοποιημένη για αυτή την εταιρεία.'}</p>}
        {allowed && cards.map(c => {
          const uncertain = !available || c.unconfirmed;
          const live = !uncertain && confirmedLive(c), ended = !uncertain && c.recording_state === 'STOPPED';
          return <article className={`nyra-message ${live ? 'nyra-message-live' : ''}`} key={c.id} data-capture-id={c.id}>
            <div className="nyra-message-meta"><span className={live ? 'nyra-live-label' : 'nyra-state-label'}>{live ? '● LIVE' : ended ? 'Τερματίστηκε' : uncertain ? 'Μη επιβεβαιωμένη κατάσταση' : 'Εκτός μετάδοσης'}</span><time dateTime={c.recording_started_at || c.started_at || undefined}>{nyraTime(c.recording_started_at || c.started_at)}</time></div>
            <h3>{live ? 'Ξεκίνησε ζωντανή εικόνα' : ended ? 'Η μετάδοση έληξε' : uncertain ? 'Η κατάσταση μετάδοσης είναι άγνωστη' : 'Η μετάδοση διακόπηκε'}</h3>
            <p className="nyra-message-source">{c.site_name || 'Άγνωστη φύλαξη'} · {c.guard_name || 'Άγνωστος φύλακας'}</p>
            {live && <button type="button" className="nyra-view" onClick={() => onView(c)}>Προβολή τώρα <span aria-hidden="true">→</span></button>}
            {ended && c.report_id && <p className="nyra-report-ref">Αναφορά #{c.report_id}</p>}
          </article>;
        })}
      </div>
    </section>}
    <button ref={launcher} type="button" className="nyra-launcher" onClick={() => setOpen(value => !value)} aria-label={open ? 'Κλείσιμο NYRA' : 'Άνοιγμα NYRA'} aria-expanded={open} aria-controls={open ? id : undefined}>
      <img src={owl} alt="" />
    </button>
  </div>;
}
