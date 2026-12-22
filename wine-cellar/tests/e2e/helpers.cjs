'use strict';
// Shared helpers for the Cellarbook end-to-end suite.
// - Serves wine-cellar/ with `python3 -m http.server` unless BASE_URL is set (run.sh sets it).
// - Every test gets a fresh browser context (fresh IndexedDB) and fails on any page error,
//   console error, or request to an external host that the test didn't explicitly mock.
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const assert = require('node:assert/strict');

const APP_DIR = path.resolve(__dirname, '..', '..');

// ---------- Server ----------
let serverProc = null;
let baseUrl = process.env.BASE_URL ? process.env.BASE_URL.replace(/\/$/, '') : null;

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.unref();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
  });
}

async function waitForHttp(url, ms = 10000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { const r = await fetch(url); if (r.ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Server at ${url} did not start`);
}

async function startServer() {
  if (baseUrl) return baseUrl;
  const port = await freePort();
  serverProc = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: APP_DIR, stdio: 'ignore' });
  process.on('exit', () => serverProc && serverProc.kill());
  baseUrl = `http://127.0.0.1:${port}`;
  await waitForHttp(`${baseUrl}/index.html`);
  return baseUrl;
}
function stopServer() { if (serverProc) { serverProc.kill(); serverProc = null; } }

// ---------- Browser ----------
let browser = null;
async function setup() {
  await startServer();
  browser = await chromium.launch();
  return browser;
}
async function teardown() {
  if (browser) await browser.close();
  browser = null;
  stopServer();
}

/**
 * Run `fn` with a fresh context + page. Options:
 *  serviceWorkers: 'block' (default) | 'allow'
 *  mobile: true → 390x844 phone; colorScheme; mocks: (ctx) => {} extra routes
 *  allowConsoleErrors: [RegExp] console errors to tolerate
 * The callback gets { page, ctx, errors, dialogs, external } and the app is NOT
 * loaded yet; call openApp(page, hash).
 */
async function withApp(opts, fn) {
  if (typeof opts === 'function') { fn = opts; opts = {}; }
  const ctxOpts = {
    serviceWorkers: opts.serviceWorkers || 'block',
    acceptDownloads: true,
    locale: 'en-US',
    timezoneId: 'UTC',
    colorScheme: opts.colorScheme || 'light',
    reducedMotion: 'reduce',
  };
  if (opts.mobile) Object.assign(ctxOpts, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  else ctxOpts.viewport = { width: 1280, height: 900 };
  const ctx = await browser.newContext(ctxOpts);
  const errors = [];
  const external = []; // unmocked external requests (always a failure)
  const dialogs = { log: [], answers: [] }; // answers: queue of true/false for confirm()

  // Route every non-local request: it must be mocked by the test (registered
  // later, so it takes precedence). The app self-hosts its fonts and code, so a
  // page load contacts no other host.
  await ctx.route((url) => !/^(127\.0\.0\.1|localhost)$/.test(url.hostname) && !url.protocol.startsWith('data') && !url.protocol.startsWith('blob'), async (route) => {
    const u = new URL(route.request().url());
    external.push(`${route.request().method()} ${u.href}`);
    return route.abort('blockedbyclient');
  });
  if (opts.mocks) await opts.mocks(ctx);
  // Most tests use the whole add form; pass { shortForm: true } for the way a new user finds it.
  if (!opts.shortForm) await ctx.addInitScript(() => { try { if (!localStorage.getItem('cellarbook.moreDetails')) localStorage.setItem('cellarbook.moreDetails', 'open'); } catch { /* opaque origin */ } });

  const page = await ctx.newPage();
  page.setDefaultTimeout(opts.timeout || 10000);
  const allow = opts.allowConsoleErrors || [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const text = m.text();
    if (allow.some((re) => re.test(text))) return;
    errors.push(`console.error: ${text}`);
  });
  page.on('dialog', async (d) => {
    dialogs.log.push({ type: d.type(), message: d.message() });
    const ans = dialogs.answers.length ? dialogs.answers.shift() : true;
    if (ans) await d.accept(); else await d.dismiss();
  });
  try {
    await fn({ page, ctx, errors, dialogs, external });
    assert.deepEqual(errors, [], `page errors / console errors (unmocked: ${external.join(', ')})`);
    assert.deepEqual(external, [], 'unmocked external requests');
  } finally {
    await ctx.close();
  }
}

// ---------- App helpers ----------
async function openApp(page, hash = '') {
  await page.goto(`${baseUrl}/${hash ? `#${hash.replace(/^#/, '')}` : ''}`);
  await waitBooted(page);
}
async function waitBooted(page) {
  // init() renders the KPI tiles on the dashboard; on other views the view is shown.
  await page.waitForFunction(() => {
    const v = (location.hash.replace('#', '') || 'dashboard').split('/')[0];
    const sec = document.getElementById(`view-${v}`) || document.getElementById('view-dashboard');
    return sec && !sec.hidden && document.querySelector('#food-chips [data-food]');
  });
}
async function nav(page, view) {
  await page.locator(`.tabs a[data-view="${view}"]`).click();
  await page.waitForFunction((v) => !document.getElementById(`view-${v}`).hidden, view);
}

/** Load the sample cellar from the empty dashboard (or Settings if not empty). */
async function loadSample(page) {
  const empty = page.locator('#empty-sample');
  if (await empty.isVisible().catch(() => false)) await empty.click();
  else { await nav(page, 'settings'); await page.locator('#load-sample').click(); }
  await page.waitForFunction(() => document.querySelectorAll('#plan-tiles [data-bucket]').length === 5);
}

/** The sample cellar as the app defines it (read from the module itself). */
async function sampleInfo(page) {
  return page.evaluate(async () => {
    const m = await import('./js/sample.js');
    return { wines: m.SAMPLE_WINES.length, bottles: m.SAMPLE_WINES.reduce((s, w) => s + Number(w.quantity), 0), list: m.SAMPLE_WINES };
  });
}

/** Read a whole IndexedDB store straight from the browser. */
async function dbAll(page, store) {
  return page.evaluate((store) => new Promise((resolve, reject) => {
    const req = indexedDB.open('wine-cellar');
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(store, 'readonly');
      const all = tx.objectStore(store).getAll();
      all.onsuccess = () => { db.close(); resolve(all.result); };
      all.onerror = () => reject(all.error);
    };
    req.onerror = () => reject(req.error);
  }), store);
}

async function kpiValue(page, label) {
  const kpi = page.locator('#kpis .kpi', { hasText: label }).first();
  return (await kpi.locator('.kpi-value').innerText()).replace(/\s*\(.*\)$/, '').trim();
}
const num = (s) => Number(String(s).replace(/[^0-9.-]/g, ''));

async function planCounts(page) {
  return page.$$eval('#plan-tiles [data-bucket]', (ts) => ts.map((t) => ({
    key: t.dataset.bucket,
    count: Number(t.querySelector('.plan-count')?.firstChild?.textContent.replace(/[^0-9]/g, '') ?? NaN),
    selected: t.getAttribute('aria-selected') === 'true',
  })));
}

/** Rows currently in the cellar list: id, title, qty and visible text. */
async function cellarRows(page) {
  return page.$$eval('#wine-list li[data-id]', (lis) => lis.map((li) => ({
    id: li.dataset.id,
    title: li.querySelector('[data-open]')?.innerText.split('\n')[0].trim(),
    text: li.innerText,
    qty: Number((li.querySelector('[data-inc]')?.parentElement?.innerText || '').replace(/[^0-9]/g, '')),
  })));
}

async function waitToast(page, re) {
  await page.locator('#toast').filter({ hasText: re }).waitFor({ state: 'visible' });
}

async function setSelect(page, sel, value) {
  await page.locator(sel).selectOption(value);
}

/** Change a setting the way a user does (change event), wait for "Saved". */
async function setSetting(page, sel, value) {
  await nav(page, 'settings');
  const el = page.locator(sel);
  if ((await el.evaluate((e) => e.tagName)) === 'SELECT') await el.selectOption(value);
  else { await el.fill(value); await el.press('Tab'); }
  await waitToast(page, /Saved/);
}

/** Render a fake wine label to a PNG with the browser and return its path. */
async function makeLabelPng(text = 'CHÂTEAU TEST\nGrand Vin\n2015') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cellarbook-e2e-'));
  const file = path.join(dir, 'label.png');
  const ctx = await browser.newContext({ viewport: { width: 600, height: 800 } });
  const page = await ctx.newPage();
  await page.setContent(`<body style="margin:0;background:#f4ecd8;display:flex;align-items:center;justify-content:center;height:800px;font-family:serif">
    <div style="border:6px double #6e1f33;padding:40px;text-align:center;white-space:pre-line;font-size:48px;color:#222">${text.replace(/</g, '&lt;')}</div></body>`);
  await page.screenshot({ path: file });
  await ctx.close();
  return file;
}

function noHorizontalOverflow(page) {
  return page.evaluate(() => ({ sw: document.scrollingElement.scrollWidth, iw: window.innerWidth }));
}

module.exports = {
  APP_DIR, setup, teardown, withApp, openApp, waitBooted, nav, loadSample, sampleInfo, dbAll,
  kpiValue, num, planCounts, cellarRows, waitToast, setSelect, setSetting, makeLabelPng, noHorizontalOverflow,
  get baseUrl() { return baseUrl; },
  get browser() { return browser; },
};
