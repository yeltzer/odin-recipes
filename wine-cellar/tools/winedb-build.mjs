#!/usr/bin/env node
// Builds the runtime wine reference table from the source files.
//
//   node wine-cellar/tools/winedb-build.mjs            build data/winedb/winedb.json + STATS.md
//   node wine-cellar/tools/winedb-build.mjs --lenient  exit 0 even if some entries were invalid
//   node wine-cellar/tools/winedb-build.mjs --bench [N] size and timing for N synthetic entries (default 20000)
//
// Reads data/winedb/src/*.jsonl (00-example.jsonl only when it is the only
// file), validates each entry with winedb-validate.mjs, skips invalid ones,
// drops duplicates (same identityKey: folded producer, wine, type and appellation;
// the higher-confidence entry stays), reports an alias that is another entry's
// name (a likely duplicate or a misleading alias, fixed in the source), drops
// aliases that add nothing, and writes a compact file:
// string tables plus one array per wine (see data/winedb/README.md).
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkEntry } from './winedb-validate.mjs';
import {
  FORMAT, FORMAT_VERSION, TYPES, TIERS, CONF, VQ_KEYS, identityKey, tokens, slugify, plainSlug, aliasUseless, parseWineDb, matchWine,
} from '../js/winedb.js';

const HERE = dirname(fileURLToPath(import.meta.url));
export const DB_DIR = join(HERE, '..', 'data', 'winedb');
const CONF_RANK = { high: 3, medium: 2, low: 1 };

/** Source files to build from, in name order. */
export function sourceFiles(srcDir = join(DB_DIR, 'src')) {
  const all = readdirSync(srcDir).filter((f) => f.endsWith('.jsonl')).sort();
  const real = all.filter((f) => f !== '00-example.jsonl');
  return (real.length ? real : all).map((f) => join(srcDir, f));
}

/** Parse and validate source files. Returns { entries: [{ e, where }], invalid: [{ where, errors }] }. */
export function readSources(files) {
  const entries = [];
  const invalid = [];
  for (const f of files) {
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      if (!line.trim()) return;
      const where = `${basename(f)}:${i + 1}`;
      let e;
      try { e = JSON.parse(line); } catch { invalid.push({ where, errors: ['invalid JSON'] }); return; }
      const errors = checkEntry(e);
      if (errors.length) invalid.push({ where, errors });
      else entries.push({ e, where });
    });
  }
  return { entries, invalid };
}

/**
 * De-duplicate and clean entries.
 * @param {{e: object, where: string}[]} items
 * @returns {{ entries: object[], drops: string[], aliasDrops: string[], idRenames: string[], aliasClashes: string[] }}
 */
export function dedupe(items) {
  const byIdent = new Map();
  const drops = [];
  for (const it of items) {
    const k = identityKey(it.e);
    const prev = byIdent.get(k);
    if (!prev) { byIdent.set(k, it); continue; }
    const keepNew = CONF_RANK[it.e.conf] > CONF_RANK[prev.e.conf];
    let [keep, drop] = keepNew ? [it, prev] : [prev, it]; // eslint-disable-line prefer-const
    drops.push(`${drop.where} ${drop.e.id} (${drop.e.conf}) duplicates ${keep.where} ${keep.e.id} (${keep.e.conf}): dropped`);
    // The dropped entry's aliases still help matching.
    if (drop.e.aliases) {
      const merged = [...(keep.e.aliases || []), ...drop.e.aliases].filter((a, i, all) => all.indexOf(a) === i).slice(0, 12);
      keep = { ...keep, e: { ...keep.e, aliases: merged } };
    }
    byIdent.set(k, keep);
  }
  const pos = new Map(items.map((it, i) => [it.where, i]));
  const kept = [...byIdent.values()].sort((a, b) => order(a) - order(b));
  const ids = new Set();
  const idRenames = [];
  const aliasDrops = [];
  const entries = kept.map(({ e, where }) => {
    const out = { ...e };
    if (ids.has(out.id)) {
      let n = 2;
      while (ids.has(`${e.id}-${n}`)) n++;
      out.id = `${e.id}-${n}`;
      idRenames.push(`${where} id ${e.id} already used: renamed ${out.id}`);
    }
    ids.add(out.id);
    if (out.aliases) {
      const seen = new Set();
      out.aliases = out.aliases.filter((a) => {
        const why = aliasUseless(a, out) || (seen.has(a.toLowerCase()) ? 'repeated' : '');
        seen.add(a.toLowerCase());
        if (why) aliasDrops.push(`${where} ${out.id}: alias "${a}" dropped (${why})`);
        return !why;
      });
      if (!out.aliases.length) delete out.aliases;
    }
    return out;
  });
  return { entries, drops, aliasDrops, idRenames, aliasClashes: aliasClashes(kept) };
  function order(it) { return pos.get(it.where); }
}

