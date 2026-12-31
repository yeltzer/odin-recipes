# Cellarbook: wine cellar tracker

Cellarbook is a small, installable web app for tracking a home wine cellar. You add a bottle by photographing its label, log each bottle you open, and see a dashboard of what to drink this quarter, next quarter and later.

There's no server, no account and no analytics. Your data stays in your browser (IndexedDB) and you can export it to CSV or JSON at any time. See [Privacy](#privacy-security-and-your-data) and the in-app [privacy policy](privacy.html).

## Running it

It's a static site with ES modules, so it has to be served over HTTP. Opening `index.html` from disk won't work.

```bash
cd wine-cellar
python3 -m http.server 8000
# open http://localhost:8000
```

To use it on your phone (camera, home-screen install, offline), host the folder on any static host over HTTPS. Turning on GitHub Pages for this repository and opening `/wine-cellar/` is enough. Once installed it works offline. Only label reading with Claude needs a connection (and on-device reading, once, to download its language data).

Tests (Node 18+): `node --test wine-cellar/tests/*.test.mjs`

The Claude request is unit-tested against a stand-in SDK. To also run it against the real `@anthropic-ai/sdk` (still offline, with a canned fetch), install the SDK anywhere and point the test at it: `ANTHROPIC_SDK_DIR=/path/to/node_modules/@anthropic-ai/sdk node --test wine-cellar/tests/label.test.mjs`.

## Research: what existing apps do

I looked at the main cellar apps in October 2026 to decide what to build. Cellarbook is independent and is not affiliated with, endorsed by or connected to any of these apps or their owners; their names are trademarks of their respective owners and appear here only to describe the market. Prices change; the ones below were checked in October 2026 and are for orientation only.

| App | Strengths | Pricing (approx., Oct 2026) |
|---|---|---|
| **CellarTracker** | The largest community database and tasting notes. Label-photo search. Drinking-window guidance, with reminders when a wine is in its window or needs drinking up. Sort by "end drink date" to find bottles left too long. Wine-list reports. | Free; optional subscription $40–$500/yr by cellar size |
| **InVintory** | "VinLocate" 3D racks and fridges to find a bottle. Drink windows on every bottle, which users can adjust. Notification when a wine enters its prime. Charts of colours, vintages, prices and consumption. Import from CellarTracker, Vivino or spreadsheets. | Free tier; premium about $125–150/yr |
| **Vivino** | The best label scanning and discovery. The cellar feature is simpler, best for under ~75 bottles. | Free; premium about $120/yr |
| **VinoCell** | Graphical cellar map, location tracking, maturity and "apogée" (peak) tracking. Filters for bottles that are ready. Pairing tools, CSV/Excel import and export, device sync. | One-time purchase, about $10 |
| **OENI** and newer apps (Corkwell, Cru, CellarLog…) | 3D cellars, AI label scanning, drinking-window alerts. | Mostly freemium |

### Features in other apps, and how Cellarbook approaches them

The ideas below are common across the category. Cellarbook's code, text, data and design are its own.

