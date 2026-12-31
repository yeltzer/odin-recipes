import { db as rawDb, uid, persistStorage, estimateUsage, isQuotaError, eraseEverything } from './db.js';
import {
  WINE_TYPES, effectiveWindow, estimateWindow, readiness, READINESS_LABELS, buildPlan, PLAN_BUCKETS,
  quarterLabel, nextOpenDate, bottlesByDrinkBy, parseLocalDate, MAX_BOTTLES, windowProvenance,
  setReferenceResolver, windowEdge, edgeAdvice, referenceFields, referenceWouldApply, activeWindowSource, REF_FIELDS,
} from './windows.js';
import { loadWineDb, matchWine, entryLabel, fold } from './winedb.js';
import { searchReference, ocrMatchScore } from './refsearch.js';
import { interpretReading } from './labeltext.js';
import { matchCellar, doIHave, finishedOnly } from './cellarmatch.js';
import { pricesOf, recordPrice, priceTrend, priceSourceText, comparable, sameBottle, MAX_PRICES } from './pricehistory.js';
import { searchWines, searchHistory } from './cellarsearch.js';
import { cellarWines, splitYear, suggestWines } from './suggest.js';
import { ANSWERS, amount, askAbout, bottlePlaces, editEntry, holdsSlot, qtyLimits, returnEntry, takeOut, undoTakeOut } from './history.js';
import { FOODS, pickTonight, pickReason, servingTip, pickEarly, earlyReason, nothingSuits } from './picks.js';
import { sizeLabel, entrySize } from './sizes.js';
import { placeByLocation, relocate, renameInLocations, sameLocation, storedElsewhere, unitsNamed } from './placement.js';
import { createBackup, parseRepo, tokenProblem } from './backup.js';
import { lookupWindow, lookupToWineFields, estimateLookupCost, formatCost } from './lookup.js';
import {
  lookupPrice, estimatePriceCost, currencyCode, priceToWineFields, withoutListing, withoutPriceSource, priceKey, isOwnPrice, priceable,
  duePrices, PRICE_FIELDS,
} from './pricelookup.js';
import { ABROAD, AT_WINERY, MORE_SHOPS, ROUGH_YEARS, SHOPS, WINERIES_ABROAD, shopPrice, wineryNames, wineTerms } from './shopprices.js';
import { resizeImage, resizeImageSet, ocrLabel, claudeReadLabel, terminateOcr, BOTTLE_SIZES } from './label.js';
import { barChart, proportionBars, dataTable, lineChart } from './charts.js';
import { toCSV, parseCSV, rowsToWines, readTextFile, HISTORY_EXPORT_COLUMNS } from './csv.js';
import { sanitizeBackup, sanitizeWine, isSafeImageDataUrl, cleanWindowSources, cleanValueSources, cleanHttpUrl, CONSUMED_REASONS } from './sanitize.js';
import { SAMPLE_WINES, SAMPLE_CONSUMED } from './sample.js';
import {
  sanitizeRacks, occupancy, renderStorageMap, renderRackEditor, findWineSlots,
  unplacedCount, trimSlotsToQuantity, repairSlots, importFromLocationText, slotKey, slotName, RACKS_SETTING,
} from './racks.js';
import { planToEvents, toICS, ICS_FILENAME, ICS_MIME, ICS_MODES } from './ics.js';
import {
  reconstructSeries, takeSnapshot, upsertSnapshot, sanitizeSnapshots, mergeSnapshots, SNAPSHOTS_KEY,
} from './valuehistory.js';
import { createNav, createScrollMemory, isDirty, markClean } from './sheets.js';

// ---------- Cross-tab sync ----------
// Every successful write tells the app's other open tabs, which reload their
// copy from the database. Writes that change a record also re-read it first
// (see freshWine), so a tab that hasn't caught up yet can't overwrite newer data.
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('cellarbook') : null;
const announce = (opts) => {
  try { channel?.postMessage({ type: 'changed', at: Date.now() }); } catch { /* closed */ }
  backup.schedule(opts).catch(() => {});
};
const WRITES = ['put', 'putMany', 'delete', 'deleteMany', 'clear', 'setSetting', 'replaceAll', 'deleteWine', 'putWineAndConsumed', 'clearCellar'];
const db = Object.fromEntries(Object.entries(rawDb).map(([k, f]) => [k, WRITES.includes(k)
  ? (...args) => f(...args).then((r) => { announce(); return r; })
  : f]));

// ---------- State ----------
// claudeConsent: "<version>|<ISO time>" once the user allowed sending label photos
// to Anthropic ('' = ask first). keyStorage: 'device' keeps the API key in the
// database; 'session' keeps it in this tab's sessionStorage only.
const DEFAULT_SETTINGS = Object.freeze({
  reader: 'auto', apiKey: '', model: 'claude-opus-5-5', currency: '$', theme: '', icsMode: 'quarterly', lookupAfterScan: '', shopPrices: '', shopsAbroad: '',
  claudeConsent: '', keyStorage: 'device',
});
const state = {
  wines: [],
  consumed: [],
  settings: { ...DEFAULT_SETTINGS },
  // Storage units and monthly value snapshots are kept out of `settings`: the
  // settings loop and bind() treat every value there as a string.
  racks: [],
  valueSnapshots: [],
  mapFind: null, // wine highlighted on the storage map ("Find in map")
  planBucket: 'thisQ',
  food: 'any',
};

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => new Date();
const money = (n) => (n || n === 0 ? `${state.settings.currency}${Math.round(n).toLocaleString()}` : '—');
/** Compact money for tiles: $1,234,567 → $1.2M (the full figure goes in a tooltip). */
const moneyShort = (n) => (Math.abs(n) >= 1e6
  ? `${state.settings.currency}${n.toLocaleString(undefined, { notation: 'compact', maximumFractionDigits: 1 })}`
  : money(n));
const plural = (n, one, many = `${one}s`) => `${Number(n).toLocaleString()} ${n === 1 ? one : many}`;
/** Stored days are local "YYYY-MM-DD": never parse them as UTC (a day early west of Greenwich). */
const localDate = (d) => parseLocalDate(d) || new Date(NaN);
const fmtDate = (d) => localDate(d).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
const isoDay = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

const TYPE_COLORS = Object.fromEntries(WINE_TYPES.map((t, i) => [t, `var(--type-${i + 1})`]));
/** Own-property lookup only, so a type such as "constructor" can't reach Object.prototype. */
const typeColor = (t) => (typeof t === 'string' && Object.hasOwn(TYPE_COLORS, t) ? TYPE_COLORS[t] : TYPE_COLORS.Red);
/** A stored photo, only if it is a plain base64 image data URL (never javascript:, http:, or quotes). */
const safePhoto = (w) => (isSafeImageDataUrl(w?.photo) ? w.photo : null);
/** Whole stars 0–5, whatever was stored. */
const clampRating = (n) => Math.max(0, Math.min(5, Math.round(Number(n) || 0)));
const num = (n) => (Number(n) || 0).toLocaleString();
const ICON_PATHS = {
  past: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 15h-2v-2h2zm0-4h-2V7h2z',
  late: 'M6 2h12v6l-4 4 4 4v6H6v-6l4-4-4-4zm2 2v3.2l4 4 4-4V4zm4 8.8-4 4V20h8v-3.2z',
  peak: 'M12 2l3 6.9 7.5.6-5.7 4.9 1.8 7.3L12 17.8 5.4 21.7l1.8-7.3L1.5 9.5 9 8.9z',
  ready: 'M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z',
  approaching: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm.5-13H11v6l5.2 3.2.8-1.3-4.5-2.7z',
  'too-young': 'M6 4h4v16H6zm8 0h4v16h-4z',
};
const icon = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON_PATHS[k]}"/></svg>`;

export function wineTitle(w) {
  return [w.producer, w.name].filter(Boolean).join(' ') || 'Untitled wine';
}
const vintageLabel = (w) => (w.vintage ? String(w.vintage) : 'NV');
const sizeHTML = (ml) => (sizeLabel(ml) ? ` <span class="bottle-size">${esc(sizeLabel(ml))}</span>` : '');
/** Escaped "Producer Name <span>vintage</span>" for row titles, with the bottle size when it isn't the usual one. */
const titleHTML = (w) => `${esc(wineTitle(w))} <span class="vintage">${esc(vintageLabel(w))}</span>${sizeHTML(w.sizeMl)}`;
/** `name` with an unusual bottle size after it, as plain text. */
const withSize = (name, ml) => [name, sizeLabel(ml)].filter(Boolean).join(', ');

// ---------- Storage helpers ----------
/** Toast a failed save. Quota errors already carry a friendly message from db.js. */
function dbError(err, what = 'save') {
  console.error(err);
  toast(isQuotaError(err) ? err.message : `Couldn’t ${what}: ${err?.message || err}`, true);
}
let persistAsked = false;
/** After the first thing the user saves, ask the browser not to evict our data. */
function askPersist() {
  if (persistAsked) return;
  persistAsked = true;
  persistStorage().catch(() => {});
}
// Fired by db.js when an older tab holds the database open during an upgrade.
window.addEventListener('cellarbook:db-blocked', () => {
  toast('Cellarbook is open in another tab. Close the other tabs to finish updating.', true);
});

// ---------- Boot ----------
async function init() {
  const [wines, consumed] = await Promise.all([db.all('wines'), db.all('consumed')]);
  state.wines = wines;
  state.consumed = consumed;
  for (const k of Object.keys(state.settings)) {
    state.settings[k] = await db.getSetting(k, state.settings[k]);
  }
  if (!ICS_MODES.includes(state.settings.icsMode)) state.settings.icsMode = 'quarterly';
  loadSessionKey();
  state.racks = sanitizeRacks(await db.getSetting(RACKS_SETTING, []));
  state.valueSnapshots = sanitizeSnapshots(await db.getSetting(SNAPSHOTS_KEY, []));
  // One value snapshot a month (a later start in the same month replaces it).
  // An empty cellar isn't recorded. Best effort: never blocks start-up.
  if (state.wines.some((w) => Number(w.quantity) > 0)) {
    const snaps = upsertSnapshot(state.valueSnapshots, takeSnapshot(state, today()));
    db.setSetting(SNAPSHOTS_KEY, snaps).then(() => { state.valueSnapshots = snaps; }, () => {});
  }
  applyTheme();
  setupNav();
  setupCellarFilters();
  setupAdd();
  setupSettings();
  setupRefBulk();
  setupBackup();
  setupCopyReminder();
  setupPrices();
  setupDrinkDialog();
  setupAskCard();
  setupTakeOut();
  setupHave();
  setupPicks();
  setupHistorySearch();
  setupPlanExport();
  setupMap();
  $$('[data-toggle-table]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.toggleTable;
    const t = $(`#table-${id}`);
    t.hidden = !t.hidden;
    b.textContent = t.hidden ? 'Show table' : 'Hide table';
    b.setAttribute('aria-expanded', String(!t.hidden));
  }));
  // Mobile browsers fire resize when the URL bar shows/hides while scrolling;
  // only redraw the charts when their width actually changed.
  window.addEventListener('resize', debounce(() => {
    if (currentView() === 'dashboard' && $('#chart-timeline').clientWidth !== lastChartWidth) renderCharts(inCellar(), today());
  }, 200));
  setupDialogs();
  setupToast();
  if (channel) channel.onmessage = debounce(() => reloadState().catch((err) => console.error(err)), 60);
  nav.start();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

// ---------- Automatic backup (js/backup.js) ----------
const BACKUP_KEY = 'githubBackup'; // the connection, key included; never part of a backup
const BACKUP_SETTINGS = ['currency', 'theme', 'icsMode', 'reader'];
/** What a backup holds. No keys, consents or anything that spends money. */
const backupData = ({ wines, consumed, racks, valueSnapshots, settings }) => ({
  app: 'cellarbook', version: 1, exportedAt: new Date().toISOString(), wines, consumed, racks, valueSnapshots,
  settings: Object.fromEntries(BACKUP_SETTINGS.map((k) => [k, settings[k]])),
});
/** Display settings from a backup, if they are ones the app offers. */
function backupSettings(s) {
  const out = {};
  if (!s || typeof s !== 'object') return out;
  if (typeof s.currency === 'string' && s.currency.trim().length <= 3) out.currency = s.currency.trim();
  if (['', 'light', 'dark'].includes(s.theme)) out.theme = s.theme;
  if (ICS_MODES.includes(s.icsMode)) out.icsMode = s.icsMode;
  if (['auto', 'claude', 'ocr', 'off'].includes(s.reader)) out.reader = s.reader;
  return out;
}
let backupConfig = null; // last seen connection, for display
const backup = createBackup({
  store: {
    get: () => rawDb.getSetting(BACKUP_KEY, null),
    set: async (cfg) => {
      if (cfg) await rawDb.setSetting(BACKUP_KEY, cfg); else await rawDb.delete('settings', BACKUP_KEY);
      backupConfig = cfg;
    },
  },
  // Read from the database, not this tab's memory: another tab may have changed it.
  collect: async () => {
    const [wines, consumed, racks, snaps, ...vals] = await Promise.all([
      rawDb.all('wines'), rawDb.all('consumed'), rawDb.getSetting(RACKS_SETTING, []), rawDb.getSetting(SNAPSHOTS_KEY, []),
      ...BACKUP_SETTINGS.map((k) => rawDb.getSetting(k, DEFAULT_SETTINGS[k])),
    ]);
    return backupData({ wines, consumed, racks: sanitizeRacks(racks), valueSnapshots: sanitizeSnapshots(snaps),
      settings: Object.fromEntries(BACKUP_SETTINGS.map((k, i) => [k, vals[i]])) });
  },
  onStatus: () => renderBackup(),
});

function backupStatus(cfg) {
  if (backup.progress()) return backup.progress();
  if (!cfg) return 'Off. Your cellar is stored only in this browser.';
  if (cfg.errorCode === 'offline') return `You’re offline. The latest changes will be backed up when you’re connected.${cfg.lastAt ? ` Last backup: ${agoText(cfg.lastAt)}.` : ''}`;
  if (cfg.error && cfg.errorCode !== 'choose') return `Not backing up: ${cfg.error}${cfg.lastAt ? ` Last backup: ${agoText(cfg.lastAt)}.` : ''}`;
  if (!cfg.linked) return `${cfg.errorCode === 'choose' ? cfg.error : `There is already a cellar backup in ${cfg.repo}.`} Restoring replaces what’s in this app. Replacing the backup keeps the old one as an earlier version.`;
  if (!cfg.lastAt) return `On, saving to ${cfg.repo}. The first backup happens when you add a wine.`;
  return `On, saving to ${cfg.repo}. Last backup: ${agoText(cfg.lastAt)}.`;
}
function agoText(iso) {
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (!(min >= 0)) return 'unknown';
  if (min < 1) return 'just now';
  if (min < 60) return `${plural(min, 'minute')} ago`;
  if (min < 24 * 60) return `${plural(Math.round(min / 60), 'hour')} ago`;
  return `${plural(Math.round(min / 1440), 'day')} ago`;
}
const backupNeedsYou = (cfg) => !!cfg && (['auth', 'write', 'missing', 'public', 'choose'].includes(cfg.errorCode)
  || (!!cfg.dirtySince && Date.now() - Date.parse(cfg.dirtySince) > 3 * 86400000));
async function renderBackup() {
  const cfg = await rawDb.getSetting(BACKUP_KEY, null).catch(() => null);
  backupConfig = cfg;
  const busy = !!backup.progress();
  const text = backupStatus(cfg);
  if ($('#backup-status').textContent !== text) $('#backup-status').textContent = text;
  $('#backup-connect').hidden = !!cfg;
  $('#backup-choose').hidden = !cfg || cfg.linked;
  $('#backup-linked').hidden = !cfg?.linked;
  $('#backup-off-row').hidden = !cfg;
  if (!cfg) $('#backup-versions').hidden = true;
  $$('#backup-panel button:not(#backup-off)').forEach((b) => { b.disabled = busy; });
  const warn = $('#backup-warning');
  warn.hidden = !backupNeedsYou(cfg);
  if (!warn.hidden) warn.querySelector('span').textContent = cfg.errorCode === 'choose' ? 'Automatic backup is paused: choose which cellar to keep.' : 'Your cellar isn’t being backed up.';
}
// ---------- Reminder to keep a copy (only without automatic backup) ----------
const COPY_KEY = 'savedCopy'; // { at, snoozedUntil }: when a backup file was last saved on this device
const COPY_EVERY = 30 * 86400000;
const SAMPLE_IDS = new Set(SAMPLE_WINES.map((w) => `${w.producer}|${w.name}|${w.vintage}`));
/** What to say, or '' when there is nothing worth reminding about. */
function copyReminder(saved, now = Date.now()) {
  const own = state.wines.filter((w) => !SAMPLE_IDS.has(`${w.producer}|${w.name}|${w.vintage}`));
  if (own.length < 3 || now < (saved?.snoozedUntil || 0)) return '';
  if (!saved?.at) return 'Your cellar is stored only on this device. If you lose it, or the browser clears its data, the cellar goes too.';
  if (now - saved.at < COPY_EVERY) return '';
  const changed = [...state.wines.map((w) => w.updatedAt), ...state.consumed.map((c) => c.date)].some((d) => Date.parse(d) > saved.at);
  return changed ? `You last saved a copy of your cellar ${agoText(new Date(saved.at).toISOString())}, and it has changed since.` : '';
}
async function renderCopyReminder() {
  const [cfg, saved] = await Promise.all([rawDb.getSetting(BACKUP_KEY, null), rawDb.getSetting(COPY_KEY, null)]).catch(() => [{}, null]);
  const text = cfg ? '' : copyReminder(saved);
  $('#copy-reminder').hidden = !text;
  $('#copy-reminder-text').textContent = text;
}
/** Save the full backup file: the share sheet on a phone that offers it for files, else a download. */
async function saveCopy() {
  const name = `cellar-backup-${isoDay()}.json`;
  const json = JSON.stringify(backupData(state));
  const file = new File([json], name, { type: 'application/json' });
  let shared = false;
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      shared = true;
    } catch (err) {
      if (err?.name === 'AbortError') return; // closed without saving: keep reminding
    }
  }
  if (!shared) download(name, json, 'application/json');
  await rawDb.setSetting(COPY_KEY, { at: Date.now() }).catch(() => {});
  await renderCopyReminder();
  toast(shared ? 'Copy saved' : `Saved ${name} to your downloads`);
}
/** Settings → Erase all inventory: every wine goes, once "yes" is typed. History and settings stay. */
function setupEraseInventory() {
  const dlg = $('#dlg-erase');
  const yes = $('#erase-yes');
  const go = $('#erase-go');
  const agreed = () => yes.value.trim().toLowerCase() === 'yes';
  $('#erase-inventory').addEventListener('click', () => {
    if (!state.wines.length) { toast('Your inventory is already empty'); return; }
    const n = state.wines.reduce((s, w) => s + Math.max(0, Number(w.quantity) || 0), 0);
    $('#erase-what').textContent = `This removes every wine from your cellar: ${plural(state.wines.length, 'wine')}, ${plural(n, 'bottle')}, with their photos and notes.`;
    yes.value = '';
    go.disabled = true;
    dlg.showModal();
    yes.focus();
  });
  yes.addEventListener('input', () => { go.disabled = !agreed(); });
  $('#erase-copy').addEventListener('click', saveCopy);
  $('#erase-cancel').addEventListener('click', () => dlg.close());
  $('#erase-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!agreed() || go.disabled) return;
    go.disabled = true;
    try {
      // A price check or lookup under way must not write a wine back afterwards.
      cancelLookup();
      priceRun?.ctrl.abort();
      await priceRun?.done;
      await db.clear('wines');
    } catch (err) {
      dbError(err, 'erase the inventory');
      go.disabled = false;
      return;
    }
    state.wines = [];
    state.mapFind = null;
    pickSkipped.clear();
    dlg.close();
    rerender();
    toast('Inventory erased');
  });
}
function setupCopyReminder() {
  $('#copy-save').addEventListener('click', saveCopy);
  $('#copy-later').addEventListener('click', async () => {
    const saved = await rawDb.getSetting(COPY_KEY, null).catch(() => null);
    await rawDb.setSetting(COPY_KEY, { ...saved, snoozedUntil: Date.now() + 14 * 86400000 }).catch(() => {});
    await renderCopyReminder();
    $('#dash-title').focus();
  });
}
/** Fetch a version and, once confirmed, replace this cellar with it. */
async function restoreFromGithub(commit) {
  try {
    const { data, done } = await backup.fetchVersion(commit);
    // Backups to it start only once its contents are safely in here.
    if (await restoreBackup(data, { after: done })) $('#backup-versions').hidden = true;
  } catch (err) {
    if (err?.code !== 'stopped') toast(`Couldn’t restore: ${err.message}`, true);
  }
  await renderBackup();
  backup.schedule().catch(() => {});
}
function setupBackup() {
  $('#backup-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const repo = parseRepo($('#backup-repo').value);
    const token = $('#backup-token').value.trim();
    const problem = repo ? tokenProblem(token) : 'Enter the repository as your-name/cellar-backup.';
    if (problem) {
      toast(problem, true);
      $(repo ? '#backup-token' : '#backup-repo').focus();
      return;
    }
    try {
      const r = await backup.connect({ token, repo });
      $('#backup-token').value = '';
      toast({ choose: 'Connected. There is a backup here already', waiting: 'Connected' }[r] || 'Connected and backed up');
    } catch (err) {
      toast(err.message, true);
    }
    await renderBackup();
    if (backupConfig) $('#backup-title').focus();
  });
  $('#backup-now').addEventListener('click', async () => {
    try {
      const r = await backup.backUpNow();
      toast({ same: 'Nothing has changed since the last backup', empty: 'Your cellar is empty, so the last backup was left as it is' }[r] || 'Backed up');
    } catch (err) { if (err?.code !== 'stopped') toast(err.message, true); }
    renderBackup();
  });
  $('#backup-choose-restore').addEventListener('click', () => restoreFromGithub());
  $('#backup-choose-replace').addEventListener('click', async () => {
    if (!state.wines.length && !state.consumed.length) { toast('Your cellar is empty: there is nothing to back up yet', true); return; }
    if (!confirm('Replace the backup on GitHub with the cellar in this app?\n\nThe current backup stays available as an earlier version.')) return;
    try { await backup.backUpNow({ takeOver: true }); toast('Backed up'); } catch (err) { if (err?.code !== 'stopped') toast(err.message, true); }
    renderBackup();
  });
  $('#backup-restore').addEventListener('click', async () => {
    try {
      const list = await backup.versions();
      if (!list.length) { toast('There are no backups yet', true); return; }
      $('#backup-version').replaceChildren(...list.map((v) => {
        const d = new Date(v.date);
        return new Option(`${Number.isNaN(+d) ? 'Unknown date' : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}: ${v.message.replace(/^Cellar backup: /, '')}`, v.commit);
      }));
      $('#backup-versions').hidden = false;
      $('#backup-version').focus();
    } catch (err) { toast(err.message, true); }
  });
  $('#backup-version-go').addEventListener('click', () => restoreFromGithub($('#backup-version').value));
  $('#backup-version-cancel').addEventListener('click', () => { $('#backup-versions').hidden = true; $('#backup-restore').focus(); });
  $('#backup-off').addEventListener('click', async () => {
    if (!confirm('Stop automatic backup and forget the access key?\n\nThe backups already on GitHub stay there.')) return;
    await backup.disconnect();
    await renderBackup();
    toast('Automatic backup is off');
    $('#backup-title').focus();
  });
  window.addEventListener('online', () => backup.schedule().catch(() => {}));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') backup.flush(); else backup.schedule().catch(() => {});
  });
  renderBackup();
  backup.schedule().catch(() => {}); // catch up on anything the last visit didn't get to save
}

/** Reload everything from the database (another tab changed it) and redraw in place. */
async function reloadState() {
  const [wines, consumed, racks, snaps] = await Promise.all([
    db.all('wines'), db.all('consumed'), db.getSetting(RACKS_SETTING, []), db.getSetting(SNAPSHOTS_KEY, []),
  ]);
  for (const k of Object.keys(state.settings)) state.settings[k] = await db.getSetting(k, state.settings[k]);
  if (!ICS_MODES.includes(state.settings.icsMode)) state.settings.icsMode = 'quarterly';
  loadSessionKey();
  state.wines = wines;
  state.consumed = consumed;
  state.racks = sanitizeRacks(racks);
  state.valueSnapshots = sanitizeSnapshots(snaps);
  applyTheme();
  rerender();
}

function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

// ---------- Routing ----------
const VIEWS = ['dashboard', 'cellar', 'add', 'history', 'settings'];
let lastView = null;
function currentView() {
  const v = (location.hash.replace('#', '') || 'dashboard').split('/')[0];
  return VIEWS.includes(v) ? v : 'dashboard';
}
function setupNav() {
  window.addEventListener('popstate', nav.arrived);
  window.addEventListener('hashchange', nav.arrived);
  // "Skip to content" is not a page of its own: following it as a link would open the dashboard.
  $('.skip-link')?.addEventListener('click', (e) => {
    e.preventDefault();
    const h = $(`#view-${currentView()} h1`);
    if (h) { h.tabIndex = -1; h.focus(); }
  });
}
const nav = createNav({
  win: window,
  isOpen: () => !!document.querySelector('dialog[open]'),
  closeTop: () => closeSheet(openSheets().at(-1)),
  closeAll: () => openSheets().reverse().every(closeSheet),
  route,
});
const scrolls = createScrollMemory();
let scrollKey = ''; // the page on screen, as scroll positions know it
/** Navigate; re-renders even when already on that view (no hashchange fires then). */
function go(view) {
  if (currentView() === view) { rerender(); return; }
  scrolls.forget(view); // sent there by something new: start at the top
  nav.navigate(`#${view}`);
}
function renderView(v) {
  if (v === 'dashboard') renderDashboard();
  if (v === 'cellar') renderCellar();
  if (v === 'add') renderAdd();
  if (v === 'history') renderHistory();
  if (v === 'settings') renderSettings();
}
function route({ back = false } = {}) {
  scrolls.save(scrollKey, window.scrollY);
  const v = currentView();
  const changed = v !== lastView;
  if (!isMapRoute()) state.mapFind = null; // "Find in map" lasts while the map is open
  const first = lastView === null;
  lastView = v;
  $$('.view').forEach((s) => { s.hidden = s.id !== `view-${v}`; });
  $$('.tabs a').forEach((a) => {
    if (a.dataset.view === v) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  renderView(v);
  const key = isMapRoute() ? 'cellar/map' : v;
  const moved = key !== scrollKey;
  scrollKey = key;
  if (changed) {
    // Land keyboard and screen-reader users at the new view's heading.
    if (!first) {
      const h = $(`#view-${v} h1`);
      if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
    }
  }
  // A tab comes back where it was left, and so does the list after Back from the map.
  if (changed || (back && moved)) window.scrollTo(0, scrolls.get(key));
}
/** Re-render the current view in place: keeps scroll position and keyboard focus. */
function rerender() {
  const sel = focusSelector(document.activeElement);
  renderView(currentView());
  if (sel && !document.querySelector('dialog[open]')) focusSel(sel);
}

// ---------- Focus helpers ----------
// Lists are re-rendered with innerHTML, so focus is remembered as a selector, not a node.
const FOCUS_KEYS = ['open', 'drink', 'inc', 'dec', 'bucket', 'food', 'edit', 'undo'];
function focusSelector(el) {
  if (!el || el === document.body || el.closest('dialog')) return null;
  if (el.id) return `#${CSS.escape(el.id)}`;
  // A storage-map slot: its unit and position (the map is redrawn on every change).
  const slot = el.closest('.rk-slot');
  const unit = slot?.closest('[data-rack-id]');
  if (slot && unit) return `[data-rack-id="${CSS.escape(unit.dataset.rackId)}"] .rk-slot[data-row="${Number(slot.dataset.row)}"][data-col="${Number(slot.dataset.col)}"]`;
  for (const k of FOCUS_KEYS) {
    const host = el.closest(`[data-${k}]`);
    if (host) {
      const scope = host.parentElement?.closest('[id]');
      return `${scope ? `#${CSS.escape(scope.id)} ` : ''}[data-${k}="${CSS.escape(host.dataset[k])}"]`;
    }
  }
  return null;
}
function focusSel(sel) {
  const el = sel && document.querySelector(sel);
  if (el && !el.disabled && el.getClientRects().length) { el.focus({ preventScroll: true }); return true; }
  return false;
}
let focusReturn = null;
/** Call before showModal(): remembers where focus goes back to when the sheet closes. */
function rememberOpener() {
  focusReturn = focusSelector(document.activeElement) || focusReturn;
}
function restoreFocus() {
  if (document.querySelector('dialog[open]')) return;
  const a = document.activeElement;
  if (a && a !== document.body && a.isConnected) return; // the browser's own restore worked
  if (!focusSel(focusReturn)) $(`#view-${currentView()} h1`)?.focus({ preventScroll: true });
}
function setupDialogs() {
  const wineDlg = $('#dlg-wine');
  const drinkDlg = $('#dlg-drink');
  // A backdrop click closes a sheet only if the press also started on the
  // backdrop, and never as the second click of a double click (a double click
  // on "Open" would otherwise close the sheet its first click opened).
  for (const d of [wineDlg, drinkDlg, $('#dlg-takeout'), $('#dlg-which'), $('#dlg-have')]) {
    d.addEventListener('pointerdown', (e) => { d.pressedOnBackdrop = onBackdrop(e); });
    d.addEventListener('click', (e) => { if (backdropClick(e)) closeSheet(d); });
  }
  wineDlg.addEventListener('close', () => { cancelSheetLookup(); setTimeout(restoreFocus, 0); });
  // Every sheet, however it is opened: tell the history code, and note what it opened with.
  const seen = new MutationObserver((changes) => {
    for (const d of new Set(changes.map((c) => c.target))) {
      const i = sheetOrder.indexOf(d);
      if (i >= 0) sheetOrder.splice(i, 1);
      if (d.open) { sheetOrder.push(d); markClean(d); }
    }
    nav.sync();
  });
  $$('dialog').forEach((d) => {
    seen.observe(d, { attributes: true, attributeFilter: ['open'] });
    // Chrome lets a second Esc or Android Back close a dialog without asking the page. Turned off:
    // Esc is handled below, and Android Back is then an ordinary Back.
    d.setAttribute('closedby', 'none');
    d.addEventListener('cancel', (e) => {
      if (e.target !== d) return; // a photo picker's own cancel
      e.preventDefault();
      closeSheet(d);
    });
  });
  document.addEventListener('keydown', (e) => {
    const top = openSheets().at(-1);
    if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing || !top) return;
    e.preventDefault();
    closeSheet(top);
  });
  // A link to another page of the app from inside a sheet.
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('dialog[open] a[href^="#"]');
    if (!a || e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
    e.preventDefault();
    if (openSheets().reverse().every(closeSheet)) nav.navigate(a.getAttribute('href'));
  });
}
const sheetOrder = []; // open sheets, the one on top last
const openSheets = () => sheetOrder.filter((d) => d.open);
/** True if this sheet may close: nothing typed in it, or the person agreed to discard it. */
function mayClose(dlg) {
  return !isDirty(dlg) || confirm(dlg.id === 'dlg-wine'
    ? 'Discard the changes you made to this wine?\n\nCancel keeps them here to finish.'
    : 'Discard what you entered?\n\nCancel keeps it here to finish.');
}
/** Close a sheet without saving, asking first if that would lose typing. True if it closed. */
function closeSheet(dlg) {
  if (!mayClose(dlg)) return false;
  dlg.close('cancel');
  return true;
}
function onBackdrop(e) {
  if (e.target !== e.currentTarget || !e.clientX) return false; // keyboard "clicks" have no coordinates
  const r = e.currentTarget.getBoundingClientRect();
  return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
}
function backdropClick(e) {
  const d = e.currentTarget;
  return onBackdrop(e) && d.pressedOnBackdrop && e.detail < 2;
}

// ---------- Dashboard ----------
function inCellar() {
  return state.wines.filter((w) => Number(w.quantity) > 0);
}

/** What bottles are worth together, how many of them have a price, and how many only the price paid. */
function valueOf(wines) {
  const out = { value: 0, priced: 0, atPaid: 0 };
  for (const w of wines) {
    const n = Math.max(0, Number(w.quantity) || 0);
    const v = Number(w.value) > 0 ? Number(w.value) : 0;
    const each = v || (Number(w.purchasePrice) > 0 ? Number(w.purchasePrice) : 0);
    if (!each) continue;
    out.value += n * each;
    out.priced += n;
    if (!v) out.atPaid += n;
  }
  return out;
}