/**
 * Aliases that name another entry of the same producer: the alias, read as
 * producer + wine, has the other entry's identityKey ("Keenan Cabernet Sauvignon"
 * on the Spring Mountain District Cabernet when "Cabernet Sauvignon" is its own
 * entry). Either the two are one wine or the alias is wrong; the build reports it.
 */
export function aliasClashes(items) {
  const byKey = new Map(items.map((it) => [identityKey(it.e), it]));
  const out = [];
  for (const it of items) {
    const own = new Set(tokens(it.e.producer));
    for (const a of it.e.aliases || []) {
      // Each way of reading the alias's leading producer words as the producer ("Keenan" of Robert Keenan Winery).
      const at = tokens(a);
      for (let k = 1; k < at.length && own.has(at[k - 1]); k++) {
        const o = byKey.get(identityKey({ ...it.e, wine: at.slice(k).join(' ') }));
        if (o && o !== it) { out.push(`${it.where} ${it.e.id}: alias "${a}" is the name of ${o.where} ${o.e.id}`); break; }
      }
    }
  }
  return out;
}

/** Interned string table, most frequent first (smaller numbers in the rows). */
function table(values) {
  const count = new Map();
  for (const v of values) if (v != null) count.set(v, (count.get(v) || 0) + 1);
  const list = [...count.keys()].sort((a, b) => count.get(b) - count.get(a) || (a < b ? -1 : a > b ? 1 : 0));
  return { list, idx: new Map(list.map((v, i) => [v, i])) };
}

/** Encode entries (source schema) into the runtime JSON object. */
export function encode(entries, built = new Date().toISOString().slice(0, 10)) {
  // An id that is a prefix plus a slug of producer and wine is stored as the prefix's number
  // (negative for the plain slug style), so the slug isn't stored twice.
  const idParts = (e) => {
    for (const [slug, mode] of [[slugify(`${e.producer} ${e.wine}`), 1], [plainSlug(`${e.producer} ${e.wine}`), -1]]) {
      if (slug && e.id.endsWith(slug) && e.id.length - slug.length <= 24) return { prefix: e.id.slice(0, e.id.length - slug.length), mode };
    }
    return null;
  };
  const idPrefix = (e) => idParts(e)?.prefix ?? null;
  const producers = table(entries.map((e) => e.producer));
  const wines = table(entries.map((e) => e.wine));
  const countries = table(entries.map((e) => e.country));
  const regions = table(entries.map((e) => e.region));
  const appellations = table(entries.map((e) => e.appellation));
  const grapes = table(entries.flatMap((e) => e.grapes || []));
  const prefixes = table(entries.map(idPrefix));
  const rows = entries.map((e) => {
    const flags = TYPES.indexOf(e.type) | (TIERS.indexOf(e.tier) << 3) | (CONF.indexOf(e.conf) << 5)
      | (e.nv ? 1 << 7 : 0) | ((e.vq ? VQ_KEYS.indexOf(e.vq) + 1 : 0) << 8);
    const pre = idPrefix(e);
    const r = [
      producers.idx.get(e.producer), wines.idx.get(e.wine), flags, e.from, e.to,
      pre == null ? e.id : idParts(e).mode > 0 ? prefixes.idx.get(pre) : -prefixes.idx.get(pre) - 1,
      countries.idx.get(e.country), regions.idx.get(e.region),
      e.appellation ? appellations.idx.get(e.appellation) : -1,
      e.grapes && e.grapes.length ? e.grapes.map((g) => grapes.idx.get(g)) : 0,
      e.peak || 0,
      e.aliases && e.aliases.length ? e.aliases : 0,
    ];
    // Leave out trailing empty values: -1 for the appellation, 0 for the lists.
    while (r.length > 9 && r[r.length - 1] === 0) r.pop();
    if (r.length === 9 && r[8] === -1) r.pop();
    return r;
  });
  return {
    format: FORMAT,
    v: FORMAT_VERSION,
    built,
    n: entries.length,
    strings: {
      producers: producers.list, wines: wines.list, countries: countries.list, regions: regions.list,
      appellations: appellations.list, grapes: grapes.list, idPrefixes: prefixes.list,
    },
    rows,
  };
}

