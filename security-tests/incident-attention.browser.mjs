import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {fileURLToPath} from 'node:url';import {createRequire} from 'node:module';import {createServer} from 'vite';
const require=createRequire(import.meta.url),puppeteer=require(process.env.AEGIS_PUPPETEER_MODULE||'puppeteer'),root=fileURLToPath(new URL('..',import.meta.url));
const output=process.env.AEGIS_ATTENTION_SCREENSHOTS;
test('full App: persistent accurate attention across lifecycle, filters, navigation, failure, tenant and reload',{timeout:120000},async()=>{
 const cacheDir=fs.mkdtempSync(path.join(os.tmpdir(),'aegis-attention-'));
 const entry=`import React from 'react';import{createRoot}from'react-dom/client';import App from '/src/App.jsx';import '/src/index.css';createRoot(document.getElementById('root')).render(<App/>);`;
 const server=await createServer({root,cacheDir,define:{'import.meta.env.VITE_API_BASE_URL':JSON.stringify('http://synthetic-api.invalid')},server:{host:'127.0.0.1',port:0},plugins:[{name:'synthetic-attention',resolveId(id){if(id==='/__attention.jsx')return id;},load(id){if(id==='/__attention.jsx')return entry;},configureServer(s){s.middlewares.use('/__attention',async(req,res,next)=>{if(req.url!=='/'&&req.url!=='')return next();res.setHeader('Content-Type','text/html; charset=utf-8');res.end(await s.transformIndexHtml('/__attention','<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/__attention.jsx"></script>'));});}}]});
 let browser,mode='ok',company=1,allowed=true,rows=[],release;const errors=[],external=[],calls=[],checks=[];let hold=false;
 let canManage=false,accessMode='standard',resolutionMode='unavailable',releaseResolution;
 const submissions=[];
 try{await server.listen();const origin=`http://127.0.0.1:${server.httpServer.address().port}`;browser=await puppeteer.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||await puppeteer.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});const page=await browser.newPage();await page.emulateMediaFeatures([{name:'prefers-color-scheme',value:'dark'}]);await page.setViewport({width:1440,height:1000});
 await page.evaluateOnNewDocument(()=>{const original=window.setInterval.bind(window);window.syntheticPolls=[];window.setInterval=(fn,ms,...args)=>ms===5000?(window.syntheticPolls.push(()=>fn(...args)),-window.syntheticPolls.length):original(fn,ms,...args);window.syntheticTick=()=>{for(const fn of window.syntheticPolls)fn();};localStorage.setItem('aegis-current-user',JSON.stringify({session_token:'SYNTHETIC-ONLY',user:{username:'synthetic.viewer',permissions:['dashboard.view','incidents.view'],company_id:1}}));});
 await page.setRequestInterception(true);page.on('pageerror',e=>errors.push(e.message));page.on('request',async r=>{if(r.url().startsWith(origin)||/^(data:|about:)/.test(r.url()))return r.continue();const url=new URL(r.url());if(url.hostname!=='synthetic-api.invalid'){external.push(url.origin);return r.abort();}const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type'};if(r.method()==='OPTIONS')return r.respond({status:204,headers});calls.push({path:url.pathname,method:r.method(),authorization:r.headers().authorization,company});const resolvePath=url.pathname.match(/^\/incidents\/(\d+)\/resolve$/);
 assert(r.method()==='GET'||(r.method()==='POST'&&(url.pathname==='/admin/heartbeat'||resolvePath)));let data={status:'ok'},status=200;
 if(url.pathname==='/auth/context')data={auth:{id:1,username:'synthetic.viewer',company_id:company,effective_company_id:company,tenant_context_company_id:company,role:'supervisor',access_mode:accessMode,
  permissions:allowed?['dashboard.view','incidents.view','sites.view','guards.view','patrols.view','users.view','analytics.view',...(canManage?['incidents.manage']:[])]:['dashboard.view']}};
 else if(resolvePath){
  const id=Number(resolvePath[1]);
  assert.equal(r.headers().authorization,'Bearer SYNTHETIC-ONLY');
  submissions.push({id,body:JSON.parse(r.postData())});
  const result=resolutionMode;
  if(result==='held-error')await new Promise(resolve=>releaseResolution=resolve);
  if(result==='lost-receipt'){ rows=[]; return r.abort('failed'); }
  if(result==='held-error'){status=503;data={status:'error'};}
  else if(result==='rejected-200')data={status:'error'};
  else if(result==='wrong-incident')data={status:'ok',message:'Incident resolved',incident_id:id+1};
  else if(result==='conflict'){status=409;data={status:'error',code:'INCIDENT_ALREADY_RESOLVED',incident_id:id};}
  else if(result==='forbidden'){status=403;data={status:'error',code:'PERMISSION_DENIED'};}
  else data={status:'ok',message:'Incident resolved',incident_id:id,already_applied:true};
 }
 else if(url.pathname==='/incidents/live')throw new Error('Historical incident polling is forbidden');
 else if(url.pathname==='/incidents/site-monitoring'){
  const captured=rows;data={cards:captured.length?[{id:7,site_id:7,name:'Synthetic Site',site:'Synthetic Site',status:captured.at(-1).status,incidentDbId:captured.at(-1).id,incidentId:'SYNTHETIC-INCIDENT',guard:'Synthetic Guard'}]:[],open_incident_counts:{active:captured.filter(r=>r.status==='active').length,in_progress:captured.filter(r=>r.status==='in_progress').length}};
  if(hold)await new Promise(resolve=>release=resolve);
  if(mode==='error'){status=503;data={status:'error'};}
  if(mode==='malformed')data.open_incident_counts=null;
  if(mode==='legacy')delete data.open_incident_counts;
 }
 else if(url.pathname==='/incidents/resolved')data={status:'ok',incidents:[]};
 else if(url.pathname==='/dashboard/metrics')data={activeIncidents:rows.filter(r=>r.status!=='resolved').length,alertsToday:0,responseTime:'0m',guardsOnDuty:0};
 else if(url.pathname==='/dashboard/incident-timeline')data={status:'normal'};
 else if(url.pathname==='/sites')data={sites:[]};
 await r.respond({status,headers,contentType:'application/json',body:JSON.stringify(data)});
 });
 const count=async()=>page.$eval('.sidebar-item[role="button"] .incident-attention-count',e=>e.textContent).catch(()=>null);
 const waitCount=async n=>page.waitForFunction(n=>document.querySelector('.sidebar-item[role="button"] .incident-attention-count')?.textContent===String(n),{},n);
 const tick=async()=>{await page.evaluate(()=>window.syntheticTick());};
 const nav=async text=>{await page.locator(new Function(`return [...document.querySelectorAll('.sidebar-item')].find(e=>e.childNodes[0]?.textContent.trim()===${JSON.stringify(text)});`)).click();};
 const snap=async name=>{if(output){fs.mkdirSync(output,{recursive:true});await page.screenshot({path:path.join(output,name+'.png'),fullPage:true});}};
 await page.goto(origin+'/__attention');await page.waitForSelector('.sidebar-item[role="button"]');await page.waitForFunction(()=>document.querySelector('.sidebar-item[role="button"]')?.getAttribute('aria-label').includes('0 open'));
 assert.equal(await count(),null);checks.push('normal verified zero');
 rows=[{id:1,site_id:7,status:'active'}];await tick();await waitCount(1);assert(await page.$('.sidebar-item.incident-attention-active'));await nav('Live Incidents');await page.waitForSelector('.active-alert-button');await page.click('.active-alert-button');assert.equal(await page.$eval('.active-alert-button',e=>e.getAttribute('aria-pressed')),'true');assert.equal(await page.$eval('.active-alert-button',e=>getComputedStyle(e).animationName),'flowBlink');checks.push('Active selected keeps existing red animation');
 rows=[{id:1,site_id:7,status:'in_progress'}];await tick();await page.waitForSelector('.sidebar-item.incident-attention-progress');assert(await page.$('.progress-alert-button'));assert.equal(await page.$('.active-alert-button'),null);await page.click('.progress-alert-button');assert.equal(await page.$eval('.progress-alert-button',e=>e.getAttribute('aria-pressed')),'true');assert.equal(await page.$eval('textarea[placeholder="Additional information obtained during communication with the guard."]',e=>e.closest('label').textContent.trim()),'Additional Guard Information');await snap('after-in-progress-desktop');checks.push('Active → In Progress persists orange');
 rows=[{id:1,site_id:7,status:'in_progress'},{id:2,site_id:7,status:'active'},{id:3,site_id:7,status:'in_progress'}];await tick();await waitCount(3);assert(await page.$('.sidebar-item.incident-attention-active'));assert.equal(await page.$eval('.active-alert-button .incident-attention-count',e=>e.textContent),'1');assert.equal(await page.$eval('.progress-alert-button .incident-attention-count',e=>e.textContent),'2');for(const selector of ['.active-alert-button','.progress-alert-button']){await page.click(selector);assert(await page.$('.active-alert-button'));assert(await page.$('.progress-alert-button'));}checks.push('three incidents same site, simultaneous status filters and red sidebar priority');
 await nav('Dashboard');await waitCount(3);await page.focus('.sidebar-item[role="button"]');await page.keyboard.press('Enter');await page.waitForSelector('.active-alert-button');await nav('Sites');await waitCount(3);await nav('Live Incidents');await page.waitForSelector('.active-alert-button');checks.push('page navigation does not clear attention');await snap('after-mixed-desktop');
 mode='error';await tick();await page.waitForSelector('.sidebar-item .incident-attention-stale');assert.equal(await count(),'3');assert.match(await page.$eval('.sidebar-item[role="button"]',e=>e.getAttribute('aria-label')),/last confirmed/);await snap('after-stale-desktop');mode='malformed';await tick();assert.equal(await count(),'3');mode='legacy';await tick();assert.equal(await count(),'3');mode='ok';await tick();await page.waitForFunction(()=>!document.querySelector('.sidebar-item .incident-attention-stale'));checks.push('503, null aggregate and legacy Backend preserve counts; successful recovery clears stale marker');
 for(const width of [320,360,390,430]){await page.setViewport({width,height:900});await nav('Settings');await page.waitForFunction(()=>[...document.querySelectorAll('h1')].some(e=>e.textContent==='Settings'));const pinned=await page.$eval('.sidebar-item[role="button"]',e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1});assert(pinned);assert(await page.evaluate(()=>{const a=document.querySelector('.sidebar-item[role="button"]').getBoundingClientRect(),b=document.querySelector('.sidebar-item.active').getBoundingClientRect();return b.left>=a.right-1&&b.right<=innerWidth+1;}));await page.locator(()=>document.querySelector('.sidebar-item[role="button"]')).click();await page.waitForSelector('.active-alert-button');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);const visible=await page.$eval('.sidebar-item[role="button"]',e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1});assert(visible);await snap('after-mixed-'+width);}checks.push('320/360/390/430 mobile no horizontal document overflow and visible sidebar badge');
 await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);for(const selector of ['.sidebar-item.incident-attention-active','.active-alert-button','.progress-alert-button'])assert.equal(await page.$eval(selector,e=>getComputedStyle(e).animationName),'none');checks.push('reduced motion retains static attention');
 await page.setViewport({width:1440,height:1000});await page.reload();await waitCount(3);checks.push('reload recomputes from authenticated API');
 company=2;rows=[];hold=true;await page.reload();await page.waitForSelector('.sidebar-item[role="button"]');assert.notEqual(await count(),'3');hold=false;release();await page.waitForFunction(()=>document.querySelector('.sidebar-item[role="button"]')?.getAttribute('aria-label').includes('0 open'));assert.equal(await count(),null);checks.push('tenant switch immediately removes previous count before delayed new response');
 mode='error';await page.reload();await page.waitForFunction(()=>document.querySelector('.sidebar-item[role="button"] .incident-attention-count')?.textContent==='?');assert(!await page.$('.sidebar-item.incident-attention-active'));mode='ok';rows=[{id:5,site_id:7,status:'in_progress'}];await tick();await waitCount(1);checks.push('initial API failure is unknown and recovers');
 rows=[{id:5,site_id:7,status:'resolved'}];await tick();await page.waitForFunction(()=>document.querySelector('.sidebar-item[role="button"]')?.getAttribute('aria-label').includes('0 open'));assert.equal(await count(),null);checks.push('Resolved clears badge only on confirmed response');
 allowed=false;const beforeCalls=calls.filter(c=>c.path==='/incidents/site-monitoring').length;await page.reload();await page.waitForSelector('.sidebar-item');assert.equal(await page.$('.sidebar-item[role="button"]'),null);await tick();assert.equal(calls.filter(c=>c.path==='/incidents/site-monitoring').length,beforeCalls);checks.push('permission removal hides menu and stops incident polling');

 const notes=['Supervisor Name','Supervisor notes','Guard Contact','Guard notes','Residence Contact','Residence notes','Admin notes'];
 const prepareInvestigation=async()=>{
  await nav('Live Incidents');await page.waitForSelector('.progress-alert-button');
  await page.click('.progress-alert-button');await page.waitForSelector('.incident-resolution-fields');
 };
 const readDraft=()=>page.$$eval('.incident-resolution-fields input,.incident-resolution-fields textarea',fields=>fields.map(field=>field.value));
 const resolutionError=()=>page.$eval('.incident-resolution-error',e=>e.textContent);
 const submitResolution=()=>page.click('.resolve-button');
 allowed=true;canManage=true;rows=[{id:16,status:'in_progress'}];
 await page.reload();await prepareInvestigation();
 const fields=await page.$$('.incident-resolution-fields input,.incident-resolution-fields textarea');
 assert.equal(fields.length,notes.length);
 for(const [index,field] of fields.entries()){
  await field.focus();
  await page.keyboard.down('Control');await page.keyboard.press('A');await page.keyboard.up('Control');
  await page.keyboard.press('Backspace');await field.type(notes[index]);
 }
 assert.deepEqual(await readDraft(),notes);
 resolutionMode='held-error';
 await page.$eval('.resolve-button',button=>{button.click();button.click();});
 await page.waitForSelector('.resolve-button:disabled');
 assert.equal(await page.$eval('.incident-resolution-fields',field=>field.disabled),true);
 assert.equal(await page.$$('.incident-detail-card.in-progress').then(cards=>cards.length),1);
 const waitUntil=Date.now()+5000;
 while(!releaseResolution&&Date.now()<waitUntil)await new Promise(resolve=>setTimeout(resolve,10));
 assert.ok(releaseResolution);
 assert.equal(submissions.length,1);
 assert.equal(submissions[0].body.approved_by,undefined);
 releaseResolution();releaseResolution=null;
 await page.waitForSelector('.incident-resolution-error');
 assert.match(await resolutionError(),/could not be confirmed/);
 assert.deepEqual(await readDraft(),notes);
 for(const result of ['rejected-200','wrong-incident','forbidden']){
  resolutionMode=result;await submitResolution();
  await page.waitForSelector('.incident-resolution-error');
  assert.match(await resolutionError(),result==='forbidden'?/not authorized/:/could not be confirmed/);
  assert.deepEqual(await readDraft(),notes);
 }
 resolutionMode='lost-receipt';await submitResolution();await page.waitForSelector('.incident-resolution-error');
 await tick();await page.waitForFunction(()=>document.querySelector('.sidebar-item[role="button"]')?.getAttribute('aria-label').includes('0 open'));
 assert.deepEqual(await readDraft(),notes,'unconfirmed request retains the card and every field even when polling omits it');
 await page.click('.live-incident-filters button:first-child');
 await page.waitForSelector('.incident-detail-card .incident-resolution-error');
 await page.click('.live-incident-filters button:nth-child(4)');
 await nav('Dashboard');await nav('Live Incidents');await page.waitForSelector('.incident-resolution-error');
 assert.deepEqual(await readDraft(),notes,'draft is restored after changing pages');
 rows=[{id:16,status:'in_progress'}];await tick();await waitCount(1);
 resolutionMode='confirmed';await submitResolution();
 await page.waitForSelector('.incident-detail-card.in-progress',{hidden:true});
 const staleRefresh=page.waitForResponse(response=>response.url().endsWith('/incidents/site-monitoring'));
 await tick();await staleRefresh;await page.waitForNetworkIdle({idleTime:100});
 assert.equal(await page.$('.incident-detail-card.in-progress'),null,'a stale poll cannot restore a confirmed investigation');
 assert.equal(submissions.length,6);
 assert.ok(submissions.every(submission=>JSON.stringify(submission.body)===JSON.stringify(submissions[0].body)));
 checks.push('Resolution blocks duplicate clicks, keeps all draft fields on HTTP, JSON, access and network failures, and accepts a matching retry receipt after a lost response');

 rows=[{id:17,status:'in_progress'}];await tick();await page.waitForSelector('.incident-resolution-fields');
 resolutionMode='conflict';await submitResolution();await page.waitForSelector('.incident-resolution-error');
 assert.match(await resolutionError(),/already been resolved/);
 rows=[];await tick();await page.waitForFunction(()=>document.querySelector('.sidebar-item[role="button"]')?.getAttribute('aria-label').includes('0 open'));
 assert.ok(await page.$('.incident-resolution-fields'));assert.equal(await page.$('.resolve-button'),null);
 checks.push('Concurrent resolution leaves the losing investigation visible with a conflict notice and prevents another write');

 rows=[{id:18,status:'in_progress'}];canManage=false;
 await page.reload();await prepareInvestigation();assert.equal(await page.$('.resolve-button'),null);
 canManage=true;accessMode='read_only';
 await page.reload();await prepareInvestigation();assert.equal(await page.$('.resolve-button'),null);
 assert.equal(submissions.length,7);
 checks.push('Viewer and read-only preview cannot submit a resolution');
 assert.equal(calls.filter(c=>c.path==='/incidents/live').length,0);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert(calls.filter(c=>c.path==='/incidents/site-monitoring').every(c=>c.method==='GET'&&c.authorization==='Bearer SYNTHETIC-ONLY'));console.log(JSON.stringify({checks,externalRequests:external.length,pageErrors:errors.length,providerDispatch:0}));
 }finally{releaseResolution?.();await browser?.close();await server.close();fs.rmSync(cacheDir,{recursive:true,force:true});}
});
