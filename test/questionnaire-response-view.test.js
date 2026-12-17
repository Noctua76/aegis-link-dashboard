import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../src/pages/LiveIncidents.jsx',import.meta.url),'utf8');

function loader(request) {
  let answers={};
  const identity={current:'tenant-A'};
  const scope={request, clients:{current:new Map()}, scopeCurrent:()=>identity.current==='tenant-A',
    setAnswers:fn=>answers=fn(answers)};
  vm.createContext(scope);
  const start=source.indexOf('  async function loadAnswers(');
  vm.runInContext(source.slice(start,source.indexOf('  async function resolve(',start))+';this.load=loadAnswers;',scope);
  return {scope,identity,answers:()=>answers};
}

test('answer view preserves endpoint and represents loaded, empty and failed requests without changing independent notes',async()=>{
 let result={response:{ok:true},data:{status:'ok',responses:[{question_key:'q1',answer:'synthetic line'}]}};
 const calls=[];const x=loader(async(...args)=>{calls.push(args);return result;});
 const loading=x.scope.load(42);assert.equal(x.answers()[42].state,'loading');await loading;
 assert.equal(x.answers()[42].state,'loaded');
 assert.equal(x.answers()[42].rows[0].answer,'synthetic line');
 assert.deepEqual(calls[0],['answers:42','/incidents/42/guard-responses']);
 result={response:{ok:true},data:{status:'ok',responses:[]}};await x.scope.load(42);assert.equal(x.answers()[42].rows.length,0);
 result={response:{ok:false},data:{status:'error'}};await x.scope.load(42);assert.equal(x.answers()[42].state,'error');
 assert.match(source,/Authorization:`Bearer \$\{token\}`/);
});
test('late success and failure from a previous tenant/session cannot populate new response view state',async()=>{
 for(const fail of [false,true]){
   let release;
   const x=loader(()=>new Promise((resolve,reject)=>release=()=>fail?reject(Error('synthetic')):
     resolve({response:{ok:true},data:{status:'ok',responses:[{answer:'tenant-A'}]}})));
   const pending=x.scope.load(42);x.identity.current='tenant-B';release();await pending;
   assert.equal(x.answers()[42].rows,undefined);assert.equal(x.answers()[42].state,'loading');
 }
});

test('late history, questionnaire, PDF, preview and resolution responses never leave the old scope', async () => {
  const cases = [
    ['/incidents/history',{},'json'], ['/incidents/42/guard-responses',{},'json'],
    ['/incidents/42/report/pdf',{blob:true},'binary'], ['/incidents/42/report',{},'json'],
    ['/incidents/42/resolve',{method:'POST',body:{admin_notes:'Synthetic draft'},acceptConflict:true},'json'],
  ];
  const start = source.indexOf('  const request = async (');
  const implementation = source.slice(start,source.indexOf('  function cancel(',start));
  for (const [path,options,payload] of cases) {
    let finish, bodyStarted, scopeCurrent=true, denied=0;
    const began = new Promise(resolve=>{bodyStarted=resolve;});
    const clients = {current:new Map()};
    const world = {
      clients, scopeCurrent:()=>scopeCurrent, AbortController, setTimeout, clearTimeout,
      isDenied:status=>status===401||status===403, token:'synthetic',
      API_BASE_URL:'https://synthetic.invalid', draftStore:{},
      onDeniedRef:{current:()=>{denied++;}},
      fetch:async () => {
        const read = () => new Promise(resolve=>{finish=resolve;bodyStarted();});
        return {ok:true,status:200,blob:read,json:read};
      },
    };
    vm.createContext(world);
    vm.runInContext(implementation + ';this.run=request;',world);
    const pending = world.run('old',path,options);
    await began;
    scopeCurrent=false;
    const controller=clients.current.get('old');
    controller.abort();
    clients.current.clear();
    // Returning to the original company does not make the old request current again.
    scopeCurrent=true;
    finish(payload);
    assert.equal(await pending,null,path);
    assert.equal(denied,0);
  }
});
