# Cellarbook: wine cellar tracker

Cellarbook is a small, installable web app for tracking a home wine cellar. You add a bottle by photographing its label, log each bottle you open, and see a dashboard of what to drink this quarter, next quarter and later.

There's no server and no account. Your data stays in your browser (IndexedDB) and you can export it to CSV or JSON at any time.

## Running it

It's a static site with ES modules, so it has to be served over HTTP. Opening `index.html` from disk won't work.

```bash
cd wine-cellar
python3 -m http.server 8000
# open http://localhost:8000
```

To use it on your phone (camera, home-screen install, offline), host the folder on any static host over HTTPS. Turning on GitHub Pages for this repository and opening `/wine-cellar/` is enough. Once installed it works offline. Only label reading needs a connection.

Tests (Node 18+): `node --test wine-cellar/tests/*.test.mjs`

The Claude request is unit-tested against a stand-in SDK. To also run it against the real `@anthropic-ai/sdk` (still offline, with a canned fetch), install the SDK anywhere and point the test at it: `ANTHROPIC_SDK_DIR=/path/to/node_modules/@anthropic-ai/sdk node --test wine-cellar/tests/label.test.mjs`.

## Research: what existing apps do

I looked at the main cellar apps as of late 2026 to decide what to build.

| App | Strengths | Pricing (approx.) |
|---|---|---|
| **CellarTracker** | The largest community database and tasting notes. Label-photo search. Drinking-window guidance, with reminders when a wine is in its window or needs drinking up. Sort by "end drink date" to find bottles left too long. Wine-list reports. | Free; optional subscription $40–$500/yr by cellar size |
| **InVintory** | "VinLocate" 3D racks and fridges to find a bottle. Drink windows on every bottle, which users can adjust. Notification when a wine enters its prime. Charts of colours, vintages, prices and consumption. Import from CellarTracker, Vivino or spreadsheets. | Free tier; premium about $125–150/yr |
| **Vivino** | The best label scanning and discovery. The cellar feature is simpler, best for under ~75 bottles. | Free; premium about $120/yr |
| **VinoCell** | Graphical cellar map, location tracking, maturity and "apogée" (peak) tracking. Filters for bottles that are ready. Pairing tools, CSV/Excel import and export, device sync. | One-time purchase, about $10 |
| **OENI** and newer apps (Corkwell, Cru, CellarLog…) | 3D cellars, AI label scanning, drinking-window alerts. | Mostly freemium |

### Features Cellarbook copies, and how

| Seen in | Feature | In Cellarbook |
|---|---|---|
| Vivino, CellarTracker, newer AI apps | **Add by photographing the label** | **Add → Take photo.** Two readers. **Claude vision** (with your own API key) identifies producer, cuvée, vintage, grapes and region, and also suggests a producer- and vintage-specific drinking window and a typical value. **On-device OCR** (free, no key; reads English, French, Italian, Spanish, German and Portuguese labels) reads the text and matches vintage, grape, appellation, region, country and bottle size against built-in vocabularies. You always review the details before saving. |
| All | **Inventory**: quantity, size, location / bin, price, value, score, notes | **Cellar** view: search, filter by type, readiness and location, six sort orders, +/− bottle buttons, and a "show finished" option. |
| CellarTracker, InVintory | **Drinking windows**, estimated or set by you | Every wine gets an estimate from about 145 style rules (Barolo, classified Bordeaux, Mosel Spätlese, Vouvray, NV Champagne…), adjusted for price tier and large formats. Type your own window or accept Claude's to override it. The detail view draws the window on a timeline with *peak* and *now* markers. |
| CellarTracker (drink-up reminders), InVintory (entering prime) | **When to drink** | **Dashboard → Drink plan.** Each wine's remaining bottles are spread across what's left of its window. For example, 12 bottles with three years left works out to about one a quarter. The result is grouped into **Past window**, **This quarter**, **Next quarter**, **Following 6 months** and **Later**, with "open one" buttons. |
| CellarTracker | **Readiness status** | Badges for *Hold*, *Nearly ready*, *Ready*, *At peak*, *Drink soon* and *Past window*. Each has an icon and a label, so the status isn't shown by colour alone. |
| All | **Take bottles out**, with tasting notes | **Open** on any bottle logs *drank, gifted, sold* or *spoiled*, with date, 1–5 stars, occasion and notes. An Undo toast appears, and every history entry can be returned to the cellar. |
| InVintory | **Analytics** | KPI tiles (bottles, estimated value, ready-to-drink share, opened this year with average rating). A *cellar mix* chart by type. A *when windows close* chart by year. *Bottles opened* over the last 12 months. Every chart has a table view. |
| VinoCell | **Food pairing** | **What to open tonight.** Pick a dish (steak, fish, pasta, spicy, cheese…) and it suggests ready bottles that match, the most urgent first. |
| InVintory (VinLocate), VinoCell | **Cellar map**: where each bottle is | **Cellar → Map.** Draw your racks, fridges, shelves and boxes as grids. New bottles are placed automatically (next to bottles of the same wine, or in a unit named like their location), opening one frees its slot, and Undo puts it back. **Find in map** on any wine highlights its bottles. "Create units from my locations" turns the locations you've typed into units in one step. Every slot is a labelled button, with arrow-key navigation. |
| CellarTracker, InVintory | **Reminders** | **Drink plan → Add to calendar** downloads an `.ics` file of the plan for your phone's calendar: one reminder a quarter listing what to open, or one per bottle (Settings → Display). Apple Calendar and Outlook update reminders you imported before; Google Calendar's import adds them again. |
| InVintory | **Value over time** | **Dashboard → Value over time.** Your cellar's value and what you paid, by month, for the last 24 months. Earlier months are estimated from purchase dates and your history; from now on a snapshot is recorded each month. Has a table view. |
| InVintory, VinoCell | **Import / export** | CSV import understands CellarTracker-style columns (`BeginConsume`, `EndConsume`, vintage `1001` = NV, and so on), Vivino and InVintory exports, and plain spreadsheets. Also CSV export and full JSON backup and restore. |
| Native apps | **Mobile, offline** | A responsive layout with a bottom tab bar on phones, camera capture, and an installable PWA that works offline. Light and dark themes. |