function renderDashboard() {
  const now = today();
  const wines = inCellar();
  $('#dash-date').textContent = '';

  const bottles = wines.reduce((s, w) => s + Number(w.quantity), 0);
  // Also which bottles that figure covers, and which are only counted at what was paid.
  const { value, priced, atPaid } = valueOf(wines);
  const cover = [
    priced < bottles ? `${priced.toLocaleString()} of ${bottles.toLocaleString()} bottles priced` : '',
    atPaid ? `${atPaid === priced ? 'all' : atPaid.toLocaleString()} at the price you paid` : '',
    `${money(value / (priced || 1))} a bottle, estimated`,
  ].filter(Boolean).join('; ');
  const readyBottles = wines.filter((w) => ['ready', 'peak', 'late', 'past'].includes(readiness(w, now)))
    .reduce((s, w) => s + Number(w.quantity), 0);
  const yearStart = new Date(now.getFullYear(), 0, 1);
  const openedYear = state.consumed.filter((c) => localDate(c.date) >= yearStart).reduce((s, c) => s + (Number(c.qty) || 1), 0);

  // One sentence (a "ledger"); each figure keeps its .kpi wrapper and an exact label.
  const avg = avgRatingText(state.consumed.filter((c) => localDate(c.date) >= yearStart)).replace('avg ', 'average ');
  const fullValue = money(value);
  const shortValue = moneyShort(value);
  const valueTitle = fullValue !== shortValue ? ` title="${esc(fullValue)}"` : '';
  $('#kpis').innerHTML = `<p class="ledger">`
    + `<span class="kpi"><span class="kpi-value">${esc(bottles.toLocaleString())}</span> <span class="kpi-label sr-only">Bottles</span><span aria-hidden="true">${bottles === 1 ? 'bottle' : 'bottles'}</span> of <span class="kpi-sub">${esc(plural(wines.length, 'wine'))}</span></span>, `
    + (bottles && !priced ? '<span class="kpi">no prices yet, so no estimated value</span>. ' : `<span class="kpi">worth about <span class="kpi-value"${valueTitle}>${esc(shortValue)}${valueTitle ? `<span class="sr-only"> (${esc(fullValue)})</span>` : ''}</span><span class="kpi-label sr-only">Estimated value</span>`
    + `${bottles ? ` <span class="kpi-sub">(${esc(cover)})</span>` : ''}</span>. `)
    + `<span class="kpi"><span class="kpi-value">${esc(readyBottles.toLocaleString())}</span> <span class="kpi-label sr-only">Ready to drink</span><span aria-hidden="true">ready to drink</span>`
    + `${bottles ? `<span class="kpi-sub sr-only"> (${Math.round((readyBottles / bottles) * 100)}% of cellar)</span>` : ''}</span>; `
    + `<span class="kpi"><span class="kpi-value">${esc(openedYear.toLocaleString())}</span> <span class="kpi-label">opened in ${now.getFullYear()}</span>${avg ? ` <span class="kpi-sub">(${esc(avg)})</span>` : ''}</span>.`
    + `</p>`;

  $('#btn-ics').hidden = !wines.length;
  if (!state.wines.length) {
    $('#plan-tiles').innerHTML = '';
    $('#plan-list').innerHTML = `<div class="empty">
      <p><strong>Your cellar is empty.</strong> Photograph a label to add your first bottle, import a CSV, or explore with sample data.</p>
      <div class="btn-row"><a class="btn btn-primary" href="#add">Add a bottle</a><button class="btn" id="empty-sample">Load sample cellar</button><a class="btn" href="#settings" id="empty-restore">Restore a backup</a></div></div>`;
    $('#empty-sample').addEventListener('click', loadSample);
  } else {
    renderPlan(wines, now);
  }
  renderAskCard();
  renderPicks(wines, now);
  renderCharts(wines, now);
  renderCopyReminder();
}

function avgRatingText(list) {
  const rated = list.filter((c) => clampRating(c.rating));
  if (!rated.length) return '';
  return `avg ${(rated.reduce((s, c) => s + clampRating(c.rating), 0) / rated.length).toFixed(1)}★`;
}

function renderPlan(wines, now) {
  // The history log keeps this quarter's quota fixed after a bottle is opened.
  const plan = buildPlan(wines, now, { consumed: state.consumed });
  const { thisQ, nextQ } = plan.quarters;
  const labels = { overdue: 'Past window', thisQ: 'This quarter', nextQ: 'Next quarter', year: 'Within a year', later: 'Later' };
  const quarters = { thisQ: quarterLabel(thisQ), nextQ: quarterLabel(nextQ) };
  // Until the user picks a period: past-window bottles first (they need
  // opening now), else this quarter, else the first period with bottles.
  if (!state.planBucketChosen) {
    state.planBucket = plan.totals.overdue ? 'overdue'
      : plan.totals.thisQ ? 'thisQ'
        : PLAN_BUCKETS.find((b) => plan.totals[b.key])?.key || 'thisQ';
  }
  $('#plan-tiles').innerHTML = PLAN_BUCKETS.map((b) => {
    const sel = state.planBucket === b.key;
    const qtr = quarters[b.key];
    return `<button class="plan-tile tone-${b.key}" type="button" role="tab" id="plan-tab-${b.key}" aria-controls="plan-list"
      data-bucket="${b.key}" aria-selected="${sel}" tabindex="${sel ? 0 : -1}"${qtr ? ` title="${esc(qtr)}"` : ''}>
      <span class="plan-label">${esc(labels[b.key])}${qtr ? `<span class="sr-only"> (${esc(qtr)})</span>` : ''}</span>
      <span class="plan-count">${plan.totals[b.key].toLocaleString()}<small> ${plan.totals[b.key] === 1 ? 'bottle' : 'bottles'}</small></span>
    </button>`;
  }).join('');
  const select = (key, focus) => {
    state.planBucket = key;
    state.planBucketChosen = true;
    $$('#plan-tiles .plan-tile').forEach((t) => {
      const on = t.dataset.bucket === key;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      if (on && focus) t.focus();
    });
    renderPlanList(plan, now);
  };
  $$('#plan-tiles .plan-tile').forEach((t) => {
    t.addEventListener('click', () => select(t.dataset.bucket));
    t.addEventListener('keydown', (e) => {
      const keys = PLAN_BUCKETS.map((b) => b.key);
      const i = keys.indexOf(t.dataset.bucket);
      const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: keys.length - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      select(keys[(to + keys.length) % keys.length], true);
    });
  });
  renderPlanList(plan, now);
}

function renderPlanList(plan, now) {
  const list = $('#plan-list');
  list.setAttribute('aria-labelledby', `plan-tab-${state.planBucket}`);
  const items = plan.buckets[state.planBucket];
  if (!items.length) {
    const hint = {
      overdue: 'Nothing is past its window. Nice work.',
      thisQ: 'Nothing needs opening this quarter.',
      nextQ: 'Nothing is scheduled for next quarter.',
      year: 'Nothing is scheduled for these months.',
      later: 'Nothing to cellar long-term yet.',
    }[state.planBucket];
    list.innerHTML = `<p class="muted empty-inline">${hint}</p>`;
    return;
  }
  list.innerHTML = `<ul class="plan-items">${items.map((it) => planItem(it, now)).join('')}</ul>`;
  bindWineRows(list);
}

function planItem({ wine: w, count, due, window: win }, now) {
  const r = readiness(w, now);
  const y = now.getFullYear();
  const monthYear = (d) => d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
  // Separate short sentences, e.g. "Drink 2022–2026. Closes this year."
  const parts = [];
  const guess = roughWindow(w, win);
  if (state.planBucket === 'overdue') {
    parts.push(win.softTo ? `Window probably closed around ${win.to}${guess ? ' (estimated)' : ''}` : `Window closed ${win.to}`, 'Best enjoyed, shared or gifted soon');
  } else {
    parts.push(`Drink ${win.from}–${win.to}${guess ? ' (estimated)' : ''}`);
    if (windowEdge(win, now) === 'closing') parts.push(`Closes around the end of ${win.to}, so open it soon`);
    else if (win.to === y) parts.push('Closes this year');
    else if (win.to === y + 1) parts.push('Closes next year');
    else if (w.quantity > 1) parts.push(`About one every ${spacing(w, win, now)}`);
    if (state.planBucket === 'later') parts.push(`Next one around ${due.getFullYear() > y + 1 ? due.getFullYear() : monthYear(due)}`);
    else if (state.planBucket !== 'thisQ' && win.from > y) parts.push(`Ready from ${win.from}`);
  }
  const period = { overdue: 'soon', thisQ: 'this quarter', nextQ: 'next quarter', year: 'within a year', later: 'later' }[state.planBucket];
  const id = esc(w.id);
  return `<li class="plan-item" data-id="${id}">
    ${thumb(w)}
    <button class="row-main" data-open="${id}">
      <span class="row-title">${titleHTML(w)}</span>
      <span class="row-sub">${esc(parts.map((x) => `${x}.`).join(' '))}</span>
    </button>
    ${badge(r)}
    <span class="plan-qty"><strong>${num(count)}</strong> of ${num(w.quantity)}<span class="sr-only"> bottles to open ${period}</span></span>
    <button class="btn btn-sm" data-drink="${id}">Drank it<span class="sr-only">: ${esc(withSize(wineTitle(w), w.sizeMl))}</span></button>
  </li>`;
}

function spacing(w, win, now) {
  const start = Math.max(now.getTime(), new Date(win.from, 0, 1).getTime());
  // The window runs to the end of its last year (exclusive end: 1 Jan of the year after).
  const months = (new Date(win.to + 1, 0, 1) - start) / (30.4 * 864e5) / Math.max(1, Number(w.quantity) || 1);
  if (months < 1.5) return 'few weeks';
  if (months < 18) return `${Math.round(months)} months`;
  return `${Math.round(months / 12)} years`;
}

function thumb(w) {
  const photo = safePhoto(w);
  return photo
    ? `<img class="thumb" src="${esc(photo)}" alt="" loading="lazy" />`
    : `<span class="thumb thumb-ph" style="--c:${typeColor(w.type)}" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M9 2h6v5c0 2 2 3 2 7v7a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-7c0-4 2-5 2-7z"/></svg></span>`;
}

function badge(r) {
  return `<span class="badge badge-${esc(r)}">${icon(r)} ${esc(READINESS_LABELS[r])}</span>`;
}

// What to open tonight
function setupHistorySearch() {
  $('#h-search').addEventListener('input', debounce(renderHistory, 120));
}

// ---------- "How was it?" ----------
let askQuietUntil = 0; // after an answer, no other question for a while
const isSample = (w) => w.sample === true || SAMPLE_IDS.has(`${w.producer}|${w.name}|${w.vintage}`);
function renderAskCard() {
  const card = $('#ask-card');
  const own = new Set(state.wines.filter((w) => !isSample(w)).map((w) => w.id));
  const c = Date.now() < askQuietUntil ? null : askAbout(state.consumed, { now: today(), skip: (x) => !own.has(x.wineId) });
  if (c && !card.hidden && card.dataset.entry === c.id) return; // a note may be half typed
  card.hidden = !c;
  card.dataset.entry = c?.id || '';
  $('#ask-note').value = '';
  if (c) $('#ask-wine').textContent = `${c.wineLabel || 'Wine'}, ${localDate(c.date).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}`;
}
function setupAskCard() {
  const card = $('#ask-card');
  $('#ask-answers').innerHTML = ANSWERS.map(([k, label]) => `<button class="btn btn-sm" type="button" data-answer="${k}">${esc(label)}</button>`).join('');
  let busy = false;
  const settle = async (rating) => {
    if (busy) return;
    busy = true;
    try {
      // The entry may have been rated, edited or returned in another tab meanwhile.
      const cur = await db.get('consumed', card.dataset.entry);
      const note = $('#ask-note').value.trim();
      if (cur) {
        const next = { ...cur, notes: [cur.notes, note].filter(Boolean).join('\n') };
        if (rating) next.rating = rating; else next.noAsk = true;
        await db.put('consumed', next);
        state.consumed = state.consumed.map((x) => (x.id === next.id ? next : x));
        if (rating || note) toast(rating ? `Saved: ${plural(rating, 'star')}${note ? ' and your note' : ''}. You can change it in History.` : 'Note saved.');
      }
      askQuietUntil = Date.now() + 3 * 3600000;
      $('#dash-title').tabIndex = -1;
      $('#dash-title').focus({ preventScroll: true });
      rerender();
    } catch (err) {
      dbError(err, 'save that');
    } finally {
      busy = false;
    }
  };
  $('#ask-answers').addEventListener('click', (e) => {
    const a = ANSWERS.find(([k]) => k === e.target.closest('[data-answer]')?.dataset.answer);
    if (a) settle(a[2]);
  });
  $('#ask-close').addEventListener('click', () => settle(0));
  // An app left open on the dashboard counts as visited again when it is brought back.
  document.addEventListener('visibilitychange', () => { if (!document.hidden && currentView() === 'dashboard') renderAskCard(); });
}

function setupPicks() {
  // Built once so a click doesn't rebuild the chip the keyboard focus is on.
  $('#food-chips').innerHTML = FOODS.map(([k, label]) => `<button class="chip" type="button" aria-pressed="${state.food === k}" data-food="${esc(k)}">${esc(label)}</button>`).join('');
  $('#food-chips').addEventListener('click', (e) => {
    const c = e.target.closest('[data-food]');
    if (!c) return;
    state.food = c.dataset.food;
    $$('#food-chips .chip').forEach((x) => x.setAttribute('aria-pressed', String(x === c)));
    pickSkipped.clear();
    pickKept = false;
    renderPicks(inCellar(), today());
  });
  $('#pick-people').addEventListener('change', () => { pickSkipped.clear(); pickKept = false; renderPicks(inCellar(), today()); });
}

const pickSkipped = new Set(); // "Not this one", until the app is reopened or the question changes
let morePicks = false;
function renderPicks(wines, now) {
  const opts = { food: state.food, people: Number($('#pick-people').value) || 2, now };
  let picks = pickTonight(wines, { ...opts, skip: pickSkipped });
  if (!picks.length && pickSkipped.size) { // been through them all: start again
    picks = pickTonight(wines, opts);
    if (picks.length) pickSkipped.clear();
  }
  const host = $('#picks');
  $('.pick-note').hidden = !picks.length;
  if (!picks.length) {
    renderEarlyPick(host, wines, opts);
    return;
  }
  host.innerHTML = picks.map((p, i) => {
    const w = p.wine;
    const id = esc(w.id);
    const where = [w.location, w.bin].filter(Boolean).join(', ');
    if (i) {
      return `<li class="pick" data-id="${id}" ${morePicks ? '' : 'hidden'}>
        ${thumb(w)}
        <button class="row-main" data-open="${id}">
          <span class="row-title">${titleHTML(w)}</span>
          <span class="row-sub">${esc([w.varietal || w.type, where].filter(Boolean).join(', '))}</span>
          <span class="row-sub">${badge(p.readiness)}${p.match ? ' <span class="match">Classic match</span>' : ''}</span>
        </button>
        <button class="btn btn-sm" data-drink="${id}">Drank it<span class="sr-only">: ${esc(withSize(wineTitle(w), w.sizeMl))}</span></button>
      </li>`;
    }
    return `<li class="pick pick-main" data-id="${id}">
      ${thumb(w)}
      <div class="pick-body">
        <button class="row-main" data-open="${id}"><span class="row-title">${titleHTML(w)}</span></button>
        <p class="pick-where">${esc([where, plural(Number(w.quantity), 'bottle')].filter(Boolean).join(', '))}</p>
        <p class="pick-why">${esc(pickReason(p, opts))}</p>
        <p class="muted small">${esc(servingTip(w, now))}</p>
        <div class="btn-row">
          <button class="btn btn-primary" data-drink="${id}">Drank it<span class="sr-only">: ${esc(withSize(wineTitle(w), w.sizeMl))}</span></button>
          ${picks.length > 1 ? '<button class="btn" type="button" data-pick-next>Not this one</button>' : ''}
        </div>
      </div>
    </li>`;
  }).join('') + (picks.length > 1 ? `<li class="pick-more"><button class="btn-text" type="button" data-pick-more aria-expanded="${morePicks}">${morePicks ? 'Hide other ideas' : `${plural(picks.length - 1, 'other idea')}`}</button></li>` : '');
  bindWineRows(host);
  host.querySelector('[data-pick-next]')?.addEventListener('click', () => {
    pickSkipped.add(picks[0].wine.id);
    renderPicks(inCellar(), today());
    host.querySelector('[data-pick-next], .pick-main [data-drink]')?.focus();
  });
  host.querySelector('[data-pick-more]')?.addEventListener('click', () => {
    morePicks = !morePicks;
    renderPicks(inCellar(), today());
    host.querySelector('[data-pick-more]')?.focus();
  });
}

let pickKept = false; // "Keep it, show nothing", until the question changes
/** Nothing ready suits: the closest bottle that will, marked as not ready, or what to look for instead. */
function renderEarlyPick(host, wines, opts) {
  if (!wines.length) { host.innerHTML = '<li class="muted empty-inline">Add bottles to get suggestions.</li>'; return; }
  const early = pickEarly(wines, opts);
  const left = pickKept ? [] : early.filter((w) => !pickSkipped.has(w.id));
  if (!left.length) {
    host.innerHTML = `<li class="empty-inline pick-none" tabindex="-1">${esc(nothingSuits(early.length, opts))}</li>`;
    return;
  }
  const w = left[0];
  const id = esc(w.id);
  const where = [w.location, w.bin].filter(Boolean).join(', ');
  host.innerHTML = `<li class="pick pick-main pick-early" data-id="${id}">
    ${thumb(w)}
    <div class="pick-body">
      <p class="pick-early-note">Nothing ready suits this. The closest you have is not ready yet:</p>
      <button class="row-main" data-open="${id}"><span class="row-title">${titleHTML(w)}</span></button>
      <p>${badge('too-young')}</p>
      <p class="pick-where">${esc([where, plural(Number(w.quantity), 'bottle')].filter(Boolean).join(', '))}</p>
      <p class="pick-why">${esc(earlyReason(w, opts))}</p>
      <div class="btn-row">
        <button class="btn" type="button" data-pick-keep>Keep it, show nothing</button>
        ${left.length > 1 ? '<button class="btn" type="button" data-pick-next>Not this one</button>' : ''}
        <button class="btn btn-ghost" data-drink="${id}">Drank it anyway<span class="sr-only">: ${esc(withSize(wineTitle(w), w.sizeMl))}</span></button>
      </div>
    </div>
  </li>`;
  bindWineRows(host);
  const again = (sel) => { renderPicks(inCellar(), today()); host.querySelector(sel)?.focus(); };
  host.querySelector('[data-pick-keep]').addEventListener('click', () => { pickKept = true; again('.pick-none'); });
  host.querySelector('[data-pick-next]')?.addEventListener('click', () => { pickSkipped.add(w.id); again('[data-pick-next], [data-pick-keep]'); });
}

let lastChartWidth = 0;
function renderCharts(wines, now) {
  lastChartWidth = $('#chart-timeline').clientWidth;
  // Composition by type
  const mix = WINE_TYPES.map((t) => ({
    label: t,
    value: wines.filter((w) => (w.type || 'Red') === t).reduce((s, w) => s + Number(w.quantity), 0),
    color: typeColor(t),
  })).sort((a, b) => b.value - a.value);
  proportionBars($('#chart-mix'), mix);

  // Window closing timeline
  const byYear = bottlesByDrinkBy(wines, now);
  const y0 = now.getFullYear();
  const series = [];
  if (byYear.length) {
    const pastCount = byYear.filter(([y]) => y < y0).reduce((s, [, c]) => s + c, 0);
    if (pastCount) series.push({ label: 'Past', value: pastCount, tone: 'past', tip: `<strong>Past window</strong><br>${num(pastCount)} bottles, best enjoyed, shared or gifted soon.` });
    const last = Math.max(y0, ...byYear.map(([y]) => y));
    const lastShown = Math.min(last, y0 + 24);
    for (let y = y0; y <= lastShown; y++) {
      const c = byYear.filter(([yy]) => (y === lastShown ? yy >= y : yy === y)).reduce((s, [, n]) => s + n, 0);
      const label = y === lastShown && last > lastShown ? `${y}+` : String(y);
      series.push({ label, value: c, tone: y === y0 ? 'now' : undefined, tip: `<strong>${esc(label)}</strong><br>${num(c)} bottle${c === 1 ? '' : 's'} reach the end of their window` });
    }
  }
  barChart($('#chart-timeline'), series, { emptyText: 'Add bottles to see when their windows close.' });
  dataTable($('#table-timeline'), ['Window closes', 'Bottles'], series.map((s) => [s.label, s.value]));

  // Opened per month
  const months = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({ d, label: d.toLocaleDateString(undefined, { month: 'short' }), value: 0 });
  }
  for (const c of state.consumed) {
    const d = localDate(c.date);
    const m = months.find((x) => x.d.getFullYear() === d.getFullYear() && x.d.getMonth() === d.getMonth());
    if (m) m.value += (Number(c.qty) || 1);
  }
  months.forEach((m) => { m.tip = `<strong>${esc(m.d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }))}</strong><br>${num(m.value)} opened`; });
  barChart($('#chart-opened'), months, { height: 180, unit: 'opened', emptyText: 'Bottles you open will show up here.' });
  dataTable($('#table-opened'), ['Month', 'Bottles opened'], months.map((m) => [m.d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), m.value]));

  renderValueChart(now);
}

/** "Value over time": reconstructed months, overlaid with recorded snapshots; this month is always live. */
function renderValueChart(now) {
  const snaps = upsertSnapshot(state.valueSnapshots, takeSnapshot(state, now));
  const vs = mergeSnapshots(reconstructSeries(state.wines, state.consumed, { months: 24, today: now }), snaps);
  const monthLabel = (m, long = false) => new Date(Number(m.slice(0, 4)), Number(m.slice(5)) - 1, 1)
    .toLocaleDateString(undefined, long ? { month: 'long', year: 'numeric' } : { month: 'short', year: '2-digit' });
  const hasInvested = vs.some((p) => p.invested > 0);
  const source = (p) => (p.source === 'snapshot' ? 'Recorded' : 'Estimated');
  // Axis ticks: compact from five figures up ($12.5K), so the labels stay short on a phone.
  const tick = (v) => (v >= 10000
    ? `${state.settings.currency}${v.toLocaleString(undefined, { notation: 'compact', maximumFractionDigits: 1 })}`
    : money(v));
  lineChart($('#chart-value'), vs.map((p) => ({
    label: monthLabel(p.month),
    values: p,
    tip: `<strong>${esc(monthLabel(p.month, true))}</strong><br>Value: ${esc(money(p.value))}`
      + (hasInvested ? `<br>Invested: ${esc(money(p.invested))}` : '')
      + `<br>${esc(plural(p.bottles, 'bottle'))}<br><small>${source(p)}</small>`,
  })), {
    series: [
      { key: 'value', label: 'Value', cls: 'line-value', area: true },
      ...(hasInvested ? [{ key: 'invested', label: 'Invested', cls: 'line-invested' }] : []),
    ],
    format: tick,
    name: 'Cellar value by month',
    emptyText: 'Add bottles with a price or value to see this.',
  });
  // dataTable escapes every cell.
  dataTable($('#table-value'), ['Month', 'Bottles', 'Value', 'Invested', 'Source'],
    vs.map((p) => [monthLabel(p.month, true), p.bottles, money(p.value), money(p.invested), source(p)]));
}

// ---------- Calendar export (drink plan → .ics) ----------
/** The events "Add to calendar" downloads: the same plan (and history) as the dashboard tiles. */
function planEvents(now = today()) {
  const mode = ICS_MODES.includes(state.settings.icsMode) ? state.settings.icsMode : 'quarterly';
  return planToEvents(inCellar(), now, { consumed: state.consumed, mode });
}
function setupPlanExport() {
  $('#btn-ics').addEventListener('click', () => {
    const events = planEvents();
    if (!events.length) { toast('Nothing to schedule in the next year.'); return; }
    download(ICS_FILENAME, toICS(events, { now: new Date() }), ICS_MIME);
    toast(`${plural(events.length, 'reminder')} downloaded. Open the file to add ${events.length === 1 ? 'it' : 'them'} to your calendar.`);
  });
}

// ---------- Cellar ----------
function setupCellarFilters() {
  $('#f-type').insertAdjacentHTML('beforeend', WINE_TYPES.map((t) => `<option>${esc(t)}</option>`).join(''));
  ['#f-search', '#f-type', '#f-ready', '#f-loc', '#f-sort', '#f-gone', '#f-group'].forEach((s) => $(s).addEventListener('input', renderCellarList));
}

const isMapRoute = () => location.hash.startsWith('#cellar/map');

function renderCellar() {
  const map = isMapRoute();
  $('#cellar-map').hidden = !map;
  $('#wine-list').hidden = map;
  $('#view-cellar .filters').hidden = map;
  $$('#cellar-layout [data-layout]').forEach((a) => {
    if ((a.dataset.layout === 'map') === map) a.setAttribute('aria-current', 'true');
    else a.removeAttribute('aria-current');
  });
  const locs = [...new Set(state.wines.map((w) => w.location).filter(Boolean))].sort();
  const cur = $('#f-loc').value;
  $('#f-loc').innerHTML = '<option value="">All locations</option>' + locs.map((l) => `<option value="${esc(l)}" ${l === cur ? 'selected' : ''}>${esc(l)}</option>`).join('');
  if (map) { renderCellarCount(); renderMap(); } else renderCellarList();
}

function renderCellarCount() {
  const bottles = state.wines.reduce((s, w) => s + Math.max(0, Number(w.quantity) || 0), 0);
  $('#cellar-count').textContent = `${plural(bottles, 'bottle')} of ${plural(state.wines.filter((w) => w.quantity > 0).length, 'wine')}`;
}

// ---------- Storage map (#cellar/map) ----------
let rackEditor = null;
let findFocusPending = false;
/**
 * Slots from findWineSlots() as "Basement A · B4, B5, B6 and 3 more; Fridge · 1-2".
 * Plain text: callers escape it or set it with textContent.
 */
function slotSummary(where, max = 3) {
  const groups = new Map();
  for (const s of where) {
    if (!groups.has(s.rackId)) groups.set(s.rackId, { name: s.rack?.name || 'Unit', at: [] });
    groups.get(s.rackId).at.push(slotName(s.rack, s.row, s.col));
  }
  return [...groups.values()].map(({ name, at }) => `${name} · ${at.slice(0, max).join(', ')}${at.length > max ? ` and ${at.length - max} more` : ''}`).join('; ');
}

function renderMap() {
  const wines = inCellar();
  const find = state.mapFind ? wines.find((w) => w.id === state.mapFind) : null;
  const host = $('#map-host');
  if (!state.racks.length) {
    host.innerHTML = '<p class="empty">No storage units yet. Add a rack, fridge, shelf or box below, or create them from the locations you’ve typed.</p>';
    $('#map-edit').open = true;
  } else {
    const view = renderStorageMap(host, state.racks, wines, {
      highlightWineId: find?.id ?? null,
      onSlotClick: ({ rack, row, col, entry, label }) => {
        if (!entry) { toast(`${label} is empty`); return; }
        state.mapFind = entry.wine.id;
        openWine(entry.wine.id, null, { slot: { rackId: rack.id, row, col } });
      },
      onPlace: placeAllUnplaced,
    });
    // Lets focusSelector() find a slot again after a redraw.
    for (const { rack, view: v } of view.racks) v.root.parentElement.dataset.rackId = rack.id;
    if (findFocusPending && find) {
      findFocusPending = false;
      // After route() has finished moving focus to the view heading.
      setTimeout(() => {
        const b = $('#map-host .rk-slot.is-hl');
        if (!b) return;
        b.focus({ preventScroll: true });
        b.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      }, 0);
    }
  }
  const found = $('#map-found');
  found.hidden = !find;
  found.replaceChildren();
  if (find) {
    const where = findWineSlots(find, state.racks);
    const loose = unplacedCount(find);
    const text = document.createElement('span');
    text.textContent = `${withSize(`${wineTitle(find)} ${vintageLabel(find)}`, find.sizeMl)}: ${where.length ? slotSummary(where, 24) : 'not placed'}`
      + (where.length && loose ? ` · ${plural(loose, 'bottle')} not placed` : '');
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'btn-text';
    clear.id = 'map-clear';
    clear.textContent = 'Clear';
    clear.addEventListener('click', () => { state.mapFind = null; renderMap(); $('#view-toggle-map').focus(); });
    found.append(text, clear);
  }
  if (!rackEditor) {
    rackEditor = renderRackEditor($('#racks-editor'), state.racks, {
      wines: state.wines,
      onChange: async (racks, info) => {
        // A unit renamed: wines whose location named it say the new name too.
        const renamed = info?.action === 'update' && info.rack
          ? renameInLocations(state.wines, state.racks, info.rack.id, info.rack.name).map((w) => ({ ...w, updatedAt: new Date().toISOString() })) : [];
        try {
          await saveRacks(racks, renamed);
          if (renamed.length) toast(`Location updated to ${info.rack.name} for ${plural(renamed.length, 'wine')}`);
        } catch (err) {
          dbError(err, 'save the storage units');
        }
        rerender(); // redraws the map, and the editor from state (undoing a failed change)
      },
    });
  } else {
    rackEditor.update(state.racks, state.wines);
  }
}

/**
 * Save the storage units, plus any wines whose slots change with them, and
 * un-place bottles whose unit was deleted or shrunk. State changes only after
 * both writes succeed; if the wines can't be saved, the units are put back.
 */
async function saveRacks(racks, changedWines = []) {
  const clean = sanitizeRacks(racks);
  const changed = new Map(changedWines.map((w) => [w.id, w]));
  for (const f of repairSlots(clean, state.wines.map((w) => changed.get(w.id) || w))) changed.set(f.id, f);
  const wines = [...changed.values()];
  const prev = state.racks;
  await db.setSetting(RACKS_SETTING, clean);
  if (wines.length) {
    try {
      await db.putMany('wines', wines);
    } catch (err) {
      await db.setSetting(RACKS_SETTING, prev).catch(() => {});
      throw err;
    }
  }
  state.racks = clean;
  wines.forEach(setWine);
}

async function placeAllUnplaced() {
  const occ = occupancy(state.racks, state.wines);
  const now = new Date().toISOString();
  const changed = [];
  const loose = inCellar().filter((w) => unplacedCount(w));
  const away = loose.filter((w) => storedElsewhere(w, state.racks));
  const awayToo = !away.length || confirm(elsewhereQuestion(away));
  for (const w of loose) {
    const n = unplacedCount(w);
    if (!awayToo && away.includes(w)) continue;
    const placed = placeByLocation(w, state.racks, occ, n);
    if (!placed.length) continue;
    const next = { ...w, slots: [...(w.slots || []), ...placed], updatedAt: now };
    placed.forEach((s, i) => occ.set(slotKey(s), { wine: next, index: (w.slots || []).length + i }));
    changed.push(next);
  }
  if (!changed.length) {
    if (awayToo || away.length < loose.length) toast('No free slots left where these bottles belong. Add a unit or make one bigger.', true);
    return;
  }
  try {
    await db.putMany('wines', changed);
  } catch (err) {
    dbError(err, 'place the bottles');
    return;
  }
  changed.forEach(setWine);
  rerender();
  const left = inCellar().reduce((s, w) => s + (!awayToo && away.some((x) => x.id === w.id) ? 0 : unplacedCount(w)), 0);
  toast(`Placed bottles of ${plural(changed.length, 'wine')}${left ? ` · ${plural(left, 'bottle')} didn’t fit` : ''}`);
}

const elsewhereQuestion = (wines) => {
  const n = wines.reduce((s, w) => s + unplacedCount(w), 0);
  const places = [...new Set(wines.map((w) => `“${w.location}”`))];
  return `${plural(n, 'bottle')} ${n === 1 ? 'has' : 'have'} a location that isn’t one of your storage units: ${listText(places.length > 3 ? [...places.slice(0, 3), 'others'] : places)}. Place ${n === 1 ? 'it' : 'them'} on the map anyway?`;
};

/**
 * New slots for `count` more bottles of `w` (none when there are no units),
 * never in a unit its location contradicts. More bottles of a wine that is kept
 * somewhere off the map stay off it too, unless the person `asked`.
 */
function placeNew(w, count, { asked = false } = {}) {
  if (!state.racks.length || !(count > 0) || (!asked && storedElsewhere(w, state.racks))) return [];
  return placeByLocation(w, state.racks, occupancy(state.racks, state.wines.filter((x) => x.id !== w.id)), count);
}

