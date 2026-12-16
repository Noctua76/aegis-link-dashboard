import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {createServer} from 'vite';
const require=createRequire(import.meta.url),puppeteer=require(process.env.AEGIS_PUPPETEER_MODULE||'puppeteer');
const before=!!process.env.AEGIS_DUTY_BASELINE,root=process.env.AEGIS_DUTY_BASELINE||fileURLToPath(new URL('..',import.meta.url));
const output=process.env.AEGIS_DUTY_SCREENSHOTS;
const sample=[{site_id:1,site_name:'North Gate',guard_id:11,full_name:'Demo Guard Alpha',check_in_time:'2026-12-05T07:30:00'},{site_id:2,site_name:'West Reception',guard_id:null,full_name:null,check_in_time:null},{site_id:3,site_name:'Logistics Centre',guard_id:12,full_name:'Demo Guard Beta',check_in_time:'2026-12-05T08:15:00'}];
test('full Dashboard: accurate scoped guard cards, fixed site positions, stale/unknown recovery, responsive layout and Site Card preservation',{timeout:120000},async()=>{
 const cacheDir=fs.mkdtempSync(path.join(os.tmpdir(),'aegis-duty-'));
 const entry=`import React from 'react';import{createRoot}from'react-dom/client';import App from '/src/App.jsx';import '/src/index.css';createRoot(document.getElementById('root')).render(<App/>);`;
 const server=await createServer({root,cacheDir,define:{'import.meta.env.VITE_API_BASE_URL':JSON.stringify('http://synthetic-api.invalid')},server:{host:'127.0.0.1',port:0},plugins:[{name:'synthetic-duty',resolveId(id){if(id==='/__duty.jsx')return id;},load(id){if(id==='/__duty.jsx')return entry;},configureServer(s){s.middlewares.use('/__duty',async(req,res,next)=>{if(req.url!=='/'&&req.url!=='')return next();res.setHeader('Content-Type','text/html; charset=utf-8');res.end(await s.transformIndexHtml('/__duty','<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/__duty.jsx"></script>'));});}}]});
 let browser,rows=structuredClone(sample),mode='ok',company=1,allowed=true,hold=false;const pending=[],calls=[],external=[],errors=[],checks=[];
 try{
 await server.listen();const origin=`http://127.0.0.1:${server.httpServer.address().port}`;
 browser=await puppeteer.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||await puppeteer.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
 const page=await browser.newPage();await page.emulateMediaFeatures([{name:'prefers-color-scheme',value:'dark'}]);await page.setViewport({width:1440,height:1000});
 await page.evaluateOnNewDocument(()=>{const original=window.setInterval.bind(window);window.syntheticDutyPolls=[];window.setInterval=(fn,ms,...a)=>ms===10000?(window.syntheticDutyPolls.push(()=>fn(...a)),-window.syntheticDutyPolls.length):original(fn,ms,...a);window.syntheticDutyTick=()=>{for(const fn of window.syntheticDutyPolls)fn()};localStorage.setItem('aegis-active-menu','Dashboard');localStorage.setItem('aegis-current-user',JSON.stringify({session_token:'SYNTHETIC-ONLY',user:{username:'synthetic.viewer',permissions:['dashboard.view','guards.view','sites.view'],company_id:1}}));});
 await page.setRequestInterception(true);page.on('pageerror',e=>errors.push(e.message));page.on('request',async r=>{
 if(r.url().startsWith(origin)||/^(data:|about:)/.test(r.url()))return r.continue();const url=new URL(r.url());if(url.hostname!=='synthetic-api.invalid'){external.push(url.origin);return r.abort()}
 const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type'};
 if(r.method()==='OPTIONS')return r.respond({status:204,headers});
 calls.push({path:url.pathname,method:r.method(),authorization:r.headers().authorization,company});assert.ok(r.method()==='GET'||(r.method()==='POST'&&url.pathname==='/admin/heartbeat'));
 let data={status:'ok'},status=200;
 if(url.pathname==='/auth/context')data={auth:{id:1,username:'synthetic.viewer',company_id:company,effective_company_id:company,tenant_context_company_id:company,role:'supervisor',permissions:allowed?['dashboard.view','guards.view','sites.view']:['dashboard.view']}};
 else if(url.pathname==='/guards/active'){
  data={status:'ok',guards:structuredClone(rows),operational:{status:'ready',guards:[]}};
  if(mode==='error'){status=503;data={status:'error'}}
  if(mode==='malformed')data={status:'ok',guards:{}};
  if(mode==='denied'){status=403;data={status:'error'}}
  if(mode==='denied-text'){status=403;data='Forbidden'}
  if(hold)await new Promise(resolve=>pending.push(resolve));
 }
 else if(url.pathname==='/sites')data={status:'ok',sites:[{id:1,company_id:company,status:'active',name:'Synthetic North Site',location:'Synthetic City',site_phone:'TEST-ONLY',guards_assigned:2,on_duty:1,active_guard:'Demo Guard Alpha',status_class:'normal',status_label:'Normal'}]};
 else if(url.pathname==='/dashboard/metrics')data={activeIncidents:0,alertsToday:0,responseTime:'—',guardsOnDuty:2};
 else if(url.pathname==='/dashboard/incident-timeline')data={status:'normal'};
 await r.respond({status,headers,contentType:'application/json',body:typeof data==='string'?data:JSON.stringify(data)}).catch(()=>{});
 });
 const count=()=>page.$eval('#guard-ops-tab-duty',e=>e.textContent);
 const waitCount=async text=>page.waitForFunction(t=>document.querySelector('#guard-ops-tab-duty')?.textContent===t,{},text);
 const tick=()=>page.evaluate(()=>window.syntheticDutyTick());
 const release=()=>{hold=false;pending.splice(0).forEach(fn=>fn())};
 const snap=async(name)=>{if(!output)return;fs.mkdirSync(output,{recursive:true});const section=await page.$(before?'h2':'.guard-duty-section');if(before){const handle=await page.evaluateHandle(()=>[...document.querySelectorAll('h2')].find(e=>e.textContent.trim()==='Guards On Duty').closest('section'));await handle.screenshot({path:path.join(output,name+'-section.png')});await handle.dispose();}else await section.screenshot({path:path.join(output,name+'-section.png')});await page.screenshot({path:path.join(output,name+'.png'),fullPage:true});};
 await page.goto(origin+'/__duty');await page.waitForSelector('.guard-status-card');await page.waitForSelector('.site-card');
 if(!before)await waitCount('On Duty · 2');
 const siteStyles=()=>page.$eval('.site-card',e=>{const c=getComputedStyle(e);return Object.fromEntries(['backgroundColor','borderColor','borderRadius','padding','minHeight','fontSize','cursor','boxShadow','transform'].map(k=>[k,c[k]]))});
 const siteNormal=await siteStyles();await page.hover('.site-card');await page.$eval('.site-card',e=>Promise.all(e.getAnimations().map(a=>a.finished.catch(()=>{}))));const siteHover=await siteStyles();await page.mouse.move(0,0);await page.$eval('.site-card',e=>Promise.all(e.getAnimations().map(a=>a.finished.catch(()=>{}))));if(output){fs.mkdirSync(output,{recursive:true});await (await page.$('.site-card')).screenshot({path:path.join(output,`${before?'before':'after'}-site-card.png`)});}
 if(output){fs.mkdirSync(output,{recursive:true});fs.writeFileSync(path.join(output,`${before?'before':'after'}-site-styles.json`),JSON.stringify({normal:siteNormal,hover:siteHover},null,2));}
 for(const width of (before?[1440,390]:[1440,1024,768,430,390,360,320])){
 await page.setViewport({width,height:1000});if([1440,390].includes(width))await snap(`${before?'before':'after'}-${width}`);
 if(before)continue;
 const layout=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth,cards:[...document.querySelectorAll('.guard-duty-card')].map(e=>{const c=getComputedStyle(e),r=e.getBoundingClientRect();return {left:r.left,right:r.right,height:r.height,bg:c.backgroundColor,border:c.borderTopColor,cursor:c.cursor,transform:c.transform,textAlign:c.textAlign}})}));
 assert.equal(layout.overflow,false);assert.ok(layout.cards.every(c=>c.left>=0&&c.right<=width+1&&c.cursor==='default'&&c.transform==='none'&&c.textAlign==='left'));
 assert.deepEqual(layout.cards.map(c=>c.bg),['rgb(11, 33, 27)','rgb(21, 23, 28)','rgb(11, 33, 27)']);
 assert.deepEqual(layout.cards.map(c=>c.border),['rgb(35, 135, 92)','rgb(45, 48, 55)','rgb(35, 135, 92)']);
 }
 if(before)return;
 checks.push('320–1440px no overflow; exact palette; static non-clickable cards');
 assert.deepEqual(await page.$$eval('.guard-duty-card-site span',es=>es.map(e=>e.textContent)),sample.map(g=>g.site_name));
 assert.deepEqual(await page.$$eval('.guard-shift-actual,.guard-duty-card-login strong',es=>es.map(e=>e.textContent)),[new Date(sample[0].check_in_time).toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}),new Date(sample[2].check_in_time).toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})]);
 rows=sample.map(g=>({...g,full_name:null,check_in_time:null}));await tick();await waitCount('On Duty · 0');assert.equal(await page.$$('.guard-duty-card--on').then(es=>es.length),0);
 rows=[sample[0],sample[1]];await tick();await waitCount('On Duty · 1');checks.push('multiple → zero → one; fixed Site placeholders retained; real login time');
 const waitForStale=()=>page.waitForFunction(()=>document.querySelector('.guard-duty-notice')?.textContent.includes('last confirmed'));
 const waitForRecovery=()=>page.waitForSelector('.guard-duty-notice',{hidden:true});
 // Both responses preserve the same On Duty count. Wait for the changed state,
 // rather than accepting the unchanged count before the refresh finishes.
 mode='error';await tick();await waitForStale();await waitCount('On Duty · 1');assert.match(await page.$eval('.guard-duty-notice',e=>e.textContent),/last confirmed/);await snap('after-stale-320');
 mode='ok';await tick();await waitForRecovery();await waitCount('On Duty · 1');
 mode='malformed';await tick();await waitForStale();await waitCount('On Duty · 1');
 mode='ok';await tick();await waitForRecovery();await waitCount('On Duty · 1');checks.push('503 and malformed data preserve annotated last confirmed snapshot; recovery');
 rows=[null,{}, {site_id:4,site_name:'Empty post',full_name:'   '},sample[0]];await tick();await page.waitForFunction(()=>[...document.querySelectorAll('.guard-duty-card-site span')].some(e=>e.textContent==='Empty post'));await waitCount('On Duty · 1');assert.equal(await page.$$('.guard-duty-card--on').then(es=>es.length),1);checks.push('empty rows and whitespace never increment count');
 rows=[];await tick();await waitCount('On Duty · 0');assert.equal(await page.$$('.guard-duty-card').then(es=>es.length),1);checks.push('confirmed empty response retains one neutral fallback card');
 rows=[{...sample[0],full_name:'ΣυνθετικόΜεγάλοΌνομαΧωρίςΚενά'.repeat(6),site_name:'ΣυνθετικήΤοποθεσία'.repeat(15),check_in_time:'invalid'}];await tick();await waitCount('On Duty · 1');assert.equal(await page.$eval('.guard-shift-actual,.guard-duty-card-login strong',e=>e.textContent),'Unknown');
 for(const width of [320,360,390,430,768,1440]){await page.setViewport({width,height:1000});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);if([320,1440].includes(width))await snap('after-long-'+width)}
 checks.push('long unbroken names/sites wrap and invalid login time remains Unknown');
 company=2;rows=[{site_id:20,site_name:'Second Tenant Post',full_name:null}];hold=true;await page.reload();await page.waitForSelector('#guard-ops-tab-duty');assert.equal(await count(),'On Duty · …');assert.equal(await page.$$('.guard-duty-card').then(es=>es.length),0);await snap('after-loading');release();await waitCount('On Duty · 0');assert.equal(await page.$eval('.guard-duty-card-site span',e=>e.textContent),'Second Tenant Post');checks.push('tenant context reload clears previous names/counts before delayed authorized response');
 mode='error';await page.reload();await waitCount('On Duty · Unknown');assert.equal(await page.$$('.guard-duty-card').then(es=>es.length),0);await snap('after-unavailable');mode='ok';await tick();await waitCount('On Duty · 0');
 rows=[sample[0]];await tick();await waitCount('On Duty · 1');mode='denied-text';await tick();await waitCount('On Duty · Unknown');assert.equal(await page.$$('.guard-duty-card').then(es=>es.length),0);checks.push('initial failure is unavailable, not zero; HTTP403 removes previous snapshot');
 mode='ok';await tick();await waitCount('On Duty · 1');const tokenCalls=calls.filter(c=>c.path==='/guards/active').length;await page.evaluate(()=>localStorage.removeItem('aegis-current-user'));await tick();await waitCount('On Duty · Unknown');assert.equal(await page.$$('.guard-duty-card').then(es=>es.length),0);assert.equal(calls.filter(c=>c.path==='/guards/active').length,tokenCalls);checks.push('missing stored session clears snapshot without unauthenticated request');
 allowed=false;const priorCalls=calls.filter(c=>c.path==='/guards/active').length;await page.reload();await page.waitForSelector('#guard-ops-tab-duty');await waitCount('On Duty · Unknown');await tick();assert.equal(calls.filter(c=>c.path==='/guards/active').length,priorCalls);checks.push('permission removal blocks guard polling and all prior data');
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert.ok(calls.filter(c=>c.path==='/guards/active').every(c=>c.method==='GET'&&c.authorization==='Bearer SYNTHETIC-ONLY'));
 if(output)fs.writeFileSync(path.join(output,'acceptance-checks.json'),JSON.stringify({checks,externalRequests:0,providerDispatch:0,pageErrors:0},null,2));
 console.log(JSON.stringify({checks,externalRequests:0,providerDispatch:0,pageErrors:0}));
 }finally{pending.splice(0).forEach(fn=>fn());await browser?.close();await server.close();fs.rmSync(cacheDir,{recursive:true,force:true});}
});
