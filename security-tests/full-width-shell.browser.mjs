import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {createServer} from 'vite';
const require=createRequire(import.meta.url),puppeteer=require(process.env.AEGIS_PUPPETEER_MODULE||'puppeteer');
const root=fileURLToPath(new URL('..',import.meta.url)),output=process.env.AEGIS_SHELL_SCREENSHOTS;
const pages=['Dashboard','Companies','Live Incidents','Shift Reports','Event Logs','Admin Audit Logs','Guards','Sites','Patrols','System Status','Analytics','Settings'];
const sizes=[[1280,800],[1366,768],[1440,900],[1920,1080],[2560,1440],[320,800],[360,800],[390,844],[430,932],[768,1024],[1024,1366]];
const sites=Array.from({length:4},(_,i)=>({id:i+1,site_id:i+1,name:`Synthetic Site ${i+1}`,site_name:`Synthetic Site ${i+1}`,company_id:1,site_code:`SYN-${i+1}`,location:'Synthetic City',status:'active',guards_assigned:1,on_duty:i<18?1:0,active_guard:i<18?`Synthetic Guard ${i+1}`:'No active guard',status_class:'normal',status_label:i<18?'Covered':'No Guard',assigned_guards:1,total_incidents:i%3}));
const guards=Array.from({length:20},(_,i)=>{const s=sites[i%sites.length];return ({id:i+1,guard_id:i<18?i+1:null,site_id:s.id,site_name:s.name,full_name:i<18?`Synthetic Guard ${i+1}`:null,username:`synthetic.${i+1}`,active:true,access_mode:'standard',check_in_time:i<18?'2026-12-09T19:00:00':null});});
const permissions=['dashboard.view','guards.view','guards.manage','sites.view','sites.manage','incidents.view','incidents.manage','shift_reports.view','audit_logs.view','patrols.view','analytics.view','users.view','roles.view','system_status.tenant','system_status.global','temporary_access.manage','patrols.correct','exports.view','alerts.view','alerts.manage','questionnaires.view'];
test('full authenticated shell: 12 pages / 11 viewports, no gutters/overflow, touch targets and PR37 duty grid',{timeout:240000},async()=>{
 const cacheDir=fs.mkdtempSync(path.join(os.tmpdir(),'aegis-shell-'));
 const entry=`import React from 'react';import{createRoot}from'react-dom/client';import App from '/src/App.jsx';import '/src/index.css';createRoot(document.getElementById('root')).render(<App/>);`;
 const server=await createServer({root,cacheDir,define:{'import.meta.env.VITE_API_BASE_URL':JSON.stringify('http://synthetic-api.invalid')},server:{host:'127.0.0.1',port:0},plugins:[{name:'synthetic-shell',resolveId(id){if(id==='/__shell.jsx')return id;},load(id){if(id==='/__shell.jsx')return entry;},configureServer(s){s.middlewares.use('/__shell',async(req,res,next)=>{if(req.url!=='/'&&req.url!=='')return next();res.setHeader('Content-Type','text/html');res.end(await s.transformIndexHtml('/__shell','<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/__shell.jsx"></script>'));});}}]});
 let browser;const errors=[],external=[],calls=[],measurements=[],touchIssues=[],overflows=[];
 try{
 await server.listen();const origin=`http://127.0.0.1:${server.httpServer.address().port}`;
 browser=await puppeteer.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||await puppeteer.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
 const page=await browser.newPage();await page.emulateMediaFeatures([{name:'prefers-color-scheme',value:'dark'}]);await page.emulateTimezone('Europe/Athens');
 await page.evaluateOnNewDocument(permissions=>{localStorage.setItem('aegis-active-menu','Dashboard');localStorage.setItem('aegis-current-user',JSON.stringify({session_token:'SYNTHETIC-ONLY',user:{id:1,username:'synthetic.owner',role:'system_owner',is_system_owner:true,company_id:1,permissions}}));},permissions);
 await page.setRequestInterception(true);page.on('pageerror',e=>errors.push(e.message));page.on('request',async r=>{
 if(r.url().startsWith(origin)||/^(data:|about:|blob:)/.test(r.url()))return r.continue();const u=new URL(r.url());if(u.hostname!=='synthetic-api.invalid'){external.push(u.origin);return r.abort();}
 const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type'};if(r.method()==='OPTIONS')return r.respond({status:204,headers});
 calls.push({path:u.pathname,method:r.method()});assert.ok(r.method()==='GET'||(r.method()==='POST'&&u.pathname==='/admin/heartbeat'),'No operational actions in shell test');
 let d={status:'ok',sites:[],guards:[],users:[],roles:[],history:[],logs:[],events:[],reports:[],permissions:[],temporary_access:[],recipients:[],incidents:[],sessions:[],data:[],pagination:{total:0,total_pages:1},summary:{}};
 const days=Number(u.searchParams.get('days')||7);
 if(u.pathname==='/auth/context')d={auth:{id:1,user_id:1,username:'synthetic.owner',role:'system_owner',is_system_owner:true,company_id:1,effective_company_id:1,permissions}};
 else if(u.pathname==='/guards/active')d={status:'ok',guards,operational:{status:'ready',guards:[],coverage:{status:'no_known_ambiguity',ambiguous_patrols:0}}};
 else if(['/sites','/settings/sites','/patrols/sites'].includes(u.pathname))d={status:'ok',sites};
 else if(['/guards','/settings/guards'].includes(u.pathname))d={status:'ok',guards:guards.filter(g=>g.guard_id)};
 else if(u.pathname==='/dashboard/metrics')d={activeIncidents:0,alertsToday:0,responseTime:'—',guardsOnDuty:18};
 else if(u.pathname==='/dashboard/incident-timeline')d={status:'normal'};
 else if(u.pathname==='/incidents/site-monitoring')d={status:'ok',sites:[],open_incident_counts:{active:0,in_progress:0}};
 else if(u.pathname==='/admin/companies')d={status:'ok',companies:[{id:1,name:'Synthetic Company',site_prefix:'SYN',status:'active',timezone:'Europe/Athens',site_count:4,guard_count:18}]};
 else if(u.pathname==='/analytics/sites')d={status:'ok',days,sites};
 else if(u.pathname.startsWith('/analytics/sites/'))d={status:'ok',days,site_id:Number(u.pathname.split('/')[3]),guard_performance_score:92,shift_coverage_rate:98,staffing_adequacy:100,points:Array.from({length:7},(_,i)=>({date:`2026-12-0${i+1}`,label:`Dec ${i+1}`,data_status:'available',panic_incidents:i%2,critical:0,attention:i%3,duty_sessions:3})),patrols:{}};
 else if(u.pathname==='/system/status/tenant'||u.pathname==='/system/status/global')d={status:'ok',company_id:1,services:{},platform:[],tenant:[],checked_at:'2026-12-09T18:00:00Z'};
 else if(u.pathname==='/settings/operational-config')d={status:'ok',company_id:1,contract_version:1,scope:'tenant',incident_rules:{activeToInProgressMinutes:2,resolvedTimelineVisibilityHours:2,defaultPanicPriority:'High',management:'protected_read_only'},notifications:{dashboard:{in_app:{implemented:true},desktop:{implemented:false},sound:{implemented:false}},guard:{push:{implemented:true},patrol_reminders:{implemented:true,reminder_minutes_before:15,scan_open_minutes_before:5}}},ai:{provider:'OpenAI',api_configured:false,model:'gpt-4.1-mini',intake:'limited',auto_summary:'not_integrated',operational_status:'unknown'}};
 await r.respond({status:200,headers,contentType:'application/json',body:JSON.stringify(d)});
 });
 await page.setViewport({width:1920,height:1080});await page.goto(origin+'/__shell');await page.waitForSelector('.guard-duty-card');
 // Detect actual overflows instead of relying on the baseline's old clipping rules.
 await page.addStyleTag({content:'html,body,#root,#root>div>main{overflow-x:visible!important}'});
 for(const [width,height] of sizes){
 await page.setViewport({width,height});
 for(const name of pages){
 await page.evaluate(label=>[...document.querySelectorAll('.sidebar-item')].find(e=>e.textContent.includes(label)).click(),name);
 await page.waitForFunction(label=>document.querySelector('.sidebar-item.active')?.textContent.includes(label),{},name);await page.waitForNetworkIdle({idleTime:60,timeout:10000});await page.evaluate(()=>window.scrollTo(0,0));
 const m=await page.evaluate(()=>{const root=document.querySelector('#root'),aside=root.querySelector('aside'),main=root.querySelector('main'),shell=aside.parentElement;const rect=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width};};const style=getComputedStyle(main);const grid=document.querySelector('.guard-duty-grid');return {viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth,overflowElements:[...main.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().right>innerWidth+1&&getComputedStyle(e).position!=='fixed').slice(0,12).map(e=>({tag:e.tagName,cls:e.className,text:e.textContent.slice(0,70),width:e.getBoundingClientRect().width,right:e.getBoundingClientRect().right})),root:rect(root),shell:rect(shell),aside:rect(aside),main:rect(main),paddingLeft:parseFloat(style.paddingLeft),paddingRight:parseFloat(style.paddingRight),shortButtons:[...main.querySelectorAll('button')].filter(e=>e.getClientRects().length&&e.getBoundingClientRect().height<43.9).slice(0,10).map(e=>({label:e.textContent.trim().slice(0,50),height:e.getBoundingClientRect().height})),duty:grid?{maxHeight:getComputedStyle(grid).maxHeight,overflowY:getComputedStyle(grid).overflowY,scrollHeight:grid.scrollHeight,clientHeight:grid.clientHeight,cardHeights:[...grid.querySelectorAll('.guard-duty-card')].map(c=>c.getBoundingClientRect().height)}:null};});
 measurements.push({page:name,width,height,...m});
 assert.ok(Math.abs(m.root.left)<=1&&Math.abs(m.root.right-width)<=1,JSON.stringify({name,width,m}));assert.ok(Math.abs(m.shell.width-(m.root.width-2))<=1);assert.ok(m.paddingLeft>0&&m.paddingRight>0);assert.ok(m.aside.width>0);
 if(width>768){assert.ok(Math.abs(m.aside.left)<=2);assert.ok(Math.abs(m.aside.width-260)<=1);assert.ok(Math.abs(m.main.right-width)<=2);}
 if(m.scrollWidth>width)overflows.push({page:name,width,scrollWidth:m.scrollWidth,elements:m.overflowElements});
 if(width<=768&&m.shortButtons.length)touchIssues.push({page:name,width,buttons:m.shortButtons});
 if(m.duty){assert.equal(m.duty.overflowY,'scroll');assert.equal(parseFloat(m.duty.maxHeight),width<=768?height*.7:760);assert.ok(Math.max(...m.duty.cardHeights)-Math.min(...m.duty.cardHeights)<1,'Accepted equal-height cards');assert.ok(m.duty.scrollHeight>m.duty.clientHeight);}
 if(output&&['1920x1080','1440x900','390x844'].includes(`${width}x${height}`)&&['Dashboard','Settings','Analytics'].includes(name)){fs.mkdirSync(output,{recursive:true});await page.screenshot({path:path.join(output,`${name.toLowerCase()}-${width}x${height}.png`)});if(width<=768)await page.screenshot({fullPage:true,path:path.join(output,`${name.toLowerCase()}-${width}x${height}-full-page.png`)});if(name==='Dashboard'){const clip=await page.$eval('.guard-duty-section',e=>{const r=e.getBoundingClientRect();return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height};});await page.screenshot({clip,captureBeyondViewport:true,path:path.join(output,`guards-on-duty-${width}x${height}.png`)});}}
 }
 }
 if(output)fs.writeFileSync(path.join(output,'measurements.json'),JSON.stringify({measurements,overflows,touchIssues,errors,external,calls},null,2));
 assert.equal(measurements.length,pages.length*sizes.length);console.log(JSON.stringify({pages:pages.length,viewports:sizes.length,measurements:measurements.length,overflows:overflows.length,touchFailures:touchIssues.length,externalRequests:external.length,pageErrors:errors.length}));assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert.deepEqual(overflows,[],'No document overflow, with global clipping disabled');assert.deepEqual(touchIssues,[],'Mobile buttons retain 44px touch height');
 }finally{await browser?.close();await server.close();fs.rmSync(cacheDir,{recursive:true,force:true});}
});
