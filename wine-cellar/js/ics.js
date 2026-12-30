// Calendar export of the drink plan (iCalendar, RFC 5545), so drink-by
// reminders show up in the phone's own calendar (iOS, Google, Outlook).
// Pure functions only (no DOM), so they run under Node for tests.
//
//   const events = planToEvents(wines, new Date(), { consumed, mode: 'quarterly' });
//   const text = toICS(events);            // download as cellarbook-plan.ics
//
// Two modes:
// - 'quarterly' (default): one all-day event per quarter, on the quarter's
//   first weekend (Saturday), listing the bottles to enjoy that quarter. For
//   the current quarter, whose first weekend has usually gone, it is the next
//   Saturday still inside the quarter, or tomorrow if none is left. Bottles
//   past their window get one extra "best enjoyed soon" event dated tomorrow.
// - 'perBottle': one all-day event per scheduled bottle date (bottles of the
//   same wine due the same day share an event). Past-window bottles are dated
//   tomorrow.
// Events never fall before tomorrow: an all-day reminder for today would fire
// its 9:00 alarm in the past, or not at all.
import {
  bottleCount, effectiveWindow, scheduleBottles, quarterOf, quarterStart, quarterEnd, addQuarters, quarterLabel,
  parseVintage, isPastWindow,
} from './windows.js';
import { sizeLabel } from './sizes.js';

export const ICS_MODES = ['quarterly', 'perBottle'];
export const ICS_FILENAME = 'cellarbook-plan.ics';
export const ICS_MIME = 'text/calendar;charset=utf-8';
const UID_DOMAIN = 'cellarbook.app';

// ---------- Dates (all local, date-only) ----------

const pad = (n, w = 2) => String(n).padStart(w, '0');
/** Local calendar day of a Date as 'YYYY-MM-DD'. */
export function ymd(d) {
  return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
const dayOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** First Saturday on or after `d` (local). */
export function firstSaturdayOnOrAfter(d) {
  const day = dayOf(d);
  return addDays(day, (6 - day.getDay() + 7) % 7);
}

/** Reminder date for a quarter: its first Saturday, but never before `earliest`. */
function quarterEventDate(q, earliest) {
  const sat = firstSaturdayOnOrAfter(quarterStart(q));
  if (sat >= earliest) return sat;
  const next = firstSaturdayOnOrAfter(earliest);
  return next <= quarterEnd(q) ? next : earliest;
}

// ---------- Hashing (stable UIDs) ----------

/** 64-bit FNV-1a style hash as 16 hex chars; stable across runs and platforms. */
export function hashString(s) {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193 ^ 0x5bd1e995;
  const str = String(s);
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x5bd1e995);
    h2 ^= h2 >>> 15;
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}
const makeUid = (...parts) => `${hashString(parts.join('|'))}@${UID_DOMAIN}`;

// ---------- Wine labels ----------

function wineLabel(w) {
  const title = [w.producer, w.name].map((s) => (s == null ? '' : String(s).trim())).filter(Boolean).join(' ') || 'Untitled wine';
  const v = parseVintage(w.vintage);
  return [`${title} ${v == null ? 'NV' : v}`, sizeLabel(w.sizeMl)].filter(Boolean).join(', ');
}
function whereLabel(w) {
  return [w.location, w.bin].map((s) => (s == null ? '' : String(s).trim())).filter(Boolean).join(', ');
}
const bottles = (n) => `${n} bottle${n === 1 ? '' : 's'}`;

/** `about`: the year is an estimate, so the window ends around it. */
function itemLine(it, past = false) {
  const closes = `window ${past ? 'closed' : 'closes'} ${it.about ? 'around ' : ''}${it.closes}`;
  return `${it.count}× ${it.label} (${closes})${it.where ? ` — ${it.where}` : ''}`;
}

// ---------- Plan → events ----------

/**
 * Turn the drink plan into calendar events.
 * @param {object[]} wines
 * @param {Date} [today]
 * @param {object} [opts]
 * @param {object[]} [opts.consumed] history log, so bottles opened earlier this
 *   quarter count towards this quarter's quota (as in buildPlan).
 * @param {number} [opts.horizonQuarters=4] quarters covered, counting the
 *   current one (4 = this quarter and the next three, like the dashboard).
 * @param {'quarterly'|'perBottle'} [opts.mode='quarterly']
 * @returns {Array<{uid:string, date:string, title:string, description:string,
 *   alarm:string, kind:'asap'|'quarter'|'bottle', count:number,
 *   items:Array<{wineId, label, count, closes:number, about?:boolean, where:string}>, quarter?:string}>}
 *   Sorted by date. `date` is a local 'YYYY-MM-DD'.
 */
