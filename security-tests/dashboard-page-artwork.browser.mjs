import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { fixturePage, makeIncident, timestamp } from './live-incidents-fixture.mjs';

const require = createRequire(import.meta.url);
const puppeteer = require(process.env.AEGIS_PUPPETEER_MODULE || 'puppeteer');
const root = fileURLToPath(new URL('..', import.meta.url));
const output = process.env.AEGIS_PAGE_ARTWORK_SCREENSHOTS;
const artworkSlot = '.dashboard-page-artwork';
const artworkLayer = '.dashboard-page-artwork-layer';

const pages = [
  { menu: 'Companies', theme: 'owner', rows: '.companies-table tbody tr', sparse: 2, dense: 20 },
  { menu: 'Live Incidents', theme: 'alerts', rows: '.li-row', sparse: 2, dense: 16 },
  { menu: 'Event Logs', theme: 'guards', rows: '.event-log-row', sparse: 2, dense: 22 },
  { menu: 'Admin Audit Logs', theme: 'users', rows: '.audit-table tbody tr', sparse: 2, dense: 22 },
  { menu: 'Sites', theme: 'sites', rows: '.sites-grid > .site-card', sparse: 1, dense: 10 },
  { menu: 'System Status', theme: 'system', rows: '.system-status-card', sparse: 5, dense: 21 },
];
const permissions = [
  'dashboard.view', 'incidents.view', 'sites.view', 'guards.view', 'audit_logs.view',
  'system_status.tenant', 'temporary_access.manage',
];

const fixture = (count, build) => Array.from({ length: count }, (_, index) => build(index + 1));
const makeSite = id => ({ id, name: 'Synthetic Site ' + id, site_name: 'Synthetic Site ' + id,
  company_id: 1, status: 'active', location: 'Synthetic City' });
const service = i => ({ name: 'service-' + i, label: 'Synthetic Service ' + i,
  status: 'operational', configured: true, last_checked_at: timestamp });

