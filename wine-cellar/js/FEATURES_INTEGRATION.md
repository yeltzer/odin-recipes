# Integrating calendar export and value history

Two new pure modules, built and tested without touching existing files:

| File | What it does | Tests |
| --- | --- | --- |
| `js/ics.js` | Drink plan → iCalendar (`.ics`) reminders for the phone's calendar | `tests/ics.test.mjs` |
| `js/valuehistory.js` | Cellar value over time (reconstructed + monthly snapshots) and cellar stats | `tests/valuehistory.test.mjs` |

Neither module touches the DOM or IndexedDB. Everything below is wiring for
`index.html`, `js/app.js`, `js/charts.js`, `css/styles.css`, `sw.js` and
`js/sanitize.js`. Snippets assume the helpers `app.js` already has: `$`, `$$`,
`esc`, `today()`, `money`, `isoDay`, `download`, `toast`, `db`, `state`.

---

## 1. Service worker

Add both files to `SHELL` in `sw.js` and bump `VERSION` (e.g. `'v2'` → `'v3'`;
use the next number if someone else bumped it already):

```js
'./js/ics.js', './js/valuehistory.js',
```

---

## 2. "Add to calendar" (drink plan → .ics)

### API

```js
import { planToEvents, toICS, planToICS, ICS_FILENAME, ICS_MIME, ICS_MODES } from './ics.js';

planToEvents(wines, today, { consumed, horizonQuarters = 4, mode = 'quarterly' })
// → [{ uid, date: 'YYYY-MM-DD', title, description, alarm, kind: 'asap'|'quarter'|'bottle', count, items, quarter? }]
toICS(events, { calName = 'Cellarbook drink plan', now = new Date() })   // → RFC 5545 text (CRLF)
planToICS(wines, today, { consumed, horizonQuarters, mode, calName, now }) // both in one call
```

- `quarterly` (default): one all-day event per quarter that has bottles, on
  the quarter's first Saturday (for the current quarter: the next Saturday
  still in it, else tomorrow), titled e.g. "Cellarbook: open 5 bottles this
  quarter", with a description that lists `2× La Rioja Alta Gran Reserva 904
  2012 (window closes 2026) — Rack B`. Past-window bottles get one extra
  "… past their window — open soon" event dated tomorrow.
- `perBottle`: one event per scheduled bottle date (same wine + same day are
  merged, "open 2× …"). Past-window wines get one "open … soon" event each,
  dated tomorrow.
- `horizonQuarters` counts the current quarter: 4 = this quarter + the next
  three, which is what the dashboard's plan tiles cover.
- Every event is all-day (`DTSTART;VALUE=DATE` / `DTEND` next day) with a
  display alarm at 9:00 local time on the day (`TRIGGER;RELATED=START:PT9H`).
- UIDs are stable hashes (quarterly: mode + quarter; ASAP: mode (+ wine);
  per bottle: mode + wine id + date), and `SEQUENCE` grows with export time.
  So clients that honour UID/SEQUENCE (iOS/macOS Calendar, Outlook) update
  events on re-import instead of duplicating them. Google Calendar's
  *Import* does not update events it already has: say so in the help text.

Pass the same `consumed` list the dashboard uses for `buildPlan`, so the
calendar counts match the tiles. (At the time of writing `renderPlan` calls
`buildPlan(wines, now)` without `{ consumed: state.consumed }`. Pass it in
both places, or in neither.)

### Markup: `index.html`, Drink plan panel

Put the button in the plan panel's `.panel-head`, after the heading `<div>`
(the same slot the charts use for their "Show table" button):

```html
<section class="panel" aria-labelledby="plan-title">
  <div class="panel-head">
    <div>
      <h2 id="plan-title">Drink plan</h2>
      <p class="muted small">…</p>
    </div>
    <button class="btn" type="button" id="plan-ics" title="Download reminders for your phone's calendar">
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="currentColor"><path d="M7 2v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2V2h-2v2H9V2zm-2 8h14v10H5z"/></svg>
      Add to calendar
    </button>
  </div>
  …
```

Hide it while the cellar is empty (`$('#plan-ics').hidden = !state.wines.length;`
in `renderDashboard`).

### Setting: quarterly vs per bottle

Add a default to `state.settings` (it is then loaded/saved by the existing
loop in `init` and the `bind` helper):

```js
settings: { …, icsMode: 'quarterly' },
```

Settings view, in the "Display" panel's `.form-grid` (or a new "Reminders" panel):

```html
<label>Calendar reminders
  <select id="s-ics-mode">
    <option value="quarterly">One reminder a quarter, listing what to open</option>
    <option value="perBottle">One reminder per bottle</option>
  </select>
  <small class="muted">Used by “Add to calendar” on the dashboard.</small>
