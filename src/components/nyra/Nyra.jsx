import { useEffect, useId, useRef, useState } from 'react';
import owl from '../../assets/nyra-owl.webp';
import { confirmedLive, nyraTime } from './nyraLive.js';
import './Nyra.css';

function SoundIcon({ on }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" />{on ? <path d="M17 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" /> : <path d="m17 9 5 6m0-6-5 6" />}</svg>;
}

export default function Nyra({ cards, loading, enabled, available, complete, error, allowed, tone, onView, newLiveId, onOpenReport, onAcknowledge }) {
  const [open, setOpen] = useState(false), [audio, setAudio] = useState(tone.status), [soundError, setSoundError] = useState(''), [ackBusy,setAckBusy]=useState(null), [ackError,setAckError]=useState('');
  const sound = audio.wanted;
  const testingSound = audio.testState === 'starting' || audio.testState === 'playing';
  const cancelMutedTest = testingSound && !sound;
  const testNotice = {
    starting: 'Προετοιμασία δοκιμής ήχου…',
    playing: 'Δοκιμή ήχου σε εξέλιξη…',
    busy: 'Ο ήχος NYRA χρησιμοποιείται σε άλλη καρτέλα.',
    unavailable: 'Δεν ήταν δυνατή η αναπαραγωγή. Ελέγξτε την άδεια ήχου της σελίδας.',
  }[audio.testState];
  const pendingLabel = allowed && enabled && available && complete
    ? cards.length ? `Εκκρεμείς ενημερώσεις (${cards.length})` : 'Δεν υπάρχουν εκκρεμείς ενημερώσεις'
    : '';
  const launcher = useRef(null), closeButton = useRef(null), focusOnOpen = useRef(false), id = useId();
  useEffect(() => tone.subscribe(setAudio), [tone]);
  useEffect(() => { if (newLiveId && allowed) { focusOnOpen.current = false; setOpen(true); } }, [newLiveId, allowed]);
  useEffect(() => { if (open && focusOnOpen.current) closeButton.current?.focus(); }, [open]);
  const close = () => { setOpen(false); launcher.current?.focus(); };
  const toggleSound = async () => {
    if (sound || cancelMutedTest) { tone.disable(); setSoundError(''); }
    else setSoundError(await tone.enable() ? '' : 'Ο ήχος αναμένει άδεια αναπαραγωγής από τον φυλλομετρητή.');
  };
  const testSound = () => {
    if (!allowed || !enabled) return;
    setSoundError('');
    void tone.test();
  };
  const acknowledge = async capture => {
    setAckBusy(String(capture.report_id));
    setAckError('');
    try { await onAcknowledge(capture); }
    catch { setAckError('Η επιβεβαίωση παραλαβής απέτυχε. Η ενημέρωση παραμένει εκκρεμής.'); }
    finally { setAckBusy(null); }
  };
  return <div className="nyra-widget" onKeyDown={event => { if (event.key === 'Escape' && open) { event.stopPropagation(); close(); } }}>
    {open && <section id={id} className="nyra-panel" role="dialog" aria-modal="false" aria-label="NYRA — Ενημερώσεις βάρδιας">
      <header className="nyra-header">
        <img className="nyra-avatar" src={owl} alt="" />
        <div className="nyra-title"><h2>NYRA</h2><p>Ενημερώσεις βάρδιας</p></div>
        {allowed && <button type="button" className="nyra-icon-button" onClick={toggleSound} aria-label={cancelMutedTest ? 'Ακύρωση δοκιμής ήχου' : sound ? 'Απενεργοποίηση ήχου NYRA' : 'Ενεργοποίηση ήχου NYRA'} aria-pressed={sound} title={cancelMutedTest ? 'Ακύρωση δοκιμής ήχου' : sound ? audio.ready ? 'Ήχος NYRA ενεργός' : 'Ήχος NYRA ενεργός · αναμονή αλληλεπίδρασης' : 'Ήχος NYRA ανενεργός'}><SoundIcon on={sound} /></button>}
        <button ref={closeButton} type="button" className="nyra-icon-button nyra-close" onClick={close} aria-label="Κλείσιμο NYRA">×</button>
      </header>
      <div className="nyra-messages" role="log" aria-label="Ενημερώσεις ζωντανής εικόνας" aria-live="polite" aria-relevant="additions text">
        {allowed && <div className="nyra-date">
          <span className="nyra-pending" role="status">{pendingLabel}</span>
          <button type="button" className="nyra-test-sound" onClick={testSound}
            disabled={!enabled || testingSound} aria-busy={testingSound}>Δοκιμή ήχου</button>
        </div>}
        {allowed && sound && !audio.ready && !soundError && !testNotice && <p className="nyra-notice" role="status">Ο ήχος αναμένει άδεια αναπαραγωγής από τον φυλλομετρητή.</p>}
        {allowed && testNotice && <p className="nyra-notice" role="status">{testNotice}</p>}
        {allowed && ackError &&<p role="alert" className="nyra-notice">{ackError}</p>}
        {!allowed && <div className="nyra-empty">
          <strong>Περιορισμένη πρόσβαση</strong>
          <p>Η ζωντανή μετάδοση και οι σχετικές ηχητικές ειδοποιήσεις δεν είναι διαθέσιμες με την τρέχουσα εξουσιοδότηση.</p>
        </div>}
        {allowed && loading && <p className="nyra-empty" role="status">Έλεγχος ενημερώσεων…</p>}
        {allowed && error && <p className="nyra-notice" role="status">{error}</p>}
        {allowed && soundError && <p className="nyra-notice" role="status">{soundError}</p>}
        {allowed && !loading && !error && !enabled && <p className="nyra-empty">Η ζωντανή εικόνα δεν είναι ενεργοποιημένη για αυτή την εταιρεία.</p>}
        {allowed && cards.map(c => {
          const uncertain = !available || c.unconfirmed;
          const live = !uncertain && confirmedLive(c), ended = c.recording_state === 'STOPPED';
          const linked = /^[1-9]\d*$/.test(String(c.report_id || ''));
          const acknowledging = ackBusy === String(c.report_id);
          const title = live ? 'Ζωντανή μετάδοση' : ended ? 'Η μετάδοση έληξε'
            : uncertain ? 'Η κατάσταση μετάδοσης είναι άγνωστη' : 'Η μετάδοση διακόπηκε';
          return <article className={`nyra-message ${live ? 'nyra-message-live' : ''}`} key={c.id} data-capture-id={c.id}>
            <div className="nyra-message-meta">
              <h3>{live && <span className="nyra-live-dot" aria-hidden="true" />}{title}</h3>
              <time dateTime={c.recording_started_at || c.started_at || undefined}>{nyraTime(c.recording_started_at || c.started_at)}</time>
            </div>
            <p className="nyra-message-source">{c.site_name || 'Άγνωστη φύλαξη'} · {c.guard_name || 'Άγνωστος φύλακας'}</p>
            {c.retention_version===1&&!c.live_confirmed_at&&<p className="nyra-report-ref">Ιστορική λήψη · η προηγούμενη ζωντανή σύνδεση δεν έχει διατηρημένο αποδεικτικό.</p>}
            {c.first_viewed_at&&<p className="nyra-report-ref">Προβλήθηκε · {c.first_viewed_by_name||'Εξουσιοδοτημένος χρήστης'} · {nyraTime(c.first_viewed_at)}</p>}
            {live && <button type="button" className="nyra-view" onClick={() => onView(c)}>Προβολή τώρα <span aria-hidden="true">→</span></button>}
            {ended && !linked && <p className="nyra-report-ref">Αναφορά υπό σύνταξη</p>}
            {ended && linked && <>
              <p className="nyra-report-ref">Αναφορά #{c.report_id}</p>
              <div className="nyra-report-actions">
                <button type="button" className="nyra-view nyra-open-report" onClick={() => onOpenReport(c)}>Άνοιγμα αναφοράς <span aria-hidden="true">→</span></button>
                {onAcknowledge && <button type="button" className="nyra-view nyra-ack" disabled={ackBusy !== null}
                  aria-busy={acknowledging} onClick={() => acknowledge(c)}>
                  {acknowledging ? 'Καταχώριση…' : 'Επιβεβαίωση παραλαβής'}
                </button>}
              </div>
            </>}
          </article>;
        })}
      </div>
    </section>}
    <button ref={launcher} type="button" className="nyra-launcher" onClick={() => { focusOnOpen.current = !open; setOpen(value => !value); }} aria-label={open ? 'Κλείσιμο NYRA' : 'Άνοιγμα NYRA'} aria-expanded={open} aria-controls={open ? id : undefined}>
      <img src={owl} alt="" />
    </button>
  </div>;
}
