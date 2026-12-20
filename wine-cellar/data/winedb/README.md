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

    node wine-cellar/tools/winedb-validate.mjs wine-cellar/data/winedb/src/*.jsonl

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
