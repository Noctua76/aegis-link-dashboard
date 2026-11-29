import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'vite';
const require=createRequire(import.meta.url);
const puppeteer=require(process.env.AEGIS_PUPPETEER_MODULE||'puppeteer');
const baseline=process.env.AEGIS_SETTINGS_BASELINE==='1';
const output=process.env.AEGIS_SETTINGS_SCREENSHOTS;
const permissions=['sites.view','sites.manage','guards.view','guards.manage','users.view','users.manage','roles.view','roles.manage','system_status.tenant','alerts.view','alerts.manage','questionnaires.view'];
const records=Array.from({length:40},(_,i)=>({id:i+1,full_name:`Synthetic Person ${String(i+1).padStart(2,'0')}`,username:`synthetic.${i+1}`,active:true,status:'active',password_status:'temporary_pending',site_name:'Synthetic Site',site_id:1,role_name:'Supervisor'}));
const sites=records.map(r=>({id:r.id,name:`Synthetic Site ${r.id}`,site_code:`SYN-${r.id}`,location:'Synthetic location',status:r.id===40?'archived':'active',required_shifts:3}));
const services={web_app:{status:'online'},backend_api:{status:'online',message:'Synthetic backend message'},sms_gateway:{status:'degraded',configured:true,tenant_operation:{last_failure_at:'2026-11-29T10:00:00Z'}},voice_calls:{status:'unknown',configured:false},database:{status:'online',server_time:'2026-11-29T10:00:00Z'}};
const roles=records.map(r=>({id:r.id,code:r.id===1?'system_owner':`synthetic_${r.id}`,name:r.id===1?'System Owner':`Synthetic Role ${r.id}`,is_active:true,user_count:2,permissions:['sites.view']}));