export function planToEvents(wines, today = new Date(), opts = {}) {
  const { consumed, horizonQuarters = 4, mode = 'quarterly' } = opts || {};
  const m = mode === 'perBottle' ? 'perBottle' : 'quarterly';
  const hq = Math.max(1, Math.min(40, Math.floor(Number(horizonQuarters)) || 4));
  const thisQ = quarterOf(today);
  const horizonEnd = quarterEnd(addQuarters(thisQ, hq - 1));
  const tomorrow = addDays(dayOf(today), 1);

  // Per wine: past-window bottles, and scheduled dates within the horizon.
  const asap = [];
  const scheduled = []; // { wine, label, where, closes, date: Date (day) }
  for (const wine of Array.isArray(wines) ? wines : []) {
    if (!wine || typeof wine !== 'object' || !bottleCount(wine)) continue;
    const win = effectiveWindow(wine, today);
    const base = { wineId: wine.id ?? '', label: wineLabel(wine), where: whereLabel(wine), closes: win.to, ...(win.softTo ? { about: true } : {}) };
    const dates = scheduleBottles(wine, today, { consumed });
    if (isPastWindow(win, today)) {
      asap.push({ ...base, count: dates.length });
      continue;
    }
    for (const d of dates) {
      if (!(d instanceof Date) || Number.isNaN(d.getTime()) || d > horizonEnd) continue;
      const day = dayOf(d);
      scheduled.push({ ...base, date: day < tomorrow ? tomorrow : day });
    }
  }
  asap.sort((a, b) => a.closes - b.closes || a.label.localeCompare(b.label));

  const events = [];
  const asapCount = asap.reduce((s, it) => s + it.count, 0);

  if (m === 'quarterly') {
    if (asapCount) {
      events.push({
        uid: makeUid('quarterly', 'asap'),
        date: ymd(tomorrow),
        kind: 'asap',
        count: asapCount,
        items: asap,
        title: `Cellarbook: ${bottles(asapCount)} best enjoyed soon`,
        description: [`These are past their suggested drinking window. Best enjoyed soon.`, '',
          ...asap.map((it) => itemLine(it, true))].join('\n'),
        alarm: `Best enjoyed soon: ${bottles(asapCount)}`,
      });
    }
    for (let i = 0; i < hq; i++) {
      const q = addQuarters(thisQ, i);
      const qs = quarterStart(q);
      const qe = quarterEnd(q);
      const byWine = new Map();
      for (const s of scheduled) {
        if (s.date < qs || s.date > qe) continue;
        const key = `${s.wineId}\u0000${s.label}`;
        const it = byWine.get(key) || { wineId: s.wineId, label: s.label, where: s.where, closes: s.closes, ...(s.about ? { about: true } : {}), count: 0, first: s.date };
        it.count++;
        if (s.date < it.first) it.first = s.date;
        byWine.set(key, it);
      }
      if (!byWine.size) continue;
      const items = [...byWine.values()]
        .sort((a, b) => a.closes - b.closes || a.first - b.first || a.label.localeCompare(b.label))
        .map(({ first, ...rest }) => rest);
      const count = items.reduce((s, it) => s + it.count, 0);
      const label = quarterLabel(q);
      events.push({
        uid: makeUid('quarterly', `${q.year}-Q${q.q}`),
        date: ymd(quarterEventDate(q, tomorrow)),
        kind: 'quarter',
        quarter: label,
        count,
        items,
        title: `Cellarbook: ${bottles(count)} to enjoy this quarter`,
        description: [`Your drink plan for ${label}: ${bottles(count)} to enjoy this quarter.`, '',
          ...items.map((it) => itemLine(it))].join('\n'),
        alarm: `${bottles(count)} to enjoy this quarter (${label})`,
      });
    }
  } else {
    for (const it of asap) {
      events.push({
        uid: makeUid('perBottle', it.wineId || it.label, 'asap'),
        date: ymd(tomorrow),
        kind: 'asap',
        count: it.count,
        items: [it],
        title: `Cellarbook: ${it.count > 1 ? `${it.count}× ` : ''}${it.label}, best enjoyed soon`,
        description: ['Past its suggested drinking window. Best enjoyed soon.', '', itemLine(it, true)].join('\n'),
        alarm: `Best enjoyed soon: ${it.label}`,
      });
    }
    const byDay = new Map();
    for (const s of scheduled) {
      const date = ymd(s.date);
      const key = `${s.wineId}\u0000${s.label}\u0000${date}`;
      const ev = byDay.get(key) || { wineId: s.wineId, label: s.label, where: s.where, closes: s.closes, ...(s.about ? { about: true } : {}), count: 0, date };
      ev.count++;
      byDay.set(key, ev);
    }
    for (const s of byDay.values()) {
      const { date, ...item } = s;
      events.push({
        uid: makeUid('perBottle', s.wineId || s.label, date),
        date,
        kind: 'bottle',
        count: s.count,
        items: [item],
        title: `Cellarbook: ${s.count > 1 ? `${s.count}× ` : ''}${s.label} to enjoy`,
        description: ['Suggested by your Cellarbook drink plan.', '', itemLine(item)].join('\n'),
        alarm: `${s.label} to enjoy`,
      });
    }
  }
  const rank = { asap: 0, quarter: 1, bottle: 1 };
  return events.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : rank[a.kind] - rank[b.kind] || a.title.localeCompare(b.title)));
}

