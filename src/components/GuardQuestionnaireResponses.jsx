import './GuardQuestionnaireResponses.css';

export default function GuardQuestionnaireResponses({ rows = [], state = 'idle', onLoad }) {
  const loading = state === 'loading';
  return <section className="guard-questionnaire-responses" aria-label="Guard Questionnaire Responses" aria-busy={loading}>
    <div className="guard-questionnaire-heading">
      <h4>Guard Questionnaire Responses</h4>
      <button className="guard-questionnaire-load" type="button" onClick={onLoad} disabled={loading}>
        {loading ? 'Loading questionnaire answers…' : 'Load questionnaire answers'}
      </button>
    </div>
    {state === 'idle' && <p className="guard-questionnaire-message" role="status">Load the recorded answers for this incident. Additional Guard Information remains separate.</p>}
    {loading && <p className="guard-questionnaire-message" role="status">Retrieving questionnaire answers…</p>}
    {state === 'error' && <p className="guard-questionnaire-message guard-questionnaire-error" role="alert">Questionnaire answers could not be loaded. Check your connection and permissions, then try again.</p>}
    {state === 'loaded' && rows.length === 0 && <p className="guard-questionnaire-message" role="status">No questionnaire answers are available for this incident.</p>}
    {state === 'loaded' && rows.map((row, index) => {
      const status = row.omitted ? 'Optional omission' : row.submitted === false ? 'Not submitted' : 'Guard response';
      const empty = row.omitted || row.submitted === false;
      return <article className="guard-questionnaire-response" key={row.question_key || index}>
        <p className="guard-questionnaire-question"><strong>{row.position || index + 1}. {row.question_text}</strong></p>
        <span className="guard-questionnaire-answer-label">Answer</span>
        <p className={`guard-questionnaire-answer${empty ? ' guard-questionnaire-omitted' : ''}`}>
          {row.omitted ? 'Optional answer omitted' : row.submitted === false ? 'Not submitted' : row.answer || 'No answer text returned'}
        </p>
        <p className="guard-questionnaire-provenance">{row.provenance && <span>{row.provenance} · </span>}{status}</p>
      </article>;
    })}
  </section>;
}
