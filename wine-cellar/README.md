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
| Vivino, CellarTracker, newer AI apps | **Add by photographing the label** | **Add → Take photo.** Two readers. **Claude vision** (with your own API key) identifies producer, cuvée, vintage, grapes and region, and also suggests a producer- and vintage-specific drinking window and a typical value. **On-device OCR** (free, no key) reads the text and matches vintage, grape, appellation, region, country and bottle size against built-in vocabularies. You always review the details before saving. |
| All | **Inventory**: quantity, size, location / bin, price, value, score, notes | **Cellar** view: search, filter by type, readiness and location, six sort orders, +/− bottle buttons, and a "show finished" option. |
| CellarTracker, InVintory | **Drinking windows**, estimated or set by you | Every wine gets an estimate from about 60 style rules (Barolo, classified Bordeaux, Mosel Spätlese, Vouvray, NV Champagne…), adjusted for price tier and large formats. Type your own window or accept Claude's to override it. The detail view draws the window on a timeline with *peak* and *now* markers. |
| CellarTracker (drink-up reminders), InVintory (entering prime) | **When to drink** | **Dashboard → Drink plan.** Each wine's remaining bottles are spread across what's left of its window. For example, 12 bottles with three years left works out to about one a quarter. The result is grouped into **Past window**, **This quarter**, **Next quarter**, **Following 6 months** and **Later**, with "open one" buttons. |
| CellarTracker | **Readiness status** | Badges for *Hold*, *Nearly ready*, *Ready*, *At peak*, *Drink soon* and *Past window*. Each has an icon and a label, so the status isn't shown by colour alone. |
| All | **Take bottles out**, with tasting notes | **Open** on any bottle logs *drank, gifted, sold* or *spoiled*, with date, 1–5 stars, occasion and notes. An Undo toast appears, and every history entry can be returned to the cellar. |
| InVintory | **Analytics** | KPI tiles (bottles, estimated value, ready-to-drink share, opened this year with average rating). A *cellar mix* chart by type. A *when windows close* chart by year. *Bottles opened* over the last 12 months. Every chart has a table view. |
| VinoCell | **Food pairing** | **What to open tonight.** Pick a dish (steak, fish, pasta, spicy, cheese…) and it suggests ready bottles that match, the most urgent first. |
| InVintory, VinoCell | **Import / export** | CSV import understands CellarTracker-style columns (`BeginConsume`, `EndConsume`, vintage `1001` = NV, and so on), Vivino and InVintory exports, and plain spreadsheets. Also CSV export and full JSON backup and restore. |
| Native apps | **Mobile, offline** | A responsive layout with a bottom tab bar on phones, camera capture, and an installable PWA that works offline. Light and dark themes. |

Not included yet: shared or multi-user cellars, a 3D rack map, a community tasting-note database, barcode lookup, and push notifications. The dashboard covers what notifications would.

## Label reading with Claude

Under **Settings → Label reading**, paste an Anthropic API key. Signing in at console.anthropic.com is the usual way to create one. The key is stored only in this browser and is sent only to `api.anthropic.com` when you scan a label.

Each scan is one request to `claude-opus-5-5` (you can change the model in Settings). It uses the official `@anthropic-ai/sdk`, loaded from esm.sh, with:

- the photo, downscaled to 1280 px JPEG, as an image block;
- structured output (`betaJSONSchemaOutputFormat`), so the reply is always valid JSON for the form;
- `effort: "low"`, since reading a label is a simple task;
- server-side refusal fallbacks (`fallbacks: "default"`).

A scan costs roughly a cent.

Calling the API from a browser exposes the key to anyone with access to that browser. That's fine for a personal app on your own device, but don't deploy it with a shared key.

## Files

```
wine-cellar/
  index.html            app shell (5 views + dialogs)
  css/styles.css        theme, light/dark, layout
  js/app.js             UI, routing, dashboard, cellar, history, settings
  js/windows.js         drinking-window estimates, readiness, quarterly drink plan (pure, tested)
  js/label.js           photo resize, on-device OCR, Claude vision, label-text parser
  js/charts.js          dependency-free SVG charts with tooltips + table views
  js/csv.js             CSV import/export (CellarTracker/Vivino/InVintory column aliases)
  js/db.js              IndexedDB storage
  js/sample.js          sample cellar for trying the app
  sw.js, manifest.webmanifest, icons/   offline + install
  tests/logic.test.mjs  unit tests (node --test)
```

## Research sources

- InVintory, [best wine apps compared](https://invintory.com/blog/best-wine-apps-top-tools-for-collectors-compared/) (vendor-written; prices checked Oct 2026)
- [InVintory on the App Store](https://apps.apple.com/us/app/id1434754695), [InVintory pricing](https://www.invintory.com/pricing), [InVintory 3D app review](https://wifihifi.com/invintory-app-wine-cellar-fridge-organize/)
- [CellarTracker on the App Store](https://apps.apple.com/us/app/cellartracker-1-wine-tracker/id6446102275)
- [VinoCell on the App Store](https://apps.apple.com/us/app/vinocell-wine-cellar-manager/id521577043)
- [Top wine cellar management software of 2026](https://gitnux.org/best/wine-cellar-management-software/), [BinWise: wine cellar apps](https://home.binwise.com/blog/wine-cellar-apps)
