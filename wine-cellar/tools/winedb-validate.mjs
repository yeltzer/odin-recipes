#!/usr/bin/env node
// Validates wine reference source files (JSON Lines). Usage:
//   node wine-cellar/tools/winedb-validate.mjs file.jsonl [more.jsonl…]
// With no arguments it checks every data/winedb/src/*.jsonl file.
// Exits 1 on any error. Prints counts by file, type, tier and conf.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const TYPES = ['red', 'white', 'rose', 'sparkling', 'dessert', 'fortified', 'orange'];
export const TIERS = ['everyday', 'premium', 'fine', 'icon'];
export const CONF = ['high', 'medium', 'low'];
export const VQ = ['bordeaux_red', 'bordeaux_sweet', 'burgundy_red', 'burgundy_white', 'rhone_north',
  'rhone_south', 'champagne', 'piedmont', 'tuscany', 'rioja', 'ribera', 'napa_cab', 'german_riesling',
  'port', 'barossa'];
const KEYS = new Set(['id', 'producer', 'wine', 'aliases', 'country', 'region', 'appellation', 'type',
  'grapes', 'tier', 'nv', 'from', 'to', 'peak', 'vq', 'conf']);

const fold = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ').trim();
export const identity = (e) => `${fold(e.producer)}|${fold(e.wine)}|${e.type}`;

// Words an appellation may carry besides a place name: designations, quality
// levels, colours and linking words. Used to tell "Château-Grillet" (an
// appellation named like its estate) from "Vasse Felix Cabernet Sauvignon"
// (a label name typed into the appellation field).
const APP_WORDS = new Set(('doc docg do doca dop dopc dao igt igp aoc aop ac ava avas dac vdp vqa wo gi pdo pgi qba '
  + 'pago vino vinos de pagos classico superiore riserva reserva gran grand premier cru crus 1er village villages '
  + 'la le les l el lo il del della dei degli di d du des sur et e y and the of '
  + 'rouge blanc rose rosso bianco tinto blanco red white').split(' '));
const has = (hay, needle) => needle && ` ${hay} `.includes(` ${needle} `);
const rest = (hay, needle) => ` ${hay} `.replace(` ${needle} `, ' ').trim().split(' ').filter((t) => t && !APP_WORDS.has(t));

/** Rules about the appellation field that need only the entry itself. */
function checkAppellation(e) {
  const errs = [];
  if (typeof e.appellation !== 'string' || !e.appellation.trim()) return errs;
  if (/[;|]/.test(e.appellation)) errs.push('appellation holds a list');
  const a = fold(e.appellation);
  const p = fold(e.producer || '');
  // An estate-named appellation (Château-Grillet, Dominio de Valdepusa DO) is
  // fine; the producer name plus other words is a label name, not a place.
  if (has(a, p) && rest(a, p).length) errs.push('appellation contains the producer name');
  return errs;
}

/**
 * The appellation must not contain the wine name, unless the wine is named
 * after its place (Pauillac, "Clisson" in Muscadet Sèvre et Maine Clisson,
 * Sassicaia in Bolgheri Sassicaia DOC). A wine counts as named after its place
 * when every other word of the appellation is a designation word or a word of
 * another producer's appellation or region. Needs the whole table, so it runs
 * in validateFiles. Returns [{ e, where }] of the offenders.
 */
export function appellationWineClashes(items) {
  const places = new Map(); // place word -> Set of producers using it
  for (const { e } of items) {
    for (const s of [e.appellation, e.region]) {
      if (typeof s !== 'string') continue;
      for (const t of fold(s).split(' ')) {
        if (!t) continue;
        if (!places.has(t)) places.set(t, new Set());
        places.get(t).add(fold(e.producer || ''));
      }
    }
  }
  const out = [];
  for (const it of items) {
    const { e } = it;
    if (typeof e.appellation !== 'string' || !e.wine) continue;
    const a = fold(e.appellation);
    const w = fold(e.wine);
    if (!has(a, w)) continue;
    const p = fold(e.producer || '');
    const foreign = rest(a, w).filter((t) => {
      const users = places.get(t);
      return !users || ![...users].some((u) => u !== p);
    });
    if (foreign.length) out.push(it);
  }
  return out;
}

