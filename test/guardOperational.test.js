import test from 'node:test';
import assert from 'node:assert/strict';
import { retainOperationalSnapshot, normalizeOperationalSnapshot, operationalView, operationalDuration, operationalDate, operationalTime24 } from '../src/utils/guardOperational.js';
const cause=(id,severity)=>({id,severity,started_at:'2026-12-05T00:00:00Z'});
test('guard association uses explicit identity across sites and max severity; off-duty Critical retained',()=>{
 const rows=[{guard_id:1,full_name:'Active',site_id:3},{site_id:2}];
 const op={status:'ready',guards:[{guard_id:1,site_id:1,causes:[cause(1,'critical')]},{guard_id:1,site_id:3,causes:[cause(2,'attention')]},{guard_id:2,guard_name:'Off duty',site_id:2,causes:[cause(3,'critical')]}]};
 const v=operationalView(rows,op);assert.equal(v.rows.length,3);assert.equal(v.rows[0].operational.causes.length,2);assert.equal(v.critical,2);assert.equal(v.attention,0);assert.equal(v.rows.find(r=>r.guard?.site_id===2&&!r.guard.guard_id).operational,undefined);assert.equal(v.rows.find(r=>r.guard?.guard_id===2).guard.full_name,undefined);
});
test('unknown and stale metadata do not confirm healthy operation',()=>{
 assert.equal(operationalView([],null).verified,false);assert.equal(operationalView([],{status:'ready'},'stale').verified,false);assert.equal(operationalView([],{status:'unavailable'}).verified,false);
});
test('durations use absolute instants across overnight; unavailable timestamps remain unknown',()=>{
 assert.equal(operationalDuration('2026-12-05T23:30:00Z','2026-12-06T01:15:03Z'),'1h 45m 3s');assert.equal(operationalDate(null),'Unknown');assert.equal(operationalDuration('bad'),'Unknown');
});

test('malformed telemetry and missing metadata are unverified, never a healthy assertion',()=>{
 for(const value of [null,{}, {status:'ready',guards:{}},{status:'ready',guards:[null]},{status:'ready',guards:[{guard_id:1,causes:[{severity:'normal'}]}]}])assert.equal(normalizeOperationalSnapshot(value).status,'unavailable');
});

test('last confirmed critical causes survive unavailable verification',()=>{
 const v=operationalView([],{status:'unavailable',guards:[{guard_id:1,guard_name:'Off duty',causes:[cause(1,'critical')]}]});assert.equal(v.critical,1);assert.equal(v.rows.length,1);assert.equal(v.verified,false);
});

test('partial stale snapshot preserves previous causes and surfaces newly observed critical causes without growth',()=>{
 const old={status:'ready',guards:[{guard_id:1,site_id:1,causes:[cause(1,'attention')]}]};
 const stale={status:'stale',guards:[{guard_id:1,site_id:1,causes:[cause(2,'critical')]}]};
 let merged=retainOperationalSnapshot(old,stale);for(let n=0;n<10;n++)merged=retainOperationalSnapshot(merged,stale);
 assert.equal(merged.guards.length,1);assert.equal(merged.guards[0].causes.length,2);assert.equal(operationalView([],merged).critical,1);
 assert.equal(retainOperationalSnapshot(merged,{status:'ready',guards:[]}).guards.length,0);
});

test('initial stale assessment without any successful monitor check cannot claim a confirmed zero',()=>{
 const initial=retainOperationalSnapshot(null,{status:'stale',guards:[]});assert.equal(operationalView([],initial).hasConfirmation,false);
 const previous=retainOperationalSnapshot(null,{status:'ready',guards:[]});assert.equal(operationalView([],retainOperationalSnapshot(previous,{status:'unavailable'})).hasConfirmation,true);
});

test('coverage summary remains tenant-scoped last-confirmed metadata on unavailable refresh',()=>{
 const previous=retainOperationalSnapshot(null,{status:'ready',guards:[],coverage:{status:'limited',ambiguous_patrols:2}});
 assert.equal(retainOperationalSnapshot(previous,{status:'unavailable'}).coverage.ambiguous_patrols,2);
 assert.equal(retainOperationalSnapshot(null,{status:'ready',guards:[],coverage:{status:'no_known_ambiguity',ambiguous_patrols:0}}).coverage.ambiguous_patrols,0);
});

test('shift snapshots remain explicit per site; multiple sessions are not arbitrarily selected',()=>{
 const op={status:'ready',guards:[{guard_id:1,site_id:1,duty_sessions:[{session_id:10,site_id:1}],causes:[]},{guard_id:1,site_id:2,duty_sessions:[{session_id:20,site_id:2},{session_id:21,site_id:2}],causes:[]}]};
 const result=operationalView([{guard_id:1,site_id:2,full_name:'Synthetic'}],op);assert.equal(result.attention,0);assert.equal(result.rows[0].operational.duty_sessions.filter(s=>s.site_id===2).length,2);
});

test('compact operational times use 24-hour clock and retain Unknown without inventing timestamps',()=>{
 assert.equal(operationalTime24(null),'Unknown');assert.equal(operationalTime24('bad'),'Unknown');assert.equal(operationalTime24('2026-12-06T19:47:10'), '19:47:10');
});
