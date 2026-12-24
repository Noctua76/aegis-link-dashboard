import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {createServer} from 'vite';
import {fixturePage, makeIncident} from './live-incidents-fixture.mjs';

const require = createRequire(import.meta.url);
const puppeteer = require(process.env.AEGIS_PUPPETEER_MODULE || 'puppeteer');
const screenshotDir = process.env.AEGIS_SUPERVISOR_SCREENSHOTS;
const day = '2026-12-17';
const now = day + 'T17:59:00Z';
const permissions = ['dashboard.view', 'incidents.view', 'guards.view', 'sites.view', 'patrols.view'];
const sites = ['Κεντρική Είσοδος', 'Αποθήκη', 'Περίμετρος', 'Αρχειοθετημένη'].map((name, index) => ({
  id: index + 1, name, status: index === 3 ? 'archived' : 'active', company_id: 1, location: 'Συνθετική τοποθεσία',
}));
const guards = ['Μαρία Αντωνίου', 'Αλέξης Κωνσταντίνου', 'Ελένη Γεωργίου', 'Άννα Παππά', 'Νίκος Παπαδόπουλος'];
const duty = guards.slice(0, 4).map((full_name, index) => ({guard_id: index + 1, site_id: index === 2 ? 3 : 1,
  site_name: index === 2 ? sites[2].name : sites[0].name, site_status: 'active', full_name, is_currently_online: true,
  check_in_time: day + 'T16:00:00'}));
const currentShift = (site, guardId, pending = false) => ({
  shift_key: site.id + ':example', company_id: 1, site_id: site.id, site_name: site.name, guard_id: guardId,
  full_name: guards[guardId - 1], shift_start_at: day + 'T14:00:00Z', shift_end_at: day + 'T22:00:00Z',
  as_of: now, shift_date: day, operational_status: pending ? 'no_guard' : 'on_duty',
  check_in_at: pending ? null : day + 'T14:00:00Z', sessions: [],
});
const shiftData = [currentShift(sites[0], 1), {...currentShift(sites[1], 5, true),
  shift_start_at: day + 'T15:00:00Z', shift_end_at: day + 'T23:00:00Z'}, currentShift(sites[2], 3)];
const demoSites = sites.map((site, index) => ({
  ...site, name: ['Asteras', 'Maritime', 'Ekali Residence', 'Αρχειοθετημένη'][index],
}));
const afterMidnight = '2026-12-17T22:04:00Z';
const demoShift = {...currentShift(demoSites[2], 3), as_of: afterMidnight, shift_end_at: '2026-12-18T02:00:00Z'};
const futureShift = {...currentShift(demoSites[0], 1), as_of: afterMidnight,
  shift_start_at: '2026-12-18T06:00:00Z', shift_end_at: '2026-12-18T14:00:00Z', operational_status: 'scheduled'};
const patrolData = sites.map(site => ({site_id: site.id, site_status: site.status,
  upcoming_patrols: site.id === 3 ? [{occurrence_key: 'scheduled-1', point_name: 'Περιμετρική πύλη',
    scheduled_at: day + 'T17:30:00Z', timezone: 'Europe/Athens', status: 'overdue', assigned_guard: guards[2]}] : []}));
const open = {id: 20, site_name: sites[0].name, guard_name: guards[0], status: 'active',
  priority: 'High', incident_ref: 'Panic Alert', trigger_time: now};