export function checkEntry(e) {
  const errs = [];
  const str = (k, max = 120, req = true) => {
    if (e[k] == null) { if (req) errs.push(`missing ${k}`); return; }
    if (typeof e[k] !== 'string') errs.push(`${k} not a string`);
    else if (e[k].length > max) errs.push(`${k} too long`);
    else if (req && k !== 'wine' && !e[k].trim()) errs.push(`${k} empty`);
  };
  if (!e || typeof e !== 'object' || Array.isArray(e)) return ['not an object'];
  for (const k of Object.keys(e)) if (!KEYS.has(k)) errs.push(`unknown key ${k}`);
  if (typeof e.id !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(e.id) || e.id.length > 90) errs.push('bad id');
  str('producer'); str('wine'); str('country', 40); str('region', 60); str('appellation', 80, false);
  if (!TYPES.includes(e.type)) errs.push(`bad type ${e.type}`);
  if (!TIERS.includes(e.tier)) errs.push(`bad tier ${e.tier}`);
  if (!CONF.includes(e.conf)) errs.push(`bad conf ${e.conf}`);
  if (e.nv != null && e.nv !== true) errs.push('nv must be true or absent');
  if (e.vq != null && !VQ.includes(e.vq)) errs.push(`bad vq ${e.vq}`);
  for (const k of ['aliases', 'grapes']) {
    if (e[k] == null) continue;
    if (!Array.isArray(e[k]) || e[k].length > 12 || e[k].some((x) => typeof x !== 'string' || !x.trim() || x.length > 80)) errs.push(`bad ${k}`);
  }
  const int = (v) => Number.isInteger(v);
  if (!int(e.from) || e.from < 0 || e.from > 40) errs.push('bad from');
  if (!int(e.to) || e.to < 1 || e.to > 100) errs.push('bad to');
  if (int(e.from) && int(e.to) && e.to <= e.from) errs.push('to must be > from');
  if (e.peak != null) {
    const p = e.peak;
    if (!Array.isArray(p) || p.length !== 2 || !int(p[0]) || !int(p[1]) || p[0] < e.from || p[1] > e.to || p[1] < p[0]) errs.push('bad peak');
  }
  if (e.tier === 'everyday' && int(e.to) && e.to > 15 && e.type !== 'fortified') errs.push('everyday wine with to > 15: check');
  errs.push(...checkAppellation(e));
  if (e.tier === 'everyday' && e.type === 'sparkling'
    && (fold(e.region || '') === 'champagne' || /^champagne( aoc)?$/.test(fold(e.appellation || '')))) {
    errs.push('Champagne is never everyday');
  }
  return errs;
}

export function validateFiles(files) {
  const ids = new Map();
  const idents = new Map();
  let errors = 0;
  const stats = [];
  const items = [];
  for (const f of files) {
    const lines = readFileSync(f, 'utf8').split('\n');
    const s = { file: f, n: 0, type: {}, tier: {}, conf: {} };
    lines.forEach((line, i) => {
      if (!line.trim()) return;
      const where = `${f}:${i + 1}`;
      let e;
      try { e = JSON.parse(line); } catch { console.error(`${where}: invalid JSON`); errors++; return; }
      const errs = checkEntry(e);
      if (ids.has(e.id)) errs.push(`duplicate id (also ${ids.get(e.id)})`);
      else ids.set(e.id, where);
      const ident = identity(e);
      if (idents.has(ident)) errs.push(`duplicate wine (also ${idents.get(ident)})`);
      else idents.set(ident, where);
      if (errs.length) { errors += errs.length; console.error(`${where}: ${errs.join('; ')}`); }
      items.push({ e, where });
      s.n++;
      for (const k of ['type', 'tier', 'conf']) s[k][e[k]] = (s[k][e[k]] || 0) + 1;
    });
    stats.push(s);
  }
  for (const { e, where } of appellationWineClashes(items)) {
    errors++;
    console.error(`${where}: appellation contains the wine name (${e.appellation} / ${e.wine})`);
  }
  return { errors, stats, total: ids.size };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let files = process.argv.slice(2);
  if (!files.length) {
    const src = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'winedb', 'src');
    files = readdirSync(src).filter((f) => f.endsWith('.jsonl') && f !== '00-example.jsonl').sort().map((f) => join(src, f));
  }
  const { errors, stats, total } = validateFiles(files);
  for (const s of stats) console.log(`${s.file}: ${s.n} wines  type ${JSON.stringify(s.type)}  tier ${JSON.stringify(s.tier)}  conf ${JSON.stringify(s.conf)}`);
  console.log(`total ${total} unique ids, ${errors} error(s)`);
  process.exit(errors ? 1 : 0);
}