function setupMap() {
  // Migration from free-text locations: only ever a suggestion, never automatic.
  $('#rack-suggest').addEventListener('click', async () => {
    const { racks, placements, unplaced } = importFromLocationText(state.wines, { existing: state.racks });
    if (!racks.length) { toast('Every location already has a unit, or no bottles have a location.'); return; }
    const n = [...placements.values()].reduce((s, p) => s + p.length, 0);
    if (!confirm(`Create ${racks.map((r) => `${r.name} (${r.rows}×${r.cols})`).join(', ')} and place ${plural(n, 'bottle')}?`
      + (unplaced ? ` ${plural(unplaced, 'bottle')} won’t fit.` : ''))) return;
    const now = new Date().toISOString();
    const changed = state.wines.filter((w) => placements.has(w.id)).map((w) => ({ ...w, slots: placements.get(w.id), updatedAt: now }));
    try {
      await saveRacks([...state.racks, ...racks], changed);
    } catch (err) {
      dbError(err, 'create the units');
      return;
    }
    rerender();
    toast(`Created ${plural(racks.length, 'unit')}`);
  });
}

function renderCellarList() {
  const now = today();
  const qText = $('#f-search').value.trim();
  const type = $('#f-type').value;
  const ready = $('#f-ready').value;
  const loc = $('#f-loc').value;
  const sort = $('#f-sort').value;
  const showGone = $('#f-gone').checked;

  let list = state.wines.filter((w) => showGone || Number(w.quantity) > 0);
  if (qText) list = searchWines(list, qText, state.consumed);
  if (type) list = list.filter((w) => w.type === type);
  if (loc) list = list.filter((w) => w.location === loc);
  if (ready) {
    list = list.filter((w) => {
      const r = readiness(w, now);
      return ready === 'drink' ? ['past', 'late', 'peak', 'ready'].includes(r) : r === ready;
    });
  }
  const key = {
    urgency: (w) => (Number(w.quantity) > 0 ? nextOpenDate(w, now, { consumed: state.consumed })?.getTime() ?? Infinity : Infinity),
    drinkBy: (w) => effectiveWindow(w, now).to,
    producer: (w) => wineTitle(w).toLowerCase(),
    vintage: (w) => Number(w.vintage) || 9999,
    value: (w) => -(Number(w.value) || Number(w.purchasePrice) || 0),
    added: (w) => -(new Date(w.createdAt).getTime() || 0),
  }[sort];
  list.sort((a, b) => { const x = key(a); const y = key(b); return x < y ? -1 : x > y ? 1 : 0; });

  renderCellarCount();
  // What the search or filters add up to.
  const total = $('#list-total');
  total.hidden = !(list.length && (qText || type || ready || loc));
  if (!total.hidden) {
    const n = list.reduce((s, w) => s + Math.max(0, Number(w.quantity) || 0), 0);
    const v = valueOf(list);
    total.textContent = `${plural(n, 'bottle')} of ${plural(list.length, 'wine')} shown${v.value ? `, worth about ${money(v.value)}${v.priced < n ? ` (${num(v.priced)} of ${num(n)} bottles priced)` : ''}` : ''}.`;
  }

  let html;
  if (!list.length) {
    const finished = !showGone && qText ? searchWines(state.wines.filter((w) => !(Number(w.quantity) > 0)), qText, state.consumed).length : 0;
    html = `<li class="empty">${state.wines.length
      ? `No wines match these filters. <button type="button" class="btn-text" data-clear-filters>Clear filters</button>${finished ? `<p>${esc(plural(finished, 'finished wine'))} ${finished === 1 ? 'matches' : 'match'}. <button type="button" class="btn-text" data-show-gone>Show finished</button></p>` : ''}`
      : 'No bottles yet. <a href="#add">Add your first one</a>.'}</li>`;
  } else if ($('#f-group').checked) {
    const groups = new Map();
    for (const w of list) {
      const k = w.location || '';
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(w);
    }
    const keys = [...groups.keys()].sort((a, b) => (!a) - (!b) || a.localeCompare(b));
    html = keys.map((k) => {
      const ws = groups.get(k);
      const n = ws.reduce((s, w) => s + Math.max(0, Number(w.quantity) || 0), 0);
      return `<li class="group-head"><h2>${esc(k || 'No location')} <span>${num(n)} bottle${n === 1 ? '' : 's'}, ${num(ws.length)} wine${ws.length === 1 ? '' : 's'}</span></h2></li>
        ${ws.map((w) => wineRow(w, now)).join('')}`;
    }).join('');
  } else {
    html = list.map((w) => wineRow(w, now)).join('');
  }
  $('#wine-list').innerHTML = html;
  $('#wine-list [data-clear-filters]')?.addEventListener('click', () => {
    $('#f-search').value = ''; $('#f-type').value = ''; $('#f-ready').value = ''; $('#f-loc').value = '';
    renderCellarList();
  });
  $('#wine-list [data-show-gone]')?.addEventListener('click', () => { $('#f-gone').checked = true; renderCellarList(); $('#f-search').focus(); });
  bindWineRows($('#wine-list'));
}

function wineRow(w, now) {
  const r = readiness(w, now);
  const win = effectiveWindow(w, now);
  const gone = !(Number(w.quantity) > 0);
  const next = gone ? null : nextOpenDate(w, now, { consumed: state.consumed });
  const sub = [w.varietal || w.type, [w.appellation, w.region].filter(Boolean)[0]].filter(Boolean).join(', ');
  const where = [w.location, w.bin].filter(Boolean).join(', ');
  const id = esc(w.id);
  const nextText = next ? ` Next bottle by ${next.toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}.` : '';
  return `<li class="wine-row ${gone ? 'is-gone' : ''}" data-id="${id}">
    ${thumb(w)}
    <button class="row-main" data-open="${id}">
      <span class="row-title"><i class="type-dot" style="background:${typeColor(w.type)}" title="${esc(w.type)}"></i>${titleHTML(w)}</span>
      <span class="row-sub">${esc(sub)}</span>
      <span class="row-sub">${where ? `<span class="where">${esc(where)}</span> ` : ''}${esc(`Drink ${win.from}–${win.to}`)}${roughWindow(w, win) ? ' <span class="win-est" title="Estimated window">(estimated)</span>' : ''}.${esc(nextText)}</span>
    </button>
    ${gone ? '<span class="badge badge-gone">Finished</span>' : badge(r)}
    <div class="qty" role="group" aria-label="Bottles of ${esc(withSize(wineTitle(w), w.sizeMl))}">
      <button class="qty-btn" type="button" data-dec="${id}" aria-label="Take a bottle out" title="Take a bottle out" ${gone ? 'disabled' : ''}>−</button>
      <span class="qty-n">${num(w.quantity)}<span class="sr-only"> in cellar</span></span>
      <button class="qty-btn" type="button" data-inc="${id}" aria-label="Add a bottle" title="Add a bottle">+</button>
    </div>
    <button class="btn btn-sm" type="button" data-drink="${id}" ${gone ? 'disabled' : ''}>Drank it<span class="sr-only">: ${esc(withSize(wineTitle(w), w.sizeMl))}</span></button>
  </li>`;
}

function bindWineRows(root) {
  $$('[data-open]', root).forEach((b) => b.addEventListener('click', () => openWine(b.dataset.open)));
  $$('[data-drink]', root).forEach((b) => b.addEventListener('click', () => quickDrink(b.dataset.drink)));
  $$('[data-inc]', root).forEach((b) => b.addEventListener('click', () => changeQty(b.dataset.inc, 1)));
  $$('[data-dec]', root).forEach((b) => b.addEventListener('click', () => openDrink(b.dataset.dec)));
}

/** Replace a wine in state (after its write succeeded). */
function setWine(w) {
  const i = state.wines.findIndex((x) => x.id === w.id);
  if (i >= 0) state.wines[i] = w; else state.wines.push(w);
}

/** The wine as stored now (another tab may have changed it), or null. */
async function freshWine(id) {
  try {
    return (await db.get('wines', id)) || null;
  } catch {
    return null;
  }
}

async function changeQty(id, delta) {
  if (!state.wines.some((x) => x.id === id)) return false;
  const w = await freshWine(id);
  if (!w) { await reloadState(); return false; } // deleted in another tab
  if (delta > 0 && (Number(w.quantity) || 0) >= MAX_BOTTLES) { toast(`At most ${MAX_BOTTLES.toLocaleString()} bottles of one wine.`, true); return false; }
  const next = { ...w, quantity: Math.min(MAX_BOTTLES, Math.max(0, (Number(w.quantity) || 0) + delta)), updatedAt: new Date().toISOString() };
  // A bottle added goes into the storage map next to its siblings; one taken out frees its slot.
  const placed = delta > 0 ? placeNew(w, delta) : [];
  if (placed.length) next.slots = [...(w.slots || []), ...placed];
  else if (delta < 0 && w.slots) next.slots = trimSlotsToQuantity(next);
  try {
    await db.put('wines', next);
  } catch (err) {
    dbError(err, 'update the bottle count');
    return false;
  }
  setWine(next);
  rerender();
  const at = placed.length ? ` · ${slotSummary(findWineSlots({ quantity: placed.length, slots: placed }, state.racks))}` : '';
  toast(`${wineTitle(next)}: ${num(next.quantity)} in cellar${at}`);
  return true;
}

// ---------- Window provenance & published-window lookup ----------

/** A window that is an estimate (style rules, Claude reading the label, a rough reference entry). */
const roughWindow = (w, win) => (win.source ? win.rough : !win.manual || w.windowSource === 'claude');

const PROV_MOD = { manual: 'manual', import: 'import', web: 'web', reference: 'reference' };
function provBadge(p) {
  const cls = `win-src${p.rough ? ' win-src--rough' : ''}${PROV_MOD[p.kind] ? ` win-src--${PROV_MOD[p.kind]}` : ''}`;
  return `<span class="${cls}" data-win-src="${esc(p.kind)}">${esc(p.label)}</span>`;
}

/** Linked source list: http(s) URLs only, opened in a new tab without access to this page. */
function sourcesHTML(sources, { open = false, checkedAt = '' } = {}) {
  const items = (sources || []).map((s) => {
    const url = cleanHttpUrl(s?.url);
    if (!url) return '';
    const win = s.window && (s.window.from || s.window.to) ? ` · ${[s.window.from, s.window.to].map((y) => y || '?').join('–')}` : '';
    const meta = `${s.publisher || ''}${win}`;
    return `<li><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(s.title || url)}<span class="sr-only"> (opens in a new tab)</span></a>${meta ? `<span class="win-src-meta">${esc(meta)}</span>` : ''}</li>`;
  }).filter(Boolean);
  if (!items.length) return '';
  return `<details class="win-sources" ${open ? 'open' : ''}><summary>${esc(plural(items.length, 'source'))}${checkedAt ? ` · checked ${esc(checkedAt)}` : ''}</summary><ul>${items.join('')}</ul></details>`;
}

function provenanceHTML(w, now) {
  const p = windowProvenance(w, now);
  // Around the edge of a window whose years are rough: say what tonight's pick says.
  const edge = edgeAdvice(effectiveWindow(w, now), now);
  return `<div class="win-prov">${provBadge(p)}<span class="muted">${esc(p.detail)}</span>${edge ? `<span class="win-edge">${esc(edge)}</span>` : ''}</div>
    ${p.kind === 'web' ? sourcesHTML(p.sources, { checkedAt: p.checkedAt }) : ''}`;
}

const LOOKUP_CONSENT = 'Sends this wine’s producer, name, vintage, region and grapes to Anthropic, which searches the web for published drinking windows';
function lookupButtonHTML(where) {
  return `<button class="btn btn-sm" type="button" data-lookup="${esc(where)}" title="${esc(LOOKUP_CONSENT)}" aria-describedby="lookup-note-${esc(where)}">Look up published window</button>
    <small class="muted" id="lookup-note-${esc(where)}">Sends the wine’s details to Anthropic for a web search · about ${esc(formatCost(estimateLookupCost()))}</small>`;
}

let activeLookup = null; // { ctrl, panel } of the lookup in progress
function cancelLookup() {
  activeLookup?.ctrl.abort();
  activeLookup = null;
}
/** Cancel a lookup running in the wine sheet (it's being closed or redrawn). */
function cancelSheetLookup() {
  if (activeLookup && $('#dlg-wine')?.contains(activeLookup.panel)) cancelLookup();
}

const CONFIDENCE = { high: 'High confidence', medium: 'Medium confidence', low: 'Low confidence' };

/**
 * Run a lookup into `panel`. Never changes the wine by itself: the result
 * waits for "Use this window" (onUse) or "Keep current".
 *   wine()     the wine to look up (its current form or record)
 *   current()  windowProvenance of the window it would replace
 */
async function startLookup({ wine, panel, trigger, current, onUse, auto = false }) {
  cancelLookup();
  panel.hidden = false;
  const w = wine();
  if (!w.producer && !w.name) {
    panel.innerHTML = '<p role="alert">Add the producer or wine name first, so there’s something to look up.</p>';
    return;
  }
  if (!state.settings.apiKey) {
    panel.innerHTML = `<p role="alert">Looking up published drinking windows uses Claude with web search, which needs an Anthropic API key.
      <a href="#settings" data-goto-key>Add your key in Settings</a>.</p>`;
    panel.querySelector('[data-goto-key]').addEventListener('click', () => setTimeout(() => $('#s-key')?.focus(), 50));
    return;
  }
  const ctrl = new AbortController();
  activeLookup = { ctrl, panel };
  if (trigger) trigger.disabled = true;
  panel.innerHTML = `<div class="lookup-progress" role="status">
      <progress aria-label="Looking up published drinking windows"></progress>
      <span data-lookup-status>Searching the web for published drinking windows…</span>
      <button class="btn btn-sm" type="button" data-lookup-cancel>Cancel</button>
    </div>`;
  panel.querySelector('[data-lookup-cancel]').addEventListener('click', () => ctrl.abort());
  if (!auto) panel.querySelector('[data-lookup-cancel]').focus();
  const done = () => {
    if (activeLookup?.ctrl === ctrl) activeLookup = null;
    if (trigger?.isConnected) trigger.disabled = false;
  };
  let result;
  try {
    result = await lookupWindow(w, {
      apiKey: state.settings.apiKey,
      model: state.settings.model || 'claude-opus-5-5',
      signal: ctrl.signal,
      onProgress: ({ searches }) => {
        const st = panel.querySelector('[data-lookup-status]');
        if (st) st.textContent = `Searching the web for published drinking windows… ${plural(searches, 'search', 'searches')} so far`;
      },
    });
  } catch (err) {
    done();
    if (!panel.isConnected) return;
    const cancelled = err?.code === 'aborted';
    panel.innerHTML = `<p ${cancelled ? '' : 'role="alert"'}>${esc(cancelled ? 'Lookup cancelled. Your window is unchanged.' : `Couldn’t look up a published window: ${String(err?.message || err).replace(/\.$/, '')}.`)}</p>
      ${err?.code === 'auth' ? '<p><a href="#settings">Check your API key in Settings</a></p>' : ''}
      <div class="lookup-actions"><button class="btn btn-sm" type="button" data-lookup-close>Close</button></div>`;
    panel.querySelector('[data-lookup-close]').addEventListener('click', () => { panel.hidden = true; trigger?.focus(); });
    if (cancelled) trigger?.focus();
    return;
  }
  done();
  if (!panel.isConnected || ctrl.signal.aborted) return;
  const cost = `This lookup cost about ${formatCost(result.cost)} (${plural(result.cost.searches ?? result.searches.length, 'web search', 'web searches')}).`;
  const found = result.drinkFrom != null || result.drinkBy != null;
  const range = found ? (result.drinkFrom != null && result.drinkBy != null ? `${result.drinkFrom}–${result.drinkBy}`
    : result.drinkFrom != null ? `from ${result.drinkFrom}` : `until ${result.drinkBy}`) : '';
  const cur = current?.();
  const replacingYours = cur && cur.kind === 'manual';
  panel.innerHTML = found
    ? `<p class="lookup-window" tabindex="-1">Published window: ${esc(range)}</p>
      <p class="small"><span class="win-src${result.confidence === 'low' ? ' win-src--rough' : ' win-src--web'}">${esc(CONFIDENCE[result.confidence] || CONFIDENCE.low)}</span>
        ${result.sources.length ? '' : '<span class="muted"> No source could be verified.</span>'}</p>
      ${result.summary ? `<p class="small">${esc(result.summary)}</p>` : ''}
      ${sourcesHTML(result.sources, { open: true })}
      <p class="lookup-cost">${esc(cost)}</p>
      <div class="lookup-actions">
        <button class="btn btn-primary btn-sm" type="button" data-lookup-use>${replacingYours ? 'Replace your window with this' : 'Use this window'}</button>
        <button class="btn btn-sm" type="button" data-lookup-keep>Keep current</button>
      </div>`
    : `<p class="lookup-window" tabindex="-1">No published drinking window found</p>
      <p class="small">${esc(result.summary || 'Claude didn’t find a reliable published window for this wine.')} Your window is unchanged.</p>
      ${sourcesHTML(result.sources)}
      <p class="lookup-cost">${esc(cost)}</p>
      <div class="lookup-actions"><button class="btn btn-sm" type="button" data-lookup-keep>Close</button></div>`;
  if (!auto) panel.querySelector('.lookup-window').focus();
  panel.querySelector('[data-lookup-keep]').addEventListener('click', () => { panel.hidden = true; panel.innerHTML = ''; trigger?.focus(); });
  panel.querySelector('[data-lookup-use]')?.addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    await onUse(result);
  });
}

// ---------- Market prices ----------
// Free and automatic once allowed: what wine shops ask now (js/shopprices.js). Asked once, as the
// wine's name and vintage and the person's IP address go to those shops. Claude's web search
// (js/pricelookup.js) bills the person's Anthropic account, so it runs only from its own button.
const priceCurrency = () => currencyCode(state.settings.currency);
const shopsOn = () => state.settings.shopPrices === 'on';
const abroadOn = () => shopsOn() && state.settings.shopsAbroad === 'on';
const SHOP_COUNT = Object.keys({ ...SHOPS, ...MORE_SHOPS }).length;
const ABROAD_COUNT = Object.keys(ABROAD).length;
const ABROAD_PLACES = 'other countries';
const priceButtonHTML = (where) => `<div class="lookup-row"><button class="btn btn-sm" type="button" data-price="${where}" aria-describedby="price-note-${where}">Update market price</button>
  <small class="muted" id="price-note-${where}">Free: checks what ${SHOP_COUNT} US wine shops, and some wineries, ask now.</small></div>`;
const inCurrency = (n, cur) => (cur && cur === priceCurrency() ? money(n) : cur === 'USD' ? `US$${num(Math.round(n))}` : `${cur} ${num(Math.round(n))}`);
function priceSourcesHTML(sources, cur, { open = false } = {}) {
  const items = (sources || []).filter((s) => cleanHttpUrl(s?.url)).map((s) => `<li><a href="${esc(cleanHttpUrl(s.url))}" target="_blank" rel="noopener noreferrer">${esc(s.publisher || s.title || s.url)}<span class="sr-only"> (opens in a new tab)</span></a>
    <span class="win-src-meta">${s.price ? esc(inCurrency(s.price, cur)) : ''}${s.publisher && s.title ? ` · ${esc(s.title)}` : ''}</span></li>`);
  return items.length ? `<details class="win-sources" ${open ? 'open' : ''}><summary>${esc(plural(items.length, 'listing'))}</summary><ul>${items.join('')}</ul></details>` : '';
}
/** "Middle of 3 shops’ prices, $100 to $120": how a price found was arrived at. */
function priceBasis({ sources = [], currency, soldOut, vintages, undated, abroad, bottle }, vintage) {
  const prices = sources.map((s) => Number(s.price)).filter((p) => p > 0);
  const [low, high] = [Math.min(...prices), Math.max(...prices)].map((p) => inCurrency(p, currency));
  const what = prices.length > 1 ? `Middle of ${prices.length} shop prices${low === high ? '' : `, ${low} to ${high}`}` : String(sources[0]?.publisher).endsWith(AT_WINERY) ? 'The winery’s own price' : 'One shop’s price';
  const near = vintages?.length ? `Estimated from ${vintages.length > 1 ? `the ${vintages.slice(0, -1).join(', ')} and ${vintages.at(-1)} vintages` : `the ${vintages[0]} vintage`}, as no shop lists this one. ${vintage && Math.min(...vintages.map((y) => Math.abs(y - vintage))) > ROUGH_YEARS ? 'Those are far apart, so it’s only a rough guide. ' : ''}` : undated ? 'A rough estimate: these listings don’t say which vintage they sell. ' : '';
  const home = abroad && String(sources[0]?.publisher).endsWith(AT_WINERY);
  return `${home ? 'No shop we check lists it, so this is what the winery asks in its own country, converted to dollars. It usually costs more in the US. '
    : abroad ? 'No US shop we check lists it, so this is what shops abroad ask, converted to dollars. ' : ''}${bottle ? `For a ${bottle < 1000 ? `${bottle / 10} cl bottle` : `${bottle / 1000}-litre ${bottle > 1500 ? 'box or jug' : 'bottle'}`}, the only size we found it in. ` : ''}${near}${what}${soldOut ? '. Sold out everywhere we checked, so this is the last asking price' : ''}`;
}
/** Prices abroad include sales tax. */
const beforeWhat = (abroad) => (abroad ? 'before shipping' : 'before tax and shipping');
/** A rough range for a wine nobody lists (js/estimates.js), or null: never once it has a price of any kind, one paid included. */
const estimateOf = (w) => (estimates && priceCurrency() === 'USD' && !(Number(w.value) > 0) ? estimates.estimateFor(w, refEntry(w.refId)) : null);
const estimateHTML = (w, { low, high, from }) => `<div class="price-guess" role="group" aria-label="Estimate, not a price">
    <p class="price-guess-flag">Estimate, not a price</p>
    <p class="price-guess-range">Perhaps ${esc(money(low))} to ${esc(money(high))} a bottle</p>
    <p class="small">No shop we asked on ${esc(fmtDate(w.valueUnlistedAt))} lists this wine. This is our own guess, worked out in ${esc(estimates.ESTIMATES_MADE)} from what shops ask for ${from} other ${esc(w.producer)} wines and for similar wines. For about 1 wine in 5 the real price is outside a range like this.</p>
    <p class="small">It isn’t saved as this wine’s price or counted in your cellar’s value. If a shop lists the wine, its real price replaces this.</p></div>`;
/** How the wine's price has changed, and on request what it was when. Nothing until there are two prices to tell apart. */
function priceHistoryHTML(w) {
  const list = pricesOf(w, priceCurrency());
  const last = list.at(-1);
  // Only a price the wine still has: not one since cleared, or in the currency used before.
  const current = !!last && Number(w.value) > 0 && w.valueSource !== 'reference' && Math.abs(last.price - w.value) < 0.01 && last.currency === priceCurrency();
  if (!list.length || (list.length < 2 && current)) return '';
  const show = (p) => (p.currency ? inCurrency(p.price, p.currency) : money(p.price));
  const recent = (d) => today() - localDate(d) < 45 * 864e5;
  const when = (d) => (recent(d) ? fmtDate(d) : localDate(d).toLocaleDateString(undefined, { year: 'numeric', month: 'long' }));
  const trend = current ? priceTrend(list) : null;
  let text = '';
  if (trend?.first) {
    const [from, to, { from: day }] = [show(trend.first), show(trend.last), trend.first];
    const change = Math.round((trend.last.price / trend.first.price - 1) * 100);
    text = from === to ? `The same as ${!day ? 'before' : `${recent(day) ? 'on' : 'in'} ${esc(when(day))}`}`
      : `<strong>${esc(from)} → ${esc(to)}</strong> ${day ? `since ${esc(when(day))}` : 'since before dates were recorded'}${change ? ` (${change > 0 ? 'up' : 'down'} ${num(Math.abs(change))}%)` : ''}`;
  } else if (trend) text = `Was ${esc(show(trend.before))}, but that was another kind of price, so this isn’t a rise or fall`;
  const rows = [...list].reverse().map((p, i, l) => {
    const older = l[i + 1];
    const days = !p.from ? 'Date not recorded' : p.to !== p.from ? `${fmtDate(p.from)} to ${fmtDate(p.to)}` : fmtDate(p.from);
    return `<li><strong>${esc(show(p))}</strong> <span>${esc(days)}</span><span class="win-src-meta">${esc(priceSourceText(p))}</span>
      ${older && !comparable(p, older) ? '<span class="price-break">Another kind of price below</span>' : ''}</li>`;
  });
  return `${text ? `<p class="small price-trend">${text}</p>` : ''}
    <details class="win-sources price-history"><summary>${current ? 'Price history' : 'Earlier prices'} (${num(list.length)})</summary><ul>${rows.join('')}</ul>
    <p class="muted small">Which shops have the wine changes too, so small moves say little.${list.length >= MAX_PRICES ? ` At most ${MAX_PRICES} prices are kept: the first, the latest, and some between.` : ''}</p></details>`;
}
/** The market price in the wine sheet: the figure, where it came from and its listings. */
const priceNowHTML = (w) => priceFigureHTML(w) + priceHistoryHTML(w);
function priceFigureHTML(w) {
  if (!(Number(w.value) > 0)) {
    const guess = estimateOf(w);
    if (guess) return estimateHTML(w, guess);
    const range = marketRange(refEntry(w.refId), w.sizeMl);
    const none = w.valueTriedAt ? `No shop listing found on ${fmtDate(w.valueTriedAt)}. ` : '';
    return `<p>${esc(none)}${range ? `${esc(range[0].toUpperCase() + range.slice(1))}: a broad range for this kind of wine, not a current price.` : none ? '' : 'Not known yet.'}</p>`;
  }
  const found = ['web', 'shops'].includes(w.valueSource);
  const note = found
    ? w.valueCheckedAt
      ? `${priceBasis({ sources: w.valueSources, currency: w.valueCurrency, soldOut: w.valueSoldOut, vintages: w.valueVintages, undated: w.valueUndated, abroad: w.valueAbroad, bottle: w.valueBottle }, w.vintage)}. Checked ${fmtDate(w.valueCheckedAt)}, ${beforeWhat(w.valueAbroad)}.`
      : 'Found before this wine’s details were changed: update it for a current price.'
    : { claude: 'Claude’s estimate from the label, not a checked price.', reference: 'A rough figure for this kind of wine, not a checked price.' }[w.valueSource]
      || 'No source recorded, so automatic updates leave it alone.';
  return `<p><strong>${esc(money(w.value))}</strong> a bottle <span class="muted small">(a guide, not an appraisal)</span></p>
    <p class="muted small">${esc(note)}</p>${found ? priceSourcesHTML(w.valueSources, w.valueCurrency) : ''}`;
}

/** The one-time question before anything is sent to the shops. Resolves true once allowed. */
function askShops(panel, { focus = false } = {}) {
  return new Promise((resolve) => {
    panel.hidden = false;
    panel.innerHTML = `<div data-shop-ask><p><strong>Check shop prices?</strong> Cellarbook can ask ${SHOP_COUNT} US wine shops, and a wine’s own winery if it sells online, what they charge for your wines now, free, and check again about weekly while it’s open. For a wine none of them has, it asks up to ${ABROAD_COUNT} shops in ${ABROAD_PLACES} and a few more known to stock its producer, then its winery’s own store abroad.</p>
      <p class="small muted">They get each wine’s name and vintage, and like any website your IP address. They don’t get your notes, photos or what you paid. You can turn this off in Settings.</p>
      <div class="lookup-actions"><button class="btn btn-primary btn-sm" type="button" data-shops-yes>Check shop prices</button>
      <button class="btn btn-sm" type="button" data-shops-no>No thanks</button></div></div>`;
    if (focus) panel.querySelector('[data-shops-yes]').focus();
    const answer = (value) => async () => {
      if (value === 'on') await setShopsAbroad('on');
      const saved = await setShopPrices(value);
      panel.hidden = true;
      panel.innerHTML = '';
      resolve(saved && value === 'on');
    };
    panel.querySelector('[data-shops-yes]').addEventListener('click', answer('on'), { once: true });
    panel.querySelector('[data-shops-no]').addEventListener('click', answer('off'), { once: true });
  });
}
async function setShopsAbroad(value) {
  try { await db.setSetting('shopsAbroad', value); } catch (err) { dbError(err, 'save that setting'); return false; }
  state.settings.shopsAbroad = value;
  if (currentView() === 'settings') renderPriceSettings();
  return true;
}
/** Shops abroad were just allowed: ask them now about the wines without a price, rather than in a week. */
async function priceTheRest() {
  if (!abroadOn() || priceCurrency() !== 'USD') return;
  if (priceRun?.auto) { priceRun.ctrl.abort(); await priceRun.done; }
  await runPrices(async () => (await rawDb.all('wines')).filter((w) => priceable(w) && !isOwnPrice(w) && w.valueSource !== 'shops'), { auto: true });
  if (currentView() === 'settings') renderPriceSettings();
}
async function setShopPrices(value) {
  try { await db.setSetting('shopPrices', value); } catch (err) { dbError(err, 'save that setting'); return false; }
  state.settings.shopPrices = value;
  if (value !== 'on') priceRun?.ctrl.abort();
  else setTimeout(() => autoPrices({ force: true }), 3000); // after the wine that prompted it
  if (currentView() === 'settings') renderPriceSettings();
  return true;
}
const shopLookup = async (w, signal) => ({ ...(await shopPrice(w, { signal, abroad: abroadOn() })), checkedAt: isoDay(), other: [], source: 'shops' });
const webLookup = async (w, signal) => ({
  ...(await lookupPrice(w, { apiKey: state.settings.apiKey, model: state.settings.model || undefined, currency: priceCurrency(), signal })), source: 'web',
});

/**
 * Look up a price into `panel`. The person's own price is only replaced from the panel's button;
 * any other is handed to onUse(result, wine) at once when it comes from the shops.
 */
