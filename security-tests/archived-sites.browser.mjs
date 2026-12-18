import {fixturePage, makeIncident} from './live-incidents-fixture.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import {createServer} from 'vite';
const require=createRequire(import.meta.url),puppeteer=require(process.env.AEGIS_PUPPETEER_MODULE||'puppeteer');
const root=process.env.AEGIS_ARCHIVE_SOURCE_ROOT||fileURLToPath(new URL('..',import.meta.url)),output=process.env.AEGIS_ARCHIVE_SCREENSHOTS,baseline=process.env.AEGIS_ARCHIVE_BASELINE==='1';
const compactOutput=process.env.AEGIS_PATROL_COMPACT_SCREENSHOTS;
const missedHistoryOutput=process.env.AEGIS_MISSED_HISTORY_SCREENSHOTS;
const publicScanResults=process.env.AEGIS_PUBLIC_SCAN_RESULTS;
const permissions=['dashboard.view','guards.view','guards.manage','sites.view','sites.manage','incidents.view','incidents.manage','shift_reports.view','audit_logs.view','patrols.view','analytics.view','users.view','roles.view','system_status.tenant','temporary_access.manage','patrols.correct','exports.view'];
const fixtures=[{id:1,name:'Active Synthetic',status:'active'},{id:2,name:'Inactive Synthetic',status:'inactive'},{id:3,name:'Archived Synthetic',status:'archived'}].map(s=>({...s,site_id:s.id,site_name:s.name,company_id:1,site_code:'SYN-'+s.id,location:'Synthetic location',site_location:'Synthetic location',site_status:s.status,guards_assigned:1,on_duty:s.id===1?1:0,status_class:s.status==='active'?'normal':'inactive',status_label:s.status==='active'?'Covered':'Inactive',active_guard:s.id===1?'Active Synthetic Guard':'No active guard',active_points:1,generated_qrs:1,upcoming_patrols:[]}));
const sameTime = "2026-12-17T17:00:00.000Z";
const syntheticOccurrence = { point_id: 1, point_name: "Shared Checkpoint", scheduled_at: sameTime, timezone: "Europe/Athens" };
const routine = { ...syntheticOccurrence, occurrence_key: "recurring-missed-1-time", schedule_type: "recurring", status: "missed" };
const extra = { ...syntheticOccurrence, occurrence_key: "manual-missed-2", schedule_type: "manual", status: "overdue" };
const randomSlot = { ...syntheticOccurrence, occurrence_key: "random-missed-3", schedule_type: "random", status: "due_soon" };
const earlyRoutine = { ...routine, id: 8, site_id: 1, point_name: "Early Routine", display_status: "completed",
  patrol_time: "2026-12-17T16:56:00.000Z", scheduled_at_utc: sameTime };
