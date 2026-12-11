import test from 'node:test';
import assert from 'node:assert/strict';
import {currentSites,excludeArchivedOperational} from '../src/utils/siteLifecycle.js';
test('current site collections preserve active/inactive while history stays intact',()=>{
 const history=[{id:1,status:'active'},{id:2,status:'inactive'},{id:3,status:'archived'}];
 assert.deepEqual(currentSites(history).map(r=>r.id),[1,2]);assert.equal(history.length,3);
 assert.deepEqual(currentSites([{site_id:3,site_status:'archived',status:'inactive'},{siteId:2,status:'inactive'}]),[{siteId:2,status:'inactive'}]);
});
test('authoritative archive exclusions remove stale causes without certifying unrelated resolution',()=>{
 const prior={status:'stale',guards:[{guard_id:1,site_id:1,causes:[{severity:'critical'}]},{guard_id:2,site_id:2,causes:[]},{guard_id:3,site_id:3,causes:[{severity:'critical'}]}]};
 const clean=excludeArchivedOperational(prior,{site_ids:[3],guard_ids:[]});assert.deepEqual(clean.guards.map(r=>r.guard_id),[1,2]);assert.equal(clean.status,'stale');assert.equal(clean.guards[0].causes.length,1);assert.equal(prior.guards.length,3);
 assert.deepEqual(excludeArchivedOperational(prior,{guard_ids:[3]}).guards.map(r=>r.guard_id),[1,2]);
});
test('missing archive metadata never fabricates a resolved or empty snapshot',()=>{
 const value={status:'stale',guards:[{guard_id:1,site_id:1,causes:[{severity:'critical'}]}]};assert.deepEqual(excludeArchivedOperational(value).guards,value.guards);assert.equal(excludeArchivedOperational(null),null);
});
