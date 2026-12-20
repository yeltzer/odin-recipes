# Wiring the storage map into Cellarbook

`js/racks.js`, `css/racks.css` and `tests/racks.test.mjs` are self-contained.
You can see the feature working, without touching the app, at
`racks-demo.html` (serve `wine-cellar/` and open `/racks-demo.html`).
These steps wire it into `index.html`, `app.js`, `sanitize.js` and `sw.js`.
Line references are to commit 87d5720 and may have moved.

## 0. Data model recap

- Units are stored in **one settings value**: `db.getSetting('racks', [])` /
  `db.setSetting('racks', racks)` (`RACKS_SETTING === 'racks'`). Always pass it
  through `sanitizeRacks()` after reading.
- Each wine may have `slots: [{ rackId, row, col }]` (0-based), one per bottle.
  `slots.length < quantity` means some bottles aren't placed. Entries beyond
  `quantity` are ignored by `occupancy()`. `trimSlotsToQuantity()` removes them.
- All helpers are pure. They return new arrays and never mutate a wine. You
  assign the result and `db.put('wines', w)` yourself.

## 1. CSS and service worker

`index.html`, after the styles.css link:

```html
<link rel="stylesheet" href="css/racks.css" />
```

`sw.js`: add to `SHELL` and bump `VERSION` (for example `'v2'` → `'v3'`):

```js
'./css/racks.css', './js/racks.js',
```

Do not add `racks-demo.html` to SHELL. It's a dev page, and you can delete it
once the map ships.

## 2. State and boot (`app.js`)

```js
import {
  sanitizeRacks, occupancy, renderStorageMap, renderRackEditor, findWineSlots, autoPlace,
  removeSlotsOnConsume, unplacedCount, trimSlotsToQuantity, repairSlots, importFromLocationText, RACKS_SETTING,
} from './racks.js';
```

- Add `racks: []` and `mapFind: null` to `state`.
- In `init()`, after the settings loop:
  `state.racks = sanitizeRacks(await db.getSetting(RACKS_SETTING, []));`
  Do **not** add `racks` to `state.settings`. That loop copies keys one by
  one, and `bind()` assumes they are strings.
- Add a helper:

```js
async function saveRacks(racks) {
  state.racks = sanitizeRacks(racks);
  await db.setSetting(RACKS_SETTING, state.racks);
  // Un-place bottles whose unit was deleted or shrunk (never happens via the
  // editor's resize, which refuses, but does after delete or restore).
  const fixed = repairSlots(state.racks, state.wines);
  if (fixed.length) {
    await db.putMany('wines', fixed);
    for (const f of fixed) state.wines[state.wines.findIndex((w) => w.id === f.id)] = f;
  }
}
```

## 3. "Storage map" in the Cellar view

A sixth tab would crowd the phone tab bar, so add a **List / Map** toggle to
the Cellar view and use the sub-route `#cellar/map`. `currentView()` already
splits on `/`, so it still resolves to `cellar`.

`index.html`, inside `#view-cellar` `.view-head`, next to "+ Add bottle":

```html
<div class="seg" role="group" aria-label="Cellar layout">
  <a class="btn btn-sm" href="#cellar" data-layout="list">List</a>
  <a class="btn btn-sm" href="#cellar/map" data-layout="map">Map</a>
</div>
```

After `<ul class="wine-list" id="wine-list"></ul>`:

```html
<div id="cellar-map" hidden>
  <p id="map-found" class="small" aria-live="polite"></p>
  <div id="map-host"></div>
  <details class="panel" id="map-edit">
    <summary>Edit storage units</summary>
    <div id="rack-editor"></div>
    <button class="btn btn-sm btn-ghost" type="button" id="rack-suggest">Create units from my locations…</button>
  </details>
</div>
```

`app.js`, in `renderCellar()`:

```js
const isMap = location.hash.startsWith('#cellar/map');
$('#cellar-map').hidden = !isMap;
$('#wine-list').hidden = isMap;
$('.filters').hidden = isMap;              // or keep the filters and pass the filtered list
$$('[data-layout]').forEach((a) => a.toggleAttribute('aria-current', (a.dataset.layout === 'map') === isMap));
if (isMap) renderMap(); else renderCellarList();
```

Then add:

```js
let rackEditor = null;
function renderMap() {
  const wines = inCellar();
  const find = state.mapFind && wines.find((w) => w.id === state.mapFind);
  if (!state.racks.length) {
    $('#map-host').innerHTML = '<p class="empty">No storage units yet. Add a rack or fridge below, or create them from your locations.</p>';
    $('#map-edit').open = true;
  } else {
    const view = renderStorageMap($('#map-host'), state.racks, wines, {
      highlightWineId: find?.id || null,
      readinessOf: (w) => { const k = readiness(w, today()); return { key: k, label: READINESS_LABELS[k] }; },
      onSlotClick: ({ entry, label }) => {
        if (entry) { state.mapFind = entry.wine.id; openWine(entry.wine.id); }
        else toast(`${label} is empty`);          // optional: offer "put a bottle here"
      },
      onPlace: placeAllUnplaced,
    });
    // After "Find": focus the first highlighted slot (it's the roving tab stop).
    if (find) view.racks.map((r) => r.view.root.querySelector('.rk-slot.is-hl')).find(Boolean)?.focus();
  }
  $('#map-found').textContent = find
    ? `${wineTitle(find)} ${vintageLabel(find)}: ${findWineSlots(find, state.racks).map((s) => s.label).join(', ') || 'not placed'}`
      + (unplacedCount(find) ? ` · ${unplacedCount(find)} not placed` : '')
    : '';
  if (!rackEditor) {
    rackEditor = renderRackEditor($('#rack-editor'), state.racks, {
      wines: state.wines,
      onChange: async (racks) => { await saveRacks(racks); renderMap(); },
    });
  } else rackEditor.update(state.racks, state.wines);
}

async function placeAllUnplaced() {
  const changed = [];
  for (const w of inCellar()) {
    const n = unplacedCount(w);
    if (!n) continue;
    const placed = autoPlace(w, state.racks, occupancy(state.racks, state.wines), n);
    if (placed.length) { w.slots = [...(w.slots || []), ...placed]; w.updatedAt = new Date().toISOString(); changed.push(w); }
  }
  if (changed.length) await db.putMany('wines', changed);
  renderMap();
  toast(changed.length ? `Placed bottles of ${plural(changed.length, 'wine')}` : 'No free slots left');
}
```

Re-creating `rackEditor` is unnecessary: `update()` keeps focus on the control
that had it. `renderRack`/`renderStorageMap` replace their container's
children each call, so calling them from `rerender()` is fine.

**Migration ("Create units from my locations…").** This is only a suggestion,
so never run it automatically:

```js
$('#rack-suggest').addEventListener('click', async () => {
  const { racks, placements, unplaced } = importFromLocationText(state.wines, { existing: state.racks });
  if (!racks.length) { toast('Every location already has a unit'); return; }
  const n = [...placements.values()].reduce((s, p) => s + p.length, 0);
  if (!confirm(`Create ${racks.map((r) => `${r.name} (${r.rows}×${r.cols})`).join(', ')} and place ${n} bottles?`
    + (unplaced ? ` ${unplaced} won't fit.` : ''))) return;
  const changed = state.wines.filter((w) => placements.has(w.id)).map((w) => Object.assign(w, { slots: placements.get(w.id) }));
  await db.putMany('wines', changed);
  await saveRacks([...state.racks, ...racks]);
  renderMap();
});
```

## 4. "Find" in the wine detail dialog (`openWine`)

Add this after the facts list (escape everything; labels contain user text):

```js
const where = findWineSlots(w, state.racks);
// in the template, before .btn-row:
${where.length ? `<p class="small"><strong>In:</strong> ${esc(where.map((s) => s.label).join(', '))}${unplacedCount(w) ? ` · ${unplacedCount(w)} not placed` : ''}</p>` : ''}
// in .btn-row:
${state.racks.length ? `<button class="btn" type="button" data-act="find">${where.length ? 'Find in map' : 'Place in map'}</button>` : ''}
```

Add a handler:

```js
body.querySelector('[data-act="find"]')?.addEventListener('click', async () => {
  if (!where.length && unplacedCount(w)) {               // nothing placed yet: auto-place first
    w.slots = [...(w.slots || []), ...autoPlace(w, state.racks, occupancy(state.racks, state.wines))];
    await db.put('wines', w);
  }
  state.mapFind = id;
  dlg.close();
  if (location.hash === '#cellar/map') rerender(); else location.hash = '#cellar/map';
});
```

Clear `state.mapFind` when the user leaves the map, or add a "Clear" button
next to `#map-found`.

## 5. Adding a wine offers auto-placement (`wineForm` submit)

Placement should only happen when units exist.

- **New wine** (the `saved` object, when `!w.id`): before `db.put`, add
  ```js
  if (!w.id && state.racks.length) {
    const pref = state.racks.find((r) => r.name.toLowerCase() === String(saved.location || '').trim().toLowerCase())?.id;
    saved.slots = autoPlace(saved, state.racks, occupancy(state.racks, state.wines), saved.quantity, { preferRackId: pref });
  }
  ```
  Then put the result in the toast, for example
  `Added … · ${findWineSlots(saved, state.racks).map((s) => s.label).join(', ')}`.
  To make it opt-in, add a checkbox "Place in storage map" (checked by
  default) to the form and only run this when it's checked.
- **Merge into a duplicate** (`[data-merge]`): after
  `dup.quantity += n`, add
  `dup.slots = [...(dup.slots || []), ...autoPlace(dup, state.racks, occupancy(state.racks, state.wines), n)];`
  `autoPlace` prefers units the wine already uses, so new bottles land next to
  the old ones.
- **`changeQty(id, +1)`** (the + button and "+1 bottle"): place the new bottle
  the same way with count `1`.
- **Edit** (`saved = { ...w, ...data }` keeps `w.slots`): if quantity went
  down, add `saved.slots = trimSlotsToQuantity(saved);`. If it went up,
  optionally auto-place `saved.quantity - (w.quantity || 0)`.