async function startPriceLookup({ wine, panel, trigger, onUse, onNone = () => {}, claude = false }) {
  cancelLookup();
  panel.hidden = false;
  const close = () => { panel.hidden = true; panel.innerHTML = ''; trigger.focus(); };
  const w = wine();
  if (!w.producer && !w.name) {
    panel.innerHTML = '<p role="alert">Add the producer or wine name first, so there’s something to look up.</p>';
    return;
  }
  if (!claude && !shopsOn() && !(await askShops(panel, { focus: true }))) { trigger.focus(); return; }
  const ctrl = new AbortController();
  activeLookup = { ctrl, panel };
  trigger.disabled = true;
  panel.hidden = false;
  panel.innerHTML = `<div class="lookup-progress" role="status"><progress aria-label="Looking up the market price"></progress>
    <span>${claude ? 'Searching the web for current prices…' : 'Checking wine shops…'}</span><button class="btn btn-sm" type="button" data-price-cancel>Cancel</button></div>`;
  panel.querySelector('[data-price-cancel]').addEventListener('click', () => ctrl.abort());
  panel.querySelector('[data-price-cancel]').focus();
  let r;
  let error;
  try { r = await (claude ? webLookup : shopLookup)(w, ctrl.signal); } catch (err) { error = err; }
  if (activeLookup?.ctrl === ctrl) activeLookup = null;
  trigger.disabled = false;
  if (!panel.isConnected || panel.hidden) return;
  const usable = r?.price != null && r.currency === priceCurrency();
  if (r && !claude && !usable) onNone(r, w);
  if (usable && !claude && !isOwnPrice(w)) { panel.hidden = true; panel.innerHTML = ''; onUse(r, w); return; }
  if (error) {
    const cancelled = error.code === 'aborted';
    panel.innerHTML = `<p ${cancelled ? '' : 'role="alert"'}>${esc(cancelled ? 'Lookup cancelled. The price is unchanged.' : `Couldn’t look up the price: ${String(error.message || error).replace(/\.$/, '')}.`)}</p>
      <div class="lookup-actions"><button class="btn btn-sm" type="button" data-price-keep>Close</button></div>`;
    panel.querySelector('[data-price-keep]').addEventListener('click', close);
    if (cancelled) trigger.focus();
    return;
  }
  const old = Number(w.value) > 0 ? Number(w.value) : 0;
  const cost = claude ? `<p class="lookup-cost">This lookup cost about ${esc(formatCost(r.cost))}.</p>` : '';
  const others = [...new Set(r.other.map((o) => `${o.vintage || 'no vintage given'}${o.sizeMl && o.sizeMl !== (Number(w.sizeMl) || 750) ? `, ${o.sizeMl} ml` : ''}: ${inCurrency(o.price, o.currency)}`))].slice(0, 4);
  const offerClaude = !claude && r.price == null && state.settings.apiKey;
  const offerAbroad = !claude && r.price == null && !abroadOn();
  panel.innerHTML = r.price == null
    ? `<p class="lookup-window" tabindex="-1">No current price found</p>
      <p class="small">${claude
    ? others.length ? `Shops had only other vintages or bottle sizes (${esc(others.join('; '))}).` : 'Nothing was found for this vintage and bottle size.'
    : `None of the ${r.answered || SHOP_COUNT} shops that answered lists this wine in this vintage and bottle size${abroadOn() ? ', nor do the shops abroad' : ''}.`} ${old ? 'Your price is unchanged.' : ''}</p>
      ${offerAbroad ? `<p class="small">Shops in ${ABROAD_PLACES}, or its winery’s own store, may have it. It’s free. From then on they’re asked about any wine US shops don’t have, and get its name and vintage and your IP address.</p>` : ''}
      ${cost}${offerClaude ? `<p class="small">Claude can search the wider web instead. It costs about ${esc(formatCost(estimatePriceCost(1, state.settings.model)))}, billed to your Anthropic account, and sends the wine’s name, vintage and region to Anthropic.</p>` : ''}
      <div class="lookup-actions">${offerAbroad ? '<button class="btn btn-primary btn-sm" type="button" data-price-abroad>Ask shops abroad</button>' : ''}${offerClaude ? '<button class="btn btn-sm" type="button" data-price-claude>Search with Claude</button>' : ''}<button class="btn btn-sm" type="button" data-price-keep>Close</button></div>`
    : `<p class="lookup-window" tabindex="-1">${old && usable ? `${esc(money(old))} → ` : ''}${esc(inCurrency(r.price, r.currency))} a bottle</p>
      <p class="small">${esc(priceBasis(r, w.vintage))}. Asking prices, ${beforeWhat(r.abroad)}.</p>
      ${usable ? '' : `<p class="small">This is in ${esc(r.currency)}, not your currency (${esc(state.settings.currency || 'none set')}), so it can’t be saved as the price.</p>`}
      ${priceSourcesHTML(r.sources, r.currency, { open: true })}${cost}
      <div class="lookup-actions">${usable ? `<button class="btn btn-primary btn-sm" type="button" data-price-use>${isOwnPrice(w) ? 'Replace your price with this' : 'Use this price'}</button>` : ''}
      <button class="btn btn-sm" type="button" data-price-keep>${usable ? 'Keep current' : 'Close'}</button></div>`;
  panel.querySelector('.lookup-window').focus();
  panel.querySelector('[data-price-keep]').addEventListener('click', close);
  panel.querySelector('[data-price-abroad]')?.addEventListener('click', async () => {
    if (await setShopsAbroad('on')) startPriceLookup({ wine, panel, trigger, onUse, onNone });
  });
  panel.querySelector('[data-price-claude]')?.addEventListener('click', () => startPriceLookup({ wine, panel, trigger, onUse, onNone, claude: true }));
  panel.querySelector('[data-price-use]')?.addEventListener('click', (e) => { e.currentTarget.disabled = true; onUse(r, w); });
}
/** The price fields of a lookup's result, its links checked. */
const foundFields = (r) => { const f = priceToWineFields(r, r.source); return { ...f, valueSources: cleanValueSources(f.valueSources) }; };
const withPrice = (w, r) => keepPrice({ ...withoutPriceSource(w), ...foundFields(r) }, w);
/** `next` with its price added to the wine's price history; `prev` is the wine as stored, null for a new one. */
const keepPrice = (next, prev) => recordPrice(next, prev, { today: isoDay(), currency: priceCurrency() });

let priceRun = null; // { ctrl, auto, done } while many prices are being checked
const pause = (ms, signal) => new Promise((r) => { const t = setTimeout(r, ms); signal.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true }); });
/**
 * Check many wines with the shops, one wine at a time, saving each as it arrives. A price typed
 * meanwhile, a changed wine or (unless `own`) the person's own price is left alone. One run at a
 * time, across tabs. Resolves { updated, missing, error, stopped }, or null if another is going.
 */
async function runPrices(pick, { own = false, auto = false, onStep = () => {} } = {}) {
  if (priceRun?.auto && !auto) { priceRun.ctrl.abort(); await priceRun.done; }
  if (priceRun) return null;
  const ctrl = new AbortController();
  let finished;
  priceRun = { ctrl, auto, done: new Promise((r) => { finished = r; }) };
  const out = { updated: 0, missing: 0, error: null, stopped: false };
  const work = async () => {
    const list = await pick();
    for (const [i, { id }] of list.entries()) {
      if (i) await pause(auto ? 2500 : 400, ctrl.signal); // easy on the shops
      if (ctrl.signal.aborted || (auto && document.hidden) || priceCurrency() !== 'USD') { out.stopped = true; return out; }
      onStep(i, list.length);
      const w = await freshWine(id);
      if (!w || !priceable(w) || (isOwnPrice(w) && !own)) continue;
      let r;
      try { r = await shopLookup(w, ctrl.signal); } catch (err) {
        if (err?.code === 'aborted') out.stopped = true; else out.error = err;
        return out;
      }
      const cur = await freshWine(id);
      if (!cur || priceKey(cur) !== priceKey(w) || String(cur.value ?? '') !== String(w.value ?? '') || isOwnPrice(cur) !== isOwnPrice(w)) continue;
      // updatedAt stays: the person didn't edit the wine.
      const found = r.price != null && r.currency === priceCurrency();
      const next = found ? withPrice(cur, r) : withoutListing(cur, r, isoDay());
      try { await rawDb.put('wines', next); } catch (err) { out.error = err; return out; }
      announce({ slowMs: 5 * 60_000 }); // one backup for many prices, so they don't crowd out older versions
      setWine(next);
      if (found) out.updated++; else out.missing++;
    }
    return out;
  };
  try {
    if (!globalThis.navigator?.locks) return await work();
    return await navigator.locks.request('cellarbook-prices', { ifAvailable: true }, (lock) => (lock ? work() : null));
  } catch (err) {
    out.error = err;
    return out;
  } finally {
    priceRun = null;
    finished();
    if (out.updated && ['dashboard', 'cellar'].includes(currentView()) && !document.querySelector('dialog[open]')) rerender();
  }
}

let autoPricesAt = 0;
/** Keep prices current while the app is open: each wine about weekly, longest unchecked first. */
async function autoPrices({ force = false } = {}) {
  if (!shopsOn() || priceRun || priceCurrency() !== 'USD' || document.hidden || navigator.onLine === false) return;
  if (!force && Date.now() - autoPricesAt < 600_000) return;
  autoPricesAt = Date.now();
  const out = await runPrices(async () => duePrices(await rawDb.all('wines')), { auto: true });
  if (out?.stopped) autoPricesAt = 0; // carry on when the app is back in view
  if (currentView() === 'settings') renderPriceSettings();
}

const pricePool = (own) => state.wines.filter((w) => priceable(w) && (own || !isOwnPrice(w)));
function renderPriceSettings() {
  $('#s-shop-prices').checked = shopsOn();
  $('#s-shops-abroad').checked = abroadOn();
  $('#s-shops-abroad').disabled = !shopsOn();
  const pool = pricePool(false);
  const priced = pool.filter((w) => w.valueSource === 'shops').length;
  $('#price-status').textContent = priceCurrency() !== 'USD' ? `The shops are in the US and price in dollars, so their prices are shown but not saved while your currency is ${state.settings.currency || 'not set'}.`
    : shopsOn() && pool.length ? `${num(priced)} of ${plural(pool.length, 'wine')} in stock ${priced === 1 ? 'has' : 'have'} a shop price. Many wines, older vintages above all, aren’t listed by any of these shops.` : '';
}
function setupPrices() {
  $('#shop-list').textContent = `Every wine: ${Object.values(SHOPS).join(', ')}. Only wines none of those has: ${Object.values(MORE_SHOPS).join(', ')}.`;
  $('#winery-list').textContent = `Only for their own wines: ${wineryNames().join(', ')}.`;
  $('#abroad-list').textContent = `Only wines no US shop has, and most only wines from the countries they know best: ${Object.values(ABROAD).map(([name, place]) => `${name} (${place})`).join(', ')}. If they don’t either, only for their own wines: ${Object.entries(WINERIES_ABROAD).map(([place, list]) => `${Object.values(list).join(', ')} (${place})`).join('; ')}.`;
  // Hundreds of names, so only once the list is opened.
  $('#shop-list').closest('details').addEventListener('toggle', async () => {
    const { CARRIERS } = await import('./carriers.js').catch(() => ({ CARRIERS: null }));
    if (!CARRIERS) return;
    const { '': us, ...far } = CARRIERS;
    $('#carrier-list').textContent = `Only wines none of those has, from producers they’re known to stock. In the US: ${Object.values(us).join(', ')}. If you allow shops abroad: ${Object.entries(far).map(([place, list]) => `${Object.values(list).join(', ')} (${place})`).join('; ')}.`;
  }, { once: true });
  $('#s-shops-abroad').addEventListener('change', async (e) => {
    if (await setShopsAbroad(e.target.checked ? 'on' : 'off')) { toast('Saved'); priceTheRest(); } else e.target.checked = abroadOn();
  });
  $('#s-shop-prices').addEventListener('change', async (e) => {
    if (await setShopPrices(e.target.checked ? 'on' : 'off')) toast('Saved');
    else e.target.checked = shopsOn();
  });
  const btn = $('#price-all');
  const panel = $('#price-all-panel');
  const close = () => { panel.hidden = true; panel.innerHTML = ''; btn.disabled = false; btn.focus(); };
  const message = (html) => {
    panel.innerHTML = `${html}<div class="lookup-actions"><button class="btn btn-sm" type="button" data-close>Close</button></div>`;
    panel.querySelector('[data-close]').addEventListener('click', close);
  };
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    panel.hidden = false;
    if (priceCurrency() !== 'USD') { message(`<p role="alert">${esc($('#price-status').textContent)}</p>`); return; }
    if (!shopsOn() && !(await askShops(panel, { focus: true }))) { close(); return; }
    panel.hidden = false;
    const all = pricePool(true).length;
    const own = all - pricePool(false).length;
    if (!all) { message('<p>There are no wines in stock to check.</p>'); return; }
    panel.innerHTML = `<p id="price-all-plan" tabindex="-1"></p>
      ${own ? `<label class="check"><input type="checkbox" id="price-all-own" /> Also replace ${esc(plural(own, 'price'))} with no recorded source (entered by you, imported or from an earlier version)</label>` : ''}
      <div class="lookup-actions"><button class="btn btn-primary btn-sm" type="button" data-go></button><button class="btn btn-sm" type="button" data-close>Cancel</button></div>`;
    const ownToo = () => !!panel.querySelector('#price-all-own')?.checked;
    const plan = () => {
      const n = pricePool(ownToo()).length;
      panel.querySelector('#price-all-plan').textContent = n
        ? `Check ${plural(n, 'wine')} in stock with the shops. It’s free, and each price is saved as it’s found. A wine no shop lists keeps the price it has.`
        : 'Every wine in stock already has a price with no recorded source. Tick the box to replace them.';
      const start = panel.querySelector('[data-go]');
      start.textContent = `Check ${plural(n, 'wine')}`;
      start.disabled = !n;
    };
    plan();
    panel.querySelector('#price-all-own')?.addEventListener('change', plan);
    panel.querySelector('[data-close]').addEventListener('click', close);
    panel.querySelector('#price-all-plan').focus();
    panel.querySelector('[data-go]').addEventListener('click', async () => {
      const replaceOwn = ownToo();
      const list = pricePool(replaceOwn);
      panel.innerHTML = `<div class="lookup-progress"><progress max="${list.length}" value="0" aria-label="Updating market prices"></progress><span role="status"></span>
        <button class="btn btn-sm" type="button" data-stop>Stop</button></div>`;
      panel.querySelector('[data-stop]').addEventListener('click', () => priceRun?.ctrl.abort());
      panel.querySelector('[data-stop]').focus();
      const out = await runPrices(async () => list, {
        own: replaceOwn,
        onStep: (i, n) => {
          panel.querySelector('progress').value = i;
          panel.querySelector('[role=status]').textContent = `${i + 1} of ${n}`;
        },
      });
      if (!out) { message('<p role="alert">Prices are already being updated in another tab. Try again shortly.</p>'); return; }
      message(`${out.error ? `<p role="alert">Stopped: ${esc(String(out.error.message || out.error).replace(/\.$/, ''))}.</p>` : ''}
        <p role="status">${out.stopped ? 'Stopped. ' : ''}Updated ${esc(plural(out.updated, 'price'))}${out.missing ? `; no shop listing for ${esc(plural(out.missing, 'wine'))}, left as they were` : ''}.</p>`);
      panel.querySelector('[data-close]').focus();
      renderPriceSettings();
    });
  });
  setTimeout(() => autoPrices(), 5000); // not while the app is starting
  setInterval(() => autoPrices(), 600_000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) autoPrices(); });
}

// ---------- Reference table (js/winedb.js) ----------
// Loaded on first use only (a scan, typing a wine, a match action), never at
// start-up: the cellar list uses the window cached on each wine at match time.

let refDb = null;
let estimates = null; // js/estimates.js, loaded for the first wine that no shop lists
const getEstimates = async () => { estimates ??= await import('./estimates.js').catch(() => null); return estimates; };
let refIdx = null;
/** The reference table, or null if it can't be loaded (offline on first use…): then the rules apply. */
async function getRefDb() {
  if (refDb) return refDb;
  let loaded;
  try { loaded = await loadWineDb(); } catch { return null; }
  if (!refDb) {
    refDb = loaded;
    setReferenceResolver(refEntry);
  }
  return refDb;
}
/** The entry with this id, once the table is loaded (the id index is built on first use). */
function refEntry(id) {
  if (!refDb || !id) return null;
  if (!refIdx) { refIdx = new Map(); for (let i = 0; i < refDb.n; i++) refIdx.set(refDb.entry(i).id, i); }
  const i = refIdx.get(id);
  return i == null ? null : refDb.entry(i);
}
const matchFieldsOf = (d) => ({
  producer: d.producer, name: d.name, vintage: d.vintage, type: d.type, varietal: d.varietal,
  region: d.region, appellation: d.appellation, country: d.country,
});
/** matchWine on a wine's fields; null when the table is unavailable or nothing fits. */
async function matchReference(d) {
  if (!String(d.producer || '').trim() && !String(d.name || '').trim()) return null;
  const tbl = await getRefDb();
  if (!tbl) return null;
  try { return matchWine(matchFieldsOf(d), tbl); } catch { return null; }
}
const REF_TYPES = { red: 'Red', white: 'White', rose: 'Rosé', sparkling: 'Sparkling', dessert: 'Dessert', fortified: 'Fortified', orange: 'Orange' };
/** A wine without its reference match. */
function withoutRef(w) {
  const o = { ...w };
  for (const k of REF_FIELDS) delete o[k];
  if (o.windowSource === 'reference') o.windowSource = '';
  return o;
}
/** A wine with `entry` as its reference match (its own window, if any, is kept). */
function withRef(w, entry, now = today()) {
  const o = { ...withoutRef(w), ...referenceFields(entry, w, now) };
  const hasYears = (o.drinkFrom !== '' && o.drinkFrom != null) || (o.drinkBy !== '' && o.drinkBy != null);
  if (!hasYears) o.windowSource = 'reference';
  return o;
}
const refYears = (f) => `${f.refFrom}–${f.refTo}`;
/** The window a reference match doesn't replace, for "… is kept": Claude's, imported, published or yours. */
const keptWindowName = (w) => ({ claude: 'Claude’s estimate', import: 'your imported window', web: 'the published window' })[
  activeWindowSource(withoutRef(w), today(), null)] || 'your window';
/** Pick-list hint for an entry: its years for this vintage, or its ageing span when the vintage isn't known yet. */
const refDrinkHint = (e, w, now = today()) => (!e.nv && !(Number(w.vintage) > 0)
  ? (e.to - e.from > 0 ? `${e.from}–${e.to} yrs after vintage` : 'drink young')
  : `drink ${refYears(referenceFields(e, w, now))}`);
/** "Château Margaux" for the grand vin, else the cuvée. */
const refWineName = (e) => e.wine || `${e.producer} (main wine)`;

// ---------- Wine detail ----------
function openWine(id, focusAct = null, { slot = null } = {}) {
  const w = state.wines.find((x) => x.id === id);
  if (!w) return;
  cancelSheetLookup();
  const now = today();
  const win = effectiveWindow(w, now);
  const r = readiness(w, now);
  const hist = state.consumed.filter((c) => c.wineId === id).sort((a, b) => localDate(b.date) - localDate(a.date));
  const facts = [
    ['Type', w.type], ['Grape', w.varietal], ['Appellation', w.appellation], ['Region', w.region], ['Country', w.country],
    ['Size', sizeLabel(w.sizeMl) || (w.sizeMl ? `${w.sizeMl} ml` : '')], ['Location', [w.location, w.bin].filter(Boolean).join(', ')],
    ['Purchased', [w.purchaseDate && fmtDate(w.purchaseDate), w.purchasePrice && money(w.purchasePrice)].filter(Boolean).join(', ')],
    ['Score', w.score ? String(w.score) : ''],
  ].filter(([, v]) => v);
  const where = findWineSlots(w, state.racks);
  const loose = unplacedCount(w);
  const dlg = $('#dlg-wine');
  const body = $('#dlg-wine-body');
  const keepScroll = dlg.open && body.dataset.wine === id ? $('.sheet-scroll', body)?.scrollTop || 0 : 0;
  body.dataset.wine = id;
  body.innerHTML = `<div class="sheet-scroll">
    <div class="detail-head">
      ${safePhoto(w) ? `<img class="detail-photo" src="${esc(safePhoto(w))}" alt="Label of ${esc(wineTitle(w))}" />` : thumb(w)}
      <div>
        <p class="eyebrow">${esc([w.type, vintageLabel(w), sizeLabel(w.sizeMl)].filter(Boolean).join(', '))}</p>
        <h2 id="dlg-wine-title">${esc(wineTitle(w))}</h2>
        <p>${badge(r)} <strong>${num(w.quantity)}</strong> in cellar</p>
      </div>
      <button class="icon-btn close" type="button" aria-label="Close" data-close>×</button>
    </div>
    ${windowBar(w, win, now)}
    ${provenanceHTML(w, now)}
    <p class="muted small disclaimer">Drinking windows are guidance, not a guarantee: storage and bottles vary.</p>
    <div class="lookup-row">${lookupButtonHTML('detail')}
      ${w.refId ? '<button class="btn btn-sm" type="button" data-ref-unmatch>Remove reference match</button>' : '<button class="btn btn-sm" type="button" data-ref-match>Match to reference</button>'}</div>
    <div class="lookup-panel ref-panel" id="ref-panel-detail" aria-live="polite" hidden></div>
    <div class="lookup-panel" id="lookup-panel-detail" aria-live="polite" hidden></div>
    <dl class="facts">${facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    <section class="price-box" aria-labelledby="price-title"><h3 id="price-title">Market price</h3>
      <div data-price-now>${priceNowHTML(w)}</div>
      ${priceButtonHTML('detail')}
      <div class="lookup-panel" id="price-panel-detail" aria-live="polite" hidden></div></section>
    ${where.length ? `<p class="small find-where" id="wine-where"><strong>In:</strong> ${esc(slotSummary(where, 6))}${loose ? `. ${esc(plural(loose, 'bottle'))} not placed` : ''}</p>`
      : state.racks.length && loose ? '<p class="small find-where" id="wine-where"><strong>On the map:</strong> not placed</p>' : ''}
    ${w.notes ? `<p class="notes">${esc(w.notes)}</p>` : ''}
    ${hist.length ? `<h3>Opened</h3><ul class="mini-history">${hist.map((c) => `<li><span>${esc(fmtDate(c.date))}</span> ${c.rating ? starsRo(c.rating) : ''} <span class="muted">${esc(whatHappened(c))}</span>${c.notes ? `<p>${esc(c.notes)}</p>` : ''}</li>`).join('')}</ul>` : ''}
    <div class="btn-row">
      ${state.racks.length && w.quantity > 0 ? `<button class="btn" type="button" data-act="find" id="btn-find-map">${where.length ? 'Find in map' : 'Place in map'}</button>` : ''}
      <button class="btn btn-danger btn-ghost" type="button" data-act="delete">Delete</button>
    </div>
    </div>
    <div class="sheet-actions">
      <button class="btn btn-primary" type="button" data-act="drink" ${w.quantity > 0 ? '' : 'disabled'}>Drank it</button>
      <button class="btn" type="button" data-act="edit">Edit</button>
      <button class="btn" type="button" data-act="add">+1 bottle</button>
    </div>`;
  setActionBar(dlg, $('.sheet-actions', body));
  $('.sheet-scroll', body).scrollTop = keepScroll;
  body.querySelector('[data-close]').onclick = () => closeSheet(dlg);
  // Opened from a map slot: that bottle is the one that comes out.
  body.querySelector('[data-act="drink"]').onclick = () => { dlg.close(); quickDrink(id, slot); };
  body.querySelector('[data-act="find"]')?.addEventListener('click', async () => {
    const cur = state.wines.find((x) => x.id === id);
    if (!cur) return;
    if (!findWineSlots(cur, state.racks).length && unplacedCount(cur)) {
      // Nothing placed yet: place its bottles first, next to nothing in particular.
      if (storedElsewhere(cur, state.racks) && !confirm(elsewhereQuestion([cur]))) return;
      const placed = placeNew(cur, unplacedCount(cur), { asked: true });
      if (!placed.length) {
        const unit = unitsNamed(cur.location, state.racks)[0];
        sheetNote(unit ? `${unit.name} is full. Free a slot there, or change the location.` : 'No free slots left. Add a unit or make one bigger.');
        return;
      }
      const next = { ...cur, slots: [...(cur.slots || []), ...placed], updatedAt: new Date().toISOString() };
      try {
        await db.put('wines', next);
      } catch (err) {
        dbError(err, 'place the bottles');
        return;
      }
      setWine(next);
    }
    state.mapFind = id;
    findFocusPending = true;
    dlg.close();
    scrolls.forget('cellar/map');
    if (isMapRoute()) rerender(); else nav.navigate('#cellar/map');
  });
  body.querySelector('[data-act="add"]').onclick = async () => { if (await changeQty(id, 1) && dlg.open && body.dataset.wine === id) openWine(id, 'add'); };
  body.querySelector('[data-act="edit"]').onclick = () => { dlg.close(); editWine(id); };
  body.querySelector('[data-price="detail"]').onclick = (e) => startPriceLookup({
    wine: () => state.wines.find((x) => x.id === id) || w,
    panel: body.querySelector('#price-panel-detail'),
    trigger: e.currentTarget,
    onNone: async (r, asked) => {
      const cur = await freshWine(id);
      if (!cur || Number(cur.value) > 0 || priceKey(cur) !== priceKey(asked)) return;
      const next = withoutListing(cur, r, isoDay());
      try { await rawDb.put('wines', next); } catch { return; } // only a note of the check: the next one tries again
      setWine(next);
      if (next.valueUnlistedAt) await Promise.all([getRefDb(), getEstimates()]);
      const box = body.querySelector('[data-price-now]');
      if (dlg.open && body.dataset.wine === id && box) box.innerHTML = priceNowHTML(state.wines.find((x) => x.id === id) || next);
    },
    onUse: async (r) => {
      const cur = (await freshWine(id)) || w;
      const next = { ...withPrice(cur, r), updatedAt: new Date().toISOString() };
      try {
        await db.put('wines', next);
      } catch (err) {
        dbError(err, 'save the price');
        return;
      }
      setWine(next);
      rerender();
      openWine(id, 'price');
      const old = Number(cur.value) || 0;
      toast(`Market price ${old === next.value ? `checked: still ${money(old)}` : `updated: ${old ? `${money(old)} → ` : ''}${money(next.value)}`}`);
    },
  });
  body.querySelector('[data-lookup="detail"]').onclick = () => startLookup({
    wine: () => state.wines.find((x) => x.id === id) || w,
    panel: body.querySelector('#lookup-panel-detail'),
    trigger: body.querySelector('[data-lookup="detail"]'),
    current: () => windowProvenance(state.wines.find((x) => x.id === id) || w, today()),
    onUse: async (result) => {
      const cur = (await freshWine(id)) || w;
      const fields = lookupToWineFields(result);
      const next = { ...cur, ...fields, windowSources: cleanWindowSources(fields.windowSources), updatedAt: new Date().toISOString() };
      delete next.windowImportedFrom;
      try {
        await db.put('wines', next);
      } catch (err) {
        dbError(err, 'save the window');
        return;
      }
      setWine(next);
      rerender();
      openWine(id, 'lookup');
      toast('Drinking window updated from published sources');
    },
  });
  setupRefActions(id, body);
  // A matched wine: once the table is loaded, show its live window and vintage note.
  const guessable = !!w.refId && !!w.valueUnlistedAt && !(Number(w.value) > 0);
  if (w.refId && (!refDb || (guessable && !estimates))) {
    Promise.all([getRefDb(), guessable ? getEstimates() : null]).then(([tbl]) => {
      if (!tbl || !dlg.open || body.dataset.wine !== id || !body.querySelector('.detail-head ~ .winbar')) return;
      const cur = state.wines.find((x) => x.id === id);
      if (!cur) return;
      const n = today();
      body.querySelector('[data-price-now]').innerHTML = priceNowHTML(cur);
      body.querySelector('.winbar')?.replaceWith(htmlEl(windowBar(cur, effectiveWindow(cur, n), n)));
      body.querySelector('.win-prov')?.replaceWith(htmlEl(provenanceHTML(cur, n)));
    });
  }
  body.querySelector('[data-act="delete"]').onclick = async () => {
    const notes = hist.length ? ` and its ${hist.length} history ${hist.length === 1 ? 'entry' : 'entries'}` : '';
    if (!confirm(`Delete ${withSize(`${wineTitle(w)} ${vintageLabel(w)}`, w.sizeMl)}${notes}? This can’t be undone.\n\nTo log bottles you drank, use “Drank it” instead.`)) return;
    try {
      await db.deleteWine(id, hist.map((c) => c.id)); // wine and its history go together, or not at all
    } catch (err) {
      dbError(err, 'delete it');
      return;
    }
    state.wines = state.wines.filter((x) => x.id !== id);
    state.consumed = state.consumed.filter((c) => c.wineId !== id);
    dlg.close();
    rerender();
    toast(`Deleted ${wineTitle(w)}`);
  };
  if (!dlg.open) { rememberOpener(); dlg.showModal(); }
  const actSel = { lookup: '[data-lookup="detail"]', price: '[data-price="detail"]', match: '[data-ref-match]', unmatch: '[data-ref-unmatch]' }[focusAct] || `[data-act="${focusAct}"]`;
  if (focusAct) body.querySelector(actSel)?.focus();
}

const ACTION_BAR_MAX = 0.2; // of the window's height
/** Keep a sheet's action bar in view below its content, unless it is too tall (large text, a phone on its side): then it scrolls with the page. */
const barSize = new ResizeObserver(([entry]) => {
  const bar = entry.target;
  bar.closest('dialog')?.classList.toggle('bar-scrolls', bar.offsetHeight > window.innerHeight * ACTION_BAR_MAX);
});
function setActionBar(dlg, bar) {
  barSize.disconnect();
  dlg.classList.toggle('has-bar', !!bar);
  if (bar) barSize.observe(bar);
}

