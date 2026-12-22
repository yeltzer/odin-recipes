# Wine reference database

A built-in table of specific wines (producer + cuvée) with a typical ageing
profile, so a scanned or typed wine gets a drinking window without a network
call. Windows are **relative to the vintage**: `from`/`to` are years after the
vintage (for non-vintage wines, years after purchase). The app combines them
with the vintage-quality table in `js/windows.js`, so a great year ages longer.

The entries were written independently from general wine knowledge. They are
**not** copied from CellarTracker, Vivino, critics' publications or any other
database. Each entry carries a confidence level; treat every window as guidance.

## Source files

`src/*.jsonl`: one JSON object per line, one file per region group (`example.jsonl` shows the format and is not part of the data). Check them with:

    node wine-cellar/tools/winedb-validate.mjs      # all src files; or name files

Besides the schema, the validator rejects an appellation that holds a list or
the producer's name (a label name typed into the wrong field; estate-named
appellations such as Château-Grillet are fine), an appellation that contains
the wine name plus words no other producer's appellation or region uses, and
Champagne tagged `everyday`.

## Entry schema

| field | required | meaning |
|---|---|---|
| `id` | yes | unique slug, lowercase `a-z0-9-`, e.g. `fr-bdx-chateau-montrose` |
| `producer` | yes | producer/brand exactly as on the label, with accents: `Château Montrose`, `Yellow Tail` |
| `wine` | yes | the cuvée/wine name; `""` for a producer's single or eponymous grand vin |
| `aliases` | no | other names a label or a person uses: `["La Dame de Montrose"]` is a separate entry, but `["Montrose"]` is an alias |
| `country` | yes | English name: `France`, `USA`, `Italy`… |
| `region` | yes | main region: `Bordeaux`, `Napa Valley`, `Piedmont`… |
| `appellation` | no | e.g. `Saint-Estèphe`, `Barolo DOCG`, `Oakville` |
| `type` | yes | `red` `white` `rose` `sparkling` `dessert` `fortified` `orange` |
| `grapes` | no | main varieties, most important first |
| `tier` | yes | `everyday` (mass-market, < ~$20), `premium` (~$20–60), `fine` (~$60–200, cellar-worthy), `icon` (top collectable) |
| `nv` | no | `true` for non-vintage wines (most Champagne, many Ports, Sherry, mass brands sold without a year) |
| `from` | yes | integer years after the vintage (or after purchase if `nv`) when it starts to drink well; `0` = on release |
| `to` | yes | integer years after the vintage (or purchase) by which to drink it; `to > from` |
| `peak` | no | `[a, b]` within `from..to`: the best years |
| `vq` | no | vintage-quality key (list below) when vintage variation matters for this wine |
| `conf` | yes | `high` (well-documented, widely known), `medium`, `low` (educated guess) |

Vintage-quality keys (`vq`): `bordeaux_red`, `bordeaux_sweet`, `burgundy_red`,
`burgundy_white`, `rhone_north`, `rhone_south`, `champagne`, `piedmont`,
`tuscany`, `rioja`, `ribera`, `napa_cab`, `german_riesling`, `port`, `barossa`.
Leave `vq` out where no key fits (Bordeaux dry whites, most everyday wines):
the window is then used as written.

### Conventions that matter for matching

- Spell a producer the same way on every one of its entries. The pick list
  groups wines by the folded producer name (accents, case, `Château`/`Domaine`
  and articles ignored).
- Second wines and cuvées: `producer` is the estate or house and `wine` is the
  cuvée, e.g. `{"producer": "Château Margaux", "wine": "Pavillon Rouge"}`.
  Use `wine: ""` only for the grand vin or a producer's single wine.
- `aliases` are other full names: `"DRC La Tâche"`, `"Grange"`,
  `"Moët & Chandon Dom Pérignon"`. An alias that only repeats the producer and
  wine words, or is only a place or generic words (`"Margaux"`), is dropped by
  the build.
- Put grape words in `wine` only when the label names the wine by them
  (`"Shiraz"`, `"Bin 389 Cabernet Shiraz"`).

## Building

    node wine-cellar/tools/winedb-build.mjs            # writes winedb.json and STATS.md
    node wine-cellar/tools/winedb-build.mjs --bench    # size and speed with 20,000 synthetic wines

