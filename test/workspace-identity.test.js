import test from 'node:test';
import assert from 'node:assert/strict';
import {workspaceIdentityLabel, hasVerifiedWorkspaceContext} from '../src/utils/workspaceIdentity.js';
import {hydrateDashboardSession} from '../src/utils/dashboardAuth.js';

test('footer uses authenticated effective company; storage name cannot be a fallback',()=>{
  const stored={session_token:'synthetic',user:{company_name:'Unverified stored tenant',effective_company_name:'Unverified stored tenant'}};
  const auth={company_id:2,effective_company_id:2,company_name:'Verified tenant',permissions:[]};
  const session=hydrateDashboardSession(stored,auth);
  assert.equal(workspaceIdentityLabel(session.user,true),'Operational workspace · Verified tenant');
  const missing=hydrateDashboardSession(stored,{company_id:2,effective_company_id:2,permissions:[]});
  assert.equal(workspaceIdentityLabel(missing.user,true),'Operational workspace · Unknown');
});
test('footer masks loading and context transitions; owner fallback is explicit',()=>{
  const owner={role_code:'system_owner',effective_company_name:'Home tenant'};
  assert.equal(workspaceIdentityLabel(owner,false),'Resolving workspace…');
  assert.equal(workspaceIdentityLabel(owner,true),'System Owner workspace');
  assert.equal(workspaceIdentityLabel({...owner,tenant_context_active:true,tenant_context_company_id:2,effective_company_id:2,effective_company_name:'Selected tenant'},true),'Operational workspace · Selected tenant');
  assert.equal(workspaceIdentityLabel({...owner,tenant_context_active:true,tenant_context_company_id:2,effective_company_id:3,effective_company_name:'Wrong tenant'},true),'Operational workspace · Unknown');
});
test('linked preview and normal administrator use effective identity without a separate source',()=>{
  for(const role of ['preview','company_administrator'])assert.equal(workspaceIdentityLabel({role,access_mode:'read_only',effective_company_id:5,effective_company_name:'Linked company'},true),'Operational workspace · Linked company');
});

test('workspace provenance fence rejects stale session or effective-company identity',()=>{
  const verified=hydrateDashboardSession({session_token:'synthetic'}, {id:1,effective_company_id:2,company_name:'Verified',permissions:[]});
  assert.equal(hasVerifiedWorkspaceContext(verified,verified),true);
  for(const user of [{...verified.user,id:9},{...verified.user,effective_company_id:3},{...verified.user,tenant_context_active:true}])assert.equal(hasVerifiedWorkspaceContext({...verified,user},verified),false);
  assert.equal(hasVerifiedWorkspaceContext({...verified,session_token:'different'},verified),false);
});
