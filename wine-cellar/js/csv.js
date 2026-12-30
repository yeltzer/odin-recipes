// CSV import/export.
// Import understands this app's own columns and the column names used by
// CellarTracker, Vivino and InVintory exports and ordinary spreadsheets:
// comma, semicolon, tab or pipe delimited; UTF-8, UTF-16 or Windows-1252;
// European decimals ("12,50 €"); dates in most common formats.
// Export guards against spreadsheet formula injection.
import { cleanWineFields, classifyType, normalizeDate, cleanText } from './sanitize.js';

export const EXPORT_COLUMNS = [
  ['producer', 'Producer'], ['name', 'Wine'], ['vintage', 'Vintage'], ['type', 'Type'],
  ['varietal', 'Varietal'], ['appellation', 'Appellation'], ['region', 'Region'], ['country', 'Country'],
  ['sizeMl', 'Size (ml)'], ['quantity', 'Quantity'], ['location', 'Location'], ['bin', 'Bin'],
  ['purchaseDate', 'Purchase Date'], ['purchasePrice', 'Price'], ['value', 'Value'],
  ['drinkFrom', 'Begin Consume'], ['drinkBy', 'End Consume'], ['score', 'Score'], ['notes', 'Notes'],
];

/** Columns for exporting the history (consumed) list with toCSV. `size` is worked out by the caller (js/sizes.js): blank for 750 ml. */
export const HISTORY_EXPORT_COLUMNS = [
  ['date', 'Date'], ['wineLabel', 'Wine'], ['size', 'Size'], ['type', 'Type'], ['reason', 'Reason'], ['qty', 'Quantity'],
  ['rating', 'Rating'], ['occasion', 'Occasion'], ['paid', 'Price paid'], ['received', 'Price received (total)'], ['price', 'Value when opened'], ['notes', 'Notes'],
];

/** Header name → comparable key: lower case, no accents, letters and digits only. */
export const normHeader = (h) => String(h ?? '').replace(/^\uFEFF/, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]/g, '');

// Aliases in priority order: when a file has several matching columns, the first
// one with a value in that row wins. Matching uses normHeader on both sides.
const ALIASES = {
  producer: ['producer', 'winery', 'maker', 'brand', 'domaine', 'estate', 'producteur', 'produttore', 'productor', 'erzeuger', 'weingut'],
  name: ['wine', 'winename', 'name', 'cuvee', 'label', 'designation', 'wein', 'vin', 'vino'],
  vintage: ['vintage', 'year', 'millesime', 'jahrgang', 'annata', 'anada', 'vintageyear'],
  varietal: ['varietal', 'grape', 'grapes', 'variety', 'varieties', 'grapevariety', 'grapevarieties', 'mastervarietal', 'cepage', 'cepages', 'rebsorte'],
  appellation: ['appellation', 'subregion', 'aoc', 'ava', 'denomination'],
  region: ['region', 'regione'],
  country: ['country', 'pays', 'land', 'paese'],
  sizeMl: ['sizeml', 'size', 'bottlesize', 'volume', 'format', 'bottleformat', 'groesse', 'grosse'],
  quantity: ['quantity', 'qty', 'bottles', 'count', 'usercellarcount', 'incellar', 'bottlecount', 'numberofbottles', 'totalquantity', 'anzahl', 'quantite'],
  location: ['location', 'cellar', 'storage', 'cellarlocation', 'storagelocation', 'emplacement', 'lagerort', 'ubicacion'],
  bin: ['bin', 'rack', 'slot', 'position', 'shelf'],
  purchaseDate: ['purchasedate', 'purchased', 'datepurchased', 'dateacquired', 'acquired', 'acquireddate', 'deliverydate', 'dateadded', 'dateachat', 'datedachat', 'kaufdatum', 'scandate'],
  purchasePrice: ['price', 'purchaseprice', 'cost', 'bottleprice', 'priceperbottle', 'pricepaid', 'paid', 'wineprice', 'nativeprice', 'preis', 'prix'],
  value: ['value', 'valuation', 'marketvalue', 'currentvalue', 'estimatedvalue', 'avgvalue'],
  drinkFrom: ['beginconsume', 'drinkfrom', 'drinkwindowstart', 'drinkingwindowstart', 'drinkfromyear', 'drinkstart', 'readyfrom'],
  drinkBy: ['endconsume', 'drinkby', 'drinkwindowend', 'drinkingwindowend', 'drinkuntil', 'drinkbyyear', 'drinkend', 'drinkbefore'],
  drinkWindow: ['drinkingwindow', 'drinkwindow', 'window'],
  score: ['score', 'myscore', 'pscore', 'yourrating', 'myrating', 'rating', 'points', 'criticscore', 'ctscore', 'cscore', 'ct', 'communityscore', 'averagerating'],
  notes: ['notes', 'note', 'mynotes', 'tastingnotes', 'tastingnote', 'comment', 'comments', 'bottlenote', 'pnotes', 'yourreview', 'personalnote', 'review'],
  locale: ['locale'],
  iwine: ['iwine'],
};
// Every column that describes colour or style feeds the type classifier.
const TYPE_COLUMNS = ['type', 'winetype', 'color', 'colour', 'category', 'style', 'winecolor', 'winecolour', 'couleur', 'farbe', 'tipo'];