The build reads every `src/*.jsonl` (a file named `00-example.jsonl` is skipped
when other files exist), validates each entry with `tools/winedb-validate.mjs`
and skips invalid ones (exit code 1 unless `--lenient`). It drops duplicates:
the same folded producer, wine, type and appellation (or region) in two
places keeps the higher-confidence entry and its aliases are merged in. The
appellation is part of the identity because unrelated estates can fold to the
same name (Château de Seguin and Château Seguin). Folding the producer drops
house words ("Domaine Dujac" = "Dujac") but keeps family words ("Dujac Fils &
Père", the négociant, is another producer). Folding the wine name drops only
articles and house words the producer's name repeats, so every other word keeps
two wines apart: "Vineyard Selection" vs "Cellar Selection", "Oakville Estate"
vs "Oakville", "Chablis Domaine" vs "Chablis". The build also reports an alias
that is another entry's name for the same producer ("Keenan Cabernet
Sauvignon" on the Spring Mountain District Cabernet beside a plain "Cabernet
Sauvignon" entry): one wine entered twice, or a misleading alias; fix the
source. A reused `id` gets a `-2` suffix. Every drop, clash and rename is
printed; keep the build at 0 duplicates dropped and 0 alias clashes by removing
the redundant source line.

Commit `winedb.json` and `STATS.md` after a build: the app loads the built file,
not the sources.

## Runtime file (`winedb.json`)

    {"format": "cellarbook-winedb", "v": 1, "built": "2026-12-21", "n": 1239,
     "strings": {"producers": […], "wines": […], "countries": […], "regions": […],
                 "appellations": […], "grapes": […], "idPrefixes": […]},
     "rows": [
       [producer#, wine#, flags, from, to, id, country#, region#, appellation#, grapes#[], peak, aliases],
       …]}

- `#` fields index the string tables (most frequent first, so most indexes are small).
- `flags`: bits 0–2 type (`TYPES` order), 3–4 tier, 5–6 conf, 7 nv, 8–11 vq
  (index in `VQ_KEYS` + 1; 0 = none).
- `id`: `n ≥ 0` when the id is `idPrefixes[n]` + the matcher's slug of producer + wine;
  `n < 0` when it is `idPrefixes[-n - 1]` + the plain slug (`d-issan` style); else the id itself.
- Trailing empty values are left out (appellation `-1`, grapes/peak/aliases `0`).
- One row per line, so diffs of the built file stay readable.

Measured with 20,000 synthetic wines shaped like the real ones: 1.1 MB raw and
351 KB gzipped. In Node on a slow shared 2.3 GHz Xeon VM, `JSON.parse` takes
about 10 ms, and decode plus index takes about 30–70 ms warm and 60–110 ms on
the first, cold run. `matchWine` takes about 0.3–0.5 ms per query. Entry
objects are built lazily (`db.entry(i)`), and the token index holds producer
and alias words only, so the load stays short. Wine-name document frequencies,
the fuzzy vocabulary and the distinctive-name index are built on the first query.

Real data so far (3 shards, 4,856 wines): 357 KB raw, 94 KB gzipped, about
75 bytes a wine, so 20,000 real wines should come to roughly 1.5 MB raw and
390 KB gzipped. Ids that are not prefix + slug (1,458 now) are the largest
column; authors can shrink it by keeping ids as `prefix-producer-wine` slugs.

## Matching (`js/winedb.js`)

    import { loadWineDb, matchWine, windowFromEntry } from './winedb.js';
    const db = await loadWineDb();          // fetched once, on first use
    const m = matchWine({ producer, name, vintage, type, varietal, region, appellation, country }, db);

`matchWine` returns one of:

- `null`: no reference wine. Fall back to the rules.
- `{ entry, score, reasons, alternatives }`: a match (`score` ≥ `MATCH_THRESHOLD`, 0.7).
- `{ producerOnly: true, producer, candidates, score, reasons }`: the producer is
  known but not which wine (or several wines fit equally well). Offer
  `candidates` (most likely first) as a pick list. Never guess Grange for a
  bare "Penfolds".

How it compares:

- Accents, case, punctuation, `d'`/`l'` and articles are folded away;
  `Ch.`/`Dom.`/`St` are expanded. Producer words (`Château`, `Domaine`,
  `Bodegas`, `Weingut`, `Tenuta`, `Estate`, `Winery`, `Vineyards`…) are
  ignored when comparing producers.
- The producer and name fields are read as one bag of words, so merged
  ("Penfolds Bin 389 Cabernet Shiraz") and swapped fields work. Vintages,
  sizes, alcohol and label boilerplate ("Grand Vin de Bordeaux", "Mis en
  bouteille au château", "750ml") cost nothing.
- Words of 5+ letters may have one edit (OCR misreads, a dropped letter, a
  swap), 9+ letters two. Common label words are never read as near-misses.
  Closed-up names work ("Yellowtail", "Hautbrion").
- Producers whose name is only a place ("Château Margaux") need the whole name
  in order, so "Margaux" or "Château Palmer, Margaux" are not Château Margaux.
  A partial producer ("Lafite") counts only through rare, real name words, and
  becomes a pick list if another producer shares them ("Mouton").
- A name that is only producer words, articles and short words ("Domaine A",
  "Domaine de l'A", "Vineyard 29", "Dei") matches only as the whole name,
  articles included: "Domaine A" is neither "Domaine de l'A" nor "Domaine Tempier".
- The producer field must be explained: if it has distinctive words ("Tempier"
  in "Domaine Tempier"; not producer, generic, grape or place words), a wine
  whose names use none of them is not a candidate, nor its producer's pick list.
  A producer named in full also beats another producer's cuvée found by its
  name alone ("Bruno Rocca" vs Montefili's "Bruno di Rocca").
- A one-word alias or closed-up producer name that other producers' names
  share ("Grange", "Belair") does not win when the producer field has other
  distinctive words the entry doesn't account for: "Domaine de la Grange des
  Pères" is not Penfolds Grange, "Comte Liger-Belair" is not Château de Bel-Air.
- Near-misses count as producer words only within the producer field when it
  names something ("Cascina Francia" in the wine name is not Franzia, "Morgon"
  is not Morgan), and not when the query says another kind of house
  ("Weingut Breba" is not "Bodegas Breca").
- Place words come from the data's regions and appellations: a word is a place
  when more wines come from a place of that name than have it in their
  producer's name ("Margaux" is, "Latour" is not, despite Latour-de-France).
  Place words of a producer's name ("Saint" of Château Saint-Pierre) count only
  from the producer field when that names someone, so "Pic Saint-Loup" or
  "Nuits-Saint-Georges" in the wine name are no producer evidence. Producers
  named only by places and label words ("Château Saint-Georges", "Le Grand
  Noir") need the whole name.
- A cuvée whose full name carries a rare word of its producer ("La Croix de
  Beaucaillou", "Les Forts de Latour") names the producer too.
- Grape words are optional in a named cuvée but required when they are the
  name (Yellow Tail Shiraz vs Shiraz Cabernet); the varietal field and the
  wine's colour can fill them in (a white Haut-Brion is the "Blanc").
- A word of another of the producer's wines ("Pavillon") stops the grand vin.
  A cuvée named after the grand vin's appellation ("Le Pauillac de Château
  Latour") gives a pick list rather than a guess.
- A wine name that is unique in the table ("Grange", "Sassicaia") matches on
  its own, at a lower score.
- The specific bottling: a label naming a grape that the entry's wine name (or
  its one grape) contradicts ("Howell Mountain Merlot" vs Howell Mountain Cabernet
  Sauvignon) is never a confident match; blends, proprietary names and a back
  label listing several grapes don't conflict. "Cabernet"/"Cab" alone stand for
  Cabernet Sauvignon. A specific AVA in the appellation field or the label text
  (not "Napa Valley", "Sonoma County", "California" or another region-sized one)
  favours the entry with it, fills the wine name's place words ("Merlot" +
  "Howell Mountain"), and stops a confident match to the producer's wine from
  another or a broader appellation when one of its wines has that AVA. A single
  vineyard the entry doesn't name (a known vineyard word, or the word before
  "Vineyard"/"Ranch") stops a confident match too: the result is a pick list.
- Type contradictions reject (a red entry for a sparkling query), except for a
  `Red` query, which is also what the label reader falls back to: it only costs
  a little. Country contradictions cost 0.2; the appellation breaks ties.

`explainMatch(fields, db)` lists every scored candidate with its reasons, for tuning.
`db.byId(id)` / `entryById(db, id)` give the entry with that id (a wine's
`refId`), O(1) after a one-off pass over the ids.

`node wine-cellar/tools/winedb-falsepos.mjs [-v]` hunts for false matches on the
real data: every producer queried with another producer's name (alone and with
this producer's cuvée), with a random appellation as the wine name, and made-up
names in generic labels ("Domaine Xyz Rouge", "Weingut Q Riesling Kabinett"),
plus every wine by its own producer and wine, and second wines by their own name.
On 19,808 wines: confident wrong matches 25 of 22,726 queries (0.11%; 12.0%
before the fixes of December 2026), wrong pick lists 0.30% (2.9%), self-match
exact 99.3%. The remaining hits are mostly made-up names one letter from a real
one (OCR tolerance) and appellation fields that hold a wine name.

## Windows

`windowFromEntry(entry, vintage, today, { acquired })` gives calendar years:
vintage + `from`/`to` (and `peak`). For non-vintage wines, and for vintage
wines whose vintage isn't known, the base is the purchase year (`acquired`,
default this year); in the second case the window keeps its span, starts at
purchase and is marked `rough`. The vintage-quality adjustment is **not**
applied here. windows.js applies it to the returned `offsets`, using
`vintageRegion`: the windows.js `VINTAGE_QUALITY` key for `entry.vq` (`rioja`
and `ribera` → `rioja_ribera`, `barossa` → `south_australia`, others
unchanged; none for NV).