const openWorkspace = makeIncident(open.id, 'active', sites[0], {
  reference: open.incident_ref, guard_name: open.guard_name, priority: open.priority,
});
const autoResetAt = Date.parse(now) + 2 * 60_000;
const closed = makeIncident(21, 'resolved', sites[2], {
  reference: 'Συνθετικό κλειστό συμβάν', resolved_at: now, resolution: {approved_by: 'Επόπτης δοκιμής'},
});
const phones = [
  {width: 412, standalone: 'display-mode',
    userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36'},
  {width: 390, standalone: 'navigator',
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'},
];
const choice = '.supervisor-launch-choices';
const supervisorCard = '.supervisor-panic-card';
const fullDashboard = '.dashboard-overview';

test('Supervisor compares the incident lifecycle, warns before stale data and keeps synthetic reads scoped', {timeout: 100000}, async () => {
  const cacheDir = mkdtempSync(join(tmpdir(), 'aegis-supervisor-browser-'));
  const server = await createServer({cacheDir, define: {
    'import.meta.env.VITE_API_BASE_URL': JSON.stringify('http://synthetic-supervisor.invalid'),
    'import.meta.env.VITE_SUPERVISOR_DEMO_PREVIEW': JSON.stringify('true'),
  }, server: {host: '127.0.0.1', port: 0}});
  let browser;
  try {
    await server.listen();
    const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
    browser = await puppeteer.launch({
      headless: true, executablePath: process.env.CHROMIUM_PATH || await puppeteer.executablePath(),
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });
    const page = await browser.newPage();
    const calls = [], errors = [], external = [];
    let mode = 'demo', scenario = 'active';
    const failed = new Set();
    let fixtureClock = Date.parse(now), persistedStatus = 'active', transitionCount = 0, extraOpen = [];
    const tickMonitor = () => {
      if (persistedStatus === 'active' && fixtureClock >= autoResetAt) {
        persistedStatus = 'in_progress';
        transitionCount++;
      }
    };
    let holdDuty, releaseDuty;
    const setupSession = (expectedOrigin, restoreSession) => {
      if (window !== window.top || location.origin !== expectedOrigin) return;
      if (restoreSession) {
        const session = JSON.stringify({session_token: 'SYNTHETIC-DEMO', user: {username: 'synthetic.supervisor'}});
        localStorage.setItem('aegis-current-user', session);
        localStorage.setItem('aegis-active-menu', 'Dashboard');
      } else if (!localStorage.getItem('aegis-active-menu')) {
        localStorage.setItem('aegis-active-menu', 'Analytics');
      }
      const set = window.setInterval.bind(window), clear = window.clearInterval.bind(window);
      const controlled = new Map();
      let nextId = 0;
      window.setInterval = (fn, delay, ...args) => {
        if (delay !== 20000 && delay !== 5000) return set(fn, delay, ...args);
        const id = --nextId;
        controlled.set(id, {delay, run: () => fn(...args)});
        return id;
      };
      window.clearInterval = id => controlled.delete(id) || clear(id);
      window.tickSupervisorFixture = delay => {
        for (const poll of controlled.values()) if (poll.delay === delay) poll.run();
      };
      window.refreshSupervisor = () => window.tickSupervisorFixture(20000);
    };
    const respond = async request => {
      if (request.url().startsWith(origin) || /^(data:|about:)/.test(request.url())) return request.continue();
      const url = new URL(request.url());
      if (url.hostname !== 'synthetic-supervisor.invalid') {
        external.push(url.origin);
        return request.abort();
      }
      const headers = {'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization,Content-Type'};
      if (request.method() === 'OPTIONS') return request.respond({status: 204, headers});
      const endpoint = url.pathname;
      calls.push({endpoint, method: request.method(), query: url.search, auth: request.headers().authorization});
      const owner = mode.startsWith('owner-');
      const enteredDemo = mode === 'owner-entered-demo';
      const awayFromDemo = mode === 'owner-away';
      const homeIsDemo = !['other', 'owner-other', 'owner-entered-demo', 'owner-mismatch'].includes(mode);
      const effectiveIsDemo = !awayFromDemo && (homeIsDemo || enteredDemo || mode === 'owner-mismatch');
      const companyId = homeIsDemo ? 1 : 2;
      const effectiveCompanyId = effectiveIsDemo ? 1 : 2;
      const tenantContextActive = enteredDemo || awayFromDemo;
      const companyName = id => id === 1 ? 'Aegis Link Demo Environment' : 'Other tenant';
      const secondAccount = mode === 'second-demo';
      const userId = secondAccount ? 2 : 1;
      const user = {
        username: owner ? 'synthetic.owner' : secondAccount ? 'synthetic.second' : 'synthetic.supervisor',
        role: owner ? 'system_owner' : 'supervisor', is_system_owner: owner,
        company_id: companyId, company_name: companyName(companyId), company_status: 'active',
        tenant_type: homeIsDemo && mode !== 'owner-untyped' ? 'demo' : 'customer',
        access_mode: mode === 'preview' || mode === 'owner-preview' ? 'read_only' : 'standard',
        permissions: owner ? ['*'] : mode === 'limited' ? ['dashboard.view'] : permissions,
      };
      let data = {status: 'ok'}, status = failed.has(endpoint) ? 503 : 200;
      if (endpoint === '/auth/login') {
        const form = JSON.parse(request.postData() || '{}');
        if (form.username === user.username && form.password === 'fixture-password') {
          data = {status: 'ok', session: {token: secondAccount ? 'SYNTHETIC-DEMO-2' : 'SYNTHETIC-DEMO'}, user: {...user, id: userId}};
        } else {
          status = 401;
          data = {message: 'Invalid synthetic credentials'};
        }
      }
      if (endpoint === '/auth/context') data = {auth: {
        ...user, user_id: userId, session_id: secondAccount ? 5 : 4,
        actor_company_id: companyId, actor_company_name: companyName(companyId),
        effective_company_id: effectiveCompanyId, effective_company_name: companyName(effectiveCompanyId),
        tenant_context_active: tenantContextActive,
        tenant_context_company_id: tenantContextActive ? effectiveCompanyId : null,
        tenant_context_company_name: tenantContextActive ? companyName(effectiveCompanyId) : null,
        tenant_context_company_status: tenantContextActive ? 'active' : null,
        tenant_context_mode: tenantContextActive ? 'read_only' : null,
        tenant_context_can_mutate: false,
      }};
      if (endpoint === '/auth/context' && mode === 'expired') {
        status = 401;
        data = {code: 'AUTH_SESSION_INVALID'};
      }
      if (endpoint === '/sites') data.sites = scenario === 'empty' ? [] :
        scenario === 'demo-night' ? demoSites : scenario === 'one-site' ? [demoSites[2]] : sites;
      if (endpoint === '/guards/shifts/history') {
        data.day = day;
        data.timezone = 'Europe/Athens';
        data.shifts = scenario === 'empty' ? [] : scenario === 'quiet' ? shiftData.map(row =>
          ({...row, check_in_at: row.shift_start_at, operational_status: 'on_duty'})) : shiftData;
        if (scenario === 'demo-night') data.shifts = [futureShift, demoShift];
        if (scenario === 'one-site') data.shifts = [];
      }
      if (endpoint === '/guards/active') {
        if (holdDuty) {
          releaseDuty = holdDuty;
          await holdDuty.promise;
          holdDuty = null;
        }
        data.guards = scenario === 'empty' ? [] : [...duty, duty[0]];
        if (scenario === 'demo-night') data.guards = [duty[2], {...duty[0], is_currently_online: false}];
        if (scenario === 'one-site') data.guards = [];
      }
      if (endpoint === '/guards') data.guards = guards.map((_, i) => ({id: i + 1, active: true, mobile_phone: '+1202555010' + i}));
      if (endpoint === '/patrols/sites') {
        data.scope = url.searchParams.get('scope');
        data.sites = scenario === 'active' ? patrolData : [];
        if (scenario === 'demo-night') {
          const patrol = {...patrolData[2].upcoming_patrols[0], scheduled_at: '2026-12-17T21:59:00Z'};
          data.sites = [
            {site_id: demoSites[2].id, upcoming_patrols: [patrol,
              {...patrol, occurrence_key: 'at-end', scheduled_at: demoShift.shift_end_at}]},
            {site_id: demoSites[0].id, upcoming_patrols: [{...patrol, occurrence_key: 'other-site'}]},
          ];
        }
      }
      if (endpoint === '/incidents/history') data.history = fixturePage(url, [closed], sites);
      if (endpoint === '/incidents/site-monitoring' || endpoint === '/incidents/workspace') {
        const rows = scenario === 'active' ? [{...openWorkspace, status: persistedStatus}, ...extraOpen]
          : scenario === 'demo-night' ? [makeIncident(23, 'active', demoSites[1])] : [];
        data = {status: 'ok', cards: [], open_incident_counts: {
          active: rows.filter(row => row.status === 'active').length,
          in_progress: rows.filter(row => row.status === 'in_progress').length,
        }};
        if (url.searchParams.has('workspace')) data.workspace = fixturePage(url, [...rows, closed], sites);
      }
      if (endpoint === '/dashboard/metrics') data = {activeIncidents: 1, alertsToday: 1, guardsOnDuty: 4};
      try {
        await request.respond({status, headers, contentType: 'application/json', body: JSON.stringify(data)});
      } catch {
        // A scoped request can be aborted while the test changes context.
      }
    };
    const preparePage = async (browserPage, restoreSession = true) => {
      await browserPage.evaluateOnNewDocument(setupSession, origin, restoreSession);
      browserPage.on('pageerror', error => errors.push(error.message));
      await browserPage.setRequestInterception(true);
      browserPage.on('request', respond);
    };
    const signIn = async (browserPage, username) => {
      await browserPage.locator('input[placeholder="Username"]').fill(username);
      await browserPage.locator('input[placeholder="Password"]').fill('fixture-password');
      await browserPage.locator('.login-form button[type=submit]').click();
    };
    const signOutSupervisor = async browserPage => {
      const start = calls.length;
      await browserPage.locator('.supervisor-tab[href="#supervisor/settings"]').click();
      await browserPage.locator('.supervisor-app-page .supervisor-logout').click();
      await browserPage.waitForSelector('input[placeholder="Username"]');
      await browserPage.waitForFunction(() => !location.hash && !localStorage.getItem('aegis-current-user'));
      const requests = calls.slice(start).filter(call => call.endpoint === '/admin/logout');
      assert.equal(requests.length, 1);
      assert.equal(requests[0].method, 'POST');
      assert.equal(requests[0].auth, 'Bearer SYNTHETIC-DEMO');
      assert.equal(await browserPage.$('.supervisor'), null);
      assert.equal(await browserPage.$(fullDashboard), null);
    };
    const mobilePage = async (context, phone, {restoreSession = false, standalone = false} = {}) => {
      const mobile = await context.newPage();
      await mobile.setUserAgent(phone.userAgent);
      await mobile.setViewport({width: phone.width, height: 840, isMobile: true, hasTouch: true});
      await preparePage(mobile, restoreSession);
      if (standalone) {
        await mobile.evaluateOnNewDocument(kind => {
          if (kind === 'navigator') {
            Object.defineProperty(navigator, 'standalone', {value: true});
          } else {
            const matchMedia = window.matchMedia.bind(window);
            window.matchMedia = query => {
              const media = matchMedia(query);
              if (query === '(display-mode: standalone)') Object.defineProperty(media, 'matches', {value: true});
              return media;
            };
          }
        }, phone.standalone);
      }
      return mobile;
    };
    await preparePage(page);
    const selectTab = async key => {
      const hash = '#supervisor/' + key;
      await page.locator('.supervisor-tab[href="' + hash + '"]').click();
      await page.waitForFunction(route => location.hash === route, {}, hash);
    };
    const waitText = (selector, value) => page.waitForFunction((sel, text) =>
      document.querySelector(sel)?.textContent.includes(text), {}, selector, value);
    const clickText = async (selector, value) => {
      const target = await page.waitForFunction((sel, text) =>
        [...document.querySelectorAll(sel)].find(node => node.textContent.includes(text)), {}, selector, value);
      await target.asElement().click();
    };
    const save = async name => {
      if (!screenshotDir) return;
      mkdirSync(screenshotDir, {recursive: true});
      await page.screenshot({path: join(screenshotDir, 'Aegis-Link-Supervisor-' + name + '.png')});
    };
    const verifyLayout = async width => {
      await page.setViewport({width, height: 840, isMobile: true, hasTouch: true});
      await page.waitForSelector('.supervisor-tabs', {visible: true, timeout: 5000});
      const size = await page.$eval('.supervisor', el => ({
        width: el.clientWidth, content: el.querySelector('main').scrollWidth, document: document.documentElement.scrollWidth,
        header: el.querySelector('.supervisor-app-header').scrollWidth,
        navigation: el.querySelector('nav').getBoundingClientRect().bottom,
      }));
      assert.equal(size.width, width);
      assert.ok(size.content <= width && size.document <= width && size.header <= width && size.navigation <= 840);
    };

    await page.setViewport({width: 390, height: 840, isMobile: true, hasTouch: true});
    await page.goto(origin + '/#supervisor/now');
    await waitText('.supervisor .supervisor-panic-card', 'Panic Alert');
    await page.waitForFunction(() => document.querySelector('.supervisor-brand img')?.naturalWidth > 0);
    assert.equal(await page.$eval('.supervisor-brand', link => link.textContent.trim()), 'Aegis Link');
    await waitText('.supervisor .supervisor-updated', 'Τελευταία επιτυχής ενημέρωση');
    assert.deepEqual(await page.$$eval('.supervisor-app-page > .supervisor-panic-card h3, .supervisor-app-page > .supervisor-item-row strong',
      rows => rows.map(row => row.textContent)), ['Panic Alert', 'Βάρδια χωρίς check-in', 'Εκκρεμής περιπολία']);
    assert.equal(await page.$eval('.supervisor-panic-card time', time => time.textContent), '19:59');
    await verifyLayout(390);
    const reads = calls.filter(call => !['/admin/heartbeat', '/auth/context'].includes(call.endpoint));
    assert.deepEqual(new Set(reads.map(call => call.endpoint)),
      new Set(['/sites', '/guards/active', '/guards', '/guards/shifts/history', '/patrols/sites', '/incidents/workspace']));
    assert.ok(reads.every(call => call.method === 'GET' && call.auth === 'Bearer SYNTHETIC-DEMO'));
    await waitText('.supervisor-coverage', 'Απαιτούμενες θέσεις · 3');
    await waitText('.supervisor-coverage', 'Φύλακες σε υπηρεσία · 4');
    await clickText('.supervisor-current-shifts button', 'Όλες οι φυλάξεις (3)');
    assert.deepEqual(await page.$$eval('#supervisor-current-site-list small', nodes => nodes.map(node => node.textContent)),
      ['16:00–00:00', '17:00–01:00', '16:00–00:00']);
    await clickText('.supervisor-current-shifts button', 'Σύμπτυξη λίστας');
    await clickText('.supervisor-item-row', 'Βάρδια χωρίς check-in');
    await waitText('.supervisor h1', sites[1].name);
    await page.goBack();
    await waitText('.supervisor h1', 'Τώρα');

    await selectTab('settings');
    await waitText('.supervisor h1', 'Ρυθμίσεις');
    await verifyLayout(320);
    assert.deepEqual(await page.$$eval('.supervisor-tab', tabs => tabs.map(tab => tab.textContent)),
      ['Τώρα', 'Συμβάντα', 'Ομάδα', 'Φυλάξεις', 'Ρυθμίσεις']);
    assert.ok(await page.$$eval('.supervisor-tab', tabs => tabs.every(tab =>
      tab.clientWidth >= 44 && tab.scrollWidth <= tab.clientWidth)));
    assert.equal(await page.$('.supervisor-app-header .supervisor-logout'), null);
    assert.equal(await page.$eval('.supervisor-tab[aria-current="page"]', tab => tab.textContent), 'Ρυθμίσεις');
    assert.equal(await page.$eval('.supervisor-theme-options input:checked', input => input.value), 'light');
    await page.locator('.supervisor-theme-options input[value="dark"]').click();
    await page.waitForSelector('.supervisor[data-theme="dark"]');
    await page.reload();
    await page.waitForSelector('.supervisor[data-theme="dark"] .supervisor-theme-options input[value="dark"]:checked');
    await selectTab('now');
    await waitText('.supervisor-panic-card .supervisor-flag', 'Υψηλή προτεραιότητα');
    await page.waitForFunction(() => [...document.querySelectorAll('.supervisor-row-end')]
      .some(row => row.textContent.includes('Εκπρόθεσμη')));
    const contrast = await page.evaluate(() => {
      const luminance = color => color.match(/\d+(?:\.\d+)?/g).slice(0, 3).map(Number)
        .map(value => value / 255).map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
        .reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
      const pairs = [
        [document.querySelector('.supervisor-panic-card .supervisor-flag'), document.querySelector('.supervisor-panic-card')],
        [[...document.querySelectorAll('.supervisor-row-end')].find(row => row.textContent.includes('Εκπρόθεσμη')),
          document.querySelector('.supervisor-app-scroll')],
      ];
      return pairs.map(([text, background]) => {
        const values = [luminance(getComputedStyle(text).color), luminance(getComputedStyle(background).backgroundColor)];
        return (Math.max(...values) + .05) / (Math.min(...values) + .05);
      });
    });
    assert.ok(contrast.every(ratio => ratio >= 4.5), `Dark-theme contrast ratios: ${contrast.join(', ')}`);
    await selectTab('settings');
    await page.locator('.supervisor-theme-options input[value="light"]').click();
    await page.waitForSelector('.supervisor[data-theme="light"]');

    await selectTab('incidents');
    await waitText('.supervisor h1', 'Συμβάντα');
    await verifyLayout(390);
    await save('Incidents');
    await clickText('.supervisor-pill', 'Όλα');
    await waitText('.supervisor .supervisor-item-row', closed.reference);
    await clickText('.supervisor-pill', 'Κλειστά');
    assert.equal(await page.$('.supervisor .supervisor-panic-card'), null);
    await clickText('.supervisor-item-row', closed.reference);
    await waitText('.supervisor .supervisor-timeline', 'Επόπτης δοκιμής');
    await page.reload();
    await waitText('.supervisor h1', closed.reference);
    assert.ok(calls.some(call => call.endpoint === '/incidents/history' && call.query.includes('date=' + day)));
    assert.ok(calls.some(call => call.endpoint === '/incidents/workspace' && call.query.includes('focused_incident_id=21')));

    await page.$eval('.supervisor-tab[href="#supervisor/team"]', el => el.focus());
    await page.keyboard.press('Enter');
    await waitText('.supervisor h1', 'Ομάδα');
    await verifyLayout(390);
    await save('Team');
    await clickText('.supervisor-more', 'Άλλοι');
    assert.equal((await page.$$('.supervisor-person-row')).length, 5);
    await clickText('.supervisor-pill', 'Εκκρεμότητες');
    await waitText('.supervisor-person-row', guards[4]);
    assert.deepEqual(await page.$$eval('a[href^="tel:"]', links => links.map(link => link.getAttribute('href'))), ['tel:+12025550104']);
    await page.$eval('a[href^="tel:"]', link => link.addEventListener('click', event => {
      event.preventDefault();
      document.body.dataset.dialTarget = link.getAttribute('href');
    }));
    await page.tap('a[href^="tel:"]');
    assert.equal(await page.$eval('body', el => el.dataset.dialTarget), 'tel:+12025550104');

    await selectTab('sites');
    await waitText('.supervisor h1', 'Φυλάξεις');
    await verifyLayout(390);
    await save('Sites');
    assert.equal((await page.$$('.supervisor-site-card')).length, 3);
    const cards = await page.$$eval('.supervisor-site-card', nodes => nodes.map(node => ({
      background: getComputedStyle(node).backgroundColor, height: node.getBoundingClientRect().height,
    })));
    assert.ok(cards.every(card => card.background === 'rgba(0, 0, 0, 0)' && card.height < 180));

    await waitText('.supervisor-site-card:first-of-type', 'Φύλακες σε υπηρεσία · 3');
    await page.click('.supervisor-site-card:first-of-type .supervisor-site-link');
    await waitText('.supervisor h1', sites[0].name);
    assert.deepEqual(await page.$$eval('a[href^="tel:"]', links =>
      links.map(link => link.getAttribute('href')).sort()), ['tel:+12025550100', 'tel:+12025550101', 'tel:+12025550103']);

    const fullContext = await browser.createBrowserContext();
    const full = await fullContext.newPage();
    await preparePage(full);
    await full.setViewport({width: 1440, height: 900});
    await full.goto(origin + '/');
    await full.waitForSelector('.dashboard-overview');
    await full.click('.sidebar-item[role="button"]');
    const fullRow = '#incident-row-' + open.id;
    const fullState = status => full.waitForSelector(fullRow + ' .li-badge[data-status="' + status + '"]');
    await fullState('active');
    await full.click(fullRow);
    await full.waitForSelector('.li-detail[data-status="active"]');
    assert.match(await full.$eval('.li-detail-head', el => el.textContent), /Panic Alert/);

    const latestTime = () => page.$eval('.supervisor-updated time', el => el.dateTime);
    const refreshAndWait = async () => {
      const previous = await latestTime();
      await page.evaluate(() => { window.refreshSupervisor(); });
      await page.waitForFunction(at => document.querySelector('.supervisor-updated time')?.dateTime > at, {}, previous);
    };
    const checkSupervisorStatus = async (label, width) => {
      await verifyLayout(width);
      await selectTab('now');
      await waitText('.supervisor h1', 'Τώρα');
      await waitText('.supervisor-panic-card .supervisor-flag', label);
      await selectTab('incidents');
      await waitText('.supervisor h1', 'Συμβάντα');
      await waitText('.supervisor-panic-card .supervisor-flag', label);
      await page.locator('.supervisor-panic-card').click();
      await waitText('.supervisor h1', open.incident_ref);
      await waitText('.supervisor-app-page > .supervisor-flag', label);
      assert.equal(await page.$('a[href^="tel:"]'), null);
    };
    await checkSupervisorStatus('Ενεργό', 390);
    await page.reload();
    await waitText('.supervisor-app-page > .supervisor-flag', 'Ενεργό');
    assert.equal(transitionCount, 0);

    // Reaching the deadline alone does not write anything through Supervisor.
    fixtureClock = autoResetAt;
    await refreshAndWait();
    await waitText('.supervisor-app-page > .supervisor-flag', 'Ενεργό');
    await full.evaluate(() => window.tickSupervisorFixture(5000));
    await full.waitForNetworkIdle({idleTime:100});
    await fullState('active');
    assert.equal(transitionCount, 0);
    // Only the simulated scheduler writes. Each view reads the same persisted state.
    tickMonitor();
    tickMonitor();
    await full.evaluate(() => window.tickSupervisorFixture(5000));
    await fullState('in_progress');
    await full.waitForSelector('.li-detail[data-status="in_progress"]');
    assert.equal(transitionCount, 1);
    assert.equal(await page.$eval('.supervisor-app-page > .supervisor-flag', el => el.textContent), 'Ενεργό');
    await refreshAndWait();
    await waitText('.supervisor-app-page > .supervisor-flag', 'Σε εξέλιξη');
    await checkSupervisorStatus('Σε εξέλιξη', 320);
    await page.goto(origin + '/#supervisor/incidents/' + open.id);
    await page.reload();
    await waitText('.supervisor-app-page > .supervisor-flag', 'Σε εξέλιξη');
    await verifyLayout(320);
    assert.equal(transitionCount, 1);
    await fullContext.close();

    extraOpen = [makeIncident(18,'in_progress',sites[0]),makeIncident(19,'in_progress',sites[2])];
    await selectTab('now');
    await waitText('.supervisor-section-heading','5 εκκρεμότητες');
    await selectTab('incidents');
    await clickText('.supervisor-pill','Επόμενη');
    await waitText('.supervisor-panic-card','SYN-18');
    assert.equal(await page.$$('.supervisor-panic-card').then(cards=>cards.length),1);
    await clickText('.supervisor-pill','Προηγούμενη');
    await waitText('.supervisor-panic-card','Panic Alert');
    await selectTab('sites');
    await waitText('.supervisor-site-card','Ανοιχτά συμβάντα · 2');
    extraOpen = [];
    await refreshAndWait();

    for (const key of ['now', 'incidents', 'team', 'sites']) {
      await selectTab(key);
      await verifyLayout(320);
    }
    await selectTab('now');
    await waitText('.supervisor h1', 'Τώρα');
    await verifyLayout(390);
    assert.equal(await page.$('.supervisor-refresh-warning'), null);
    await save('Current-390');
    failed.add('/incidents/workspace');
    await refreshAndWait();
    const warning = '.supervisor-refresh-warning';
    await waitText(warning, 'Ανοιχτά συμβάντα');
    const incidentUpdated = await page.$eval(warning + ' time', el => el.dateTime);
    failed.add('/guards/active');
    await refreshAndWait();
    await waitText(warning, 'Υπηρεσία φυλάκων');
    const warnings = await page.$$eval(warning + ' p', entries => entries.map(el => ({
      text: el.textContent, time: el.querySelector('time')?.dateTime,
    })));
    assert.equal(warnings.length, 2);
    assert.equal(warnings.find(entry => entry.text.startsWith('Ανοιχτά συμβάντα')).time, incidentUpdated);
    assert.ok(warnings.find(entry => entry.text.startsWith('Υπηρεσία φυλάκων')).time > incidentUpdated);
    await waitText('.supervisor-panic-card .supervisor-flag', 'Σε εξέλιξη');
    for (const width of [320, 390]) {
      await verifyLayout(width);
      const positions = await page.evaluate(selector => ({
        notice: document.querySelector(selector).getBoundingClientRect().bottom,
        data: document.querySelector('.supervisor-panic-card').getBoundingClientRect().top,
        viewport: window.innerHeight, scroll: document.querySelector('main').scrollTop,
      }), warning);
      assert.ok(positions.notice < positions.data && positions.notice < positions.viewport);
      assert.equal(positions.scroll, 0);
      await save('Delayed-' + width);
    }
    failed.clear();
    scenario = 'quiet';
    await clickText(warning + ' button', 'Επανάληψη');
    await waitText('.supervisor-quiet-box', 'Καμία καταγεγραμμένη εκκρεμότητα');
    assert.equal(await page.$(warning), null);
    scenario = 'empty';
    await page.evaluate(() => { window.refreshSupervisor(); });
    await selectTab('sites');
    await waitText('.supervisor .supervisor-empty', 'Δεν υπάρχουν επιλέξιμες φυλάξεις.');

    scenario = 'demo-night';
    await selectTab('now');
    await refreshAndWait();
    await waitText('.supervisor-current-shifts', '1 από 3 φυλάξεις με τρέχουσα βάρδια');
    await waitText('.supervisor-section-heading', '2 εκκρεμότητες');
    await waitText('.supervisor-coverage', 'Απαιτούμενες θέσεις · 1');
    await waitText('.supervisor-coverage', 'Φύλακες σε υπηρεσία · 1');
    await waitText('#supervisor-current-site-list', 'Ekali Residence');
    await waitText('#supervisor-current-site-list', '16:00–04:00');
    const displayedSites = () => page.$$eval('#supervisor-current-site-list strong', nodes => nodes.map(node => node.textContent));
    assert.deepEqual(await displayedSites(), ['Ekali Residence']);
    await clickText('.supervisor-current-shifts button', 'Όλες οι φυλάξεις (3)');
    assert.deepEqual(await displayedSites(), ['Ekali Residence', 'Asteras', 'Maritime']);
    assert.equal(await page.$$eval('#supervisor-current-site-list small', nodes =>
      nodes.filter(node => node.textContent === 'Χωρίς τρέχουσα βάρδια').length), 2);
    await verifyLayout(320);
    await clickText('.supervisor-current-shifts button', 'Σύμπτυξη λίστας');
    assert.deepEqual(await displayedSites(), ['Ekali Residence']);
    assert.equal((await page.$$('.supervisor-app-page > .supervisor-item-row')).length, 1);
    await waitText('.supervisor-panic-card', 'Maritime');

    failed.add('/guards/shifts/history');
    failed.add('/guards/active');
    await refreshAndWait();
    await waitText('.supervisor-section-heading', 'Σύνολο μη διαθέσιμο');
    assert.equal((await page.$$('.supervisor-coverage time')).length, 2);
    await waitText('.supervisor-coverage', 'Απαιτούμενες θέσεις · 1');
    await waitText('.supervisor-panic-card', 'Maritime');
    failed.clear();

    scenario = 'one-site';
    failed.add('/patrols/sites');
    await refreshAndWait();
    await waitText('.supervisor-coverage', 'Απαιτούμενες θέσεις · 0');
    await waitText('.supervisor-coverage', 'Φύλακες σε υπηρεσία · 0');
    await waitText('.supervisor-section-heading', '0 εκκρεμότητες');
    assert.equal(await page.$('.supervisor-current-shifts button'), null);
    assert.equal(await page.$('.supervisor-current-shifts .supervisor-page-subtitle'), null);
    failed.clear();

    scenario = 'active';
    await selectTab('sites');
    await page.evaluate(() => { window.refreshSupervisor(); });
    await waitText('.supervisor-site-card', 'Κεντρική Είσοδος');
    const holdCurrentDuty = async () => {
      let release;
      const held = new Promise(resolve => { release = resolve; });
      holdDuty = {promise: held};
      const arrived = page.waitForRequest(request => new URL(request.url()).pathname === '/guards/active');
      await page.evaluate(() => { window.refreshSupervisor(); });
      await arrived;
      return release;
    };
    let release = await holdCurrentDuty();
    mode = 'other';
    release();
    await waitText('.supervisor .supervisor-empty', 'εξουσιοδοτημένους λογαριασμούς');
    assert.equal(await page.$('.supervisor-site-card'), null);
    mode = 'demo';
    await page.reload();
    await waitText('.supervisor-site-card', 'Κεντρική Είσοδος');
    release = await holdCurrentDuty();
    const otherTab = await browser.newPage();
    await otherTab.goto(origin + '/');
    await otherTab.evaluate(() => localStorage.removeItem('aegis-current-user'));
    await waitText('.supervisor .supervisor-empty', 'εξουσιοδοτημένους λογαριασμούς');
    release();
    assert.equal(await page.$('.supervisor-site-card'), null);
    assert.ok(releaseDuty);
    await otherTab.close();

    await page.reload();
    await waitText('.supervisor-site-card', 'Κεντρική Είσοδος');
    mode = 'expired';
    await page.evaluate(() => { window.refreshSupervisor(); });
    await waitText('.login-error', 'session is no longer active');
    assert.equal(await page.$('.supervisor-site-card'), null);

    for (const width of [320, 390]) {
      await page.setViewport({width, height: 840, isMobile: true, hasTouch: true});
      for (const denied of ['other', 'limited', 'preview', 'owner-other', 'owner-away',
        'owner-mismatch', 'owner-untyped', 'owner-preview']) {
        mode = denied;
        const start = calls.length;
        await page.goto(origin + '/#supervisor/sites/1');
        await page.reload();
        await waitText('.supervisor .supervisor-empty', 'εξουσιοδοτημένους λογαριασμούς');
        assert.ok(calls.slice(start).every(call => ['/auth/context', '/admin/heartbeat'].includes(call.endpoint)));
        assert.equal(await page.$('.supervisor .supervisor-tabs'), null);
      }
    }
    mode = 'demo';
    for (const width of [320, 390, 1440]) {
      await page.setViewport({width, height: 840, hasTouch: width < 500});
      await page.goto(origin + '/?desktop-width=' + width);
      await page.waitForSelector(fullDashboard);
      assert.equal(await page.$(choice), null);
      assert.equal(await page.$('.supervisor'), null);
      assert.equal(await page.$('.supervisor-entry'), null);
    }

    mode = 'owner-home';
    const ownerContext = await browser.createBrowserContext();
    const ownerPage = await ownerContext.newPage();
    await preparePage(ownerPage, false);
    await ownerPage.setViewport({width: 1440, height: 900});
    const ownerStart = calls.length;
    await ownerPage.goto(origin + '/');
    await signIn(ownerPage, 'synthetic.owner');
    await ownerPage.waitForSelector(fullDashboard);
    assert.equal(await ownerPage.$(choice), null);
    assert.equal(await ownerPage.$('.supervisor'), null);
    assert.equal(await ownerPage.$('.supervisor-entry'), null);
    await ownerPage.goto(origin + '/#supervisor/incidents/' + open.id);
    await ownerPage.reload();
    await ownerPage.waitForFunction(() =>
      document.querySelector('.supervisor-app-page > .supervisor-flag')?.textContent.includes('Σε εξέλιξη'));
    await ownerPage.locator('.supervisor-dashboard-return').click();
    await ownerPage.waitForSelector(fullDashboard);
    await ownerPage.setViewport({width: 700, height: 900, hasTouch: true});
    await ownerPage.goto(origin + '/?visit=narrow-desktop');
    await ownerPage.waitForSelector(fullDashboard);
    assert.equal(await ownerPage.$(choice), null);
    assert.equal(await ownerPage.$('.supervisor-entry'), null);
    const ownerCalls = calls.slice(ownerStart);
    assert.equal(ownerCalls.filter(call => call.endpoint === '/auth/login').length, 1);
    assert.ok(ownerCalls.some(call => call.endpoint === '/incidents/workspace' && call.auth === 'Bearer SYNTHETIC-DEMO'));
    assert.ok(ownerCalls.every(call => !call.endpoint.startsWith('/admin/tenant-context/')));
    await ownerContext.close();

    for (const phone of phones) {
      mode = 'owner-home';
      const phoneContext = await browser.createBrowserContext();
      const mobile = await mobilePage(phoneContext, phone);
      await mobile.goto(origin + '/');
      await signIn(mobile, 'synthetic.owner');
      await mobile.waitForSelector(choice);
      assert.deepEqual(await mobile.$$eval(choice + ' a', links => links.map(link => link.textContent)),
        ['Προβολή Επόπτη', 'Πλήρες Dashboard']);
      await mobile.locator(choice + ' a[href="#dashboard"]').click();
      await mobile.waitForSelector(fullDashboard);
      await mobile.goto(origin + '/?visit=saved-dashboard');
      await mobile.waitForSelector(fullDashboard);
      assert.equal(await mobile.$(choice), null);

      await mobile.goto(origin + '/?visit=deep-link#supervisor/incidents/' + open.id);
      await mobile.waitForFunction(() =>
        document.querySelector('.supervisor-app-page > .supervisor-flag')?.textContent.includes('Σε εξέλιξη'));
      await mobile.goto(origin + '/?visit=after-deep-link');
      await mobile.waitForSelector(fullDashboard);
      await mobile.locator('.supervisor-entry').click();
      await mobile.waitForSelector(supervisorCard);
      await mobile.goto(origin + '/?visit=saved-supervisor');
      await mobile.waitForSelector(supervisorCard);
      await mobile.locator('.supervisor-tab[href="#supervisor/team"]').click();
      await mobile.waitForFunction(() => location.hash === '#supervisor/team');
      await signOutSupervisor(mobile);
      await signIn(mobile, 'synthetic.owner');
      await mobile.waitForSelector(supervisorCard);
      await mobile.locator('.supervisor-dashboard-return').click();
      await mobile.waitForSelector(fullDashboard);
      await mobile.close();

      const installed = await mobilePage(phoneContext, phone, {standalone: true});
      await installed.goto(origin + '/');
      await installed.waitForSelector(supervisorCard);
      assert.equal(await installed.$(choice), null);
      await signOutSupervisor(installed);
      await signIn(installed, 'synthetic.owner');
      await installed.waitForSelector(supervisorCard);
      await installed.locator('.supervisor-dashboard-return').click();
      await installed.waitForSelector(fullDashboard);
      await installed.reload();
      await installed.waitForSelector(fullDashboard);
      assert.equal(new URL(installed.url()).hash, '#dashboard');

      mode = 'expired';
      await installed.goto(origin + '/?visit=expired-standalone');
      await installed.waitForSelector('.login-error');
      assert.equal(await installed.$('.supervisor'), null);
      mode = 'owner-home';
      await signIn(installed, 'synthetic.owner');
      await installed.waitForSelector(supervisorCard);
      assert.equal(await installed.$(choice), null);
      await installed.close();

      const second = await mobilePage(phoneContext, phone);
      await second.goto(origin + '/?visit=switch-account#dashboard');
      await second.locator('.logout-button').click();
      await second.waitForSelector('input[placeholder="Username"]');
      mode = 'second-demo';
      await second.goto(origin + '/?visit=another-account');
      await signIn(second, 'synthetic.second');
      await second.waitForSelector(choice);
      await second.locator(choice + ' a[href="#supervisor/now"]').click();
      await second.waitForSelector(supervisorCard);
      await second.goto(origin + '/?visit=second-account-saved');
      await second.waitForSelector(supervisorCard);
      await phoneContext.close();

      mode = 'preview';
      const previewContext = await browser.createBrowserContext();
      const preview = await mobilePage(previewContext, phone, {restoreSession: true, standalone: true});
      await preview.goto(origin + '/');
      await preview.waitForSelector(fullDashboard);
      assert.equal(await preview.$(choice), null);
      assert.equal(await preview.$('.supervisor-entry'), null);
      await previewContext.close();
    }

    mode = 'owner-entered-demo';
    await page.goto(origin + '/#supervisor/now');
    await page.reload();
    await waitText('.supervisor-panic-card', 'Panic Alert');
    assert.ok(calls.filter(call => call.endpoint.startsWith('/incidents/')).every(call =>
      call.method === 'GET' && ['Bearer SYNTHETIC-DEMO', 'Bearer SYNTHETIC-DEMO-2'].includes(call.auth)));
    assert.equal(calls.some(call => ['/alert','/incidents/live'].includes(call.endpoint) || call.endpoint.startsWith('/notify')), false);
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
  } finally {
    await browser?.close();
    await server.close();
    rmSync(cacheDir, {recursive: true, force: true});
  }
});
