import test from 'node:test';
import assert from 'node:assert/strict';
import { tenantPushEvidence, settingValue, statusTone } from '../src/utils/operationalSettings.js';
test('tenant telemetry never falls back to configured platform readiness or another company',()=>{
 const status={scope:'tenant',company_id:7,platform:[{name:'push_notifications',configured:true,status:'operational'}],tenant:[]};
 assert.equal(tenantPushEvidence(status,7,true).status,'Unknown');
 status.tenant=[{name:'push_notifications',status:'degraded',active_subscriptions:2,subscribed_guards:1}];
 assert.equal(tenantPushEvidence(status,7,true).status,'Degraded');
 assert.equal(tenantPushEvidence(status,8,true).status,'Unknown');
 assert.equal(tenantPushEvidence(status,7,false).status,'Unavailable');
 assert.equal(tenantPushEvidence({...status,scope:'platform'},7,true).status,'Unknown');
 assert.equal(tenantPushEvidence({...status,company_id:0},0,true).status,'Unknown');
 assert.equal(tenantPushEvidence(status,7,true).configured,'Configured');
 assert.equal(tenantPushEvidence(null,7,true).configured,'Unknown');
});
test('unknown data and missing configuration cannot turn into a green Enabled badge',()=>{
 for(const value of ['Unknown','Unavailable','Not implemented','Not integrated','Not configured','Enabled'])assert.equal(statusTone(value),'neutral');
 assert.equal(statusTone('Limited'),'limited');assert.equal(statusTone('Degraded'),'limited');assert.equal(statusTone('Offline'),'failure');assert.equal(statusTone('Operational'),'positive');
 assert.equal(settingValue(null),'Unknown');assert.equal(settingValue(undefined),'Unknown');assert.equal(settingValue('2'),'Unknown');assert.equal(settingValue(0),'0');
});