// ---------- iCalendar text ----------

const enc = new TextEncoder();
const CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/** Escape a TEXT value (RFC 5545 §3.3.11): backslash, semicolon, comma, newlines. */
export function escapeText(v) {
  return String(v ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(CONTROL_RE, '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

/**
 * Fold a content line to at most 75 octets per physical line (RFC 5545 §3.1).
 * Continuation lines start with a space, which counts towards their 75.
 * Splits only between code points, so multi-byte UTF-8 characters (accents,
 * emoji) are never cut in half. Returns the folded line joined with CRLF.
 */
export function foldLine(line, max = 75) {
  const s = String(line);
  if (enc.encode(s).length <= max) return s;
  const out = [];
  let cur = '';
  let curBytes = 0;
  let limit = max;
  for (const ch of s) {
    const b = enc.encode(ch).length;
    if (curBytes + b > limit) {
      out.push(cur);
      cur = ' ';
      curBytes = 1;
      limit = max;
    }
    cur += ch;
    curBytes += b;
  }
  out.push(cur);
  return out.join('\r\n');
}

/** UTC timestamp in iCalendar form: 20261220T091500Z. */
export function icsDateTime(d) {
  return `${pad(d.getUTCFullYear(), 4)}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

/** 'YYYY-MM-DD' (or a Date, local day) → 'YYYYMMDD', or null if invalid. */
function icsDate(v) {
  let y;
  let mo;
  let d;
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return null;
    [y, mo, d] = [v.getFullYear(), v.getMonth() + 1, v.getDate()];
  } else {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v ?? ''));
    if (!m) return null;
    [y, mo, d] = [+m[1], +m[2], +m[3]];
    const t = new Date(Date.UTC(y, mo - 1, d));
    if (t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
  }
  return `${pad(y, 4)}${pad(mo)}${pad(d)}`;
}
function nextDay(yyyymmdd) {
  const t = new Date(Date.UTC(+yyyymmdd.slice(0, 4), +yyyymmdd.slice(4, 6) - 1, +yyyymmdd.slice(6, 8) + 1));
  return `${pad(t.getUTCFullYear(), 4)}${pad(t.getUTCMonth() + 1)}${pad(t.getUTCDate())}`;
}

/**
 * Serialise events to an iCalendar document.
 * Each event: { date: 'YYYY-MM-DD' | Date, title, description?, alarm?, uid? }.
 * Events with an invalid date are skipped.
 * @param {object} [opts] `{ calName, now }` — `now` sets DTSTAMP (and SEQUENCE,
 *   so a re-import can replace older copies in clients that honour it).
 * @returns {string} CRLF-terminated text.
 */
export function toICS(events, { calName = 'Cellarbook drink plan', now = new Date() } = {}) {
  const stamp = icsDateTime(now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date());
  // Minutes since 2024-01-01: increases with every export, as SEQUENCE should.
  const seq = Math.max(0, Math.floor(((now instanceof Date ? now.getTime() : Date.now()) - Date.UTC(2024, 0, 1)) / 60000) || 0);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Cellarbook//Drink plan//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(calName)}`,
  ];
  for (const ev of Array.isArray(events) ? events : []) {
    if (!ev || typeof ev !== 'object') continue;
    const start = icsDate(ev.date);
    if (!start) continue;
    const title = String(ev.title ?? '') || 'Cellarbook reminder';
    const uid = ev.uid ? String(ev.uid).replace(/[\r\n]/g, '') : makeUid('event', start, title);
    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${stamp}`,
      `SEQUENCE:${seq}`,
      `DTSTART;VALUE=DATE:${start}`,
      `DTEND;VALUE=DATE:${nextDay(start)}`,
      `SUMMARY:${escapeText(title)}`,
    );
    if (ev.description) lines.push(`DESCRIPTION:${escapeText(ev.description)}`);
    lines.push(
      'TRANSP:TRANSPARENT',
      'CATEGORIES:Wine',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeText(ev.alarm || title)}`,
      // All-day events start at local midnight, so +9h is 9:00 on the day.
      'TRIGGER;RELATED=START:PT9H',
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.map((l) => foldLine(l)).join('\r\n')}\r\n`;
}

/** Convenience: the whole export in one call. */
export function planToICS(wines, today = new Date(), opts = {}) {
  const { calName, now, ...planOpts } = opts || {};
  return toICS(planToEvents(wines, today, planOpts), { calName, now: now || today });
}
