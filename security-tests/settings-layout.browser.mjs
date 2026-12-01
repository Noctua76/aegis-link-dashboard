import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'vite';
const require=createRequire(import.meta.url);
const puppeteer=require(process.env.AEGIS_PUPPETEER_MODULE||'puppeteer');
const baseline=process.env.AEGIS_SETTINGS_BASELINE==='1';
const output=process.env.AEGIS_SETTINGS_SCREENSHOTS;
const permissions=['sites.view','sites.manage','guards.view','guards.manage','users.view','users.manage','users.reset_password','roles.view','roles.manage','system_status.tenant','alerts.view','alerts.manage','questionnaires.view'];
const records=Array.from({length:40},(_,i)=>({id:i+1,full_name:`Synthetic Person ${String(i+1).padStart(2,'0')}`,username:`synthetic.${i+1}`,active:true,status:'active',password_status:'temporary_pending',site_name:'Synthetic Site',site_id:1,role_name:'Supervisor'}));
const sites=records.map(r=>({id:r.id,name:`Synthetic Site ${r.id}`,site_code:`SYN-${r.id}`,location:'Synthetic location',status:r.id===40?'archived':'active',required_shifts:3}));
const services={web_app:{status:'operational'},backend_api:{status:'operational',message:'Synthetic backend message'},sms_gateway:{status:'degraded',configured:true,tenant_operation:{last_failure_at:'2026-11-29T10:00:00Z'}},voice_calls:{status:'unknown',configured:false},database:{status:'operational',server_time:'2026-11-29T10:00:00Z'}};
const roles=records.map(r=>({id:r.id,code:r.id===1?'system_owner':`synthetic_${r.id}`,name:r.id===1?'System Owner':`Synthetic Role ${r.id}`,is_active:true,user_count:2,permissions:['sites.view']}));