</label>
```

```js
// renderSettings()
$('#s-ics-mode').value = s.icsMode;
// setupSettings()
bind('#s-ics-mode', 'icsMode');
```

### Handler: `setupDashboard`/`init` (once, not per render)

```js
$('#plan-ics').addEventListener('click', () => {
  const mode = ICS_MODES.includes(state.settings.icsMode) ? state.settings.icsMode : 'quarterly';
  const events = planToEvents(inCellar(), today(), { consumed: state.consumed, mode });
  if (!events.length) { toast('Nothing to schedule in the next year.'); return; }
  download(ICS_FILENAME, toICS(events, { now: new Date() }), ICS_MIME);
  toast(`${events.length} reminder${events.length === 1 ? '' : 's'} downloaded. Open the file to add ${events.length === 1 ? 'it' : 'them'} to your calendar.`);
});
```

`download()` already builds a Blob URL and clicks a temporary `<a download>`;
`ICS_MIME` is `text/calendar;charset=utf-8`. The file name is
`cellarbook-plan.ics`.

Platform notes for the help text / toast:

- **iOS Safari**: a `text/calendar` download opens a calendar preview with an
  **"Add All"** button (pick the calendar there). In a home-screen (standalone)
  PWA, the download may open in an in-app viewer instead. If testing on a
  device shows it doing nothing, fall back to the share sheet:
  `const f = new File([text], ICS_FILENAME, { type: 'text/calendar' }); if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f] });`
  Not yet checked on a device: please test.
- **Android**: the downloaded file opens in Google Calendar or the device's
  calendar app.
- **Google Calendar on the web / Outlook**: Settings → Import, then choose the file.

---

## 3. "Value over time" panel

### API

```js
import {
  reconstructSeries, takeSnapshot, upsertSnapshot, sanitizeSnapshots, mergeSnapshots, valueSeries, stats, SNAPSHOTS_KEY,
} from './valuehistory.js';

reconstructSeries(wines, consumed, { months = 24, today, includeOrphans = true })
// → [{ month: 'YYYY-MM', bottles, value, invested, source: 'estimate' }], oldest first, ending this month
takeSnapshot({ wines }, today)       // → { month, date, bottles, wines, value, invested }
upsertSnapshot(list, snap)           // → new list, one per month (newest wins), sorted, capped at 240
sanitizeSnapshots(untrusted)         // → clean list (use on settings and backups)
mergeSnapshots(series, snapshots)    // → series with snapshot months replaced (source: 'snapshot')
valueSeries(wines, consumed, snapshots, opts) // reconstruct + merge
stats(wines, consumed, today)        // see §4
```

How the series is reconstructed (also in the JSDoc): bottles at the end of a
month = current quantity + bottles removed after that month − bottles bought
after it, where a wine's bottles count as bought on its `purchaseDate` (else
`createdAt`; a wine with neither has always been there). Each bottle is valued
at today's `value` (else `purchasePrice`), so the estimated part of the line
shows how your holdings changed, not how prices moved. Monthly snapshots
record real values from now on. History entries for deleted wines count
before their date, at the entry's `price`.

### Snapshot on app start: `init()`

After `state.wines` / `state.consumed` / settings are loaded:

```js
state.valueSnapshots = sanitizeSnapshots(await db.getSetting(SNAPSHOTS_KEY, []));
if (state.wines.some((w) => Number(w.quantity) > 0)) {
  state.valueSnapshots = upsertSnapshot(state.valueSnapshots, takeSnapshot(state, today()));
  db.setSetting(SNAPSHOTS_KEY, state.valueSnapshots).catch(() => {}); // best effort; never block start-up
}
```

- Keep snapshots in `state.valueSnapshots`, **not** in `state.settings`
  (`init` loops over `state.settings` keys and `bind` writes trimmed strings).
- An empty cellar is not snapshotted, so a new user who restores a backup
  later doesn't get a stored zero for the month.
- One per month: a later start in the same month replaces that month's
  snapshot, so the stored point tracks the month's latest figure.
- **Erase all data**: also `state.valueSnapshots = []; await db.setSetting(SNAPSHOTS_KEY, []);`.
- **Restore backup**: replace with `sanitizeSnapshots(data.valueSnapshots)` (or `[]`), and save.

### Markup: `index.html`, after the "When windows close" panel

```html
<section class="panel" aria-labelledby="value-title">
  <div class="panel-head">
    <div>
      <h2 id="value-title">Value over time</h2>
      <p class="muted small" id="value-sub">Last 24 months. Earlier months are estimated from your purchase dates and history at today's prices.</p>
    </div>
    <button class="btn-text" type="button" data-toggle-table="value" aria-expanded="false" aria-controls="table-value">Show table</button>
  </div>
  <div id="chart-value"></div>
  <div id="table-value" class="table-wrap" hidden></div>