/** One row per line: diffs stay readable and the file stays small. */
export function serialize(obj) {
  const { rows, ...head } = obj;
  const h = JSON.stringify(head);
  return `${h.slice(0, -1)},"rows":[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]}\n`;
}

/** Markdown summary of the built table. */
export function statsMarkdown(entries, report = {}) {
  const by = (k, f = (e) => e[k]) => {
    const m = new Map();
    for (const e of entries) { const v = f(e) ?? '—'; m.set(v, (m.get(v) || 0) + 1); }
    return [...m.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
  };
  const tbl = (title, rows) => `### ${title}\n\n| ${title.toLowerCase()} | wines |\n|---|---:|\n${rows.map(([k, v]) => `| ${k} | ${v} |`).join('\n')}\n`;
  const producers = new Set(entries.map((e) => e.producer)).size;
  return [
    '# Wine reference table: statistics',
    '',
    `Generated by \`tools/winedb-build.mjs\` on ${report.built || ''}. Do not edit by hand.`,
    '',
    `- **${entries.length}** wines from **${producers}** producers`,
    `- source files: ${report.files ?? '?'}; invalid entries skipped: ${report.invalid ?? 0}; duplicates dropped: ${report.drops ?? 0}; aliases dropped: ${report.aliasDrops ?? 0}`,
    report.size ? `- winedb.json: ${kb(report.size.raw)} raw, ${kb(report.size.gzip)} gzipped` : '',
    '',
    tbl('Country', by('country')),
    tbl('Type', by('type')),
    tbl('Tier', by('tier')),
    tbl('Conf', by('conf')),
    tbl('Vq', by('vq', (e) => e.vq || '(none)')),
    tbl('NV', by('nv', (e) => (e.nv ? 'non-vintage' : 'vintage'))),
  ].join('\n');
}

const kb = (b) => `${(b / 1024).toFixed(0)} KB`;

/** Full build: returns everything; writes files unless opts.write === false. */
export function build({ srcDir = join(DB_DIR, 'src'), outDir = DB_DIR, write = true, built } = {}) {
  const files = sourceFiles(srcDir);
  const { entries: items, invalid } = readSources(files);
  const { entries, drops, aliasDrops, idRenames, aliasClashes: clashes } = dedupe(items);
  const obj = encode(entries, built);
  const text = serialize(obj);
  const size = { raw: Buffer.byteLength(text), gzip: gzipSync(text).length };
  const report = { built: obj.built, files: files.length, invalid: invalid.length, drops: drops.length, aliasDrops: aliasDrops.length, size };
  const stats = statsMarkdown(entries, report);
  if (write) {
    writeFileSync(join(outDir, 'winedb.json'), text);
    writeFileSync(join(outDir, 'STATS.md'), stats);
  }
  return { files, entries, invalid, drops, aliasDrops, idRenames, aliasClashes: clashes, obj, text, size, stats };
}

// ---------- Synthetic data for benchmarks and tests ----------

/** Deterministic pseudo-random generator. */
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const SYL = 'ba be bi bo ca ce co da de di do fa fe fi ga ge go la le li lo lu ma me mi mo na ne ni no pa pe pi po ra re ri ro sa se si so ta te ti to va ve vi vo za ze zo bran cor del fon gar lan mar mon ner pal ros san tor val ver'.split(' ');
const PREFIX = ['Château', 'Domaine', 'Bodegas', 'Weingut', 'Tenuta', '', '', '', '', 'Quinta', 'Cantina'];
const SUFFIX = ['', '', '', '', ' Estate', ' Winery', ' Vineyards', ' Cellars', ' Wines'];
const WORDS = 'Reserve Grand Cru Classico Riserva Les Vignes Hill Creek Ridge Block Old Vines Cuvée Prestige Signature Clos Rouge Blanc Noble Terroir Origin Hermitage Monte Valle Alto Selección Single Vineyard Estate Heritage Family Black Label Gold White Barrel Select Special Limited Edition Organic Sauvage Fleur Pierre Rocher Colline Sole Luna Stella Rosso Bianco'.split(' ');
const GR = ['Cabernet Sauvignon', 'Merlot', 'Shiraz', 'Pinot Noir', 'Chardonnay', 'Sauvignon Blanc', 'Riesling', 'Tempranillo', 'Nebbiolo', 'Sangiovese', 'Grenache', 'Malbec', 'Syrah', 'Chenin Blanc', 'Zinfandel'];
const COUNTRIES = [
  ['France', 'fr', ['Bordeaux', 'Burgundy', 'Rhône', 'Loire', 'Champagne', 'Alsace', 'Languedoc'], ['Pauillac', 'Margaux', 'Saint-Émilion', 'Pomerol', 'Gevrey-Chambertin', 'Meursault', 'Chablis', 'Côte-Rôtie', 'Sancerre', 'Châteauneuf-du-Pape']],
  ['Italy', 'it', ['Piedmont', 'Tuscany', 'Veneto', 'Sicily'], ['Barolo DOCG', 'Barbaresco DOCG', 'Brunello di Montalcino DOCG', 'Chianti Classico DOCG', 'Bolgheri DOC', 'Amarone della Valpolicella DOCG']],
  ['USA', 'us', ['Napa Valley', 'Sonoma County', 'Willamette Valley', 'Paso Robles', 'Columbia Valley'], ['Oakville', 'Rutherford', 'Russian River Valley', 'Dundee Hills']],
  ['Spain', 'es', ['Rioja', 'Ribera del Duero', 'Priorat', 'Rías Baixas'], ['Rioja Alta', 'Rioja Alavesa']],
  ['Australia', 'au', ['Barossa Valley', 'McLaren Vale', 'Coonawarra', 'Margaret River', 'Yarra Valley'], []],
  ['Germany', 'de', ['Mosel', 'Rheingau', 'Pfalz', 'Nahe'], []],
  ['Argentina', 'ar', ['Mendoza', 'Salta'], ['Luján de Cuyo', 'Uco Valley']],
  ['Chile', 'cl', ['Maipo Valley', 'Colchagua Valley', 'Casablanca Valley'], []],
  ['Portugal', 'pt', ['Douro', 'Alentejo', 'Dão'], []],
  ['New Zealand', 'nz', ['Marlborough', 'Central Otago', 'Hawke\'s Bay'], []],
  ['South Africa', 'za', ['Stellenbosch', 'Swartland', 'Franschhoek'], []],
];

/** About n synthetic entries that look like real ones (for size and speed tests). */
export function synthEntries(n = 20000, seed = 7) {
  const r = rng(seed);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const word = () => { let w = ''; const k = 2 + Math.floor(r() * 2); for (let i = 0; i < k; i++) w += pick(SYL); return w[0].toUpperCase() + w.slice(1); };
  const out = [];
  const ids = new Set();
  while (out.length < n) {
    const [country, cc, regions, apps] = pick(COUNTRIES);
    const pre = pick(PREFIX);
    const producer = `${pre ? `${pre} ` : ''}${word()}${r() < 0.4 ? ` ${word()}` : ''}${pre ? '' : pick(SUFFIX)}`;
    const region = pick(regions);
    const appellation = apps.length && r() < 0.7 ? pick(apps) : undefined;
    const nWines = 1 + Math.floor(r() * r() * 8);
    for (let k = 0; k < nWines && out.length < n; k++) {
      const kind = r();
      let wine;
      if (k === 0 && r() < 0.4) wine = '';
      else if (kind < 0.25) wine = pick(GR);
      else if (kind < 0.35) wine = `Bin ${10 + Math.floor(r() * 900)}`;
      else if (kind < 0.7) wine = `${pick(WORDS)} ${pick(WORDS)}`;
      else wine = `${word()}${r() < 0.5 ? ` ${pick(GR)}` : ''}`;
      const type = pick(['red', 'red', 'red', 'white', 'white', 'sparkling', 'rose', 'dessert', 'fortified']);
      const tier = pick(['everyday', 'premium', 'premium', 'fine', 'icon']);
      const from = tier === 'everyday' ? 0 : Math.floor(r() * 10);
      const to = from + 2 + Math.floor(r() * (tier === 'everyday' ? 4 : 25));
      const id0 = `${cc}-${slugify(region).slice(0, 4)}-${slugify(`${producer} ${wine}`)}`.replace(/-+$/, '');
      if (ids.has(id0)) continue;
      ids.add(id0);
      const e = { id: id0, producer, wine };
      if (r() < 0.25) e.aliases = [`${word()} ${wine || 'Grand Vin'}`];
      Object.assign(e, { country, region });
      if (appellation) e.appellation = appellation;
      e.type = type;
      if (r() < 0.85) e.grapes = [pick(GR), ...(r() < 0.4 ? [pick(GR)] : [])].filter((g, i, a) => a.indexOf(g) === i);
      e.tier = tier;
      if (type === 'sparkling' && r() < 0.6) e.nv = true;
      e.from = from; e.to = to;
      if (r() < 0.6 && to - from >= 2) e.peak = [from + 1, to - 1];
      if (r() < 0.3) e.vq = pick(VQ_KEYS);
      e.conf = pick(['high', 'medium', 'medium', 'low']);
      out.push(e);
    }
  }
  return out;
}

/** Size and timing for n synthetic entries. */
export function bench(n = 20000) {
  const entries = synthEntries(n);
  const text = serialize(encode(entries, '2026-01-01'));
  const raw = Buffer.byteLength(text);
  const gzip = gzipSync(text, { level: 9 }).length;
  const times = [];
  let db;
  for (let k = 0; k < 7; k++) {
    const t0 = performance.now();
    db = parseWineDb(JSON.parse(text));
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const r = rng(3);
  const queries = [];
  for (let k = 0; k < 500; k++) {
    const e = entries[Math.floor(r() * entries.length)];
    const noisy = (s) => s.replace(/[aeiou]/, (c) => (r() < 0.5 ? c : 'x'));
    queries.push(k % 3 === 0 ? { name: `${noisy(e.producer)} ${e.wine} 2015 750ml`, type: e.type }
      : k % 3 === 1 ? { producer: e.producer, name: e.wine, vintage: 2018 } : { producer: e.producer.split(' ').pop(), name: 'Something Else' });
  }
  const t0 = performance.now();
  let hits = 0;
  for (const q of queries) if (matchWine(q, db)) hits++;
  const perQuery = (performance.now() - t0) / queries.length;
  return { n: entries.length, raw, gzip, parseMs: times[Math.floor(times.length / 2)], parseMinMs: times[0], perQueryMs: perQuery, hits };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  if (args[0] === '--bench') {
    const b = bench(Number(args[1]) || 20000);
    console.log(`${b.n} synthetic entries: ${kb(b.raw)} raw, ${kb(b.gzip)} gzipped; JSON.parse + decode + index ${b.parseMs.toFixed(1)} ms (median of 7, best ${b.parseMinMs.toFixed(1)}); matchWine ${b.perQueryMs.toFixed(2)} ms/query (${b.hits}/500 answered)`);
    process.exit(0);
  }
  const res = build();
  for (const x of res.invalid) console.error(`invalid ${x.where}: ${x.errors.join('; ')}`);
  for (const d of res.drops) console.log(`duplicate: ${d}`);
  for (const d of res.aliasClashes) console.log(`alias clash: ${d}`);
  for (const d of res.idRenames) console.log(`id: ${d}`);
  for (const d of res.aliasDrops) console.log(`alias: ${d}`);
  console.log(`${res.files.length} file(s), ${res.entries.length} wines; ${res.invalid.length} invalid skipped, ${res.drops.length} duplicates dropped, ${res.aliasClashes.length} alias clashes, ${res.aliasDrops.length} aliases dropped; winedb.json ${kb(res.size.raw)} raw, ${kb(res.size.gzip)} gzipped`);
  process.exit(res.invalid.length && !args.includes('--lenient') ? 1 : 0);
}
