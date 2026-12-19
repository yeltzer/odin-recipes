// Label photo handling: resize, read text (on-device OCR or Claude vision),
// and turn the result into form fields.
import { WINE_TYPES } from './windows.js';

const TESSERACT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
const SDK_URL = 'https://esm.sh/@anthropic-ai/sdk@1.23.0';
const SDK_SCHEMA_URL = 'https://esm.sh/@anthropic-ai/sdk@1.23.0/helpers/beta/json-schema';

/** Downscale an image File/Blob to a JPEG data URL (max edge `max` px). */
export async function resizeImage(file, max = 1280, quality = 0.82) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Could not read that image.'));
      i.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ---------- On-device OCR ----------

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error('Could not load the OCR engine (are you offline?).'));
    document.head.appendChild(s);
  });
}

export async function ocrLabel(dataUrl, onProgress = () => {}) {
  await loadScript(TESSERACT_URL);
  const { data } = await window.Tesseract.recognize(dataUrl, 'eng', {
    logger: (m) => m.status === 'recognizing text' && onProgress(m.progress),
  });
  return { fields: parseLabelText(data.text), rawText: data.text };
}

// Vocabulary used to recognise label text.
const GRAPES = [
  'Cabernet Sauvignon', 'Cabernet Franc', 'Merlot', 'Pinot Noir', 'Syrah', 'Shiraz', 'Grenache', 'Garnacha',
  'Tempranillo', 'Sangiovese', 'Nebbiolo', 'Malbec', 'Zinfandel', 'Primitivo', 'Carmenère', 'Mourvèdre',
  'Gamay', 'Barbera', 'Dolcetto', 'Aglianico', 'Petite Sirah', 'Pinotage', 'Chardonnay', 'Sauvignon Blanc',
  'Riesling', 'Pinot Grigio', 'Pinot Gris', 'Chenin Blanc', 'Viognier', 'Gewürztraminer', 'Albariño',
  'Grüner Veltliner', 'Sémillon', 'Semillon', 'Vermentino', 'Moscato', 'Muscat', 'Marsanne', 'Roussanne',
  'Torrontés', 'Verdejo', 'Furmint',
];
const REGIONS = [
  ['Barolo', 'Piedmont', 'Italy'], ['Barbaresco', 'Piedmont', 'Italy'], ['Brunello di Montalcino', 'Tuscany', 'Italy'],
  ['Chianti Classico', 'Tuscany', 'Italy'], ['Chianti', 'Tuscany', 'Italy'], ['Bolgheri', 'Tuscany', 'Italy'],
  ['Amarone', 'Veneto', 'Italy'], ['Valpolicella', 'Veneto', 'Italy'], ['Prosecco', 'Veneto', 'Italy'],
  ['Pauillac', 'Bordeaux', 'France'], ['Margaux', 'Bordeaux', 'France'], ['Saint-Julien', 'Bordeaux', 'France'],
  ['Saint-Estèphe', 'Bordeaux', 'France'], ['Pomerol', 'Bordeaux', 'France'], ['Saint-Émilion', 'Bordeaux', 'France'],
  ['Pessac-Léognan', 'Bordeaux', 'France'], ['Sauternes', 'Bordeaux', 'France'], ['Haut-Médoc', 'Bordeaux', 'France'],
  ['Médoc', 'Bordeaux', 'France'], ['Bordeaux', 'Bordeaux', 'France'],
  ['Gevrey-Chambertin', 'Burgundy', 'France'], ['Vosne-Romanée', 'Burgundy', 'France'], ['Chambolle-Musigny', 'Burgundy', 'France'],
  ['Meursault', 'Burgundy', 'France'], ['Puligny-Montrachet', 'Burgundy', 'France'], ['Chassagne-Montrachet', 'Burgundy', 'France'],
  ['Pommard', 'Burgundy', 'France'], ['Volnay', 'Burgundy', 'France'], ['Chablis', 'Burgundy', 'France'],
  ['Bourgogne', 'Burgundy', 'France'], ['Beaujolais', 'Beaujolais', 'France'], ['Morgon', 'Beaujolais', 'France'],
  ['Châteauneuf-du-Pape', 'Rhône', 'France'], ['Hermitage', 'Rhône', 'France'], ['Côte-Rôtie', 'Rhône', 'France'],
  ['Côtes du Rhône', 'Rhône', 'France'], ['Gigondas', 'Rhône', 'France'], ['Condrieu', 'Rhône', 'France'],
  ['Sancerre', 'Loire', 'France'], ['Vouvray', 'Loire', 'France'], ['Chinon', 'Loire', 'France'], ['Muscadet', 'Loire', 'France'],
  ['Champagne', 'Champagne', 'France'], ['Alsace', 'Alsace', 'France'], ['Provence', 'Provence', 'France'],
  ['Rioja', 'Rioja', 'Spain'], ['Ribera del Duero', 'Castilla y León', 'Spain'], ['Priorat', 'Catalonia', 'Spain'], ['Cava', 'Catalonia', 'Spain'],
  ['Douro', 'Douro', 'Portugal'], ['Porto', 'Douro', 'Portugal'], ['Madeira', 'Madeira', 'Portugal'], ['Vinho Verde', 'Minho', 'Portugal'],
  ['Mosel', 'Mosel', 'Germany'], ['Rheingau', 'Rheingau', 'Germany'], ['Pfalz', 'Pfalz', 'Germany'], ['Wachau', 'Wachau', 'Austria'],
  ['Napa Valley', 'California', 'USA'], ['Sonoma', 'California', 'USA'], ['Paso Robles', 'California', 'USA'],
  ['Willamette Valley', 'Oregon', 'USA'], ['Columbia Valley', 'Washington', 'USA'], ['Walla Walla', 'Washington', 'USA'],
  ['Barossa', 'South Australia', 'Australia'], ['McLaren Vale', 'South Australia', 'Australia'], ['Margaret River', 'Western Australia', 'Australia'],
  ['Marlborough', 'Marlborough', 'New Zealand'], ['Central Otago', 'Central Otago', 'New Zealand'],
  ['Mendoza', 'Mendoza', 'Argentina'], ['Maipo', 'Maipo Valley', 'Chile'], ['Stellenbosch', 'Western Cape', 'South Africa'],
  ['Tokaj', 'Tokaj', 'Hungary'],
];
const PRODUCER_WORDS = /\b(ch[âa]teau|domaine|dom\.|clos|maison|bodegas?|tenuta|cantina|castello|fattoria|weingut|quinta|estate|winery|cellars|vineyards?|wines)\b/i;
const NOISE = /\b(appellation|contr[ôo]l[ée]e|protegida|d\.?o\.?c\.?g?|mis en bouteille|bottled by|produce of|product of|contains sulfites|alc\.?|vol\.?|\d+\s?ml|\d+(\.\d+)?\s?%|grand vin|red wine|white wine|vin rouge|vin blanc)\b/i;