</section>
```

The existing `data-toggle-table` wiring in `init` picks the toggle up, as long
as the markup is in `index.html` before `init` runs.

### Rendering: in `renderCharts(wines, now)` (it already re-runs on resize)

```js
// Value over time. The current month always reflects the live cellar.
const snaps = upsertSnapshot(state.valueSnapshots || [], takeSnapshot(state, now));
const vs = mergeSnapshots(reconstructSeries(state.wines, state.consumed, { months: 24, today: now }), snaps);
const monthLabel = (m, long = false) => new Date(Number(m.slice(0, 4)), Number(m.slice(5)) - 1, 1)
  .toLocaleDateString(undefined, long ? { month: 'long', year: 'numeric' } : { month: 'short', year: '2-digit' });
const hasInvested = vs.some((p) => p.invested > 0);
lineChart($('#chart-value'), vs.map((p) => ({
  label: monthLabel(p.month),
  values: p,
  tip: `<strong>${monthLabel(p.month, true)}</strong><br>Value: ${money(p.value)}`
    + (hasInvested ? `<br>Invested: ${money(p.invested)}` : '')
    + `<br>${p.bottles.toLocaleString()} bottles<br><small>${p.source === 'snapshot' ? 'Recorded' : 'Estimated'}</small>`,
})), {
  series: [
    { key: 'value', label: 'Value', cls: 'line-value', area: true },
    ...(hasInvested ? [{ key: 'invested', label: 'Invested', cls: 'line-invested' }] : []),
  ],
  format: (v) => moneyShort(v),
  name: 'Cellar value by month',
  emptyText: 'Add bottles with a price or value to see this.',
});
dataTable($('#table-value'), ['Month', 'Bottles', 'Value', 'Invested', 'Source'],
  vs.map((p) => [monthLabel(p.month, true), p.bottles.toLocaleString(), money(p.value), money(p.invested), p.source === 'snapshot' ? 'Recorded' : 'Estimated']));
```

`dataTable` writes its cells with `innerHTML` and these cells are app-made
strings, so they're safe as they are. Wrap any user text with `esc()`.

Chart conventions (as in `js/charts.js`): one shared money axis, **no dual
axes** (bottles go in the tooltip and table, never on a second axis); two
series, so they are **labelled directly** at their last point and there's no
legend; a table view toggle; a tooltip on hover, tap and keyboard focus;
arrow keys move between points.

### `js/charts.js`: add `lineChart`

Append this to `charts.js`. It reuses `el`, `niceMax`, `showTip`, `hideTip`
and `plain` from that file. I checked it against `charts.js` as of 87d5720
(it parses, and renders a 24-month series with a stubbed DOM).

```js
/**
 * Line chart: up to 4 series on ONE shared y axis (never dual axes), each
 * labelled directly at its last point (no legend). The first series can be
 * drawn as an area. One hit column per x value: hover/tap/focus shows a
 * tooltip listing every series; arrow keys move between points.
 * data:   [{ label, tip?, values: { [seriesKey]: number } }]
 * series: [{ key, label, cls, area? }]  (cls sets the colour in CSS)
 */
