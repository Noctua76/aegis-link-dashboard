import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {createServer} from 'vite';
const require=createRequire(import.meta.url),puppeteer=require(process.env.AEGIS_PUPPETEER_MODULE||'puppeteer');
const root=fileURLToPath(new URL('..',import.meta.url));
const output=process.env.AEGIS_OPERATIONAL_SCREENSHOTS;
const sample=[{site_id:1,site_name:'North Gate',guard_id:11,full_name:'Demo Guard Alpha',check_in_time:'2026-12-05T07:47:10'},{site_id:2,site_name:'West Reception',guard_id:null,full_name:null,check_in_time:null},{site_id:3,site_name:'Logistics Centre',guard_id:12,full_name:'Demo Guard Beta',check_in_time:'2026-12-05T08:15:00'}];
test('Guard intelligence: active/off-duty causes, acknowledgement and notes, history filters, tenant reset, responsive real Chromium',{timeout:120000},async()=>{
 const cacheDir=fs.mkdtempSync(path.join(os.tmpdir(),'aegis-duty-'));
 const entry=`import React from 'react';import{createRoot}from'react-dom/client';import App from '/src/App.jsx';import '/src/index.css';createRoot(document.getElementById('root')).render(<App/>);`;
 const server=await createServer({root,cacheDir,define:{'import.meta.env.VITE_API_BASE_URL':JSON.stringify('http://synthetic-api.invalid')},server:{host:'127.0.0.1',port:0},plugins:[{name:'synthetic-duty',resolveId(id){if(id==='/__duty.jsx')return id;},load(id){if(id==='/__duty.jsx')return entry;},configureServer(s){s.middlewares.use('/__duty',async(req,res,next)=>{if(req.url!=='/'&&req.url!=='')return next();res.setHeader('Content-Type','text/html; charset=utf-8');res.end(await s.transformIndexHtml('/__duty','<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/__duty.jsx"></script>'));});}}]});
 let browser,rows=structuredClone(sample),mode='ok',company=1,allowed=true,hold=false;let ambiguous=2;const shift={session_id:10,site_id:1,schedule_status:'recorded_session_schedule',scheduled_start:'2026-12-05T05:00:00Z',actual_start:'2026-12-05T05:47:10Z',actual_end:null,deviation_seconds:2830,punctuality:'late',tolerance_seconds:900,schedule_basis:'Original session INSERT receipt',receipt_id:101};let dutyHistory=false;let severity='attention',opStatus='ready',ack=false,noteText='',historyMode='ok';const started=new Date(Date.now()-125000).toISOString();const cause=()=>({id:41,source_started_at:new Date(Date.now()-3600000).toISOString(),observed_at:started,description:severity==='critical'?'Open Panic Alert':'Patrol overdue',severity,reason_code:severity==='critical'?'PANIC_OPEN':'PATROL_OVERDUE',started_at:started,site_name:'North Gate',incident_id:severity==='critical'?900:null,acknowledged_at:ack?started:null});const history=()=>({id:41,shift,company_id:company,guard_id:11,guard_name:'Demo Guard Alpha',site_name:'North Gate',session_id:10,operational_state:dutyHistory?'on_duty':severity,severity:dutyHistory?'normal':severity,description:dutyHistory?'Guard session':cause().description,reason_code:dutyHistory?'DUTY_SESSION':cause().reason_code,started_at:started,ended_at:null,source_started_at:new Date(Date.now()-3600000).toISOString(),source_ended_at:null,source_duration_seconds:null,source_start_captured_at:new Date(Date.now()-3500000).toISOString(),source_end_captured_at:null,acknowledged_at:ack?started:null,actions:noteText?[{id:2,action:'note',at:started,actor_name:'Synthetic Admin',note:noteText}]:[],actions_more:false});const pending=[],calls=[],external=[],errors=[],checks=[];
 try{
 await server.listen();const origin=`http://127.0.0.1:${server.httpServer.address().port}`;
 browser=await puppeteer.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||await puppeteer.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
 const page=await browser.newPage();await page.emulateTimezone('Europe/Athens');await page.emulateMediaFeatures([{name:'prefers-color-scheme',value:'dark'}]);await page.setViewport({width:1440,height:1000});
 await page.evaluateOnNewDocument(()=>{const original=window.setInterval.bind(window);window.syntheticDutyPolls=[];window.setInterval=(fn,ms,...a)=>ms===10000?(window.syntheticDutyPolls.push(()=>fn(...a)),-window.syntheticDutyPolls.length):original(fn,ms,...a);window.syntheticDutyTick=()=>{for(const fn of window.syntheticDutyPolls)fn()};localStorage.setItem('aegis-active-menu','Dashboard');localStorage.setItem('aegis-current-user',JSON.stringify({session_token:'SYNTHETIC-ONLY',user:{username:'synthetic.viewer',permissions:['dashboard.view','guards.view','guards.manage','sites.view'],company_id:1}}));});
 await page.setRequestInterception(true);page.on('pageerror',e=>errors.push(e.message));page.on('request',async r=>{
 if(r.url().startsWith(origin)||/^(data:|about:)/.test(r.url()))return r.continue();const url=new URL(r.url());if(url.hostname!=='synthetic-api.invalid'){external.push(url.origin);return r.abort()}
 const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type'};
 if(r.method()==='OPTIONS')return r.respond({status:204,headers});
 calls.push({path:url.pathname,method:r.method(),authorization:r.headers().authorization,company});assert.ok(r.method()==='GET'||(r.method()==='POST'&&(url.pathname==='/admin/heartbeat'||/^\/guards\/operational\/history\/\d+\/(notes|acknowledge)$/.test(url.pathname))));
 let data={status:'ok'},status=200;
 if(url.pathname==='/auth/context')data={auth:{id:1,username:'synthetic.viewer',company_id:company,effective_company_id:company,tenant_context_company_id:company,role:'supervisor',permissions:allowed?['dashboard.view','guards.view','guards.manage','sites.view']:['dashboard.view']}};
 else if(url.pathname==='/guards/active'){
  data={status:'ok',guards:structuredClone(rows),operational:{status:opStatus,coverage:{status:ambiguous?'limited':'no_known_ambiguity',ambiguous_patrols:ambiguous},guards:opStatus==='unavailable'?undefined:[{guard_id:11,guard_name:'Demo Guard Alpha',site_id:1,site_name:'North Gate',severity,duty_sessions:[shift],causes:severity==='normal'?[]:[cause()]}]}};
  if(mode==='error'){status=503;data={status:'error'}}
  if(mode==='malformed')data={status:'ok',guards:{}};
  if(mode==='denied'){status=403;data={status:'error'}}
  if(mode==='denied-text'){status=403;data='Forbidden'}
  if(hold)await new Promise(resolve=>pending.push(resolve));
 }
 else if(url.pathname==='/guards/operational/history') {data={status:'ok',items:[history()],next_cursor:null};if(historyMode==='denied'){status=403;data={status:'error'}}if(historyMode==='error'){status=503;data={status:'error'}}}
 else if(url.pathname.endsWith('/acknowledge')) {ack=true;data={status:'ok',action:{id:3}};assert.ok(JSON.parse(r.postData()).request_id);}
 else if(url.pathname.endsWith('/notes')) {noteText=JSON.parse(r.postData()).note;data={status:'ok',action:{id:4}};}
 else if(url.pathname==='/sites')data={status:'ok',sites:[{id:1,name:'Synthetic North Site',location:'Synthetic City',site_phone:'TEST-ONLY',guards_assigned:2,on_duty:1,active_guard:'Demo Guard Alpha',status_class:'normal',status_label:'Normal'}]};
 else if(url.pathname==='/dashboard/metrics')data={activeIncidents:0,alertsToday:0,responseTime:'—',guardsOnDuty:2};
 else if(url.pathname==='/dashboard/incident-timeline')data={status:'normal'};
 await r.respond({status,headers,contentType:'application/json',body:typeof data==='string'?data:JSON.stringify(data)}).catch(()=>{});
 });
 const tick=()=>page.evaluate(()=>window.syntheticDutyTick());
 const snap=async name=>{if(output){fs.mkdirSync(output,{recursive:true});await page.screenshot({path:path.join(output,name+'.png'),fullPage:true});}};
 const tone=async value=>page.waitForSelector('.guard-duty-card--'+value);
 await page.goto(origin+'/__duty');await tone('attention');assert.match(await page.$eval('.guard-duty-card--attention',e=>e.textContent),/Late start.*47m 10s.*Scheduled start.*Actual start/s);await page.waitForSelector('.guard-coverage-notice');assert.match(await page.$eval('.guard-coverage-notice',e=>e.textContent),/2 patrol occurrences.*No guard is assigned responsibility/);assert.match(await page.$eval('.guard-duty-card--attention',e=>e.textContent),/Source start.*Observed.*Assessment age/s);
 assert.match(await page.$eval('.guard-operational-count--attention',e=>e.textContent),/1 Attention/);
 assert.equal(await page.$eval('.guard-duty-count',e=>e.textContent),'2 On Duty');
 for(const width of [320,360,390,430,768,1024,1440]) {await page.setViewport({width,height:1000});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);if([390,1440].includes(width))await snap('attention-'+width);}
 severity='critical';await tick();await tone('critical');assert.match(await page.$eval('.guard-operational-count--critical',e=>e.textContent),/1 Critical/);
 rows=sample.map(g=>g.guard_id===11?{...g,guard_id:null,full_name:null}:g);await tick();await page.waitForFunction(()=>document.querySelector('.guard-duty-count').textContent==='1 On Duty');await tone('critical');assert.match(await page.$eval('.guard-duty-card--critical',e=>e.textContent),/No Duty/);
 for(const width of [390,1440]){await page.setViewport({width,height:1000});await snap('critical-off-duty-'+width);}
 const buttons=await page.$$('.guard-duty-card--critical button');await buttons[0].click();await page.waitForSelector('.guard-history-entry');assert.equal(await page.$eval('.guard-history-technical',e=>e.open),false);await page.click('.guard-history-technical summary');assert.equal(await page.$eval('.guard-history-technical',e=>e.open),true);assert.match(await page.$eval('.guard-history-entry',e=>e.textContent),/Actual source duration Unknown.*Outbox captured start.*not event duration or card visibility/s);
 const click=async text=>{const b=await page.$$('button');for(const e of b)if(await e.evaluate((el,t)=>el.textContent.trim()===t,text)){await e.click();return;}throw new Error('Missing button '+text);};
 await click('Acknowledge');await page.waitForFunction(()=>document.querySelector('.guard-history-entry').textContent.includes('Acknowledged')&&!document.querySelector('.guard-history-panel').getAttribute('aria-busy')?.includes('true'));
 assert.equal(severity,'critical');await click('Add Note');await page.type('.guard-history-panel textarea','<img src=x onerror=alert(1)> Synthetic note');await click('Save Note');await page.waitForFunction(()=>document.querySelector('.guard-history-entry').textContent.includes('Synthetic note'));assert.equal(await page.$$('.guard-history-entry img').then(x=>x.length),0);
 await page.$eval('.guard-history-panel',e=>e.scrollTop=e.scrollHeight);await snap('history-actions');await page.$eval('.guard-history-panel',e=>e.scrollTop=0);
 for(const width of [320,390,1440]){await page.setViewport({width,height:1000});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await snap('history-'+width);}
 await page.focus('.guard-history-panel textarea').catch(()=>{});for(let n=0;n<15;n++){await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>!!document.activeElement.closest('[role=dialog]')),true);}
 await page.select('.guard-history-filters select','critical');await click('Apply filters');await page.waitForFunction(()=>document.querySelector('.guard-history-panel').getAttribute('aria-busy')==='false');assert.ok(calls.some(c=>c.path==='/guards/operational/history'));
 await snap('history-technical-desktop');await click('Close');await page.waitForFunction(()=>!document.querySelector('.guard-history-panel'));assert.equal(await page.evaluate(()=>document.activeElement.textContent.trim()),'View History');
 dutyHistory=true;await page.setViewport({width:1440,height:1000});await click('View History');await page.waitForSelector('.guard-history-entry .guard-shift-summary');assert.match(await page.$eval('.guard-history-entry',e=>e.textContent),/Late start.*47m 10s.*Current duty duration/s);assert.equal(await page.$eval('.guard-history-technical',e=>e.open),false);
 for(const width of [320,390,1440]){await page.setViewport({width,height:1000});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.$eval('.guard-history-panel',e=>{const card=e.querySelector('.guard-history-entry');e.scrollTop=card.offsetTop-e.offsetTop-15;});if(output)await page.screenshot({path:path.join(output,'shift-history-'+width+'.png')});}await click('Close');dutyHistory=false;
 opStatus='unavailable';await tick();await tone('critical');await page.waitForFunction(()=>document.querySelector('.guard-operational-count--critical')?.textContent.includes('Last confirmed'));assert.ok(await page.$('.guard-operational-verification'));
 historyMode='denied';await click('View History');await page.waitForFunction(()=>!document.querySelector('.guard-history-panel'));historyMode='ok';
 opStatus='ready';severity='attention';await tick();await tone('attention');severity='normal';await tick();await page.waitForFunction(()=>!document.querySelector('.guard-duty-card--attention,.guard-duty-card--critical'));
 await click('View History');await page.waitForSelector('.guard-history-entry');company=2;rows=[];ambiguous=0;await page.reload();await page.waitForFunction(()=>document.querySelector('.guard-duty-count')?.textContent==='0 On Duty');assert.equal(await page.$('.guard-history-panel'),null);assert.equal(await page.$('.guard-coverage-notice'),null);
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);checks.push('source timestamps, captured timestamps and backend assessment are explicitly separate; unknown event duration stays unknown','aggregate coverage warning has no guard attribution and clears on authorized tenant change','all 320–1440px widths no overflow','Critical remains after logout; On Duty count independent','acknowledgement never resolves; escaped persisted note','filter/history on demand; focus containment and restoration','unavailable assessment retains last confirmed Critical','tenant reload closes and clears history');
 if(output)fs.writeFileSync(path.join(output,'operational-browser-checks.json'),JSON.stringify({checks,externalRequests:0,providerDispatch:0,pageErrors:0,calls},null,2));
 console.log(JSON.stringify({checks,externalRequests:0,providerDispatch:0,pageErrors:0}));
 }finally{pending.splice(0).forEach(fn=>fn());await browser?.close();await server.close();fs.rmSync(cacheDir,{recursive:true,force:true});}
});
