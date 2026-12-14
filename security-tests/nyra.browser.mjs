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
const permissions = ['dashboard.view', 'sites.view', 'shift_reports.view', 'shift_reports.live_view'];
const site = { id: 1, site_id: 1, company_id: 1, name: 'ALD Synthetic Residence', site_name: 'ALD Synthetic Residence', site_code: 'SYN-001', location: 'Synthetic City', status: 'active', status_class: 'normal', status_label: 'Normal', guards_assigned: 1, on_duty: 1 };
const live = (id = 1, extra = {}) => ({ id: uuid(id), mode: 'LIVE', company_id: 1, report_id: null, connection_state: 'CONNECTED', recording_state: 'RECORDING', site_name: site.name, guard_name: 'Synthetic Guard Alpha', started_at: '2026-12-14T08:45:00Z', recording_started_at: '2026-12-14T08:45:00Z', shift_start: '2026-12-14T07:00:00', shift_end: '2026-12-14T15:00:00', ...extra });

// Only the third-party transport boundary is synthetic. The application uses
// the existing LiveViewer, its authenticated access/lease endpoints and a real
// Chromium MediaStream. No external LiveKit room or provider is contacted.
const fakeSdk = `export const RoomEvent={TrackSubscribed:'track',TrackUnsubscribed:'untrack',Disconnected:'disconnected',Reconnecting:'reconnecting'};
export class Room { constructor(){this.handlers={};} on(n,f){this.handlers[n]=f;return this;} async connect(url,token){window.__nyraRooms.push({url,token});this.canvas=document.createElement('canvas');this.canvas.width=320;this.canvas.height=180;const c=this.canvas.getContext('2d');const paint=()=>{c.fillStyle='#153f35';c.fillRect(0,0,320,180);c.fillStyle='#eaf4ef';c.font='18px sans-serif';c.fillText('SYNTHETIC CAMERA ONLY',20,90);};paint();this.timer=setInterval(paint,100);this.stream=this.canvas.captureStream(10);this.handlers.track?.({kind:'video',attach:v=>{v.srcObject=this.stream;}});} async disconnect(){clearInterval(this.timer);this.stream?.getTracks().forEach(t=>t.stop());} }`;

