const COMPONENTS = [
  ["shift_coverage", "Shift Coverage"],
  ["shift_handover", "Shift Handover"],
  ["patrol_performance", "Patrol Performance"],
  ["staffing_quality", "Staffing Quality"],
  ["incident_management", "Incident Management"],
];

function validScore(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;
}

const format = value => validScore(value) ? Number(value.toFixed(1)).toString() : "No Data";

function grade(value) {
  if (!validScore(value)) return ["No Data", "unknown"];
  if (value >= 90) return ["Excellent", "good"];
  if (value >= 80) return ["Good", "good"];
  if (value >= 70) return ["Needs Improvement", "warning"];
  if (value >= 50) return ["Poor", "warning"];
  return ["Critical", "danger"];
}

const RISK_LABELS = {
  elevated_review: ["Elevated", "warning"],
  review_recommended: ["Review Recommended", "warning"],
  not_established: ["Not Established", "unknown"],
};

export default function SiteAssessmentSummary({ assessment, siteName, days }) {
  const score = assessment?.site_performance_score;
  const [label, tone] = grade(score);
  const risk = assessment?.risk_assessment;
  const [riskLabel, riskTone] = RISK_LABELS[risk?.level ?? assessment?.site_risk_level] ?? RISK_LABELS.not_established;
  const priorities = Array.isArray(risk?.priorities) ? risk.priorities : [];
  const components = Array.isArray(assessment?.assessment_components) ? assessment.assessment_components : [];
  const missing = COMPONENTS.filter(([key]) => {
    const component = components.find(item => item.key === key);
    return component?.status !== "not_applicable" && !validScore(component?.value);
  }).length;

  return (
    <section className="analytics-table-card analytics-assessment" aria-label={`${siteName} Site Operational Assessment`}>
      <h3>{siteName} · Operational Assessment · {days} Days</h3>
      <div className="analytics-assessment-top">
        <div className="analytics-score-block">
          <div className={`analytics-score-ring analytics-tone-${tone}`}>
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <circle cx="60" cy="60" r="51" fill="none" stroke="#334155" strokeWidth="9" />
              {validScore(score) && score > 0 && <circle cx="60" cy="60" r="51" fill="none"
                stroke="currentColor" strokeWidth="9" strokeLinecap="round" pathLength="100"
                strokeDasharray={`${score} 100`} transform="rotate(-90 60 60)" />}
            </svg>
            <div className="analytics-ring-value">
              <strong>{format(score)}</strong>
              {validScore(score) && <span>/100</span>}
            </div>
          </div>
          <strong>Site Performance Score</strong>
          <span className={`analytics-score-badge analytics-tone-${tone}`}>{label}</span>
          {missing > 0 && <small>{missing} of 5 areas lack sufficient data.</small>}
        </div>
        <div className="analytics-risk-block">
          <span>Site Risk Level</span>
          <strong className={`analytics-risk-value analytics-tone-${riskTone}`}>{riskLabel}</strong>
          <small>Operational review indicator, not a certified risk rating.</small>
          {Number.isFinite(risk?.recorded_incidents) && <p className="analytics-risk-count">
            Recorded incidents: <strong>{risk.recorded_incidents}</strong>
            {Number.isFinite(risk.high_priority_incidents) && <> · High/critical: <strong>{risk.high_priority_incidents}</strong></>}
          </p>}
          <span>Assessment Priorities</span>
          {priorities.length ? <ul>
            {priorities.map(item => <li key={item.code}>{item.label}</li>)}
          </ul> : <p className="analytics-note">No specific weaknesses established from available records.</p>}
        </div>
      </div>
      <div className="analytics-score-bars">
        {COMPONENTS.map(([key, name]) => {
          const component = components.find(item => item.key === key);
          const value = component?.value;
          const applicable = component?.status !== "not_applicable";
          const known = applicable && validScore(value);
          return <div key={key} className="analytics-score-area">
            <div className="analytics-score-label">
              <span>{name}</span>
              <strong>{!applicable ? "Not Applicable" : known ? `${format(value)}/100` : "No Data"}</strong>
            </div>
            <div className="analytics-score-track" aria-hidden="true">
              {known && <div className={`analytics-score-fill analytics-tone-${grade(value)[1]}`} style={{ width: `${value}%` }} />}
            </div>
            {!known && component?.reason && <small>{component.reason}</small>}
          </div>;
        })}
      </div>
      <p className="analytics-note">Scores use the selected site and period only. Panic Alerts indicate exposure; they do not penalize guards for raising an alert.</p>
    </section>
  );
}
