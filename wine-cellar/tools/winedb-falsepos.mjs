#!/usr/bin/env node
// Hunts for confident false matches in the real reference data.
//
//   node wine-cellar/tools/winedb-falsepos.mjs          summary
//   node wine-cellar/tools/winedb-falsepos.mjs -v       also list every wrong answer
//
// For every distinct producer in data/winedb/src it asks matchWine:
//   a1  another producer's name alone                       → must be that producer (or nothing)
//   a2  another producer's name + this producer's cuvée      → must be that other producer (or nothing)
//   b   the producer + a random appellation as the wine name → must be this producer (or nothing)
//   c   a generic label around a made-up name ("Domaine Xyz Rouge", "Weingut Q Riesling Kabinett")
//                                                           → must be nothing
// A "confident wrong match" is an entry (score ≥ MATCH_THRESHOLD) of another
// producer; a "wrong pick list" is a pick list of another producer. It also
// reports the self-match rate (each wine queried by its own producer + wine).
// The judge folds producers on its own (it doesn't use the matcher's rules).
import { fold, matchWine, parseWineDb, entryLabel } from '../js/winedb.js';
import { build, serialize, rng } from './winedb-build.mjs';

// Producer words and articles the judge strips before comparing producer names.
const JUNK = new Set(('chateau domaine domaines bodegas bodega weingut tenuta tenute estate estates winery wineries wines '
  + 'wine vineyards vineyard cellars cellar cantina cantine azienda agricola quinta maison champagne vignobles famille family '
  + 'fattoria podere vina vinedos cave caves vignerons casa schloss castello dom ch de du des la le les di del della '
  + 'delle dei da do dos das der die den von van y e et and the of en au aux il lo el l d').split(' '));
const judgeKey = (p) => fold(p).split(' ').filter((t) => t && !JUNK.has(t)).sort().join(' ');

/** Same producer for the judge: same words once producer words and articles are gone, or one name inside the other. */
export function sameProducer(a, b) {
  const x = judgeKey(a);
  const y = judgeKey(b);
  if (x === y) return true;
  if (!x || !y) return false;
  const sx = new Set(x.split(' '));
  const sy = new Set(y.split(' '));
  const [small, big] = sx.size <= sy.size ? [sx, sy] : [sy, sx];
  return [...small].every((t) => big.has(t));
}

const T = { red: 'Red', white: 'White', rose: 'Rosé', sparkling: 'Sparkling', dessert: 'Dessert', fortified: 'Fortified', orange: 'Orange' };

const SYL = 'ka ri to mu ne sa lo vi pe gu zo ba fi ru da ke no mi ta xu jo ly qua bre dra fla gro klu pri sto tre vru'.split(' ');
const TEMPLATES = [
  ['Domaine %', 'Rouge', 'Red'], ['Domaine %', 'Blanc', 'White'], ['Château %', 'Grand Vin', 'Red'],
  ['Château %', 'Bordeaux Supérieur', 'Red'], ['Bodegas %', 'Crianza', 'Red'], ['Bodegas %', 'Gran Reserva', 'Red'],
  ['Weingut %', 'Riesling Kabinett', 'White'], ['Weingut %', 'Spätburgunder Trocken', 'Red'], ['Tenuta %', 'Rosso', 'Red'],
  ['Tenuta %', 'Riserva', 'Red'], ['% Estate', 'Shiraz', 'Red'], ['% Estate', 'Chardonnay', 'White'],
  ['% Winery', 'Cabernet Sauvignon', 'Red'], ['% Vineyards', 'Pinot Noir', 'Red'], ['Quinta do %', 'Tinto', 'Red'],
  ['Cantina %', 'Bianco', 'White'], ['Champagne %', 'Brut', 'Sparkling'], ['Maison %', 'Crémant de Bourgogne', 'Sparkling'],
  ['Domaine %', 'Vieilles Vignes', 'Red'], ['Château %', 'Cuvée Prestige', 'Red'], ['Domaine de %', 'Côtes du Rhône', 'Red'],
];

/**
 * Run the hunt. Returns counts per kind and the wrong answers.
 * @param {{entries: object[], db: object, seed?: number, step?: number, self?: boolean}} opts
 *   step: query every step-th producer only (a quicker sample); self: also run the self-matches
 */