const ALIAS_KEYS = Object.fromEntries(Object.entries(ALIASES).map(([f, names]) => [f, names.map(normHeader)]));

// ---------- Export ----------

const FORMULA_START = /^[=+\-@\t\r]/;
const PLAIN_NEGATIVE = /^-\d+(?:[.,]\d+)?$/;

/**
 * Rows → CSV text. Strings that a spreadsheet would run as a formula
 * (starting with = + - @, tab or CR) are prefixed with an apostrophe;
 * parseCSV strips it again on import. A UTF-8 BOM is added by default so Excel
 * opens accented names correctly.
 */
export function toCSV(rows, columns = EXPORT_COLUMNS, { bom = true, delimiter = ',' } = {}) {
  const needsQuote = new RegExp(`["\\n\\r${delimiter === '\t' ? '\\t' : delimiter.replace(/[\\^$.*+?()[\]{}|-]/g, '\\$&')}]|^\\s|\\s$`);
  const esc = (v) => {
    if (v == null || (typeof v === 'number' && !Number.isFinite(v))) return '';
    let s = typeof v === 'string' ? v : String(v);
    if (typeof v !== 'number' && FORMULA_START.test(s) && !PLAIN_NEGATIVE.test(s)) s = `'${s}`;
    return needsQuote.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [columns.map((c) => esc(c[1])).join(delimiter), ...rows.map((r) => columns.map((c) => esc(r?.[c[0]])).join(delimiter))];
  return (bom ? '\uFEFF' : '') + lines.join('\r\n');
}

// ---------- Decoding ----------

/**
 * Bytes of a text file → string. Honours UTF-8/UTF-16 byte-order marks, spots
 * BOM-less UTF-16 (Excel "Unicode text"), and falls back to Windows-1252 when
 * the bytes aren't valid UTF-8 (older CellarTracker and Excel exports).
 */
export function decodeText(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const dec = (enc, b, fatal = false) => new TextDecoder(enc, { fatal }).decode(b);
  if (bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) return dec('utf-8', bytes.subarray(3));
  if (bytes[0] === 0xFF && bytes[1] === 0xFE) return dec('utf-16le', bytes.subarray(2));
  if (bytes[0] === 0xFE && bytes[1] === 0xFF) return dec('utf-16be', bytes.subarray(2));
  const n = Math.min(bytes.length, 4000);
  if (n >= 4) {
    let even = 0;
    let odd = 0;
    for (let i = 0; i < n; i++) if (bytes[i] === 0) { if (i % 2) odd++; else even++; }
    if (odd > n / 2 * 0.3 && even < odd / 10) return dec('utf-16le', bytes);
    if (even > n / 2 * 0.3 && odd < even / 10) return dec('utf-16be', bytes);
  }
  try {
    return dec('utf-8', bytes, true);
  } catch {
    return dec('windows-1252', bytes);
  }
}

/** Read an import File/Blob as text with encoding detection (use instead of file.text()). */
export async function readTextFile(file) {
  return decodeText(await file.arrayBuffer());
}

// ---------- Parsing ----------

const DELIMITERS = [',', ';', '\t', '|'];

/** Guess the delimiter from the first line, ignoring anything inside quotes. */
export function detectDelimiter(text) {
  const counts = Object.fromEntries(DELIMITERS.map((d) => [d, 0]));
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') q = !q;
    else if (!q && (c === '\n' || c === '\r')) break;
    else if (!q && c in counts) counts[c]++;
  }
  let best = ',';
  for (const d of DELIMITERS) if (counts[d] > counts[best]) best = d;
  return best;
}