const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Heuristically map raw label text to wine fields. */
export function parseLabelText(text) {
  const out = {};
  const flat = text.replace(/\s+/g, ' ');
  const n = norm(flat);

  const years = [...flat.matchAll(/\b(19[4-9]\d|20[0-4]\d)\b/g)].map((m) => Number(m[1]))
    .filter((y) => y <= new Date().getFullYear());
  if (years.length) out.vintage = years.sort((a, b) => b - a)[0];

  const grape = GRAPES.find((g) => n.includes(norm(g)));
  if (grape) out.varietal = grape;

  const region = REGIONS.find(([name]) => n.includes(norm(name)));
  if (region) {
    out.appellation = region[0];
    out.region = region[1];
    out.country = region[2];
  }

  const size = flat.match(/\b(375|500|750|1500|3000)\s?ml\b|\b(1[.,]5)\s?l\b/i);
  if (size) out.sizeMl = size[1] ? Number(size[1]) : 1500;

  out.type = guessType(n, out);

  const lines = text.split(/\n+/).map((l) => l.replace(/[^\p{L}\p{N}'’&.\- ]/gu, ' ').replace(/\s+/g, ' ').trim())
    .filter((l) => l.length >= 3 && /\p{L}{3}/u.test(l) && !NOISE.test(l));
  const producerLine = lines.find((l) => PRODUCER_WORDS.test(l));
  if (producerLine) out.producer = titleCase(producerLine);
  else if (lines.length) out.producer = titleCase([...lines].sort((a, b) => capsRatio(b) - capsRatio(a))[0]);
  const nameLine = lines.find((l) => titleCase(l) !== out.producer && !/^\d+$/.test(l) && l.length <= 40
    && !(out.appellation && norm(l) === norm(out.appellation)));
  if (nameLine) out.name = titleCase(nameLine);
  return out;
}

function capsRatio(s) {
  const letters = s.replace(/[^\p{L}]/gu, '');
  if (!letters) return 0;
  return (letters.replace(/[^\p{Lu}]/gu, '').length / letters.length) * Math.min(1, letters.length / 8);
}

function titleCase(s) {
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/(^|[\s\-'])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
}

export function guessType(n, f = {}) {
  if (/champagne|prosecco|cava|cremant|spumante|sekt|brut|sparkling|petillant|franciacorta/.test(n)) return 'Sparkling';
  if (/\bport\b|porto|madeira|sherry|jerez|marsala|fortified/.test(n)) return 'Fortified';
  if (/sauternes|tokaj|ice ?wine|eiswein|late harvest|vendange tardive|auslese|passito|dessert/.test(n)) return 'Dessert';
  if (/\brose\b|rosado|rosato/.test(n)) return 'Rosé';
  if (/orange wine|skin contact|ramato/.test(n)) return 'Orange';
  const whites = /chardonnay|sauvignon blanc|riesling|pinot gri|chenin|viognier|gewurz|albarin|gruner|semillon|vermentino|blanc\b|bianco|blanco|weiss|chablis|meursault|montrachet|sancerre|vouvray|muscadet|condrieu|white/;
  if (whites.test(n)) return 'White';
  if (f.varietal || f.appellation || /rouge|rosso|tinto|\bred\b/.test(n)) return 'Red';
  return 'Red';
}

// ---------- Claude vision ----------

const LABEL_SCHEMA = {
  type: 'object',
  properties: {
    producer: { type: 'string', description: 'Winery / producer, e.g. "Château Margaux". Empty string if unknown.' },
    wine_name: { type: 'string', description: 'Cuvée or wine name, excluding the producer. Empty string if none.' },
    vintage: { type: 'integer', description: 'Vintage year, or 0 for non-vintage / not visible.' },
    wine_type: { type: 'string', enum: WINE_TYPES },
    varietal: { type: 'string', description: 'Grape(s), e.g. "Nebbiolo" or "Cabernet Sauvignon, Merlot". Empty if unknown.' },
    appellation: { type: 'string', description: 'Appellation / sub-region on the label. Empty if none.' },
    region: { type: 'string', description: 'Wider region, e.g. "Bordeaux", "Napa Valley". Empty if unknown.' },
    country: { type: 'string' },
    size_ml: { type: 'integer', description: 'Bottle size in ml; 750 if not shown.' },
    drink_from_year: { type: 'integer', description: 'First year of the expected drinking window, or 0 if no informed estimate.' },
    drink_by_year: { type: 'integer', description: 'Last year of the expected drinking window, or 0 if no informed estimate.' },
    window_notes: { type: 'string', description: 'One short sentence on why that window (style, producer reputation, vintage quality).' },
    estimated_value_usd: { type: 'integer', description: 'Typical current retail price in USD for this wine and vintage, or 0 if unsure.' },
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
  },
  required: ['producer', 'wine_name', 'vintage', 'wine_type', 'varietal', 'appellation', 'region', 'country',
    'size_ml', 'drink_from_year', 'drink_by_year', 'window_notes', 'estimated_value_usd', 'confidence'],
  additionalProperties: false,
};

const PROMPT = `This is a photo of a wine bottle label. Read the label and identify the wine.
Fill in every field. Use only what is on the label for producer, wine name, vintage and size; you may use
your wine knowledge for grape, region, the drinking window and a typical retail value.
For the drinking window, give the years a knowledgeable sommelier would suggest for this producer and vintage
(not just the style average). If the photo is not a wine label, set confidence to "low" and leave text fields empty.`;

/**
 * Read a label with Claude vision. The API key stays in this browser and is
 * sent only to api.anthropic.com.
 */
export async function claudeReadLabel(dataUrl, apiKey, model = 'claude-opus-5-5') {
  const [{ default: Anthropic }, { betaJSONSchemaOutputFormat }] = await Promise.all([
    import(/* @vite-ignore */ SDK_URL),
    import(/* @vite-ignore */ SDK_SCHEMA_URL),
  ]);
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  const [, mediaType, data] = dataUrl.match(/^data:(image\/[a-z]+);base64,(.*)$/) || [];
  if (!data) throw new Error('Unsupported image format.');

  const response = await client.beta.messages.parse({
    model,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: betaJSONSchemaOutputFormat(LABEL_SCHEMA) },
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: mediaType, data } },
        { type: 'text', text: PROMPT },
      ],
    }],
  });

  if (response.stop_reason === 'refusal') throw new Error('Claude declined to read this image.');
  const r = response.parsed_output;
  if (!r) throw new Error('Claude did not return label details. Try a clearer photo.');
  return { fields: claudeToFields(r), raw: r };
}

export function claudeToFields(r) {
  const f = {
    producer: r.producer || '',
    name: r.wine_name || '',
    vintage: r.vintage > 0 ? r.vintage : '',
    type: WINE_TYPES.includes(r.wine_type) ? r.wine_type : 'Red',
    varietal: r.varietal || '',
    appellation: r.appellation || '',
    region: r.region || '',
    country: r.country || '',
    sizeMl: r.size_ml > 0 ? r.size_ml : 750,
  };
  if (r.drink_from_year > 0 && r.drink_by_year >= r.drink_from_year) {
    f.drinkFrom = r.drink_from_year;
    f.drinkBy = r.drink_by_year;
    f.windowNote = r.window_notes || '';
    f.windowSource = 'claude';
  }
  if (r.estimated_value_usd > 0) f.value = r.estimated_value_usd;
  f.confidence = r.confidence;
  return f;
}