Not included yet: shared or multi-user cellars, a 3D rack view (the map is a flat grid), moving a single bottle to a chosen slot, a community tasting-note database, barcode lookup, and push notifications. The dashboard and calendar reminders cover what notifications would.

## Label reading with Claude

Under **Settings → Label reading**, paste an Anthropic API key. Signing in at console.anthropic.com is the usual way to create one. The key is stored only in this browser and is sent only to `api.anthropic.com` when you scan a label.

Each scan is one request to `claude-opus-5-5` (you can change the model in Settings). It uses the official `@anthropic-ai/sdk`, loaded from esm.sh, with:

- the photo, downscaled to 1280 px JPEG, as an image block;
- structured output (`betaJSONSchemaOutputFormat`), so the reply is always valid JSON for the form;
- `effort: "low"`, since reading a label is a simple task;
- server-side refusal fallbacks (`fallbacks: "default"`).

A scan costs roughly a cent. If Claude can't be used (key rejected, no credit, rate limit, overloaded, network or server error, timeout), the app falls back to on-device reading and says why.

Calling the API from a browser exposes the key to anyone with access to that browser. That's fine for a personal app on your own device, but don't deploy it with a shared key.

## Drinking windows

Every wine shows where its window comes from, as a small outlined label next to the timeline (and “(est.)” in the cellar list for estimates):

| Label | Where it comes from | How accurate |
|---|---|---|
| **Your window** | Years you typed (also any older record with a stored window). | As good as your source. |
| **Imported from CellarTracker** / **Vivino** / **Imported** | `BeginConsume`/`EndConsume` or a drinking-window column in a CSV, or a backup. | Usually a critic's or the community's window for that exact wine and vintage, so generally good. |
| **Published sources (n)** | A web lookup (below): windows published by critics, the winery, merchants and community sites, with links. | Best available for that wine and vintage when the sources agree; the lookup shows its confidence and every source it used. |
| **Claude's estimate** | Claude's suggestion while reading a label. | A reasoned guess from the producer, region and vintage, without looking anything up. Treat it as rough. |
| **Estimated from style** | No stored window: about 145 style rules (Barolo, classified Bordeaux, Mosel Spätlese…), adjusted for price, bottle size and vintage quality. | Right in broad strokes for typical bottles; can be years out for a particular producer. |

**Vintage quality.** For 14 regions whose wines age (red and sweet Bordeaux, red and white Burgundy, Northern and Southern Rhône, Champagne, Piedmont, Tuscany, Rioja/Ribera, Napa Cabernet, German Riesling, declared Port years, South Australia) a built-in table rates each harvest since 1990 from 1 (poor) to 5 (great). It is our own coarse summary of broad consensus, not taken from any publication's vintage chart, and years without a clear consensus are left out. It only adjusts style-rule estimates: great years open a little later and last about 25% longer; weak and poor years are ready about 30% sooner and fade sooner. The estimate's note says so, e.g. “adjusted for a strong 2016 Bordeaux vintage”.

**Looking up a published window.** In a wine's detail sheet or the edit form, **Look up published window** asks Claude (with your API key) to search the web for published drinking windows for that wine. Pressing it is your consent to send the wine's producer, name, vintage, appellation, region, country, grapes, type and bottle size to Anthropic; notes, prices, locations and photos are never sent. Claude runs up to 5 web searches and reports a window, a confidence and its sources. The app keeps a source only if its link actually came back from the search (so an invented link is dropped), keeps the years within a plausible range for the vintage, and never invents a window: if nothing reliable turns up, it says so. Nothing changes until you choose **Use this window** (or **Replace your window with this**, when the current window is yours) or **Keep current**; you can cancel while it runs. The sources are saved with the window and listed, with the date checked, in the detail sheet.

