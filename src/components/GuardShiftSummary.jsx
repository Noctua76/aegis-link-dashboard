import { operationalDate, operationalDuration, operationalTime24 } from '../utils/guardOperational';
const labels={late:'Late start',early:'Early start',on_time:'On time',within_tolerance:'Within existing 15-minute tolerance',schedule_unknown:'Schedule Unknown'};
export default function GuardShiftSummary({shift,compact=false,fallbackLogin=null,showWindow=false}) {
  if(compact)return <div className="guard-shift-summary guard-shift-summary--compact">
    <p className="guard-shift-punctuality"><span>Recorded arrival</span><strong>{labels[shift?.punctuality]||'Schedule Unknown'}{Number.isFinite(shift?.deviation_seconds)&&shift.deviation_seconds!==0?` · ${operationalDuration(0,Math.abs(shift.deviation_seconds)*1000).replace(/^0h /,'')}`:''}</strong></p>
    <dl><div><dt>{showWindow ? "Scheduled shift" : "Scheduled start"}</dt><dd title={operationalDate(shift?.scheduled_start)}>{operationalTime24(shift?.scheduled_start)}{showWindow&&shift?.scheduled_end&&` – ${operationalTime24(shift.scheduled_end)}`}</dd></div>
      <div><dt>Actual login</dt><dd className="guard-shift-actual" title={operationalDate(shift?.actual_start||fallbackLogin)}>{operationalTime24(shift?.actual_start||fallbackLogin)}</dd></div></dl>
  </div>;
  if(!shift)return <p className="guard-shift-unknown">Schedule Unknown</p>;
  const delta=shift.deviation_seconds;
  return <div className={`guard-shift-summary${compact?' guard-shift-summary--compact':''}`}>
    <p className="guard-shift-punctuality"><strong>{labels[shift.punctuality]||'Schedule Unknown'}</strong>{Number.isFinite(delta)&&delta!==0?` · ${operationalDuration(0,Math.abs(delta)*1000)}`:''}</p>
    <dl>
      <div><dt>Scheduled start</dt><dd>{operationalDate(shift.scheduled_start)}</dd></div>
      <div><dt>Actual start</dt><dd>{operationalDate(shift.actual_start)}</dd></div>
      {!compact&&<>
        <div><dt>Recorded start deviation</dt><dd>{Number.isFinite(delta)?`${delta<0?'Early by':delta>0?'After scheduled start by':'On time'} ${operationalDuration(0,Math.abs(delta)*1000)}`:'Unknown'}</dd></div>
        <div><dt>{shift.actual_end?'Duty duration':'Current duty duration'}</dt><dd>{shift.actual_start&&(!shift.assessment_ended||shift.actual_end)?operationalDuration(shift.actual_start,shift.actual_end||Date.now()):'Unknown'}</dd></div>
        <div><dt>Actual shift end</dt><dd>{shift.actual_end?operationalDate(shift.actual_end):shift.assessment_ended?'Unknown':'Not recorded — ongoing'}</dd></div>
      </>}
    </dl>
    {delta!==null&&delta!==0&&<p className="guard-shift-context">Recorded arrival deviation; not an active absence or operational cause.</p>}
  </div>;
}
