# Cellarbook end-to-end tests

Browser tests for the whole app, using Playwright (Chromium) and `node:test`. Nothing to install: the suite uses the globally available `playwright` package and its preinstalled Chromium.

```bash
wine-cellar/tests/e2e/run.sh                  # whole suite, about 20 s
wine-cellar/tests/e2e/run.sh drink.e2e.cjs    # one file
node --test wine-cellar/tests/e2e/*.e2e.cjs   # also works; each file starts its own server
```

`run.sh` serves `wine-cellar/` with `python3 -m http.server` on port 8812, or the next free port if that one is taken, and always stops the server afterwards. Set `PORT` to choose a different port.

The files are named `*.e2e.cjs`, so the unit-test command (`node --test wine-cellar/tests/*.test.mjs`) doesn't pick them up.

## How the tests work

- Every test runs in a fresh browser context, so it starts with an empty IndexedDB.
- A test fails if the page throws an error, logs a console error, or requests any external host the test hasn't mocked. Google Fonts are answered with an empty stylesheet.
- The real Anthropic API is never called. `photo.e2e.cjs` mocks `api.anthropic.com` with `page.route`. By default it loads the real SDK from esm.sh when esm.sh is reachable, and falls back to a small stub SDK otherwise. `E2E_SDK=real` or `E2E_SDK=stub` forces one or the other.
- Label photos are PNGs rendered by the browser into a temp folder.
- Service workers are blocked, except in the offline test in `mobile.e2e.cjs`.

## Known bugs

A test marked `{ todo: '…' }` documents an open app bug. It still runs, but its failure doesn't fail the suite. When the bug is fixed, the run reports that todo test as passing; remove the `todo` option then.

`E2E_SLOW=1` also runs the slow repro for the 1e9-bottle crash.

| File | Covers |
|---|---|
| `dashboard.e2e.cjs` | empty boot, sample cellar, KPIs, plan tiles (mouse and keyboard), pairing chips, chart tables, back/forward |
| `drink.e2e.cjs` | open a bottle (rating, notes), Undo, History ↩, Esc/Cancel/backdrop, +/−, finished wines, double clicks |
| `cellar.e2e.cjs` | search, type, readiness and location filters, group by location, every sort order |
| `wine.e2e.cjs` | manual add with estimate, NV, validation, duplicate merge, detail edit/save/+1/delete |
| `photo.e2e.cjs` | add by photo with the reader off, Claude reader (mocked): prefill, low confidence, API error |
| `lookup.e2e.cjs` | published-window lookup (api.anthropic.com mocked with web search results and the record tool call): use, keep, edit form, cancel, error, no key, the after-scan setting |
| `data.e2e.cjs` | CSV export/import round trip, JSON backup/erase/restore, settings persistence, dark theme |
| `mobile.e2e.cjs` | 390×844 phone layout with no horizontal overflow, offline boot through the service worker |
| `edge.e2e.cjs` | emoji/RTL/long/HTML text, 0-quantity wines, 500 wines performance, known-bug repros |
