import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const puppeteer = require(process.env.AEGIS_PUPPETEER_MODULE || 'puppeteer');
const root = fileURLToPath(new URL('..', import.meta.url));
const screenshots = process.env.AEGIS_OVERVIEW_SCREENSHOTS;
const console = '.dashboard-overview';
const metricURL = '/dashboard/metrics';
const sitesURL = '/sites';
const authToken = 'SYNTHETIC-CONSOLE';
const permissions = ['dashboard.view', 'sites.view', 'guards.view'];
const fixtureSite = (id, name, location, status, on_duty, guards_assigned, active_guard, site_phone, shift_schedule_status) =>
  ({ id, name, location, status, on_duty, guards_assigned, active_guard, site_phone, shift_schedule_status, company_id: 1 });
const sites = [
  fixtureSite(1, 'North Gate', 'Athens', 'active', 2, 4, 'Test Guard Alpha', '210 000 0001'),
  fixtureSite(2, 'West Gate', 'Πειραιάς', 'active', 0, 3, 'No active guard', null, 'current'),
  fixtureSite(3, 'Warehouse Annex', 'Athens', 'inactive', 0, 1, 'Guarding suspended', null),
  fixtureSite(4, 'Archived Post', 'Athens', 'archived', 0, 0, null, null),
];
const metrics = {
  companyId: 1, activeIncidents: 1, alertsToday: 3, responseTime: '4m 15s', guardsOnDuty: 2,
  metricStatus: { activeIncidents: 'available', alertsToday: 'available', responseTime: 'available', guardsOnDuty: 'available' },
};