test('NYRA: two authorized users on different pages, single tones, correct viewer, isolation and closed owl only', { timeout: 180000 }, async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-nyra-'));
  const entry = `import React,{StrictMode} from 'react';import{createRoot}from'react-dom/client';import App from '/src/App.jsx';import '/src/index.css';createRoot(document.getElementById('root')).render(<StrictMode><App/></StrictMode>);`;
  const server = await createServer({ root, cacheDir, define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('http://synthetic-api.invalid') }, server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'synthetic-nyra', enforce: 'pre', resolveId(id) { if (id === '/__nyra.jsx') return id; if (id === 'livekit-client') return '\0nyra-livekit'; }, load(id) { if (id === '/__nyra.jsx') return entry; if (id === '\0nyra-livekit') return fakeSdk; }, configureServer(s) { s.middlewares.use('/__nyra', async (req, res, next) => { if (req.url !== '/' && req.url !== '') return next(); res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(await s.transformIndexHtml('/__nyra', '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/__nyra.jsx"></script>')); }); } }] });
  const states = new Map(), calls = [], errors = [], external = [], checks = [], contexts = [];
  let browser, rows = [], telemetry = 'ok', releaseHeld = null, holdNext = false;
  const openPages = [];
  try {
    await server.listen(); const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
    browser = await puppeteer.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || await puppeteer.executablePath(), args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    async function user(token, userId, menu, extra = {}) {
      const context = await browser.createBrowserContext(); contexts.push(context); const page = await context.newPage(); openPages.push(page);
      states.set(token, { id: userId, username: `synthetic.${userId}`, company_id: 1, effective_company_id: 1, effective_company_name: 'ALD Synthetic Company', role: 'supervisor', access_mode: 'standard', permissions: [...permissions], ...extra });
      await page.setViewport({ width: 1440, height: 1000 }); await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
      await page.emulateTimezone('Europe/Athens');
      await page.evaluateOnNewDocument((token, menu, u) => {
        localStorage.setItem('aegis-current-user', JSON.stringify({ session_token: token, user: u })); localStorage.setItem('aegis-active-menu', menu);
        window.__nyraPolls = new Map(); window.__nyraRooms = []; window.__nyraTones = 0;
        let next = -1; const interval = window.setInterval.bind(window), clear = window.clearInterval.bind(window);
        window.setInterval = (fn, ms, ...args) => { if (ms !== 5000) return interval(fn, ms, ...args); const id = next--; window.__nyraPolls.set(id, () => fn(...args)); return id; };
        window.clearInterval = id => { if (id < 0) window.__nyraPolls.delete(id); else clear(id); };
        window.__nyraTick = () => Promise.all([...window.__nyraPolls.values()].map(fn => fn()));
        const Audio = window.AudioContext;
        if (Audio) window.AudioContext = class extends Audio { createOscillator() { const oscillator = super.createOscillator(), start = oscillator.start.bind(oscillator); oscillator.start = (...a) => { window.__nyraTones++; start(...a); }; return oscillator; } };
      }, token, menu, states.get(token));
      await page.setRequestInterception(true); page.on('pageerror', e => errors.push(e.message));
      page.on('request', async r => {
        if (r.url().startsWith(origin) || /^(data:|blob:|about:)/.test(r.url())) return r.continue();
        const url = new URL(r.url()); if (url.hostname !== 'synthetic-api.invalid') { external.push(url.origin); return r.abort(); }
        const headers = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS', 'Access-Control-Allow-Headers': 'Authorization,Content-Type' };
        if (r.method() === 'OPTIONS') return r.respond({ status: 204, headers });
        const bearer = r.headers().authorization?.replace('Bearer ', ''), u = states.get(bearer);
        calls.push({ token: bearer, path: url.pathname, method: r.method() });
        assert.ok(r.method() === 'GET' || url.pathname === '/admin/heartbeat' || /^\/shift-reports\/video\/(captures|leases)\//.test(url.pathname), 'No alert, provider, upload or report submission endpoint');
        let data = { status: 'ok' }, status = 200;
        if (!u) { status = 401; data = { status: 'error', code: 'AUTH_SESSION_INVALID' }; }
        else if (url.pathname === '/auth/context') data = { auth: { ...u } };
        else if (url.pathname === '/shift-reports/video/live') {
          const captured = rows.filter(c => c.company_id === u.effective_company_id).map(c => ({ ...c }));
          if (holdNext && bearer === 'SYNTHETIC-A') { holdNext = false; await new Promise(resolve => { releaseHeld = resolve; }); }
          if (!u.permissions.includes('shift_reports.live_view') || u.access_mode === 'read_only') { status = 403; data = { status: 'error', code: 'PERMISSION_DENIED' }; }
          else if (telemetry === 'failure') { status = 503; data = { status: 'error' }; }
          else data = telemetry === 'malformed' ? { status: 'ok', enabled: true, captures: null } : { status: 'ok', enabled: true, captures: captured };
        } else if (url.pathname.match(/^\/shift-reports\/video\/captures\/.*\/live-access$/)) {
          const id = url.pathname.split('/')[4], c = rows.find(c => c.id === id && c.company_id === u.effective_company_id && c.recording_state === 'RECORDING' && c.connection_state === 'CONNECTED');
          if (!c || !u.permissions.includes('shift_reports.live_view') || u.access_mode === 'read_only') { status = 403; data = { status: 'error', code: 'PERMISSION_DENIED' }; }
          else data = { status: 'ok', url: 'wss://synthetic-sfu.invalid', token: 'SYNTHETIC-LIVE:' + c.id, lease_id: uuid(100 + u.id) };
        } else if (url.pathname === '/sites') data = { status: 'ok', sites: u.effective_company_id === 1 ? [site] : [] };
        else if (url.pathname === '/guards/active') data = { status: 'ok', guards: [], operational: { status: 'ready', guards: [] } };
        else if (url.pathname === '/incidents/site-monitoring') data = { status: 'ok', sites: [], open_incident_counts: { active: 0, in_progress: 0 } };
        else if (url.pathname === '/incidents/live' || url.pathname === '/incidents/resolved') data = { status: 'ok', incidents: [] };
        else if (url.pathname === '/guards') data = { status: 'ok', guards: [] };
        else if (url.pathname === '/dashboard/metrics') data = { activeIncidents: 0, alertsToday: 0, responseTime: '—', guardsOnDuty: 0 };
        else if (url.pathname === '/dashboard/incident-timeline') data = { status: 'normal' };
        else if (url.pathname === '/shift-reports') data = { status: 'ok', reports: [], summary: { NEW: 0, READ: 0, ACKNOWLEDGED: 0, TODAY: 0 } };
        else if (url.pathname === '/shift-reports/unread-count') data = { status: 'ok', unread: 0 };
        await r.respond({ status, headers, contentType: 'application/json', body: JSON.stringify(data) }).catch(() => {});
      });
      await page.goto(origin + '/__nyra'); await page.waitForSelector('.sidebar-item');
      return page;
    }
    const snap = async (page, name) => { if (output) { fs.mkdirSync(output, { recursive: true }); await page.screenshot({ path: path.join(output, name + '.png'), fullPage: false }); } };
    const navigate = async (page, text) => { await page.evaluate(text => [...document.querySelectorAll('.sidebar-item')].find(e => e.textContent.trim() === text)?.click(), text); await page.waitForFunction(text => [...document.querySelectorAll('main h1')].some(e => e.textContent.trim() === text), {}, text); };
    const count = (token, part) => calls.filter(c => c.token === token && c.path === part).length;
    const tick = page => page.evaluate(() => window.__nyraTick());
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
      await page.click('.nyra-icon-button[aria-pressed]'); await page.waitForSelector('.nyra-icon-button[aria-pressed="true"]');
      await page.click('.nyra-close'); await closedOnly(page);
    }
    const baselineCalls = count('SYNTHETIC-A', '/shift-reports/video/live'); await tick(a);
    assert.equal(count('SYNTHETIC-A', '/shift-reports/video/live') - baselineCalls, 1, 'one shared live request per existing interval');
    rows = [live(1, { recording_state: 'STARTING', connection_state: 'DISCONNECTED' })];
    for (const page of [a, b]) { await tick(page); assert.equal(await page.evaluate(() => window.__nyraTones), 0); await closedOnly(page); }
    rows = [live()];
    for (const page of [a, b]) { await tick(page); await page.waitForFunction(() => window.__nyraTones === 1); await closedOnly(page); }
    await snap(a, 'closed-live-dashboard-1440'); await snap(b, 'closed-live-sites-1440');
    checks.push('two authorized users, different pages, confirmed live only, one native WebAudio tone each, no auto-open or closed badge/bar');
    for (const page of [a, b]) {
      await page.click('.nyra-launcher'); await page.waitForSelector('.nyra-message-live');
      assert.equal(await page.$$('.nyra-message').then(v => v.length), 1);
      assert.match(await page.$eval('.nyra-message', e => e.textContent), /ALD Synthetic Residence.*Synthetic Guard Alpha/s);
      assert.match(await page.$eval('.nyra-message time', e => e.textContent), /^\d{2}:\d{2}$/);
    }
    await snap(a, 'open-live-dashboard-1440');
    await navigate(a, 'Shift Reports'); await a.waitForSelector('.shift-live-row');
    const before = count('SYNTHETIC-A', '/shift-reports/video/live'); await tick(a);
    assert.equal(count('SYNTHETIC-A', '/shift-reports/video/live') - before, 1, 'reports and NYRA share the feed');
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
    rows = [live(1, { recording_state: 'INTERRUPTED', connection_state: 'DISCONNECTED' })];
    for (const page of [a, b]) { await tick(page); await page.waitForFunction(() => !document.querySelector('.nyra-view')); }
    rows = [live(1, { live_room_id: uuid(999) })];
    for (const page of [a, b]) { await tick(page); await page.waitForSelector('.nyra-view'); assert.equal(await page.$$('.nyra-message').then(v => v.length), 1); assert.equal(await page.evaluate(() => window.__nyraTones), 1); }
    telemetry = 'failure'; await tick(a); await a.waitForSelector('.nyra-notice'); assert.equal(await a.$('.nyra-view'), null); assert.equal(await a.$$('.nyra-message').then(v => v.length), 1);
    assert.match(await a.$eval('.nyra-message h3', e => e.textContent), /άγνωστη/);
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
    rows = [live(), live(2)]; await tick(a); await a.waitForFunction(() => window.__nyraTones === 2); await closedOnly(a);
    await b.click('.nyra-icon-button[aria-pressed]'); await b.waitForSelector('.nyra-icon-button[aria-pressed="false"]'); await tick(b); assert.equal(await b.evaluate(() => window.__nyraTones), 1);
    rows = [live(1, { recording_state: 'STOPPED', connection_state: 'DISCONNECTED', report_id: 6 }), live(2)];
    await a.click('.nyra-launcher'); await tick(a); await a.waitForFunction(() => [...document.querySelectorAll('.nyra-message h3')].some(e => e.textContent === 'Η μετάδοση έληξε'));
    assert.match(await a.$eval('.nyra-message[data-capture-id="' + uuid(1) + '"]', e => e.textContent), /Αναφορά #6/);
    checks.push('one additional tone for a different capture, sound-off user stays silent, completion updates original card');
    const foreign = await user('SYNTHETIC-FOREIGN', 21, 'Sites', { company_id: 2, effective_company_id: 2 });
    await foreign.click('.nyra-launcher'); await foreign.waitForFunction(() => document.querySelector('.nyra-empty')?.textContent.includes('Δεν υπάρχει επιβεβαιωμένη'));
    assert.equal(await foreign.$('.nyra-message'), null); assert.equal(await foreign.evaluate(() => window.__nyraTones), 0);
    const denied = await user('SYNTHETIC-DENIED', 31, 'Sites', { permissions: ['sites.view', 'shift_reports.view'] });
    await denied.click('.nyra-launcher'); assert.equal(await denied.$('.nyra-message'), null); await tick(denied); assert.equal(count('SYNTHETIC-DENIED', '/shift-reports/video/live'), 0);
    const preview = await user('SYNTHETIC-PREVIEW', 41, 'Sites', { access_mode: 'read_only' });
    await preview.click('.nyra-launcher'); await tick(preview); assert.equal(count('SYNTHETIC-PREVIEW', '/shift-reports/video/live'), 0); assert.equal(await preview.$('.nyra-message'), null);
    checks.push('foreign tenant, missing permission and Preview receive no private notification or tone');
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
    const afterDenial = count('SYNTHETIC-B', '/shift-reports/video/live'); await tick(b); assert.equal(count('SYNTHETIC-B', '/shift-reports/video/live'), afterDenial);
    await a.emulateMediaType('print'); assert.equal(await a.$eval('.nyra-widget', e => getComputedStyle(e).display), 'none');
    assert.deepEqual(errors, []); assert.deepEqual(external, []);
    const result = { checks, users: 5, desktopMobileViewports: 7, pageErrors: errors.length, externalRequests: external.length, providerDispatch: 0, productionMutations: 0, transportBoundary: 'synthetic SDK; existing viewer/access/lease path; native Chromium video and audio APIs', browser: await browser.version() };
    console.log(JSON.stringify(result)); if (output) fs.writeFileSync(path.join(output, 'acceptance.json'), JSON.stringify(result, null, 2));
  } finally { releaseHeld?.(); for (const context of contexts) await context.close().catch(() => {}); await browser?.close(); await server.close(); fs.rmSync(cacheDir, { recursive: true, force: true }); }
});
