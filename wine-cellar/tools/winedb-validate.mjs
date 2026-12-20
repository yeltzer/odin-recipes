#!/usr/bin/env node
// Validates wine reference source files (JSON Lines). Usage:
//   node wine-cellar/tools/winedb-validate.mjs file.jsonl [more.jsonl…]
// Exits 1 on any error. Prints counts by file, type, tier and conf.
import { readFileSync } from 'node:fs';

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
  return errs;
}

export function validateFiles(files) {
  const ids = new Map();
  const idents = new Map();
  let errors = 0;
  const stats = [];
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
      s.n++;
      for (const k of ['type', 'tier', 'conf']) s[k][e[k]] = (s[k][e[k]] || 0) + 1;
    });
    stats.push(s);
  }
  return { errors, stats, total: ids.size };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const files = process.argv.slice(2);
  if (!files.length) { console.error('usage: winedb-validate.mjs file.jsonl…'); process.exit(2); }
  const { errors, stats, total } = validateFiles(files);
  for (const s of stats) console.log(`${s.file}: ${s.n} wines  type ${JSON.stringify(s.type)}  tier ${JSON.stringify(s.tier)}  conf ${JSON.stringify(s.conf)}`);
  console.log(`total ${total} unique ids, ${errors} error(s)`);
  process.exit(errors ? 1 : 0);
}