Object.assign(fixtures[0], {
  last_patrol_id:10, last_patrol:'2026-12-17T17:00:00Z', last_patrol_point:'Synthetic completed checkpoint',
  last_patrol_guard:'Synthetic Guard', last_patrol_accuracy:12, last_patrol_latitude:'0.0000', last_patrol_longitude:'23.5',
  full_address:'Different synthetic site address', next_patrol:sameTime, patrol_status:'scheduled',
  next_patrol_type:"random", next_patrol_point:"Shared Checkpoint", next_patrol_occurrence_key:randomSlot.occurrence_key,
  timezone:"Europe/Athens", local_date:"2026-12-17", upcoming_patrols:[routine,extra,randomSlot],
  completed_count:1, completed_patrols:[earlyRoutine],
});
Object.assign(fixtures[1], {
  last_patrol_id:11, last_patrol:'2026-12-17T15:00:00Z', last_patrol_point:'Synthetic checkpoint with invalid coordinates',
  last_patrol_latitude:'91', last_patrol_longitude:'23.5', full_address:'  ', active_points:0, generated_qrs:0,
});
test('archived sites are excluded from live cards and operational selectors while history/restore remain accessible',{timeout:150000},async()=>{
 const cacheDir=fs.mkdtempSync(path.join(os.tmpdir(),'aegis-archive-browser-'));
 const entry="import React from 'react';import{createRoot}from'react-dom/client';import App from '/src/App.jsx';import '/src/index.css';createRoot(document.getElementById('root')).render(<App/>);";
 const server=await createServer({root,cacheDir,define:{'import.meta.env.VITE_API_BASE_URL':JSON.stringify('http://synthetic-api.invalid')},server:{host:'127.0.0.1',port:0},plugins:[{name:'archive-fixture',resolveId(id){if(id==='/__archive.jsx')return id;},load(id){if(id==='/__archive.jsx')return entry;},configureServer(s){s.middlewares.use('/__archive',async(req,res,next)=>{if(req.url!=='/'&&req.url!=='')return next();res.setHeader('Content-Type','text/html');res.end(await s.transformIndexHtml('/__archive','<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/__archive.jsx"></script>'));});}}]});
 let browser,restored=false,tenant=1,releaseSchedule;
 let dailyStatus = "due_soon";
 let longHistoryKind;
 const osmSource={label:'© OpenStreetMap contributors',url:'https://www.openstreetmap.org/copyright'};
 let scanLocationEnabled=true,scanLocation={kind:'address',label:'12 Synthetic Scan Avenue, 123 45 Synthetic District',source:osmSource};
 const errors=[],external=[],calls=[],measures=[],patrolReads=[],scanLocationReads=[];
 let londonShiftFixture, eventLogFixture, mixedHistoryResponse;
 const shiftDayReads=[];
 try{await server.listen();const origin='http://127.0.0.1:'+server.httpServer.address().port;
 browser=await puppeteer.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||await puppeteer.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});const page=await browser.newPage();
 await page.emulateTimezone("America/New_York");
 await page.setContent('<h1>Synthetic Random Patrol PDF</h1>');
 const syntheticPdf=Buffer.from(await page.pdf());
 await page.evaluateOnNewDocument(permissions=>{window.syntheticTimers=[];let seq=0;window.setInterval=(fn,ms)=>{const id=++seq;window.syntheticTimers.push({fn,ms,id});return id;};window.clearInterval=id=>window.syntheticTimers=window.syntheticTimers.filter(x=>x.id!==id);localStorage.setItem('aegis-active-menu','Dashboard');localStorage.setItem('aegis-current-user',JSON.stringify({session_token:'SYNTHETIC-ARCHIVE',user:{id:1,username:'synthetic.owner',role:'system_owner',is_system_owner:true,company_id:1,permissions}}));},permissions);
 page.on('pageerror',e=>errors.push(e.message));await page.setRequestInterception(true);page.on('request',async request=>{
 if(request.url().startsWith(origin)||/^(data:|blob:|about:)/.test(request.url()))return request.continue();const u=new URL(request.url());if(u.hostname!=='synthetic-api.invalid'){external.push(`${u.protocol}//${u.host}`);return request.abort();}
 const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type'};if(request.method()==='OPTIONS')return request.respond({status:204,headers});
 calls.push(u.pathname);assert.ok(request.method()==='GET'||(request.method()==='POST'&&['/admin/heartbeat','/admin/tenant-context/enter'].includes(u.pathname)),'No operational mutations or dispatch');
 const sites=tenant===1?fixtures.map(s=>s.id===3&&restored?{...s,status:'inactive',site_status:'inactive'}:s):[{...fixtures[0],id:4,site_id:4,name:'Foreign Tenant Site',site_name:'Foreign Tenant Site',company_id:2,timezone:"Europe/London",local_date:"2026-12-16",upcoming_patrols:[],completed_count:0,completed_patrols:[],...londonShiftFixture}];
 const visible=sites.filter(s=>s.status!=='archived'),guards=sites.map(s=>({site_id:s.id,site_name:s.name,site_status:s.status,guard_id:s.id===1||s.status==='archived'?s.id:null,full_name:s.id===1?'Active Synthetic Guard':s.status==='archived'?'Archived Synthetic Guard':null,login_time:'2026-12-11T19:00:00',is_currently_online:s.id===1}));
 let data={status:'ok',sites:[],guards:[],users:[],roles:[],history:[],logs:[],events:[],reports:[],permissions:[],temporary_access:[],recipients:[],incidents:[],sessions:[],data:[],pagination:{total:0,total_pages:1},summary:{}};
 if(u.pathname==='/auth/context')data={auth:{id:1,user_id:1,username:'synthetic.owner',role:'system_owner',is_system_owner:true,company_id:tenant,actor_company_id:1,effective_company_id:tenant,effective_company_name:'Synthetic Tenant '+tenant,tenant_context_active:tenant===2,tenant_context_company_id:tenant===2?2:null,tenant_context_can_mutate:true,permissions}};
 else if(u.pathname==='/admin/companies')data={status:'ok',companies:[{id:1,name:"Synthetic Athens",status:"active",timezone:"Europe/Athens"},{id:2,name:"Synthetic London",status:"active",timezone:"Europe/London"}]};
 else if(u.pathname==='/admin/tenant-context/enter'){
  assert.equal(JSON.parse(request.postData()).company_id,2);
  tenant=2;
 }
 else if(u.pathname==='/guards/active')data={status:'ok',guards,operational_exclusions:{site_ids:sites.filter(s=>s.status==='archived').map(s=>s.id),guard_ids:sites.filter(s=>s.status==='archived').map(s=>s.id)},operational:{status:'ready',guards:[],coverage:{status:'no_known_ambiguity',ambiguous_patrols:0}}};
 else if(u.pathname==='/sites')data={status:'ok',sites:u.searchParams.has('include_archived')?sites:visible};
 else if(u.pathname==='/settings/sites')data={status:'ok',sites};
 else if(u.pathname==='/patrols/sites')data={status:'ok',sites,scan_location_enabled:scanLocationEnabled,archived_history_sites:sites.filter(s=>s.status==='archived')};
 else if(u.pathname==='/patrols/sites/1/details')data={status:'ok',site:visible[0],points:Array.from({length:18},(_,i)=>({id:i+1,point_name:'Synthetic checkpoint '+(i+1),active:true,qr_generated:i===0}))};
 else if(u.pathname.endsWith('/location')){
  scanLocationReads.push(u.pathname);
  assert.equal(u.pathname,'/patrols/sites/1/scans/10/location');
  assert.equal(u.search,'');
  assert.equal(request.headers().authorization,'Bearer SYNTHETIC-ARCHIVE');
  data={status:'ok',location:scanLocation};
 }
 else if(u.pathname.startsWith('/patrols/random-schedules') || ['/patrols/missed-history','/patrols/missed-history/report/pdf','/patrols/completed-history','/patrols/completed-history/report/pdf'].includes(u.pathname)){
  patrolReads.push(u);
  const date=u.searchParams.get('date');
  if(u.pathname.endsWith('/report/pdf'))return request.respond({status:200,headers,contentType:'application/pdf',body:syntheticPdf});
  if(u.pathname==='/patrols/random-schedules'){
   if(date==='2026-12-19')await new Promise(resolve=>{releaseSchedule=resolve;});
   const hasSchedule=date!=='2026-12-20';
   data={status:'ok', configured_daily_patrols:3, generated_count:3, schedule_type:'full_day',
    days:hasSchedule?[{day_id:1,point_name:'Random Synthetic '+date,configured_count:3,generated_count:3}]:[],
    occurrences:hasSchedule?[{occurrence_id:3,point_name:'Random Synthetic '+date,scheduled_at_utc:sameTime,timezone:"Europe/Athens",schedule_type:"random",status:dailyStatus}]:[]};
  }
  if(tenant===1&&u.searchParams.get('site_id')==='1'){
   const kind=u.pathname==='/patrols/missed-history'?'missed':'completed';
   if(['/patrols/missed-history','/patrols/completed-history'].includes(u.pathname)){
    const completed=kind==='completed';
    const filtered=completed?u.searchParams.get('status')==='completed':u.searchParams.get('type')==='manual';
    data.history=longHistoryKind===kind
     ? (filtered ? [] : Array.from({length:25},(_,index)=>({
        ...(completed?earlyRoutine:routine),id:index+1,scheduled_at_utc:"2026-12-18T16:45:00.000Z",
        guard_name:"Synthetic Demo Guard",shift_label:"15:00–23:00",
        point_name:`Synthetic ${kind} checkpoint ${String(index+1).padStart(2,"0")}`,
        ...(completed?{display_status:"completed_late",patrol_time:"2026-12-18T16:55:00.000Z"}:{}),
        ...(index===24 ? {
         missed_reason:"shift_end",corrected:true,original_operational_outcome:"MISSED",final_interpreted_value:"LATE",
         ...(completed?{}:{latitude:51.5,longitude:-0.1}),
         corrections:[{id:25,original_value:"MISSED",corrected_value:"LATE",
          reason:"Synthetic reviewer amendment",corrected_at:sameTime}],
        } : {}),
       })))
     : [completed?earlyRoutine:{...routine,id:routine.occurrence_key,scheduled_at_utc:sameTime}];
   }
  }
 }
 else if(u.pathname==='/incidents/site-monitoring')data={status:'ok',cards:sites.map(s=>({siteId:s.id,title:s.name,site:s.name,site_status:s.status,status:s.status==='active'?'active':'inactive',guard:'Synthetic Guard',priority:'High',incidentDbId:s.id,incidentId:'SYN-'+s.id})),open_incident_counts:{active:baseline?2:1,in_progress:1},
  workspace:fixturePage(u,visible.filter(site=>site.status==='active').map(site=>makeIncident(site.id,'active',site)),sites)};
 else if(u.pathname==='/incidents/history')data={status:'ok',history:fixturePage(u,
  tenant===1?[makeIncident(99,'resolved',sites.find(site=>site.id===3))]:[],sites)};
 else if(u.pathname==='/guards/shifts/history' && (eventLogFixture || mixedHistoryResponse)){
  const day=u.searchParams.get("date");
  shiftDayReads.push(day);
  const response=mixedHistoryResponse || {status:"ok",timezone:"Europe/London",shifts:[eventLogFixture]};
  data={...response,shifts:tenant===2 ? response.shifts.filter(row=>!day || day===row.shift_date) : []};
 }
 else if(u.pathname==='/dashboard/metrics')data={activeIncidents:2,alertsToday:2,responseTime:'10s',guardsOnDuty:1};
 else if(u.pathname==='/dashboard/incident-timeline')data={status:'normal'};
 else if(u.pathname==='/analytics/sites')data={status:'ok',sites:sites.filter(s=>s.status==='active'),days:7};
 else if(u.pathname==='/incidents/resolved')data={status:'ok',incidents:[{id:99,incident_ref:'SYN-HISTORY',site_name:'Archived Synthetic',status:'resolved',trigger_time:'2026-12-10T18:00:00Z'}]};
 else if(u.pathname==='/system/status/tenant')data={status:'ok',overall_status:'operational',checked_at:new Date().toISOString(),platform:[],tenant:[],ai_intake:{status:'unknown'},services:{},total_sites:visible.length};
 else if(u.pathname==='/admin/heartbeat')data={status:'ok'};
 await request.respond({status:200,headers,contentType:'application/json',body:JSON.stringify(data)});
 });
 const nav=async name=>{await page.waitForSelector('.sidebar-item');await page.evaluate(name=>[...document.querySelectorAll('.sidebar-item')].find(e=>e.textContent.trim()===name||e.textContent.startsWith(name)).click(),name);await page.waitForNetworkIdle({idleTime:100,timeout:10000});await page.evaluate(()=>scrollTo(0,0));};
 const snap=async(name)=>{if(output){fs.mkdirSync(output,{recursive:true});await page.screenshot({path:path.join(output,name+'.png'),fullPage:true});}};
 const snapCompact=async(name,selector)=>{
  if(!compactOutput)return;
  fs.mkdirSync(compactOutput,{recursive:true});
  const element=await page.$(selector);
  await element.screenshot({path:path.join(compactOutput,name+'.png')});
 };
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
  const archived='.archived-patrol-history';
  const random='.random-schedule-viewer';
  const pressButton=(scope,label)=>page.evaluate((scope,label)=>{
    const button=[...document.querySelectorAll(scope+' button')].find(element=>element.textContent.trim()===label);
    if(!button || button.disabled)throw Error('Unavailable button: '+label);
    button.click();
  },scope,label);
  const viewModal=async (label,siteIndex=0,key='Enter')=>{
    const tile=await page.evaluateHandle(({label,siteIndex})=>[...document.querySelectorAll('.patrol-summary-grid')[siteIndex].querySelectorAll('button.patrol-summary-card')]
      .find(element=>element.querySelector('.patrol-summary-title')?.textContent.trim()===label),{label,siteIndex});
    assert.ok(tile.asElement(),label);
    await tile.asElement().press(key);
    await page.waitForSelector('.report-modal',{visible:true});
  };
  for(const [width,height,status,label] of [[1440,900,'scheduled','Scheduled'],[390,844,'due_soon','Due Soon'],[320,844,'overdue','Overdue']]){
   fixtures[0].patrol_status=status;
   await page.setViewport({width,height,hasTouch:width!==1440});await nav('Patrols');
   await page.waitForSelector('.patrol-summary-grid');
   const grid=await page.$eval('.patrol-summary-grid',element=>{
    const cards=[...element.children].map(card=>card.getBoundingClientRect());
    const viewport=document.documentElement;
    return {columns:cards.filter(card=>card.top===cards[0].top).length,heights:cards.map(card=>card.height),
      equalRows:cards.every(card=>cards.filter(other=>other.top===card.top).every(other=>other.height===card.height)),
      overflow:viewport.scrollWidth>viewport.clientWidth};
   });
   assert.equal(grid.columns,width===1440?4:width===390?2:1);
   assert.ok(grid.equalRows && !grid.overflow);
   if(width===1440)assert.ok(grid.heights.every(height=>height>=100&&height<=120));
   assert.match(await page.$eval('.patrol-summary-grid .patrol-summary-status',element=>element.textContent),/Completed/);
   assert.match(await page.$eval('.patrol-summary-grid',element=>element.textContent),new RegExp(label));
   assert.equal(await page.$eval('.patrol-summary-grid',element=>[...element.querySelectorAll('button')].length),4);
   assert.equal(await page.$$eval('.patrol-summary-grid',elements=>elements[1].querySelector('button:nth-child(4)')),null);
   assert.equal(await page.$$eval('.patrol-summary-grid',elements=>elements[1].querySelector('.patrol-summary-empty').textContent),'–');
   await pressButton(random,'View Schedule');
   await pressButton(archived,'Missed Patrol History');
   const messages=await page.$$eval('.patrol-filter-message',elements=>elements.map(element=>{
    const style=getComputedStyle(element);
    return [style.color,style.fontSize,style.fontWeight,style.lineHeight,style.marginTop,style.marginBottom];
   }));
   assert.equal(messages.length,2);
   assert.deepEqual(messages[0],messages[1]);
   const centered=await page.$eval(archived,section=>{
    const controls=section.querySelector('.archived-patrol-controls').getBoundingClientRect();
    const title=section.querySelector('h3');
    const description=section.querySelector('.archived-patrol-description');
    const prompt=section.querySelector('[role="alert"]');
    const center=section.getBoundingClientRect();
    return controls.top>=description.getBoundingClientRect().bottom && prompt.getBoundingClientRect().top>=controls.bottom &&
      [title,description,prompt].every(el=>getComputedStyle(el).textAlign==='center') &&
      getComputedStyle(section.querySelector('.archived-patrol-controls')).justifyContent==='center' &&
      Math.abs((controls.left+controls.right)-(center.left+center.right))<2;
   });
   assert.ok(centered);
   await snapCompact('archived-history-'+width,archived);
   await snapCompact('site-summary-'+width,'.patrol-summary-grid');
   await viewModal('Last Patrol');
   assert.match(await page.$eval('.report-modal',element=>element.textContent),/Completed Patrol Details.*Synthetic completed checkpoint/s);
   await page.waitForFunction(label=>document.querySelector('.last-patrol-scan-location')?.textContent===label,{},'Address · '+scanLocation.label);
   assert.doesNotMatch(await page.$eval('.report-modal',element=>element.textContent),/Site Address|Different synthetic site address/);
   assert.equal(await page.$eval('.last-patrol-gps-link',element=>new URL(element.href).searchParams.get('q')),'0.0000,23.5');
   assert.equal(await page.$eval('.last-patrol-gps-link',element=>element.textContent),'View Recorded GPS');
   assert.match(await page.$eval('.last-patrol-geocode-attributions',element=>element.textContent),/Powered by Geoapify/);
   assert.deepEqual(await page.$$eval('.last-patrol-geocode-credit',elements=>elements.map(element=>[element.textContent,element.href])),
    [['Geoapify','https://www.geoapify.com/'],[osmSource.label,osmSource.url]]);
   assert.ok(await page.$eval('.patrol-summary-grid button:focus-visible',element=>getComputedStyle(element).outlineWidth==='2px'));
   if(width===390)await snapCompact('last-patrol-'+width,'.report-modal');
   await page.click('.report-modal-header button');
   if(width===390){
    const fullAddress=scanLocation;
    for (const [location,label] of [
     [{kind:'area',label:'Synthetic Municipality',source:{label:'© GeoNames',url:'https://www.geonames.org/'}},'Area · Synthetic Municipality'],
     [{kind:'unavailable',label:null},'Location unavailable'],
    ]){
     scanLocation=location;
     await viewModal('Last Patrol');
     await page.waitForFunction(label=>document.querySelector('.last-patrol-scan-location')?.textContent===label,{},label);
     assert.equal(await page.$eval('.last-patrol-gps-link',element=>new URL(element.href).searchParams.get('q')),'0.0000,23.5');
     assert.equal(Boolean(await page.$('.last-patrol-geocode-credit')),location.kind==='area');
     if(location.kind==='area'){
      assert.deepEqual(await page.$$eval('.last-patrol-geocode-credit',elements=>elements.map(element=>element.href)),
       ['https://www.geoapify.com/','https://www.geonames.org/']);
     }
     await snapCompact('last-patrol-'+location.kind+'-390','.report-modal');
     await page.click('.report-modal-header button');
    }
    scanLocation=fullAddress;
   }
   const previousReads=scanLocationReads.length;
   await viewModal('Last Patrol',1,'Space');
   assert.match(await page.$eval('.report-modal',element=>element.textContent),/Scan Location:\s*Location unavailable/);
   assert.equal(scanLocationReads.length,previousReads);
   assert.equal(await page.$('.report-modal a'),null);
   await page.click('.report-modal-header button');
   await viewModal('Next Patrol');
   assert.ok(await page.$('.report-modal-header'));
   await page.click('.report-modal-header button');
   await viewModal('QR Codes');
   assert.ok(await page.$('.qr-site-modal'));
   await page.click('.report-modal-header button');
   await viewModal('Patrol Points');
   const scroller='.patrol-points-modal-content';
   const headerTop=await page.$eval('.report-modal-header',element=>element.getBoundingClientRect().top);
   assert.ok(await page.$eval(scroller,element=>element.scrollHeight>element.clientHeight));
   await page.hover(scroller);await page.mouse.wheel({deltaY:600});
   await page.waitForFunction(selector=>document.querySelector(selector).scrollTop>0,{},scroller);
   await page.focus(scroller);await page.keyboard.press('End');
   await page.waitForFunction(selector=>{const el=document.querySelector(selector);return el.scrollHeight-el.clientHeight-el.scrollTop<3;},{},scroller);
   assert.equal(await page.$eval('.report-modal-header',element=>element.getBoundingClientRect().top),headerTop);
   await page.click('.report-modal-header button');
   await nav('Dashboard');
  }
  assert.deepEqual(scanLocationReads,Array(5).fill('/patrols/sites/1/scans/10/location'));
  scanLocationEnabled=false;
  await nav('Patrols');
  await viewModal('Last Patrol');
  assert.equal(await page.$('.last-patrol-scan-location'),null);
  assert.equal(await page.$eval('.last-patrol-gps-link',element=>new URL(element.href).searchParams.get('q')),'0.0000,23.5');
  assert.equal(scanLocationReads.length,5);
  await page.click('.report-modal-header button');
  if(publicScanResults){
   const results=fs.readFileSync(publicScanResults,'utf8').trim().split('\n').map(line=>JSON.parse(line));
   assert.equal(results.length,4);
   const originalLocation=scanLocation;
   const originalGps=[fixtures[0].last_patrol_latitude,fixtures[0].last_patrol_longitude];
   scanLocationEnabled=true;
   for(const {point,latitude,longitude,location,expected,passed} of results){
    assert.ok(passed,point);
    scanLocation=location;
    [fixtures[0].last_patrol_latitude,fixtures[0].last_patrol_longitude]=[latitude,longitude];
    await nav('Dashboard');
    await nav('Patrols');
    await viewModal('Last Patrol');
    const display=(expected.kind==='address'?'Address':'Area')+' · '+expected.label;
    await page.waitForFunction(label=>document.querySelector('.last-patrol-scan-location')?.textContent===label,{},display);
    assert.match(await page.$eval('.last-patrol-geocode-attributions',element=>element.textContent),/Powered by Geoapify/);
    assert.deepEqual(await page.$$eval('.last-patrol-geocode-credit',elements=>elements.map(element=>[element.textContent,element.href])),
     [['Geoapify','https://www.geoapify.com/'],[location.source.label,location.source.url]]);
    assert.equal(await page.$eval('.last-patrol-gps-link',element=>new URL(element.href).searchParams.get('q')),latitude+','+longitude);
    console.log(point+' → '+display+' · GPS and credits verified');
    await page.click('.report-modal-header button');
   }
   scanLocation=originalLocation;
   [fixtures[0].last_patrol_latitude,fixtures[0].last_patrol_longitude]=originalGps;
   scanLocationEnabled=false;
   await nav('Dashboard');
   await nav('Patrols');
  }
  const archivedInitialReadCount=patrolReads.filter(url=>url.searchParams.has('site_id')).length;
  for(const label of ['Missed Patrol History','Completed Patrol History']){
   await pressButton(archived,label);
   assert.match(await page.$eval(archived+' [role="alert"]',element=>element.textContent),/Select an archived site/);
   assert.equal(await page.$eval(archived+' select',element=>document.activeElement===element),true);
  }
  assert.equal(patrolReads.filter(url=>url.searchParams.has('site_id')).length,archivedInitialReadCount);
  await page.select(archived+' select','3');
  await page.waitForSelector(archived+' [role="alert"]',{hidden:true});
  for(const [label,route] of [['Missed Patrol History','missed-history'],['Completed Patrol History','completed-history']]){
   await pressButton(archived,label);
   await page.waitForNetworkIdle({idleTime:100,timeout:10000});
   assert.ok(patrolReads.some(url=>url.pathname==='/patrols/'+route && url.searchParams.get('site_id')==='3'));
   assert.match(await page.$eval('.report-modal-header',element=>element.textContent),/Archived Synthetic/);
   const close=`.${route}-modal [aria-label="Close ${label}"]`;
   assert.equal(await page.$eval(close,button=>document.activeElement===button),true);
   await page.keyboard.press('Enter');
   assert.equal(await page.$eval(archived,(section,text)=>[...section.querySelectorAll('button')]
    .find(button=>button.textContent===text)===document.activeElement,label),true);
  }
  await snap('archived-history-390');

  const setDate=async value=>page.$eval(random+' input[type="date"]',(element,value)=>{
   Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(element,value);
   element.dispatchEvent(new Event('input',{bubbles:true}));
   element.dispatchEvent(new Event('change',{bubbles:true}));
  },value);
  const pdfReady=async()=>page.$$eval(random+' button',buttons=>buttons.slice(1).every(button=>!button.disabled));
  const noPdf=async()=>page.$$eval(random+' button',buttons=>buttons.slice(1).every(button=>button.disabled));
  await pressButton(random,'View Schedule');
  assert.match(await page.$eval(random+' [role="status"]',element=>element.textContent),/Select a Site and Date/);
  await page.select(random+' select','1');await setDate('2026-12-17');
  await pressButton(random,'View Schedule');
  await page.waitForFunction(selector=>[...document.querySelectorAll(selector+' button')].slice(1).every(button=>!button.disabled),{},random);
  assert.ok(await pdfReady());
  assert.match(await page.$eval(random+' table',element=>element.textContent),/Random Synthetic 2026-12-17/);
  const scheduleRequests=patrolReads.filter(url=>url.pathname==='/patrols/random-schedules').length;
  const gridBeforeHide=await page.$eval('.patrol-summary-grid',element=>element.getBoundingClientRect().top+scrollY);
  await snapCompact('schedule-open-320',random);
  await pressButton(random,'Hide Schedule');
  assert.ok(await noPdf());assert.equal(await page.$(random+' table'),null);
  assert.deepEqual(await page.$$eval(random+' select,'+random+' input',elements=>elements.map(el=>el.value)),['1','2026-12-17']);
  assert.equal(patrolReads.filter(url=>url.pathname==='/patrols/random-schedules').length,scheduleRequests);
  assert.ok(await page.$eval('.patrol-summary-grid',(element,before)=>element.getBoundingClientRect().top+scrollY<before,gridBeforeHide));
  await snapCompact('schedule-closed-320',random);
  await pressButton(random,'View Schedule');
  await page.waitForFunction(selector=>[...document.querySelectorAll(selector+' button')].slice(1).every(button=>!button.disabled),{},random);

  // Headless Chromium need not provide a PDF viewer. Capture the blob and verify its bytes.
  await page.evaluate(()=>{
   window.syntheticPreviewCalls=[];
   window.open=(...args)=>{window.syntheticPreviewCalls.push(args);return null;};
  });
  await pressButton(random,'Print / Preview PDF');
  await page.waitForFunction(()=>window.syntheticPreviewCalls.length===1);
  const preview=await page.evaluate(async()=>{
   const [url,target,features]=window.syntheticPreviewCalls[0];
   const response=await fetch(url);
   return {url,target,features,bytes:Array.from(new Uint8Array(await response.arrayBuffer()))};
  });
  assert.ok(preview.url.startsWith('blob:'));
  assert.equal(preview.target,'_blank');
  assert.match(preview.features,/noopener/);
  assert.deepEqual(Buffer.from(preview.bytes),syntheticPdf);
  const downloadSession=await page.createCDPSession();
  await downloadSession.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:cacheDir});
  await pressButton(random,'Download PDF');
  const pdfPath=path.join(cacheDir,'random-patrols-2026-12-17.pdf');
  for(let tries=0;!fs.existsSync(pdfPath)&&tries<100;tries++)await new Promise(resolve=>setTimeout(resolve,50));
  assert.deepEqual(fs.readFileSync(pdfPath),syntheticPdf);
  assert.deepEqual(patrolReads.filter(url=>url.pathname.endsWith('/report/pdf')).map(url=>[
   url.searchParams.get('site_id'),url.searchParams.get('date'),url.searchParams.get('preview'),
  ]),[['1','2026-12-17','true'],['1','2026-12-17','false']]);

  await page.select(random+' select','');
  assert.ok(await noPdf());assert.equal(await page.$(random+' table'),null);
  await page.select(random+' select','1');await setDate('2026-12-19');
  assert.ok(await noPdf());assert.equal(await page.$(random+' table'),null);
  await pressButton(random,'View Schedule');
  for(let tries=0;!releaseSchedule&&tries<100;tries++)await new Promise(resolve=>setTimeout(resolve,50));
  assert.ok(releaseSchedule,'Schedule response is pending');
  await setDate('2026-12-20');await pressButton(random,'View Schedule');releaseSchedule();
  await page.waitForSelector(random+' [role="status"]',{visible:true});
  assert.match(await page.$eval(random+' [role="status"]',element=>element.textContent),/No Random Patrol schedule/);
  assert.ok(await noPdf());assert.equal(await page.$(random+' table'),null);
  await page.select(random+' select','');
  assert.equal(await page.$(random+' [role="status"]'),null);
  assert.ok(await noPdf());

  // The browser is in New York. Every surface shows the same Athens time,
  // including two different pending types at the same checkpoint and instant.
  await page.setViewport({width:1440,height:940});
  await nav('Patrols');
  await page.waitForSelector(random+' select');
  await page.select(random+' select','1');await setDate('2026-12-17');
  await pressButton(random,'View Schedule');
  await page.waitForSelector(random+' tbody tr');
  assert.match(await page.$eval(random+' tbody tr',element=>element.textContent),/Random Patrol.*07:00:00.*Due Soon/s);
  await viewModal('Next Patrol');
  assert.match(await page.$eval('.report-modal',element=>element.textContent),/Type:\s*Random Patrol.*Scheduled:\s*17\/12\/2026, 07:00:00/s);
  await page.click('.report-modal-header button');
  const sections = name => `[data-patrol-site="1"][data-patrol-section="${name}"]`;
  for(const [name,type] of [["active","Random Patrol"],["overdue","Extra Patrol"],["missed","Routine Patrol"],["completed","Routine Patrol"]]){
   const section=sections(name);
   await page.click(section+' .patrol-section-toggle');
   assert.equal(await page.$eval(section+' .patrol-section-count',el=>el.textContent),'1');
   assert.ok((await page.$eval(section,el=>el.textContent)).includes(type));
  }
  for(const [name,type] of [["missed","Routine Patrol"],["completed","Routine Patrol"]]){
   await pressButton(sections(name),name==='missed'?'View History':'View Completed');
   await page.waitForNetworkIdle({idleTime:100,timeout:10000});
   const details=await page.$eval('.report-modal',el=>el.textContent);
   assert.ok(details.includes(type));
   if(name==="missed")assert.match(details,/07:00:00/);
   await page.click('.report-modal-header button');
  }
  dailyStatus="missed";
  fixtures[0].upcoming_patrols=[routine,extra,{...randomSlot,status:"missed"}];
  await page.evaluate(()=>window.syntheticTimers.filter(timer=>timer.ms===5000).forEach(timer=>timer.fn()));
  await page.waitForFunction(selector=>document.querySelector(selector)?.textContent.includes('Missed'),{},random+' tbody tr');
  assert.equal(await page.$eval(sections("active")+' .patrol-section-count',el=>el.textContent),'0');
  assert.equal(await page.$eval(sections("missed")+' .patrol-section-count',el=>el.textContent),'2');

  const detailsDialog='dialog.patrol-history-details[open]';
  const focusInModal=async (selector,expectedY)=>page.$eval(selector,(dialog,y)=>{
   const focused=document.activeElement;
   return {inside:dialog.contains(focused),stationary:window.scrollY===y,
    control:focused?.id || focused?.getAttribute('aria-label') || focused?.getAttribute('title') || focused?.textContent.trim()};
  },expectedY).then(result=>{
   assert.ok(result.inside && result.stationary,`Focus left ${selector} or moved the page: ${JSON.stringify(result)}`);
   return result.control;
  });
  const pressInModal=async (selector,expectedY,key)=>{
   if(key==='Shift+Tab'){
    await page.keyboard.down('Shift');
    try { await page.keyboard.press('Tab'); }
    finally { await page.keyboard.up('Shift'); }
   }else{
    await page.keyboard.press(key);
   }
   return focusInModal(selector,expectedY);
  };
  const captureHistory=async name=>{
   if(!missedHistoryOutput)return;
   fs.mkdirSync(missedHistoryOutput,{recursive:true});
   await page.screenshot({path:path.join(missedHistoryOutput,name+'.png')});
  };
  for(const kind of ['missed','completed']){
   longHistoryKind=kind;
   const completed=kind==='completed';
   const historyTitle=completed?'Completed Patrol History':'Missed Patrol History';
   const closeLabel='Close '+historyTitle;
   const historyModal='.'+kind+'-history-modal';
   const scrollBody=historyModal+' .patrol-history-body';
   const historyRows=historyModal+' .'+kind+'-history-result';
   const historyClose=`${historyModal} [aria-label="${closeLabel}"]`;
   const historyEntry=sections(kind)+' .patrol-section-header button';
   const reportDialog=`dialog.${kind}-report-preview[open]`;
   const previewTitle=completed?'Completed Patrol Report Preview':'Missed Patrol History Report Preview';
   const iframeTitle=completed?'Completed Patrol Report':previewTitle;
   const lastPoint=`Synthetic ${kind} checkpoint 25`;
   const correctedTrigger=historyModal+(completed?' .patrol-corrected-button':' .missed-history-details-trigger');
   const correctedLabel=completed?'CORRECTED · View amendment':'View corrected patrol details for '+lastPoint;
   const historyControls=[historyTitle+' contents', ...['from','to','point','type',...(completed?['status']:[])].map(field=>kind+'-history-'+field),
    'View Results','Print Report'];
   const checkHistoryKeyboard=async (y,controls=historyControls)=>{
    assert.equal(await focusInModal(historyModal,y),closeLabel);
    for(const [key,expected] of [['Tab',controls],['Shift+Tab',[...controls].reverse()]]){
     const visited=[];
     let control;
     for(let step=0;step<24;step++){
      control=await pressInModal(historyModal,y,key);
      if(control===closeLabel)break;
      // Chromium can tab across the native date input's individual fields.
      if(visited.at(-1)!==control)visited.push(control);
     }
     assert.equal(control,closeLabel,`Expected ${key} to wrap at the dialog boundary`);
     assert.deepEqual(visited,expected);
    }
   };
   const openHistoryByKeyboard=async opener=>{
    const y=await opener.evaluate(button=>{
     button.scrollIntoView({block:'center',behavior:'instant'});
     button.focus({preventScroll:true});
     return window.scrollY;
    });
    assert.ok(y>0,'The Patrols page was already scrolled when opening the modal');
    await page.keyboard.press('Enter');
    await page.waitForFunction(selector=>document.querySelectorAll(selector).length===25,{},historyRows);
    return y;
   };
   const closeHistoryByKeyboard=async (opener,y)=>{
    assert.equal(await focusInModal(historyModal,y),closeLabel);
    await page.keyboard.press('Enter');
    await page.waitForSelector(historyModal,{hidden:true});
    assert.equal(await opener.evaluate(button=>document.activeElement===button),true);
    assert.equal(await page.evaluate(()=>window.scrollY),y);
   };
   for(const [width,height] of [[1440,940],[390,844],[320,760]]){
    await page.setViewport({width,height,hasTouch:width!==1440,isMobile:width!==1440});
    await nav('Patrols');
    const toggle=await page.waitForSelector(sections(kind)+' .patrol-section-toggle');
    if(await toggle.evaluate(el=>el.getAttribute('aria-expanded'))==='false')await toggle.click();
    const open=await page.waitForSelector(historyEntry,{visible:true});
    const previousOverflow=await page.evaluate(()=>document.scrollingElement.style.overflowY);
    const previousY=await openHistoryByKeyboard(open);
    const geometry=await page.$eval(historyModal,dialog=>{
     const body=dialog.querySelector('.patrol-history-body');
     const header=dialog.querySelector('.report-modal-header').getBoundingClientRect();
     const innerScrollers=[...dialog.querySelectorAll('*')].filter(el=>/^(auto|scroll)$/.test(getComputedStyle(el).overflowY)
       && el.scrollHeight>el.clientHeight+1);
     const noHorizontalOverflow=[body,...dialog.querySelectorAll('.analytics-table-card,.patrol-history-filters,.patrol-history-results')]
      .every(el=>el.scrollWidth<=el.clientWidth+1);
     const filtersFit=[...body.querySelectorAll('input,select,button')].every(el=>{
      const bounds=el.getBoundingClientRect();
      const container=body.getBoundingClientRect();
      return bounds.left>=container.left && bounds.right<=container.right;
     });
     const bounds=body.getBoundingClientRect();
     return {headerY:header.y,headerHeight:header.height,top:body.scrollTop,oneScroller:innerScrollers.length===1 && innerScrollers[0]===body,
       noHorizontalOverflow,filtersFit,wheelX:bounds.left+8,wheelY:bounds.top+65,touchX:bounds.left+bounds.width/2};
    });
    assert.equal(geometry.top,0);
    assert.ok(geometry.oneScroller && geometry.noHorizontalOverflow && geometry.filtersFit,`History layout at ${width}px`);
    await captureHistory(kind+'-history-'+width+'-filters');
    await page.mouse.move(2,2);
    await page.mouse.wheel({deltaY:-150});
    assert.equal(await page.evaluate(()=>window.scrollY),previousY);
    if(width!==1440){
     const touch=await page.createCDPSession();
     const point={x:geometry.touchX,y:geometry.wheelY+180};
     await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
     for(let step=1;step<=5;step++){
      await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...point,y:point.y-step*20}]});
     }
     await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
     await touch.detach();
     await page.waitForFunction(selector=>document.querySelector(selector).scrollTop>0,{timeout:8000},scrollBody);
     await page.$eval(scrollBody,body=>body.scrollTo({top:body.scrollHeight,behavior:'instant'}));
    }else{
     await page.mouse.move(geometry.wheelX,geometry.wheelY);
     await page.mouse.wheel({deltaY:10000});
    }
    await page.waitForFunction(selector=>{
     const el=document.querySelector(selector);
     return el.scrollTop+el.clientHeight>=el.scrollHeight-1;
    },{timeout:8000},scrollBody);
    const end=await page.$eval(historyModal,dialog=>{
     const body=dialog.querySelector('.patrol-history-body').getBoundingClientRect();
     const last=dialog.querySelector('.patrol-history-results').lastElementChild;
     const bounds=last.getBoundingClientRect();
     const header=dialog.querySelector('.report-modal-header').getBoundingClientRect();
     const close=dialog.querySelector('.report-modal-header button').getBoundingClientRect();
     return {last:last.textContent,fullyVisible:bounds.top>=body.top && bounds.bottom<=body.bottom,
       headerY:header.y,headerHeight:header.height,closeVisible:close.top>=0 && close.bottom<=innerHeight};
    });
    assert.match(end.last,new RegExp(lastPoint));
    assert.ok(end.fullyVisible && end.closeVisible);
    assert.deepEqual([end.headerY,end.headerHeight],[geometry.headerY,geometry.headerHeight]);
    await page.mouse.wheel({deltaY:700});
    assert.equal(await page.evaluate(()=>window.scrollY),previousY);
    await captureHistory(kind+'-history-'+width+'-last-record');
    await page.$eval(historyClose,button=>button.focus({preventScroll:true}));
    await checkHistoryKeyboard(previousY,[...historyControls,correctedLabel]);
    assert.equal(await pressInModal(historyModal,previousY,'Shift+Tab'),correctedLabel);
    const detailOriginScroll=await page.$eval(scrollBody,body=>body.scrollTop);
    if(width===1440&&!completed)await page.click(historyRows+':last-child',{offset:{x:25,y:25}});
    else await page.keyboard.press(width===390?'Enter':'Space');
    await page.waitForSelector(detailsDialog);
    assert.match(await page.$eval(detailsDialog,dialog=>dialog.textContent),new RegExp(lastPoint+'.*Synthetic reviewer amendment','s'));
    const detailsClose='Close Patrol History Details';
    const detailsContents='Patrol History Details contents';
    assert.equal(await focusInModal(detailsDialog,previousY),detailsClose);
    if(width===320)await captureHistory(kind+'-history-320-corrected-details');
    assert.equal(await pressInModal(detailsDialog,previousY,'Tab'),detailsContents);
    if(!completed)assert.equal(await pressInModal(detailsDialog,previousY,'Tab'),'View Location');
    assert.equal(await pressInModal(detailsDialog,previousY,'Tab'),detailsClose);
    if(!completed)assert.equal(await pressInModal(detailsDialog,previousY,'Shift+Tab'),'View Location');
    assert.equal(await pressInModal(detailsDialog,previousY,'Shift+Tab'),detailsContents);
    assert.equal(await pressInModal(detailsDialog,previousY,'Shift+Tab'),detailsClose);
    await page.keyboard.press('Enter');
    await page.waitForSelector(detailsDialog,{hidden:true});
    assert.equal(await page.$eval(correctedTrigger,button=>document.activeElement===button),true);
    assert.equal(await page.$eval(scrollBody,body=>body.scrollTop),detailOriginScroll);
    assert.equal(await pressInModal(historyModal,previousY,'Tab'),closeLabel);
    await closeHistoryByKeyboard(open,previousY);
    assert.equal(await page.evaluate(()=>document.scrollingElement.style.overflowY),previousOverflow);
    if(width===1440){
     await page.mouse.wheel({deltaY:-150});
     await page.waitForFunction(y=>window.scrollY<y,{timeout:8000},previousY);
    }

    const filteredY=await openHistoryByKeyboard(open);
    for(const id of ['from','to']){
     await page.$eval('#'+kind+'-history-'+id,element=>{
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(element,'2026-12-18');
      element.dispatchEvent(new Event('input',{bubbles:true}));
      element.dispatchEvent(new Event('change',{bubbles:true}));
     });
    }
    await page.select('#'+kind+'-history-point','1');
    await page.select('#'+kind+'-history-type',completed?'recurring':'manual');
    if(completed)await page.select('#completed-history-status','completed');
    await pressButton(historyModal,'View Results');
    await page.waitForFunction((selector,message)=>document.querySelector(selector)?.textContent.includes(message),{},scrollBody,
     completed?'No completed patrols found for the selected filters.':'Select filters and press View Results.');
    const query=patrolReads.findLast(url=>url.pathname==='/patrols/'+kind+'-history').searchParams;
    const filterKeys=['site_id','from','to','point_id','type',...(completed?['status']:[])];
    const filterValues=['1','2026-12-18','2026-12-18','1',...(completed?['recurring','completed']:['manual'])];
    assert.deepEqual(filterKeys.map(key=>query.get(key)),filterValues);
    assert.equal(await page.$(historyRows),null);
    await page.$eval(historyClose,button=>button.focus({preventScroll:true}));
    await checkHistoryKeyboard(filteredY);
    if(width===320)await captureHistory(kind+'-history-320-empty');
    {
     // Verify the PDF supplied to the preview without launching Chromium's separate PDF viewer.
     await page.evaluate(()=>{
      const createObjectURL=URL.createObjectURL;
      URL.createObjectURL=function(blob){
       URL.createObjectURL=createObjectURL;
       window.syntheticHistoryPdf=blob;
       return createObjectURL.call(URL,new Blob(['<!doctype html><title>Synthetic PDF preview</title><button>PDF toolbar</button>'],{type:'text/html'}));
      };
     });
     assert.equal(await pressInModal(historyModal,filteredY,'Shift+Tab'),'Print Report');
     await page.keyboard.press('Enter');
     await page.waitForSelector(reportDialog);
     const preview=await page.waitForSelector(`iframe[title="${iframeTitle}"]`);
     const previewFrame=await preview.contentFrame();
     await previewFrame.waitForSelector('button');
     assert.match(await preview.evaluate(frame=>frame.src),/^blob:/);
     const pdf=await page.evaluate(async()=>{
      const blob=window.syntheticHistoryPdf;
      return {type:blob.type,header:await blob.slice(0,5).text()};
     });
     assert.deepEqual(pdf,{type:'application/pdf',header:'%PDF-'});
     const printQuery=patrolReads.findLast(url=>url.pathname==='/patrols/'+kind+'-history/report/pdf').searchParams;
     assert.deepEqual([...filterKeys,'preview'].map(key=>printQuery.get(key)),[...filterValues,'true']);
     const reportClose='Close '+previewTitle;
     assert.equal(await focusInModal(reportDialog,filteredY),reportClose);
     assert.equal(await pressInModal(reportDialog,filteredY,'Shift+Tab'),'Download / Print Report');
     assert.equal(await pressInModal(reportDialog,filteredY,'Tab'),reportClose);
     assert.equal(await pressInModal(reportDialog,filteredY,'Tab'),iframeTitle);
     assert.equal(await pressInModal(reportDialog,filteredY,'Tab'),'Download / Print Report');
     assert.equal(await pressInModal(reportDialog,filteredY,'Tab'),reportClose);
     await page.keyboard.press('Enter');
     await page.waitForSelector(reportDialog,{hidden:true});
     assert.equal(await focusInModal(historyModal,filteredY),'Print Report');
    }
    assert.equal(await pressInModal(historyModal,filteredY,'Tab'),closeLabel);
    await closeHistoryByKeyboard(open,filteredY);
   }
  }
  longHistoryKind=undefined;
  await page.setViewport({width:1440,height:940,hasTouch:false,isMobile:false});

  await nav('Dashboard');
  restored=true;await page.evaluate(()=>window.syntheticTimers.filter(t=>[5000,10000,15000].includes(t.ms)).forEach(t=>t.fn()));await page.waitForFunction(()=>[...document.querySelectorAll('.guard-duty-card')].some(e=>e.textContent.includes('Archived Synthetic')));assert.equal(await page.$eval('#guard-ops-tab-duty',e=>e.textContent),'On Duty · 1');await snap('restored-inactive-390');
  await nav('Companies');
  await pressButton('.companies-page','Access Tenant');
  await Promise.all([page.waitForNavigation(),pressButton('.companies-modal','Continue')]);
  await page.waitForNetworkIdle({idleTime:100,timeout:10000});
  await nav('Patrols');
  await page.waitForSelector('.patrol-summary-grid');
  assert.ok((await page.$eval('main',el=>el.textContent)).includes('Foreign Tenant Site'));
  assert.ok(!(await page.$eval('main',el=>el.textContent)).includes('Active Synthetic'));
  assert.equal(await page.$eval(random+' input',input=>input.value),'2026-12-16');
  await viewModal('Next Patrol');
  assert.match(await page.$eval('.report-modal',el=>el.textContent),/05:00:00/);
  // The backend returns an instant. The London clock on Patrols must still
  // be correct with Chromium in New York, including the spring DST gap.
  await page.click('.report-modal-header button');
  const londonRoutine = {
   occurrence_key: "recurring-missed-london-366",
   point_id: 7, point_name: "Synthetic day 366 checkpoint", schedule_type: "recurring",
   scheduled_at: "2027-03-28T01:30:00.000Z", timezone: "Europe/London", status: "due_soon",
  };
  londonShiftFixture = {
   local_date: "2027-03-28", next_patrol: londonRoutine.scheduled_at,
   next_patrol_type: londonRoutine.schedule_type, next_patrol_point: londonRoutine.point_name,
   next_patrol_occurrence_key: londonRoutine.occurrence_key, patrol_status: londonRoutine.status,
   upcoming_patrols: [londonRoutine],
  };
  await page.evaluate(()=>window.syntheticTimers.filter(timer=>timer.ms===5000).forEach(timer=>timer.fn()));
  await page.waitForFunction(()=>document.querySelector('.patrol-summary-grid')?.textContent.includes('02:30'));
  await viewModal('Next Patrol');
  const londonDetails = await page.$eval('.report-modal',el=>el.textContent);
  assert.match(londonDetails,/Routine Patrol/);
  assert.match(londonDetails,/Due Soon/);
  assert.match(londonDetails,/02:30:00/);
  assert.match(londonDetails,/Synthetic day 366 checkpoint/);

  await page.click('.report-modal-header button');
  const londonDay="2027-01-15";
  const londonStart=londonDay+"T15:00:00Z";
  const londonEnd=londonDay+"T23:00:00Z";
  const londonLogin=londonDay+"T14:50:00Z";
  const liveSession={guard_session_id:91,guard_name:"Synthetic London Guard",
    login_at:londonLogin,login_time:"2027-01-15T16:50:00",session_status:"active",coverage_minutes:10};
  eventLogFixture={id:91,company_id:2,site_id:4,site_name:"Foreign Tenant Site",full_name:"Synthetic London Guard",
    timezone:"Europe/London",shift_date:londonDay,shift_start_at:londonStart,shift_end_at:londonEnd,
    shift_start:"2027-01-15T17:00:00",shift_end:"2027-01-16T01:00:00",shift_minutes:480,
    display_status:"on_duty",online:true,coverage_minutes:10,coverage_percent:2.08,login_delay_minutes:0,
    sessions:[liveSession]};
  await nav('Event Logs');
  const eventRow='.event-logs-table .event-log-row';
  const refreshEvents=()=>page.evaluate(()=>window.syntheticTimers.filter(timer=>timer.ms===10000).forEach(timer=>timer.fn()));
  for(const zone of ["Europe/London","Europe/Athens","America/New_York"]){
   await page.emulateTimezone(zone);
   await refreshEvents();
   await page.waitForFunction(selector=>document.querySelector(selector)?.textContent.includes("On Duty"),{},eventRow);
   const fields=await page.$$eval(eventRow+' > span',cells=>cells.map(cell=>cell.textContent.trim()));
   assert.deepEqual(fields.slice(2,5),[londonDay,"15:00 – 23:00","14:50"]);
   await page.click(eventRow);
   assert.match(await page.$eval('.coverage-value',el=>el.textContent),/10 \/ 480 min/);
   await page.click('.event-log-modal .modal-header button');
  }
  for(const status of ["active","expired"]){
   eventLogFixture={...eventLogFixture,display_status:"completed",coverage_minutes:480,coverage_percent:100,
    online:status==="active",sessions:[{...liveSession,coverage_minutes:480,session_status:status}]};
   await refreshEvents();
   await page.waitForFunction((selector,active)=>document.querySelector(selector)?.textContent.includes("Completed") &&
    document.querySelector(".event-summary-card strong")?.textContent===active,{},eventRow,status==="active"?"1":"0");
   await page.click(eventRow);
   assert.match(await page.$eval(".event-log-modal",el=>el.textContent),status==="active"?/Still active/:/Access expired/);
   assert.match(await page.$eval(".coverage-value",el=>el.textContent),/480 \/ 480 min/);
   await page.click('.event-log-modal .modal-header button');
  }
  for(const [date,start,end,minutes] of [
   ["2027-03-27","2027-03-27T23:00:00Z","2027-03-28T06:00:00Z",420],
   ["2027-10-30","2027-10-30T22:00:00Z","2027-10-31T07:00:00Z",540],
  ]){
   eventLogFixture={...eventLogFixture,shift_date:date,shift_start_at:start,shift_end_at:end,shift_minutes:minutes,
    coverage_minutes:minutes,coverage_percent:100,sessions:[]};
   await page.$eval('.event-logs-day-filter input',(input,value)=>{
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,value);
    input.dispatchEvent(new Event('input',{bubbles:true}));
    input.dispatchEvent(new Event('change',{bubbles:true}));
   },date);
   await page.waitForFunction((selector,value)=>document.querySelector(selector)?.textContent.includes(value),{},eventRow,date);
   assert.ok(shiftDayReads.includes(date));
   assert.match(await page.$eval(eventRow,row=>row.textContent),/23:00 – 07:00/);
   await page.click(eventRow);
   assert.match(await page.$eval(".coverage-value",el=>el.textContent),new RegExp(`${minutes} / ${minutes} min`));
   assert.equal(await page.$eval(".coverage-percent",el=>el.textContent.trim()),"100%");
   await page.click('.event-log-modal .modal-header button');
  }

  const mixedDate="2027-01-21";
  const boundSession=(id, from, minutes, status, until)=>({
   guard_session_id:id,guard_name:"Synthetic London Guard",login_at:mixedDate+"T"+from+":00Z",
   coverage_minutes:minutes,session_status:status,access_expires_at:mixedDate+"T"+until+":00Z",
  });
  const boundShift=(from,to,status,minutes,sessions)=>({
   id:101,shift_key:`4:${mixedDate}T${from}:00.000000Z:${mixedDate}T${to}:00.000000Z`,
   company_id:2,site_id:4,site_name:"Foreign Tenant Site",full_name:"Synthetic London Guard",
   timezone:"Europe/London",shift_date:mixedDate,shift_label:"15:00–23:00",
   shift_start_at:mixedDate+"T"+from+":00Z",shift_end_at:mixedDate+"T"+to+":00Z",
   display_status:status,shift_minutes:480,coverage_minutes:minutes,coverage_percent:minutes===480?100:2.08,sessions,
  });
  const londonSession=boundSession(502,"21:10",10,"active","23:15");
  const oldWindow=boundShift("13:00","21:00","completed",480,[boundSession(501,"13:00",480,"expired","21:15")]);
  const newWindow=boundShift("15:00","23:00","on_duty",10,[londonSession]);
  const asResponse=shifts=>({status:"ok",timezone:"Europe/London",day:mixedDate,shifts});
  const evidenceFile=process.env.AEGIS_EVENT_LOGS_MIXED_FIXTURE;
  const {mixed,consolidated}=evidenceFile ? JSON.parse(fs.readFileSync(evidenceFile,"utf8")) : {
   mixed:asResponse([oldWindow,newWindow]),
   consolidated:asResponse([oldWindow,{...newWindow,sessions:[londonSession,boundSession(503,"21:15",5,"active","23:15")]}]),
  };
  mixedHistoryResponse=mixed;
  await pressButton('.event-logs-day-filter','Today');
  const readHistory=()=>{
   const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/guards/shifts/history');
   return Promise.all([response,refreshEvents()]);
  };
  for(const zone of ["Europe/London","Europe/Athens","America/New_York"]){
   await page.emulateTimezone(zone);
   await readHistory();
   await page.waitForFunction(selector=>Array.from(document.querySelectorAll(selector)).some(
    row=>row.textContent.includes("13:00 – 21:00")),{},eventRow);
   const fields=await page.$$eval(eventRow,rows=>rows.map(row=>Array.from(row.querySelectorAll(':scope > span'),
    cell=>cell.textContent.trim())));
   assert.deepEqual(fields.map(row=>[row[2],row[3],row[7]]),[
    [mixedDate,"13:00 – 21:00","Completed"],[mixedDate,"15:00 – 23:00","On Duty"],
   ]);
   assert.equal(fields[0][1],fields[1][1],"Both occurrences appear for the same site");
   assert.equal(fields[1][4],"21:10");
   for(const [index,minutes,status] of [[0,480,/Access expired/],[1,10,/Still active/]]){
    const row=(await page.$$(eventRow))[index];
    await row.click();
    assert.match(await page.$eval('.coverage-value',el=>el.textContent),new RegExp(`${minutes} / 480 min`));
    assert.match(await page.$eval(".event-log-modal",el=>el.textContent),status);
    await page.click('.event-log-modal .modal-header button');
   }
  }
  mixedHistoryResponse=consolidated;
  await readHistory();
  await page.waitForFunction(selector=>document.querySelectorAll(selector).length===2,{},eventRow);
  await (await page.$$(eventRow))[1].click();
  await page.waitForFunction(()=>document.querySelector(".event-log-modal")?.textContent.includes("Session 2"));
  assert.match(await page.$eval(".coverage-value",el=>el.textContent),/10 \/ 480 min/);

 }
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);if(output)fs.writeFileSync(path.join(output,'measurements.json'),JSON.stringify({baseline,measures,externalRequests:external.length,errors,calls},null,2));
 }finally{await browser?.close();await server.close();fs.rmSync(cacheDir,{recursive:true,force:true});}
});