/** First element of an HTML string. */
function htmlEl(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

/** Save a wine's reference match (or its removal) and redraw the sheet. */
async function saveRefMatch(id, entry, msg) {
  const cur = (await freshWine(id)) || state.wines.find((x) => x.id === id);
  if (!cur) return;
  const next = { ...(entry ? withRef(cur, entry) : withoutRef(cur)), updatedAt: new Date().toISOString() };
  try {
    await db.put('wines', next);
  } catch (err) {
    dbError(err, 'save the match');
    return;
  }
  setWine(next);
  rerender();
  openWine(id, entry ? 'unmatch' : 'match');
  toast(msg);
}

/** "Match to reference" and "Not this wine" in the wine sheet. */
function setupRefActions(id, body) {
  const panel = body.querySelector('#ref-panel-detail');
  body.querySelector('[data-ref-unmatch]')?.addEventListener('click', () => saveRefMatch(id, null, 'Reference match removed'));
  const btn = body.querySelector('[data-ref-match]');
  btn?.addEventListener('click', async () => {
    const w = state.wines.find((x) => x.id === id);
    if (!w) return;
    btn.disabled = true;
    panel.hidden = false;
    panel.innerHTML = '<p role="status">Checking Cellarbook’s reference table…</p>';
    const tbl = await getRefDb();
    const m = tbl ? await matchReference(w) : null;
    btn.disabled = false;
    if (!panel.isConnected) return;
    const close = () => { panel.hidden = true; panel.innerHTML = ''; btn.focus(); };
    const kept = (f) => {
      if (referenceWouldApply(w, f.refConf)) return '';
      const name = keptWindowName(w);
      return ` ${name === 'your window' ? 'Your own window' : name[0].toUpperCase() + name.slice(1)} is kept; the reference is stored for comparison.`;
    };
    if (!tbl) {
      panel.innerHTML = '<p>Couldn’t load the reference table. Check your connection and try again.</p><div class="lookup-actions"><button class="btn btn-sm" type="button" data-ref-close>Close</button></div>';
    } else if (m?.entry) {
      const f = referenceFields(m.entry, w, today());
      panel.innerHTML = `<p class="ref-chip-text" tabindex="-1">Matched: <strong>${esc(entryLabel(m.entry))}</strong> <span class="ref-chip-win">Drink ${esc(refYears(f))}${f.refConf === 'low' ? ' (rough)' : ''}</span></p>
        ${kept(f) ? `<p class="small muted">${esc(kept(f).trim())}</p>` : ''}
        <div class="lookup-actions"><button class="btn btn-primary btn-sm" type="button" data-ref-use>Use this match</button>
        <button class="btn btn-sm" type="button" data-ref-close>Not this wine</button></div>`;
      panel.querySelector('[data-ref-use]').addEventListener('click', () => saveRefMatch(id, m.entry, `Matched to ${entryLabel(m.entry)}`));
    } else if (m?.producerOnly) {
      const cands = m.candidates.slice(0, 8);
      const group = `ref-detail-${uid()}`;
      panel.innerHTML = `<fieldset class="ref-pick-list"><legend>Which ${esc(m.producer)} wine is it?</legend>
        ${cands.map((e, i) => `<label class="ref-opt"><input type="radio" name="${group}" value="${i}" /> <span><span class="ref-opt-name">${esc(refWineName(e))}</span>
          <span class="ref-opt-meta">${esc([REF_TYPES[e.type], e.appellation || e.region, refDrinkHint(e, w)].filter(Boolean).join(' · '))}</span></span></label>`).join('')}
        <label class="ref-opt"><input type="radio" name="${group}" value="" checked /> <span class="ref-opt-name">None of these</span></label></fieldset>
        <div class="lookup-actions"><button class="btn btn-primary btn-sm" type="button" data-ref-use>Use this wine</button>
        <button class="btn btn-sm" type="button" data-ref-close>Cancel</button></div>`;
      panel.querySelector('[data-ref-use]').addEventListener('click', () => {
        const v = panel.querySelector(`input[name="${group}"]:checked`)?.value;
        if (v === '' || v == null) { close(); return; }
        saveRefMatch(id, cands[Number(v)], `Matched to ${entryLabel(cands[Number(v)])}`);
      });
    } else {
      panel.innerHTML = '<p tabindex="-1">This wine isn’t in Cellarbook’s reference table. Its window stays as it is.</p><div class="lookup-actions"><button class="btn btn-sm" type="button" data-ref-close>Close</button></div>';
    }
    panel.querySelector('[data-ref-close]')?.addEventListener('click', close);
    (panel.querySelector('[tabindex="-1"]') || panel.querySelector('input:checked') || panel.querySelector('button'))?.focus();
  });
}

const starsRo = (rating) => {
  const n = clampRating(rating);
  return `<span class="stars-ro" role="img" aria-label="${n} of 5 stars">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</span>`;
};
const qtySuffix = (q) => (Number(q) > 1 ? ` ×${num(q)}` : '');

function windowBar(w, win, now) {
  const start = Math.min(Number(w.vintage) || win.from - 1, win.from - 1, now.getFullYear());
  const end = Math.max(win.to + 2, now.getFullYear() + 1);
  const span = end - start;
  const pct = (y) => ((y - start) / span) * 100;
  const nowY = now.getFullYear() + now.getMonth() / 12;
  return `<div class="winbar" role="img" aria-label="Drinking window ${win.from} to ${win.to}, peak around ${win.peak}">
    <div class="winbar-track">
      <span class="winbar-window" style="left:${pct(win.from)}%;width:${pct(win.to + 1) - pct(win.from)}%"></span>
      <span class="winbar-peak" style="left:${pct(win.peak + 0.5)}%" title="Peak ~${win.peak}"></span>
      <span class="winbar-now" style="left:${Math.min(100, pct(nowY))}%"><em>Now</em></span>
    </div>
    <div class="winbar-scale"><span>${start}</span><span>Drink ${win.from}–${win.to}, best around ${win.peak}</span><span>${end}</span></div>
  </div>`;
}

const reasonLabel = (r) => ({ drank: 'Drank', gifted: 'Gifted', sold: 'Sold', spoiled: 'Spoiled' }[r] || 'Drank');
/** "Sold ×2 for $90". */
const whatHappened = (c) => `${reasonLabel(c.reason)}${qtySuffix(c.qty)}${c.reason === 'sold' && amount(c.received) !== null ? ` for ${money(c.received)}` : ''}`;

// ---------- Add / edit ----------
let pendingPhoto = null;

function renderAdd() {
  const mode = readerMode();
  $('#reader-hint').textContent = {
    claude: `Claude will read the label: the photo is sent to Anthropic with your API key${hasClaudeConsent() ? '' : ' (you’ll be asked first)'}. It identifies the wine and suggests a drinking window and market price.`,
    ocr: 'On-device text recognition (English, French, Italian, Spanish, German and Portuguese labels) reads the label and looks the words up in the reference table. The photo stays on this device. The first scan downloads the reader (about 19 MB); after that it works offline. If it can’t make out the lettering, find the wine by name below, or add an Anthropic API key in Settings for full wine recognition.',
    off: 'Label reading is off. The photo will be attached to the bottle.',
  }[mode];
  if (!$('#add-form-host').innerHTML) showForm({});
}

function readerMode() {
  const s = state.settings;
  if (s.reader === 'auto') return s.apiKey ? 'claude' : 'ocr';
  if (s.reader === 'claude' && !s.apiKey) return 'ocr';
  return s.reader;
}

// ---------- Claude: permission and the API key ----------
// Saving a key is not permission to send photos: the first Claude scan asks
// (#dlg-consent). The answer "Send to Anthropic" is remembered; withdrawing it
// in Settings makes the next scan ask again. Web lookups ask on their own
// button (or the "look up after scanning" setting), so they're not asked here.
const CONSENT_VERSION = '1';
const SESSION_KEY = 'cellarbook.apiKey';
const hasClaudeConsent = () => String(state.settings.claudeConsent || '').startsWith(`${CONSENT_VERSION}|`);
const consentDate = () => {
  const at = new Date(String(state.settings.claudeConsent || '').split('|')[1] || NaN);
  return Number.isNaN(at.getTime()) ? '' : at.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};
const session = () => { try { return globalThis.sessionStorage || null; } catch { return null; } };

/** In "this tab only" mode the key lives in sessionStorage, not the database. */
function loadSessionKey() {
  if (state.settings.keyStorage !== 'session') return;
  try { state.settings.apiKey = session()?.getItem(SESSION_KEY) || ''; } catch { state.settings.apiKey = ''; }
}

/** Save the key where the chosen mode keeps it (and nowhere else). Throws if the write fails. */
async function storeKey(value, mode = state.settings.keyStorage) {
  if (mode === 'session') {
    try { if (value) session()?.setItem(SESSION_KEY, value); else session()?.removeItem(SESSION_KEY); } catch { /* blocked: memory only */ }
    await db.setSetting('apiKey', '');
  } else {
    await db.setSetting('apiKey', value);
    try { session()?.removeItem(SESSION_KEY); } catch { /* blocked */ }
  }
}

async function setClaudeConsent(granted) {
  const value = granted ? `${CONSENT_VERSION}|${new Date().toISOString()}` : '';
  const prev = state.settings.claudeConsent;
  state.settings.claudeConsent = value;
  try {
    await db.setSetting('claudeConsent', value);
  } catch (err) {
    state.settings.claudeConsent = prev;
    throw err;
  }
}

/** Ask before the first photo goes to Anthropic. Resolves 'send', 'device' or 'cancel'. */
function askClaudeConsent() {
  const dlg = $('#dlg-consent');
  $('#consent-lookup').hidden = state.settings.lookupAfterScan !== 'on';
  dlg.returnValue = '';
  return new Promise((resolve) => {
    dlg.addEventListener('close', () => {
      resolve(['send', 'device'].includes(dlg.returnValue) ? dlg.returnValue : 'cancel');
      setTimeout(restoreFocus, 0);
    }, { once: true });
    rememberOpener();
    dlg.showModal();
    dlg.querySelector('button[value="cancel"]').focus();
  });
}

/** Show a photo in a preview box without building HTML from it. */
function setPreview(box, dataUrl, alt) {
  const img = document.createElement('img');
  img.src = dataUrl;
  img.alt = alt;
  box.replaceChildren(img);
}

function setupAdd() {
  const preview = $('#capture-preview');
  preview.dataset.empty = preview.innerHTML;
  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      // One decode, three sizes: one to send to Claude, a sharper one for on-device
      // reading (small lettering survives), and a small one to keep.
      const [big, small, sharp] = await resizeImageSet(file, [[1280, 0.85], [640, 0.78], [2048, 0.9]]);
      if (!isSafeImageDataUrl(small)) throw new Error('Couldn’t prepare that photo. Try another one');
      pendingPhoto = small;
      setPreview($('#capture-preview'), pendingPhoto, 'Label photo');
      await readLabel(big, sharp);
    } catch (err) {
      toast(err.message || String(err), true);
    }
  };
  $('#photo-camera').addEventListener('change', onFile);
  $('#photo-library').addEventListener('change', onFile);
  setupRefSearch();
  // File inputs stay hidden; real buttons open them, so keyboard and switch users reach them.
  $$('[data-pick]').forEach((b) => b.addEventListener('click', () => $(`#${b.dataset.pick}`).click()));
  $('#manual-entry').addEventListener('click', () => {
    // Keep whatever is already in the form (e.g. what a label scan found); just take the user there.
    if (!$('#add-form-host form')) showForm({});
    const f = $('#add-form-host input[name=producer]');
    f?.focus({ preventScroll: true });
    f?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
}

// Claude failures where the free on-device reader is still worth a try.
const OCR_FALLBACK = new Set(['auth', 'billing', 'overloaded', 'network', 'rate_limit', 'server', 'timeout']);
const notALabel = (f) => f.confidence === 'low' && !f.producer && !f.name && !f.vintage;

const USD_SYMBOLS = new Set(['$', 'US$', 'USD']);
const currencyIsUsd = () => USD_SYMBOLS.has(String(state.settings.currency || '').trim().toUpperCase());

// Photos are read one at a time, newest wins: the reader can't do two at once, and a slow
// reading of an earlier photo must not replace a later one's.
let scanSeq = 0;
let scanQueue = Promise.resolve();
function readLabel(...args) {
  const seq = ++scanSeq;
  scanQueue = scanQueue.then(() => (seq === scanSeq ? readOneLabel(seq, ...args) : undefined));
  const mine = scanQueue;
  scanQueue = mine.catch(() => {});
  return mine;
}

// What a wine of each reference-table tier typically sells for in the US, a 750 ml bottle:
// [from, to, one rough figure for the middle]. Broad on purpose: the table has no prices.
// The top tier has no middle: its wines run from $200 to many thousands.
const TIER_PRICES = { everyday: [0, 20, 15], premium: [20, 60, 35], fine: [60, 200, 110], icon: [200, 0, 0] };
/** { text: "US$60–$200", mid (0 if there is none) } for a reference entry and bottle size, or null. */
function typicalPrice(entry, sizeMl = 750) {
  const t = TIER_PRICES[entry?.tier];
  if (!t) return null;
  const [from, to, mid] = t.map((n) => Math.round((n * (Number(sizeMl) || 750)) / 750));
  const usd = (n) => `$${n.toLocaleString()}`;
  return { mid, text: !from ? `under US${usd(to)}` : !to ? `US${usd(from)} or more` : `US${usd(from)}–${usd(to)}` };
}

const marketRange = (entry, sizeMl) => {
  const p = typicalPrice(entry, sizeMl);
  return p ? `typically ${p.text} a bottle` : '';
};

// ---------- Take a bottle out by photo ----------
// Reads the label like "Add a bottle" does, finds it among the wines in the cellar, then opens the
// same sheet as "Open": nothing leaves the inventory until that is confirmed. The photo isn't kept.
let takeoutSeq = 0;
/** `ask` false: Claude only if its use was already allowed, else on this device without a question. */
async function readForTakeOut(big, sharp, say, { ask = true } = {}) {
  const ocr = async () => {
    say('Loading text recognition…');
    const tbl = await getRefDb();
    const res = await ocrLabel(sharp, (p, phase) => say(phase === 'loading' ? 'Loading text recognition…' : 'Reading label…'),
      { score: (text) => (tbl ? ocrMatchScore(text, tbl) : 0) });
    const r = interpretReading(res, tbl);
    return { text: [r.readText, ...(res.texts || [])].join('\n'), fields: r.fields, entry: r.entry, candidates: r.candidates };
  };
  if (readerMode() !== 'claude') return ocr(); // also when reading is off: this was asked for, and stays on the device
  if (!hasClaudeConsent()) {
    if (!ask) return ocr();
    const choice = await askClaudeConsent();
    if (choice === 'cancel') return null;
    if (choice !== 'send') return ocr();
    try { await setClaudeConsent(true); } catch (err) { dbError(err, 'remember your choice'); }
  }
  say('Claude is reading the label…');
  try {
    const { fields = {} } = await claudeReadLabel(big, state.settings.apiKey, state.settings.model || 'claude-opus-5-5');
    return { text: '', fields, entry: null };
  } catch (err) {
    if (!OCR_FALLBACK.has(err?.code)) throw err;
    return ocr();
  }
}
function setupTakeOut() {
  const dlg = $('#dlg-takeout');
  const status = $('#takeout-status');
  const list = $('#takeout-list');
  const say = (t) => { if (status.textContent !== t) status.textContent = t; };
  const takeOut = (id) => {
    dlg.close();
    if (state.wines.some((w) => w.id === id && Number(w.quantity) > 0)) openDrink(id);
    else toast('That bottle is no longer in your cellar', true); // another tab took it out meanwhile
  };
  const show = (matches) => {
    list.innerHTML = matches.map(({ wine: w, otherVintage }) => `<li><button class="btn" type="button" data-id="${esc(w.id)}">
      <strong>${esc(withSize(`${wineTitle(w)} ${vintageLabel(w)}`, w.sizeMl))}</strong>
      <span class="muted small">${esc([`${w.quantity} in cellar`, [w.location, w.bin].filter(Boolean).join(', '), otherVintage ? 'different vintage from the label' : ''].filter(Boolean).join(', '))}</span></button></li>`).join('');
  };
  list.addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) takeOut(b.dataset.id); });
  $$('[data-takeout]').forEach((b) => b.addEventListener('click', () => {
    if (!state.wines.some((w) => Number(w.quantity) > 0)) { toast('Your cellar is empty: there is nothing to take out', true); return; }
    list.replaceChildren();
    say('Photograph the front label. You confirm before anything is removed.');
    dlg.showModal();
  }));
  $('#takeout-cancel').addEventListener('click', () => dlg.close());
  $('#takeout-find').addEventListener('click', () => {
    dlg.close();
    const search = () => { $('#f-search').focus(); $('#f-search').select(); };
    if (currentView() === 'cellar' && !isMapRoute()) { search(); return; }
    nav.navigate('#cellar', search);
  });
  dlg.addEventListener('close', () => { takeoutSeq++; }); // a reading still running no longer counts
  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const seq = ++takeoutSeq;
    const current = () => seq === takeoutSeq && dlg.open;
    list.replaceChildren();
    say('Preparing the photo…');
    try {
      const [big, sharp] = await resizeImageSet(file, [[1280, 0.85], [2048, 0.9]]);
      // The reader can't do two photos at once: wait for one being read for "Add a bottle".
      const job = scanQueue.then(() => (current() ? readForTakeOut(big, sharp, (t) => { if (current()) say(t); }) : null));
      scanQueue = job.catch(() => {});
      const read = await job;
      if (!current()) return;
      if (!read) { say('Label not read. Take another photo, or find the bottle in your cellar.'); return; }
      const { matches, clear } = matchCellar(state.wines, read);
      if (clear) { takeOut(matches[0].wine.id); return; }
      show(matches);
      say(matches.length ? 'Which bottle is it?' : 'Couldn’t match this label to a bottle in your cellar. Try a closer, straight-on photo, or find it by name.');
      list.querySelector('button')?.focus();
    } catch (err) {
      if (current()) say(`Couldn’t read the label: ${String(err?.message || err).replace(/\.$/, '')}. You can find the bottle in your cellar instead.`);
    }
  };
  $('#takeout-camera').addEventListener('change', onFile);
  $('#takeout-library').addEventListener('change', onFile);
}

// ---------- "Do I have this?" ----------
// For standing in a shop: read a label, or type a name, and say what the cellar and history know of
// it (js/cellarmatch.js doIHave). Changes nothing; the photo is kept only if the wine is then added.
let haveSeq = 0;
let haveRead = null; // the label last read, with its photo, for "Add this wine"
/** The last rating and note of a wine's opened bottles, newest first: they may be from different days. */
function lastOpened(entries) {
  const list = [...entries].sort((a, b) => localDate(b.date) - localDate(a.date));
  return { last: list[0], rated: list.find((c) => c.rating), noted: list.find((c) => c.notes) };
}
function haveRowHTML(w) {
  const n = Number(w.quantity) || 0;
  const { last, rated, noted } = lastOpened(w.entries || state.consumed.filter((c) => c.wineId === w.id));
  const placed = slotSummary(findWineSlots(w, state.racks));
  const where = [[w.location, w.bin].filter(Boolean).join(', '), placed].filter(Boolean).join(' · ');
  const note = noted ? noted.notes.replace(/\s+/g, ' ') : '';
  const inside = `<strong>${esc(wineTitle(w))} ${esc(vintageLabel(w))}</strong>
    <span class="small">${w.id ? `${esc(sizeLabel(w.sizeMl) || '750 ml')} · ` : ''}<b>${n ? `${num(n)} in cellar` : 'None left'}</b>${n && where ? ` · ${esc(where)}` : ''}</span>
    ${n ? badge(readiness(w, today())) : ''}
    ${last ? `<span class="small muted">Last opened ${esc(fmtDate(last.date))} ${rated ? starsRo(rated.rating) : ''}</span>` : ''}
    ${note ? `<span class="small have-note">“${esc(note.length > 160 ? `${note.slice(0, 160).trim()}…` : note)}”</span>` : ''}`;
  return `<li>${w.id ? `<button class="btn" type="button" data-id="${esc(w.id)}">${inside}</button>` : `<div class="have-gone">${inside}</div>`}</li>`;
}
function setupHave() {
  const dlg = $('#dlg-have');
  const input = $('#have-name');
  const status = $('#have-status');
  const list = $('#have-list');
  const add = $('#have-add');
  const say = (t) => { if (status.textContent !== t) status.textContent = t; };
  const clear = () => { haveRead = null; list.replaceChildren(); add.hidden = true; say(''); };
  const show = (read) => {
    const r = doIHave([...state.wines, ...finishedOnly(state.consumed, state.wines)], read);
    const f = read.fields || {};
    const name = [f.producer, f.name, f.vintage].filter(Boolean).join(' ');
    status.innerHTML = `<strong class="have-answer" data-answer="${esc(r.answer)}">${esc(r.headline)}</strong>
      ${r.detail ? `<span>${esc(r.detail)}</span>` : ''}${name ? `<span class="small muted">Label read as: ${esc(name)}</span>` : ''}`;
    list.innerHTML = r.groups.map(({ title, wines }) => `<h3>${esc(title)}</h3>
      <ul class="takeout-list">${wines.slice(0, 8).map(haveRowHTML).join('')}</ul>${wines.length > 8 ? `<p class="small muted">And ${num(wines.length - 8)} more. Type more of the name to narrow it down.</p>` : ''}`).join('');
    add.hidden = false;
  };
  $('#have-open').addEventListener('click', () => {
    clear();
    input.value = '';
    rememberOpener();
    dlg.showModal();
  });
  $('#have-close').addEventListener('click', () => dlg.close());
  dlg.addEventListener('close', () => { haveSeq++; }); // a reading still running no longer counts
  list.addEventListener('click', (e) => {
    const b = e.target.closest('[data-id]');
    if (!b) return;
    dlg.close();
    openWine(b.dataset.id);
  });
  const byName = debounce(() => {
    const query = input.value.trim();
    if (dlg.open && query.length > 1) show({ query });
  }, 200);
  input.addEventListener('input', () => {
    haveSeq++; // typing replaces a photo still being read
    if (input.value.trim().length < 2) clear(); else haveRead = null;
    byName();
  });
  add.addEventListener('click', async () => {
    const read = haveRead;
    const query = input.value.trim();
    dlg.close();
    if (read) {
      pendingPhoto = read.photo;
      if (pendingPhoto) setPreview($('#capture-preview'), pendingPhoto, 'Label photo');
      hideScanHelp();
      if (!$('#add-form-host form')) showForm({});
      const scanRef = read.entry ? { entry: read.entry } : read.candidates?.length ? { candidates: read.candidates } : null;
      const form = $('#add-form-host form');
      form.applyScan(read.fields, pendingPhoto, 'Filled in from the label. Check the details and save.', scanRef);
      form.setValueNote(read.fields.valueUsd);
      return;
    }
    const search = $('#ref-search-input');
    search.value = query;
    search.focus();
    search.scrollIntoView({ block: 'center' });
    search.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const seq = ++haveSeq;
    const current = () => seq === haveSeq && dlg.open;
    clear();
    input.value = '';
    say('Preparing the photo…');
    try {
      const [big, small, sharp] = await resizeImageSet(file, [[1280, 0.85], [640, 0.78], [2048, 0.9]]);
      // The reader can't do two photos at once: wait for one being read for "Add a bottle".
      const job = scanQueue.then(() => (current() ? readForTakeOut(big, sharp, (t) => { if (current()) say(t); }, { ask: false }) : null));
      scanQueue = job.catch(() => {});
      const read = await job;
      if (!read || !current()) return;
      const fields = { ...read.fields };
      if (fields.value) { fields.valueUsd = fields.value; if (!currencyIsUsd()) delete fields.value; } // as when adding
      const byClaude = !read.text;
      if (byClaude && notALabel(fields)) { say('That doesn’t look like a wine label. Try another photo, or type its name.'); return; }
      // Which wine of the table Claude's names mean, so the same wine under a slightly different name is found.
      const entry = read.entry || (byClaude ? (await matchReference(fields))?.entry : null) || null;
      if (!current()) return;
      haveRead = { ...read, fields, entry, photo: isSafeImageDataUrl(small) ? small : null };
      show({ ...haveRead, sureNames: byClaude });
      status.focus();
    } catch (err) {
      if (current()) say(`Couldn’t read the label: ${String(err?.message || err).replace(/\.$/, '')}. Type its name instead.`);
    }
  };
  $('#have-camera').addEventListener('change', onFile);
  $('#have-library').addEventListener('change', onFile);
}

async function readOneLabel(seq, dataUrl, ocrUrl = dataUrl, forceMode = '') {
  hideScanHelp();
  lastScan = { dataUrl, ocrUrl };
  let mode = forceMode || readerMode();
  if (mode === 'claude' && !hasClaudeConsent()) {
    const choice = await askClaudeConsent();
    if (choice === 'cancel') {
      const msg = 'Label not read. The photo is attached: type the details, or choose the photo again to read it.';
      const form = $('#add-form-host form');
      if (form?.applyScan) form.applyScan({}, pendingPhoto, msg);
      else showForm({ photo: pendingPhoto }, msg);
      return;
    }
    if (choice === 'send') {
      try { await setClaudeConsent(true); } catch (err) { dbError(err, 'remember your choice'); }
    } else {
      mode = 'ocr'; // this photo only
    }
  }
  const prog = $('#scan-progress');
  const setProg = (p, text) => {
    prog.hidden = false;
    prog.querySelector('span').style.width = `${Math.round(p * 100)}%`;
    prog.querySelector('em').textContent = text;
  };
  let scanRef = null; // { entry } or { candidates } from the reference table, for the form
  let ocrWeak = false; // on-device reading found no wine: offer the other ways in
  let readText = ''; // what the on-device reader saw, shown as such when no wine is matched
  const runOcr = async () => {
    prog.classList.remove('indeterminate');
    setProg(0.02, 'Loading text recognition…');
    // The reference table loads alongside the engine; each reading pass is scored by how
    // well its words name a wine in it, so a further pass runs only when it may help.
    let tbl = null;
    const tblP = getRefDb().then((t) => { tbl = t; return t; });
    const res = await ocrLabel(ocrUrl, (p, phase) => setProg(p, phase === 'loading'
      ? `Loading text recognition… ${Math.round(p * 100)}%`
      : phase === 'retrying' ? `Reading label another way… ${Math.round(p * 100)}%` : `Reading label… ${Math.round(p * 100)}%`),
    { score: (text) => (tbl ? ocrMatchScore(text, tbl) : 0) });
    await tblP;
    const read = interpretReading(res, tbl);
    readText = read.readText;
    if (read.entry) scanRef = { entry: read.entry };
    else if (read.candidates.length) scanRef = { candidates: read.candidates };
    return read.fields;
  };
  const ocrMessage = (f) => {
    if (scanRef?.entry) return `Matched the label to ${entryLabel(scanRef.entry)} in the reference table.${typicalPrice(scanRef.entry) ? ` Market price: ${marketRange(scanRef.entry, f.sizeMl)}.` : ''} Check the details and save.`;
    if (scanRef?.candidates) return 'Read part of the label. Is it one of the wines listed below the name? If not, find it by name above, or type the details.';
    ocrWeak = true;
    const claude = state.settings.apiKey ? '' : ' Claude can read most labels: add an Anthropic API key in Settings.';
    if (f.producer) return `This wine isn’t in the reference table. The details below are as printed on the label: check them, or find the wine by name above.${claude}`;
    if (f.vintage || f.region || f.varietal) return `Couldn’t make out which wine this is, so the producer and name are left blank. Find the wine by name above, or type them.${claude}`;
    return `Couldn’t read this label. On-device text recognition often can’t read script or decorative lettering. Find the wine by name above, or type the details.${claude}`;
  };
  let fields = {};
  let message = '';
  let claudeRead = false;
  try {
    if (mode === 'claude') {
      setProg(0.35, 'Claude is reading the label…');
      prog.classList.add('indeterminate');
      try {
        const res = await claudeReadLabel(dataUrl, state.settings.apiKey, state.settings.model || 'claude-opus-5-5');
        fields = { ...(res.fields || {}) };
        // Claude's value is a typical US price in US dollars. It fills the value only when the
        // currency is US dollars; otherwise it is shown, labelled, next to the field.
        if (fields.value) {
          fields.valueUsd = fields.value;
          if (!currencyIsUsd()) delete fields.value;
        }
        claudeRead = !notALabel(fields);
        if (notALabel(fields)) message = 'That doesn’t look like a wine label. Try another photo, or type the details.';
        else message = fields.confidence === 'low' ? 'Low confidence. Please check the details.' : 'Label read. Check the details and save.';
        if (claudeRead && fields.valueUsd > 0) message += ` Market price: about US$${Math.round(fields.valueUsd).toLocaleString()} (Claude’s estimate).`;
      } catch (err) {
        if (!OCR_FALLBACK.has(err?.code)) throw err;
        // Auth/billing: the whole message (it says to check Settings). Otherwise just its first sentence.
        const why = `${['auth', 'billing'].includes(err.code) ? err.message : err.message.replace(/\. .*$/s, '')}.`;
        fields = await runOcr();
        message = `${why} Used on-device reading instead. ${ocrMessage(fields)}`;
      }
    } else if (mode === 'ocr') {
      fields = await runOcr();
      message = ocrMessage(fields);
    }
  } catch (err) {
    message = `Couldn’t read the label: ${String(err?.message || err).replace(/\.$/, '')}. You can find the wine by name above, or type the details.`;
    ocrWeak = true;
  } finally {
    prog.hidden = true;
    prog.classList.remove('indeterminate');
  }
  if (seq !== scanSeq) return; // a newer photo was taken meanwhile: its reading is the one that counts
  if (!$('#add-form-host form')) showForm({});
  $('#add-form-host form').applyScan(fields, pendingPhoto, message, scanRef);
  $('#add-form-host form')?.setValueNote?.(fields.valueUsd);
  if (ocrWeak) showScanHelp();
  if (readText && !scanRef?.entry) showReadText(readText);
  // Opted in under Settings (which explains that this sends the wine's details to Anthropic).
  if (claudeRead && state.settings.lookupAfterScan === 'on') $('#add-form-host form')?.startLookup?.({ auto: true });
}

// ----- When on-device reading finds nothing: the other ways in -----
let lastScan = null; // the photo last read, so "Read with Claude" can send it without picking it again
function hideScanHelp() {
  const el = $('#scan-help');
  el.hidden = true;
  el.replaceChildren();
  $('#scan-text').hidden = true;
}
/** The reader's raw text, labelled as that: it may be garbled, so it never goes in the form unchecked. */
function showReadText(text) {
  $('#scan-text p').textContent = text;
  $('#scan-text').hidden = false;
}
function showScanHelp() {
  const el = $('#scan-help');
  const claude = state.settings.apiKey && lastScan;
  el.innerHTML = `<button class="btn" type="button" data-scan-find>Find it by name</button>
    ${claude ? '<button class="btn" type="button" data-scan-claude>Read with Claude instead</button>' : ''}`;
  el.querySelector('[data-scan-find]').addEventListener('click', () => {
    const input = $('#ref-search-input');
    input.focus();
    input.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  el.querySelector('[data-scan-claude]')?.addEventListener('click', () => {
    const { dataUrl, ocrUrl } = lastScan;
    readLabel(dataUrl, ocrUrl, 'claude');
  });
  el.hidden = false;
}

// ----- "Find wine in the reference table": type-ahead over producer and wine -----
const REF_SEARCH_LIMIT = 8;
function setupRefSearch() {
  const input = $('#ref-search-input');
  const list = $('#ref-search-list');
  const status = $('#ref-search-status');
  let results = [];
  let active = -1;
  let seq = 0;
  let chosen = false;
  const close = () => {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  };
  const setActive = (k) => {
    active = k;
    list.querySelectorAll('[role=option]').forEach((li, j) => li.setAttribute('aria-selected', String(j === k)));
    const li = list.querySelector(`#ref-opt-${k}`);
    if (li) { input.setAttribute('aria-activedescendant', li.id); li.scrollIntoView({ block: 'nearest' }); }
    else input.removeAttribute('aria-activedescendant');
  };
  const choose = (k) => {
    const e = results[k];
    if (!e) return;
    if (!$('#add-form-host form')) showForm({});
    const form = $('#add-form-host form');
    const { year } = splitYear(input.value, maxVintage());
    if (e.kind === 'wine') form.useOwn(e.wine, { year }); else form.useEntry(e, { year });
    refSearchUsed = true;
    chosen = true;
    seq++;
    hideScanHelp();
    input.value = '';
    close();
    results = [];
    status.textContent = `Filled in ${e.kind === 'wine' ? wineTitle(e.wine) : entryLabel(e)}. Check the details and save.`;
    form.querySelector('.ref-match')?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const render = () => {
    if (!results.length) { list.replaceChildren(); close(); return; }
    list.innerHTML = results.map((e, k) => `<li role="option" id="ref-opt-${k}" aria-selected="false" data-k="${k}">
      <span class="ref-opt-name">${esc(e.kind === 'wine' ? wineTitle(e.wine) : entryLabel(e))}</span>
      <span class="ref-opt-meta">${esc(e.kind === 'wine' ? cellarMeta(e) : [REF_TYPES[e.type], e.appellation || e.region, e.country].filter(Boolean).join(' · '))}</span></li>`).join('');
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    setActive(-1);
  };
  const run = async () => {
    const my = ++seq;
    const q = input.value;
    if (!q.trim()) { results = []; render(); status.textContent = ''; return; }
    // Wines the person already has come first, and at once: the table may still be loading.
    const own = suggestWines(cellarWines(state.wines), q, { limit: 3 });
    if (own.length) { results = own; render(); }
    const tbl = await getRefDb();
    if (my !== seq) return;
    if (!tbl) {
      results = own; render();
      status.textContent = own.length ? 'Only wines from your cellar: the reference table couldn’t be loaded.' : 'The reference table couldn’t be loaded. Check your connection and try again.';
      return;
    }
    const seen = new Set(own.flatMap((it) => it.wines.map((x) => x.refId)).filter(Boolean));
    let r = searchReference(q, tbl, { limit: REF_SEARCH_LIMIT });
    if (!r.total && splitYear(q).year) r = searchReference(splitYear(q).text, tbl, { limit: REF_SEARCH_LIMIT }); // the table has no years
    const rest = r.entries.filter((e) => !seen.has(e.id));
    r = { ...r, total: r.total - (r.entries.length - rest.length) + own.length };
    results = [...own, ...rest].slice(0, REF_SEARCH_LIMIT);
    const at = active; // chosen with the arrow keys while the table loaded
    render();
    if (at >= 0 && at < own.length) setActive(at);
    status.textContent = !r.total ? `No wine in the reference table matches “${q.trim()}”. Type the details in the form instead.`
      : r.total > results.length ? `${results.length} of ${r.total} wines shown. Keep typing to narrow the list.`
        : `${plural(r.total, 'wine')} found. Use the arrow keys to choose.`;
  };
  // A search still waiting when a wine is chosen must not run: it would wipe the "Filled in" status.
  const debounced = debounce(() => { if (!chosen) run(); }, 120);
  input.addEventListener('focus', () => { getRefDb(); });
  input.addEventListener('input', () => { chosen = false; debounced(); });
  input.addEventListener('keydown', (ev) => {
    const n = results.length;
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      if (list.hidden && n) { render(); }
      if (n) setActive(active < n - 1 ? active + 1 : 0);
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      if (n && !list.hidden) setActive(active > 0 ? active - 1 : n - 1);
    } else if (ev.key === 'Enter') {
      if (!list.hidden && active >= 0) { ev.preventDefault(); choose(active); }
      else if (!list.hidden && n === 1) { ev.preventDefault(); choose(0); }
    } else if (ev.key === 'Escape') {
      if (!list.hidden) { ev.preventDefault(); close(); } else if (input.value) { ev.preventDefault(); input.value = ''; results = []; status.textContent = ''; }
    }
  });
  // Keep focus in the input while an option is pressed (so blur doesn't close the list first).
  list.addEventListener('pointerdown', (ev) => ev.preventDefault());
  list.addEventListener('click', (ev) => {
    const li = ev.target.closest('[role=option]');
    if (li) choose(Number(li.dataset.k));
  });
  input.addEventListener('blur', () => close());
}

let refSearchUsed = false; // the wine in the form was found by typing its name
const MORE_KEY = 'cellarbook.moreDetails';
function moreDetailsOpen() { try { return localStorage.getItem(MORE_KEY) === 'open'; } catch { return false; } }
function setMoreDetails(open) { try { localStorage.setItem(MORE_KEY, open ? 'open' : 'shut'); } catch { /* private mode */ } }

function showForm(w, message = '') {
  const host = $('#add-form-host');
  host.innerHTML = '';
  host.appendChild(wineForm(w, message, async (saved, msg, { next, data }) => {
    const byName = refSearchUsed;
    refSearchUsed = false;
    pendingPhoto = null;
    $('#capture-preview').innerHTML = $('#capture-preview').dataset.empty;
    host.innerHTML = ''; // the next visit to Add starts with a fresh form
    if (next) {
      // The next bottle from the same delivery: same place and date.
      hideScanHelp();
      $('#ref-search-status').textContent = '';
      showForm({ location: data.location, purchaseDate: data.purchaseDate });
      toast(`${msg || `Added ${wineTitle(saved)}`}. Ready for the next one`);
      const to = byName ? $('#ref-search-input') : $('#add-title');
      if (!byName) to.tabIndex = -1;
      to.focus({ preventScroll: true });
      (byName ? $('#ref-search') : $('#view-add')).scrollIntoView({ block: 'start' });
      return;
    }
    toast(msg || `Added ${wineTitle(saved)}`);
    go('cellar');
  }));
  if (message) host.querySelector('.notice')?.scrollIntoView({ block: 'nearest' });
}

/** A message at the top of the open wine sheet. */
function sheetNote(msg) {
  $('#saved-note')?.remove();
  $('#dlg-wine-body .detail-head')?.after(htmlEl(`<p class="notice" id="saved-note" role="status" tabindex="-1">${esc(msg)}</p>`));
  $('#saved-note')?.scrollIntoView({ block: 'nearest' });
}

function editWine(id) {
  const w = state.wines.find((x) => x.id === id);
  if (!w) return;
  cancelSheetLookup();
  const dlg = $('#dlg-wine');
  const body = $('#dlg-wine-body');
  body.dataset.wine = '';
  setActionBar(dlg, null);
  body.innerHTML = `<div class="detail-head"><h2 id="dlg-wine-title">Edit ${esc(wineTitle(w))}</h2><button class="icon-btn close" type="button" aria-label="Close" data-close>×</button></div>`;
  body.querySelector('[data-close]').onclick = () => closeSheet(dlg);
  body.appendChild(wineForm(w, '', (saved, msg) => {
    dlg.close(); rerender(); openWine(id);
    // In the sheet itself: a toast would be behind it.
    if (msg) sheetNote(msg);
  }, () => { if (mayClose(dlg)) openWine(id); }));
  if (!dlg.open) dlg.showModal();
  body.querySelector('input[name=producer]').focus();
}

const sizeOptions = (current) => {
  const cur = Number(current) || 750;
  // Keep an imported or scanned size (e.g. 620 ml clavelin) selectable instead of silently changing it.
  const sizes = BOTTLE_SIZES.includes(cur) ? BOTTLE_SIZES : [...BOTTLE_SIZES, cur].sort((a, b) => a - b);
  return sizes.map((s) => `<option value="${s}" ${s === cur ? 'selected' : ''}>${s}</option>`).join('');
};

const maxVintage = () => today().getFullYear() + 1;

/** A field's suggestions: what the person's other wines say there, then `more`. */
const cellarList = (id, k, more = []) => `<datalist id="${id}">${[...new Set([...state.wines.map((x) => String(x[k] || '').trim()).filter(Boolean).sort((a, b) => a.localeCompare(b)), ...more])]
  .map((l) => `<option value="${esc(l)}">`).join('')}</datalist>`;
const cellarMeta = (it) => (it.kind === 'producer' ? `${plural(it.count, 'wine')} in your cellar`
  : [it.bottles ? `${num(it.bottles)} in your cellar` : 'You’ve had this', it.years.slice(0, 4).join(', ')].filter(Boolean).join(' · '));
/** Offer the person's own wines under a field of the wine form as they type in it. `pick(item)` fills the form. */
function cellarSuggest(input, find, pick) {
  const list = document.createElement('ul');
  list.id = `own-${uid()}`;
  list.className = 'combo-list';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'From your cellar');
  list.hidden = true;
  input.closest('.combo').append(list);
  for (const [k, val] of [['role', 'combobox'], ['aria-autocomplete', 'list'], ['aria-expanded', 'false'], ['aria-controls', list.id]]) input.setAttribute(k, val);
  let items = [];
  let active = -1;
  const setActive = (k) => {
    active = k;
    [...list.children].forEach((li, j) => li.setAttribute('aria-selected', String(j === k)));
    const li = list.children[k];
    if (li) { input.setAttribute('aria-activedescendant', li.id); li.scrollIntoView({ block: 'nearest' }); } else input.removeAttribute('aria-activedescendant');
  };
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); setActive(-1); };
  const choose = (k) => { const it = items[k]; close(); if (it) pick(it); };
  input.addEventListener('input', () => {
    items = find(input.value);
    list.innerHTML = items.map((it, k) => `<li role="option" id="${list.id}-${k}" aria-selected="false" data-k="${k}">
      <span class="ref-opt-name">${esc(it.kind === 'producer' ? it.producer : wineTitle(it.wine))}</span><span class="ref-opt-meta">${esc(cellarMeta(it))}</span></li>`).join('');
    if (!items.length) { close(); return; }
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    setActive(-1);
  });
  input.addEventListener('keydown', (e) => {
    if (list.hidden || e.isComposing) return;
    const n = items.length;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active < n - 1 ? active + 1 : 0); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active > 0 ? active - 1 : n - 1); }
    else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); choose(active); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
  });
  list.addEventListener('pointerdown', (e) => e.preventDefault()); // keep focus, so blur doesn't close the list first
  list.addEventListener('click', (e) => { const li = e.target.closest('[role=option]'); if (li) choose(Number(li.dataset.k)); });
  input.addEventListener('blur', close);
}