test('Settings artwork fills only the vacant workspace across all six pages', { timeout: 180000 }, async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-page-artwork-'));
  const entry = "import React from 'react';import{createRoot}from'react-dom/client';import App from '/src/App.jsx';import '/src/index.css';createRoot(document.getElementById('root')).render(<App/>);";
  const originHost = 'synthetic-api.invalid';
  const server = await createServer({
    root, cacheDir, define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('http://' + originHost) },
    server: { host: '127.0.0.1', port: 0 },
    plugins: [{
      name: 'page-artwork-fixture',
      resolveId(id) { if (id === '/__artwork.jsx') return id; },
      load(id) { if (id === '/__artwork.jsx') return entry; },
      configureServer(vite) {
        vite.middlewares.use('/__artwork', async (request, res, next) => {
          if (request.url !== '/') return next();
          res.setHeader('content-type', 'text/html');
          res.end(await vite.transformIndexHtml('/__artwork', '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/__artwork.jsx"></script>'));
        });
      },
    }],
  });
  let browser;
  try {
    await server.listen();
    const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
    browser = await puppeteer.launch({
      headless: true, executablePath: process.env.CHROMIUM_PATH || await puppeteer.executablePath(),
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });
    const page = await browser.newPage();
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
    let dense = false;
    const calls = [], errors = [], external = [], unexpected = [];
    const sitePair = fixture(2, makeSite);
    const auth = { id: 1, username: 'synthetic.owner', role: 'system_owner', is_system_owner: true,
      company_id: 1, actor_company_id: 1, effective_company_id: 1, effective_company_name: 'Synthetic Company Alpha', permissions };
    await page.evaluateOnNewDocument(auth => {
      window.syntheticIntervals = new Map();
      let next = 0;
      window.setInterval = (callback, ms, ...args) => {
        const id = ++next;
        window.syntheticIntervals.set(id, { call: () => callback(...args), ms });
        return id;
      };
      window.clearInterval = id => window.syntheticIntervals.delete(id);
      localStorage.setItem('aegis-current-user', JSON.stringify({ session_token: 'SYNTHETIC-ARTWORK', user: auth }));
      localStorage.setItem('aegis-active-menu', 'Dashboard');
    }, auth);
    await page.setRequestInterception(true);
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', async request => {
      const url = new URL(request.url());
      if (url.origin === origin || /^(data:|blob:|about:)/.test(url.href)) return request.continue();
      if (url.hostname !== originHost) { external.push(url.origin); return request.abort(); }
      const headers = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization,Content-Type' };
      if (request.method() === 'OPTIONS') return request.respond({ status: 204, headers });
      const endpoint = url.pathname;
      calls.push({ endpoint, search: url.search, method: request.method() });
      if (request.headers().authorization !== 'Bearer SYNTHETIC-ARTWORK' ||
          (request.method() !== 'GET' && !(endpoint === '/admin/heartbeat' && request.method() === 'POST'))) {
        unexpected.push(calls.at(-1));
        return request.respond({ status: 403, headers });
      }

      let body = { status: 'ok', guards: [], locations: [], incidents: [], sites: [], sessions: [], summary: {} };
      const count = dense ? 22 : 2;
      if (endpoint === '/auth/context') body = { auth };
      if (endpoint === '/admin/companies') body.companies = fixture(dense ? 20 : 2, i => ({
        id: i, name: 'Synthetic Company ' + i, status: 'active', timezone: 'Europe/Athens',
      }));
      if (endpoint === '/sites') body.sites = url.searchParams.has('include_archived') ? sitePair : fixture(dense ? 10 : 1, makeSite);
      if (endpoint === '/guards/shifts/history') body.shifts = fixture(count, i => ({
        id: i, site_id: (i % 2) + 1, site_name: makeSite((i % 2) + 1).name,
        full_name: 'Synthetic Shift Guard ' + i, shift_date: '2026-12-18',
        shift_start_at: timestamp, display_status: 'completed', shift_minutes: 480,
        coverage_minutes: 480, coverage_percent: 100,
      }));
      if (endpoint === '/admin/sessions/history') body.sessions = fixture(count, i => ({
        id: i, session_id: i, username: 'Synthetic Audit User ' + i,
        login_time: timestamp, is_currently_online: i % 2 === 1,
      }));
      if (endpoint === '/incidents/site-monitoring') {
        const records = fixture(dense ? 16 : 2, i => makeIncident(i, 'active', sitePair[(i - 1) % 2]));
        body.cards = [];
        body.open_incident_counts = { active: records.length, in_progress: 0 };
        body.workspace = fixturePage(url, records, sitePair, 20);
      }
      if (endpoint === '/system/status/tenant') body = {
        status: 'ok', overall_status: 'operational', checked_at: timestamp, active_guards: 0,
        platform: fixture(dense ? 11 : 4, service), tenant: fixture(dense ? 10 : 1, i => service(i + 100)),
      };
      await request.respond({ status: 200, headers, contentType: 'application/json', body: JSON.stringify(body) });
    });

    const clickText = async (container, text, touch = false) => {
      const button = await page.waitForSelector(`${container} ::-p-text(${text})`, { visible: true });
      if (touch) await button.tap();
      else await button.click();
    };
    const nav = async name => {
      await page.evaluate(label => [...document.querySelectorAll('.sidebar-item')]
        .find(node => node.textContent.startsWith(label)).click(), name);
      await page.waitForFunction(label => document.querySelector('.sidebar-item.active')?.textContent.startsWith(label), {}, name);
      await page.evaluate(() => scrollTo(0, 0));
    };
    const waitForRows = async (selector, count) => page.waitForFunction(
      (selector, count) => document.querySelectorAll(selector).length === count, {}, selector, count,
    );
    const waitForArt = async theme => page.waitForFunction(theme => {
      const layer = document.querySelector('.dashboard-page-artwork-layer');
      return layer?.dataset.theme === theme && !layer.hidden && layer.style.clipPath &&
        layer.querySelector('img').naturalWidth > 0;
    }, {}, theme);
    const measure = () => page.$eval(artworkSlot, slot => {
      const layer = slot.firstElementChild;
      const image = layer.querySelector('img');
      const tiles = Array.from(layer.querySelectorAll('img'), tile => {
        const { width, height } = tile.getBoundingClientRect();
        return { width, height, naturalWidth: tile.naturalWidth, naturalHeight: tile.naturalHeight };
      });
      const layers = getComputedStyle(image.parentElement);
      const view = slot.previousElementSibling;
      const footer = slot.nextElementSibling;
      const rect = layer.getBoundingClientRect();
      const bounds = slot.getBoundingClientRect();
      const paintTop = rect.top + window.scrollY;
      const imagePath = getComputedStyle(layer).clipPath.match(/path\("(.*)"\)/)[1];
      const ctx = document.createElement('canvas').getContext('2d');
      const clip = new Path2D(imagePath);
      const covers = (x, y) => ctx.isPointInPath(clip, x - rect.left, y - rect.top);
      const bottom = footer.getBoundingClientRect().top;
      const contentEnd = view.getBoundingClientRect().bottom - parseFloat(getComputedStyle(view).paddingBottom);
      const lining = [bounds.left + 1, bounds.right - 1].every(x => [contentEnd + 1, bottom - 1].every(y => covers(x, y)));
      const cards = [...view.querySelectorAll('.li-queue, .li-detail, .sites-grid > .site-card, .system-status-card')];
      const protectedCards = cards.filter(el => el.getClientRects().length).every(el => {
        const r = el.getBoundingClientRect();
        return [r.left + 2, r.right - 2].every(x => [r.top + 2, r.bottom - 2].every(y => !covers(x, y)));
      });
      const focusables = slot.querySelectorAll('button, input, [tabindex], a[href]').length;
      const widths = [document.documentElement.scrollWidth, slot.parentElement.scrollWidth];
      const scrollHeight = document.scrollingElement.scrollHeight;
      const heading = view.querySelector('h1');
      const headerRect = heading.getBoundingClientRect().toJSON();
      const originalDisplay = slot.parentElement.style.display;
      // Compare with the original block layout and no art, restoring before the next paint.
      slot.parentElement.style.display = 'block';
      slot.style.display = 'none';
      const originalWidths = [document.documentElement.scrollWidth, slot.parentElement.scrollWidth];
      const originalHeight = document.scrollingElement.scrollHeight;
      const originalHeader = heading.getBoundingClientRect().toJSON();
      slot.parentElement.style.display = originalDisplay;
      slot.style.removeProperty('display');
      return { bottomSpace: bottom - contentEnd, lining, protectedCards, focusables, widths, originalWidths,
        scrollHeight, originalHeight, headerRect, originalHeader,
        columns: layers.gridTemplateColumns.split(' ').length, rows: layers.gridTemplateRows.split(' ').length,
        sourceScale: Math.max(...tiles.map(tile => window.devicePixelRatio *
          Math.max(tile.width / tile.naturalWidth, tile.height / tile.naturalHeight))),
        source: image.src, masked: layers.maskImage.includes('linear-gradient'),
        pointer: getComputedStyle(image).pointerEvents, aria: slot.getAttribute('aria-hidden'), imagePath, paintTop };
    });
    const validate = async config => {
      await waitForArt(config.theme);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const layout = await measure();
      assert.equal(layout.aria, 'true');
      assert.equal(layout.pointer, 'none');
      assert.equal(layout.focusables, 0);
      assert.ok(layout.sourceScale <= 1.002, config.menu + ' upscaled the artwork: ' + layout.sourceScale);
      assert.ok(layout.masked && layout.source.includes('aegis-settings-' + config.theme + '.webp'));
      assert.ok(layout.lining && layout.protectedCards, JSON.stringify({ ...config, layout }));
      assert.deepEqual(layout.widths, layout.originalWidths, config.menu + ' horizontal overflow');
      assert.equal(layout.scrollHeight, layout.originalHeight, config.menu + ' document height');
      assert.deepEqual(layout.headerRect, layout.originalHeader, config.menu + ' heading moved');
      return layout;
    };
    const capture = async (config, width, density) => {
      if (!output) return;
      fs.mkdirSync(output, { recursive: true });
      const desktop = width >= 1440;
      // On phones, capture the actual viewport at the footer so the painted gap is in view.
      await page.evaluate(desktop => scrollTo(0, desktop ? 0 : document.scrollingElement.scrollHeight), desktop);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await page.screenshot({ fullPage: desktop,
        path: path.join(output, `${config.theme}-${width}-${density}.png`) });
    };
    const refresh = async ms => page.evaluate(ms => {
      for (const timer of window.syntheticIntervals.values()) if (timer.ms === ms) timer.call();
    }, ms);
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(origin + '/__artwork');
    await page.waitForSelector('main .dashboard-footer');
    assert.equal(await page.$(artworkSlot), null, 'The Dashboard home has no pattern');

    for (const [width, height] of [[1440, 900], [390, 844], [320, 800]]) {
      const touch = width !== 1440;
      await page.setViewport({ width, height, isMobile: touch, hasTouch: touch });
      await page.waitForSelector('main .dashboard-footer');

      for (const config of pages) {
        dense = false;
        if (config.theme === 'system') await refresh(30000);
        if (config.theme === 'alerts') await refresh(5000);
        await nav(config.menu);
        await waitForRows(config.rows, config.sparse);
        const sparse = await validate(config);
        if (width === 1440 && ['alerts', 'sites', 'system'].includes(config.theme)) {
          assert.ok(sparse.imagePath.split('M ').length > 2, config.menu + ' should paint the adjoining gap');
        }
        await capture(config, width, 'sparse');

        if (config.theme === 'owner') {
          await clickText('.companies-page', '+ New Company', touch);
          await page.waitForSelector('.companies-modal .companies-form-grid');
          await page.click('.companies-modal [aria-label="Close"]');
          await page.waitForSelector('.companies-modal', { hidden: true });
          if (touch) {
            const range = await page.$eval('.companies-table-wrap', el => el.scrollWidth - el.clientWidth);
            assert.ok(range > 0, 'Existing mobile table scrolling remains available');
          }
        }
        if (config.theme === 'alerts') {
          const incident = await page.waitForSelector('.li-row');
          if (touch) await incident.tap(); else await incident.press('Enter');
          await page.waitForSelector('.li-detail-head');
          const selected = await validate(config);
          assert.ok(selected.imagePath !== sparse.imagePath || selected.paintTop !== sparse.paintTop,
            'The incident details recompute the available space');
          await capture(config, width, 'selected');
          if (touch) {
            await clickText('.li-detail', 'Back to queue', true);
            await page.waitForFunction(() => document.activeElement?.matches('.li-row[aria-current="true"]'));
          }
          await page.waitForSelector('.li-row', { visible: true });
          const search = await page.waitForSelector('.li-filters input[type=search]');
          await search.type('SYN-2');
          assert.equal(await search.evaluate(input => input.value), 'SYN-2');
          await waitForRows(config.rows, 1);
          assert.ok(calls.some(call => call.endpoint === '/incidents/site-monitoring' && call.search.includes('search=SYN-2')));
          await clickText('.li-filters', 'Clear filters', touch);
          await waitForRows(config.rows, config.sparse);
        }
        if (config.theme === 'guards') {
          await clickText('.event-site-tabs', 'Synthetic Site 2', touch);
          await waitForRows(config.rows, 1);
          assert.match(await page.$eval('.event-logs-context h2', el => el.textContent), /Synthetic Site 2/);
          await validate(config);
          await (await page.waitForSelector('.event-log-row')).click();
          await page.waitForSelector('.event-log-modal');
          await page.click('.event-log-modal .modal-header button');
          await clickText('.event-site-tabs', 'All Sites', touch);
          await waitForRows(config.rows, config.sparse);
        }
        if (config.theme === 'users') {
          await clickText('.audit-toolbar', 'Closed', touch);
          await waitForRows(config.rows, 1);
          await clickText('.audit-toolbar', 'All', touch);
          await waitForRows(config.rows, config.sparse);
        }
        if (config.theme === 'sites') {
          const card = await page.waitForSelector('.site-card');
          if (touch) await card.tap(); else await card.click();
          await page.waitForSelector('.site-modal');
          await page.click('.site-modal .modal-header button');
          await page.waitForSelector('.site-modal', { hidden: true });
        }

        dense = true;
        if (config.theme === 'owner') {
          await nav('Dashboard');
          await nav(config.menu);
        } else {
          await refresh(config.theme === 'system' ? 30000 : config.theme === 'alerts' ? 5000 : 10000);
        }
        await waitForRows(config.rows, config.dense);
        const filled = await validate(config);
        assert.ok(filled.bottomSpace <= sparse.bottomSpace + 1, config.menu + ' adds its own extra space');
        await capture(config, width, 'dense');

        if (config.theme !== 'owner') {
          dense = false;
          await refresh(config.theme === 'system' ? 30000 : config.theme === 'alerts' ? 5000 : 10000);
          await waitForRows(config.rows, config.sparse);
          const restored = await validate(config);
          assert.equal(Math.round(restored.bottomSpace), Math.round(sparse.bottomSpace), config.menu + ' should restore the vacant space');
        }
        console.log(config.menu + ' at ' + width + ' px: ' + config.sparse + '/' + config.dense + ' rows, ' +
          Math.round(sparse.bottomSpace) + '/' + Math.round(filled.bottomSpace) + ' px free below content');
      }
    }

    // Resizing an already-open card grid only repaints the decoration.
    await page.waitForNetworkIdle({ idleTime: 100 });
    const requestCount = calls.length;
    const mobile = await measure();
    await page.setViewport({ width: 1440, height: 900, isMobile: true, hasTouch: true });
    await page.waitForFunction(() => document.querySelector('.dashboard-page-artwork-layer').style.clipPath.match(/M /g)?.length > 1);
    const desktop = await validate(pages.at(-1));
    assert.notEqual(desktop.imagePath, mobile.imagePath);
    assert.equal(calls.length, requestCount);

    const companies = pages[0];
    await nav(companies.menu);
    await waitForRows(companies.rows, companies.sparse);
    for (const [width, deviceScaleFactor] of [[1920, 1.25], [2560, 2]]) {
      await page.setViewport({ width, height: 1080, deviceScaleFactor, isMobile: true, hasTouch: true });
      const layout = await validate(companies);
      assert.ok(layout.rows > 1, 'A tall/open Companies page repeats the artwork vertically');
      if (deviceScaleFactor === 2) {
        assert.ok(layout.columns > 1, 'A wide/high-density Companies page repeats the artwork horizontally');
      }
      console.log(`Companies at ${width} px × ${deviceScaleFactor}: ${layout.columns} × ${layout.rows} tiles, source scale ${layout.sourceScale.toFixed(3)}`);
      await capture(companies, width, 'sparse');
    }

    assert.deepEqual(unexpected, []);
    assert.deepEqual(external, []);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await server.close();
    fs.rmSync(cacheDir, { recursive: true, force: true });
  }
});
