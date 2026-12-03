import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
function loader(fetch){let responses={},states={};const identity={current:'tenant-A'};const scope={fetch,API_BASE_URL:'https://synthetic.invalid',reportIdentityRef:identity,currentUser:{},getDashboardSessionToken:()=> 'synthetic-only',setGuardQuestionnaireResponses:fn=>responses=fn(responses),setGuardQuestionnaireReadState:fn=>states=fn(states),console:{error:()=>{}}};vm.createContext(scope);vm.runInContext(source.slice(source.indexOf('const loadGuardNotesForIncident ='),source.indexOf('const handleDownloadIncidentReport ='))+';this.load=loadGuardNotesForIncident;',scope);return {scope,identity,responses:()=>responses,states:()=>states};}
test('answer view preserves endpoint/auth and represents loaded, empty and failed requests without changing independent notes',async()=>{
 let result={ok:true,json:async()=>({status:'ok',responses:[{question_key:'q1',answer:'synthetic\nline'}]})};const calls=[];const x=loader(async(...args)=>{calls.push(args);return result;});
 const loading=x.scope.load(42);assert.equal(x.states()[42].status,'loading');await loading;assert.equal(x.states()[42].status,'loaded');assert.equal(x.responses()[42][0].answer,'synthetic\nline');assert.equal(calls[0][0],'https://synthetic.invalid/incidents/42/guard-responses');assert.equal(calls[0][1].headers.Authorization,'Bearer synthetic-only');
 result={ok:true,json:async()=>({status:'ok',responses:[]})};await x.scope.load(42);assert.equal(x.responses()[42].length,0);
 result={ok:false,json:async()=>({status:'error'})};await x.scope.load(42);assert.equal(x.states()[42].status,'error');
});
test('late success and failure from a previous tenant/session cannot populate new response view state',async()=>{
 for(const fail of [false,true]){let release;const x=loader(()=>new Promise((resolve,reject)=>release=()=>fail?reject(Error('synthetic')):resolve({ok:true,json:async()=>({status:'ok',responses:[{answer:'tenant-A'}]})})));const pending=x.scope.load(42);x.identity.current='tenant-B';release();await pending;assert.equal(x.responses()[42],undefined);assert.equal(x.states()[42].identity,'tenant-A');assert.notEqual(x.states()[42].identity,x.identity.current);}
});