/**
 * RFC 4180 parser with the usual real-world leniency: quoted fields may contain
 * delimiters, quotes ("") and line breaks; a quote in the middle of an unquoted
 * field is literal; CRLF, LF or CR line endings; BOM and blank lines ignored.
 * The delimiter is detected from the first line unless given (an Excel
 * "sep=;" first line is honoured). The returned array has a non-enumerable
 * `delimiter` property, which rowsToWines uses as a hint for European files.
 */
export function parseCSV(text, { delimiter } = {}) {
  text = String(text ?? '').replace(/^\uFEFF/, '').replace(/\u0000/g, '');
  const sep = text.match(/^sep=(.)\r?\n/i);
  if (sep) { delimiter = delimiter || sep[1]; text = text.slice(sep[0].length); }
  const d = delimiter || detectDelimiter(text);
  const rows = [];
  let row = [];
  let field = '';
  let q = false;
  let start = true; // at the start of a field
  const endRow = () => {
    row.push(field);
    if (row.some((x) => x.trim() !== '')) rows.push(row);
    row = [];
    field = '';
    start = true;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (c === '"') q = false; else field += c;
    } else if (c === '"' && start) { q = true; start = false; }
    else if (c === d) { row.push(field); field = ''; start = true; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      endRow();
    } else { field += c; start = false; }
  }
  if (field !== '' || row.length) endRow();
  Object.defineProperty(rows, 'delimiter', { value: d, enumerable: false });
  return rows;
}

/**
 * Parse a number written in US or European style: "$1,234.50", "12,50 €",
 * "1.234,56", "1 234,5", "CHF 1'200". `decimalComma` decides ambiguous cases
 * such as "1,250" (thousands in US files, 1.25 in semicolon-delimited files).
 * Returns NaN if there's no number.
 */