test('Settings synthetic browser acceptance: layout, modals, permissions and unchanged transports', {timeout:120000}, async()=>{
 const entry=`import React from 'react';import{createRoot}from'react-dom/client';import Settings from '/src/pages/Settings.jsx';import '/src/index.css';import '/src/App.css';
 window.syntheticRender=(allowed=${JSON.stringify(permissions)},owner=true)=>{localStorage.setItem('aegis-current-user',JSON.stringify({session_token:'SYNTHETIC-NOT-A-CREDENTIAL',user:{role:owner?'system_owner':'supervisor',company_id:1,permissions:allowed}}));root.render(React.createElement(Settings,{key:JSON.stringify(allowed)+owner,permissions:allowed}));};const root=createRoot(document.getElementById('root'));window.syntheticRender();`;
 const cacheDir=await mkdtemp(join(tmpdir(),'aegis-settings-vite-'));
 const server=await createServer({cacheDir,root:process.env.AEGIS_SETTINGS_SOURCE_ROOT||fileURLToPath(new URL('..',import.meta.url)),define:{'import.meta.env.VITE_API_BASE_URL':JSON.stringify('http://synthetic-api.invalid')},server:{host:'127.0.0.1',port:0},plugins:[{name:'settings-synthetic',resolveId(id){if(id==='/__settings-entry.jsx')return id;},load(id){if(id==='/__settings-entry.jsx')return entry;},configureServer(s){s.middlewares.use('/__settings',async(req,res,next)=>{if(req.url!=='/'&&req.url!=='')return next();res.setHeader('Content-Type','text/html');res.end(await s.transformIndexHtml('/__settings',`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#101010;color:#eee;font-family:Arial,sans-serif}#root{padding:24px;max-width:1440px;margin:auto;box-sizing:border-box}</style></head><body><main id="root"></main><script type="module" src="/__settings-entry.jsx"></script></body></html>`));});}}]});
 let browser;const calls=[],external=[],errors=[],dialogs=[];let origin;let guardActive=true,failToggle=false;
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
   if(url.pathname==='/settings/sites')data.sites=sites;
   else if(url.pathname==='/settings/guards'&&r.method()==='POST'){data={guard:{...records[0],...JSON.parse(r.postData())},temporary_password:'Synthetic-Only-Pass!42',temporary_password_expires_at:'2026-11-30T10:00:00Z'};}
   else if(url.pathname==='/settings/guards')data.guards=records.map(r=>({...r,active:r.id===1?guardActive:r.active}));
   else if(url.pathname.endsWith('/toggle-active')){if(failToggle){status=403;data={message:'Synthetic permission failure'};}else{guardActive=!guardActive;data.guard={...records[0],active:guardActive};}}
   else if(url.pathname==='/admin/users')data.users=records;
   else if(/^\/admin\/users\/\d+$/.test(url.pathname))data.user=records.find(r=>r.id===Number(url.pathname.split('/').at(-1)));
   else if(url.pathname==='/admin/roles')data.roles=roles;
   else if(url.pathname==='/admin/roles/permissions')data.permissions=[];
   else if(url.pathname==='/system/status/tenant')data={services,checked_at:'2026-11-29T10:00:00Z',response_time_ms:42};
   else if(url.pathname==='/admin/temporary-access')data.items=[];
   else if(url.pathname.includes('test-alert-history'))data={tests:[],pagination:{total_pages:1}};
   else if(url.pathname.includes('alert-recipients'))data.recipients=[];
   await r.respond({status,headers,contentType:'application/json',body:JSON.stringify(data)});
  });
  const click=async text=>{
    const handle=await page.evaluateHandle(text=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===text),text);
    const element=handle.asElement();assert.ok(element,`Missing button: ${text}`);await element.click();await handle.dispose();
  };
  const input=async(selector,value)=>page.$eval(selector,(e,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}));},value);
  await page.setViewport({width:1440,height:1000});await page.goto(origin+'/__settings');await page.waitForFunction(()=>document.body.textContent.includes('Synthetic Person 40'),{timeout:10000}).catch(async e=>{throw new Error(JSON.stringify({error:e.message,errors,calls,external,text:(await page.$eval('body',e=>e.innerText)).slice(0,1500)}));});
  if(output){await mkdir(output,{recursive:true});await page.screenshot({path:`${output}/${baseline?'before':'after'}-desktop.png`,fullPage:true});await page.setViewport({width:390,height:844});await page.screenshot({path:`${output}/${baseline?'before':'after'}-mobile.png`,fullPage:true});}
  if(baseline){assert.deepEqual(errors,[]);return;}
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
  await click('+ New Guard');await input('input[name="new_guard_full_name"]','Synthetic New Guard');await input('input[name="new_guard_username"]','synthetic.new');await input('input[name="new_guard_phone"]','+000000000');await input('input[name="new_guard_temporary_password"]','Synthetic-Only-Pass!42');await page.select('dialog[open] select','trial');await click('Add Guard');await page.waitForSelector('.guard-credentials-panel');await page.waitForSelector('dialog.settings-ux-dialog[open]',{hidden:true});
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
  await page.evaluate(()=>window.syntheticRender(['sites.view','guards.view','users.view','roles.view','system_status.tenant'],false));await page.waitForFunction(()=>!document.body.textContent.includes('+ New Guard'));assert.equal(await page.$('.role-management-row:not([disabled])'),null);assert.ok(!await page.evaluate(()=>document.body.textContent.includes('+ New User')));
  await page.evaluate(()=>window.syntheticRender(['sites.view','guards.view'],false));
  await page.waitForFunction(()=>!document.body.textContent.includes('Users Management'));
  assert.ok(await page.evaluate(()=>{const cards=[...document.querySelectorAll('.settings-refined > .settings-card')];return cards.length===2&&Math.abs(cards[0].getBoundingClientRect().top-cards[1].getBoundingClientRect().top)<2;}),'Missing permission cards leave no placeholder');
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
 }finally{await browser?.close();await server.close();await rm(cacheDir,{recursive:true,force:true});}
});