- **CSV import and the sample cellar** need no change. Their wines have no
  slots, so they show up as "not placed", and **Place automatically** or the
  migration button handles them.

## 6. Opening a bottle frees its slot (`#dlg-drink` close handler)

Next to `w.quantity = Math.max(0, Number(w.quantity) - qty);`. Compute this
**before** lowering quantity, because the helper reads the old quantity:

```js
const { slots, freed } = removeSlotsOnConsume(w, qty, { prefer: drinkSlot || 'unplaced' });
w.slots = slots;
w.quantity = Math.max(0, Number(w.quantity) - qty);
entry.slots = freed;                 // so Undo / History "return" can put them back
```

- `drinkSlot` is optional. If the drink dialog was opened from a map slot
  (an "Open this bottle" action in `onSlotClick`), set
  `let drinkSlot = { rackId, row, col }` in `openDrink`, and reset it to
  `null` with `drinkTarget`.
- The default `'unplaced'` takes bottles without a slot first, then the last
  placed slots. Mention the freed slot in the toast, for example
  `Freed ${findWineSlots({ quantity: freed.length, slots: freed }, state.racks).map((s) => s.label).join(', ')}`.
- **Undo** (toast callback) and **History "Return to cellar"**: after adding
  the quantity back, restore the slots that are still free:
  ```js
  const occ = occupancy(state.racks, state.wines);
  const back = (entry.slots || []).filter((s) => !occ.has(`${s.rackId}:${s.row}:${s.col}`));
  w.slots = [...(w.slots || []), ...back];
  ```
  Bottles whose slot was taken in the meantime stay unplaced.
  `sanitizeConsumed` drops `entry.slots` from backups, since arrays of
  objects aren't extras. That only means Undo in a restored backup doesn't
  re-place the bottle.
- **Deleting a wine** frees its slots automatically, because occupancy is
  derived from wines.

## 7. Backups: keep `slots` and the racks

**`sanitize.js`.** Today `cleanExtras` drops arrays of objects, so `slots` is
lost on restore. Make these exact changes:

```js
// top of file
import { sanitizeSlots } from './racks.js';   // racks.js imports only windows.js: no cycle

// add 'slots' to WINE_KNOWN
const WINE_KNOWN = new Set([...WINE_TEXT, 'id', 'vintage', 'type', 'sizeMl', 'quantity', 'purchaseDate', 'purchasePrice',
  'value', 'drinkFrom', 'drinkBy', 'peak', 'score', 'notes', 'photo', 'windowNote', 'windowSource', 'createdAt', 'updatedAt',
  'confidence', 'slots']);

// in sanitizeWine(), just before `cleanExtras(src, w, WINE_KNOWN);`
if (Array.isArray(src.slots)) {
  const slots = sanitizeSlots(src.slots, { quantity: w.quantity });
  if (slots.length) w.slots = slots;
}
```

Also add `sanitize.js` → `racks.js` to the import list in the README's file
table. A test you can add to `tests/data-sanitize.test.mjs`:

```js
const w = sanitizeWine({ producer: 'X', quantity: 2, slots: [{ rackId: 'rk-a', row: 0, col: 1 }, { rackId: '"><x', row: 0, col: 0 }, { rackId: 'rk-a', row: 1, col: 1 }, { rackId: 'rk-a', row: 2, col: 2 }] });
assert.deepEqual(w.slots, [{ rackId: 'rk-a', row: 0, col: 1 }, { rackId: 'rk-a', row: 1, col: 1 }]);
```

**`app.js`, export JSON.** Add the racks to the backup object:

```js
JSON.stringify({ app: 'cellarbook', version: 1, exportedAt: …, wines: state.wines, consumed: state.consumed, racks: state.racks })
```

**`app.js`, import JSON.** At 87d5720 this writes `data.wines` raw. It should
go through `sanitizeBackup` (another change may already do this). Then:

```js
const clean = sanitizeBackup(data);
// … replace wines/consumed as now, using clean.wines / clean.consumed …
if (Array.isArray(data.racks)) await saveRacks(data.racks);   // sanitizes + repairs slots
else await saveRacks(state.racks);                            // keep current units; drop slots that don't fit them
```

`saveRacks` runs `repairSlots`, which drops slots that point at missing units,
are out of bounds, or are claimed twice. The map stays consistent even with a
hand-edited backup.

**"Erase everything"** (`#clear-all`) keeps settings, so units survive. This
is intended: the racks are furniture.

## 8. Accessibility notes (already handled in racks.js)

- Every slot is a `<button>` with an `aria-label` and `title` such as
  "B4: Château Montrose 2010, ready" or "B4: empty".
- Each unit is one Tab stop (roving tabindex). Arrow keys, Home/End (row),
  Ctrl+Home/End (unit) and PageUp/PageDown (column) move between slots, and
  Enter or Space activate.
- Readiness is an icon chip and type is a colour. The legend names both, so
  nothing relies on colour alone. The highlight pulses only without
  `prefers-reduced-motion`. Wide units scroll inside their own box, with
  sticky row labels. The page never scrolls sideways.
- The editor reports errors in a `role="alert"` line that names the blocking
  bottles. After a refused resize, it keeps what you typed.
