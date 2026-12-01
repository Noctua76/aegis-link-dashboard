import test from 'node:test';import assert from 'node:assert/strict';
import {notificationChangeDetails}from'../src/utils/notificationHistory.js';
const id='dashboard.in_app_alerts';
const e={status:'verified_change',parameter_id:id,current:{value:true,behavior_revision:'authenticated-polling-v1'},source_repository:'Noctua76/aegis-link-dashboard',commit_sha:'a'.repeat(40),release_reference:{deployment_id:1},time_basis:'successful_deployment_observed_at',last_changed_at:'2026-11-30T00:00:00Z',actor_type:'deployment_automation',actor_verified:true,changed_by:'GitHub Pages deployment automation',status_publisher:{id:41898282,login:'github-actions[bot]'}};
const h=entry=>({status:'available',parameters:{[id]:entry}});
test('modal provenance is explicit, current-value bound and conservative for absent/unverified evidence',()=>{
 assert.notEqual(notificationChangeDetails(h(e),id,true).lastChanged,'Unknown');assert.equal(notificationChangeDetails(h(e),id,true).changedBy,e.changed_by);
 for(const entry of [{...e,current:{value:false}}, {...e,source_repository:'wrong'}, {...e,commit_sha:'bad'}, {...e,last_changed_at:'invalid'},{...e,current:{value:true,behavior_revision:'stale'}}])assert.equal(notificationChangeDetails(h(entry),id,true).lastChanged,'Unknown');
 assert.deepEqual(notificationChangeDetails(null,id,true),{lastChanged:'Unknown',changedBy:'Unknown'});
 assert.equal(notificationChangeDetails(h({...e,actor_verified:false}),id,true).changedBy,'Unknown');
 assert.equal(notificationChangeDetails(h({...e,changed_by:'<script>alert(1)</script>'}),id,true).changedBy,'Unknown');
});

test('temporarily unavailable or pending verification retains previously confirmed change independently',()=>{
 for(const status of ['pending','unavailable','current']) {
  const history={...h(e),verification:{status,reason:'synthetic API outage'}};
  assert.deepEqual(notificationChangeDetails(history,id,true),notificationChangeDetails(h(e),id,true));
 }
});
