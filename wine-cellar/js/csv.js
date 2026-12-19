// CSV import/export. Import understands this app's own columns and the common
// column names used by CellarTracker, Vivino and InVintory exports.

export const EXPORT_COLUMNS = [
  ['producer', 'Producer'], ['name', 'Wine'], ['vintage', 'Vintage'], ['type', 'Type'],
  ['varietal', 'Varietal'], ['appellation', 'Appellation'], ['region', 'Region'], ['country', 'Country'],
  ['sizeMl', 'Size (ml)'], ['quantity', 'Quantity'], ['location', 'Location'], ['bin', 'Bin'],
  ['purchaseDate', 'Purchase Date'], ['purchasePrice', 'Price'], ['value', 'Value'],
  ['drinkFrom', 'Begin Consume'], ['drinkBy', 'End Consume'], ['score', 'Score'], ['notes', 'Notes'],
];

const ALIASES = {
  producer: ['producer', 'winery', 'maker', 'brand'],
  name: ['wine', 'wine name', 'name', 'cuvee', 'cuvée', 'designation', 'label'],
  vintage: ['vintage', 'year'],
  type: ['type', 'color', 'colour', 'category', 'wine type'],
  varietal: ['varietal', 'grape', 'grapes', 'variety', 'master varietal'],
  appellation: ['appellation', 'sub-region', 'subregion', 'sub region'],
  region: ['region'],
  country: ['country', 'locale'],
  sizeMl: ['size (ml)', 'size', 'bottle size', 'volume'],
  quantity: ['quantity', 'qty', 'bottles', 'count', 'user wine count', 'in cellar'],
  location: ['location', 'cellar', 'storage'],
  bin: ['bin', 'rack', 'slot', 'position'],
  purchaseDate: ['purchase date', 'purchased', 'date purchased', 'purchasedate'],
  purchasePrice: ['price', 'purchase price', 'cost', 'bottle price'],
  value: ['value', 'valuation', 'market value', 'current value'],
  drinkFrom: ['begin consume', 'beginconsume', 'drink from', 'drink window start', 'drinkfrom'],
  drinkBy: ['end consume', 'endconsume', 'drink by', 'drink window end', 'drinkby', 'drink until'],
  score: ['score', 'rating', 'my score', 'your rating'],
  notes: ['notes', 'note', 'tasting notes', 'comment', 'comments'],
};

export function toCSV(rows, columns = EXPORT_COLUMNS) {
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [columns.map((c) => esc(c[1])).join(','), ...rows.map((r) => columns.map((c) => esc(r[c[0]])).join(','))].join('\r\n');
}

/** RFC-4180-ish parser: quoted fields, escaped quotes, CRLF. */
export function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let q = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (c === '"') q = false; else field += c;
    } else if (c === '"') q = true;
    else if (c === ',' || c === '\t') { row.push(field); field = ''; } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((x) => x.trim() !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((x) => x.trim() !== '')) rows.push(row);
  return rows;
}

const TYPE_MAP = [
  [/spark|champ|bubbl|cava|prosecco/i, 'Sparkling'], [/ros[ée]|rosado|rosato|blush/i, 'Rosé'],
  [/fortif|port|sherry|madeira/i, 'Fortified'], [/dessert|sweet/i, 'Dessert'], [/orange|amber/i, 'Orange'],
  [/white|blanc|bianco/i, 'White'], [/red|rouge|rosso|tinto/i, 'Red'],
];

/** Convert parsed CSV rows (first row = header) into wine objects. */
export function rowsToWines(rows) {
  if (rows.length < 2) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const idx = {};
  for (const [field, names] of Object.entries(ALIASES)) {
    const i = header.findIndex((h) => names.includes(h));
    if (i >= 0) idx[field] = i;
  }
  return rows.slice(1).map((r) => {
    const w = {};
    for (const [field, i] of Object.entries(idx)) {
      const v = (r[i] ?? '').trim();
      if (v !== '') w[field] = v;
    }
    for (const f of ['vintage', 'quantity', 'sizeMl', 'purchasePrice', 'value', 'drinkFrom', 'drinkBy', 'score']) {
      if (w[f] != null) {
        const n = parseFloat(String(w[f]).replace(/[^0-9.\-]/g, ''));
        w[f] = Number.isFinite(n) ? n : '';
      }
    }
    if (String(w.vintage) === '' || w.vintage === 1001 || w.vintage === 0) w.vintage = ''; // CellarTracker uses 1001 for NV
    if (w.sizeMl && w.sizeMl < 20) w.sizeMl = Math.round(w.sizeMl * 1000); // "1.5" litres
    if (w.drinkFrom === 9999) w.drinkFrom = '';
    if (w.drinkBy === 9999) w.drinkBy = '';
    if (w.type) w.type = (TYPE_MAP.find(([re]) => re.test(w.type)) || [null, 'Red'])[1];
    if (w.quantity == null || w.quantity === '') w.quantity = 1;
    return w;
  }).filter((w) => w.producer || w.name);
}