| Seen in | Feature | In Cellarbook |
|---|---|---|
| Vivino, CellarTracker, newer AI apps | **Add by photographing the label** | **Add → Take photo.** Two readers. **Claude vision** (with your own API key) identifies producer, cuvée, vintage, grapes and region, and also suggests a producer- and vintage-specific drinking window and a typical value. **On-device OCR** (free, no key) uses PaddleOCR's PP-OCRv6 models, which read ordinary type, script and Fraktur lettering, accents included. The words are looked up in the reference table: a clear match fills in the wine, otherwise a short list of likely wines is offered, and vintage, grape, appellation, region, country and bottle size are matched against built-in vocabularies. If no wine matches and the text doesn't read like real words, the producer and name stay blank and the raw text is shown separately as "Text we read". If the device can't run PaddleOCR, Tesseract (six languages) takes over. **Find wine in the reference table** (type-ahead over producer and wine) is always there as the fallback. You always review the details before saving. |
| All | **Inventory**: quantity, size, location / bin, price, value, score, notes | **Cellar** view: search, filter by type, readiness and location, six sort orders, +/− bottle buttons, and a "show finished" option. |
| CellarTracker, InVintory | **Drinking windows**, estimated or set by you | Every wine gets an estimate from about 145 style rules (Barolo, classified Bordeaux, Mosel Spätlese, Vouvray, NV Champagne…), adjusted for price tier and large formats. Type your own window or accept Claude's to override it. The detail view draws the window on a timeline with *peak* and *now* markers. |
| CellarTracker (drink-up reminders), InVintory (entering prime) | **When to drink** | **Dashboard → Drink plan.** Each wine's remaining bottles are spread across what's left of its window. For example, 12 bottles with three years left works out to about one a quarter. The result is grouped into **Past window**, **This quarter**, **Next quarter**, **Within a year** and **Later**, with "open one" buttons. Windows are guidance, not a guarantee: storage and bottles vary. |
| CellarTracker | **Readiness status** | Badges for *Hold*, *Nearly ready*, *Ready*, *At peak*, *Drink soon* and *Past window*. Each has an icon and a label, so the status isn't shown by colour alone. |
| All | **Take bottles out**, with tasting notes | **Drank it** logs one bottle, drunk today, in one tap, with **Undo** and **Add details**. If the wine is in several places on the storage map, it asks which one came out. **−** opens the full sheet for *drank, gifted, sold* or *spoiled*, several bottles, another date, 1–5 stars, occasion, notes and what a sale brought in. In **History**, every entry can be edited (changing the number of bottles moves them in or out of the cellar) or returned to the cellar. Some hours after a bottle, or on the next visit, the dashboard asks **How was it?** once. |
| InVintory | **Analytics** | KPI tiles (bottles, estimated value, ready-to-drink share, opened this year with average rating). A *cellar mix* chart by type. A *when windows close* chart by year. *Bottles opened* over the last 12 months. Every chart has a table view. |
| VinoCell | **Food pairing** | **Pick a bottle for tonight.** Pick a dish (steak, fish, pasta, spicy, cheese…) and, if you like, how many people. It suggests one bottle, with where it is, why, and how to serve it; "Not this one" moves on and other ideas are one tap away. Bottles past their window come last. If nothing ready suits the dish, it shows the closest bottle that isn't ready yet, says what the drawback is, and lets you keep it; if nothing suits at all, it says what kind of wine would. Pairings are general guidance. |
| All | **Quick add** | **Add.** Wine, year, bottles, type and place; everything else is under "More details". "Save and add next" keeps the place and purchase date for the next bottle. As you type, wines from your own cellar are suggested; choosing a wine replaces the name and details you had typed, and "Not this wine" brings them back. |
| CellarTracker | **Search** | **Cellar** and **History.** Any words in any order, without accents: producer, year, grape, place, bin, size ("magnum"), notes, guests and occasions. Shows how many bottles were found and what they are worth. |
| InVintory (VinLocate), VinoCell | **Cellar map**: where each bottle is | **Cellar → Map.** Draw your racks, fridges, shelves and boxes as grids. New bottles are placed automatically (next to bottles of the same wine, or in the unit their location names), opening one frees its slot, and Undo puts it back. Changing a wine's location moves its bottles to the unit it names, or takes them off the map if it names none. Renaming a unit renames it in those locations, and a bottle whose location names a unit is never placed in a different one automatically. **Find in map** on any wine highlights its bottles. "Create units from my locations" turns the locations you've typed into units in one step. Every slot is a labelled button, with arrow-key navigation. |
| CellarTracker, InVintory | **Reminders** | **Drink plan → Add to calendar** downloads an `.ics` file of the plan for your phone's calendar: one reminder a quarter listing what to open, or one per bottle (Settings → Display). Apple Calendar and Outlook update reminders you imported before; Google Calendar's import adds them again. |
| InVintory | **Value over time** | **Dashboard → Value over time.** Your cellar's value and what you paid, by month, for the last 24 months. Earlier months are estimated from purchase dates and your history; from now on a snapshot is recorded each month. Has a table view. |
| CellarTracker, InVintory | **Market prices that stay current** | After a scan, and about weekly while the app is open, the app asks 41 US wine shops, and 25 more when none of those has the wine, along with those of 111 others known to carry its producer (`js/carriers.js`), (all on Shopify, through its public Storefront API: free, no key) for that exact wine, vintage and size, and uses the middle price. Over 60 wineries with stores of the same kind (Duckhorn, Beringer, Turley, Nickel & Nickel and others) are asked too, each about its own wines only. If no shop has that vintage, the price is estimated from the same wine's vintages within three years or, under $250, within six; then, under $100, from listings that name no vintage; then, as a rough guide and labelled so, within nine years (under $250) or fourteen (under $100). If you allow it, wines no US shop has are looked up at shops abroad (43 in 15 countries, of which each wine is asked about at 10 to 32, chosen by where it is from, plus those of 414 others in 47 countries known to carry its producer), converted to dollars and labelled (typically about 27% from the US price), then at the winery itself if it is one of 182 abroad with an open store. It says so when it is (in our checks, typically 11 to 18% off within six years, and 22 to 23% off beyond). The range, date and links are shown. These are asking prices before tax and shipping, not appraisals, and many wines, older or obscure ones above all, aren't listed. A price you typed is never overwritten. Off until you allow it. For about 1,600 wines no known shop lists, the wine's page shows a rough range instead, boxed and headed “Estimate, not a price” (`js/estimates.js`, worked out offline from the producer's other wines and similar ones; tested on wines with known prices, the real price fell inside the range about 4 times in 5). It appears only in US dollars, for an ordinary bottle no more than ten years old with no price of any kind, found, typed or paid, and only after a full check, shops abroad included, found no listing. It is never saved as a price or counted in any total. |
| None | **Automatic backup** | **Settings → Automatic backup.** Connect a private GitHub repository of your own with a fine-grained access key limited to it. Every change is then saved there a few seconds later, or when you're next online, with older versions kept. On a new phone, enter the key and choose Restore. It is a backup, not live sync between devices. |
| All | **Do I have this?** | **Add → Do I have this?**, for standing in a shop. Read a label or type a name and see how many you own, where, whether they are ready, other years and sizes, and wines you've finished with your last rating and note. It says so when only the year or only the producer matches, and changes nothing. Labels are read on the device unless Claude is your label reader and you have already allowed it. |
| All | **Price history** | The wine page keeps each price found or typed (`js/pricehistory.js`): up to 24 a wine, with dates, source and what it was a price of. A rise or fall is stated only between prices of the same kind. Rough ranges and estimates are never included. |
| All | **Take out by photo** | **Cellar → Scan to take out.** The label is read, matched to the wines in your cellar, and the usual "Open a bottle" sheet opens to confirm. If it isn't clear which wine it is, you choose from a short list. |
| InVintory, VinoCell | **Import / export** | CSV import understands CellarTracker-style columns (`BeginConsume`, `EndConsume`, vintage `1001` = NV, and so on), Vivino and InVintory exports, and plain spreadsheets. Imported wines are matched to the reference table for a drinking window, and blank grape and place are filled in; what the file says is kept. Also CSV export and full JSON backup and restore, with a monthly dashboard reminder to save a copy if automatic backup is off. |
| Native apps | **Mobile, offline** | A responsive layout with a bottom tab bar on phones, camera capture, and an installable PWA that works offline. Light and dark themes. |