test('Settings synthetic browser acceptance: layout, modals, permissions and unchanged transports', {timeout:120000}, async()=>{
 const entry=`import React from 'react';import{createRoot}from'react-dom/client';import Settings from '/src/pages/Settings.jsx';import '/src/index.css';import '/src/App.css';
 window.syntheticRender=(allowed=${JSON.stringify(permissions)},owner=true,company=1)=>{localStorage.setItem('aegis-current-user',JSON.stringify({session_token:company===1?'SYNTHETIC-NOT-A-CREDENTIAL':'SYNTHETIC-TENANT-'+company,user:{role:owner?'system_owner':'supervisor',company_id:company,effective_company_id:company,tenant_context_company_id:company,tenant_context_active:company!==1,tenant_context_can_mutate:true,permissions:allowed}}));root.render(React.createElement(Settings,{permissions:allowed}));};const root=createRoot(document.getElementById('root'));window.syntheticRender();`;
 const cacheDir=await mkdtemp(join(tmpdir(),'aegis-settings-vite-'));
 const server=await createServer({cacheDir,root:process.env.AEGIS_SETTINGS_SOURCE_ROOT||fileURLToPath(new URL('..',import.meta.url)),define:{'import.meta.env.VITE_API_BASE_URL':JSON.stringify('http://synthetic-api.invalid')},server:{host:'127.0.0.1',port:0},plugins:[{name:'settings-synthetic',resolveId(id){if(id==='/__settings-entry.jsx')return id;},load(id){if(id==='/__settings-entry.jsx')return entry;},configureServer(s){s.middlewares.use('/__settings',async(req,res,next)=>{if(req.url!=='/'&&req.url!=='')return next();res.setHeader('Content-Type','text/html');res.end(await s.transformIndexHtml('/__settings',`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#101010;color:#eee;font-family:Arial,sans-serif}#root{padding:24px;max-width:1440px;margin:auto;box-sizing:border-box}</style></head><body><main id="root"></main><script type="module" src="/__settings-entry.jsx"></script></body></html>`));});}}]});
 const checks=[];const record=name=>checks.push(name);
 let browser;const calls=[],external=[],errors=[],dialogs=[],responses=[];let origin;let historyMode='verified',historyVerification='current';let configMode='ok',configCompanyMismatch=false,holdConfig=false,releaseConfig;let guardActive=true,failToggle=false,failGuard=false,delayReset=false,failReset=false,delayCreate=false,failCreate=false,releaseReset,releaseCreate;
 try{
  await server.listen();origin=`http://127.0.0.1:${server.httpServer.address().port}`;
  browser=await puppeteer.launch({executablePath:process.env.CHROMIUM_PATH||await puppeteer.executablePath(),headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});const page=await browser.newPage();await page.emulateMediaFeatures([{name:'prefers-color-scheme',value:'dark'}]);
  await page.setRequestInterception(true);page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',d=>{dialogs.push(d.message());d.accept();});
  page.on('request',async r=>{
   if(r.url().startsWith(origin)||/^(data:|blob:|about:)/.test(r.url()))return r.continue();
   const url=new URL(r.url());
   if(url.hostname!=='synthetic-api.invalid'){external.push(r.url());return r.abort();}
   const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, POST, PUT, OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type'};
   if(r.method()==='OPTIONS')return r.respond({status:204,headers});
   calls.push({path:url.pathname,method:r.method(),body:r.postData()?JSON.parse(r.postData()):null,authorization:r.headers().authorization});
   let data={status:'ok'},status=200;
   if(url.pathname==='/settings/operational-config'){
     if(holdConfig)await new Promise(resolve=>releaseConfig=resolve);
     const company=r.headers().authorization==='Bearer SYNTHETIC-TENANT-2'?2:1;
     if(configMode==='unavailable'){status=404;data={status:'error'};}
     else data={status:'ok',contract_version:1,scope:'tenant',company_id:configCompanyMismatch?999:company,
       incident_rules:{activeToInProgressMinutes:2,resolvedTimelineVisibilityHours:2,defaultPanicPriority:'High',management:'protected_read_only'},
       notifications:{dashboard:{in_app:{implemented:true},desktop:{implemented:false},sound:{implemented:false}},guard:{push:{implemented:true},patrol_reminders:{implemented:true,reminder_minutes_before:15,scan_open_minutes_before:5}}},
       notification_history:{status:historyMode==='unavailable'?'unavailable':'available',verification:{status:historyVerification},parameters:Object.fromEntries([['dashboard.in_app_alerts',true,'authenticated-polling-v1'],['dashboard.desktop_notifications',false,'not-implemented'],['dashboard.sound_alerts',false,'not-implemented'],['guard.patrol_reminders',true,'backend-patrol-push-v1'],['guard.patrol_reminder_minutes',15,'minutes-before-schedule'],['guard.patrol_scan_open_minutes',5,'minutes-before-schedule']].map(([id,value,revision])=>[id,{status:'verified_change',parameter_id:id,current:{value,behavior_revision:revision},source_repository:id.startsWith('dashboard.')?'Noctua76/aegis-link-dashboard':'Noctua76/noctua-panic-backend',commit_sha:'a'.repeat(40),release_reference:{deployment_id:123},time_basis:'successful_deployment_observed_at',last_changed_at:'2026-11-30T00:00:00Z',changed_by:id.startsWith('dashboard.')?'GitHub Pages deployment automation':'Railway deployment automation',status_publisher:{id:id.startsWith('dashboard.')?41898282:68434857,login:id.startsWith('dashboard.')?'github-actions[bot]':'railway-app[bot]'},actor_type:'deployment_automation',actor_verified:historyMode==='verified'}]))},
       ai:{provider:'OpenAI',api_configured:configMode!=='missing',model:'gpt-4.1-mini',intake:'limited',auto_summary:'not_integrated',operational_status:'unknown'}};
   }
   else if(url.pathname==='/settings/sites')data.sites=sites;
   else if(url.pathname==='/settings/guards'&&r.method()==='POST'){if(failGuard){status=400;data={message:'Synthetic guard creation rejected'};}else data={guard:{...records[0],...JSON.parse(r.postData())},temporary_password:'Synthetic-Only-Pass!42',temporary_password_expires_at:'2026-11-30T10:00:00Z'};}
   else if(url.pathname==='/settings/guards')data.guards=records.map(r=>({...r,active:r.id===1?guardActive:r.active}));
   else if(url.pathname.endsWith('/toggle-active')){if(failToggle){status=403;data={message:'Synthetic permission failure'};}else{guardActive=!guardActive;data.guard={...records[0],active:guardActive};}}
   else if(url.pathname.endsWith('/reset-password')){
    if(delayReset)await new Promise(resolve=>releaseReset=resolve);
    if(failReset){status=403;data={message:'Synthetic reset denied'};}
    else data={user:records[0],temporary_password:'SYNTHETIC-RESET-TENANT-1'};
   }
   else if(url.pathname==='/admin/users'&&r.method()==='POST'){
    if(delayCreate)await new Promise(resolve=>releaseCreate=resolve);
    if(failCreate){status=409;data={message:'Synthetic duplicate user'};}
    else data={user:{...records[0],id:101,full_name:'Created Tenant One User',username:'tenant.one.created'},temporary_password:'SYNTHETIC-CREATED-TENANT-1'};
   }
   else if(url.pathname==='/admin/users')data.users=records;
   else if(/^\/admin\/users\/\d+$/.test(url.pathname))data.user=records.find(r=>r.id===Number(url.pathname.split('/').at(-1)));
   else if(url.pathname==='/admin/roles')data.roles=roles;
   else if(url.pathname==='/admin/roles/permissions')data.permissions=[];
   else if(url.pathname==='/system/status/tenant')data={services,scope:'tenant',company_id:r.headers().authorization==='Bearer SYNTHETIC-TENANT-2'?2:1,platform:[{name:'push_notifications',configured:true,status:'operational'}],tenant:r.headers().authorization==='Bearer SYNTHETIC-TENANT-2'?[]:[{name:'push_notifications',status:'degraded',active_subscriptions:3,subscribed_guards:2,last_subscription_seen:'2026-11-29T08:00:00Z',last_success_at:'2026-11-29T09:00:00Z',last_failure_at:'2026-11-29T10:00:00Z'}],checked_at:'2026-11-29T10:00:00Z',response_time_ms:42};
   else if(url.pathname==='/admin/temporary-access')data.temporary_access=[{group_id:'SYNTHETIC-PREVIEW',label:'Synthetic Preview',company_name:'Synthetic Company',site_name:'Synthetic Site',status:'expired',dashboard:{username:'synthetic.preview',status:'expired',status_reason:'Synthetic expiry'}}];
   else if(url.pathname.includes('test-alert-history'))data={tests:[],pagination:{total_pages:1}};
   else if(url.pathname.includes('alert-recipients'))data.recipients=[];
   await r.respond({status,headers,contentType:'application/json',body:JSON.stringify(data)});responses.push({path:url.pathname,method:r.method()});
  });
  const click=async text=>{
    // Native Locator reacquires after a tenant rerender and waits for stable layout.
    // JSON string encoding keeps the synthetic button label a literal, not script input.
    const locate=new Function(`
      const layer=document.querySelector('dialog.settings-ux-dialog[open]')||document.querySelector('.modal-overlay[aria-modal="true"]');
      return [...(layer||document).querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)}&&b.getClientRects().length&&!b.closest('[inert]'));
    `);
    try { await page.locator(locate).setTimeout(10000).click(); }
    catch(error) { throw new Error(`Active button ${text}: ${error.message}`); }
  };
  const until=async predicate=>{for(let n=0;n<100;n++){if(predicate())return;await new Promise(r=>setTimeout(r,20));}throw Error('Synthetic transport stage not reached');};
  const input=async(selector,value)=>page.$eval(selector,(e,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}));},value);
  await page.setViewport({width:1440,height:1000});await page.goto(origin+'/__settings');await page.waitForFunction(()=>document.body.textContent.includes('Synthetic Person 40'),{timeout:10000}).catch(async e=>{throw new Error(JSON.stringify({error:e.message,errors,calls,external,text:(await page.$eval('body',e=>e.innerText)).slice(0,1500)}));});
  if(output){await mkdir(output,{recursive:true});await page.screenshot({path:`${output}/${baseline?'before':'after'}-desktop.png`,fullPage:true});await page.setViewport({width:390,height:844});await page.screenshot({path:`${output}/${baseline?'before':'after'}-mobile.png`,fullPage:true});}
  if(baseline){
    await page.click('[aria-label="View notification details"]');await page.waitForSelector('dialog[open]');
    for(const width of [1440,390]){await page.setViewport({width,height:844});if(output)await page.screenshot({path:`${output}/before-notification-details-${width}.png`});}
    assert.deepEqual(errors,[]);return;
  }
  // Stage 1.1: provenance stays only in details, with explicit publisher role and Unknown fallback.
  // Stage 1: accurate read-only configuration, existing tenant telemetry, no new mechanisms.
  await page.waitForFunction(()=>document.querySelector('[data-section="ai"]')?.textContent.includes('Not integrated'));
  const sectionText=section=>page.$eval(`[data-section="${section}"]`,e=>e.textContent);
  assert.ok((await sectionText('rules')).includes('2 minutes')&&(await sectionText('rules')).includes('2 hours')&&(await sectionText('rules')).includes('High')&&(await sectionText('rules')).includes('Protected / Read-only'));
  assert.ok(!(await sectionText('rules')).includes('AI Intake'));
  assert.ok((await sectionText('notifications')).includes('Not implemented')&&!(await sectionText('notifications')).includes('Enabled'));
  assert.ok((await sectionText('ai')).includes('Configured')&&(await sectionText('ai')).includes('Limited')&&(await sectionText('ai')).includes('Unknown'));
  await page.click('[aria-label="View notification details"]');await page.waitForSelector('dialog[open]');
  assert.ok(await page.evaluate(()=>{const text=document.querySelector('dialog[open]').textContent;return text.includes('VAPID Configuration')&&text.includes('Last failure')&&text.includes('15 minutes')&&text.includes('5 minutes')&&text.includes('Provider acceptance is not confirmed receipt');}));
  assert.equal(await page.$eval('dialog[open] .operational-setting-status[data-tone="limited"]',e=>e.textContent),'Degraded');
  assert.equal(await page.$$eval('dialog[open] [data-parameter-id]',es=>es.length),6);
  assert.ok(await page.$eval('dialog[open]',e=>e.textContent.includes('Last changed:')&&e.textContent.includes('Changed by: GitHub Pages deployment automation')));
  assert.equal(await page.$$eval('[data-section="notifications"] > .notification-change-metadata',es=>es.length),0);
  for(const width of [1440,390]){await page.setViewport({width,height:844});if(output)await page.screenshot({path:`${output}/after-notification-details-${width}.png`});
    await page.$eval('dialog[open] .settings-ux-dialog-body',e=>{e.scrollTop=e.scrollHeight;});
    assert.ok(await page.$eval('dialog[open] [data-parameter-id="guard.patrol_scan_open_minutes"]',e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;}));
    if(output)await page.screenshot({path:`${output}/after-notification-details-bottom-${width}.png`});
    await page.$eval('dialog[open] .settings-ux-dialog-body',e=>{e.scrollTop=0;});
  }

  for(const width of [1440,390,320]){await page.setViewport({width,height:844});assert.ok(await page.$eval('dialog[open]',e=>{const r=e.getBoundingClientRect(),f=e.querySelector('.settings-ux-dialog-footer').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&f.bottom<=innerHeight&&e.scrollWidth<=e.clientWidth+1;}));}
  await page.keyboard.press('Escape');
  for(const verification of ['unavailable','pending']) {
    historyVerification=verification;await page.evaluate(company=>window.syntheticRender(undefined,true,company),verification==='unavailable'?2:1);
    await page.waitForFunction(v=>document.querySelector('[data-section="notifications"]')&&document.querySelector('[data-section="rules"]').textContent.includes('2 hours'),{},verification);
    await page.locator('[aria-label="View notification details"]').click();
    await page.waitForSelector(`dialog[open] [data-history-verification="${verification}"]`);
    assert.ok(await page.$$eval('dialog[open] [data-parameter-id]',es=>es.every(e=>!e.textContent.includes('Last changed: Unknown'))));
    assert.ok(await page.$eval('dialog[open]',e=>e.textContent.includes('last confirmed changes retained')));
    for(const width of [1440,390]){await page.setViewport({width,height:844});if(output)await page.screenshot({path:`${output}/durability-${verification}-${width}.png`});}
    await page.keyboard.press('Escape');
  }
  record('Durable history: last confirmed dates/actors retained with distinct unavailable/pending verification, desktop/mobile');
  historyVerification='current';
  historyMode='unavailable';configMode='missing';await page.evaluate(()=>window.syntheticRender(undefined,true,2));
  await page.waitForFunction(()=>document.querySelector('[data-section="ai"]').textContent.includes('Not configured'));
  await page.click('[aria-label="View notification details"]');await page.waitForSelector('dialog[open]');
  assert.ok(await page.$$eval('dialog[open] [data-parameter-id]',es=>es.every(e=>e.textContent.includes('Last changed: Unknown')&&e.textContent.includes('Changed by: Unknown'))));
  if(output)await page.screenshot({path:`${output}/after-notification-history-unavailable.png`});
  assert.ok(!await page.evaluate(()=>document.querySelector('dialog[open]').textContent.includes('Degraded')),'Previous tenant push evidence is absent');await page.keyboard.press('Escape');
  configMode='unavailable';await page.evaluate(()=>window.syntheticRender(undefined,true,1));
  await page.waitForFunction(()=>document.querySelector('[data-section="rules"]').textContent.includes('Unavailable'));
  assert.ok(!(await sectionText('ai')).includes('Configured'),'Unavailable old backend cannot produce positive configuration');
  historyMode='verified';configMode='ok';configCompanyMismatch=true;await page.evaluate(()=>window.syntheticRender(undefined,true,2));
  await page.waitForFunction(()=>document.querySelector('[data-section="rules"]').textContent.includes('Unavailable'));
  configCompanyMismatch=false;holdConfig=true;releaseConfig=undefined;await page.evaluate(()=>window.syntheticRender(undefined,true,1));
  await until(()=>releaseConfig);assert.ok((await sectionText('rules')).includes('Loading'));
  await page.evaluate(()=>window.syntheticRender(undefined,true,2));holdConfig=false;releaseConfig();
  await page.waitForFunction(()=>document.querySelector('[data-section="rules"]').textContent.includes('2 hours'));
  await page.evaluate(()=>window.syntheticRender(undefined,true,1));await page.waitForFunction(()=>document.querySelector('[data-section="rules"]').textContent.includes('2 hours'));
  await page.setViewport({width:1440,height:1000});
  record('Stage 1.1 traceability: six details-only metadata blocks, verified mechanism, missing history Unknown, desktop/mobile modal scrolling');
  record('Stage 1 config/telemetry: actual rules, no false enabled badges, notifications modal desktop/mobile, missing key, unavailable/old backend, cross-tenant mismatch and delayed responses');
  // Every bounded list has all records and can reach its end.
  for(const selector of ['.settings-sites-list','.settings-guards-list','.users-list','.role-management-list']){
   const geometry=await page.$eval(selector,e=>{e.scrollTop=e.scrollHeight;return {bounded:e.clientHeight<e.scrollHeight,atEnd:e.scrollTop+e.clientHeight>=e.scrollHeight-1};});assert.ok(geometry.bounded,selector);assert.ok(geometry.atEnd,selector);
  }
  for(const width of [1440,1024,768,390,320]){await page.setViewport({width,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`No overflow at ${width}`);}
  await page.setViewport({width:1440,height:1000});
  await input('#settings-guard-search','Person 01');assert.equal(await page.$$eval('.settings-guards-list .settings-item',e=>e.length),1);
  await input('#settings-user-search','synthetic.40');assert.equal(await page.$$eval('.users-list .settings-item',e=>e.length),1);
  await input('#settings-user-search','');
  // Existing user/role workflows retain their controls; keyboard focus stays inside.
  for(const label of ['+ New User','+ New Role']){
    await click(label);await page.waitForSelector('.modal-overlay');
    for(let n=0;n<24;n++){await page.keyboard.press('Tab');assert.ok(await page.evaluate(()=>document.querySelector('.modal-overlay').contains(document.activeElement)),'Existing modal contains keyboard focus');}
    await page.click('.modal-overlay .modal-close');await page.waitForSelector('.modal-overlay',{hidden:true});
  }
  await page.click('.users-list .settings-item');await page.waitForSelector('.modal-overlay');
  assert.ok(await page.evaluate(()=>document.querySelector('.modal-overlay').textContent.includes('User Details')));
  await page.click('.modal-overlay .modal-close');await page.waitForSelector('.modal-overlay',{hidden:true});
  await page.click('.archived-sites-trigger');await page.waitForSelector('dialog.archived-sites-dialog[open]');assert.ok(await page.evaluate(()=>document.querySelector('dialog.archived-sites-dialog').textContent.includes('Restore Site')));await page.keyboard.press('Escape');
  const count=calls.length;await click('View Details');await page.waitForSelector('dialog.settings-ux-dialog[open]');assert.ok(await page.evaluate(()=>document.querySelector('dialog[open]').textContent.includes('Synthetic backend message')));assert.ok(await page.evaluate(()=>document.querySelector('dialog[open]').textContent.includes('Last failure:')));
  await page.keyboard.press('Escape');assert.equal(await page.$('dialog.settings-ux-dialog[open]'),null);
  await click('+ New Guard');await page.waitForSelector('dialog[open] input[name="new_guard_full_name"]');
  for(const width of [1440,768,390,320]){
    await page.setViewport({width,height:844});
    const layout=await page.$eval('dialog[open]',e=>{const r=e.getBoundingClientRect(),f=e.querySelector('.settings-ux-dialog-footer').getBoundingClientRect(),body=e.querySelector('.settings-ux-dialog-body');return {fits:r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight,footer:f.bottom<=innerHeight,noOverflow:body.scrollWidth<=body.clientWidth+1};});
    assert.ok(layout.fits&&layout.footer&&layout.noOverflow,`Modal bounds and footer at ${width}`);
    if(output&&[1440,390].includes(width))await page.screenshot({path:`${output}/new-guard-${width}.png`});
  }
  for(let n=0;n<20;n++){await page.keyboard.press('Tab');assert.ok(await page.evaluate(()=>document.querySelector('dialog[open]').contains(document.activeElement)),'Modal contains keyboard focus');}
  await page.setViewport({width:1440,height:1000});await page.keyboard.press('Escape');assert.equal(await page.$('dialog.settings-ux-dialog[open]'),null);
  assert.equal(await page.evaluate(()=>document.activeElement.textContent.trim()),'+ New Guard','Native focus return');
  await click('+ New Guard');await input('input[name="new_guard_full_name"]','Synthetic New Guard');await input('input[name="new_guard_username"]','synthetic.new');await input('input[name="new_guard_phone"]','+000000000');await input('input[name="new_guard_temporary_password"]','Synthetic-Only-Pass!42');await page.select('dialog[open] select','trial');failGuard=true;await click('Add Guard');await page.waitForFunction(()=>document.querySelector('dialog[open] [role="alert"]')?.textContent.includes('Synthetic guard creation rejected'));assert.equal(await page.$('.guard-credentials-panel'),null);failGuard=false;await click('Add Guard');await page.waitForSelector('.guard-credentials-panel');await page.evaluate(()=>window.syntheticRender());assert.ok(await page.$('.guard-credentials-panel'),'Stable scope rerender preserves credentials');await page.waitForSelector('dialog.settings-ux-dialog[open]',{hidden:true});
  const created=calls.find(c=>c.path==='/settings/guards'&&c.method==='POST');assert.deepEqual(created.body,{full_name:'Synthetic New Guard',username:'synthetic.new',phone:'+000000000',password:'Synthetic-Only-Pass!42',site_id:null,assignment_status:'trial'});assert.equal(created.authorization,'Bearer SYNTHETIC-NOT-A-CREDENTIAL');
  await click('+ New Guard');await page.keyboard.press('Escape');assert.ok(await page.$('.guard-credentials-panel'),'Creation dialog dismissal must not clear one-time credentials');
  await page.evaluate(()=>{
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.syntheticClipboard=text;}}});
    const original=URL.createObjectURL.bind(URL);window.syntheticDownloads=[];
    URL.createObjectURL=blob=>{window.syntheticDownloads.push(blob);return original(blob);};
  });
  await click('Copy credentials');assert.equal(await page.evaluate(()=>window.syntheticClipboard),'Username: synthetic.new\nTemporary password: Synthetic-Only-Pass!42');
  await click('Download credentials');const downloaded=await page.evaluate(()=>window.syntheticDownloads.at(-1).text());
  assert.ok(downloaded.includes('Username: synthetic.new')&&downloaded.includes('Temporary password: Synthetic-Only-Pass!42'));

  await page.click('.settings-guards-list .settings-item');await page.waitForSelector('dialog.settings-guard-profile[open]');assert.equal(await page.$('.settings-guards-list button'),null,'Activation moved out of list');
  await click('Deactivate');await page.waitForFunction(()=>document.querySelector('dialog.settings-guard-profile').textContent.includes('Activate'));assert.equal(guardActive,false);
  failToggle=true;await click('Activate');await new Promise(r=>setTimeout(r,100));assert.ok(dialogs.includes('Synthetic permission failure'));assert.equal(guardActive,false);
  await page.keyboard.press('Escape');
  const oldPolls=calls.filter(c=>c.path==='/system/status/tenant').length;await page.waitForFunction(()=>true);await new Promise(r=>setTimeout(r,5200));assert.ok(calls.filter(c=>c.path==='/system/status/tenant').length>oldPolls,'Polling remains active');
  assert.ok(!calls.slice(count).some(c=>/alerts\/test|incident-questionnaire.*(publish|draft)|archive|restore/.test(c.path)),'UI-only interactions must not dispatch alerts or mutate questionnaires/sites');
  // Restore the actual backdrop event types and preserve inner-content interaction.
  for(const [trigger,modal,event] of [
    ['View Issued Preview Access (1)','.temporary-access-modal','click'],
    ['Open History','.test-alert-history-modal','mousedown'],
  ]){
    if(trigger.startsWith('View Issued'))await click('View Issued Preview Access (1)');
    else await click(trigger);
    await page.waitForSelector(modal);
    await page.click(modal+' h3');assert.ok(await page.$(modal),'Inner clicks must not dismiss');
    await page.mouse.click(2,2);await page.waitForSelector(modal,{hidden:true});
    assert.ok(!await page.$('.modal-overlay[aria-modal="true"]'),`Backdrop ${event} dismisses only its modal`);record(`Backdrop ${event}: ${modal}, inner interaction preserved`);
  }
  // Use the application's own scope boundary: the harness supplies no React key.
  const active='.modal-overlay[aria-modal="true"]';
  const assertFocus=async()=>{
    for(let n=0;n<24;n++){await page.keyboard.press('Tab');assert.ok(await page.evaluate(()=>document.querySelector('.modal-overlay[aria-modal="true"]').contains(document.activeElement)),'Only the top modal owns focus');}
    for(let n=0;n<4;n++){await page.keyboard.down('Shift');await page.keyboard.press('Tab');await page.keyboard.up('Shift');assert.ok(await page.evaluate(()=>document.querySelector('.modal-overlay[aria-modal="true"]').contains(document.activeElement)));}
  };
  await page.click('.users-list .settings-item');await page.waitForSelector(active);
  await click('Reset Password');await page.waitForSelector('.reset-password-modal');
  assert.equal(await page.$$eval('.modal-overlay[inert]',e=>e.length),1,'Covered User Details is inert');
  await assertFocus();await click('Cancel');
  assert.equal(await page.evaluate(()=>document.activeElement.textContent.trim()),'Reset Password','Confirmation returns focus to Details reset button');
  await click('Reset Password');delayReset=true;failReset=true;releaseReset=undefined;await click('Reset Password');await until(()=>releaseReset);
  await page.waitForFunction(()=>[...document.querySelectorAll('.reset-password-modal button')].some(b=>b.textContent==='Resetting...'&&b.disabled));
  assert.ok(await page.$$eval('.reset-password-modal button',e=>e.every(b=>b.disabled)),'Reset loading close and submit controls stay disabled');
  releaseReset();await page.waitForFunction(()=>[...document.querySelectorAll('.reset-password-modal button')].some(b=>b.textContent==='Reset Password'&&!b.disabled));
  assert.ok(dialogs.includes('Synthetic reset denied'));assert.equal(await page.$('.temporary-password-box'),null);
  failReset=false;delayReset=false;await click('Reset Password');await page.waitForSelector('.temporary-password-box');
  await assertFocus();await click('Copy Password');assert.equal(await page.evaluate(()=>window.syntheticClipboard),'SYNTHETIC-RESET-TENANT-1');
  await click('Close');await page.waitForSelector('.temporary-password-box',{hidden:true});
  assert.equal(await page.evaluate(()=>document.activeElement.textContent.trim()),'Reset Password','Temporary Password returns focus to Details');
  await page.click(active+' .modal-close');await page.waitForSelector('.modal-overlay',{hidden:true});
  assert.ok(await page.evaluate(()=>document.activeElement.matches('.users-list .settings-item')),'Details returns focus to original list row');record('User Details → Reset → Temporary Password: loading, denied/success response, Copy/Close, top-only focus, sequential restoration');
  await click('+ New User');await page.waitForSelector('.new-user-modal');
  await input('.new-user-modal input:nth-of-type(1)','Tenant One Form');
  const userInputs=await page.$$('.new-user-modal input');await userInputs[1].evaluate(e=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'tenant.one.form');e.dispatchEvent(new Event('input',{bubbles:true}));});
  delayCreate=true;failCreate=true;releaseCreate=undefined;await click('Create User');await until(()=>releaseCreate);
  await page.waitForFunction(()=>[...document.querySelectorAll('.new-user-modal button')].some(b=>b.textContent==='Creating...'&&b.disabled));
  assert.ok(await page.$$eval('.new-user-modal button',e=>e.every(b=>b.disabled)),'Create loading rules preserved');
  releaseCreate();await page.waitForFunction(()=>document.querySelector('.new-user-modal')?.textContent.includes('Synthetic duplicate user'));
  assert.ok(await page.$('.new-user-modal'),'Create failure keeps the form');
  failCreate=false;delayCreate=false;await click('Create User');await page.waitForSelector('.temporary-password-box');
  assert.equal(await page.$eval('.temporary-password-box strong',e=>e.textContent),'SYNTHETIC-CREATED-TENANT-1');
  await assertFocus();await click('Close');await page.waitForSelector('.temporary-password-box',{hidden:true});
  assert.ok(await page.evaluate(()=>document.querySelector('.modal-overlay[aria-modal="true"]').contains(document.activeElement)),'Create result returns focus to new User Details');record('Create User → Temporary Password: loading, conflict/retry, credentials, focus restoration');
  await page.click(active+' .modal-close');
  // Explicit Close remains the only dismissal of the guard one-time credential panel.
  await page.click('.guard-credentials-panel button:last-child');assert.equal(await page.$('.guard-credentials-panel'),null);record('Create Guard → credentials: rejected/retry, stable-scope preservation, Copy/Download/Close');
  await click('+ New Guard');await input('input[name="new_guard_full_name"]','PRIVATE TENANT ONE FORM');
  await page.evaluate(()=>window.syntheticRender(undefined,true,2));
  await page.waitForSelector('dialog.settings-ux-dialog[open]',{hidden:true});
  assert.ok(!await page.evaluate(()=>document.body.textContent.includes('SYNTHETIC-CREATED-TENANT-1')||[...document.querySelectorAll('input')].some(e=>e.value==='PRIVATE TENANT ONE FORM')),'Tenant switch clears forms and credentials');record('Tenant switch with open Guard form clears prior form');
  await click('+ New Guard');assert.equal(await page.$eval('input[name="new_guard_full_name"]',e=>e.value),'');await page.keyboard.press('Escape');
  await page.evaluate(()=>window.syntheticRender(undefined,true,1));
  await page.waitForSelector('.users-list .settings-item');
  await click('+ New User');await input('.new-user-modal input','LATE TENANT ONE FORM');await input('.new-user-modal .user-details-section:first-child label:nth-of-type(2) input','late.tenant.one');
  delayCreate=true;releaseCreate=undefined;const completedCreates=responses.filter(r=>r.path==='/admin/users'&&r.method==='POST').length;await click('Create User');await until(()=>releaseCreate);await page.waitForFunction(()=>document.querySelector('.new-user-modal')?.textContent.includes('Creating...'));
  await page.evaluate(()=>window.syntheticRender(undefined,true,2));releaseCreate();delayCreate=false;
  await until(()=>responses.filter(r=>r.path==='/admin/users'&&r.method==='POST').length>completedCreates);await new Promise(r=>setTimeout(r,100));assert.equal(await page.$('.temporary-password-box'),null);
  assert.ok(!await page.evaluate(()=>document.body.textContent.includes('Created Tenant One User')||document.body.textContent.includes('SYNTHETIC-CREATED-TENANT-1')),'Late response cannot populate next tenant');record('Late tenant-one credential response is delivered and cannot populate tenant two');
  await page.evaluate(()=>window.syntheticRender(undefined,true,1));await page.waitForSelector('.users-list .settings-item');
  await click('+ New User');await input('.new-user-modal input','PERMISSION REVOKED FORM');
  await page.evaluate(()=>window.syntheticRender(['sites.view','guards.view','users.view'],false));
  await page.waitForSelector('.modal-overlay',{hidden:true});assert.ok(!await page.evaluate(()=>[...document.querySelectorAll('input')].some(e=>e.value==='PERMISSION REVOKED FORM')));
  await page.evaluate(()=>window.syntheticRender(undefined,true,1));await click('+ New User');assert.equal(await page.$eval('.new-user-modal input',e=>e.value),'');await click('Cancel');
  // Completed credential screens must also disappear on tenant/permission transitions.
  await page.waitForSelector('.users-list .settings-item');await page.click('.users-list .settings-item');await page.waitForSelector(active);
  await click('Reset Password');await click('Reset Password');await page.waitForSelector('.temporary-password-box');
  await page.evaluate(()=>window.syntheticRender(undefined,true,2));await page.waitForSelector('.temporary-password-box',{hidden:true});
  assert.ok(!await page.evaluate(()=>document.body.textContent.includes('SYNTHETIC-RESET-TENANT-1')));
  await page.evaluate(()=>window.syntheticRender(undefined,true,1));await click('+ New Guard');await input('input[name="new_guard_full_name"]','Guard Tenant One');await input('input[name="new_guard_username"]','guard.tenant.one');await input('input[name="new_guard_temporary_password"]','Synthetic-Only-Pass!42');await page.select('dialog[open] select','trial');await click('Add Guard');await page.waitForSelector('.guard-credentials-panel');
  await page.evaluate(()=>window.syntheticRender(undefined,true,2));await page.waitForSelector('.guard-credentials-panel',{hidden:true});
  await page.evaluate(()=>window.syntheticRender(undefined,true,1));await page.waitForSelector('.users-list .settings-item');await page.click('.users-list .settings-item');await page.waitForSelector(active);await click('Reset Password');await click('Reset Password');await page.waitForSelector('.temporary-password-box');
  await page.evaluate(()=>window.syntheticRender(['users.view'],false));await page.waitForSelector('.temporary-password-box',{hidden:true});
  assert.ok(!await page.evaluate(()=>document.body.textContent.includes('SYNTHETIC-RESET-TENANT-1')),'Permission changes remove existing credentials');record('Open User credentials, Guard credentials and forms invalidated by tenant/permission changes');

  await page.evaluate(()=>window.syntheticRender(undefined,true,1));
  // Test every real status in both views, through the unchanged live polling path.
  const palette={operational:'rgb(74, 222, 128)',degraded:'rgb(251, 191, 36)',offline:'rgb(248, 113, 113)',unknown:'rgb(148, 163, 184)',not_configured:'rgb(203, 213, 225)'};
  for(const [value,color] of Object.entries(palette)){
    services.web_app.status=value;
    await page.waitForFunction(value=>document.querySelector('.settings-integration-summary .settings-service-status')?.textContent===value,{},value);
    assert.equal(await page.$eval('.settings-integration-summary .settings-service-status',e=>getComputedStyle(e).color),color);
    await click('View Details');await page.waitForSelector('dialog[open] .settings-service-status');
    assert.equal(await page.$eval('dialog[open] .settings-service-status',e=>e.textContent),value);
    assert.equal(await page.$eval('dialog[open] .settings-service-status',e=>getComputedStyle(e).color),color);record(`Backend ${value}: matching summary/detail text and color`);
    await page.keyboard.press('Escape');
  }
  await page.evaluate(()=>window.syntheticRender(['sites.view','guards.view','users.view','roles.view','system_status.tenant'],false));await page.waitForFunction(()=>!document.body.textContent.includes('+ New Guard'));assert.equal(await page.$('.role-management-row:not([disabled])'),null);assert.ok(!await page.evaluate(()=>document.body.textContent.includes('+ New User')));
  await page.evaluate(()=>window.syntheticRender(['sites.view','guards.view'],false));
  await page.waitForFunction(()=>!document.body.textContent.includes('Users Management'));
  assert.ok(await page.evaluate(()=>{const cards=[...document.querySelectorAll('.settings-refined > .settings-card')];return cards.length===2&&Math.abs(cards[0].getBoundingClientRect().top-cards[1].getBoundingClientRect().top)<2;}),'Missing permission cards leave no placeholder');
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);record('RBAC-hidden controls and responsive layout retained; no external requests or uncaught page errors');
  const result={checks,recordCount:40,viewportWidths:[1440,1024,768,390,320],externalRequests:external.length,pageErrors:errors.length};console.log('AEGIS_SETTINGS_ACCEPTANCE '+JSON.stringify(result));if(process.env.AEGIS_SETTINGS_RESULT)await writeFile(process.env.AEGIS_SETTINGS_RESULT,JSON.stringify(result,null,2));
 }finally{await browser?.close();await server.close();await rm(cacheDir,{recursive:true,force:true});}
});