function wineForm(w, message, onSavedCb, onCancel = null) {
  const form = document.createElement('form');
  const onSaved = (saved, msg) => { formSaved = true; return onSavedCb(saved, msg, { next: addNext, data: readForm(form) }); };
  form.className = 'wine-form panel';
  const v = (k, d = '') => esc(w[k] ?? d);
  const photo0 = safePhoto(w);
  const valueNoteId = `value-note-${uid()}`;
  form.innerHTML = `
    <p class="notice" ${message ? '' : 'hidden'}>${esc(message)}</p>
    <div class="form-grid">
      <div class="span-2 combo"><label>Producer <input name="producer" value="${v('producer')}" placeholder="Château Montrose" autocomplete="off" /></label></div>
      <div class="span-2 combo"><label>Wine / cuvée <input name="name" value="${v('name')}" placeholder="Saint-Estèphe" autocomplete="off" /></label></div>
      <div class="span-4 ref-match">
        <p class="ref-chip" role="status" aria-live="polite"></p>
        <div class="ref-pick" hidden></div>
      </div>
      <p class="sr-only ref-pick-status" role="status"></p>
      <label>Vintage <input name="vintage" type="number" min="1900" max="${maxVintage()}" value="${v('vintage')}" placeholder="Year" /></label>
      <label>Bottles <input name="quantity" type="number" min="0" max="${MAX_BOTTLES}" step="1" value="${v('quantity', 1)}" required /></label>
      <label>Type <select name="type">${WINE_TYPES.map((t) => `<option ${t === (w.type || 'Red') ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
      <label>Location <input name="location" value="${v('location')}" placeholder="Wine fridge, Basement rack A" list="dl-locs" /></label>
      <details class="span-4 more-details" ${w.id || moreDetailsOpen() ? 'open' : ''}><summary>More details <span class="more-sum"></span></summary>
      <div class="form-grid">
      <label>Grape(s) <input name="varietal" value="${v('varietal')}" list="dl-grapes" autocomplete="off" /></label>
      <label>Appellation <input name="appellation" value="${v('appellation')}" list="dl-appellation" autocomplete="off" /></label>
      <label>Region <input name="region" value="${v('region')}" list="dl-region" autocomplete="off" /></label>
      <label>Country <input name="country" value="${v('country')}" list="dl-country" autocomplete="off" /></label>
      <label>Size (ml) <select name="sizeMl">${sizeOptions(w.sizeMl)}</select></label>
      <label>Bin / slot <input name="bin" value="${v('bin')}" placeholder="Row 3, slot 4" list="dl-bin" autocomplete="off" /></label>
      <label>Purchase date <input name="purchaseDate" type="date" value="${v('purchaseDate', w.id ? '' : isoDay())}" /></label>
      <label>Price paid (per bottle) <input name="purchasePrice" type="number" min="0" step="0.01" value="${v('purchasePrice')}" /></label>
      <div class="value-field span-2">
        <label>Market price (per bottle) <input name="value" type="number" min="0" step="0.01" value="${v('value')}" aria-describedby="${valueNoteId} ${valueNoteId}-ref" /></label>
        <small class="muted value-note" id="${valueNoteId}">A guide, not an appraisal.</small>
        <small class="value-ref" hidden><span id="${valueNoteId}-ref"></span> <button type="button" class="btn-text" hidden></button></small>
        <small class="shop-note" role="status"></small>
      </div>
      <div class="span-4 price-form">${priceButtonHTML('form')}<div class="lookup-panel" aria-live="polite" hidden></div></div>
      <label>Score (critic or yours) <input name="score" type="number" min="0" max="100" value="${v('score')}" placeholder="e.g. 94" /></label>
      <fieldset class="span-4 window-field">
        <legend>Drinking window</legend>
        <div class="window-inputs">
          <label>From <input name="drinkFrom" type="number" min="1900" max="2150" value="${v('drinkFrom')}" /></label>
          <label>By <input name="drinkBy" type="number" min="1900" max="2150" value="${v('drinkBy')}" /></label>
          <p class="muted small window-est" aria-live="polite"></p>
        </div>
        <div class="win-prov window-prov"></div>
        <div class="lookup-row">${lookupButtonHTML('form')}</div>
        <div class="lookup-panel" aria-live="polite" hidden></div>
      </fieldset>
      <label class="span-4">Notes <textarea name="notes" rows="2">${v('notes')}</textarea></label>
      ${w.id ? `<div class="span-4 photo-field">
        <div class="form-photo" ${photo0 ? '' : 'hidden'}>${photo0 ? `<img src="${esc(photo0)}" alt="Current label photo" />` : ''}</div>
        <label>${photo0 ? 'Replace' : 'Add'} label photo <input name="photoFile" type="file" accept="image/*" /></label>
      </div>` : ''}
      </div></details>
    </div>
    ${['location', 'appellation', 'region', 'country', 'bin'].map((k) => cellarList(k === 'location' ? 'dl-locs' : `dl-${k}`, k)).join('')}
    ${cellarList('dl-grapes', 'varietal', ['Cabernet Sauvignon', 'Merlot', 'Pinot Noir', 'Syrah', 'Nebbiolo', 'Sangiovese', 'Tempranillo', 'Grenache', 'Malbec', 'Zinfandel', 'Chardonnay', 'Sauvignon Blanc', 'Riesling', 'Chenin Blanc', 'Pinot Grigio'])}
    <div class="dup-notice notice" role="alert" hidden></div>
    <div class="btn-row end">
      ${onCancel ? '<button class="btn btn-ghost" type="button" data-cancel>Cancel</button>' : ''}
      ${w.id ? '' : '<button class="btn" type="button" data-save-next>Save and add next</button>'}
      <button class="btn btn-primary" type="submit">${w.id ? 'Save changes' : 'Add to cellar'}</button>
    </div>`;
  const more = form.querySelector('.more-details');
  // Left open or shut the way the person last had it (the edit form always starts open).
  if (!w.id) more.querySelector('summary').addEventListener('click', () => setMoreDetails(!more.open));
  form.addEventListener('invalid', () => { more.open = true; }, true); // never leave a problem out of sight
  /** On the closed section: what it would show about drinking and price. */
  let summed = ['']; // the window part, kept for when only the price changes
  const sumUp = (win, guess) => {
    if (win !== undefined) summed = [win ? `Drink ${win.from}–${win.to}${guess ? ' (estimated)' : ''}` : ''];
    const price = Number(form.elements.namedItem('value').value) || 0;
    more.querySelector('.more-sum').textContent = [...summed, price ? `about ${money(price)} a bottle` : ''].filter(Boolean).join(', ');
  };
  // "Save and add next": remembered through the questions asked before saving.
  let addNext = false;
  form.querySelector('[data-save-next]')?.addEventListener('click', () => { addNext = true; form.requestSubmit(); });
  form.querySelector('[type=submit]').addEventListener('click', () => { addNext = false; });
  form.querySelector('[data-cancel]')?.addEventListener('click', onCancel);

  // A promise, so saving straight after picking a photo still waits for the resize.
  let newPhoto = null;
  form.photoFile?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    const box = form.querySelector('.form-photo');
    newPhoto = file
      ? resizeImage(file, 640, 0.78).then((url) => {
        if (!isSafeImageDataUrl(url)) throw new Error('Couldn’t prepare that photo. Try another one');
        if (form.photoFile.files?.[0] === file) { setPreview(box, url, 'New label photo'); box.hidden = false; }
        return url;
      }).catch((err) => { toast(err.message || String(err), true); return null; })
      : null;
    if (!file) { // picker cleared: show the current photo again
      if (photo0) setPreview(box, photo0, 'Current label photo'); else box.replaceChildren();
      box.hidden = !photo0;
    }
  });
  // Reference-table match for what's in the form: { fields (refId, refConf, cached
  // window…), entry } or null. Starts as the stored match of the wine being edited.
  // `basis` is what the cached window was worked out for (vintage, size, purchase date).
  const refBasis = (d) => `${Number(d.vintage) || ''}|${Number(d.sizeMl) || ''}|${d.purchaseDate || ''}`;
  let ref = w.refId ? { fields: Object.fromEntries(REF_FIELDS.filter((k) => k in w).map((k) => [k, w[k]])), entry: null, basis: refBasis(w) } : null;
  const withFormRef = (o) => {
    const base = withoutRef(o);
    if (!ref) return base;
    const merged = { ...base, ...ref.fields };
    const hasYears = (merged.drinkFrom !== '' && merged.drinkFrom != null) || (merged.drinkBy !== '' && merged.drinkBy != null);
    if (!hasYears) merged.windowSource = 'reference';
    return merged;
  };
  /** The form as a wine, its window years tagged with where they came from (no reference match). */
  const formWindowWine = (data = readForm(form)) => {
    if (data.drinkFrom === '' && data.drinkBy === '') return { ...data, drinkFrom: '', drinkBy: '' };
    const same = w.drinkFrom === data.drinkFrom && w.drinkBy === data.drinkBy;
    return same ? withoutRef({ ...w, ...data }) : { ...data, windowSource: 'manual' };
  };
  const estEl = form.querySelector('.window-est');
  const updateEst = () => {
    const data = readForm(form);
    const now = today();
    const est = estimateWindow(data, now);
    const fromV = form.drinkFrom.value;
    const byV = form.drinkBy.value;
    // With both years blank, the window is the reference match's (if any), else the rules estimate.
    const blank = withFormRef({ ...w, ...data, drinkFrom: '', drinkBy: '' });
    const fallback = effectiveWindow(blank, now);
    const usesRef = fallback.source === 'reference';
    form.drinkFrom.placeholder = fallback.from;
    form.drinkBy.placeholder = fallback.to;
    const fbText = usesRef ? 'the reference window' : 'our estimate';
    estEl.innerHTML = (fromV && byV)
      ? `${w.windowNote ? `${esc(w.windowNote)} ` : ''}${usesRef ? 'Reference window' : 'Our estimate'}: ${esc(`${fallback.from}–${fallback.to}`)}. <button type="button" class="btn-text" data-use-est>Use ${usesRef ? 'reference' : 'estimate'}</button>`
      : `Leave blank to use ${fbText}: <strong>${esc(`${fallback.from}–${fallback.to}`)}</strong> (${esc(usesRef ? fallback.basis : est.basis)}).`;
    estEl.querySelector('[data-use-est]')?.addEventListener('click', () => { form.drinkFrom.value = ''; form.drinkBy.value = ''; updateEst(); });
    showTypicalPrice();
    wantShopPrice();
    // Where the window in the form comes from (it becomes yours once you change it).
    const shown = withFormRef(formWindowWine(data));
    const shownWin = effectiveWindow(shown, now);
    sumUp(data.producer || data.name ? shownWin : null, roughWindow(shown, shownWin));
    const p = windowProvenance(shown, now);
    form.querySelector('.window-prov').innerHTML = `${provBadge(p)}${p.kind === 'web' ? sourcesHTML(p.sources, { checkedAt: p.checkedAt }) : ''}`;
  };
  form.addEventListener('input', debounce(updateEst, 150));

  // The wine is in the reference table and nobody has given a price: say what it typically costs.
  const valueRef = form.querySelector('.value-ref');
  const valueField = form.elements.namedItem('value');
  let usedPrice = ''; // the rough figure "Use about $N" put in the field
  let claudePriced = false; // Claude's estimate for this very wine is on show: the broad range adds nothing
  const priceUsed = () => usedPrice !== '' && valueField.value === usedPrice && !touched.has('value');
  const formPrice = () => (ref ? typicalPrice(ref.entry || refEntry(ref.fields.refId), form.sizeMl.value) : null);
  const showTypicalPrice = () => {
    const p = !claudePriced && (valueField.value === '' || priceUsed()) ? formPrice() : null;
    const button = valueRef.querySelector('button');
    valueRef.hidden = !p;
    valueRef.querySelector('span').textContent = p ? `Typically ${p.text} a bottle in the US, a broad range.` : '';
    button.hidden = true;
    if (!p) return;
    if (priceUsed()) { // another bottle size since: keep the figure in step
      if (p.mid) { usedPrice = String(p.mid); valueField.value = usedPrice; refFilled.value = usedPrice; }
      return;
    }
    // A figure in dollars is only offered to someone counting in dollars.
    button.hidden = !p.mid || !currencyIsUsd();
    button.textContent = button.hidden ? '' : `Use about $${p.mid.toLocaleString()}`;
  };
  valueRef.querySelector('button').addEventListener('click', () => {
    const p = formPrice();
    if (!p?.mid) return;
    usedPrice = String(p.mid);
    valueField.value = usedPrice;
    touched.delete('value'); // typed, then emptied: the figure is the table's now
    refFilled.value = usedPrice; // goes again if the match does
    scanned.add('value');
    showTypicalPrice();
    valueField.focus();
  });
  // Where the price in the field came from, and the wine it is for; null once it isn't known.
  let priceInfo = null;
  const firstLocation = w.location || '';
  const firstValue = Number(w.value) || 0;
  const pricePanel = form.querySelector('.price-form .lookup-panel');
  form.querySelector('[data-price="form"]').addEventListener('click', (e) => startPriceLookup({
    // The form's own price, not a leftover source of the one it replaces.
    wine: () => { const d = { ...withoutPriceSource(w), ...readForm(form) }; return { ...d, valueSource: priceSource(d).valueSource }; },
    panel: pricePanel,
    trigger: e.currentTarget,
    onUse: (r, looked) => {
      if (!form.isConnected) return;
      fillPrice(r, looked);
      touched.add('value'); // chosen, so an unsaved change
      valueField.focus();
    },
  }));
  const shopNote = form.querySelector('.shop-note');
  const fillPrice = (r, looked) => {
    const f = foundFields(r);
    priceInfo = { ...f, key: priceKey(looked) };
    usedPrice = '';
    delete refFilled.value;
    valueField.value = String(f.value);
    touched.delete('value');
    scanned.add('value');
    form.querySelector('.value-note').textContent = 'A guide, not an appraisal.';
    shopNote.innerHTML = `${esc(priceBasis(r, looked.vintage))}. Checked today, ${beforeWhat(r.abroad)}. ${priceSourcesHTML(r.sources, r.currency)}`;
    showTypicalPrice();
    sumUp();
  };
  /** The figure in the field is the person's own, not one this form or an earlier check put there. */
  const ownFigure = () => {
    const value = Number(valueField.value) || 0;
    if (!value || priceUsed() || (priceInfo && value === Number(priceInfo.value))) return false;
    return touched.has('value') || (!!w.id && isOwnPrice(w));
  };
  // Once a scan or a match says which wine this is, ask the shops for its price; again if the
  // wine, vintage or size changes. Never overwrites a typed price, never moves the focus.
  let shopKey = '';
  let shopCtrl = null;
  const checkShopPrice = async () => {
    if (!form.isConnected || formSaved || state.settings.shopPrices === 'off') return;
    if (!ref && !scanned.has('producer') && !scanned.has('name')) return;
    const data = { ...withoutPriceSource(w), ...readForm(form) };
    const key = `${priceKey(data)}|${data.type}|${data.appellation}`;
    if (key === shopKey || (w.id && priceKey(data) === priceKey(w))) return;
    if (!wineTerms(data) || !(Number(data.vintage) > 1800 || ['Sparkling', 'Fortified'].includes(data.type))) return;
    if (!shopsOn()) {
      if (pricePanel.hidden && await askShops(pricePanel)) checkShopPrice();
      return;
    }
    shopKey = key;
    shopCtrl?.abort();
    const ctrl = new AbortController();
    shopCtrl = ctrl;
    // A shop price for the wine as it was a moment ago isn't this one's.
    if (priceInfo?.valueSource === 'shops' && priceInfo.key !== priceKey(data) && !ownFigure()) { valueField.value = ''; priceInfo = null; }
    shopNote.textContent = 'Checking shop prices…';
    let r = null;
    let failed = false;
    try { r = await shopLookup(data, ctrl.signal); } catch { failed = true; }
    if (ctrl.signal.aborted || !form.isConnected || formSaved) return;
    if (r?.price == null) {
      shopNote.textContent = failed ? 'Couldn’t reach the wine shops for a current price.' : 'No current shop listing for this vintage and size.';
      showTypicalPrice();
      return;
    }
    if (r.currency !== priceCurrency()) {
      shopNote.innerHTML = `${esc(`${!r.abroad ? 'US shops ask' : String(r.sources[0]?.publisher).endsWith(AT_WINERY) ? 'The winery asks' : 'Shops abroad ask'} about ${inCurrency(r.price, r.currency)}. ${priceBasis(r, data.vintage)}`)}. Not converted to your currency. ${priceSourcesHTML(r.sources, r.currency)}`;
    } else if (ownFigure()) {
      shopNote.innerHTML = `${esc(`Shops ask about ${money(r.price)}. ${priceBasis(r, data.vintage)}`)}. <button type="button" class="btn-text" data-use-shop>Use ${esc(money(r.price))}</button> ${priceSourcesHTML(r.sources, r.currency)}`;
      shopNote.querySelector('[data-use-shop]').addEventListener('click', () => { fillPrice(r, data); touched.add('value'); valueField.focus(); });
    } else fillPrice(r, data);
  };
  const wantShopPrice = debounce(checkShopPrice, 700);
  /** The price fields to save with `data`: none if the figure is the person's own. */
  const priceSource = (data, stored = null) => {
    const value = Number(data.value) || 0;
    if (!value) return {};
    let info = null;
    if (priceUsed()) info = { valueSource: 'reference' };
    else if (priceInfo && value === Number(priceInfo.value)) info = priceInfo;
    else if (w.id && value === (Number((stored || w).value) || 0)) info = { ...(stored || w), key: priceKey(stored || w) };
    if (!info?.valueSource) return {};
    // Another vintage, size or wine since: the price is no longer known to be this one's.
    const keys = !['web', 'shops'].includes(info.valueSource) || info.key === priceKey(data) ? PRICE_FIELDS : ['valueSource'];
    return Object.fromEntries(keys.filter((k) => info[k] != null).map((k) => [k, info[k]]));
  };
  const lookupPanel = form.querySelector('.window-field .lookup-panel');
  let lookupFields = null; // a window this form filled in from a lookup
  const lookupBtn = form.querySelector('[data-lookup="form"]');
  /** Look up the published window for what's in the form; "Use this window" fills the years. */
  form.startLookup = ({ auto = false } = {}) => startLookup({
    auto,
    wine: () => ({ ...w, ...readForm(form) }),
    panel: lookupPanel,
    trigger: lookupBtn,
    current: () => {
      const d = readForm(form);
      const same = w.drinkFrom === d.drinkFrom && w.drinkBy === d.drinkBy;
      return windowProvenance(same ? w : { ...d, windowSource: 'manual' }, today());
    },
    onUse: (result) => {
      const fields = lookupToWineFields(result);
      // Kept with the years: saving with these years unchanged stores them as a web window.
      lookupFields = { ...fields, windowSources: cleanWindowSources(fields.windowSources) };
      scanned.add('drinkFrom');
      scanned.add('drinkBy');
      w = { ...w, ...lookupFields };
      delete w.windowImportedFrom;
      form.drinkFrom.value = fields.drinkFrom;
      form.drinkBy.value = fields.drinkBy;
      touched.add('drinkFrom');
      touched.add('drinkBy');
      lookupPanel.hidden = true;
      lookupPanel.innerHTML = '';
      updateEst();
      lookupBtn.focus();
      toast('Window filled in from published sources. Save to keep it.');
    },
  });
  lookupBtn.addEventListener('click', () => form.startLookup());

  // Fields the user has typed in or changed; a later label scan never overwrites these.
  const touched = new Set();
  // Fields that describe the wine last scanned, picked or looked up. They go with that wine:
  // scanning a different one replaces them, corrections included.
  const scanned = new Set();
  updateEst();
  form.addEventListener('input', (e) => { if (e.target.name) touched.add(e.target.name); });
  form.addEventListener('change', (e) => { if (e.target.name) touched.add(e.target.name); });
  let formSaved = false;
  form.isDirty = () => !formSaved && (touched.size > 0 || priceUsed());

  // ----- Reference-table match while typing and after a scan -----
  const refChip = form.querySelector('.ref-chip');
  const refPick = form.querySelector('.ref-pick');
  const rejected = new Set(); // entries the person said this isn't ("Not this wine", "None of these")
  let refFilled = {}; // fields this form filled in from the matched entry: { name: value }
  let pickKey = ''; // producer of the pick list on show
  let matchSeq = 0;
  let typeFromScan = false; // a scan set the type explicitly (not the reader's Red fallback)
  const lockedType = () => touched.has('type') || !!w.id || typeFromScan;
  /** Fill blank fields from the entry; never anything the person typed. */
  const fillFromEntry = (e) => {
    const vals = {
      varietal: (e.grapes || []).join(', '), appellation: e.appellation || '', region: e.region || '', country: e.country || '',
    };
    for (const [k, val] of Object.entries(vals)) {
      const el = form.elements.namedItem(k);
      if (!val || touched.has(k) || el.value.trim() !== '') continue;
      el.value = val;
      refFilled[k] = val;
    }
    const t = REF_TYPES[e.type];
    const typeEl = form.elements.namedItem('type');
    if (t && !lockedType() && typeEl.value !== t) {
      refFilled.type = { value: t, was: typeEl.value };
      typeEl.value = t;
    }
  };
  /** Undo what fillFromEntry did, where the person hasn't changed it since. */
  const unfill = () => {
    for (const [k, val] of Object.entries(refFilled)) {
      const el = form.elements.namedItem(k);
      if (touched.has(k)) continue;
      if (k === 'type') { if (el.value === val.value) el.value = val.was; } else if (el.value === val) el.value = '';
    }
    refFilled = {};
  };
  const setRef = (entry) => {
    if (ref?.entry && ref.entry.id !== entry.id) unfill();
    const data = readForm(form);
    ref = { entry, fields: referenceFields(entry, data, today()), basis: refBasis(data) };
    fillFromEntry(entry);
  };
  const clearRef = () => {
    unfill();
    ref = null;
  };
  const showChip = () => {
    if (!ref) { refChip.replaceChildren(); return; }
    const f = ref.fields;
    const label = f.refLabel || (ref.entry ? entryLabel(ref.entry) : 'the reference table');
    const fw = formWindowWine();
    const applies = referenceWouldApply(fw, f.refConf);
    refChip.innerHTML = `<span class="ref-chip-text">Matched: <strong>${esc(label)}</strong>
      <span class="ref-chip-win">${applies ? `Drink ${esc(refYears(f))}` : `Reference ${esc(refYears(f))}; ${esc(keptWindowName(fw))} is kept`}${f.refConf === 'low' ? ' (rough)' : ''}</span></span>
      <button type="button" class="btn-text" data-ref-undo>Not this wine</button>`;
    refChip.querySelector('[data-ref-undo]').addEventListener('click', () => {
      if (ref?.fields.refId) rejected.add(ref.fields.refId);
      clearRef();
      const back = !!beforeChoice;
      restoreChoice();
      hidePick();
      showChip();
      updateEst();
      sayRef(back ? 'Reference match removed. What you had typed is back.' : 'Reference match removed.');
      form.elements.namedItem('name').focus();
    });
  };
  const sayRef = (msg) => {
    refChip.textContent = msg;
  };
  const pickStatus = form.querySelector('.ref-pick-status');
  const hidePick = () => { refPick.hidden = true; refPick.replaceChildren(); pickKey = ''; pickStatus.textContent = ''; };
  // A wine the person chose replaces what describes the wine, typed or not. What was there before is
  // kept, so "Not this wine" brings it back. Their year, bottles, place, price, window and notes stay.
  const DETAILS = ['varietal', 'appellation', 'region', 'country'];
  let beforeChoice = null;
  const snapshot = () => ({
    vals: ['producer', 'name', 'vintage', 'type', ...DETAILS].map((k) => [k, form.elements.namedItem(k).value]),
    touched: new Set(touched), scanned: new Set(scanned), typeFromScan,
  });
  const restoreChoice = () => {
    if (!beforeChoice) return;
    const was = beforeChoice;
    beforeChoice = null;
    if (was.year && form.vintage.value === was.year) touched.delete('vintage');
    for (const k of ['producer', 'name']) touched.delete(k);
    // What the person changed after choosing stays.
    for (const [k, val] of was.vals) if (!touched.has(k)) form.elements.namedItem(k).value = val;
    was.touched.forEach((k) => touched.add(k));
    scanned.clear();
    was.scanned.forEach((k) => scanned.add(k));
    typeFromScan = was.typeFromScan;
    vintageCheck();
  };
  /** `own`: a wine of the person's cellar, whose own wording goes before the reference table's. `year`: typed with the name. */
  const applyChoice = (entry, { own = null, year = null } = {}) => {
    beforeChoice ||= snapshot();
    const typed = [form.producer.value, form.elements.namedItem('name').value].map((t) => splitYear(t, maxVintage()).year).find(Boolean);
    clearRef();
    const src = own || { producer: entry.producer, name: entry.wine || '' };
    for (const k of ['producer', 'name']) {
      form.elements.namedItem(k).value = src[k] || '';
      scanned.add(k);
      touched.add(k); // an unsaved change
    }
    const y = year || typed;
    if (!form.vintage.value && y && !`${src.producer} ${src.name}`.includes(String(y))) { form.vintage.value = y; touched.add('vintage'); beforeChoice.year = String(y); }
    // Details left over from another wine give way. In a saved wine only its blanks are filled.
    const vals = own || { varietal: (entry.grapes || []).join(', '), appellation: entry.appellation, region: entry.region, country: entry.country };
    for (const k of DETAILS) {
      const el = form.elements.namedItem(k);
      if (!vals[k] || (w.id && el.value.trim())) continue;
      el.value = vals[k];
      if (entry) refFilled[k] = vals[k]; else scanned.add(k);
      touched.delete(k);
    }
    const type = own ? own.type : REF_TYPES[entry.type];
    const typeEl = form.elements.namedItem('type');
    if (type && !w.id && [...typeEl.options].some((o) => o.value === type)) {
      if (entry && typeEl.value !== type) refFilled.type = { value: type, was: typeEl.value };
      typeEl.value = type;
      touched.delete('type');
      typeFromScan = false;
    }
    if (entry) setRef(entry);
    else beforeChoice = null; // their own wine, with no match to take back
    vintageCheck();
  };
  const showPick = (m, { fromScan = false } = {}) => {
    const cands = m.candidates.filter((e) => !rejected.has(e.id)).slice(0, 8);
    if (!cands.length) { hidePick(); return; }
    const key = `${m.producer}|${cands.map((e) => e.id).join(',')}`;
    if (key === pickKey && !refPick.hidden) {
      // Same list: keep it (and the choice), just refresh the checked state.
      const chosen = refPick.querySelector(`input[value="${CSS.escape(ref?.fields.refId || '')}"]`);
      if (chosen) chosen.checked = true;
      return;
    }
    pickKey = key;
    const tie = fromScan || /several wines fit/.test(m.reasons?.[0] || '');
    const groupName = `ref-pick-${uid()}`;
    const now = today();
    const data = readForm(form);
    refPick.hidden = false;
    // The list appears below the field being typed in: say so to screen readers.
    pickStatus.textContent = fromScan ? `The label text fits ${plural(cands.length, 'wine')} in the reference table. Choose one in the list below, or None of these.`
      : `${tie ? 'Several wines fit' : `${plural(cands.length, `${m.producer} wine`)} found`}. Choose one in the list below, or None of these.`;
    refPick.innerHTML = `<fieldset class="ref-pick-list">
      <legend>${esc(fromScan ? 'Is it one of these? (from the label text)' : tie ? 'Which wine is it?' : `Which ${m.producer} wine is it?`)}</legend>
      ${cands.map((e) => {
        return `<label class="ref-opt"><input type="radio" name="${esc(groupName)}" value="${esc(e.id)}" ${ref?.fields.refId === e.id ? 'checked' : ''} />
          <span><span class="ref-opt-name">${esc(tie ? entryLabel(e) : refWineName(e))}</span>
          <span class="ref-opt-meta">${esc([REF_TYPES[e.type], e.appellation || e.region, refDrinkHint(e, data, now)].filter(Boolean).join(' · '))}</span></span></label>`;
      }).join('')}
      <label class="ref-opt"><input type="radio" name="${esc(groupName)}" value="" ${ref ? '' : ''} /> <span class="ref-opt-name">None of these</span></label>
    </fieldset>`;
    refPick.querySelectorAll('input[type=radio]').forEach((r) => r.addEventListener('change', () => {
      if (!r.checked) return;
      const e = cands.find((c) => c.id === r.value);
      matchSeq++; // a match still running for what was typed must not undo this
      if (e) {
        applyChoice(e);
        pickStatus.textContent = `Filled in ${entryLabel(e)}.`;
      } else {
        clearRef();
        restoreChoice();
        for (const c of cands) rejected.add(c.id);
      }
      showChip();
      updateEst();
    }));
  };
  /** Match what's in the form against the reference table (async; the table loads on first use). */
  const runMatch = async () => {
    const seq = ++matchSeq;
    const data = readForm(form);
    if (!data.producer && !data.name) {
      if (ref?.entry) clearRef();
      hidePick(); showChip(); updateEst();
      return;
    }
    const m = await matchReference(data);
    if (seq !== matchSeq || !form.isConnected) return; // typed again meanwhile
    if (m?.entry && !rejected.has(m.entry.id)) {
      hidePick();
      setRef(m.entry);
    } else if (m?.producerOnly) {
      // Keep a wine chosen from this producer's list; otherwise the person picks.
      const keep = ref && m.candidates.some((e) => e.id === ref.fields.refId);
      if (keep) setRef(ref.entry || refEntry(ref.fields.refId) || m.candidates.find((e) => e.id === ref.fields.refId));
      else if (ref) clearRef();
      showPick(m);
    } else {
      // No match: nothing visible, and no stale match left behind.
      if (ref) clearRef();
      hidePick();
    }
    showChip();
    updateEst();
  };
  form.runMatch = runMatch;
  /** Use this reference entry (chosen in "Find wine in the reference table"): names, match and window. */
  form.useEntry = (e, { year = null } = {}) => {
    rejected.delete(e.id);
    matchSeq++; // a match still running for what was typed before must not undo this
    hidePick();
    applyChoice(e, { year });
    showChip();
    updateEst();
  };
  /** Use a wine the person already has or has had: its own details, and its match in the table. */
  form.useOwn = async (own, { year = null } = {}) => {
    const seq = ++matchSeq;
    rejected.delete(own.refId);
    hidePick();
    applyChoice(refEntry(own.refId), { own, year });
    showChip();
    updateEst();
    if (ref || !own.refId) { if (!ref) await runMatch(); return; }
    await getRefDb();
    if (seq !== matchSeq || !form.isConnected) return;
    const e = refEntry(own.refId);
    if (!e) return;
    setRef(e);
    showChip();
    updateEst();
  };
  /** What a label scan found in the reference table: one wine ({entry}) or some to choose from ({candidates}). */
  form.offerScanRef = (scanRef) => {
    if (scanRef?.entry && !rejected.has(scanRef.entry.id)) {
      matchSeq++;
      hidePick();
      setRef(scanRef.entry);
      showChip();
      updateEst();
      return true;
    }
    if (scanRef?.candidates?.length) {
      matchSeq++;
      if (ref && !scanRef.candidates.some((c) => c.id === ref.fields.refId)) clearRef();
      showPick({ candidates: scanRef.candidates }, { fromScan: true });
      showChip();
      updateEst();
      return true;
    }
    return false;
  };
  const debouncedMatch = debounce(runMatch, 300);
  for (const k of ['producer', 'name', 'vintage']) {
    form.elements.namedItem(k).addEventListener('input', () => {
      getRefDb(); // start loading the table while the person types
      if (k !== 'vintage') beforeChoice = null; // typed on since: that is what counts now
      debouncedMatch();
    });
  }
  const mine = cellarWines(state.wines.filter((x) => x.id !== w.id));
  for (const field of ['producer', 'name']) {
    cellarSuggest(form.elements.namedItem(field), (text) => {
      const producer = field === 'name' ? form.producer.value : '';
      const has = (it) => it.kind === 'wine' && fold(it.wine.producer || '') === fold(form.producer.value) && fold(it.wine.name || '') === fold(form.elements.namedItem('name').value);
      return suggestWines(mine, text, { field, producer }).filter((it) => !has(it));
    }, (it) => {
      if (it.kind === 'wine') { form.useOwn(it.wine); return; }
      form.producer.value = it.producer;
      touched.add('producer');
      beforeChoice = null;
      form.elements.namedItem('name').focus();
      debouncedMatch();
    });
  }
  // A stored match: show it; the chip's years follow the vintage once the table is loaded.
  showChip();
  // A clear message for a vintage in the future (a typo, or a misread label).
  const vintageCheck = () => {
    const y = Number(form.vintage.value);
    form.vintage.setCustomValidity(form.vintage.value !== '' && y > maxVintage()
      ? `Vintage can’t be later than ${maxVintage()}. Leave it blank for a non-vintage wine.` : '');
  };
  form.vintage.addEventListener('input', vintageCheck);
  const qtyCheck = () => {
    form.quantity.setCustomValidity(Number(form.quantity.value) > MAX_BOTTLES
      ? `At most ${MAX_BOTTLES.toLocaleString()} bottles of one wine.` : '');
  };
  form.quantity.addEventListener('input', qtyCheck);
  /** Does this scan name another wine than the one the form describes? (A back label usually names none.) */
  const isOtherWine = (fields, scanRef) => {
    if (!scanned.size && !ref) return false;
    const has = readForm(form);
    // Nothing but a year or a region so far: a scan that names a wine starts afresh.
    if (!has.producer && !has.name) return !!(scanRef || fields?.producer || fields?.name);
    if (scanRef?.entry && ref?.fields.refId) return scanRef.entry.id !== ref.fields.refId;
    if (scanRef?.candidates?.length && ref?.fields.refId) return !scanRef.candidates.some((c) => c.id === ref.fields.refId);
    const differs = (a, b) => !!a && !!b && fold(a) !== fold(b);
    if (differs(fields?.producer, has.producer) || differs(fields?.name, has.name)) return true;
    return !!scanRef?.candidates?.length && !!has.producer
      && !scanRef.candidates.some((c) => fold(c.producer) === fold(has.producer));
  };
  /** Clear what described the previous wine; quantity, storage, notes and other typed fields stay. */
  const clearScanned = () => {
    matchSeq++;
    clearRef();
    hidePick();
    rejected.clear();
    typeFromScan = false;
    for (const k of scanned) {
      const el = form.elements.namedItem(k);
      touched.delete(k);
      if (k === 'sizeMl') el.innerHTML = sizeOptions(750);
      else if (k === 'type') el.value = 'Red';
      else el.value = '';
    }
    scanned.clear();
    lookupFields = null;
    newPhoto = null;
    claudePriced = false;
    priceInfo = null;
    if (activeLookup?.panel === pricePanel) cancelLookup();
    if (!pricePanel.querySelector('[data-shop-ask]')) { pricePanel.hidden = true; pricePanel.innerHTML = ''; }
    shopCtrl?.abort();
    shopKey = '';
    shopNote.textContent = '';
    form.querySelector('.value-note').textContent = 'A guide, not an appraisal.';
    w = { ...w, drinkFrom: '', drinkBy: '', windowNote: '', windowSource: '', confidence: '' };
    for (const k of ['windowSources', 'windowCheckedAt', 'windowImportedFrom']) delete w[k];
    lookupPanel.hidden = true;
    lookupPanel.innerHTML = '';
  };
  /**
   * Put a label scan into this add form. Another wine than last time replaces that wine's
   * details; otherwise (say, the back label) it fills empty fields only. What the person
   * typed that no scan had filled in is always kept.
   */
  form.applyScan = (fields, scanPhoto, msg, scanRef = null) => {
    const replaced = isOtherWine(fields, scanRef);
    beforeChoice = null;
    delete form.dataset.noVintage;
    if (replaced) clearScanned();
    else if (msg && scanned.size && !scanRef && !fields?.producer && !fields?.name) msg = `${msg} The details below are still from the last photo.`;
    // The same wine in another vintage: the new photo's year is the right one.
    if (!replaced && scanned.has('vintage') && !touched.has('vintage') && fields?.vintage && (scanRef || fields.producer)) form.vintage.value = '';
    const filled = [];
    for (const [k, val] of Object.entries(fields || {})) {
      const el = form.elements.namedItem(k);
      if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) || el.type === 'file' || val === '' || val == null || touched.has(k)) continue;
      if (el.tagName === 'SELECT') {
        if (k === 'sizeMl') el.innerHTML = sizeOptions(val);
        else if (![...el.options].some((o) => o.value === String(val))) continue;
        if (el.value !== String(val)) { el.value = String(val); filled.push(k); }
      } else if (el.value.trim() === '') {
        el.value = String(val);
        filled.push(k);
      }
    }
    for (const k of filled) scanned.add(k);
    // Claude's window note belongs with its window, so take it only if the window was filled from this scan.
    if (filled.includes('drinkFrom') && filled.includes('drinkBy')) {
      w = { ...w, windowNote: fields.windowNote || '', windowSource: fields.windowSource || '', drinkFrom: fields.drinkFrom, drinkBy: fields.drinkBy };
    }
    if (fields?.confidence) w = { ...w, confidence: fields.confidence };
    if (scanPhoto) w = { ...w, photo: scanPhoto };
    if (filled.includes('type') && fields.type !== 'Red') typeFromScan = true;
    const anyTyped = [...touched].some((k) => k in (fields || {}));
    const note = form.querySelector('.notice');
    note.textContent = anyTyped && msg ? `${msg} What you typed was kept.` : msg;
    note.hidden = !note.textContent;
    updateEst();
    if (!note.hidden) note.scrollIntoView({ block: 'nearest' });
    if (form.offerScanRef(scanRef)) return;
    if (fields && (fields.producer || fields.name)) runMatch();
  };

  /** Say where a scanned value came from: Claude's estimates are in US dollars. */
  form.setValueNote = (usd) => {
    const note = form.querySelector('.value-note');
    if (!(Number(usd) > 0)) return;
    const n = `US$${Math.round(usd).toLocaleString()}`;
    claudePriced = true;
    if (currencyIsUsd() && !touched.has('value') && Number(valueField.value) === Number(usd)) priceInfo = { value: Number(usd), valueSource: 'claude' };
    showTypicalPrice();
    note.textContent = currencyIsUsd()
      ? `Claude’s estimate of a typical US price (${n}). An estimate, not an appraisal.`
      : `Claude’s estimate: about ${n}, a typical US price, not converted to your currency. An estimate, not an appraisal.`;
  };

  form.addEventListener('input', () => { form.querySelector('.dup-notice').hidden = true; delete form.dataset.noVintage; });
  /** Sparkling and fortified wines mostly carry no year; nor do wines the table or the name calls non-vintage. */
  const usuallyNV = (d) => ['Sparkling', 'Fortified'].includes(d.type) || /\bn\.?v\b|non[- ]vintage/i.test(d.name)
    || !!(ref?.entry || refEntry(ref?.fields.refId))?.nv;
  let saving = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (saving) return; // double-click / double Enter
    saving = true;
    try { await submit(); } finally { saving = false; }
  });
  async function submit() {
    vintageCheck();
    qtyCheck();
    if (!form.reportValidity()) return; // a scan can fill a field after the browser's own check
    const data = readForm(form);
    if (!data.producer && !data.name) {
      toast('Add a producer or wine name', true);
      form.producer.focus();
      return;
    }
    // No year: ask once, rather than quietly file the wine as non-vintage.
    if (!w.id && !data.vintage && !form.dataset.noVintage && !usuallyNV(data)) {
      const box = form.querySelector('.dup-notice');
      box.innerHTML = `<p><strong>Which year is it?</strong> When to drink it depends on the year, usually on the front label.</p>
        <div class="btn-row"><button type="button" class="btn btn-primary" data-add-year>Add the year</button>
        <button type="button" class="btn" data-no-year>It has no year</button></div>`;
      box.hidden = false;
      box.querySelector('[data-add-year]').onclick = () => { box.hidden = true; form.vintage.focus(); };
      box.querySelector('[data-no-year]').onclick = () => { form.dataset.noVintage = '1'; form.requestSubmit(); };
      box.querySelector('[data-add-year]').focus();
      return;
    }
    const photo = (await newPhoto) || safePhoto(w);
    const now = new Date().toISOString();
    // Same producer + wine + vintage + size already in the cellar? Offer to add bottles to it.
    const dup = !w.id && !form.dataset.allowDuplicate && findDuplicate(data);
    if (dup) {
      const box = form.querySelector('.dup-notice');
      const n = Number(data.quantity) || 1;
      const diff = purchaseDiff(dup, data);
      // The date alone (today, unless changed) isn't reason enough to suggest a second entry.
      const apart = diff.some((d) => d.key !== 'date');
      const addBtn = `<button type="button" class="btn${apart ? '' : ' btn-primary'}" data-merge>Add ${num(n)} bottle${n === 1 ? '' : 's'} to it</button>`;
      const sepBtn = `<button type="button" class="btn${apart ? ' btn-primary' : ''}" data-separate>Save as a separate entry</button>`;
      box.innerHTML = `<p>You already have <strong>${titleHTML(dup)}</strong>
        (${num(dup.quantity)} in cellar${dup.location ? `, ${esc(dup.location)}` : ''}).${diff.length ? ` This one has a different ${esc(listText(diff.map((d) => d.text)))}. Adding to the entry you have won’t keep ${diff.length === 1 ? 'that' : 'those'}; a separate entry will.` : ''}</p>
        <div class="btn-row">${apart ? sepBtn + addBtn : addBtn + sepBtn}</div>`;
      box.hidden = false;
      box.querySelector('[data-merge]').onclick = async () => {
        const cur = await freshWine(dup.id) || dup;
        const merged = { ...cur, quantity: Math.min(MAX_BOTTLES, (Number(cur.quantity) || 0) + n), updatedAt: now };
        if (!safePhoto(cur) && photo) merged.photo = photo;
        // New bottles go next to the ones already in the map.
        const placed = placeNew(cur, merged.quantity - (Number(cur.quantity) || 0));
        if (placed.length) merged.slots = [...trimSlotsToQuantity(cur), ...placed];
        try {
          await db.put('wines', merged);
        } catch (err) {
          dbError(err, 'add the bottles');
          return;
        }
        setWine(merged);
        askPersist();
        const at = placed.length ? ` · ${slotSummary(findWineSlots({ quantity: placed.length, slots: placed }, state.racks))}` : '';
        onSaved(merged, `Added ${n} to ${wineTitle(merged)}: ${num(merged.quantity)} in cellar${at}`);
      };
      box.querySelector('[data-separate]').onclick = () => { form.dataset.allowDuplicate = '1'; form.requestSubmit(); };
      box.querySelector('.btn-primary').focus();
      return;
    }
    // Editing: start from the stored record, in case another tab changed it,
    // but keep a window this form filled in from a lookup.
    if (w.id) {
      const stored = (await freshWine(w.id)) || w;
      w = lookupFields ? { ...stored, ...lookupFields } : stored;
      if (lookupFields) delete w.windowImportedFrom;
    }
    const keepWindow = w.drinkFrom === data.drinkFrom && w.drinkBy === data.drinkBy;
    let saved = {
      ...w, ...data,
      id: w.id || uid(),
      photo,
      ...(keepWindow
        ? { windowNote: w.windowNote || '', windowSource: w.windowSource || '' }
        : { windowNote: '', windowSource: data.drinkFrom !== '' && data.drinkBy !== '' ? 'manual' : '' }),
      createdAt: w.createdAt || now,
      updatedAt: now,
    };
    // Sources, check date and app name belong to that window only.
    if (!keepWindow) for (const k of ['windowSources', 'windowCheckedAt', 'windowImportedFrom']) delete saved[k];
    if (saved.windowSource !== 'web') { delete saved.windowSources; delete saved.windowCheckedAt; }
    if (saved.windowSource !== 'import') delete saved.windowImportedFrom;
    delete saved.confidence;
    // A price this form didn't change is the stored one: an update may have saved a newer one meanwhile.
    if (w.id && (Number(data.value) || 0) === firstValue) saved.value = w.value ?? '';
    // Likewise a location this form didn't change.
    if (w.id && sameLocation(data.location, firstLocation)) saved.location = data.location === firstLocation ? w.location || '' : data.location;
    for (const k of PRICE_FIELDS) delete saved[k];
    Object.assign(saved, priceSource(saved, w.id ? w : null));
    if (saved.valueCheckedAt) saved.valueTriedAt = saved.valueCheckedAt;
    else if (w.id && priceKey(w) !== priceKey(saved)) delete saved.valueTriedAt;
    else if (w.id && w.valueUnlistedAt && !(Number(saved.value) > 0)) saved.valueUnlistedAt = w.valueUnlistedAt; // still the same wine, still unlisted
    const afresh = !!w.id && !sameBottle(w, saved) && pricesOf(w, priceCurrency()).length > 1;
    saved = keepPrice(saved, w.id ? w : null);
    // Reference match: the form's, its window worked out for the saved vintage and size.
    for (const k of REF_FIELDS) delete saved[k];
    if (ref) {
      let entry = ref.entry || refEntry(ref.fields.refId);
      const stale = refBasis(saved) !== ref.basis;
      // The vintage, size or purchase date changed before the table loaded: wait for it
      // (it started loading as the vintage was typed) rather than store the old years.
      if (!entry && stale) entry = (await Promise.race([getRefDb(), new Promise((r) => { setTimeout(r, 8000, null); })])) ? refEntry(ref.fields.refId) : null;
      if (entry) Object.assign(saved, referenceFields(entry, saved, today()));
      else {
        Object.assign(saved, ref.fields);
        // Still no table: drop the cached years, which were for the old details; the
        // window is worked out from the entry once the table loads.
        if (stale) for (const k of ['refFrom', 'refTo', 'refPeak']) delete saved[k];
      }
    }
    const hasYears = (saved.drinkFrom !== '' && saved.drinkFrom != null) || (saved.drinkBy !== '' && saved.drinkBy != null);
    if (!hasYears) saved.windowSource = ref ? 'reference' : '';
    // Storage map: a new wine is placed automatically when units exist
    // (preferring a unit named like its location); an edit that lowers the
    // count frees the last slots, one that raises it places the extra bottles.
    // Changing the location moves the bottles to the unit it names, or takes
    // them off the map (js/placement.js relocate); all in the one write below.
    let placed = [];
    let mapNote = '';
    const move = w.id ? relocate(saved, w.location, state.racks, occupancy(state.racks, state.wines.filter((x) => x.id !== w.id))) : null;
    if (!w.id) {
      delete saved.slots;
      placed = placeNew(saved, Number(saved.quantity) || 0, { asked: true });
      if (placed.length) saved.slots = placed;
      const unit = unitsNamed(saved.location, state.racks)[0];
      if (unit && unplacedCount(saved)) mapNote = `Added ${wineTitle(saved)}. ${movedNote({ slots: placed, unit, unplaced: unplacedCount(saved) }, saved)}`;
    } else if (move) {
      if (move.slots.length) saved.slots = move.slots; else delete saved.slots;
      mapNote = `Saved. ${movedNote(move, saved)}`.trim();
    } else if (Array.isArray(w.slots) || state.racks.length) {
      const before = Number(w.quantity) || 0;
      const after = Number(saved.quantity) || 0;
      if (after < before && w.slots) saved.slots = trimSlotsToQuantity(saved);
      else if (after > before) {
        placed = placeNew(saved, after - before);
        if (placed.length) saved.slots = [...trimSlotsToQuantity(w), ...placed];
      }
    }
    try {
      await db.put('wines', saved);
    } catch (err) {
      dbError(err, 'save this wine');
      return; // the form keeps what was typed
    }
    setWine(saved);
    askPersist();
    if (!saved.value) autoPrices({ force: true }); // saved before the shops answered
    const news = [mapNote || (!w.id && placed.length ? `Added ${wineTitle(saved)} · ${slotSummary(findWineSlots(saved, state.racks))}` : ''),
      afresh ? 'Saved. Its price history starts afresh, as the old prices were for another wine, vintage or size.' : ''].filter(Boolean).join(' ');
    onSaved(saved, news || undefined);
  }
  return form;
}

/** What a changed location did to a wine's bottles on the map (see relocate), in a sentence. */
function movedNote({ slots, unit, unplaced }, w) {
  const left = `${plural(unplaced, 'bottle')} ${unplaced === 1 ? 'is' : 'are'} not placed on the map`;
  if (!slots.length && !unplaced) return ''; // a finished wine
  if (!unit) return `No storage unit is called “${w.location}”, so ${left}.`;
  if (!slots.length) return `${unit.name} is full, so ${left}.`;
  const at = slotSummary(findWineSlots({ quantity: slots.length, slots }, state.racks));
  return unplaced ? `${unit.name} had room for only ${plural(slots.length, 'bottle')} (${at}); ${left}.` : `On the map: ${at}.`;
}

const listText = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0] || '');
const norm = (s) => String(s ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, "'").replace(/\s+/g, ' ');
function findDuplicate(data) {
  const same = state.wines.filter((x) => norm(x.producer) === norm(data.producer) && norm(x.name) === norm(data.name)
    && String(x.vintage || '') === String(data.vintage || '') && Number(x.sizeMl || 750) === Number(data.sizeMl || 750));
  // Bought more than once: the entry this one is most like.
  const unlike = (x) => purchaseDiff(x, data).length;
  return same.sort((a, b) => unlike(a) - unlike(b))[0];
}
/** What `data` says about its purchase that entry `x` doesn't: adding its bottles to `x` would lose this. */
function purchaseDiff(x, data) {
  const diff = [];
  const price = Number(data.purchasePrice) || 0;
  if (price && price !== (Number(x.purchasePrice) || 0)) diff.push({ key: 'price', text: `price (${money(price)}${Number(x.purchasePrice) ? `, not ${money(x.purchasePrice)}` : ''})` });
  for (const [key, label] of [['location', 'location'], ['bin', 'bin'], ['notes', 'notes']]) {
    if (data[key] && norm(data[key]) !== norm(x[key])) diff.push({ key, text: label });
  }
  if (data.purchaseDate && data.purchaseDate !== x.purchaseDate) diff.push({ key: 'date', text: 'purchase date' });
  return diff;
}

function readForm(form) {
  const fd = new FormData(form);
  const o = Object.fromEntries(fd.entries());
  delete o.photoFile;
  for (const k of ['vintage', 'quantity', 'sizeMl', 'purchasePrice', 'value', 'drinkFrom', 'drinkBy', 'score']) {
    o[k] = o[k] === '' || o[k] == null ? '' : Number(o[k]);
  }
  for (const k of Object.keys(o)) if (typeof o[k] === 'string') o[k] = o[k].trim();
  return o;
}

// ---------- Drink dialog ----------
let drinkTarget = null;
let drinkSlot = null; // the map slot the drink sheet was opened from, if any
let drinkEntry = null; // id of the history entry being changed, if any
let drinkEntryQty = 0; // its number of bottles when the sheet opened
function setupDrinkDialog() {
  const stars = $('#drink-stars');
  // A radio group: Tab lands on it once, arrow keys pick the rating, clicking the
  // chosen star again clears it.
  stars.setAttribute('role', 'radiogroup');
  stars.setAttribute('aria-labelledby', 'drink-stars-legend');
  stars.innerHTML = [1, 2, 3, 4, 5].map((n) => `<button type="button" class="star" role="radio" data-n="${n}" aria-label="${n} star${n > 1 ? 's' : ''}">★</button>`).join('');
  const form = $('#drink-form');
  const setRating = (n, focus) => {
    form.rating.value = n || '';
    paintStars();
    if (focus) $(`#drink-stars .star[data-n="${Math.max(1, n)}"]`).focus();
  };
  stars.addEventListener('click', (e) => {
    const n = Number(e.target.closest('.star')?.dataset.n);
    if (!n) return;
    setRating(Number(form.rating.value) === n ? 0 : n);
  });
  stars.addEventListener('keydown', (e) => {
    const cur = Number(form.rating.value) || 0;
    const to = { ArrowRight: cur + 1, ArrowUp: cur + 1, ArrowLeft: cur - 1, ArrowDown: cur - 1, Home: 1, End: 5 }[e.key];
    if (to === undefined) {
      if (/^[0-5]$/.test(e.key)) { e.preventDefault(); setRating(Number(e.key), true); }
      return;
    }
    e.preventDefault();
    setRating(Math.min(5, Math.max(0, to)), true);
  });
  $('#drink-cancel').addEventListener('click', () => closeSheet($('#dlg-drink')));
  form.reason.addEventListener('change', syncDrinkFields);
  form.qty.addEventListener('input', syncDrinkFields);
  $('#which-cancel').addEventListener('click', () => closeSheet($('#dlg-which')));
  $('#dlg-drink').addEventListener('close', async () => {
    const dlg = $('#dlg-drink');
    const id = drinkTarget;
    const fromSlot = drinkSlot;
    drinkTarget = null; // a stale target can never be logged by a later close
    drinkSlot = null;
    const entryId = drinkEntry;
    drinkEntry = null;
    if (entryId) {
      if (dlg.returnValue === 'ok') await saveEntry(entryId);
      setTimeout(restoreFocus, 0);
      return;
    }
    const known = state.wines.find((x) => x.id === id);
    const w = dlg.returnValue === 'ok' && known ? await freshWine(id) : null;
    if (!w || !(Number(w.quantity) > 0)) {
      if (known && dlg.returnValue === 'ok') { toast('That wine changed in another tab. Nothing was logged.', true); await reloadState(); }
      setTimeout(restoreFocus, 0);
      return;
    }
    const f = $('#drink-form');
    const qty = Math.max(1, Math.min(Math.floor(Number(f.qty.value)) || 1, Number(w.quantity) || 1));
    const from = f.from.value ? JSON.parse(f.from.value) : null; // one bottle, picked from the list of places
    await logBottles(w, {
      date: f.date.value || isoDay(), qty, reason: f.reason.value,
      rating: Number(f.rating.value) || null, notes: f.notes.value.trim(), occasion: f.occasion.value.trim(),
      ...(f.reason.value === 'sold' && amount(f.received.value) !== null ? { received: amount(f.received.value) } : {}),
    }, qty === 1 && from ? from : fromSlot);
  });
}
/** What putting bottles back needs to know about the storage map. */
const mapNow = () => ({ racks: state.racks, occ: occupancy(state.racks, state.wines) });
const freedText = (freed) => (freed.length ? ` Freed ${slotSummary(findWineSlots({ quantity: freed.length, slots: freed }, state.racks))}.` : '');
/** Take bottles out and log it, with Undo. `w` must be fresh from the database. Resolves true if saved. */
async function logBottles(w, details, prefer = null, { offerDetails = false } = {}) {
  const now = new Date().toISOString();
  const entry = {
    id: uid(), wineId: w.id, rating: null, notes: '', occasion: '', ...details, loggedAt: now,
    wineLabel: `${wineTitle(w)} ${vintageLabel(w)}`, sizeMl: Number(w.sizeMl) || 750, type: w.type, price: w.value || w.purchasePrice || null,
    ...(Number(w.purchasePrice) > 0 ? { paid: Number(w.purchasePrice) } : {}),
  };
  // Free the bottle's slot in the storage map. The history entry remembers it,
  // so Undo and "Return to cellar" can put the bottle back.
  const { wine: opened, freed } = takeOut(w, entry.qty, { prefer, now });
  if (freed.length) entry.slots = freed;
  try {
    await db.putWineAndConsumed(opened, entry); // count and history change together
  } catch (err) {
    dbError(err, 'log that bottle');
    setTimeout(restoreFocus, 0);
    return false;
  }
  setWine(opened);
  state.consumed.push(entry);
  rerender();
  restoreFocus();
  const what = `${reasonLabel(entry.reason)}${entry.qty > 1 ? ` ${entry.qty} bottles of` : ':'} ${wineTitle(opened)}`;
  toast(`${what}. ${num(opened.quantity)} left.${freedText(freed)}`, false, async () => {
    const cur = state.wines.some((x) => x.id === w.id) && await freshWine(w.id);
    const logged = await db.get('consumed', entry.id).catch(() => null);
    if (!cur || !logged) return; // already returned from History, or the wine was deleted
    const back = undoTakeOut(cur, { before: w, after: opened, entry: logged }, mapNow());
    try {
      await db.putWineAndConsumed(back, logged, { removeEntry: true });
    } catch (err) {
      dbError(err, 'undo');
      return;
    }
    setWine(back);
    state.consumed = state.consumed.filter((c) => c.id !== entry.id);
    rerender();
    toast(`Put back: ${wineTitle(back)}. ${num(back.quantity)} in cellar.`);
  }, offerDetails ? { label: 'Add details', run: () => editHistory(entry.id) } : null);
  return true;
}