Not included yet: shared or multi-user cellars, a 3D rack view (the map is a flat grid), moving a single bottle to a chosen slot, a community tasting-note database, barcode lookup, and push notifications. The dashboard and calendar reminders cover what notifications would.

## Label reading with Claude

Under **Settings → Label reading**, paste an Anthropic API key. Signing in at console.anthropic.com is the usual way to create one. The key is stored in this browser on this device (or, with **Keep the key → Only until I close this tab**, in the tab's session storage, never in the database) and is sent only to `api.anthropic.com` when you scan a label or look up a window.

**Saving a key is not consent to send photos.** The first time a photo would go to Anthropic (reader "Claude", or "Auto" with a key), the app explains what is sent, to whom, and what it costs, and offers **Send to Anthropic** (remembered), **Read on this device instead** (this photo only) or **Cancel** (nothing is read; the photo stays attached). **Stop sending photos to Anthropic** in Settings withdraws the choice, and **Remove key** deletes the key and the choice. Web lookups don't use this prompt: pressing **Look up published window**, or turning on look-up-after-scanning, is the consent for those (see below).

Claude's value is a typical US retail price in US dollars. It fills the value field only when the currency setting is US dollars (`$`, `US$` or `USD`). With any other currency the field is left empty and the figure is shown next to it, labelled as US dollars, so a dollar amount is never displayed under another currency's symbol. Values are estimates, not appraisals. Without Claude, a wine matched to the reference table shows the typical US price range of its tier (everyday, premium, fine or icon); this is a broad band, not a live price, and is saved only if you choose to use it.

Each scan is one request to `claude-opus-5-5` (you can change the model in Settings). It uses the official `@anthropic-ai/sdk` 1.23.0, vendored in `vendor/` (see [Third-party code and licences](#third-party-code-and-licences)), with:

- the photo, downscaled to 1280 px JPEG, as an image block;
- structured output (`betaJSONSchemaOutputFormat`), so the reply is always valid JSON for the form;
- `effort: "low"`, since reading a label is a simple task;
- server-side refusal fallbacks (`fallbacks: "default"`).

A scan usually costs a few cents with the default model, billed by Anthropic to your account; other models can cost more. If Claude can't be used (key rejected, no credit, rate limit, overloaded, network or server error, timeout), the app falls back to on-device reading and says why.

Calling the API from a browser exposes the key to anyone with access to that browser. That's fine for a personal app on your own device, but don't deploy it with a shared key. Use a key made only for this app, with a monthly spend limit, and revoke it if the device is lost.

## Drinking windows

Every wine shows where its window comes from, as a small outlined label next to the timeline (and “(est.)” in the cellar list for estimates):

| Label | Where it comes from | How accurate |
|---|---|---|
| **Your window** | Years you typed (also any older record with a stored window). | As good as your source. |
| **Imported from CellarTracker** / **Vivino** / **Imported** | `BeginConsume`/`EndConsume` or a drinking-window column in a CSV, or a backup. | Usually a critic's or the community's window for that exact wine and vintage, so generally good. |
| **Published sources (n)** | A web lookup (below): windows published by critics, the winery, merchants and community sites, with links. | Best available for that wine and vintage when the sources agree; the lookup shows its confidence and every source it used. |
| **Cellarbook reference** | The wine matched an entry in Cellarbook's built-in reference table (below): that wine's typical window, adjusted for the vintage. | Good for well-known wines (high confidence); medium and low entries are educated guesses, and low ones are marked as rough. |
| **Claude's estimate** | Claude's suggestion while reading a label. | A reasoned guess from the producer, region and vintage, without looking anything up. Treat it as rough. |
| **Estimated from style** | No stored window: about 145 style rules (Barolo, classified Bordeaux, Mosel Spätlese…), adjusted for price, bottle size and vintage quality. | Right in broad strokes for typical bottles; can be years out for a particular producer. |

**Vintage quality.** For 14 regions whose wines age (red and sweet Bordeaux, red and white Burgundy, Northern and Southern Rhône, Champagne, Piedmont, Tuscany, Rioja/Ribera, Napa Cabernet, German Riesling, declared Port years, South Australia) a built-in table rates each harvest since 1990 from 1 (poor) to 5 (great). It is our own coarse summary of broad consensus, not taken from any publication's vintage chart, and years without a clear consensus are left out. It only adjusts style-rule estimates: great years open a little later and last about 25% longer; weak and poor years are ready about 30% sooner and fade sooner. The estimate's note says so, e.g. “adjusted for a strong 2016 Bordeaux vintage”.

**Which window wins.** When a wine has more than one, the app uses, in order: your window > an imported window > published sources > a high-confidence reference entry > Claude's estimate > a medium- or low-confidence reference entry > the style rules. A curated, well-documented reference entry is more reliable than Claude's from-memory guess from a label; a less certain one is not. A reference match never replaces your, imported or published windows: it is kept alongside them.

**Rough years ease in and out.** Years you typed, imported or got from published sources start and end on 1 January. Estimated and reference years are approximate, so nothing changes overnight at New Year: such a window opens at the start of April of its first year and is only "past" from July after its last, with "give or take some months" wording around both ends. The years shown don't change. Status, plan, calendar and tonight's pick all use the same rule (`isPastWindow` and `windowEdge` in `js/windows.js`).

**The reference table.** `data/winedb/winedb.json` lists thousands of specific wines (producer and cuvée, from Bordeaux classed growths to supermarket brands) with a typical drinking window in years after the vintage. It was written independently, from general wine knowledge; it is not copied from CellarTracker, Vivino, critics' publications or any other database. Each entry has a confidence level: **high** (well-documented, widely known), **medium**, or **low** (an educated guess, shown as rough). Where vintage variation matters the entry names its vintage-quality region, and the same adjustment as for the style rules is applied (so a reference window says, for example, “Adjusted for a strong 2010 South Australian vintage”); large formats last longer. See `data/winedb/README.md` for the format and how matching works.

- **Matching.** After a label scan (on-device or Claude) and while you type the producer, wine name or vintage (after a short pause), the app loads the table (once, in the background; then it's cached for offline use) and looks the wine up. A confident match shows a small “Matched: Penfolds Bin 389 Cabernet Shiraz” chip with the window, and fills type, grapes, appellation, region and country only where they are blank; **Not this wine** undoes it. When only the producer is clear (“Penfolds”), a short list of its wines (up to 8, plus **None of these**) appears under the name. No match: nothing changes and the style rules apply.
- **What is stored.** The entry's id and confidence, plus the window worked out when it matched, so the cellar list never needs the table. The window isn't copied into your drinking-window fields, so it doesn't turn into “your window”, and it follows the vintage if you change it.
- **Existing wines.** **Match to reference** in a wine's sheet, or **Settings → Reference table → Match my cellar to the reference table** for every wine without a window of its own (and wines with only Claude's estimate, which a high-confidence entry outranks). It shows how many matched and how many need a pick, and nothing is saved until you review the list and choose **Apply**.

**Looking up a published window.** In a wine's detail sheet or the edit form, **Look up published window** asks Claude (with your API key) to search the web for published drinking windows for that wine. Pressing it is your consent to send the wine's producer, name, vintage, appellation, region, country, grapes, type and bottle size to Anthropic; notes, prices, locations and photos are never sent. Claude runs up to 5 web searches and reports a window, a confidence and its sources. The app keeps a source only if its link actually came back from the search (so an invented link is dropped), keeps the years within a plausible range for the vintage, and never invents a window: if nothing reliable turns up, it says so. Nothing changes until you choose **Use this window** (or **Replace your window with this**, when the current window is yours) or **Keep current**; you can cancel while it runs. The sources are saved with the window and listed, with the date checked, in the detail sheet.

A lookup costs about $0.14–$0.49: $10 per 1,000 web searches plus tokens (search results count as input tokens, at $4 per million on `claude-opus-5-5`). The panel shows what each lookup actually cost. **Settings → Label reading → After scanning a label, look up published windows** (off by default) runs a lookup automatically after Claude reads a label; you still choose whether to use the window.

## Privacy, security and your data

The privacy policy is [`privacy.html`](privacy.html). It works offline and is precached by the service worker. Its contact and controller details are placeholders (marked in red dashed boxes) that the owner must fill in before publishing.

- **Nothing leaves the device unless you use Claude, shop prices or automatic backup.** Opening the app contacts only the site that hosts it: fonts, scripts and styles are all served from this folder, and there are no analytics, ads or cookies. A label photo goes to Anthropic only when Claude reads it (reader set to "Claude", or "Auto" with a key). The photo is downscaled to 1280 px and re-encoded, which drops its EXIF/GPS metadata. A drinking-window lookup sends only the details that identify the wine. Automatic backup, if you set it up, sends your cellar to your own GitHub repository. Market prices, once allowed, send wine names and vintages to the shops listed in Settings. The Claude features use the user's own key and Anthropic account.
- **On-device OCR** runs locally, in a Web Worker. Its first use downloads ~16 MB of models from jsDelivr (data, not code; pinned version, SHA-256 checked before every use) and the engine from this site (~3 MB compressed, 10.6 MB unpacked). The models are kept in the `cellarbook-ocr-models-1` cache and the engine in the vendor cache, so later scans work offline. Only if that reader can't be downloaded, started or run does the app fetch Tesseract's language data (~10 MB compressed; ~17 MB unpacked), which tesseract.js keeps in IndexedDB. The two engines are never in memory together. Starting Tesseract fails only when the download stops making progress (90 s without progress, 270 s in all; 30 s once cached).
- **Erasing.** `eraseEverything()` in `js/db.js` removes every wine, history entry and setting (the API key included), the app's `cellarbook.*` local/session storage keys, tesseract.js's language cache (only its `*.traineddata` entries in idb-keyval's `keyval-store`, and the database itself if nothing else is in it), and every `cellarbook-*` cache except the app shell (the label reader's models included), so the app still opens offline. It never touches other apps' data on a shared origin. `db.clearCellar()` still erases only wines and history.
- **Shared origin.** Every GitHub Pages site under one `<user>.github.io` shares a single origin, so any of them can read this app's IndexedDB, including a saved API key. Hosting the app on its own origin (a custom domain, or a dedicated `<name>.github.io` user site) is safer.
- **Everything is escaped.** Wine names, notes, history entries and anything imported or read from a label are inserted into the page as text, never as HTML. Label photos are shown only if they are plain base64 JPEG/PNG/WebP/GIF data URLs.
- **Automatic backup is opt-in and guarded** (`js/backup.js`). It talks only to `api.github.com`, takes only fine-grained keys, and refuses a public repository. An empty cellar is never uploaded, and a backup changed by another device is never overwritten without asking. The keys (GitHub and Anthropic) are never in a backup. A restore goes through the same validation as a file.
- **Imports are validated.** A JSON backup or CSV file is checked field by field (`js/sanitize.js`): types, number ranges, text length, dates, ids and photos. Records that can't be read are skipped and counted.
- **Restoring is all-or-nothing.** A backup replaces the cellar in a single database transaction. If anything fails, your current data is left exactly as it was (storage units and value history, which are saved alongside, are put back). Opening a bottle, undoing it and deleting a wine also update the bottle count and history together.
- **Backups are complete.** A JSON backup holds your wines, history, storage units, each bottle's slot and the monthly value history. Slots are checked against the units on restore, so none points at a missing unit or is claimed twice.
- **Several tabs.** Each change is announced to the app's other open tabs, which reload. Changes re-read the stored wine first, so an out-of-date tab can't overwrite a newer change.
- **Storage.** After your first save the app asks the browser to keep its data persistent. **Settings → Your data** shows how much space it uses. If storage is full, you get a clear message and nothing is half-saved.
- **Content-Security-Policy.** `index.html` allows scripts, workers, fonts and styles only from this site (plus `'wasm-unsafe-eval'` for the OCR engine), and network requests only to this site, `api.anthropic.com` and `cdn.jsdelivr.net` (OCR models and language data). `privacy.html` allows nothing but this site.
- **Exports.** CSV exports guard against spreadsheet formula injection. Your cellar, your history (History → Export CSV) and a full JSON backup can each be exported.

## Third-party code and licences

All third-party code is vendored, pinned and served from this folder, so nothing executable is fetched from a CDN at run time. Licence texts sit next to each component, and [`vendor/THIRD_PARTY_NOTICES.txt`](vendor/THIRD_PARTY_NOTICES.txt) lists every component, what it bundles and its licence.

| Component | Files | Licence | Source |
|---|---|---|---|
| `@anthropic-ai/sdk` 1.23.0 | `vendor/anthropic-sdk-1.23.0/sdk.bundle.mjs`, `json-schema.bundle.mjs` | Apache-2.0 (earlier contributions MIT); bundles @opentelemetry/api (Apache-2.0), standardwebhooks, @stablelib/base64, buffer, esm.sh shims (MIT), qs-derived code, ieee754 (BSD-3), fast-sha256 (Unlicense) | esm.sh's self-contained `es2022/*.bundle.mjs` builds of the npm package |
| onnxruntime-web 1.18.0 | `vendor/onnxruntime-web-1.18.0/ort.wasm-core.min.js`, `ort-wasm-simd.wasm` | MIT (`ThirdPartyNotices.txt` alongside) | npm tarball, `dist/esm/` and `dist/` |
| PP-OCRv6 small models (16-bit ONNX) | downloaded at first OCR use from `cdn.jsdelivr.net/npm/@arcships/light-ocr-model-ppocrv6-small@0.3.4/…` | Apache-2.0 (`vendor/ppocrv6-models-LICENSE.txt`) | not bundled: data, ~16 MB; hashes in `js/paddle.js` |
| tesseract.js 5.1.1 | `vendor/tesseract.js-5.1.1/tesseract.min.js`, `worker.min.js` | Apache-2.0 | npm tarball, `dist/` |
| tesseract.js-core 5.1.1 | `vendor/tesseract.js-core-5.1.1/tesseract-core-lstm.wasm.js`, `tesseract-core-simd-lstm.wasm.js` | Apache-2.0; the WASM contains Tesseract, Leptonica, libjpeg, libpng, libtiff, zlib, giflib, libwebp and openlibm (notices in `licenses/`) | npm tarball |
| Archivo (variable, wght 400–800, wdth 62–100) | `fonts/archivo-*.woff2`, `css/fonts.css` | SIL OFL 1.1 (`fonts/OFL.txt`) | the files Google Fonts serves (archivo v25) |
| Tesseract language data (eng, fra, ita, spa, deu, por, `4.0.0_best_int`) | downloaded only if the fallback is needed, from `cdn.jsdelivr.net/npm/@tesseract.js-data/…` | Apache-2.0 (tessdata_best; `vendor/tessdata_best-LICENSE.txt`) | not bundled: it is data, not code, and ~10 MB compressed |

onnxruntime-web is held at 1.18.0 on purpose: it is the last release with a single-threaded WASM build. Later ones declare a shared memory of up to 4 GB, which iPhones may refuse, and are larger. The build needs WASM SIMD (Safari 16.4+); older browsers get Tesseract.

Only the LSTM cores of Tesseract are vendored, because the app always runs Tesseract in LSTM-only mode (`createWorker(langs, 1)`). tesseract.js picks the SIMD build when the device supports it. The OCR worker starts from its own file (`workerBlobURL: false`), so the CSP needs no `blob:` workers. The service worker keeps the vendored files in a `cellarbook-vendor-1` cache, filling it on first use. That cache outlives app-shell version bumps, so on-device reading keeps working offline after its first run.

SHA-256 of the vendored files, to check them against their sources:

```
92924589f5894bf5111624594fdcacba6c9f5a26bcf2d75744efc8e12fc70ea7  vendor/anthropic-sdk-1.23.0/sdk.bundle.mjs
e537585987e6ecefce308f700bb99c061eb4b39a6e628ac60b153ad20bdc1163  vendor/anthropic-sdk-1.23.0/json-schema.bundle.mjs
f3548206094b42c66f5b4e37f1c1e36e1e5cc29b659f34f0509eb61d6b5ee594  vendor/onnxruntime-web-1.18.0/ort.wasm-core.min.js
f533b5f21790563d7556c611c3835ac65848ee326da2689aac54ed7d9cc8c6a4  vendor/onnxruntime-web-1.18.0/ort-wasm-simd.wasm
a8e29918d098b2b06e1012bdaeffb4aec0445c5d5654709023e0bd1f442a80e8  vendor/tesseract.js-5.1.1/tesseract.min.js
aca1229639fc9907d86f96e825955a2b7c5716d17f3bc3acd71f9c7ab66181fc  vendor/tesseract.js-5.1.1/worker.min.js
8f04aa0cc81e7bde33f80e92fa01a7a665f0b4884d098acf5de9c7104a11dfaa  vendor/tesseract.js-core-5.1.1/tesseract-core-lstm.wasm.js
ce20eda9533cbed1e6c2b4276fbae1e0adc61b6754b5513084be601787b457cf  vendor/tesseract.js-core-5.1.1/tesseract-core-simd-lstm.wasm.js
e3a28eade21a900c7155a247757f4b2834c07bb7ef07ad7efa55cebaac1e8f5e  fonts/archivo-latin.woff2
5717f37059660ca5c899bad6c48ee22c3ac55cb3c484055241689d0f905a1a86  fonts/archivo-latin-ext.woff2
332e6f66de84927cdffc60894e4e186ced783f5cb4b3e88200f45b7c1d306810  fonts/archivo-vietnamese.woff2
```

To update a component, download the new release into a new versioned folder, add its licence files, change the path in `js/label.js` or `js/paddle-worker.js` and the `VENDOR` list in `sw.js`, and update this table and the notices file. The vendored SDK bundle is also exercised by `tests/label.test.mjs` with a canned `fetch`.

## Legal

- **Privacy policy:** [`privacy.html`](privacy.html). Fill in the developer name, contact email and (if required) address and representative before publishing.
- **Trademarks:** Claude and Anthropic are trademarks of Anthropic, PBC. Cellarbook is not affiliated with or endorsed by Anthropic. Other product names mentioned in this README are trademarks of their respective owners and are named only to describe compatibility (for example, CSV import formats).
- **Licences:** see [Third-party code and licences](#third-party-code-and-licences). The repository itself has no licence file yet; that, the app's name and store metadata are for the owner to decide.

## Files

```
wine-cellar/
  index.html            app shell (5 views + dialogs)
  privacy.html          privacy policy (offline, same design; js/legal.js applies the chosen theme)
  css/styles.css        theme, light/dark, layout
  css/fonts.css         @font-face rules for the self-hosted Archivo (fonts/, OFL 1.1)
  css/legal.css         layout for privacy.html
  css/features.css      List/Map toggle, calendar button, value chart
  css/racks.css         storage map and unit editor
  js/app.js             UI, routing, dashboard, cellar, history, settings
  js/windows.js         drinking-window estimates, reference windows and their precedence, readiness, quarterly drink plan (pure, tested)
  js/winedb.js          reference table: load, match a wine, window for an entry (pure apart from the fetch, tested)
  data/winedb/          reference table: sources (src/*.jsonl), built winedb.json, README
  js/label.js           photo resize, on-device OCR (engine choice, Tesseract fallback), Claude vision, label-text parser
  js/paddle.js          PaddleOCR: model download, check and cache; worker lifecycle
  js/paddle-worker.js   Web Worker running the two networks with onnxruntime-web
  js/paddle-core.js     text-box finding, cropping, CTC decoding, line layout (pure, tested)
  js/labeltext.js       read text → fields: splits run-together words, matches wines, holds back gibberish (pure, tested)
  js/refsearch.js       reference-table type-ahead search; OCR words → likely reference wines
  js/lookup.js          published drinking windows: Claude + web search, source checking, cost (pure, tested)
  js/charts.js          dependency-free SVG charts (bar, line, proportion) with tooltips + table views
  js/racks.js           storage map: units, slots, auto-placement, grid renderer, editor (pure helpers tested)
  js/ics.js             drink plan → iCalendar reminders (pure, tested)
  js/backup.js          automatic backup to a private GitHub repository (tested)
  js/shopprices.js      current prices from wine shops: search, strict title matching, median (tested)
  js/pricelookup.js     price fields, which prices are due, and the optional Claude price search (tested)
  js/cellarmatch.js     which bottle in the cellar a label is, and "Do I have this?" (pure, tested)
  js/pricehistory.js    each wine's earlier prices, and which may be compared (pure, tested)
  js/cellarsearch.js    search over the cellar and history (pure, tested)
  js/sheets.js          sheets and the Back button, unsaved typing, scroll positions (tested)
  js/suggest.js         suggestions from your own cellar while typing a wine (pure, tested)
  js/picks.js           tonight's bottle: which one and why (pure, tested)
  js/history.js         taking bottles out, editing history entries, which bottle to ask about (pure, tested)
  js/placement.js       keeps location text and storage map in step (pure, tested)
  js/sizes.js           bottle sizes in words: "Magnum (1.5 L)" (pure, tested)
  js/estimates.js       rough ranges for wines no shop lists; never prices (tested)
  js/valuehistory.js    cellar value by month, snapshots, stats (pure, tested)
  js/csv.js             CSV import/export (CellarTracker/Vivino/InVintory column aliases, encodings)
  js/sanitize.js        validation for backups, CSV rows and label output (uses racks.js, valuehistory.js)
  js/db.js              IndexedDB storage (atomic multi-store writes, persistence, usage)
  js/sample.js          sample cellar for trying the app
  sw.js, manifest.webmanifest, icons/   offline + install
  fonts/                Archivo woff2 subsets + OFL.txt
  vendor/               onnxruntime-web, tesseract.js, tesseract.js-core, @anthropic-ai/sdk (pinned, with licences; THIRD_PARTY_NOTICES.txt)
  tests/                unit tests (node --test):
    windows.test.mjs, windows-tz.test.mjs   drinking windows, readiness, drink plan, time zones
    label.test.mjs                          label-text parser, Claude request and error handling
    paddle.test.mjs, labeltext.test.mjs     label reader: boxes, decoding, model checks; word splitting, gibberish gate
    lookup.test.mjs, vintage.test.mjs       web lookup (mocked client), vintage quality, window provenance
    reference.test.mjs                      reference windows: vintage adjustment, precedence, provenance, storage
    winedb.test.mjs, winedb-reported.test.mjs   reference matching; known matching problems (todo)
    csv.test.mjs                            CSV import/export
    data-sanitize.test.mjs, data-db.test.mjs   validation and storage
    data-erase.test.mjs                     eraseEverything() against an in-memory IndexedDB stand-in
    data-integration.test.mjs               backups with units, slots and value history; quantity cap
    racks.test.mjs, ics.test.mjs, valuehistory.test.mjs   storage map, calendar export, value history
    history.test.mjs                        taking bottles out and back, editing entries, "How was it?"
    e2e/                                    browser end-to-end suite (run.sh; Playwright)
    newyear.test.mjs                        rough windows ease over New Year, exact ones don't; status, plan and calendar agree
    placement.test.mjs, sizes.test.mjs      location against the map; bottle size labels
    sheets.test.mjs                         sheets and the Back button, scroll positions
    logic.test.mjs                          windows and label parsing basics
```

## Research sources

- InVintory, [best wine apps compared](https://invintory.com/blog/best-wine-apps-top-tools-for-collectors-compared/) (vendor-written; prices checked Oct 2026)
- [InVintory on the App Store](https://apps.apple.com/us/app/id1434754695), [InVintory pricing](https://www.invintory.com/pricing), [InVintory 3D app review](https://wifihifi.com/invintory-app-wine-cellar-fridge-organize/)
- [CellarTracker on the App Store](https://apps.apple.com/us/app/cellartracker-1-wine-tracker/id6446102275)
- [VinoCell on the App Store](https://apps.apple.com/us/app/vinocell-wine-cellar-manager/id521577043)
- [Top wine cellar management software of 2026](https://gitnux.org/best/wine-cellar-management-software/), [BinWise: wine cellar apps](https://home.binwise.com/blog/wine-cellar-apps)