export function lineChart(container, data, {
  series, height = 220, format = (v) => v.toLocaleString(), emptyText = 'Nothing to show yet.', name = 'Line chart',
} = {}) {
  container.innerHTML = '';
  const vals = data.flatMap((d) => series.map((s) => Number(d.values[s.key]) || 0));
  if (data.length < 2 || vals.every((v) => !v)) {
    container.innerHTML = `<p class="empty-chart">${emptyText}</p>`;
    return;
  }
  const width = Math.max(280, container.clientWidth || 600);
  const max = niceMax(Math.max(...vals));
  const labelW = (s) => String(s).length * 6.5 + 8;
  const m = { top: 14, right: Math.max(...series.map((s) => labelW(s.label))) + 6, bottom: 28, left: Math.max(30, labelW(format(max)) + 6) };
  const w = width - m.left - m.right;
  const h = height - m.top - m.bottom;
  const svg = el('svg', { viewBox: `0 0 ${width} ${height}`, width: '100%', height, role: 'group', class: 'chart', 'aria-label': `${name}. Use the arrow keys to read each point.` }, container);
  const g = el('g', { transform: `translate(${m.left},${m.top})` }, svg);
  const n = data.length;
  const x = (i) => (i * w) / (n - 1);
  const y = (v) => h - ((Number(v) || 0) / max) * h;

  for (let i = 0; i <= 4; i++) {
    const yy = h - (h * i) / 4;
    el('line', { x1: 0, x2: w, y1: yy, y2: yy, class: i === 0 ? 'axis' : 'grid', 'aria-hidden': 'true' }, g);
    el('text', { x: -8, y: yy + 4, class: 'tick', 'text-anchor': 'end', 'aria-hidden': 'true' }, g).textContent = format((max * i) / 4);
  }
  // X labels: first and last always, then every k-th that doesn't collide.
  const chosen = [];
  const fits = (i) => chosen.every((j) => Math.abs(x(i) - x(j)) >= (labelW(data[i].label) + labelW(data[j].label)) / 2);
  for (const i of [0, n - 1]) if (fits(i)) chosen.push(i);
  const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(w / 48))));
  for (let i = 0; i < n; i += every) if (!chosen.includes(i) && fits(i)) chosen.push(i);
  for (const i of chosen) {
    const anchor = i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle';
    el('text', { x: x(i), y: h + 18, class: 'tick', 'text-anchor': anchor, 'aria-hidden': 'true' }, g).textContent = data[i].label;
  }

  // Lines (and the optional area), then direct labels at the right edge,
  // nudged apart so they never overlap.
  const ends = [];
  for (const s of series) {
    const pts = data.map((d, i) => `${x(i).toFixed(1)},${y(d.values[s.key]).toFixed(1)}`);
    if (s.area) el('path', { d: `M0,${h} L${pts.join(' L')} L${w},${h} Z`, class: `area ${s.cls}`, 'aria-hidden': 'true' }, g);
    el('path', { d: `M${pts.join(' L')}`, class: `line ${s.cls}`, 'aria-hidden': 'true' }, g);
    ends.push({ s, y: y(data[n - 1].values[s.key]) });
  }
  ends.sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13;
  for (const e of ends) el('text', { x: w + 6, y: e.y + 4, class: `line-label ${e.s.cls}`, 'aria-hidden': 'true' }, g).textContent = e.s.label;

  // Hover guide + one hit column per point.
  const guide = el('line', { x1: 0, x2: 0, y1: 0, y2: h, class: 'guide', 'aria-hidden': 'true' }, g);
  const band = w / (n - 1);
  const hits = [];
  data.forEach((d, i) => {
    const html = d.tip || `<strong>${d.label}</strong>${series.map((s) => `<br>${s.label}: ${format(Number(d.values[s.key]) || 0)}`).join('')}`;
    const hit = el('rect', { x: Math.max(0, x(i) - band / 2), y: 0, width: i === 0 || i === n - 1 ? band / 2 : band, height: h, class: 'hit', tabindex: i === n - 1 ? 0 : -1, role: 'img', 'aria-label': plain(html) }, g);
    hits.push(hit);
    const show = (evt) => { guide.setAttribute('x1', x(i)); guide.setAttribute('x2', x(i)); guide.classList.add('on'); showTip(evt, html); };
    const hide = () => { guide.classList.remove('on'); hideTip(); };
    const at = (touch) => {
      const b = hit.getBoundingClientRect();
      const top = Math.min(...series.map((s) => y(d.values[s.key])));
      return { clientX: b.left + (i === 0 ? 0 : i === n - 1 ? b.width : b.width / 2), clientY: b.top + (top / h) * b.height, touch };
    };
    hit.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') show(e); });
    hit.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') show(at(true)); });
    hit.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hide(); });
    hit.addEventListener('focus', () => show(at(false)));
    hit.addEventListener('blur', hide);
    hit.addEventListener('keydown', (e) => {
      const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: n - 1 }[e.key];
      if (e.key === 'Escape') { hide(); return; }
      if (to === undefined || to < 0 || to >= n) return;
      e.preventDefault();
      hit.tabIndex = -1;
      hits[to].tabIndex = 0;
      hits[to].focus();
    });
  });
}
```

Then import it in `app.js`: `import { barChart, proportionBars, dataTable, lineChart } from './charts.js';`

### `css/styles.css`

```css
.chart .line { fill: none; stroke-width: 2.25; stroke-linejoin: round; stroke-linecap: round; }
.chart .line.line-value { stroke: var(--accent); }
.chart .area.line-value { fill: var(--accent); opacity: 0.12; stroke: none; }
.chart .line.line-invested { stroke: var(--text-2); stroke-dasharray: 5 4; }
.chart .line-label { font-size: 11px; font-weight: 600; }
.chart .line-label.line-value { fill: var(--accent); }
.chart .line-label.line-invested { fill: var(--text-2); }
.chart .guide { stroke: var(--text-2); stroke-width: 1; opacity: 0; }
.chart .guide.on { opacity: 0.5; }
@media (forced-colors: active) {
  .chart .line { stroke: CanvasText; }
  .chart .area { display: none; }
  .chart .line-label { fill: CanvasText; }
}
```

The invested line is dashed as well as a different colour, so it's never told
apart by colour alone.

---

## 4. Stats (optional, for the dashboard KPIs or a "Cellar stats" panel)

```js
const s = stats(state.wines, state.consumed, today());
// { bottles, wines, totalValue, invested, gain, gainPct (null if nothing priced), pricedBottles, valuedBottles,
//   avgBottleValue (null if no values), mostValuable: [{ id, label, vintage, type, quantity, unitValue, totalValue }] (top 5),
//   consumedThisYear: { bottles, value }, byType / byCountry / byVintageDecade: [{ key, bottles, value, wines }],
//   avgRatingByType: [{ key, avg, count }] }
```

`gain` counts only bottles with a known purchase price, so bottles of unknown
cost don't show up as pure profit. A natural first use: the "Estimated value"
KPI sub-line, e.g. `${s.gain >= 0 ? '+' : '−'}${money(Math.abs(s.gain))} (${s.gainPct}%) on cost`
when `s.gainPct !== null`. Labels (`label`, `key`) come from user data, so
`esc()` them before putting them in HTML.

---

## 5. Backups and `js/sanitize.js`

If snapshots go into the JSON backup (recommended, since they can't be rebuilt):

- Export (`#export-json`): add `valueSnapshots: state.valueSnapshots || []` to the object.
- `sanitize.js`: import and clean them in `sanitizeBackup` (no import cycle:
  `valuehistory.js` depends only on `windows.js`):

  ```js
  import { sanitizeSnapshots } from './valuehistory.js';
  // in sanitizeBackup, after the consumed check:
  if (src.valueSnapshots != null && !Array.isArray(src.valueSnapshots)) throw new Error('Backup value history is malformed');
  // in the returned object:
  valueSnapshots: sanitizeSnapshots(src.valueSnapshots),
  ```

  `sanitizeSnapshots` drops anything that isn't `{ month: 'YYYY-MM', … }`,
  coerces the numbers (lenient: `"$1,000"` → 1000; NaN/negative → 0; values
  capped at 1e12), keeps one per month and the newest 240, and returns fresh
  plain objects (no prototype keys survive).
- Restore (`#import-json`): `state.valueSnapshots = clean.valueSnapshots; await db.setSetting(SNAPSHOTS_KEY, state.valueSnapshots);`
- A test to add to `tests/data-sanitize.test.mjs` once wired:
  `sanitizeBackup({ wines: [], valueSnapshots: [{ month: '2026-01', value: '5' }, { month: 'x' }] }).valueSnapshots`
  should deep-equal `[{ month: '2026-01', date: '2026-01-01', bottles: 0, wines: 0, value: 5, invested: 0 }]`.

---

## 6. Checklist

- [ ] `sw.js`: SHELL + VERSION bump
- [ ] Drink plan: `#plan-ics` button + handler; `icsMode` setting + `#s-ics-mode`
- [ ] `charts.js`: `lineChart`; `styles.css`: line rules
- [ ] Dashboard: "Value over time" panel markup + `renderCharts` block
- [ ] `init`: load/sanitise/upsert/save snapshots; erase + restore handle them
- [ ] Backup export/restore + `sanitizeBackup` (§5)
- [ ] `node --test wine-cellar/tests/*.test.mjs`