let quickAt = -Infinity;
/** One tap: one bottle, drunk today. Asks only when the storage map can't tell which bottle it was. */
async function quickDrink(id, slot = null) {
  // A second tap straight after is a slip, even if the list has moved another wine under the finger.
  if (performance.now() - quickAt < 900) return;
  quickAt = performance.now();
  rememberOpener();
  let w = state.wines.find((x) => x.id === id);
  if (!w || !(Number(w.quantity) > 0)) return;
  let from = holdsSlot(w, slot) ? slot : null;
  if (!from && bottlePlaces(w, state.racks).length > 1) {
    const picked = await askWhichBottle(w);
    if (!picked) { restoreFocus(); return; }
    from = picked.slot;
  }
  w = await freshWine(id);
  if (!w || !(Number(w.quantity) > 0) || (from && !holdsSlot(w, from))) {
    toast('That wine changed in another tab. Nothing was logged.', true);
    await reloadState();
    return;
  }
  await logBottles(w, { date: isoDay(), qty: 1, reason: 'drank' }, from, { offerDetails: true });
}
/** Resolves the place picked ({ slot, label }), or null if the question was closed. */
function askWhichBottle(w) {
  const dlg = $('#dlg-which');
  const places = bottlePlaces(w, state.racks);
  $('#which-wine').textContent = withSize(`${wineTitle(w)} ${vintageLabel(w)}`, w.sizeMl);
  $('#which-list').innerHTML = places.map((p, i) => `<li><button class="btn" type="button" data-place="${i}">${esc(p.label)}</button></li>`).join('');
  let picked = null;
  const shown = performance.now();
  $('#which-list').onclick = (e) => {
    const b = e.target.closest('[data-place]');
    if (!b || e.detail > 1 || performance.now() - shown < 350) return; // the tail of a double tap picks nothing
    picked = places[Number(b.dataset.place)];
    dlg.close();
  };
  return new Promise((resolve) => {
    dlg.addEventListener('close', () => resolve(picked), { once: true });
    dlg.showModal();
  });
}

/** Save the changed history entry in the drink sheet, moving bottles in or out of stock to match. */
async function saveEntry(id) {
  const f = $('#drink-form');
  const old = await db.get('consumed', id).catch(() => null);
  const w = old && state.wines.some((x) => x.id === old.wineId) ? await freshWine(old.wineId) : null;
  if (!old || (Number(old.qty) || 1) !== drinkEntryQty) {
    toast('That entry changed in another tab. Nothing was saved.', true);
    await reloadState();
    return;
  }
  const { entry, wine, freed } = editEntry(old, w, {
    date: f.date.value || old.date, qty: Number(f.qty.value), reason: f.reason.value,
    rating: Number(f.rating.value) || null, notes: f.notes.value.trim(), occasion: f.occasion.value.trim(),
    received: f.received.value,
  }, mapNow());
  try {
    if (wine) await db.putWineAndConsumed(wine, entry); else await db.put('consumed', entry);
  } catch (err) {
    dbError(err, 'save the changes');
    return;
  }
  if (wine) setWine(wine);
  state.consumed = state.consumed.map((c) => (c.id === id ? entry : c));
  rerender();
  toast(`Saved: ${entry.wineLabel || 'wine'}.${wine ? ` ${num(wine.quantity)} in cellar.${freedText(freed)}` : ''}`);
}
function paintStars() {
  const n = Number($('#drink-form').rating.value) || 0;
  $$('#drink-stars .star').forEach((s) => {
    const k = Number(s.dataset.n);
    s.classList.toggle('on', k <= n);
    s.textContent = k <= n ? '★' : '☆';
    s.setAttribute('aria-checked', String(k === n));
    s.tabIndex = k === Math.max(1, n) ? 0 : -1;
  });
}
/** "Price received" only for a sale, "Which bottle" only for one bottle; hidden fields can't block the form. */
function syncDrinkFields() {
  const f = $('#drink-form');
  const show = (sel, input, on) => { $(sel).hidden = !on; input.disabled = !on; };
  show('#drink-received', f.received, f.reason.value === 'sold');
  show('#drink-from', f.from, f.from.options.length > 1 && Number(f.qty.value) === 1);
}

