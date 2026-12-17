import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import {fileURLToPath}from'node:url';import {createRequire}from'node:module';
import {createServer}from'vite';import os from 'node:os';
const require=createRequire(import.meta.url),puppeteer=require(process.env.AEGIS_PUPPETEER_MODULE||'puppeteer');
const root=fileURLToPath(new URL('..',import.meta.url)),output=process.env.AEGIS_QUESTIONNAIRE_SCREENSHOTS;
const until=async fn=>{const deadline=Date.now()+5000;while(!fn()){if(Date.now()>deadline)throw Error('SYNTHETIC_REQUEST_DEADLINE');await new Promise(r=>setTimeout(r,10));}};
const rows=Array.from({length:3},(_,i)=>({question_key:'q'+i,position:i+1,question_text:['Τι συνέβη στο σημείο;','Ποιες ενέργειες έγιναν;','Πρόσθετες παρατηρήσεις'][i],answer:i===0?'First line\nSecond line — synthetic answer.':'SYNTHETIC_ANSWER_'.repeat(65),provenance:i===0?'PLATFORM_DEFAULT':'COMPANY_CUSTOM',submitted:true,omitted:false}));
test('actual Chromium Dashboard answer section: blue cards, load/error/empty/omitted states, context isolation and safe wrapping',{timeout:90000},async()=>{
 const entry=`import React,{useState}from'react';import{createRoot}from'react-dom/client';
 import '/src/index.css';import '/src/App.css';import LiveIncidents from '/src/pages/LiveIncidents.jsx';import {nyraScope} from '/src/components/nyra/nyraLive.js';
 const record={id:'9001',reference:'SYN-9001',status:'in_progress',site_id:1,site_name:'Synthetic Site',guard_name:'Synthetic Guard'};
 function Harness(){
   const [company,setCompany]=useState(1);
   const session={session_token:'SYNTHETIC-'+company,user:{id:1,effective_company_id:company,username:'synthetic'}};
   localStorage.setItem('aegis-current-user',JSON.stringify(session));
   const scope=nyraScope(session,true);
   window.syntheticContext=setCompany;
   const page={items:[record],focus:record,timezone:'Europe/Athens',sites:[],total:1,previous:null,next:null};
   return <main><LiveIncidents key={scope} scope={scope} session={session} company="Synthetic"
     draftStore={{entries:{}}} canResolve canExport onDenied={()=>{}} onQuery={()=>{}} refresh={()=>{}}
     query={{view:'in_progress',search:'',site:'',date:'',offset:0,focus:'9001',direct:false}}
     attention={{freshness:'current',counts:{active:0,inProgress:1,total:1}}} feed={{data:page,freshness:'current'}} /></main>;
 }
 createRoot(document.getElementById('root')).render(<Harness/>);`;
 const cacheDir=fs.mkdtempSync(path.join(os.tmpdir(),'aegis-answer-view-vite-'));
 const server=await createServer({root,cacheDir,define:{'import.meta.env.VITE_API_BASE_URL':JSON.stringify('http://synthetic-api.invalid')},server:{host:'127.0.0.1',port:0},plugins:[{name:'answer-view-harness',resolveId(id){if(id==='/__answers.jsx')return id;},load(id){if(id==='/__answers.jsx')return entry;},configureServer(s){s.middlewares.use('/__answers',async(_req,res,next)=>{if(_req.url!=='/'&&_req.url!=='')return next();res.setHeader('Content-Type','text/html');res.end(await s.transformIndexHtml('/__answers','<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#101010;color:#eee;font-family:Arial,sans-serif}#root{padding:10px}</style><div id="root"></div><script type="module" src="/__answers.jsx"></script>'));});}}]});
 let browser;const external=[],errors=[],requests=[];let mode='ok',dataRows=rows,hold=false,release;
 try{
  await server.listen();const origin=`http://127.0.0.1:${server.httpServer.address().port}`;browser=await puppeteer.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||await puppeteer.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});const page=await browser.newPage();await page.setRequestInterception(true);page.on('pageerror',e=>errors.push(e.message));
  page.on('request',async r=>{if(r.url().startsWith(origin)||/^(data:|about:)/.test(r.url()))return r.continue();if(!r.url().startsWith('http://synthetic-api.invalid/')){external.push(r.url());return r.abort();}const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Authorization','Access-Control-Allow-Methods':'GET, OPTIONS'};if(r.method()==='OPTIONS')return r.respond({status:204,headers});assert.equal(r.method(),'GET');requests.push({path:new URL(r.url()).pathname,authorization:r.headers().authorization});if(hold)await new Promise(resolve=>release=resolve);return r.respond({status:mode==='error'?503:200,headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(mode==='error'?{status:'error'}:{status:'ok',responses:dataRows})}).catch(()=>{});});
  await page.goto(origin+'/__answers');await page.waitForSelector('[aria-label="Guard Questionnaire Responses"]');await page.type('textarea[placeholder]','Independent synthetic notes');
  {await page.click('.guard-questionnaire-load');await page.waitForSelector('.guard-questionnaire-response');assert.equal(await page.$eval('.guard-questionnaire-answer',e=>e.textContent),rows[0].answer);assert.equal(await page.$eval('.guard-questionnaire-answer',e=>getComputedStyle(e).whiteSpace),'pre-wrap');}
  if(output)fs.mkdirSync(output,{recursive:true});
  for(const width of [1440,320,360,390,430]){await page.setViewport({width,height:1000});if(output)await page.screenshot({path:path.join(output,`after-dashboard-answers-${width}.png`),fullPage:true});{assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.equal(await page.$$eval('.guard-questionnaire-response',es=>es.length),3);assert.equal(await page.$eval('.guard-questionnaire-response',e=>getComputedStyle(e).backgroundColor),'rgb(16, 33, 57)');}}

  hold=true;await page.click('.guard-questionnaire-load');await page.waitForFunction(()=>document.querySelector('.guard-questionnaire-load')?.disabled);await page.waitForFunction(()=>document.querySelector('.guard-questionnaire-responses [role="status"]')?.textContent.includes('Retrieving'));await until(()=>release);hold=false;release();await page.waitForSelector('.guard-questionnaire-response');
  mode='error';await page.click('.guard-questionnaire-load');await page.waitForSelector('[role="alert"]');assert.equal(await page.$$eval('.guard-questionnaire-response',es=>es.length),0);
  mode='ok';dataRows=[];await page.click('.guard-questionnaire-load');await page.waitForFunction(()=>document.querySelector('.guard-questionnaire-responses [role="status"]')?.textContent.includes('No questionnaire'));
  const attack='<img src="https://canary.invalid/leak" onerror="window.pwned=true">';dataRows=[{...rows[0],answer:'',omitted:true},{...rows[1],submitted:false},{...rows[2],question_text:attack,answer:attack,provenance:attack}];await page.click('.guard-questionnaire-load');await page.waitForSelector('.guard-questionnaire-response');assert.ok(await page.$eval('.guard-questionnaire-responses',e=>e.textContent.includes('Optional omission')&&e.textContent.includes('Not submitted')));assert.equal(await page.$('.guard-questionnaire-response img'),null);assert.equal(await page.evaluate(()=>window.pwned),undefined);
  assert.equal(await page.$eval('textarea[placeholder]',e=>e.value),'Independent synthetic notes');
  hold=true;release=undefined;await page.click('.guard-questionnaire-load');await until(()=>release);await page.evaluate(()=>window.syntheticContext(2));await page.waitForFunction(()=>document.querySelector('.guard-questionnaire-message')?.textContent.includes('Load the recorded'));hold=false;release();await page.waitForFunction(()=>document.querySelector('.guard-questionnaire-load')?.disabled===false);assert.equal(await page.$$eval('.guard-questionnaire-response',es=>es.length),0);
  assert.ok(requests.every(r=>r.path==='/incidents/9001/guard-responses'));assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
  console.log('QUESTIONNAIRE_RESPONSE_UI_ACCEPTANCE '+JSON.stringify({widths:[320,360,390,430,1440],externalRequests:external.length,pageErrors:errors.length,independentNotesPreserved:true,contextIsolation:true}));
 }finally{await browser?.close();await server.close();fs.rmSync(cacheDir,{recursive:true,force:true});}
});
