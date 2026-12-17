import {fixturePage, makeIncident, syntheticSites} from './live-incidents-fixture.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {fileURLToPath} from 'node:url';import {createRequire} from 'node:module';import {createServer} from 'vite';
const require=createRequire(import.meta.url),puppeteer=require(process.env.AEGIS_PUPPETEER_MODULE||'puppeteer'),root=fileURLToPath(new URL('..',import.meta.url));
const output=process.env.AEGIS_ATTENTION_SCREENSHOTS;
test('full App: persistent accurate attention across lifecycle, filters, navigation, failure, tenant and reload',{timeout:120000},async()=>{
 const cacheDir=fs.mkdtempSync(path.join(os.tmpdir(),'aegis-attention-'));
 const entry=`import React from 'react';import{createRoot}from'react-dom/client';import App from '/src/App.jsx';import '/src/index.css';createRoot(document.getElementById('root')).render(<App/>);`;
 const server=await createServer({root,cacheDir,define:{'import.meta.env.VITE_API_BASE_URL':JSON.stringify('http://synthetic-api.invalid')},server:{host:'127.0.0.1',port:0},plugins:[{name:'synthetic-attention',resolveId(id){if(id==='/__attention.jsx')return id;},load(id){if(id==='/__attention.jsx')return entry;},configureServer(s){s.middlewares.use('/__attention',async(req,res,next)=>{if(req.url!=='/'&&req.url!=='')return next();res.setHeader('Content-Type','text/html; charset=utf-8');res.end(await s.transformIndexHtml('/__attention','<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/__attention.jsx"></script>'));});}}]});
 const firstRows=[makeIncident(1,'active'),makeIncident(2,'active'),makeIncident(3,'in_progress'),
   makeIncident(4,'in_progress',syntheticSites[1]),makeIncident(5,'in_progress')];
 let browser,mode='ok',company=1,allowed=true,rows=[],release;
 const errors=[],external=[],calls=[],checks=[],submissions=[];
 let canManage=true,accessMode='standard',resolutionMode='unavailable',releaseResolution;
 let history=Array.from({length:14},(_,index) => makeIncident(41+index,'resolved',syntheticSites[index===0?2:0]));
 const readonly = () => accessMode === 'read_only';
 let holdFeed=false, holdReport=false, releaseReport, answerMode='ok';
 let inFlight=0, maximumInFlight=0;
 try{await server.listen();const origin=`http://127.0.0.1:${server.httpServer.address().port}`;browser=await puppeteer.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||await puppeteer.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});const page=await browser.newPage();await page.emulateMediaFeatures([{name:'prefers-color-scheme',value:'dark'}]);await page.setViewport({width:1440,height:1000});
 await page.evaluateOnNewDocument(()=>{if(window!==window.top)return;const original=window.setInterval.bind(window);window.syntheticPolls=[];window.setInterval=(fn,ms,...args)=>ms===5000?(window.syntheticPolls.push(()=>fn(...args)),-window.syntheticPolls.length):original(fn,ms,...args);window.syntheticTick=()=>{for(const fn of window.syntheticPolls)fn();};localStorage.setItem('aegis-current-user',JSON.stringify({session_token:'SYNTHETIC-ONLY',user:{username:'synthetic.viewer',permissions:['dashboard.view','incidents.view'],company_id:1}}));});
 await page.setRequestInterception(true);page.on('pageerror',e=>errors.push(e.message));page.on('request',async r=>{if(r.url().startsWith(origin)||/^(data:|about:)/.test(r.url()))return r.continue();const url=new URL(r.url());if(url.hostname!=='synthetic-api.invalid'){external.push(url.origin);return r.abort();}const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type'};if(r.method()==='OPTIONS')return r.respond({status:204,headers});calls.push({path:url.pathname,method:r.method(),authorization:r.headers().authorization,company});const resolvePath=url.pathname.match(/^\/incidents\/(\d+)\/resolve$/);
 assert(r.method()==='GET'||(r.method()==='POST'&&(url.pathname==='/admin/heartbeat'||resolvePath)));let data={status:'ok'},status=200;
 if(url.pathname==='/auth/context')data={auth:{id:1,username:'synthetic.viewer',company_id:company,effective_company_id:company,effective_company_name:company===1?'Synthetic Company A':'Synthetic Company B',tenant_context_company_id:company,role:'supervisor',access_mode:accessMode,
  permissions:allowed?['dashboard.view','incidents.view','sites.view','guards.view','patrols.view','users.view','analytics.view',...(canManage?['incidents.manage']:[]),...(!readonly()?['exports.view','audit_logs.view']:[])]:['dashboard.view']}};
 else if(resolvePath){
  const id=Number(resolvePath[1]);
  assert.equal(r.headers().authorization,'Bearer SYNTHETIC-ONLY');
  assert.equal(readonly(),false);
  submissions.push({id,body:JSON.parse(r.postData())});
  const result=resolutionMode;
  if(result==='held-error')await new Promise(resolve=>releaseResolution=resolve);
  if(['lost-receipt','conflict','confirmed'].includes(result)){
    const row=rows.find(row=>Number(row.id)===id);
    if(row){
      history=[{...row,status:'resolved',resolved_at:'2026-12-17T18:00:00Z',resolution:{approved_by:'Synthetic Operator'}},...history];
      rows=rows.filter(record=>record!==row);
    }
  }
  if(result==='lost-receipt')return r.abort('failed');
  if(result==='held-error'||result==='unavailable'){status=503;data={status:'error'};}
  else if(result==='rejected-200')data={status:'error'};
  else if(result==='wrong-incident')data={status:'ok',message:'Incident resolved',incident_id:id+1};
  else if(result==='conflict'){status=409;data={status:'error',code:'INCIDENT_ALREADY_RESOLVED',incident_id:id};}
  else if(result==='forbidden'){status=403;data={status:'error',code:'PERMISSION_DENIED'};}
  else data={status:'ok',message:'Incident resolved',incident_id:id,already_applied:true};
 }
 else if(url.pathname==='/incidents/live')throw new Error('Unbounded historical polling');
 else if(url.pathname==='/incidents/site-monitoring'){
   const captured=company===1?rows:[makeIncident(200,'in_progress',syntheticSites[3],{site_name:'Synthetic Tenant B Only'})];
   data={status:'ok',cards:[],open_incident_counts:{
     active:captured.filter(r=>r.status==='active').length,in_progress:captured.filter(r=>r.status==='in_progress').length
   }};
   if(url.searchParams.has('workspace'))data.workspace=fixturePage(url,[...captured,...(company===1?history:[])]);
   inFlight++;maximumInFlight=Math.max(maximumInFlight,inFlight);
   if(holdFeed)await new Promise(resolve=>release=resolve);
   inFlight--;
   if(mode==='error'){status=503;data={status:'error'};}
   if(mode==='malformed')data.open_incident_counts=null;
   if(mode==='legacy')delete data.open_incident_counts;
   if(mode==='denied'){status=403;data={status:'error'};}
 }
 else if(url.pathname==='/incidents/history')data={status:'ok',history:fixturePage(url,company===1?history:[])};
 else if(url.pathname.endsWith('/guard-responses')){
   if(answerMode==='error'){status=503;data={status:'error'};}
   else data={status:'ok',responses:[{question_key:'1',question_text:'Synthetic answer prompt',answer:'Synthetic answer'}]};
 }
 else if(url.pathname.endsWith('/report')){
   if(holdReport)await new Promise(resolve=>releaseReport=resolve);
   data={status:'ok',incident:{incident_ref:'SYN-41'},investigation:{admin_notes:'Synthetic report'}};
 }
 else if(url.pathname.endsWith('/report/pdf'))return r.respond({status,headers,contentType:'application/pdf',body:'%PDF-1.4 Synthetic'});
 else if(url.pathname==='/event-logs')data={status:'ok',logs:[{id:1,event_type:'TEST_ALERT',source:'Synthetic',status:'completed'}]};
 else if(url.pathname==='/dashboard/metrics')data={activeIncidents:rows.filter(r=>r.status!=='resolved').length,alertsToday:0,responseTime:'0m',guardsOnDuty:0};
 else if(url.pathname==='/dashboard/incident-timeline')data={status:'normal'};
 else if(url.pathname==='/sites')data={sites:[]};
 await r.respond({status,headers,contentType:'application/json',body:JSON.stringify(data)}).catch(()=>{});
 });
 const count=async()=>page.$eval('.sidebar-item[role="button"] .incident-attention-count',e=>e.textContent).catch(()=>null);
 const waitCount=async n=>page.waitForFunction(n=>document.querySelector('.sidebar-item[role="button"] .incident-attention-count')?.textContent===String(n),{},n);
 const tick=async()=>{await page.evaluate(()=>window.syntheticTick());};
 async function refreshFeed(nextMode) {
   mode=nextMode;
   const received=page.waitForResponse(response=>new URL(response.url()).pathname==='/incidents/site-monitoring',{timeout:6000});
   await tick();
   await received;
   // The next synthetic tick must run after the tracker has processed this response.
   await page.waitForNetworkIdle({idleTime:40});
 }
 const nav=async text=>{await page.locator(new Function(`return [...document.querySelectorAll('.sidebar-item')].find(e=>e.childNodes[0]?.textContent.trim()===${JSON.stringify(text)});`)).click();};
 const snap=async name=>{if(output){fs.mkdirSync(output,{recursive:true});await page.screenshot({path:path.join(output,name+'.png'),fullPage:true});}};
 const waitText = (selector, fragment) => page.waitForFunction(
   (selector, fragment)=>document.querySelector(selector)?.textContent.includes(fragment), {timeout:6000},selector,fragment);
 const click = async label => {
   const button = page.locator(new Function(`return [...document.querySelectorAll('main button')].find(e=>e.textContent.trim()===${JSON.stringify(label)} && !e.disabled && e.getClientRects().length);`));
   await button.setTimeout(6000).click();
 };
 const row = async id => {await page.waitForSelector('#incident-row-'+id,{visible:true,timeout:6000});await page.click('#incident-row-'+id);await waitText('.li-detail-head','SYN-'+id);};
 const activateRow = async (id, key) => {
   const selector='#incident-row-'+id;
   await page.waitForSelector(selector,{visible:true,timeout:6000});
   await page.focus(selector);
   await page.keyboard.press(key);
 };
 const waitDetailFocus = id => page.waitForFunction(id=>
   document.activeElement===document.querySelector('.li-detail-head h2') &&
   document.querySelector('.li-detail-head p')?.textContent.includes('SYN-'+id), {timeout:6000},id);
 const view = async value => {
   await page.click(`.li-tabs button:nth-child(${value})`);
   await page.waitForSelector('.li-tabs button:nth-child('+value+')[aria-pressed="true"]');
 };
 const search = async text => {
   const input=await page.$('input[type="search"]');
   await input.click({clickCount:3});await page.keyboard.press('Backspace');if(text)await input.type(text);
 };
 const submit = async () => {await click('Approve & Resolve');await page.waitForSelector('dialog[open]');await click('Confirm resolution');};
 await page.goto(origin+'/__attention');
 await waitText('.sidebar-item[role="button"]','Live Incidents');
 await page.waitForFunction(()=>document.querySelector('.sidebar-item[role="button"]')?.getAttribute('aria-label').includes('0 open'));
 assert.equal(await count(),null);await nav('Live Incidents');await waitText('.li-feed','No open incidents');
 rows=firstRows;await tick();await waitCount(5);
 assert.equal(await page.$eval('.li-counts',e=>[...e.querySelectorAll('strong')].map(n=>n.textContent).join(',')),'5,2,3');
 assert.equal(await page.$eval('.li-queue ul',e=>e.children.length),2);
 assert.ok(await page.$('.sidebar-item.incident-attention-active'));
 await snap('open-1440');
 await click('Next');await waitText('.li-queue ul','SYN-5');
 await search('SYN-4');await waitText('.li-queue .li-section-head','1 result');await waitText('.li-queue ul','SYN-4');
 assert.equal(await page.$eval('.li-queue ul',e=>e.children.length),1);
 await click('Clear filters');
 await view(5);await waitText('.li-panel','Synthetic Office');await snap('site-status-1440');
 await view(3);
 holdFeed=true;
 await activateRow(5,'Enter');
 await page.waitForFunction(()=>document.activeElement?.classList.contains('li-detail'),{timeout:6000});
 const focusDeadline=Date.now()+5000;
 while(!release&&Date.now()<focusDeadline)await new Promise(resolve=>setTimeout(resolve,10));
 assert.equal(typeof release,'function');
 holdFeed=false;release();release=null;
 await waitDetailFocus(5);
 await page.keyboard.press('Tab');
 assert.equal(await page.evaluate(()=>document.activeElement===document.querySelector('.li-investigation input')),true);
 await activateRow(4,'Space');
 await waitDetailFocus(4);
 await page.keyboard.press('Tab');
 assert.equal(await page.evaluate(()=>document.activeElement===document.querySelector('.li-investigation input')),true);
 await row(5);await page.waitForSelector('.li-investigation textarea');
 await page.type('.li-investigation textarea','Retained draft five');
 await page.waitForSelector('.resolve-button:not(:disabled)');
 await row(4);await page.type('.li-investigation textarea','Independent draft four');
 await row(5);assert.equal(await page.$eval('.li-investigation textarea',e=>e.value),'Retained draft five');
 const notes=await page.$('.li-investigation textarea');await notes.focus();await tick();
 await page.waitForNetworkIdle({idleTime:60});
 assert.equal(await page.evaluate(()=>document.activeElement?.value),'Retained draft five');
 answerMode='error';await click('Load questionnaire answers');await waitText('.guard-questionnaire-error','could not be loaded');
 answerMode='ok';await click('Load questionnaire answers');await waitText('.guard-questionnaire-answer','Synthetic answer');
 await snap('in-progress-1440');

 await click('Approve & Resolve');await waitText('.li-dialog','SYN-5');await click('Cancel');
 assert.equal(submissions.length,0);
 resolutionMode='held-error';await click('Approve & Resolve');
 await page.evaluate(()=>{const confirm=[...document.querySelectorAll('dialog button')].find(e=>e.textContent==='Confirm resolution');confirm.click();confirm.click();});
 const deadline=Date.now()+5000;
 while(!releaseResolution&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,10));
 assert.equal(typeof releaseResolution,'function');assert.equal(submissions.length,1);
 releaseResolution();await waitText('.incident-resolution-error','could not be confirmed');
 assert.equal(await page.$eval('.li-investigation textarea',e=>e.value),'Retained draft five');
 for(const result of ['rejected-200','wrong-incident']){
   resolutionMode=result;await submit();await waitText('.incident-resolution-error','could not be confirmed');
   assert.equal(await page.$eval('.li-investigation textarea',e=>e.value),'Retained draft five');
 }
 resolutionMode='lost-receipt';await submit();await waitText('.incident-resolution-error','could not be confirmed');await tick();
 await waitText('.li-detail-head','Resolved');await page.waitForSelector('details');
 await page.waitForNetworkIdle({idleTime:40});
 resolutionMode='confirmed';await click('Retry confirmation of prior submission');await click('Confirm resolution');
 await waitText('.li-notice','Incident resolved.');
 assert.ok(submissions.slice(0,5).every(row=>JSON.stringify(row.body)===JSON.stringify(submissions[0].body)));
 await snap('resolved-1440');
 assert.equal(await page.$('.li-investigation'),null);
 await view(3);await row(4);assert.equal(await page.$eval('.li-investigation textarea',e=>e.value),'Independent draft four');
 resolutionMode='conflict';await submit();await waitText('.li-detail-head','Resolved');
 await waitText('.incident-resolution-error','Another operator');assert.equal(await page.$('.resolve-button'),null);
 assert.ok(await page.$('details'));

 await view(4);await search('SYN-41');await row(41);
 await click('Preview Report / Print');await page.waitForSelector('iframe[title="Incident Report Preview"]');
 assert.equal(await page.$eval('iframe[title="Incident Report Preview"]',e=>e.sandbox.value),'allow-scripts allow-modals');
 await click('Close');await click('Download PDF');
 await click('Recent Alert Activity');await waitText('dialog','TEST_ALERT');await click('Close');

 await view(1);await waitText('.li-feed','current');await page.waitForNetworkIdle({idleTime:40});
 holdFeed=true;await tick();
 while(!release)await new Promise(resolve=>setTimeout(resolve,10));
 const beforeRepeated=calls.filter(c=>c.path==='/incidents/site-monitoring').length;
 await tick();await tick();
 assert.equal(calls.filter(c=>c.path==='/incidents/site-monitoring').length,beforeRepeated);
 holdFeed=false;release();release=null;
 await page.waitForNetworkIdle({idleTime:40});
 await refreshFeed('error');await waitText('.li-feed','stale');await snap('stale-1440');
 assert.ok(await page.$('.sidebar-item .incident-attention-stale'));
 await refreshFeed('malformed');await waitText('.li-feed','stale');
 await refreshFeed('legacy');await waitText('.li-feed','stale');
 await refreshFeed('ok');await waitText('.li-feed','current');
 await refreshFeed('denied');await waitText('.li-feed','unavailable');await snap('unavailable-1440');
 assert.equal(await page.$('.li-row'),null);
 await refreshFeed('ok');await waitText('.li-feed','current');

 for (const width of [320,390,1440]) {
   await page.setViewport({width,height:900});await view(1);await waitText('.li-queue ul','SYN-2');
   if(width<850){
     await activateRow(2,width===320?'Enter':'Space');
     await waitDetailFocus(2);
     await page.keyboard.press('Tab');
     assert.equal(await page.evaluate(()=>document.activeElement?.textContent.trim()),'Back to queue');
     await page.keyboard.press('Enter');
     await page.waitForFunction(()=>document.activeElement?.id==='incident-row-2',{timeout:6000});
     await page.keyboard.press('Tab');
     assert.equal(await page.evaluate(()=>document.activeElement?.id),'incident-row-1');
   }
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   if(width!==1440)await snap('open-'+width);
 }
 await view(4);await search('SYN-41');await row(41);
 holdReport=true;await click('Preview Report / Print');
 while(!releaseReport)await new Promise(resolve=>setTimeout(resolve,10));
 company=2;accessMode='read_only';await page.reload();await waitCount(1);holdReport=false;releaseReport();
 await nav('Live Incidents');await view(1);await waitText('.li-queue ul','Synthetic Tenant B Only');
 assert.equal(await page.$('iframe[title="Incident Report Preview"]'),null);
 assert.equal(await page.$eval('.li-counts',e=>[...e.querySelectorAll('strong')].map(n=>n.textContent).join(',')),'1,0,1');
 assert.ok(!(await page.$eval('.live-incidents',e=>e.textContent)).includes('Retained draft five'));
 assert.ok(!(await page.$eval('.live-incidents',e=>e.textContent)).includes('Recent Alert Activity'));
 await row(200);assert.equal(await page.$('.resolve-button'),null);
 await snap('read-only-1440');
 allowed=false;await page.reload();await page.waitForSelector('.sidebar-item');
 assert.equal(await page.$('.sidebar-item[role="button"]'),null);
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 assert.equal(calls.filter(c=>c.path==='/incidents/live').length,0);
 assert.equal(maximumInFlight,1);
 console.log(JSON.stringify({keyboardFocus:['desktop Enter','desktop Space','Tab into investigation','mobile 320/390 return and Tab'],
   scopedCompanies:2,submissions:submissions.length,monitoringCalls:calls.filter(c=>c.path==='/incidents/site-monitoring').length,
   maximumInFlight,externalRequests:external.length,pageErrors:errors.length,providerDispatch:0}));
 }finally{releaseResolution?.();release?.();releaseReport?.();await browser?.close();await server.close();fs.rmSync(cacheDir,{recursive:true,force:true});}
});