/** Change a history entry in the drink sheet. */
function editHistory(entryId) {
  const c = state.consumed.find((x) => x.id === entryId);
  if (c) openDrink(c.wineId, null, c);
}
/** The drink sheet: for bottles about to be logged, or to change a history `entry`. */
function openDrink(id, slot = null, entry = null) {
  const w = state.wines.find((x) => x.id === id);
  if (!entry && (!w || !(w.quantity > 0))) return;
  drinkTarget = id;
  drinkSlot = slot;
  drinkEntry = entry?.id || null;
  const f = $('#drink-form');
  f.reset();
  f.date.value = isoDay();
  f.date.max = isoDay();
  f.qty.min = 1;
  f.qty.max = w?.quantity ?? '';
  f.rating.value = '';
  const places = entry || slot ? [] : bottlePlaces(w, state.racks);
  f.from.innerHTML = places.length > 1 ? `<option value="">Not sure</option>${places.filter((p) => p.slot).map((p) => `<option value="${esc(JSON.stringify(p.slot))}">${esc(p.label)}</option>`).join('')}` : '';
  if (entry) {
    const { min, max } = qtyLimits(entry, w);
    drinkEntryQty = Number(entry.qty) || 1;
    f.qty.min = min;
    f.qty.max = max;
    f.qty.value = drinkEntryQty;
    f.date.value = entry.date;
    if (entry.date > f.date.max) f.date.max = entry.date;
    f.reason.value = CONSUMED_REASONS.includes(entry.reason) ? entry.reason : 'drank';
    f.rating.value = clampRating(entry.rating) || '';
    f.occasion.value = entry.occasion || '';
    f.notes.value = entry.notes || '';
    f.received.value = entry.received ?? '';
  }
  $('#drink-title').textContent = entry ? 'Edit this entry' : 'Open a bottle';
  $('#drink-save').textContent = entry ? 'Save' : 'Log it';
  $('#drink-qty-hint').hidden = !entry;
  $('#drink-qty-hint').textContent = w ? 'Changing the number of bottles also changes how many are in your cellar.' : 'This wine is no longer in your cellar, so only the history changes.';
  syncDrinkFields();
  paintStars();
  $('#drink-wine').textContent = w ? `${withSize(`${wineTitle(w)} ${vintageLabel(w)}`, entry ? entrySize(entry, w) : w.sizeMl)} (${w.quantity} in cellar)` : withSize(entry.wineLabel || 'Wine', entrySize(entry, null));
  const dlg = $('#dlg-drink');
  dlg.returnValue = '';
  rememberOpener();
  dlg.showModal();
}

// ---------- History ----------
function renderHistory() {
  const list = [...state.consumed].sort((a, b) => localDate(b.date) - localDate(a.date));
  const drank = list.filter((c) => (c.reason || 'drank') === 'drank');
  const total = list.reduce((s, c) => s + (Number(c.qty) || 1), 0);
  const top = [...drank].filter((c) => clampRating(c.rating)).sort((a, b) => clampRating(b.rating) - clampRating(a.rating))[0];
  // What was paid, never what it was worth: `paid`, or for entries from before it was kept, the wine's own price.
  const wineById = new Map(state.wines.map((w) => [w.id, w]));
  const paidFor = drank.map((c) => [Number(c.paid) || Number(wineById.get(c.wineId)?.purchasePrice) || 0, Number(c.qty) || 1]).filter(([p]) => p > 0);
  const spent = paidFor.reduce((s, [p, n]) => s + p * n, 0);
  const paidN = paidFor.reduce((s, [, n]) => s + n, 0);
  $('#history-count').textContent = '';
  $('#export-history').hidden = !list.length;
  const drankN = drank.reduce((s, c) => s + (Number(c.qty) || 1), 0);
  const avg = avgRatingText(drank).replace('avg ', '');
  const rated = drank.filter((c) => clampRating(c.rating)).length;
  const v = (x) => `<span class="kpi-value">${esc(x)}</span>`;
  $('#history-kpis').innerHTML = list.length ? `<p class="ledger">`
    + `<span class="kpi">${v(total.toLocaleString())} <span class="kpi-label">${total === 1 ? 'bottle' : 'bottles'} out of the cellar</span></span>, `
    + `<span class="kpi">${v(drankN.toLocaleString())} <span class="kpi-label">drunk</span></span>`
    + `${avg ? `, <span class="kpi">rated ${v(avg)} <span class="kpi-label">on average</span> <span class="kpi-sub">(${esc(plural(rated, 'rating'))})</span></span>` : ''}. `
    + `${spent ? `<span class="kpi">${v(money(spent))} <span class="kpi-label">paid for ${paidN < drankN ? `${paidN.toLocaleString()} of them (no price recorded for the rest)` : paidN === 1 ? 'it' : 'them'}</span></span>. ` : ''}`
    + `${top ? `<span class="kpi"><span class="kpi-label">Favourite:</span> ${esc(withSize(top.wineLabel || 'Wine', entrySize(top, wineById.get(top.wineId))))} <span class="kpi-sub">(${v(`${clampRating(top.rating)}★`)})</span></span>.` : ''}`
    + `</p>` : '';
  const ids = new Set(state.wines.map((w) => w.id));
  const day = (d, o) => esc(localDate(d).toLocaleDateString(undefined, o));
  $('#history-filters').hidden = !list.length;
  const q = list.length ? $('#h-search').value.trim() : '';
  const found = searchHistory(list, q, state.wines);
  $('#history-found').textContent = q ? (found.length ? `${plural(found.reduce((s, c) => s + (Number(c.qty) || 1), 0), 'bottle')} found.` : 'Nothing in your history matches that.') : '';
  $('#history-list').innerHTML = list.length ? found.map((c) => {
    const exists = ids.has(c.wineId);
    const size = entrySize(c, wineById.get(c.wineId));
    return `
    <li class="history-item">
      <div class="h-date"><span>${day(c.date, { day: 'numeric' })}</span><small>${day(c.date, { month: 'short', year: 'numeric' })}</small></div>
      <div class="h-body">
        ${exists
          ? `<button class="row-title linkish" type="button" data-open="${esc(c.wineId)}">${esc(c.wineLabel || 'Wine')}${sizeHTML(size)}</button>`
          : `<span class="row-title">${esc(c.wineLabel || 'Wine')}${sizeHTML(size)}</span> <span class="muted small">(deleted)</span>`}
        <div class="row-sub">${esc(whatHappened(c))}${c.occasion ? ` at ${esc(c.occasion)}` : ''} ${c.rating ? starsRo(c.rating) : ''}</div>
        ${c.notes ? `<p class="h-notes">${esc(c.notes)}</p>` : ''}
      </div>
      <div class="h-acts"><button class="icon-btn" type="button" data-edit="${esc(c.id)}" title="Edit" aria-label="Edit the entry for ${esc(c.wineLabel || 'this bottle')}, ${esc(fmtDate(c.date))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17.2V21h3.8L17.8 9.9l-3.7-3.7zM20.7 7a1 1 0 0 0 0-1.4l-2.3-2.3a1 1 0 0 0-1.4 0l-1.8 1.8 3.7 3.7z"/></svg></button>${exists ? `<button class="icon-btn" type="button" data-undo="${esc(c.id)}" title="Return to cellar" aria-label="Return ${esc(c.wineLabel || 'this bottle')} to the cellar">↩</button>` : ''}</div>
    </li>`;
  }).join('') : '<li class="empty">Bottles you open, gift or sell will appear here with your notes and ratings.</li>';
  $$('#history-list [data-open]').forEach((b) => b.addEventListener('click', () => state.wines.some((w) => w.id === b.dataset.open) && openWine(b.dataset.open)));
  $$('#history-list [data-edit]').forEach((b) => b.addEventListener('click', () => editHistory(b.dataset.edit)));
  $$('#history-list [data-undo]').forEach((b) => b.addEventListener('click', async () => {
    const c = state.consumed.find((x) => x.id === b.dataset.undo);
    const n = Number(c?.qty) || 1;
    if (!c || !confirm(`Put ${n === 1 ? 'this bottle' : `these ${n} bottles`} of ${c.wineLabel || 'wine'} back in the cellar and delete this history entry?`)) return;
    const w = state.wines.some((x) => x.id === c.wineId) ? await freshWine(c.wineId) : null;
    const back = w && returnEntry(w, c, mapNow());
    try {
      if (back) await db.putWineAndConsumed(back, c, { removeEntry: true });
      else await db.delete('consumed', c.id);
    } catch (err) {
      dbError(err, 'return it to the cellar');
      return;
    }
    if (back) setWine(back);
    state.consumed = state.consumed.filter((x) => x.id !== c.id);
    rerender();
    toast(`Returned to cellar: ${c.wineLabel || 'wine'}`);
  }));
}

function exportHistory() {
  const wineById = new Map(state.wines.map((w) => [w.id, w]));
  const rows = [...state.consumed].sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .map((c) => ({ ...c, size: sizeLabel(entrySize(c, wineById.get(c.wineId))) }));
  download(`cellar-history-${isoDay()}.csv`, toCSV(rows, HISTORY_EXPORT_COLUMNS), 'text/csv');
}

// ---------- Settings ----------
const MAX_BACKUP_BYTES = 300 * 1024 * 1024;
const MAX_CSV_BYTES = 50 * 1024 * 1024;

function fmtBytes(n) {
  if (!(n >= 0)) return '?';
  const u = ['bytes', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1000 && i < u.length - 1) { n /= 1000; i++; }
  return `${i ? n.toFixed(n < 10 ? 1 : 0) : n} ${u[i]}`;
}

async function renderStorage() {
  const el = $('#storage-usage');
  const u = await estimateUsage();
  if (!u) { el.textContent = ''; el.hidden = true; return; }
  const photos = state.wines.filter((w) => safePhoto(w)).length;
  el.hidden = false;
  el.textContent = `Using ${fmtBytes(u.usage)}${u.quota ? ` of about ${fmtBytes(u.quota)} available` : ''}`
    + `${photos ? ` (${plural(photos, 'label photo')})` : ''}. `
    + (u.persisted ? 'Storage is persistent: the browser won’t clear it to free space.' : 'The browser may clear this data if the device runs low on space, so keep a backup.');
}

function renderSettings() {
  const s = state.settings;
  $('#s-reader').value = s.reader;
  $('#s-key').value = s.apiKey;
  $('#s-key-storage').value = s.keyStorage === 'session' ? 'session' : 'device';
  renderConsentStatus();
  $('#s-model').value = s.model;
  $('#s-currency').value = s.currency;
  $('#s-theme').value = s.theme;
  $('#s-ics-mode').value = s.icsMode;
  $('#s-lookup-after-scan').checked = s.lookupAfterScan === 'on';
  $('#s-lookup-cost').textContent = formatCost(estimateLookupCost());
  renderStorage().catch(() => {});
  renderPriceSettings();
  renderBackup();
}
function renderConsentStatus() {
  const s = state.settings;
  const consent = hasClaudeConsent();
  $('#claude-consent-text').textContent = !s.apiKey
    ? 'Add a key to read labels with Claude. Cellarbook asks before it sends the first photo to Anthropic.'
    : consent
      ? `You allowed sending label photos to Anthropic${consentDate() ? ` on ${consentDate()}` : ''}.`
      : 'Cellarbook will ask before it sends a label photo to Anthropic.';
  $('#claude-consent-revoke').hidden = !consent;
  $('#s-key-remove').hidden = !s.apiKey;
}

/**
 * Replace the cellar with a parsed backup, after checking every field and asking.
 * `after` runs once the cellar has been replaced. Resolves true if restored.
 */
async function restoreBackup(parsed, { after } = {}) {
  let data;
  try {
    // Validates every field and drops anything unsafe; slots are checked
    // against the backup's units (or the current ones if it has none).
    data = sanitizeBackup(parsed, { currentRacks: state.racks });
  } catch (err) {
    toast(`Couldn’t restore: ${err.message}`, true);
    return false;
  }
  const { wines, consumed, skipped, valueSnapshots } = data;
  const racks = data.racks ?? state.racks; // an older backup keeps the current units
  const skip = skipped.wines || skipped.consumed
    ? `\n\n${[skipped.wines && plural(skipped.wines, 'wine'), skipped.consumed && plural(skipped.consumed, 'history entry', 'history entries')].filter(Boolean).join(' and ')} in the file couldn’t be read and will be skipped.`
    : '';
  const units = data.racks ? ` and ${plural(data.racks.length, 'storage unit')}` : '';
  if (!confirm(`Replace your cellar with ${plural(wines.length, 'wine')}, ${plural(consumed.length, 'history entry', 'history entries')}${units} from this backup?${skip}`)) return false;
  const prevRacks = state.racks;
  const prevSnaps = state.valueSnapshots;
  try {
    // Units and value history live in settings, the cellar in its own stores.
    // Settings go first; if the cellar can't be replaced (one transaction:
    // on failure it is untouched), they are put back.
    await db.setSetting(RACKS_SETTING, racks);
    await db.setSetting(SNAPSHOTS_KEY, valueSnapshots);
    await db.replaceAll({ wines, consumed });
  } catch (err) {
    await db.setSetting(RACKS_SETTING, prevRacks).catch(() => {});
    await db.setSetting(SNAPSHOTS_KEY, prevSnaps).catch(() => {});
    dbError(err, 'restore');
    return false;
  }
  state.wines = wines;
  state.consumed = consumed;
  state.racks = racks;
  state.valueSnapshots = valueSnapshots;
  state.mapFind = null;
  await after?.().catch(() => {}); // the cellar is restored either way
  const settings = backupSettings(parsed?.settings);
  for (const [k, v] of Object.entries(settings)) {
    // The cellar is back; a display setting that can't be saved is no reason to fail.
    await db.setSetting(k, v).then(() => { state.settings[k] = v; }, () => {});
  }
  applyTheme();
  askPersist();
  toast(skip ? `Backup restored (${skipped.wines + skipped.consumed} unreadable records skipped)` : 'Backup restored');
  go('dashboard');
  return true;
}

function setupSettings() {
  const bind = (sel, key, after) => $(sel).addEventListener('change', async (e) => {
    const value = e.target.value.trim();
    const prev = state.settings[key];
    // Applied at once (so a view opened straight after sees it), rolled back if the write fails.
    state.settings[key] = value;
    after?.();
    try {
      await db.setSetting(key, value);
    } catch (err) {
      state.settings[key] = prev;
      e.target.value = prev;
      after?.();
      dbError(err, 'save that setting');
      return;
    }
    toast('Saved');
  });
  bind('#s-reader', 'reader');
  $('#s-key').addEventListener('change', async (e) => {
    const value = e.target.value.trim();
    const prev = state.settings.apiKey;
    state.settings.apiKey = value;
    try {
      await storeKey(value);
    } catch (err) {
      state.settings.apiKey = prev;
      e.target.value = prev;
      dbError(err, 'save that setting');
      return;
    }
    renderConsentStatus();
    toast('Saved');
  });
  $('#s-key-storage').addEventListener('change', async (e) => {
    const mode = e.target.value === 'session' ? 'session' : 'device';
    const prev = state.settings.keyStorage;
    try {
      await db.setSetting('keyStorage', mode);
      await storeKey(state.settings.apiKey, mode); // move the key to its new home
    } catch (err) {
      await db.setSetting('keyStorage', prev).catch(() => {});
      e.target.value = prev;
      dbError(err, 'save that setting');
      return;
    }
    state.settings.keyStorage = mode;
    toast(mode === 'session' ? 'Saved. The key will be forgotten when you close this tab' : 'Saved. The key is kept on this device');
  });
  $('#s-key-remove').addEventListener('click', async () => {
    try {
      await storeKey('');
      await setClaudeConsent(false);
    } catch (err) {
      dbError(err, 'remove the key');
      return;
    }
    state.settings.apiKey = '';
    $('#s-key').value = '';
    renderConsentStatus();
    toast('Key removed. Labels are read on this device');
  });
  $('#claude-consent-revoke').addEventListener('click', async () => {
    try {
      await setClaudeConsent(false);
    } catch (err) {
      dbError(err, 'save that setting');
      return;
    }
    renderConsentStatus();
    toast('Cellarbook will ask before sending another photo');
  });
  bind('#s-model', 'model');
  bind('#s-currency', 'currency', renderPriceSettings);
  bind('#s-theme', 'theme', applyTheme);
  bind('#s-ics-mode', 'icsMode');
  $('#s-lookup-after-scan').addEventListener('change', async (e) => {
    const value = e.target.checked ? 'on' : '';
    const prev = state.settings.lookupAfterScan;
    state.settings.lookupAfterScan = value;
    try {
      await db.setSetting('lookupAfterScan', value);
    } catch (err) {
      state.settings.lookupAfterScan = prev;
      e.target.checked = prev === 'on';
      dbError(err, 'save that setting');
      return;
    }
    toast('Saved');
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

  $('#export-csv').addEventListener('click', () => download(`cellar-${isoDay()}.csv`, toCSV(state.wines), 'text/csv'));
  $('#export-history-csv').addEventListener('click', exportHistory);
  $('#export-history').addEventListener('click', exportHistory);
  $('#export-json').addEventListener('click', saveCopy);
  $('#import-csv').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_CSV_BYTES) { toast(`That file is too large (${fmtBytes(file.size)}). CSV imports must be under ${fmtBytes(MAX_CSV_BYTES)}.`, true); return; }
    let records;
    const typed = new Set(); // rows that say what type the wine is
    try {
      const wines = rowsToWines(parseCSV(await readTextFile(file)));
      const now = new Date().toISOString();
      const seen = new Set(state.wines.map((w) => w.id));
      // The same validation as a backup restore: types, ranges, lengths, no photos.
      records = wines.map((w) => {
        const r = sanitizeWine({ type: 'Red', sizeMl: 750, ...w, photo: null, id: uid(), createdAt: now, updatedAt: now }, { now, seen });
        if (r && w.type) typed.add(r.id);
        return r && keepPrice(r, null);
      }).filter(Boolean);
    } catch (err) {
      toast(`Couldn’t read that file: ${err.message || err}`, true);
      return;
    }
    if (!records.length) { toast('No wines found in that file. Check it has a header row and a producer or wine column.', true); return; }
    // Rows matching a wine already in the cellar (producer + wine + vintage + size),
    // e.g. the same file imported twice. Skipping them is the default.
    const dups = records.filter((r) => findDuplicate(r));
    if (dups.length) {
      const others = dups.filter((r) => purchaseDiff(findDuplicate(r), r).length).length;
      const what = `${plural(dups.length, 'wine')} in this file ${dups.length === 1 ? 'is' : 'are'} already in your cellar.`
        + (others ? ` ${others === dups.length ? (others === 1 ? 'It has' : 'They have') : `${num(others)} ${others === 1 ? 'has' : 'have'}`} a different price, date or location, so ${others === 1 ? 'it may be' : 'they may be'} another purchase. Skipping leaves ${others === 1 ? 'it' : 'them'} out.` : '');
      if (confirm(`${what}\n\nOK: skip ${dups.length === 1 ? 'it' : 'them'}${records.length > dups.length ? ` and import the other ${plural(records.length - dups.length, 'wine')}` : ' (nothing new to import)'}.\nCancel: more choices.`)) {
        records = records.filter((r) => !dups.includes(r));
        if (!records.length) { toast('Nothing new to import: every wine in that file is already in your cellar.'); return; }
      } else if (!confirm(`Import all ${plural(records.length, 'wine')} anyway, as separate entries next to the ones you have?\n\nOK: import duplicates too.\nCancel: import nothing.`)) {
        toast('Import cancelled');
        return;
      }
    }
    const matched = await matchImported(records, typed);
    records = matched.records;
    try {
      await db.putMany('wines', records); // all rows or none
    } catch (err) {
      dbError(err, 'import');
      return;
    }
    state.wines.push(...records);
    askPersist();
    toast(`Imported ${plural(records.length, 'wine')}${matched.n ? `. ${num(matched.n)} matched to the reference table for ${matched.n === 1 ? 'its' : 'their'} drinking window` : ''}`);
    go('cellar');
  });
  $('#import-json').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    let parsed;
    try {
      if (file.size > MAX_BACKUP_BYTES) throw new Error(`file is too large (${fmtBytes(file.size)})`);
      try {
        parsed = JSON.parse(await readTextFile(file));
      } catch {
        throw new Error('that file isn’t valid JSON');
      }
    } catch (err) {
      toast(`Couldn’t restore: ${err.message}`, true);
      return;
    }
    await restoreBackup(parsed);
  });

  $('#load-sample').addEventListener('click', loadSample);
  setupEraseInventory();
  $('#clear-all').addEventListener('click', async () => {
    if (!confirm('Erase all Cellarbook data on this device?\n\nThis removes every wine, your history, storage map, settings and your Anthropic API key, and the on-device text-recognition data. Export a backup first if you might want it.\n\nAutomatic backups already on GitHub stay there. Photos already sent to Anthropic are kept by Anthropic under its own rules.')) return;
    try {
      await terminateOcr(); // a running OCR worker holds its language cache open, and a download would refill the cache
      priceRun?.ctrl.abort();
      cancelLookup();
      await backup.disconnect(); // stop a backup in progress; what is on GitHub stays
      await eraseEverything();
    } catch (err) {
      dbError(err, 'erase');
      return;
    }
    announce();
    scrolls.forget();
    Object.assign(state, {
      wines: [], consumed: [], settings: { ...DEFAULT_SETTINGS }, racks: [], valueSnapshots: [], mapFind: null,
      planBucket: 'thisQ', planBucketChosen: false, food: 'any',
    });
    pendingPhoto = null;
    $('#capture-preview').innerHTML = $('#capture-preview').dataset.empty;
    $('#add-form-host').innerHTML = '';
    $$('#food-chips .chip').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.food === 'any')));
    applyTheme();
    renderSettings();
    toast('All data erased');
    go('dashboard');
  });
}

/**
 * Match imported wines to the reference table, as the add form does: the match
 * gives a drinking window where the file had none, and fills blank grape and
 * place. What the file says is never replaced. `typed`: ids whose type the file gave.
 */
async function matchImported(records, typed) {
  toast('Matching your wines to the reference table…');
  const tbl = await Promise.race([getRefDb(), new Promise((r) => { setTimeout(r, 15000, null); })]);
  if (!tbl) return { records, n: 0 }; // can be done later from Settings
  const now = today();
  let n = 0;
  const out = [];
  for (const [i, w] of records.entries()) {
    if (i % 25 === 24) await new Promise((r) => { setTimeout(r); }); // keep the page responsive
    let e = null;
    try { e = matchWine(matchFieldsOf(typed.has(w.id) ? w : { ...w, type: '' }), tbl)?.entry; } catch { /* leave this wine as it is */ }
    if (!e) { out.push(w); continue; }
    const fill = { varietal: (e.grapes || []).join(', '), appellation: e.appellation, region: e.region, country: e.country };
    const next = { ...w };
    for (const [k, v] of Object.entries(fill)) if (v && !String(next[k] || '').trim()) next[k] = v;
    if (!typed.has(w.id) && REF_TYPES[e.type]) next.type = REF_TYPES[e.type];
    if (referenceWouldApply(next, e.conf)) { out.push(withRef(next, e, now)); n += 1; } else out.push(next);
  }
  return { records: out, n };
}

// ---------- Match the whole cellar to the reference table ----------
// One-off, from Settings: matches every wine that has no reference match and
// no window of its own (or only Claude's estimate, which a high-confidence
// entry outranks), then lets the person review before anything is saved.
// Manual, imported and published windows are never touched.
function setupRefBulk() {
  const btn = $('#ref-bulk');
  const panel = $('#ref-bulk-panel');
  const close = () => { panel.hidden = true; panel.innerHTML = ''; btn.disabled = false; btn.focus(); };
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    panel.hidden = false;
    panel.innerHTML = '<p role="status">Loading the reference table…</p>';
    const tbl = await getRefDb();
    if (!tbl) {
      panel.innerHTML = '<p role="alert">Couldn’t load the reference table. Check your connection and try again.</p><div class="lookup-actions"><button class="btn btn-sm" type="button" data-ref-close>Close</button></div>';
      panel.querySelector('[data-ref-close]').addEventListener('click', close);
      btn.disabled = false;
      return;
    }
    const now = today();
    const matched = [];
    const picks = [];
    const todo = state.wines.filter((w) => !w.refId && ['rules', 'claude'].includes(activeWindowSource(w, now)));
    for (const w of todo) {
      let m = null;
      try { m = matchWine(matchFieldsOf(w), tbl); } catch { /* skip this wine */ }
      if (!m) continue;
      if (m.entry) {
        if (referenceWouldApply(w, m.entry.conf)) matched.push({ w, entry: m.entry });
      } else if (m.producerOnly) {
        const cands = m.candidates.filter((e) => referenceWouldApply(w, e.conf)).slice(0, 8);
        if (cands.length) picks.push({ w, cands });
      }
    }
    const summary = `${plural(matched.length, 'wine')} matched, ${plural(picks.length, 'wine')} need${picks.length === 1 ? 's' : ''} a pick`;
    if (!matched.length && !picks.length) {
      panel.innerHTML = `<p class="ref-bulk-summary" tabindex="-1">${esc(todo.length
        ? `None of your ${plural(todo.length, 'wine')} without a window of their own are in the reference table.`
        : state.wines.length ? 'Every wine already has a window of its own or a reference match.'
          : 'Your cellar is empty. Add some wines first.')}</p>
        <div class="lookup-actions"><button class="btn btn-sm" type="button" data-ref-close>Close</button></div>`;
    } else {
      const row = (w) => `${esc(wineTitle(w))} <span class="vintage">${esc(vintageLabel(w))}</span>`;
      panel.innerHTML = `<p class="ref-bulk-summary" tabindex="-1">${esc(summary)}.</p>
        <p class="small muted">Check the matches, then apply. Nothing changes until you do. Untick a wine that isn’t right.</p>
        ${matched.length ? `<fieldset class="ref-bulk-list"><legend>Matched</legend>
          ${matched.map(({ w, entry }, i) => {
            const f = referenceFields(entry, w, now);
            return `<label class="ref-opt"><input type="checkbox" data-bulk-match="${i}" checked />
              <span><span class="ref-opt-name">${row(w)}</span>
              <span class="ref-opt-meta">${esc(`${entryLabel(entry)} · drink ${refYears(f)}${f.refConf === 'low' ? ' (rough)' : ''}`)}</span></span></label>`;
          }).join('')}</fieldset>` : ''}
        ${picks.length ? `<fieldset class="ref-bulk-list"><legend>Need a pick</legend>
          ${picks.map(({ w, cands }, i) => `<label class="ref-bulk-pick"><span class="ref-opt-name">${row(w)}</span>
            <select data-bulk-pick="${i}"><option value="">None of these</option>
            ${cands.map((e, j) => `<option value="${j}">${esc(`${entryLabel(e)} (drink ${refYears(referenceFields(e, w, now))})`)}</option>`).join('')}</select></label>`).join('')}</fieldset>` : ''}
        <div class="lookup-actions"><button class="btn btn-primary btn-sm" type="button" data-ref-apply>Apply</button>
          <button class="btn btn-sm" type="button" data-ref-close>Cancel</button></div>`;
      panel.querySelector('[data-ref-apply]').addEventListener('click', async (e) => {
        e.currentTarget.disabled = true;
        const chosen = [
          ...matched.filter((_, i) => panel.querySelector(`[data-bulk-match="${i}"]`).checked),
          ...picks.map(({ w, cands }, i) => {
            const v = panel.querySelector(`[data-bulk-pick="${i}"]`).value;
            return v === '' ? null : { w, entry: cands[Number(v)] };
          }).filter(Boolean),
        ];
        const stamp = new Date().toISOString();
        const next = [];
        for (const { w, entry } of chosen) {
          const cur = (await freshWine(w.id)) || w;
          // Re-check against the stored record: another tab may have set a window meanwhile.
          if (cur.refId || !referenceWouldApply(cur, entry.conf)) continue;
          next.push({ ...withRef(cur, entry, now), updatedAt: stamp });
        }
        try {
          if (next.length) await db.putMany('wines', next);
        } catch (err) {
          dbError(err, 'save the matches');
          e.currentTarget.disabled = false;
          return;
        }
        next.forEach(setWine);
        close();
        rerender();
        toast(next.length ? `Matched ${plural(next.length, 'wine')} to the reference table` : 'Nothing changed');
      });
    }
    panel.querySelector('[data-ref-close]').addEventListener('click', close);
    panel.querySelector('.ref-bulk-summary')?.focus();
  });
}

async function loadSample() {
  if (state.wines.length && !confirm(`Add ${SAMPLE_WINES.length} sample wines to your existing cellar? You can delete them one by one later.`)) return;
  const now = new Date().toISOString();
  const wines = SAMPLE_WINES.map((w) => ({ ...w, sample: true, id: uid(), createdAt: now, updatedAt: now }));
  const consumed = SAMPLE_CONSUMED(wines);
  try {
    if (!state.wines.length && !state.consumed.length) {
      await db.replaceAll({ wines, consumed }); // empty cellar: one transaction
    } else {
      await db.putMany('wines', wines);
      try {
        await db.putMany('consumed', consumed);
      } catch (err) {
        await db.deleteMany('wines', wines.map((w) => w.id)).catch(() => {});
        throw err;
      }
    }
  } catch (err) {
    dbError(err, 'load the sample cellar');
    return;
  }
  state.wines.push(...wines);
  state.consumed.push(...consumed);
  toast(`Loaded ${wines.length} sample wines`);
  go('dashboard');
}

function applyTheme() {
  const t = state.settings.theme;
  if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
  const dark = t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  $('meta[name="theme-color"]')?.setAttribute('content', dark ? '#191e22' : '#e4e6e1');
}

function download(name, content, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------- Toast ----------
let toastTimer;
let toastMs = 3000;
function toast(msg, isError = false, undo = null, more = null) {
  const t = $('#toast');
  t.className = `toast show ${isError ? 'error' : ''}`;
  // Toasts with an action stay up longer, can be dismissed, and say where else to undo
  // (a screen-reader user may not reach the button in time).
  t.innerHTML = `<span>${esc(msg)}${undo ? '<span class="sr-only"> You can also undo this from History.</span>' : ''}</span>`
    + (undo ? `<button class="btn-text" type="button" data-undo>Undo</button>${more ? `<button class="btn-text" type="button" data-more>${esc(more.label)}</button>` : ''}<button class="toast-close" type="button" aria-label="Dismiss">×</button>` : '');
  if (undo) {
    const act = (sel, run) => {
      const b = t.querySelector(sel);
      if (b) b.onclick = (e) => {
        if (e.detail > 1) return; // the second click of a double click on what was here before
        t.className = 'toast';
        clearTimeout(toastTimer);
        run();
      };
    };
    act('[data-undo]', undo);
    act('[data-more]', more?.run);
    t.querySelector('.toast-close').onclick = () => {
      t.className = 'toast';
      clearTimeout(toastTimer);
    };
  }
  toastMs = undo ? 20000 : isError ? 5000 : 3000;
  armToast();
}
function armToast() {
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    const t = $('#toast');
    if (t.contains(document.activeElement)) document.activeElement.blur();
    t.className = 'toast';
  }, toastMs);
}
function setupToast() {
  const t = $('#toast');
  // Hovering or focusing the toast keeps it up (time to reach Undo); leaving restarts the timer.
  // Only toasts with an action pause, and only for a mouse (a touch "hover" never ends cleanly).
  const hasAction = () => t.classList.contains('show') && t.querySelector('button');
  t.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && hasAction()) clearTimeout(toastTimer); });
  t.addEventListener('focusin', () => { if (hasAction()) clearTimeout(toastTimer); });
  t.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && hasAction()) armToast(); });
  t.addEventListener('focusout', () => { if (hasAction()) armToast(); });
  t.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && hasAction()) { clearTimeout(toastTimer); t.className = 'toast'; document.activeElement?.blur(); }
  });
}

init().catch((err) => {
  console.error(err);
  document.body.insertAdjacentHTML('afterbegin', `<p class="notice error">Cellarbook couldn’t start: ${esc(err.message)}. Private-browsing modes can block local storage.</p>`);
});