test('Operations Console on the real Dashboard: scoped polling, metrics, site controls and layout', { timeout: 90000 }, async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-console-browser-'));
  const server = await createServer({
    root, cacheDir,
    define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('http://synthetic-api.invalid') },
    server: { host: '127.0.0.1', port: 0 },
  });
  const errors = [], external = [], calls = [], held = [];
  let browser, hold = true, companyId = 1, preview = false, allowed = true;
  let metricData = metrics, siteData = sites, metricStatus = 200, siteStatus = 200;
  const release = () => { hold = false; held.splice(0).forEach(resolve => resolve()); };

  try {
    await server.listen();
    const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
    browser = await puppeteer.launch({
      headless: true, executablePath: process.env.CHROMIUM_PATH || await puppeteer.executablePath(),
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });
    await page.evaluateOnNewDocument(token => {
      const interval = window.setInterval.bind(window);
      const clear = window.clearInterval.bind(window);
      const polls = new Map();
      let pollId = 0;
      window.setInterval = (fn, ms, ...args) => {
        if (ms !== 15000) return interval(fn, ms, ...args);
        const id = --pollId;
        polls.set(id, () => fn(...args));
        return id;
      };
      window.clearInterval = id => polls.delete(id) || clear(id);
      window.tickOverview = () => polls.forEach(fn => fn());
      localStorage.setItem('aegis-active-menu', 'Dashboard');
      localStorage.setItem('aegis-current-user', JSON.stringify({ session_token: token, user: { username: 'test.operator' } }));
    }, authToken);
    page.on('pageerror', error => errors.push(error.message));
    await page.setRequestInterception(true);
    page.on('request', async request => {
      if (request.url().startsWith(origin) || /^(data:|about:)/.test(request.url())) return request.continue();
      const url = new URL(request.url());
      if (url.hostname !== 'synthetic-api.invalid') { external.push(url.origin); return request.abort(); }
      const headers = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization,Content-Type' };
      if (request.method() === 'OPTIONS') return request.respond({ status: 204, headers });
      const endpoint = url.pathname;
      calls.push({ endpoint, method: request.method(), token: request.headers().authorization, query: url.search });
      let data = { status: 'ok' }, status = 200;
      if (endpoint === '/auth/context') data = { auth: {
        id: 1, username: 'test.operator', company_id: companyId, effective_company_id: companyId,
        effective_company_name: companyId === 1 ? 'Synthetic Security' : 'Second Synthetic Company',
        role: preview ? 'viewer' : 'system_owner', access_mode: preview ? 'read_only' : 'standard',
        tenant_context_active: !preview, tenant_context_company_id: preview ? null : companyId,
        tenant_context_company_name: preview ? null : companyId === 1 ? 'Synthetic Security' : 'Second Synthetic Company',
        permissions: allowed ? permissions : ['dashboard.view'],
      } };
      if (endpoint === metricURL) { data = metricData; status = metricStatus; }
      if (endpoint === sitesURL) { data = { status: 'ok', sites: siteData }; status = siteStatus; }
      if (endpoint === '/dashboard/incident-timeline') data = { status: 'normal' };
      if (endpoint === '/guards/active') data = { status: 'ok', guards: [], operational: { status: 'ready', guards: [] } };
      if (hold && [metricURL, sitesURL].includes(endpoint)) await new Promise(resolve => held.push(resolve));
      await request.respond({ status, headers, contentType: 'application/json', body: JSON.stringify(data) }).catch(() => {});
    });

    const tick = () => page.evaluate(() => window.tickOverview());
    const readCount = () => calls.filter(({ endpoint }) => [metricURL, sitesURL].includes(endpoint)).length;
    const waitText = (selector, text) => page.waitForFunction(
      (sel, expected) => document.querySelector(sel)?.textContent.includes(expected), {}, selector, text);
    const metric = key => `[data-metric="${key}"] strong`;
    const filter = label => page.evaluate(title => {
      [...document.querySelectorAll('.overview-site-filters button')].find(button => button.textContent.startsWith(title)).click();
    }, label);
    const cardNames = () => page.$$eval('.overview-site h3', elements => elements.map(element => element.textContent));
    const capture = async (name, fullPage = false) => {
      if (!screenshots) return;
      fs.mkdirSync(screenshots, { recursive: true });
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({ path: path.join(screenshots, name + '.png'), fullPage });
    };
    const waitReads = async target => {
      for (let attempt = 0; readCount() < target && attempt < 160; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      assert.equal(readCount(), target);
    };

    await page.goto(origin);
    await waitText(metric('activeIncidents'), 'Loading…');
    await waitText('.overview-sites-empty', 'Loading sites');
    await waitReads(2);
    await tick();
    await tick();
    assert.equal(readCount(), 2);
    release();
    await waitText('.overview-site-filters', 'All Sites · 3');
    await waitText(metric('responseTime'), '4m 15s');
    assert.match(await page.$eval('.overview-context', e => e.textContent), /Synthetic Security/);
    assert.deepEqual(await cardNames(), ['North Gate', 'West Gate', 'Warehouse Annex']);
    assert.deepEqual(await page.$$eval('.overview-site-status', es => es.map(e => e.textContent)),
      ['Guard on duty', 'No guard on duty', 'Inactive']);
    assert.deepEqual(await page.$$eval('.overview-site-filters button', es => es.map(e => e.textContent)),
      ['All Sites · 3', 'On Duty · 1', 'No Guard · 1', 'Inactive · 1']);
    assert.ok(await page.$('[data-metric="activeIncidents"][data-tone="alert"]'));
    assert.ok(await page.$('[data-metric="guardsOnDuty"][data-tone="duty"]'));
    await capture('AEGIS-Link-Operations-Console-Desktop');

    await page.focus('.overview-site-more');
    await page.keyboard.press('Enter');
    assert.equal(await page.$eval('.overview-site-more', button => button.getAttribute('aria-expanded')), 'true');
    await waitText('.overview-site-details:not([hidden])', '210 000 0001');
    await capture('AEGIS-Link-Operations-Console-Site-Details');
    await page.keyboard.press('Space');
    assert.equal(await page.$eval('.overview-site-more', button => button.getAttribute('aria-expanded')), 'false');

    await filter('On Duty');
    assert.deepEqual(await cardNames(), ['North Gate']);
    await filter('No Guard');
    await page.type('input[aria-label="Search sites"]', 'Πειραιας');
    assert.deepEqual(await cardNames(), ['West Gate']);
    await filter('Inactive');
    await waitText('.overview-sites-empty', 'No sites match these filters');
    await page.$eval('input[aria-label="Search sites"]', input => input.select());
    await page.keyboard.press('Backspace');
    assert.deepEqual(await cardNames(), ['Warehouse Annex']);
    await filter('All Sites');
    assert.equal(readCount(), 2, 'Local controls do not request either endpoint');

    for (const width of [1440, 1024, 768, 650, 430, 390, 320]) {
      await page.setViewport({ width, height: 900 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `viewport ${width}`);
      assert.equal(await page.$eval(console, e => e.scrollWidth <= e.clientWidth), true, `panel ${width}`);
    }
    await page.setViewport({ width: 390, height: 844 });
    if (screenshots) {
      const overview = await page.$(console);
      fs.mkdirSync(screenshots, { recursive: true });
      await overview.screenshot({ path: path.join(screenshots, 'AEGIS-Link-Operations-Console-Mobile.png') });
    }

    metricData = { ...metrics, activeIncidents: 0, alertsToday: null, responseTime: null,
      metricStatus: { ...metrics.metricStatus, alertsToday: 'unavailable', responseTime: 'no_data' } };
    siteStatus = 503;
    await tick();
    await waitText(metric('activeIncidents'), '0');
    await waitText(metric('alertsToday'), 'Unavailable');
    await waitText(metric('responseTime'), 'No data');
    assert.equal(await page.$('[data-metric="activeIncidents"][data-tone]'), null);
    await waitText('.overview-stale', 'Showing last confirmed data');
    assert.deepEqual(await cardNames(), ['North Gate', 'West Gate', 'Warehouse Annex']);
    await waitText('.overview-site--no-guard .overview-site-status', 'Shift schedule unavailable');

    metricStatus = 500;
    siteStatus = 200;
    siteData = { malformed: true };
    await tick();
    await waitText(metric('guardsOnDuty'), 'Unavailable');
    await waitReads(6);
    assert.deepEqual(await cardNames(), ['North Gate', 'West Gate', 'Warehouse Annex']);
    siteStatus = 403;
    await tick();
    await waitText('.overview-sites-empty', 'Sites unavailable');
    assert.deepEqual(await cardNames(), []);
    assert.equal(await page.$('.overview-stale'), null);

    metricStatus = 200;
    metricData = { ...metrics, responseTime: '0s' };
    siteStatus = 200;
    siteData = [];
    await tick();
    await waitText(metric('responseTime'), '0s');
    await waitText('.overview-site-filters', 'All Sites · 0');
    await waitText('.overview-sites-empty', 'No sites available');
    siteData = sites;
    await tick();
    await waitText('.overview-site-filters', 'All Sites · 3');

    siteData = [
      fixtureSite(1, 'Ekali Residence', 'Ekali', 'active', 1, 1, 'Synthetic Guard', null, 'current'),
      fixtureSite(2, 'Asteras', 'Vouliagmeni', 'active', 0, 2, null, null, 'unconfigured'),
      fixtureSite(3, 'Maritime', 'Kifissia', 'active', 0, 0, null, null, 'unconfigured'),
      fixtureSite(4, 'Later Shift', 'Synthetic', 'active', 0, 1, null, null, 'outside'),
      fixtureSite(5, 'Schedule unavailable', 'Synthetic', 'active', 0, 1, null, null),
    ];
    await tick();
    await waitText('.overview-site-filters', 'All Sites · 5');
    assert.deepEqual(await page.$$eval('.overview-site', cards => cards.map(card => [
      card.querySelector('h3').textContent, card.querySelector('.overview-site-status').textContent,
      ...[...card.querySelectorAll('.overview-site-numbers dd')].map(count => Number(count.textContent)),
    ])), [
      ['Ekali Residence', 'Guard on duty', 1, 1],
      ['Asteras', 'Shift schedule not configured', 0, 2],
      ['Maritime', 'No guards assigned · No shift schedule', 0, 0],
      ['Later Shift', 'No shift scheduled now', 0, 1],
      ['Schedule unavailable', 'Shift schedule unavailable', 0, 1],
    ]);
    await page.setViewport({width: 320, height: 844});
    assert.ok(await page.$$eval('.overview-site-status', badges => badges.every(badge => badge.scrollWidth <= badge.clientWidth)));

    hold = true;
    const beforeHold = readCount();
    await tick();
    await waitReads(beforeHold + 2);
    await page.evaluate(() => {
      const session = JSON.parse(localStorage.getItem('aegis-current-user'));
      session.user.effective_company_id = 2;
      session.user.tenant_context_company_id = 2;
      localStorage.setItem('aegis-current-user', JSON.stringify(session));
      window.dispatchEvent(new StorageEvent('storage', { key: 'aegis-current-user' }));
    });
    await waitText('.overview-sites-empty', 'Sites unavailable');
    release();
    await waitText(metric('activeIncidents'), 'Unavailable');
    assert.deepEqual(await cardNames(), []);
    assert.equal(readCount(), beforeHold + 2);

    companyId = 2;
    siteData = [{ ...sites[1], company_id: 2, name: 'Second Tenant Gate' }];
    metricData = { ...metrics, companyId: 2, activeIncidents: 0 };
    await page.reload();
    await waitText('.overview-site h3', 'Second Tenant Gate');
    assert.deepEqual(await cardNames(), ['Second Tenant Gate']);

    metricStatus = 401;
    metricData = { status: 'error', code: 'AUTH_SESSION_INVALID' };
    await tick();
    await waitText('.login-card', 'Your Dashboard session is no longer active');
    assert.equal(await page.$(console), null);
    metricStatus = 200;
    metricData = { ...metrics, companyId: 2, activeIncidents: 0 };

    // The existing Preview banner and permission gate both still apply.
    allowed = false;
    preview = true;
    const beforePreview = calls.filter(({ endpoint }) => endpoint === sitesURL).length;
    await page.reload();
    await waitText('.read-only-access-banner', 'Read-only preview');
    await waitText('.overview-sites-empty', 'Sites unavailable');
    assert.equal(calls.filter(({ endpoint }) => endpoint === sitesURL).length, beforePreview);
    assert.deepEqual(await cardNames(), []);
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
    assert.ok(calls.filter(({ endpoint }) => [sitesURL, metricURL].includes(endpoint))
      .every(call => call.method === 'GET' && call.token === 'Bearer ' + authToken &&
        call.query === (call.endpoint === sitesURL ? '?include_shift_schedule=overview' : '')));
  } finally {
    release();
    await browser?.close();
    await server.close();
    fs.rmSync(cacheDir, { recursive: true, force: true });
  }
});