A lookup costs about $0.14–$0.49: $10 per 1,000 web searches plus tokens (search results count as input tokens, at $4 per million on `claude-opus-5-5`). The panel shows what each lookup actually cost. **Settings → Label reading → After scanning a label, look up published windows** (off by default) runs a lookup automatically after Claude reads a label; you still choose whether to use the window.

## Security and your data

- **Everything is escaped.** Wine names, notes, history entries and anything imported or read from a label are inserted into the page as text, never as HTML. Label photos are shown only if they are plain base64 JPEG/PNG/WebP/GIF data URLs.
- **Imports are validated.** A JSON backup or CSV file is checked field by field (`js/sanitize.js`): types, number ranges, text length, dates, ids and photos. Records that can't be read are skipped and counted.
- **Restoring is all-or-nothing.** A backup replaces the cellar in a single database transaction. If anything fails, your current data is left exactly as it was (storage units and value history, which are saved alongside, are put back). Opening a bottle, undoing it and deleting a wine also update the bottle count and history together.
- **Backups are complete.** A JSON backup holds your wines, history, storage units, each bottle's slot and the monthly value history. Slots are checked against the units on restore, so none points at a missing unit or is claimed twice.
- **Several tabs.** Each change is announced to the app's other open tabs, which reload. Changes re-read the stored wine first, so an out-of-date tab can't overwrite a newer change.
- **Storage.** After your first save the app asks the browser to keep its data persistent. **Settings → Your data** shows how much space it uses. If storage is full, you get a clear message and nothing is half-saved.
- **Content-Security-Policy.** `index.html` allows scripts only from this site, jsDelivr (the OCR engine and its language data) and esm.sh (the Anthropic SDK), and network requests only to this site, jsDelivr and `api.anthropic.com`.
- **Exports.** CSV exports guard against spreadsheet formula injection. Your cellar, your history (History → Export CSV) and a full JSON backup can each be exported.

## Files

```
wine-cellar/
  index.html            app shell (5 views + dialogs)
  css/styles.css        theme, light/dark, layout
  css/features.css      List/Map toggle, calendar button, value chart
  css/racks.css         storage map and unit editor
  js/app.js             UI, routing, dashboard, cellar, history, settings
  js/windows.js         drinking-window estimates, readiness, quarterly drink plan (pure, tested)
  js/label.js           photo resize, on-device OCR, Claude vision, label-text parser
  js/lookup.js          published drinking windows: Claude + web search, source checking, cost (pure, tested)
  js/charts.js          dependency-free SVG charts (bar, line, proportion) with tooltips + table views
  js/racks.js           storage map: units, slots, auto-placement, grid renderer, editor (pure helpers tested)
  js/ics.js             drink plan → iCalendar reminders (pure, tested)
  js/valuehistory.js    cellar value by month, snapshots, stats (pure, tested)
  js/csv.js             CSV import/export (CellarTracker/Vivino/InVintory column aliases, encodings)
  js/sanitize.js        validation for backups, CSV rows and label output (uses racks.js, valuehistory.js)
  js/db.js              IndexedDB storage (atomic multi-store writes, persistence, usage)
  js/sample.js          sample cellar for trying the app
  sw.js, manifest.webmanifest, icons/   offline + install
  tests/                unit tests (node --test):
    windows.test.mjs, windows-tz.test.mjs   drinking windows, readiness, drink plan, time zones
    label.test.mjs                          label-text parser, Claude request and error handling
    lookup.test.mjs, vintage.test.mjs       web lookup (mocked client), vintage quality, window provenance
    csv.test.mjs                            CSV import/export
    data-sanitize.test.mjs, data-db.test.mjs   validation and storage
    data-integration.test.mjs               backups with units, slots and value history; quantity cap
    racks.test.mjs, ics.test.mjs, valuehistory.test.mjs   storage map, calendar export, value history
    e2e/                                    browser end-to-end suite (run.sh; Playwright)
    logic.test.mjs                          windows and label parsing basics
```

## Research sources

- InVintory, [best wine apps compared](https://invintory.com/blog/best-wine-apps-top-tools-for-collectors-compared/) (vendor-written; prices checked Oct 2026)
- [InVintory on the App Store](https://apps.apple.com/us/app/id1434754695), [InVintory pricing](https://www.invintory.com/pricing), [InVintory 3D app review](https://wifihifi.com/invintory-app-wine-cellar-fridge-organize/)
- [CellarTracker on the App Store](https://apps.apple.com/us/app/cellartracker-1-wine-tracker/id6446102275)
- [VinoCell on the App Store](https://apps.apple.com/us/app/vinocell-wine-cellar-manager/id521577043)
- [Top wine cellar management software of 2026](https://gitnux.org/best/wine-cellar-management-software/), [BinWise: wine cellar apps](https://home.binwise.com/blog/wine-cellar-apps)
