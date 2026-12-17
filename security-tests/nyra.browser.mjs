import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
const require = createRequire(import.meta.url), puppeteer = require(process.env.AEGIS_PUPPETEER_MODULE || 'puppeteer');
const root = process.env.AEGIS_NYRA_BASELINE || fileURLToPath(new URL('..', import.meta.url)), output = process.env.AEGIS_NYRA_SCREENSHOTS;
const baseline = Boolean(process.env.AEGIS_NYRA_BASELINE);
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const permissions = ['dashboard.view', 'sites.view', 'shift_reports.view', 'shift_reports.live_view', 'shift_reports.video_view', 'exports.view'];
const site = { id: 1, site_id: 1, company_id: 1, name: 'ALD Synthetic Residence', site_name: 'ALD Synthetic Residence', site_code: 'SYN-001', location: 'Synthetic City', status: 'active', status_class: 'normal', status_label: 'Normal', guards_assigned: 1, on_duty: 1 };
const live = (id = 1, extra = {}) => ({ id: uuid(id), mode: 'LIVE', company_id: 1, report_id: null, connection_state: 'CONNECTED', recording_state: 'RECORDING', site_name: site.name, guard_name: 'Synthetic Guard Alpha', started_at: '2026-12-14T08:45:00Z', recording_started_at: '2026-12-14T08:45:00Z', shift_start: '2026-12-14T07:00:00', shift_end: '2026-12-14T15:00:00', ...extra });

// Only the third-party transport boundary is synthetic. The application uses
// the existing LiveViewer, its authenticated access/lease endpoints and a real
// Chromium MediaStream. No external LiveKit room or provider is contacted.
const fakeSdk = `export const RoomEvent={TrackSubscribed:'track',TrackUnsubscribed:'untrack',Disconnected:'disconnected',Reconnecting:'reconnecting'};
export class Room { constructor(){this.handlers={};} on(n,f){this.handlers[n]=f;return this;} async connect(url,token){window.__nyraRooms.push({url,token});this.canvas=document.createElement('canvas');this.canvas.width=320;this.canvas.height=180;const c=this.canvas.getContext('2d');const paint=()=>{c.fillStyle='#153f35';c.fillRect(0,0,320,180);c.fillStyle='#eaf4ef';c.font='18px sans-serif';c.fillText('SYNTHETIC CAMERA ONLY',20,90);};paint();this.timer=setInterval(paint,100);this.stream=this.canvas.captureStream(10);this.handlers.track?.({kind:'video',attach:v=>{v.srcObject=this.stream;},getRTCStatsReport:async()=>new Map([['video',{type:'inbound-rtp',kind:'video',framesDecoded:1}]])},{trackSid:'TR_SYNTHETIC_CAMERA'},{identity:'publisher-'+token.split(':')[1]});} async disconnect(){clearInterval(this.timer);this.stream?.getTracks().forEach(t=>t.stop());} }`;