export function hunt({ entries, db, seed = 11, step = 1, self: withSelf = true }) {
  const r = rng(seed);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const byProducer = new Map();
  for (const e of entries) {
    const k = fold(e.producer);
    if (!byProducer.has(k)) byProducer.set(k, []);
    byProducer.get(k).push(e);
  }
  const producers = [...byProducer.values()];
  const apps = [...new Set(entries.map((e) => e.appellation).filter(Boolean))].sort();
  const vocab = new Set(entries.flatMap((e) => fold(`${e.producer} ${e.wine} ${(e.aliases || []).join(' ')}`).split(' ')));
  const letterNames = new Set(entries.map((e) => judgeKey(e.producer)).filter((k) => k.length === 1));
  const fake = (short) => {
    for (;;) {
      let w = short ? 'ABCDEFGHJKMNPQRSTUVWXZ'[Math.floor(r() * 22)] : '';
      if (!short) { const k = 2 + Math.floor(r() * 2); for (let i = 0; i < k; i++) w += pick(SYL); w = w[0].toUpperCase() + w.slice(1); }
      // A letter is fine unless it is a producer's whole name ("Domaine A"); a made-up word must be unknown.
      if (short ? !letterNames.has(fold(w)) : !vocab.has(fold(w))) return w;
    }
  };
  const stats = {};
  const wrong = [];
  const judge = (kind, fields, want) => {
    const s = (stats[kind] ||= { n: 0, entry: 0, wrongEntry: 0, pick: 0, wrongPick: 0 });
    s.n++;
    const m = matchWine(fields, db);
    if (!m) return;
    const got = m.entry ? m.entry.producer : m.producer;
    const ok = want != null && sameProducer(got, want);
    if (m.entry) { s.entry++; if (!ok) { s.wrongEntry++; wrong.push(`${kind} entry ${JSON.stringify(fields)} → ${entryLabel(m.entry)} (${m.score})`); } }
    else { s.pick++; if (!ok) { s.wrongPick++; wrong.push(`${kind} pick  ${JSON.stringify(fields)} → pick:${m.producer}`); } }
  };
  producers.forEach((list, k) => {
    if (k % step) return;
    const e = list[0];
    const other = producers[(k * 7919 + 1 + Math.floor(r() * (producers.length - 1))) % producers.length];
    const o = other[0];
    if (o !== e) {
      judge('a1', { producer: o.producer }, o.producer);
      const cuvee = list.find((x) => x.wine) || e;
      judge('a2', { producer: o.producer, name: cuvee.wine, type: T[cuvee.type] }, o.producer);
    }
    judge('b', { producer: e.producer, name: pick(apps), type: T[e.type] }, e.producer);
    const [p, w, t] = TEMPLATES[k % TEMPLATES.length];
    judge('c', { producer: p.replace('%', fake(k % 5 === 0)), name: w, type: t }, null);
  });
  // Self-matches: every wine by its own producer + wine (as the real-data test does, on all of them).
  const self = { n: 0, exact: 0, pick: 0, wrong: 0 };
  for (const e of withSelf ? entries : []) {
    self.n++;
    const m = matchWine({ producer: e.producer, name: e.wine, type: T[e.type], vintage: e.nv ? '' : 2015 }, db);
    if (m && m.entry && m.entry.id === e.id) self.exact++;
    else if (m && m.producerOnly && m.candidates.some((c) => c.id === e.id)) self.pick++;
    else { self.wrong++; wrong.push(`self ${entryLabel(e)} → ${!m ? 'null' : m.entry ? entryLabel(m.entry) : `pick:${m.producer}`}`); }
  }
  // Second wines named after their estate, by their own name alone ("Les Forts de Latour",
  // "Carruades de Lafite"): must find that wine (or a pick list holding it), never another.
  const second = { n: 0, exact: 0, pick: 0, none: 0, wrong: 0 };
  for (const e of entries) {
    if (!e.wine || (e.tier !== 'fine' && e.tier !== 'icon')) continue;
    const pw = judgeKey(e.producer).split(' ').filter((t) => t.length >= 4);
    const ww = fold(e.wine).split(' ');
    if (!pw.length || !pw.some((t) => ww.includes(t)) || !ww.some((t) => t.length >= 4 && !pw.includes(t) && !JUNK.has(t))) continue;
    second.n++;
    const m = matchWine({ name: e.wine }, db);
    if (m && m.entry && m.entry.id === e.id) second.exact++;
    else if (m && m.producerOnly && m.candidates.some((c) => c.id === e.id)) second.pick++;
    else if (!m) { second.none++; wrong.push(`second none ${entryLabel(e)}`); }
    else { second.wrong++; wrong.push(`second wrong ${entryLabel(e)} → ${m.entry ? entryLabel(m.entry) : `pick:${m.producer}`}`); }
  }
  const tot = Object.values(stats).reduce((a, s) => ({ n: a.n + s.n, wrongEntry: a.wrongEntry + s.wrongEntry, wrongPick: a.wrongPick + s.wrongPick }), { n: 0, wrongEntry: 0, wrongPick: 0 });
  return { producers: producers.length, stats, total: tot, self, second, wrong };
}

/** Real data, built in memory. */
export function realDb() {
  const real = build({ write: false });
  return { entries: real.entries, db: parseWineDb(serialize(real.obj)) };
}

const pct = (a, b) => `${((100 * a) / (b || 1)).toFixed(2)}%`;

if (import.meta.url === `file://${process.argv[1]}`) {
  const t0 = performance.now();
  const res = hunt(realDb());
  for (const [k, s] of Object.entries(res.stats)) {
    console.log(`${k.padEnd(3)} ${String(s.n).padStart(5)} queries: confident wrong ${s.wrongEntry} (${pct(s.wrongEntry, s.n)}), wrong pick list ${s.wrongPick} (${pct(s.wrongPick, s.n)}); entries ${s.entry}, pick lists ${s.pick}`);
  }
  const t = res.total;
  console.log(`all ${t.n} queries over ${res.producers} producers: confident wrong ${t.wrongEntry} (${pct(t.wrongEntry, t.n)}), wrong pick list ${t.wrongPick} (${pct(t.wrongPick, t.n)})`);
  console.log(`self-match: exact ${res.self.exact}/${res.self.n} (${pct(res.self.exact, res.self.n)}), pick list ${res.self.pick}, wrong/none ${res.self.wrong}`);
  const sw = res.second;
  console.log(`second wines by name alone: exact ${sw.exact}/${sw.n} (${pct(sw.exact, sw.n)}), pick list ${sw.pick}, none ${sw.none}, another wine ${sw.wrong}`);
  console.log(`${((performance.now() - t0) / 1000).toFixed(1)} s`);
  if (process.argv.includes('-v')) for (const w of res.wrong) console.log(w);
}