export function parseLocaleNumber(v, { decimalComma = false } = {}) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  if (typeof v !== 'string') return NaN;
  const s = v.replace(/[\s\u00A0\u202F']/g, '');
  const m = s.match(/[-\u2212]?\d[\d.,]*/);
  if (!m) return NaN;
  let num = m[0].replace('\u2212', '-').replace(/[.,]+$/, '');
  const hasDot = num.includes('.');
  const hasComma = num.includes(',');
  if (hasDot && hasComma) {
    num = num.lastIndexOf(',') > num.lastIndexOf('.') ? num.replace(/\./g, '').replace(',', '.') : num.replace(/,/g, '');
  } else if (hasComma) {
    const parts = num.split(',');
    if (parts.length > 2) num = parts.join('');
    else if (!decimalComma && /^-?\d{1,3},\d{3}$/.test(num)) num = parts.join('');
    else num = parts.join('.');
  } else if (hasDot) {
    const parts = num.split('.');
    if (parts.length > 2) num = parts.join('');
    else if (decimalComma && /^-?\d{1,3}\.\d{3}$/.test(num)) num = parts.join('');
  }
  const n = parseFloat(num);
  return Number.isFinite(n) ? n : NaN;
}

const NAMED_SIZES = [
  [/nebuchadnezzar|nabuchodonosor/, 15000], [/melchior|salomon/, 18000], [/balthazar|balthasar/, 12000],
  [/salmanazar/, 9000], [/methuselah|methusalem|mathusalem|imperial|imp[ée]riale/, 6000], [/rehoboam|r[ée]hoboam/, 4500],
  [/double\s*magnum|jeroboam|j[ée]roboam/, 3000], [/marie[- ]?jeanne/, 2250], [/magnum/, 1500],
  [/clavelin/, 620], [/jennie|jenny/, 500], [/half|demi|fillette|halbe/, 375], [/split|piccolo|quart/, 187],
  [/\b(litre|liter|liter)\b/, 1000], [/standard|bottle|regular/, 750],
];

/**
 * Bottle size → millilitres: "750ml", "75 cl", "1.5L", "1,5 l", "Magnum",
 * "Half bottle", "3.0L", bare numbers (≤ 20 = litres, ≤ 100 = cl, else ml).
 * Returns NaN if unrecognised.
 */
export function parseBottleSize(v) {
  if (typeof v === 'number') v = String(v);
  if (typeof v !== 'string' || !v.trim()) return NaN;
  const s = v.toLowerCase().trim();
  const m = s.match(/(\d+(?:[.,]\d+)?)\s*(ml|cl|dl|l|lt|ltr|litres?|liters?|oz)?\b/);
  if (m) {
    const n = parseFloat(m[1].replace(',', '.'));
    const unit = m[2] || '';
    let ml;
    if (unit === 'ml') ml = n;
    else if (unit === 'cl') ml = n * 10;
    else if (unit === 'dl') ml = n * 100;
    else if (unit === 'oz') ml = n * 29.5735;
    else if (unit) ml = n * 1000;
    else ml = n <= 20 ? n * 1000 : n <= 100 ? n * 10 : n;
    if (ml > 0) return Math.round(ml);
  }
  const named = NAMED_SIZES.find(([re]) => re.test(s));
  return named ? named[1] : NaN;
}

/** Vintage cell → year or '' for NV ("NV", "N.V.", CellarTracker's 1001, 0). */
export function parseVintage(v) {
  if (typeof v === 'number') return v >= 1800 && v <= 2100 ? Math.round(v) : '';
  if (typeof v !== 'string') return '';
  const m = v.match(/(?:^|\D)(1[89]\d\d|20\d\d|2100)(?:\D|$)/);
  return m ? Number(m[1]) : '';
}

/** A year from "2025", "2025-01-01", "01/01/2025"; '' for 9999 / 0 / blank. */
function parseYearCell(v) {
  const m = String(v).match(/(?:^|\D)(1[89]\d\d|2[0-2]\d\d)(?:\D|$)/);
  return m ? Number(m[1]) : '';
}

// Excel formula guard added by toCSV (or other tools) — undo on import.
const unguard = (s) => (/^'[=+\-@\t\r]/.test(s) ? s.slice(1) : s);

// Columns only CellarTracker or Vivino exports have, to label imported drinking
// windows ("Imported from CellarTracker"). Cellarbook's own export also uses
// "Begin Consume"/"End Consume", so those alone don't identify CellarTracker.
const CELLARTRACKER_COLUMNS = ['iwine', 'iinventory', 'locale', 'mastervarietal', 'pscore', 'cscore', 'ctscore', 'usercellarcount', 'pending'].map(normHeader);
const VIVINO_COLUMNS = ['scandate', 'regionalwinestyle', 'linktowine', 'labelimage', 'scanreviewlocation', 'winename'].map(normHeader);

/** 'CellarTracker', 'Vivino' or '' for a header row (already normHeader'd). */
export function detectExportSource(header) {
  const has = (k) => header.includes(k);
  const ct = CELLARTRACKER_COLUMNS.filter(has).length;
  const viv = VIVINO_COLUMNS.filter(has).length;
  if (has('iwine') || (ct >= 2 && (has('beginconsume') || has('endconsume')))) return 'CellarTracker';
  if (viv >= 2 || (has('scandate') && has('winery'))) return 'Vivino';
  return '';
}

/** Find the header row: the first of the first ten rows naming at least two known columns. */
function findHeader(rows) {
  const known = new Set([...Object.values(ALIAS_KEYS).flat(), ...TYPE_COLUMNS]);
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    if (rows[i].filter((h) => known.has(normHeader(h))).length >= 2) return i;
  }
  return 0;
}

/**
 * Convert parsed CSV rows (header row first, or within the first ten rows)
 * into clean wine objects (no ids or timestamps; the app adds those).
 * Options: `europe` (decimal commas and day-first dates; defaults to true for
 * semicolon-delimited files).
 */
export function rowsToWines(rows, { europe } = {}) {
  if (!Array.isArray(rows) || rows.length < 2) return [];
  const eu = europe ?? rows.delimiter === ';';
  const h = findHeader(rows);
  const header = rows[h].map(normHeader);
  const cols = {};
  for (const [field, keys] of Object.entries(ALIAS_KEYS)) {
    const list = [];
    for (const k of keys) header.forEach((name, i) => { if (name === k && !list.includes(i)) list.push(i); });
    if (list.length) cols[field] = list;
  }
  const importedFrom = detectExportSource(header);
  const typeCols = [];
  for (const k of TYPE_COLUMNS) header.forEach((name, i) => { if (name === k) typeCols.push(i); });

  const num = (s) => parseLocaleNumber(s, { decimalComma: eu });
  let wines = [];
  for (const r of rows.slice(h + 1)) {
    const cell = (i) => unguard(String(r[i] ?? '').trim());
    const get = (field) => {
      for (const i of cols[field] || []) { const v = cell(i); if (v !== '') return v; }
      return '';
    };
    const raw = {};
    for (const f of Object.keys(cols)) { const v = get(f); if (v !== '') raw[f] = v; }
    const w = {};
    for (const f of ['producer', 'name', 'varietal', 'appellation', 'region', 'country', 'location', 'bin', 'notes']) {
      if (raw[f] != null) w[f] = raw[f];
    }
    if (raw.locale) {
      // CellarTracker "Locale": "France, Burgundy, Côte de Nuits, Vosne-Romanée".
      const parts = raw.locale.split(',').map((x) => x.trim()).filter(Boolean);
      if (!w.country && parts[0]) w.country = parts[0];
      if (!w.region && parts[1]) w.region = parts[1];
      if (!w.appellation && parts.length > 2) w.appellation = parts[parts.length - 1];
    }
    // CellarTracker's "Wine" repeats the producer ("Ridge Monte Bello").
    if (w.producer && w.name) {
      if (w.name.toLowerCase() === w.producer.toLowerCase()) delete w.name;
      else if (w.name.toLowerCase().startsWith(`${w.producer.toLowerCase()} `)) w.name = w.name.slice(w.producer.length).trim();
    }
    if (raw.vintage != null) w.vintage = parseVintage(raw.vintage);
    const typeText = typeCols.map(cell).filter(Boolean);
    if (typeText.length) w.type = classifyType(...typeText) || 'Red';
    if (raw.sizeMl != null) { const s = parseBottleSize(raw.sizeMl); w.sizeMl = Number.isFinite(s) ? s : ''; }
    if (raw.quantity != null) { const q = num(raw.quantity); w.quantity = Number.isFinite(q) ? q : ''; }
    for (const f of ['purchasePrice', 'value', 'score']) {
      if (raw[f] != null) { const n = num(raw[f]); w[f] = Number.isFinite(n) ? n : ''; }
    }
    if (raw.purchaseDate != null) w.purchaseDate = normalizeDate(raw.purchaseDate, { dayFirst: eu });
    if (raw.drinkFrom != null) w.drinkFrom = parseYearCell(raw.drinkFrom);
    if (raw.drinkBy != null) w.drinkBy = parseYearCell(raw.drinkBy);
    if (raw.drinkWindow && w.drinkFrom == null && w.drinkBy == null) {
      // Vivino-style "2022 - 2030".
      const ys = raw.drinkWindow.match(/1[89]\d\d|2[0-2]\d\d/g);
      if (ys?.length >= 2) { w.drinkFrom = Number(ys[0]); w.drinkBy = Number(ys[1]); }
    }
    if (w.quantity == null || w.quantity === '') w.quantity = 1;
    const clean = cleanWineFields(w, { dateDayFirst: eu });
    if (!clean || !(clean.producer || clean.name)) continue;
    // Drop blanks the parser produced so missing columns stay missing.
    for (const k of Object.keys(clean)) if (clean[k] === '' && w[k] === undefined) delete clean[k];
    // A drinking window that came with the file is labelled as imported.
    if ((clean.drinkFrom != null && clean.drinkFrom !== '') || (clean.drinkBy != null && clean.drinkBy !== '')) {
      clean.windowSource = 'import';
      if (importedFrom) clean.windowImportedFrom = importedFrom;
    }
    if (raw.iwine) Object.defineProperty(clean, '_iwine', { value: raw.iwine, enumerable: false });
    wines.push(clean);
  }

  // CellarTracker "bottles" exports have one row per bottle and no quantity
  // column: fold rows for the same wine, size, purchase (price and date) and location into one record.
  if (cols.iwine && !cols.quantity) {
    const merged = new Map();
    for (const w of wines) {
      const key = w._iwine ? [w._iwine, w.location || '', w.sizeMl || 750, w.purchasePrice ?? '', w.purchaseDate || ''].join('\u0000') : Symbol('row');
      const prev = merged.get(key);
      if (!prev) { merged.set(key, w); continue; }
      prev.quantity += w.quantity;
      if (w.notes && !(prev.notes || '').split('\n').includes(w.notes)) prev.notes = prev.notes ? `${prev.notes}\n${w.notes}` : w.notes;
      if (w.bin && !(prev.bin || '').split(', ').includes(w.bin)) prev.bin = cleanText(prev.bin ? `${prev.bin}, ${w.bin}` : w.bin);
    }
    wines = [...merged.values()];
  }
  return wines;
}
