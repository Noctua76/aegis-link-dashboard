import {fixturePage, makeIncident} from './live-incidents-fixture.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import {createServer} from 'vite';
const require=createRequire(import.meta.url),puppeteer=require(process.env.AEGIS_PUPPETEER_MODULE||'puppeteer');
const root=process.env.AEGIS_ARCHIVE_SOURCE_ROOT||fileURLToPath(new URL('..',import.meta.url)),output=process.env.AEGIS_ARCHIVE_SCREENSHOTS,baseline=process.env.AEGIS_ARCHIVE_BASELINE==='1';
const permissions=['dashboard.view','guards.view','guards.manage','sites.view','sites.manage','incidents.view','incidents.manage','shift_reports.view','audit_logs.view','patrols.view','analytics.view','users.view','roles.view','system_status.tenant','temporary_access.manage','patrols.correct','exports.view'];
const fixtures=[{id:1,name:'Active Synthetic',status:'active'},{id:2,name:'Inactive Synthetic',status:'inactive'},{id:3,name:'Archived Synthetic',status:'archived'}].map(s=>({...s,site_id:s.id,site_name:s.name,company_id:1,site_code:'SYN-'+s.id,location:'Synthetic location',site_location:'Synthetic location',site_status:s.status,guards_assigned:1,on_duty:s.id===1?1:0,status_class:s.status==='active'?'normal':'inactive',status_label:s.status==='active'?'Covered':'Inactive',active_guard:s.id===1?'Active Synthetic Guard':'No active guard',active_points:1,generated_qrs:1,upcoming_patrols:[]}));
test('archived sites are excluded from live cards and operational selectors while history/restore remain accessible',{timeout:150000},async()=>{
 const cacheDir=fs.mkdtempSync(path.join(os.tmpdir(),'aegis-archive-browser-'));
 const entry="import React from 'react';import{createRoot}from'react-dom/client';import App from '/src/App.jsx';import '/src/index.css';createRoot(document.getElementById('root')).render(<App/>);";
 const server=await createServer({root,cacheDir,define:{'import.meta.env.VITE_API_BASE_URL':JSON.stringify('http://synthetic-api.invalid')},server:{host:'127.0.0.1',port:0},plugins:[{name:'archive-fixture',resolveId(id){if(id==='/__archive.jsx')return id;},load(id){if(id==='/__archive.jsx')return entry;},configureServer(s){s.middlewares.use('/__archive',async(req,res,next)=>{if(req.url!=='/'&&req.url!=='')return next();res.setHeader('Content-Type','text/html');res.end(await s.transformIndexHtml('/__archive','<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/__archive.jsx"></script>'));});}}]});
 let browser,restored=false,tenant=1;const errors=[],external=[],calls=[],measures=[];
 try{await server.listen();const origin='http://127.0.0.1:'+server.httpServer.address().port;
 browser=await puppeteer.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||await puppeteer.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});const page=await browser.newPage();
 await page.evaluateOnNewDocument(permissions=>{window.syntheticTimers=[];let seq=0;window.setInterval=(fn,ms)=>{const id=++seq;window.syntheticTimers.push({fn,ms,id});return id;};window.clearInterval=id=>window.syntheticTimers=window.syntheticTimers.filter(x=>x.id!==id);localStorage.setItem('aegis-active-menu','Dashboard');localStorage.setItem('aegis-current-user',JSON.stringify({session_token:'SYNTHETIC-ARCHIVE',user:{id:1,username:'synthetic.owner',role:'system_owner',is_system_owner:true,company_id:1,permissions}}));},permissions);
 page.on('pageerror',e=>errors.push(e.message));await page.setRequestInterception(true);page.on('request',async request=>{
 if(request.url().startsWith(origin)||/^(data:|blob:|about:)/.test(request.url()))return request.continue();const u=new URL(request.url());if(u.hostname!=='synthetic-api.invalid'){external.push(u.origin);return request.abort();}
 const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type'};if(request.method()==='OPTIONS')return request.respond({status:204,headers});
 calls.push(u.pathname);assert.ok(request.method()==='GET'||(request.method()==='POST'&&u.pathname==='/admin/heartbeat'),'No operational mutations or dispatch');
 const sites=tenant===1?fixtures.map(s=>s.id===3&&restored?{...s,status:'inactive',site_status:'inactive'}:s):[{...fixtures[0],id:4,site_id:4,name:'Foreign Tenant Site',site_name:'Foreign Tenant Site',company_id:2}];
 const visible=sites.filter(s=>s.status!=='archived'),guards=sites.map(s=>({site_id:s.id,site_name:s.name,site_status:s.status,guard_id:s.id===1||s.status==='archived'?s.id:null,full_name:s.id===1?'Active Synthetic Guard':s.status==='archived'?'Archived Synthetic Guard':null,login_time:'2026-12-11T19:00:00',is_currently_online:s.id===1}));
 let data={status:'ok',sites:[],guards:[],users:[],roles:[],history:[],logs:[],events:[],reports:[],permissions:[],temporary_access:[],recipients:[],incidents:[],sessions:[],data:[],pagination:{total:0,total_pages:1},summary:{}};
 if(u.pathname==='/auth/context')data={auth:{id:1,user_id:1,username:'synthetic.owner',role:'system_owner',is_system_owner:true,company_id:tenant,effective_company_id:tenant,effective_company_name:'Synthetic Tenant '+tenant,tenant_context_active:false,tenant_context_can_mutate:true,permissions}};
 else if(u.pathname==='/guards/active')data={status:'ok',guards,operational_exclusions:{site_ids:sites.filter(s=>s.status==='archived').map(s=>s.id),guard_ids:sites.filter(s=>s.status==='archived').map(s=>s.id)},operational:{status:'ready',guards:[],coverage:{status:'no_known_ambiguity',ambiguous_patrols:0}}};
 else if(u.pathname==='/sites')data={status:'ok',sites:u.searchParams.has('include_archived')?sites:visible};
 else if(u.pathname==='/settings/sites')data={status:'ok',sites};
 else if(u.pathname==='/patrols/sites')data={status:'ok',sites,archived_history_sites:sites.filter(s=>s.status==='archived')};
 else if(u.pathname==='/incidents/site-monitoring')data={status:'ok',cards:sites.map(s=>({siteId:s.id,title:s.name,site:s.name,site_status:s.status,status:s.status==='active'?'active':'inactive',guard:'Synthetic Guard',priority:'High',incidentDbId:s.id,incidentId:'SYN-'+s.id})),open_incident_counts:{active:baseline?2:1,in_progress:1},
  workspace:fixturePage(u,visible.filter(site=>site.status==='active').map(site=>makeIncident(site.id,'active',site)),sites)};
 else if(u.pathname==='/incidents/history')data={status:'ok',history:fixturePage(u,
  tenant===1?[makeIncident(99,'resolved',sites.find(site=>site.id===3))]:[],sites)};
 else if(u.pathname==='/dashboard/metrics')data={activeIncidents:2,alertsToday:2,responseTime:'10s',guardsOnDuty:1};
 else if(u.pathname==='/dashboard/incident-timeline')data={status:'normal'};
 else if(u.pathname==='/analytics/sites')data={status:'ok',sites:sites.filter(s=>s.status==='active'),days:7};
 else if(u.pathname==='/incidents/resolved')data={status:'ok',incidents:[{id:99,incident_ref:'SYN-HISTORY',site_name:'Archived Synthetic',status:'resolved',trigger_time:'2026-12-10T18:00:00Z'}]};
 else if(u.pathname==='/system/status/tenant')data={status:'ok',overall_status:'operational',checked_at:new Date().toISOString(),platform:[],tenant:[],ai_intake:{status:'unknown'},services:{},total_sites:visible.length};
 else if(u.pathname==='/admin/heartbeat')data={status:'ok'};
 await request.respond({status:200,headers,contentType:'application/json',body:JSON.stringify(data)});
 });
 const nav=async name=>{await page.evaluate(name=>[...document.querySelectorAll('.sidebar-item')].find(e=>e.textContent.trim()===name||e.textContent.startsWith(name)).click(),name);await page.waitForNetworkIdle({idleTime:100,timeout:10000});await page.evaluate(()=>scrollTo(0,0));};
 const snap=async(name)=>{if(output){fs.mkdirSync(output,{recursive:true});await page.screenshot({path:path.join(output,name+'.png'),fullPage:true});}};
 for(const [width,height]of [[1440,900],[390,844]]){
 await page.setViewport({width,height});await page.goto(origin+'/__archive');await page.waitForSelector('.guard-duty-card');await page.waitForNetworkIdle({idleTime:100,timeout:10000});
 for(const name of ['Dashboard','Live Incidents','Patrols','Settings','Event Logs','Shift Reports','Analytics']){
  await nav(name);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,name+' overflow');
  if(!baseline){
   if(name==='Dashboard'){assert.ok(!(await page.$$eval('.guard-duty-card',es=>es.map(e=>e.textContent).join(' '))).includes('Archived'));assert.equal(await page.$eval('#guard-ops-tab-duty',e=>e.textContent),'On Duty · 1');}
   if(name==='Live Incidents'){
      await page.waitForSelector('.li-row');
      assert.ok(!(await page.$eval('.li-queue',e=>e.textContent)).includes('Archived Synthetic'));
      await page.evaluate(()=>[...document.querySelectorAll('.li-tabs button')].find(e=>e.textContent==='Resolved').click());
      await page.waitForSelector('#incident-row-99');
      assert.match(await page.$eval('#incident-row-99',e=>e.textContent),/Archived Synthetic/);
    }
   if(name==='Patrols'){assert.ok(!(await page.$$eval('.patrol-site-sections',es=>es.map(e=>e.textContent).join(' '))).includes('Archived Synthetic'));assert.ok(!(await page.$eval('.random-schedule-viewer',e=>e.textContent)).includes('Archived Synthetic'));assert.ok(await page.$('.archived-patrol-history'));assert.ok((await page.$eval('select[aria-label="Archived patrol history site"]',e=>e.textContent)).includes('Archived Synthetic'));}
   if(name==='Settings'){const values=await page.$$eval('select',es=>es.filter(e=>!e.closest('.patrol-corrections-card')).map(e=>({label:e.getAttribute('aria-label'),text:e.textContent})));assert.ok(values.filter(v=>v.label==='Assign guard to site').every(v=>!v.text.includes('Archived Synthetic')));}
   if(name==='Event Logs')assert.ok((await page.$$eval('button',es=>es.map(e=>e.textContent).join(' '))).includes('Archived Synthetic'),'Historical Event Logs site tab');
   if(name==='Shift Reports')assert.ok((await page.$$eval('select',es=>es.map(e=>e.textContent).join(' '))).includes('Archived Synthetic'),'Historical Shift Report site selector');
  }
  measures.push({page:name,width,overflow:false});if(['Dashboard','Live Incidents','Patrols','Settings'].includes(name))await snap(name.replaceAll(' ','-')+'-'+width);
 }
 }
 if(!baseline){
  await page.setViewport({width:390,height:844});await nav('Patrols');await page.select('select[aria-label="Archived patrol history site"]','3');await page.evaluate(()=>[...document.querySelectorAll('button')].find(e=>e.textContent==='Completed Patrol History').click());await page.waitForNetworkIdle({idleTime:100,timeout:10000});assert.ok(calls.includes('/patrols/completed-history'));await snap('archived-history-390');await nav('Dashboard');
  restored=true;await page.evaluate(()=>window.syntheticTimers.filter(t=>[5000,10000,15000].includes(t.ms)).forEach(t=>t.fn()));await page.waitForFunction(()=>[...document.querySelectorAll('.guard-duty-card')].some(e=>e.textContent.includes('Archived Synthetic')));assert.equal(await page.$eval('#guard-ops-tab-duty',e=>e.textContent),'On Duty · 1');await snap('restored-inactive-390');
  tenant=2;await page.reload();await page.waitForNetworkIdle({idleTime:100,timeout:10000});assert.ok(!(await page.$$eval('.guard-duty-card',es=>es.map(e=>e.textContent).join(' '))).includes('Archived Synthetic'));
 }
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);if(output)fs.writeFileSync(path.join(output,'measurements.json'),JSON.stringify({baseline,measures,externalRequests:external.length,errors,calls},null,2));
 }finally{await browser?.close();await server.close();fs.rmSync(cacheDir,{recursive:true,force:true});}
});
