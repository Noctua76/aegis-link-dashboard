import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {normalizeOpenIncidentCounts,createIncidentAttentionTracker,incidentAttentionTone,incidentAttentionDescription} from '../src/utils/incidentAttention.js';
import {getDashboardPollingCapabilities} from '../src/utils/dashboardAuth.js';
const counts={active:2,in_progress:1},payload={cards:[{siteId:7}],open_incident_counts:counts},response=data=>({ok:true,status:200,json:async()=>data});
test('minimal aggregate yields exact independent counts and total; no incident records needed',()=>{assert.deepEqual(normalizeOpenIncidentCounts(counts),{active:2,inProgress:1,total:3});assert.deepEqual(normalizeOpenIncidentCounts({active:0,in_progress:0}),{active:0,inProgress:0,total:0});});
test('missing, malformed and unsafe aggregates cannot be mistaken for zero',()=>{for(const data of [null,undefined,[],[{id:1,status:'active'}],{}, {active:'2',in_progress:0},{active:-1,in_progress:0},{active:1.5,in_progress:0},{active:Number.MAX_SAFE_INTEGER,in_progress:1}])assert.throws(()=>normalizeOpenIncidentCounts(data));});
test('Active priority and independent In Progress count; stale description unchanged',()=>{const s={counts:normalizeOpenIncidentCounts(counts),freshness:'current'};assert.equal(incidentAttentionTone(s),'active');s.counts=normalizeOpenIncidentCounts({active:0,in_progress:1});assert.equal(incidentAttentionTone(s),'progress');s.counts=normalizeOpenIncidentCounts({active:0,in_progress:0});assert.equal(incidentAttentionTone(s),'');assert.match(incidentAttentionDescription({...s,freshness:'stale'}),/last confirmed/);});
test('normal → Active → In Progress → Resolved from aggregate response',async()=>{let data,state;const t=createIncidentAttentionTracker({url:'/incidents/site-monitoring',onChange:s=>state=s,fetchImpl:async()=>response(data),now:()=> 'synthetic-time'});for(const [aggregate,tone]of[[{active:0,in_progress:0},''],[{active:1,in_progress:0},'active'],[{active:0,in_progress:1},'progress'],[{active:0,in_progress:0},'']]){data={cards:[],open_incident_counts:aggregate};await t.refresh();assert.equal(incidentAttentionTone(state),tone);assert.equal(state.freshness,'current');assert.equal(state.lastConfirmedAt,'synthetic-time');}t.dispose();});
test('single monitoring fetch supplies cards; failure/null/legacy aggregate keeps last counts',async()=>{let state,mode='ok',cards,requests=0;const t=createIncidentAttentionTracker({url:'synthetic',onChange:s=>state=s,onMonitoring:value=>cards=value,fetchImpl:async()=>{requests++;if(mode==='network')throw Error('offline');if(mode==='http')return {ok:false,status:503};return response(mode==='legacy'?{cards:[{siteId:9}]}:mode==='null'?{cards:[{siteId:10}],open_incident_counts:null}:mode==='empty'?{cards:[],open_incident_counts:{active:0,in_progress:0}}:payload);}});await t.refresh();assert.equal(requests,1);assert.deepEqual(cards,payload.cards);for(const m of ['http','null','legacy','network']){mode=m;await t.refresh();assert.equal(state.counts.total,3);assert.equal(state.freshness,'stale');}assert.deepEqual(cards,[{siteId:9}]);mode='empty';await t.refresh();assert.equal(state.counts.total,0);assert.equal(state.freshness,'current');assert.deepEqual(cards,[]);t.dispose();});
test('initial missing aggregate is unknown; explicit authorization denial purges counts',async()=>{let state,mode='legacy';const t=createIncidentAttentionTracker({url:'synthetic',onChange:s=>state=s,fetchImpl:async()=>mode==='ok'?response(payload):mode==='legacy'?response({cards:[]}):{ok:false,status:403}});await t.refresh();assert.equal(state.counts,null);mode='ok';await t.refresh();mode='denied';await t.refresh();assert.equal(state.counts,null);assert.equal(state.freshness,'unavailable');t.dispose();});
test('disposed previous tenant cannot publish late cards/counts; overlapping refresh coalesces',async()=>{let finish,calls=0;const emitted=[];const t=createIncidentAttentionTracker({url:'synthetic',onChange:s=>emitted.push(s),onMonitoring:s=>emitted.push(s),fetchImpl:()=>{calls++;return new Promise(r=>finish=r);}});const a=t.refresh(),b=t.refresh();assert.equal(a,b);assert.equal(calls,1);t.dispose();finish(response(payload));await a;assert.deepEqual(emitted,[]);});
test('deadline covers stalled JSON; late result cannot overwrite recovered counts or cards',async()=>{let finish,state,stall=false,cards;const t=createIncidentAttentionTracker({url:'synthetic',timeoutMs:10,onChange:s=>state=s,onMonitoring:s=>cards=s,fetchImpl:async()=>stall?{ok:true,json:()=>new Promise(r=>finish=r)}:response(payload)});await t.refresh();stall=true;await t.refresh();assert.equal(state.freshness,'stale');stall=false;await t.refresh();finish({cards:[],open_incident_counts:{active:0,in_progress:0}});await new Promise(r=>setImmediate(r));assert.equal(state.counts.total,3);assert.equal(state.freshness,'current');assert.deepEqual(cards,payload.cards);t.dispose();});
test('App has only existing five-second monitoring poll; no historical count request',()=>{assert.equal(getDashboardPollingCapabilities({permissions:['dashboard.view']},true).incidents,false);assert.equal(getDashboardPollingCapabilities({permissions:['incidents.view']},true).incidents,true);assert.equal(getDashboardPollingCapabilities({permissions:['incidents.view']},false).incidents,false);const app=fs.readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8'),effect=app.slice(app.indexOf('  const url = `${API_BASE_URL}/incidents/site-monitoring`;'),app.indexOf('\nuseEffect(() => {',app.indexOf('  const tracker = createIncidentAttentionTracker')));assert.match(effect,/incidents\/site-monitoring/);assert.doesNotMatch(app,/incidents\/live/);assert.equal((effect.match(/setInterval/g)||[]).length,1);assert.match(effect,/loadSiteMonitoring, 5000/);assert.match(effect,/tracker.dispose/);assert.match(app,/incidentAttentionState\?\.identity === incidentAttentionIdentity/);});

test('changing queue filters aborts the previous request and ignores its late response', async () => {
  let finish, oldSignal;
  const countsSeen = [];
  const tracker = createIncidentAttentionTracker({
    url:'/incidents/site-monitoring',
    onChange: state => countsSeen.push(state.counts?.total),
    fetchImpl: (url, options) => {
      if (url.endsWith('first')) {
        oldSignal = options.signal;
        return new Promise(resolve => {finish = resolve;});
      }
      return Promise.resolve(response(payload));
    },
  });
  const first = tracker.refresh('/incidents/site-monitoring?search=first');
  const second = tracker.refresh('/incidents/site-monitoring?search=second');
  assert.equal(oldSignal.aborted,true);
  await second;
  finish(response({open_incident_counts:{active:91,in_progress:0}}));
  await first;
  assert.deepEqual(countsSeen,[3]);
  tracker.dispose();
});