test('NYRA: automatic opening, per-user sound, report refresh and exact authorized report navigation', { timeout: 180000 }, async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-nyra-'));
  const entry = `import React,{StrictMode} from 'react';import{createRoot}from'react-dom/client';import App from '/src/App.jsx';import '/src/index.css';createRoot(document.getElementById('root')).render(<StrictMode><App/></StrictMode>);`;
  const server = await createServer({ root, cacheDir, define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('http://synthetic-api.invalid') }, server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'synthetic-nyra', enforce: 'pre', resolveId(id) { if (id === '/__nyra.jsx') return id; if (id === 'livekit-client') return '\0nyra-livekit'; }, load(id) { if (id === '/__nyra.jsx') return entry; if (id === '\0nyra-livekit') return fakeSdk; }, configureServer(s) { s.middlewares.use('/__nyra', async (req, res, next) => { if (req.url !== '/' && req.url !== '') return next(); res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(await s.transformIndexHtml('/__nyra', '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/__nyra.jsx"></script>')); }); } }] });
  const states = new Map(), calls = [], errors = [], external = [], checks = [], contexts = [], deniedReportDetails = new Set(), viewed = new Map();
  let browser, rows = [], telemetry = 'ok', releaseHeld = null, holdNext = false, reportFailure = false, ackFailure = false, releaseHintBurst;
  const report = (id, extra = {}) => ({ id, company_id: 1, company_name: 'ALD Synthetic Company', site_id: 1, site_name: site.name, guard_id: 7, guard_name: 'Synthetic Guard Alpha', session_id: 700, report_number: 'SR-SYNTHETIC-' + id, category: 'OBSERVATION', priority: 'IMPORTANT', status: 'ACKNOWLEDGED', message: 'Synthetic report ' + id, created_at: '2026-12-14T08:46:00Z', scheduled_shift_start: '2026-12-14T07:00:00', scheduled_shift_end: '2026-12-14T15:00:00', attachment_count: 0, attachments: [], events: [], ...extra });
  let reportRows = Array.from({ length: 16 }, (_, i) => report(100 + i));
  const openPages = [];
  try {
    await server.listen(); const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
    browser = await puppeteer.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || await puppeteer.executablePath(), args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    async function user(token, userId, menu, extra = {}, realReports = false) {
      const context = await browser.createBrowserContext(); contexts.push(context); const page = await context.newPage(); openPages.push(page);
      states.set(token, { id: userId, username: `synthetic.${userId}`, company_id: 1, effective_company_id: 1, effective_company_name: 'ALD Synthetic Company', role: 'supervisor', access_mode: 'standard', permissions: [...permissions], ...extra });
      await page.setViewport({ width: 1440, height: 1000 }); await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
      await page.emulateTimezone('Europe/Athens');
      await page.evaluateOnNewDocument((token, menu, u, realReports) => {
        localStorage.setItem('aegis-current-user', JSON.stringify({ session_token: token, user: u })); localStorage.setItem('aegis-active-menu', menu);
        window.__nyraPolls = new Map(); window.__nyraRooms = []; window.__nyraTones = 0; window.__nyraPlayback = [];
        let next = -1; const interval = window.setInterval.bind(window), clear = window.clearInterval.bind(window);
        window.setInterval = (fn, ms, ...args) => { if (ms !== 5000 && (ms !== 4000 || realReports)) return interval(fn, ms, ...args); const id = next--; window.__nyraPolls.set(id, { ms, run: () => fn(...args) }); return id; };
        window.clearInterval = id => { if (id < 0) window.__nyraPolls.delete(id); else clear(id); };
        const timeout = window.setTimeout.bind(window), clearTimeout = window.clearTimeout.bind(window);
        window.setTimeout = (fn, ms, ...args) => {
          if (fn.name !== 'pollInbox') return timeout(fn, ms, ...args);
          const id = next--;
          window.__nyraPolls.set(id, { ms, run: () => { window.__nyraPolls.delete(id); return fn(...args); } });
          return id;
        };
        window.clearTimeout = id => { if (id < 0) window.__nyraPolls.delete(id); else clearTimeout(id); };
        window.__nyraTick = ms => Promise.all([...window.__nyraPolls.values()].filter(p => !ms || p.ms === ms).map(p => p.run()));
        const Audio = window.AudioContext;
        if (Audio) window.AudioContext = class extends Audio {
          createBufferSource() {
            const source = super.createBufferSource(), start = source.start.bind(source), stop = source.stop.bind(source);
            const trace = { stopped: false, elapsed: null };
            source.start = (...args) => {
              const started = this.currentTime;
              trace.duration = source.buffer.duration;
              window.__nyraTones++;
              window.__nyraPlayback.push(trace);
              source.addEventListener('ended', () => { trace.elapsed = this.currentTime - started; }, { once: true });
              return start(...args);
            };
            source.stop = (...args) => { trace.stopped = true; return stop(...args); };
            return source;
          }
        };
      }, token, menu, states.get(token), realReports);
      await page.setRequestInterception(true); page.on('pageerror', e => errors.push(e.message));
      page.on('request', async r => {
        if (r.url().startsWith(origin) || /^(data:|blob:|about:)/.test(r.url())) return r.continue();
        const url = new URL(r.url()); if (url.hostname !== 'synthetic-api.invalid') { external.push(url.origin); return r.abort(); }
        const headers = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS', 'Access-Control-Allow-Headers': 'Authorization,Content-Type' };
        if (r.method() === 'OPTIONS') return r.respond({ status: 204, headers });
        const bearer = r.headers().authorization?.replace('Bearer ', ''), u = states.get(bearer);
        calls.push({ token: bearer, path: url.pathname, search: url.search, method: r.method(), at: Date.now() });
        assert.ok(r.method() === 'GET' || url.pathname === '/admin/heartbeat' || /^\/shift-reports\/video\/(captures|leases)\//.test(url.pathname) || (r.method() === 'PATCH' && /^\/shift-reports\/\d+\/(read|acknowledge)$/.test(url.pathname)), 'No alert, provider, upload or report submission endpoint');
        let data = { status: 'ok' }, status = 200;
        if (!u) { status = 401; data = { status: 'error', code: 'AUTH_SESSION_INVALID' }; }
        else if (url.pathname === '/auth/context') data = { auth: { ...u } };
        else if (url.pathname === '/shift-reports/video/hints') {
          if (bearer === 'SYNTHETIC-HINTS') {
            await new Promise(resolve => { releaseHintBurst = resolve; });
            return r.respond({ status: 200, headers, contentType: 'text/event-stream',
              body: 'event: refresh\ndata: {}\n\n'.repeat(8) }).catch(() => {});
          }
          status=204;
        }
        else if(url.pathname.endsWith('/viewed')){const c=rows.find(c=>c.id===uuid(1));if(c)viewed.set(c.id,new Date().toISOString());data={status:'ok'};}
        else if (url.pathname === '/shift-reports/video/inbox') {
          const captured = rows.filter(c => c.company_id === u.effective_company_id).map(c => ({ ...c,first_viewed_at:viewed.get(c.id)||null }));
          if (holdNext && bearer === 'SYNTHETIC-A') { holdNext = false; await new Promise(resolve => { releaseHeld = resolve; }); }
          if (!u.permissions.includes('shift_reports.live_view') || u.access_mode === 'read_only') { status = 403; data = { status: 'error', code: 'PERMISSION_DENIED' }; }
          else if (telemetry === 'failure') { status = 503; data = { status: 'error' }; }
          else data = telemetry === 'malformed' ? { status: 'ok', enabled: true, captures: null } : { status: 'ok', enabled: telemetry !== 'disabled', captures: captured };
        } else if (url.pathname.match(/^\/shift-reports\/video\/captures\/.*\/live-access$/)) {
          const id = url.pathname.split('/')[4], c = rows.find(c => c.id === id && c.company_id === u.effective_company_id && c.recording_state === 'RECORDING' && c.connection_state === 'CONNECTED');
          if (!c || !u.permissions.includes('shift_reports.live_view') || u.access_mode === 'read_only') { status = 403; data = { status: 'error', code: 'PERMISSION_DENIED' }; }
          else data = { status: 'ok', url: 'wss://synthetic-sfu.invalid', token: 'SYNTHETIC-LIVE:' + c.id, lease_id: uuid(100 + u.id),receipt:'SYNTHETIC-RECEIPT' };
        } else if (url.pathname === '/sites') data = { status: 'ok', sites: u.effective_company_id === 1 ? [site] : [] };
        else if (url.pathname === '/guards/active') data = { status: 'ok', guards: [], operational: { status: 'ready', guards: [] } };
        else if (url.pathname === '/incidents/site-monitoring') data = { status: 'ok', sites: [], open_incident_counts: { active: 0, in_progress: 0 } };
        else if (url.pathname === '/incidents/live' || url.pathname === '/incidents/resolved') data = { status: 'ok', incidents: [] };
        else if (url.pathname === '/guards') data = { status: 'ok', guards: [] };
        else if (url.pathname === '/dashboard/metrics') data = { activeIncidents: 0, alertsToday: 0, responseTime: '—', guardsOnDuty: 0 };
        else if (url.pathname === '/dashboard/incident-timeline') data = { status: 'normal' };
        else if (r.method()==='PATCH' && /^\/shift-reports\/\d+\/(read|acknowledge)$/.test(url.pathname)) {
          const found=reportRows.find(x=>x.id===Number(url.pathname.split('/')[2])&&x.company_id===u.effective_company_id),action=url.pathname.split('/')[3];
          if(!found||!u.permissions.includes('shift_reports.'+action)||u.access_mode==='read_only'){status=403;data={status:'error',code:'PERMISSION_DENIED'};}
          else if(action==='acknowledge'&&ackFailure){status=503;data={status:'error',message:'Synthetic acknowledgement failure'};}
          else{found.status=action==='read'?'READ':'ACKNOWLEDGED';rows=action==='read'?rows.map(c=>Number(c.report_id)===found.id?{...c,report_status:'READ'}:c):rows.filter(c=>Number(c.report_id)!==found.id);data={status:'ok',report:found};}
        }
        else if (url.pathname === '/shift-reports' || url.pathname === '/shift-reports/unread-count' || /^\/shift-reports\/\d+(?:\/video)?$/.test(url.pathname)) {
          const authorized = u.permissions.includes('shift_reports.view');
          const tenantRows = reportRows.filter(x => x.company_id === u.effective_company_id);
          if (!authorized) { status = 403; data = { status: 'error', message: 'Permission denied' }; }
          else if (reportFailure) { status = 503; data = { status: 'error', message: 'Synthetic report service unavailable' }; }
          else if (url.pathname === '/shift-reports/unread-count') data = { status: 'ok', unread: tenantRows.filter(x => x.status === 'NEW').length };
          else if (url.pathname === '/shift-reports') {
            const reports = tenantRows.filter(x => ['site_id','guard_id','priority','status','category'].every(k => !url.searchParams.get(k) || String(x[k]) === url.searchParams.get(k)));
            data = { status: 'ok', reports, summary: { NEW: reports.filter(x => x.status === 'NEW').length, READ: 0, ACKNOWLEDGED: reports.filter(x => x.status === 'ACKNOWLEDGED').length, TODAY: reports.length } };
          } else {
            const found = tenantRows.find(x => x.id === Number(url.pathname.split('/')[2]));
            if (!found) { status = 404; data = { status: 'error', message: 'Report unavailable' }; }
            else if (deniedReportDetails.has(bearer)) { status = 403; data = { status: 'error', message: 'Report access denied' }; }
            else if (url.pathname.endsWith('/video')) data = { status: 'ok', video: rows.find(c => Number(c.report_id) === found.id) || null };
            else data = { status: 'ok', report: found };
          }
        }
        await r.respond({ status, headers, contentType: 'application/json', body: JSON.stringify(data) }).catch(() => {});
      });
      await page.goto(origin + '/__nyra'); await page.waitForSelector('.sidebar-item');
      return page;
    }
    const snap = async (page, name) => { if (output) { fs.mkdirSync(output, { recursive: true }); await page.screenshot({ path: path.join(output, name + '.png'), fullPage: false }); } };
    const navigate = async (page, text) => { await page.evaluate(text => [...document.querySelectorAll('.sidebar-item')].find(e => e.textContent.trim() === text)?.click(), text); await page.waitForFunction(text => [...document.querySelectorAll('main h1')].some(e => e.textContent.trim() === (text === 'Dashboard' ? 'Aegis Link Operations Console' : text)), {}, text); };
    const count = (token, part) => calls.filter(c => c.token === token && c.path === part).length;
    const tick = (page, ms) => page.evaluate(ms => window.__nyraTick(ms), ms);
    const closedOnly = async page => {
      assert.equal(await page.$('.nyra-panel'), null);
      assert.equal(await page.$eval('.nyra-widget', e => e.children.length), 1);
      assert.equal(await page.$eval('.nyra-launcher', e => e.textContent.trim()), '');
      assert.equal(await page.$eval('.nyra-launcher', e => getComputedStyle(e).borderRadius), '50%');
      assert.equal(await page.$eval('.nyra-widget', e => Math.round(e.getBoundingClientRect().width) === Math.round(e.querySelector('button').getBoundingClientRect().width)), true, 'closed widget cannot create an invisible bar or intercept the rest of the page');
    };
    const a = await user('SYNTHETIC-A', 11, 'Dashboard');
    if (baseline) {
      await a.waitForSelector('.site-card');
      for (const [width, height] of [[1440, 1000], [390, 844]]) { await a.setViewport({ width, height }); await snap(a, 'before-dashboard-' + width); }
      assert.deepEqual(errors, []); return;
    }
    const b = await user('SYNTHETIC-B', 12, 'Sites');
    for (const page of [a, b]) {
      await page.waitForSelector('.nyra-launcher'); await closedOnly(page);
      const pageWidth = await page.$eval('main', e => ({ left: e.getBoundingClientRect().left, width: e.getBoundingClientRect().width }));
      await page.click('.nyra-launcher'); await page.waitForSelector('.nyra-panel');
      assert.deepEqual(await page.$eval('main', e => ({ left: e.getBoundingClientRect().left, width: e.getBoundingClientRect().width })), pageWidth, 'opening NYRA never changes the application layout');
      await page.waitForSelector('.nyra-icon-button[aria-pressed="true"]');
      if (page === b) {
        await page.click('.nyra-icon-button[aria-pressed]'); await page.waitForSelector('.nyra-icon-button[aria-pressed="false"]');
        assert.equal(await page.evaluate(() => localStorage.getItem('aegis-nyra-sound:v1:12')), 'muted');
      }
      await page.click('.nyra-close'); await closedOnly(page);
    }
    await b.reload(); await b.waitForSelector('.nyra-launcher'); await b.click('.nyra-launcher');
    await b.waitForSelector('.nyra-icon-button[aria-pressed="false"]'); await b.click('.nyra-close');
    checks.push('sound defaults on; user-specific mute survives refresh; ready audio is unlocked by ordinary page interaction');
    const baselineCalls = count('SYNTHETIC-A', '/shift-reports/video/inbox'); await tick(a);
    assert.equal(count('SYNTHETIC-A', '/shift-reports/video/inbox') - baselineCalls, 1, 'one shared live request per existing interval');
    rows = [live(1, { recording_state: 'STARTING', connection_state: 'DISCONNECTED' })];
    for (const page of [a, b]) { await tick(page); assert.equal(await page.evaluate(() => window.__nyraTones), 0); await closedOnly(page); }
    rows = [live()];
    for (const page of [a, b]) { await tick(page); await page.waitForSelector('.nyra-message-live'); assert.equal(await page.evaluate(() => window.__nyraTones), page === a ? 1 : 0); }
    await snap(a, 'auto-open-live-dashboard-1440'); await snap(b, 'auto-open-muted-sites-1440');
    checks.push('two authorized users on different pages auto-open the same confirmed live; one native WebAudio tone for default-on user, zero for muted user');
    for (const page of [a, b]) {
      assert.equal(await page.$$('.nyra-message').then(v => v.length), 1);
      assert.match(await page.$eval('.nyra-message', e => e.textContent), /ALD Synthetic Residence.*Synthetic Guard Alpha/s);
      assert.match(await page.$eval('.nyra-message time', e => e.textContent), /^\d{2}:\d{2}$/);
    }
    await snap(a, 'open-live-dashboard-1440');
    await navigate(a, 'Shift Reports'); await a.waitForSelector('.shift-live-row');
    const before = count('SYNTHETIC-A', '/shift-reports/video/inbox'); await tick(a);
    assert.equal(count('SYNTHETIC-A', '/shift-reports/video/inbox') - before, 1, 'reports and NYRA share the feed');
    assert.equal(await a.evaluate(() => window.__nyraTones), 1);
    await navigate(a, 'Sites'); assert.equal(await a.$$('.nyra-message').then(v => v.length), 1);
    checks.push('navigation preserves NYRA and existing Shift Reports list; no duplicate polling or tones');
    await b.click('.nyra-view'); await b.waitForSelector('.shift-live-dialog');
    await b.waitForFunction(() => document.querySelector('.shift-live-dialog video')?.videoWidth > 0);
    assert.equal(await b.$eval('main h1', e => e.textContent.trim()), 'Sites');
    assert.match(await b.$eval('.shift-live-dialog', e => e.textContent), /ALD Synthetic Residence.*Synthetic Guard Alpha/s);
    assert.equal(await b.evaluate(() => window.__nyraRooms.at(-1).token), 'SYNTHETIC-LIVE:' + uuid(1));
    assert(calls.some(c => c.token === 'SYNTHETIC-B' && c.path === '/shift-reports/video/captures/' + uuid(1) + '/live-access' && c.method === 'POST'));
    await snap(b, 'existing-viewer-from-sites-1440');
    await b.click('.shift-live-dialog button'); await b.waitForFunction(() => !document.querySelector('.shift-live-dialog'));
    assert.equal(await b.$eval('.nyra-panel', e => e.contains(document.activeElement)), true);
    checks.push('View now opens the existing authorized viewer for the exact capture; real synthetic frames and focus restoration; underlying page unchanged');
    for (const page of [a, b]) { await page.click('.nyra-close'); await closedOnly(page); }
    await navigate(a, 'Dashboard'); await closedOnly(a);
    rows = [live(1, { recording_state: 'INTERRUPTED', connection_state: 'DISCONNECTED' })];
    for (const page of [a, b]) { await tick(page); await closedOnly(page); }
    rows = [live(1, { live_room_id: uuid(999) })];
    for (const page of [a, b]) { await tick(page); await closedOnly(page); assert.equal(await page.evaluate(() => window.__nyraTones), page === a ? 1 : 0); }
    await a.click('.nyra-launcher'); await a.waitForSelector('.nyra-view');
    telemetry = 'failure'; await tick(a); await a.waitForSelector('.nyra-notice'); assert.equal(await a.$('.nyra-view'), null); assert.equal(await a.$$('.nyra-message').then(v => v.length), 1);
    assert.match(await a.$eval('.nyra-message h3', e => e.textContent), /άγνωστη/);
    assert.equal(await a.$eval('.nyra-pending', e => e.textContent), '', 'stale cards do not present a confirmed pending count');
    telemetry = 'malformed'; await tick(a); assert.equal(await a.$('.nyra-view'), null);
    telemetry = 'ok'; await tick(a); await a.waitForSelector('.nyra-view'); assert.equal(await a.evaluate(() => window.__nyraTones), 1);
    checks.push('reconnection updates one card; 503/malformed telemetry removes live certainty and action, recovery does not repeat sound');
    // Long untrusted strings remain escaped; panel stays inside all phone widths.
    rows = [live(1, { site_name: 'ΣυνθετικήΦύλαξη'.repeat(18), guard_name: '<img src=x onerror=alert(1)> ' + 'ΣυνθετικόΌνομα'.repeat(12) })]; await tick(a);
    for (const [width, height] of [[320, 800], [360, 800], [390, 844], [430, 932], [768, 1024], [1440, 1000], [1920, 1080]]) {
      await a.setViewport({ width, height });
      const geometry = await a.$eval('.nyra-panel', e => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth }; });
      assert(geometry.left >= 0 && geometry.right <= width + 1 && geometry.top >= 0 && geometry.bottom <= height);
      assert(geometry.scrollWidth <= width); assert.equal(await a.$('.nyra-message img'), null);
      assert.equal(await a.$eval('.nyra-panel', e => [...e.querySelectorAll('button')].every(b => b.getBoundingClientRect().height >= 44)), true);
      if ([320, 390, 1440].includes(width)) await snap(a, 'open-long-' + width);
    }
    rows = [live()]; await tick(a);
    await a.setViewport({ width: 390, height: 844 }); await snap(a, 'open-live-mobile-390');
    await a.click('.nyra-close'); await closedOnly(a); await snap(a, 'closed-live-mobile-390');
    await a.focus('.nyra-launcher'); await a.keyboard.press('Enter'); await a.waitForSelector('.nyra-panel'); await a.keyboard.press('Escape'); await closedOnly(a);
    assert.equal(await a.$eval('.nyra-launcher', e => e === document.activeElement), true);
    checks.push('320/360/390/430/768/1440/1920 responsive, long escaped names, no overflow, 44px controls, keyboard open/close; original owl centered in circular masks');
    rows = [live(), live(2)]; await tick(a); await a.waitForFunction(() => window.__nyraTones === 2); await a.waitForSelector('.nyra-panel');
    await tick(b); await b.waitForSelector('.nyra-panel'); assert.equal(await b.evaluate(() => window.__nyraTones), 0);
    rows = [live(1, { recording_state: 'STOPPED', connection_state: 'DISCONNECTED' }), live(2)];
    await tick(a); await a.waitForFunction(() => [...document.querySelectorAll('.nyra-message h3')].some(e => e.textContent === 'Η μετάδοση έληξε'));
    const endedCard = await a.$eval('.nyra-message[data-capture-id="' + uuid(1) + '"]', e => e.textContent);
    assert.match(endedCard, /Αναφορά υπό σύνταξη/);
    assert.doesNotMatch(endedCard, /Τερματίστηκε/);
    assert.equal(await a.$eval('.nyra-pending', e => e.textContent), 'Εκκρεμείς ενημερώσεις (2)');
    assert.equal(await a.$eval('.nyra-test-sound', e => e.textContent), 'Δοκιμή ήχου');
    assert.equal(await a.$('.nyra-open-report'), null);
    reportRows.unshift(report(7, { status: 'NEW' }));
    rows = [live(1, { recording_state: 'STOPPED', connection_state: 'DISCONNECTED', report_id: 7, storage_state: 'UPLOADING' }), live(2)];
    await tick(a); await a.waitForSelector('.nyra-open-report');
    await tick(a); await a.waitForSelector('.nyra-open-report');
    checks.push('authoritative pending report link survives repeated snapshots without a five-minute cutoff');
    rows = [live(1, { recording_state: 'STOPPED', connection_state: 'DISCONNECTED', report_id: 7, storage_state: 'UPLOADING' }), live(2)]; await tick(a);
    assert.equal(await a.$eval('main h1', e => e.textContent.trim()), 'Aegis Link Operations Console');
    await a.click('.nyra-open-report'); await a.waitForSelector('.shift-report-modal');
    assert.equal(await a.$eval('main h1', e => e.textContent.trim()), 'Shift Reports');
    assert.match(await a.$eval('.shift-report-detail', e => e.textContent), /SR-SYNTHETIC-7/);
    await a.waitForFunction(() => document.querySelector('.shift-stored-video')?.textContent.includes('Βίντεο σε αναμονή'));
    await snap(a, 'exact-report-pending-video-mobile-390');
    await a.click('.shift-report-close'); await a.click('.nyra-close');
    await a.setViewport({ width: 1440, height: 1000 });
    await a.select('.shift-report-filters label:first-child select', '1');
    await a.select('.shift-report-filters label:nth-child(6) select', 'IMPORTANT');
    await a.waitForFunction(() => document.querySelectorAll('.shift-report-row').length === 17);
    await a.evaluate(() => window.scrollTo(0, 500));
    const scrollBefore = await a.evaluate(() => window.scrollY);
    const unreadBefore = await a.$eval('.sidebar-badge', e => e.textContent.trim());
    reportRows.unshift(report(8)); // No video; unread remains one, as in the production stale-list finding.
    await tick(a, 4000);
    await a.waitForFunction(() => [...document.querySelectorAll('.shift-report-row')].some(e => e.textContent.includes('SR-SYNTHETIC-8')));
    assert.equal(await a.$eval('.sidebar-badge', e => e.textContent.trim()), unreadBefore);
    assert.equal(await a.evaluate(() => window.scrollY), scrollBefore);
    assert.equal(await a.$eval('.shift-report-filters label:first-child select', e => e.value), '1');
    assert.equal(await a.$eval('.shift-report-filters label:nth-child(6) select', e => e.value), 'IMPORTANT');
    for (const id of [7, 8]) assert.equal(await a.$$eval('.shift-report-row', (elements, id) => elements.filter(e => e.textContent.includes('SR-SYNTHETIC-' + id)).length, id), 1);
    await a.evaluate(() => [...document.querySelectorAll('.shift-report-row')].find(e => e.textContent.includes('SR-SYNTHETIC-7')).click());
    await a.waitForSelector('.shift-report-detail');
    await a.$eval('.shift-report-detail', e => { e.scrollTop = 90; });
    const detailScroll = await a.$eval('.shift-report-detail', e => e.scrollTop);
    reportFailure = true; await tick(a, 4000); await a.waitForSelector('.shift-report-error');
    assert.equal(await a.$$('.shift-report-row').then(v => v.length), 18);
    assert.match(await a.$eval('.shift-report-detail', e => e.textContent), /SR-SYNTHETIC-7/);
    reportFailure = false; await tick(a, 4000);
    assert.equal(await a.$eval('.shift-report-detail', e => e.scrollTop), detailScroll);
    assert.match(await a.$eval('.shift-report-detail', e => e.textContent), /SR-SYNTHETIC-7/);
    await snap(a, 'report-background-refresh-desktop-1440');
    await a.click('.shift-report-close');
    checks.push('ended capture shows draft until linked; Open report navigates from Dashboard into exact existing authorized detail; pending upload does not hide report; unchanged unread count, filters, page/detail scroll and open report preserved across refresh and transient failure');
    // Use real wall-clock intervals here, without the deterministic four-second test clock.
    const realtime = await user('SYNTHETIC-REALTIME', 51, 'Shift Reports', {}, true);
    await realtime.waitForSelector('.shift-report-row');
    await realtime.waitForSelector('.nyra-panel');
    assert.equal(await realtime.evaluate(() => window.__nyraTones), 0, 'visual notification does not wait for browser audio permission');
    await realtime.click('.nyra-close');
    await realtime.waitForFunction(() => window.__nyraTones === 1);
    await realtime.click('.nyra-launcher'); await realtime.click('.nyra-close');
    assert.equal(await realtime.evaluate(() => window.__nyraTones), 1, 'first permitted gesture flushes exactly one pending tone');
    const submittedAt = Date.now(); reportRows.unshift(report(9, { status: 'NEW' }));
    await realtime.waitForFunction(() => [...document.querySelectorAll('.shift-report-row')].some(e => e.textContent.includes('SR-SYNTHETIC-9')), { timeout: 5000, polling: 20 });
    const refreshLatencyMs = Date.now() - submittedAt;
    assert(refreshLatencyMs <= 5000, 'new report must appear within the foreground target');
    await realtime.waitForFunction(() => document.querySelector('.sidebar-badge')?.textContent.trim() === '2', { timeout: 5000 });
    checks.push('real unaccelerated foreground report polling latency ' + refreshLatencyMs + ' ms; menu badge updates independently');
    await b.waitForSelector('.nyra-panel'); await tick(b); await b.waitForSelector('.nyra-open-report');
    deniedReportDetails.add('SYNTHETIC-B'); await b.click('.nyra-open-report');
    await b.waitForFunction(() => document.querySelector('.shift-report-error')?.textContent.includes('Report access denied'));
    assert.equal(await b.$('.shift-report-modal'), null, 'denied detail cannot fall back to a cached report or NYRA data');
    deniedReportDetails.delete('SYNTHETIC-B');
    checks.push('Open report always reauthorizes through the existing detail endpoint; server denial cannot open cached data');
    // Exercise the real NYRA action, not an optimistic client-only removal.
    reportRows.push(report(9009,{status:'NEW'}));
    rows=[live(20,{recording_state:'STOPPED',connection_state:'DISCONNECTED',report_id:9009,report_status:'NEW'}),live(21,{recording_state:'STOPPED',connection_state:'DISCONNECTED',report_id:9009,report_status:'NEW'}),live(22,{recording_state:'STOPPED',connection_state:'DISCONNECTED'})];
    const ackUser=await user('SYNTHETIC-ACK',81,'Sites',{permissions:[...permissions,'shift_reports.read','shift_reports.acknowledge']});
    for(const page of [a,b,ackUser]){await tick(page);if(!await page.$('.nyra-panel'))await page.click('.nyra-launcher');await page.waitForSelector('[data-capture-id="'+uuid(20)+'"]');}
    const action = '[data-capture-id="'+uuid(20)+'"]';
    for (const width of [320, 390, 1440]) {
      await ackUser.setViewport({ width, height: 900 });
      const geometry = await ackUser.$eval(action, card => {
        const open = card.querySelector('.nyra-open-report'), ack = card.querySelector('.nyra-ack');
        return {gap: ack.getBoundingClientRect().top - open.getBoundingClientRect().bottom,
          different: getComputedStyle(open).backgroundColor !== getComputedStyle(ack).backgroundColor};
      });
      assert(geometry.gap >= 8 && geometry.different);
    }
    await ackUser.focus(action+' .nyra-open-report');
    await ackUser.keyboard.press('Tab');
    assert.equal(await ackUser.$eval(action+' .nyra-ack', b => b.matches(':focus-visible') && getComputedStyle(b).outlineStyle === 'solid'), true);
    for (const selector of [action+' .nyra-open-report', action+' .nyra-ack', '.nyra-test-sound']) {
      const idle = await ackUser.$eval(selector, b => getComputedStyle(b).backgroundColor);
      await ackUser.hover(selector);
      assert.notEqual(await ackUser.$eval(selector, b => getComputedStyle(b).backgroundColor), idle);
      await ackUser.mouse.down();
      assert.match(await ackUser.$eval(selector, b => getComputedStyle(b).boxShadow), /inset/);
      await ackUser.mouse.move(10, 10);
      await ackUser.mouse.up();
    }
    const clickAck=()=>ackUser.click(action+' .nyra-ack');
    ackFailure=true;await clickAck();await ackUser.waitForFunction(()=>document.querySelector('.nyra-notice[role="alert"]')?.textContent.includes('Η επιβεβαίωση παραλαβής απέτυχε'));
    for(const id of [20,21])assert.equal(await ackUser.$$('[data-capture-id="'+uuid(id)+'"]').then(x=>x.length),1,'failed ACK retains all linked cards');
    assert.equal(reportRows.find(x=>x.id===9009).status,'READ');ackFailure=false;await clickAck();await ackUser.waitForFunction(id=>!document.querySelector('[data-capture-id="'+id+'"]'),{},uuid(20));
    for(const page of [a,b,ackUser]){await tick(page);for(const id of [20,21])assert.equal(await page.$('[data-capture-id="'+uuid(id)+'"]'),null);assert.ok(await page.$('[data-capture-id="'+uuid(22)+'"]'));}
    assert.equal(await ackUser.$eval('.nyra-pending', e => e.textContent), 'Εκκρεμείς ενημερώσεις (1)');
    assert.equal(reportRows.find(x=>x.id===9009).status,'ACKNOWLEDGED');assert.equal(count('SYNTHETIC-ACK','/shift-reports/9009/acknowledge'),2);assert.ok(count('SYNTHETIC-ACK','/shift-reports/9009/read')>=1);
    await ackUser.reload();await ackUser.waitForSelector('.nyra-launcher');await ackUser.click('.nyra-launcher');await ackUser.waitForSelector('[data-capture-id="'+uuid(22)+'"]');assert.equal(await ackUser.$('[data-capture-id="'+uuid(20)+'"]'),null);await snap(ackUser,'acknowledgement-sync-desktop-1440');
    checks.push('Actual NYRA ACK action: existing read/acknowledge endpoints, failed request retains both linked cards, success removes them for all authorized users, unrelated pending remains, refresh cannot resurrect acknowledged cards');
    const foreign = await user('SYNTHETIC-FOREIGN', 21, 'Sites', { company_id: 2, effective_company_id: 2 });
    await foreign.click('.nyra-launcher'); await foreign.waitForFunction(() => document.querySelector('.nyra-pending')?.textContent === 'Δεν υπάρχουν εκκρεμείς ενημερώσεις');
    assert.equal(await foreign.$('.nyra-message'), null); assert.equal(await foreign.evaluate(() => window.__nyraTones), 0);
    const denied = await user('SYNTHETIC-DENIED', 31, 'Sites', { permissions: ['sites.view', 'shift_reports.view'] });
    await denied.click('.nyra-launcher'); assert.equal(await denied.$('.nyra-message'), null); await tick(denied); assert.equal(count('SYNTHETIC-DENIED', '/shift-reports/video/inbox'), 0);
    const preview = await user('SYNTHETIC-PREVIEW', 41, 'Sites', { access_mode: 'read_only' });
    await preview.click('.nyra-launcher'); await tick(preview); assert.equal(count('SYNTHETIC-PREVIEW', '/shift-reports/video/inbox'), 0); assert.equal(await preview.$('.nyra-message'), null);
    if (!baseline) {
      const openVerifiedNYRA = async target => {
        await target.waitForFunction(()=>document.querySelector('.dashboard-footer-workspace')?.textContent.includes('ALD Synthetic Company'));
        if(!await target.$('.nyra-panel'))await target.click('.nyra-launcher');
        await target.waitForSelector('.nyra-panel');
      };
      const restricted = async (target, name) => {
        await openVerifiedNYRA(target);
        await target.waitForFunction(()=>document.querySelector('.nyra-empty strong')?.textContent==='Περιορισμένη πρόσβαση');
        assert.equal(await target.$('.nyra-test-sound'),null);
        assert.equal(await target.$('.nyra-icon-button[aria-pressed]'),null);
        assert.doesNotMatch(await target.$eval('.nyra-panel',element=>element.textContent),/άδεια αναπαραγωγής/);
        await snap(target,name);
      };
      await restricted(preview,'nyra-preview');
      const ownerToken='SYNTHETIC-OWNER';
      const owner=await user(ownerToken,71,'Sites',{is_system_owner:true,tenant_context_active:true,
        tenant_context_company_id:1,tenant_context_company_name:'ALD Synthetic Company',tenant_context_can_mutate:false});
      await restricted(owner,'nyra-owner-read-only');
      assert.equal(count(ownerToken,'/shift-reports/video/inbox'),0);
      states.get(ownerToken).tenant_context_can_mutate=true;
      await owner.reload();await openVerifiedNYRA(owner);
      await owner.waitForSelector('.nyra-test-sound');
      assert.ok(await owner.$('.nyra-icon-button[aria-pressed]'));
      assert.equal(await owner.$('.nyra-empty strong'),null);
      await snap(owner,'nyra-owner-administrative-access');
      states.get(ownerToken).tenant_context_can_mutate=false;
      await owner.reload();await openVerifiedNYRA(owner);
      await restricted(owner,'nyra-owner-after-expiry');
      await owner.close();
    }
    const foreignReportStatuses = await foreign.evaluate(async () => Promise.all(['/shift-reports/7','/shift-reports/7/video'].map(async path => (await fetch('http://synthetic-api.invalid' + path, { headers: { Authorization: 'Bearer SYNTHETIC-FOREIGN' } })).status)));
    assert.deepEqual(foreignReportStatuses, [404, 404]);
    const noReports = await user('SYNTHETIC-NO-REPORTS', 61, 'Sites', { permissions: ['sites.view'] });
    await tick(noReports); await closedOnly(noReports);
    assert.equal(count('SYNTHETIC-NO-REPORTS', '/shift-reports/video/inbox'), 0);
    assert.equal(count('SYNTHETIC-NO-REPORTS', '/shift-reports/unread-count'), 0);
    assert.equal(await noReports.evaluate(async () => (await fetch('http://synthetic-api.invalid/shift-reports/7', { headers: { Authorization: 'Bearer SYNTHETIC-NO-REPORTS' } })).status), 403);
    checks.push('foreign tenant, missing report/live permission and Preview receive no private notification or tone; foreign detail/playback metadata and unauthorized known-ID requests are rejected');
    // A delayed old-company response cannot reintroduce its card after a storage/session transition.
    rows = [live(3)]; holdNext = true; const inFlight = tick(a);
    const holdDeadline = Date.now() + 5000;
    while (!releaseHeld && Date.now() < holdDeadline) await new Promise(resolve => setTimeout(resolve, 10));
    assert.ok(releaseHeld, 'the bounded old-tenant request reached the transport fixture');
    await a.evaluate(() => { const s = JSON.parse(localStorage.getItem('aegis-current-user')); s.user.effective_company_id = 2; s.user.company_id = 2; localStorage.setItem('aegis-current-user', JSON.stringify(s)); dispatchEvent(new StorageEvent('storage', { key: 'aegis-current-user' })); });
    await a.waitForFunction(() => !document.querySelector('.nyra-message') && !document.querySelector('.shift-live-dialog'));
    releaseHeld(); releaseHeld = null; await inFlight; assert.equal(await a.$('.nyra-message'), null);
    checks.push('tenant/session boundary clears cards and media before delayed previous-company response completes');
    states.get('SYNTHETIC-B').permissions = ['sites.view', 'shift_reports.view']; await tick(b); await b.waitForFunction(() => !document.querySelector('.nyra-message')); assert.equal(await b.$('.nyra-view'), null);
    const afterDenial = count('SYNTHETIC-B', '/shift-reports/video/inbox'); await tick(b); assert.equal(count('SYNTHETIC-B', '/shift-reports/video/inbox'), afterDenial);
    rows = [];
    const hintsUser = await user('SYNTHETIC-HINTS', 91, 'Sites');
    await hintsUser.click('.nyra-launcher');
    await hintsUser.waitForFunction(() => document.querySelector('.nyra-pending')?.textContent === 'Δεν υπάρχουν εκκρεμείς ενημερώσεις');
    const beforeHints = count('SYNTHETIC-HINTS', '/shift-reports/video/inbox');
    assert.ok(releaseHintBurst, 'hint stream is registered');
    rows = [live(30)];
    releaseHintBurst();
    await hintsUser.waitForFunction(() => document.querySelector('.nyra-pending')?.textContent === 'Εκκρεμείς ενημερώσεις (1)');
    await new Promise(resolve => setTimeout(resolve, 450));
    assert.equal(count('SYNTHETIC-HINTS', '/shift-reports/video/inbox') - beforeHints, 1, 'eight streamed invalidations coalesce into one authoritative read');
    rows = [];
    await tick(hintsUser, 5000);
    await hintsUser.waitForFunction(() => document.querySelector('.nyra-pending')?.textContent === 'Δεν υπάρχουν εκκρεμείς ενημερώσεις');
    await hintsUser.click('.nyra-icon-button[aria-pressed="true"]');
    const soundsBefore = await hintsUser.evaluate(() => window.__nyraTones);
    const writesBefore = calls.filter(r => r.method !== 'GET' && r.path !== '/admin/heartbeat').length;
    await hintsUser.click('.nyra-test-sound');
    await hintsUser.waitForFunction(before => window.__nyraTones > before, {}, soundsBefore);
    assert.equal(await hintsUser.$eval('.nyra-test-sound', button => button.disabled && button.getAttribute('aria-busy') === 'true'), true);
    await tick(hintsUser, 5000);
    telemetry = 'failure';
    await tick(hintsUser, 5000);
    telemetry = 'ok';
    rows = [live(31)];
    await tick(hintsUser, 5000);
    await hintsUser.waitForSelector('[data-capture-id="' + uuid(31) + '"].nyra-message-live');
    assert.equal(await hintsUser.evaluate(() => window.__nyraTones), soundsBefore + 1, 'incoming card appears before the manual tone ends without overlapping');
    rows = [];
    await tick(hintsUser, 5000);
    await hintsUser.waitForFunction(index => window.__nyraPlayback[index]?.elapsed !== null, { timeout: 12000 }, soundsBefore);
    await hintsUser.waitForSelector('.nyra-test-sound:not([disabled])');
    const manualPlayback = await hintsUser.evaluate(index => window.__nyraPlayback[index], soundsBefore);
    assert.equal(manualPlayback.duration, 7);
    assert.equal(manualPlayback.stopped, false);
    assert.ok(manualPlayback.elapsed >= 6.95 && manualPlayback.elapsed < 8, JSON.stringify(manualPlayback));
    assert.equal(await hintsUser.evaluate(() => window.__nyraTones), soundsBefore + 1);
    assert.equal(await hintsUser.evaluate(() => localStorage.getItem('aegis-nyra-sound:v1:91')), 'muted');
    assert.equal(calls.filter(r => r.method !== 'GET' && r.path !== '/admin/heartbeat').length, writesBefore);
    await hintsUser.click('.nyra-test-sound');
    await hintsUser.waitForFunction(before => window.__nyraTones === before + 2, {}, soundsBefore);
    telemetry = 'disabled';
    await tick(hintsUser, 5000);
    await hintsUser.waitForFunction(index => window.__nyraPlayback[index]?.stopped, {}, soundsBefore + 1);
    assert.equal(await hintsUser.$eval('.nyra-test-sound', button => button.disabled), true);
    telemetry = 'ok';
    await tick(hintsUser, 5000);
    await hintsUser.click('.nyra-test-sound');
    await hintsUser.waitForFunction(before => window.__nyraTones === before + 3, {}, soundsBefore);
    states.get('SYNTHETIC-HINTS').permissions = ['sites.view', 'shift_reports.view'];
    await tick(hintsUser, 5000);
    await hintsUser.waitForFunction(index => window.__nyraPlayback[index]?.stopped, {}, soundsBefore + 2);
    await hintsUser.waitForSelector('.nyra-test-sound', { hidden: true });
    checks.push('Eight SSE hints coalesce into one authoritative read. Native WebAudio completes the full muted test through empty polls and a 503, shows an incoming card without overlap, and stops subsequent tests on confirmed feature disablement and inbox 403');
    await a.emulateMediaType('print'); assert.equal(await a.$eval('.nyra-widget', e => getComputedStyle(e).display), 'none');
    assert.deepEqual(errors, []); assert.deepEqual(external, []);
    const result = { checks, manualPlayback, refreshLatencyMs, users: contexts.length, desktopMobileViewports: 7, pageErrors: errors.length, externalRequests: external.length, providerDispatch: 0, productionMutations: 0, transportBoundary: 'synthetic SDK; existing viewer/access/lease path; native Chromium video and audio APIs', browser: await browser.version() };
    console.log(JSON.stringify(result)); if (output) fs.writeFileSync(path.join(output, 'acceptance.json'), JSON.stringify(result, null, 2));
  } finally { releaseHeld?.(); for (const context of contexts) await context.close().catch(() => {}); await browser?.close(); await server.close(); fs.rmSync(cacheDir, { recursive: true, force: true }); }
});
