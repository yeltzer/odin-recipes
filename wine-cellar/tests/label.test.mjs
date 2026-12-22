// Label reading: OCR text parser, Claude result mapping, error messages, pure helpers.
// Run with: node --test wine-cellar/tests/*.test.mjs
//
// The Claude request is tested against a stand-in SDK. To also run it against the real
// @anthropic-ai/sdk (offline, with a canned fetch), install it somewhere and point at it:
//   ANTHROPIC_SDK_DIR=/path/to/node_modules/@anthropic-ai/sdk node --test wine-cellar/tests/label.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import {
  parseLabelText, guessType, claudeToFields, claudeReadLabel, friendlyClaudeError, LabelError,
  snapSize, fitWithin, grayscaleStretch, splitDataUrl, titleCase, imageFileProblem,
  ocrLabel, terminateOcr, OCR_TIMEOUTS, withTimeout, withStallTimeout,
  adaptiveThreshold, invertPixels, isDarkLabel, confidentText, ocrPlan, OCR_PASSES,
} from '../js/label.js';

const NOW = new Date(2026, 11, 20);
const parse = (text) => parseLabelText(text, NOW);

/** Assert that `actual` has every key/value in `expected` (and that keys mapped to undefined are absent). */
function like(actual, expected, label) {
  for (const [k, v] of Object.entries(expected)) {
    assert.deepEqual(actual[k], v, `${label}: ${k} was ${JSON.stringify(actual[k])}, expected ${JSON.stringify(v)}\n  full: ${JSON.stringify(actual)}`);
  }
}

// ---------- parseLabelText: realistic OCR output ----------

const LABELS = [
  ['Bordeaux, all caps, legal lines',
    'GRAND VIN\nCHATEAU MONTROSE\nSAINT-ESTEPHE\nAPPELLATION SAINT-ESTEPHE CONTROLEE\n2010\n750 ml 13.5% vol',
    { producer: 'Château Montrose', vintage: 2010, appellation: 'Saint-Estèphe', region: 'Bordeaux', country: 'France', sizeMl: 750, type: 'Red', name: undefined }],
  ['US label on one line',
    'Napa Valley Cabernet Sauvignon 2019 Silver Oak',
    { producer: 'Silver Oak', vintage: 2019, appellation: 'Napa Valley', varietal: 'Cabernet Sauvignon', country: 'USA', type: 'Red' }],
  ['US label with bottler address (Oakville is the winery address, not the appellation)',
    'SILVER OAK\nNAPA VALLEY\nCABERNET SAUVIGNON\n2019\nPRODUCED AND BOTTLED BY SILVER OAK CELLARS, OAKVILLE, CA\nALC. 14.2% BY VOL. 750ML',
    { producer: 'Silver Oak', appellation: 'Napa Valley', vintage: 2019, sizeMl: 750, name: undefined }],
  ['founding year before the vintage',
    'ESTABLISHED 1855\nBERINGER\nPRIVATE RESERVE\nNapa Valley\nCabernet Sauvignon\n2016',
    { producer: 'Beringer', name: 'Private Reserve', vintage: 2016 }],
  ['1855 classification is not a vintage',
    '| CHATEAU PICHON |\nGrand Cru Classé en 1855\nPAUILLAC\nAppellation Pauillac Contrôlée\n2015\nMis en bouteille au château\n75cl',
    { producer: 'Château Pichon', vintage: 2015, appellation: 'Pauillac', sizeMl: 750 }],
  ['Italian DOCG with bottler line',
    "GAJA\nBARBARESCO\nDenominazione di Origine Controllata e Garantita\n2017\nImbottigliato all'origine da Gaja, Barbaresco, Italia\n14% vol 750 ml e",
    { producer: 'Gaja', appellation: 'Barbaresco', region: 'Piedmont', country: 'Italy', vintage: 2017, type: 'Red', name: undefined }],
  ['German Prädikat with A.P.Nr. digits',
    'WEINGUT DR. LOOSEN\nRiesling Spätlese\nMosel\n2019\nQualitätswein mit Prädikat\nA.P.Nr. 2 576 162 012 20\nGutsabfüllung\n8% vol 750ml',
    { producer: 'Weingut Dr Loosen', varietal: 'Riesling', name: 'Spätlese', appellation: 'Mosel', vintage: 2019, type: 'White' }],
  ['German GG, litres with decimal comma',
    'Weingut Robert Weil\nKiedrich Gräfenberg\nRiesling Trocken\nRheingau\nGrosses Gewächs\n2018\nErzeugerabfüllung\n13 % vol 0,75 l\nAP Nr 32 068 001 19',
    { producer: 'Weingut Robert Weil', sizeMl: 750, vintage: 2018, appellation: 'Rheingau', type: 'White' }],
  ['Spanish Reserva, producer without a marker word',
    'MARQUES DE MURRIETA\nRIOJA\nRESERVA\nDENOMINACION DE ORIGEN CALIFICADA\n2018\nEMBOTELLADO POR BODEGAS MARQUES DE MURRIETA S.A.',
    { producer: 'Marqués de Murrieta', name: 'Reserva', appellation: 'Rioja', country: 'Spain', vintage: 2018 }],
  ['Spanish Gran Reserva, region word inside the producer',
    'LA RIOJA ALTA S.A.\nGran Reserva 904\nRioja\nDenominación de Origen Calificada\n2011\nfundada en 1890',
    { producer: 'La Rioja Alta', name: 'Gran Reserva', appellation: 'Rioja', vintage: 2011 }],
  ['Champagne NV with founding year',
    'MOET & CHANDON\nIMPERIAL\nBRUT\nCHAMPAGNE\nN.V.\nEST. 1743',
    { producer: 'Moet & Chandon', name: 'Imperial Brut', type: 'Sparkling', vintage: undefined, sizeMl: undefined }],
  ['Champagne "Fondée en"',
    'VEUVE CLICQUOT\nPONSARDIN\nCHAMPAGNE\nBRUT\nFondée en 1772\nREIMS FRANCE',
    { producer: 'Veuve Clicquot', type: 'Sparkling', vintage: undefined, country: 'France' }],
  ['Champagne, producer only in the "Élaboré par" line and in big print',
    'LOUIS ROEDERER\nCRISTAL\nCHAMPAGNE\n2014\nBRUT\nElaboré par Louis Roederer Reims France',
    { producer: 'Louis Roederer', name: 'Cristal Brut', vintage: 2014, type: 'Sparkling' }],
  ['old test: Bollinger',
    'Bollinger\nChampagne\nSpecial Cuvée Brut',
    { producer: 'Bollinger', name: 'Special Cuvée Brut', type: 'Sparkling' }],
  ['lowercase OCR, accents missing, Burgundy premier cru',
    'domaine leflaive\npuligny-montrachet\n1er cru\nles pucelles\n2020\nmis en bouteille au domaine',
    { producer: 'Domaine Leflaive', name: 'Les Pucelles 1er Cru', appellation: 'Puligny-Montrachet', region: 'Burgundy', type: 'White', vintage: 2020 }],
  ['OCR confetti and a half bottle',
    "ee. a~ |\nCHATEAU d'YQUEM\nLur-Saluces\nSAUTERNES\n2009\n375 ml",
    { producer: 'Château d’Yquem', sizeMl: 375, type: 'Dessert', appellation: 'Sauternes', vintage: 2009 }],
  ['letters read inside the year and words',
    'chateau  lynch-bages\npauillac\ngrand vin\n2O18\nmis en boutei11e au chateau\n75 cl',
    { producer: 'Château Lynch-Bages', vintage: 2018, name: undefined, sizeMl: 750 }],
  ['phone number and website line',
    'CHATEAU MARGAUX\nPREMIER GRAND CRU CLASSE\nMARGAUX\n2005\nTel: +33 5 57 88 83 83 www.chateau-margaux.com',
    { producer: 'Château Margaux', appellation: 'Margaux', vintage: 2005, name: 'Premier Grand Cru Classé' }],
  ['"CHATEAU" printed on its own line above the name',
    'CHATEAU\nPALMER\nMARGAUX\nSociete Civile du Chateau Palmer 33460 Margaux France\n2012',
    { producer: 'Château Palmer', appellation: 'Margaux', vintage: 2012, name: undefined }],
  ['US health warning ignored',
    'Kistler\nChardonnay\nSonoma Coast\n2021\nGOVERNMENT WARNING: (1) ACCORDING TO THE SURGEON GENERAL, WOMEN SHOULD NOT DRINK ALCOHOLIC BEVERAGES DURING PREGNANCY\nCONTAINS SULFITES',
    { producer: 'Kistler', varietal: 'Chardonnay', appellation: 'Sonoma Coast', type: 'White', vintage: 2021, name: undefined }],
  ['Super Tuscan IGT (broad region, no appellation)',
    'Tignanello\nToscana\nIndicazione Geografica Tipica\nMarchesi Antinori\n2019',
    { producer: 'Marchesi Antinori', name: 'Tignanello', region: 'Tuscany', appellation: undefined, country: 'Italy' }],
  ['region name that is part of a producer name',
    'Vega Sicilia\nUnico\nRibera del Duero\n2011\nGran Reserva',
    { producer: 'Vega Sicilia', name: 'Unico Gran Reserva', appellation: 'Ribera del Duero', country: 'Spain' }],
  ['rosé from Provence',
    "Whispering Angel\nCôtes de Provence\nRosé\n2023\nCaves d'Esclans",
    { producer: 'Caves d’Esclans', name: 'Whispering Angel', type: 'Rosé', appellation: 'Côtes de Provence' }],
  ['"Since" year and Spanish Reserva',
    'Since 1890\nTorres\nGran Coronas\nPenedès\nReserva\n2018',
    { producer: 'Torres', name: 'Gran Coronas Reserva', vintage: 2018, appellation: 'Penedès' }],
  ['vintage port: bottling year is not the vintage',
    "TAYLOR'S\nVINTAGE PORT\n2017\nBottled in 2019\nProduct of Portugal",
    { producer: "Taylor's", name: 'Vintage Port', vintage: 2017, type: 'Fortified', country: 'Portugal' }],
  ['"Vintage 2017" beats other years; Portuguese particle',
    'quinta do noval\nporto\nvintage 2017\nProduct of Portugal',
    { producer: 'Quinta do Noval', vintage: 2017, type: 'Fortified', appellation: 'Porto' }],
  ['blend percentages',
    'Ridge\nMonte Bello\nSanta Cruz Mountains\n2019\nCabernet Sauvignon 74%, Merlot 20%, Petit Verdot 6%',
    { producer: 'Ridge', name: 'Monte Bello', varietal: 'Cabernet Sauvignon, Merlot, Petit Verdot', region: 'California' }],
  ['bottle number and edition size are not vintages',
    'Bottle No 2013 of 6000\nChateau Xavier\n2010',
    { producer: 'Chateau Xavier', vintage: 2010 }],
  ['altitude is not a vintage',
    'ALTITUDE 2000 m\nBodega Catena Zapata\nMalbec\nMendoza\n2019',
    { producer: 'Bodega Catena Zapata', varietal: 'Malbec', vintage: 2019, country: 'Argentina' }],
  ['bottler line with a title word',
    "BAROLO\n2016\nimbottigliato all'origine dal viticoltore Bartolo Mascarello Barolo Italia",
    { producer: 'Bartolo Mascarello', appellation: 'Barolo', vintage: 2016 }],
  ['grape inside an appellation name',
    "Braida\nBarbera d'Asti\nBricco dell'Uccellone\n2016",
    { producer: 'Braida', appellation: "Barbera d'Asti", varietal: 'Barbera', type: 'Red' }],
  ['no false grape from "Vino Nobile di Montepulciano"',
    'Avignonesi\nVino Nobile di Montepulciano\n2018',
    { varietal: undefined, appellation: 'Vino Nobile di Montepulciano', region: 'Tuscany' }],
  ['magnum by name, Saint-Émilion abbreviation',
    'Chateau Angelus\nSt-Emilion Grand Cru\nMagnum\n2015',
    { producer: 'Château Angelus', appellation: 'Saint-Émilion Grand Cru', sizeMl: 1500, name: undefined }],
  ['Chateau Cheval Blanc is red',
    'Chateau Cheval Blanc\nSaint-Emilion Grand Cru\n2010',
    { producer: 'Château Cheval Blanc', type: 'Red' }],
  ['"CHATEAU MARGAUX" keeps the region word in the house name',
    'CHATEAU MARGAUX\n2015',
    { producer: 'Château Margaux', appellation: 'Margaux' }],
  ['article starts a name',
    'Le Pin\nPomerol\n2015',
    { producer: 'Le Pin', appellation: 'Pomerol' }],
  ['dessert by classification',
    'Hugel\nGewurztraminer\nAlsace\nVendange Tardive\n2015',
    { producer: 'Hugel', varietal: 'Gewürztraminer', type: 'Dessert', name: 'Vendange Tardive' }],
  ['abbreviation kept in a producer name',
    'dr konstantin frank\nriesling\nfinger lakes\ndry\n2022',
    { producer: 'Dr Konstantin Frank', type: 'White', region: 'New York' }],
  ['Napa split across lines by OCR',
    'Opus One\n2018\nNapa\nValley\nRed Wine',
    { producer: 'Opus One', appellation: 'Napa Valley', vintage: 2018, type: 'Red' }],
  ['one-letter OCR misreads in long words',
    'CHATFAU LATOUR\nPAUILLAG\nAPPELLATION PAUILLAC CONTROLFE\n2O10',
    { producer: 'Château Latour', appellation: 'Pauillac', vintage: 2010, name: undefined }],
  ['misread legal line and debris next to numbers',
    'MARQUES DE MURRIETA\nRIOJA\nRESERVA\nDENOMINACION DE ORIGEN CALIFIGADA\n2018\n750 tal 14% vol',
    { producer: 'Marqués de Murrieta', name: 'Reserva', vintage: 2018 }],
  ['country only from "Product of"',
    'Bodega Garzón\nTannat\n2020\nProduct of Uruguay',
    { producer: 'Bodega Garzón', varietal: 'Tannat', country: 'Uruguay' }],
];

for (const [label, text, expected] of LABELS) {
  test(`parseLabelText: ${label}`, () => like(parse(text), expected, label));
}

// Real on-device OCR output (Tesseract, six languages) of synthetic label photos: rotated,
// blurred, JPEG-compressed, unevenly lit. Expected fields are what the label says.
const OCR_SAMPLES = JSON.parse(readFileSync(new URL('./fixtures/labels/ocr-samples.json', import.meta.url), 'utf8'));
for (const { label, text, expected } of OCR_SAMPLES) {
  const want = Object.fromEntries(Object.entries(expected).map(([k, v]) => [k, v ?? undefined]));
  test(`parseLabelText on OCR output: ${label}`, () => like(parse(text), want, label));
}

test('parseLabelText: German labels get their umlauts and ß back, other names keep theirs', () => {
  like(parse('WEINGUT MAXIMIN GRÜNHAUS\nAbtsberg Riesling Spétlese\nMosel\n2019\nQualititswein mit Prädikat\nGuisabfiillung'),
    { name: 'Abtsberg Riesling Spätlese', varietal: 'Riesling', vintage: 2019, country: 'Germany', type: 'White' }, 'Spétlese');
  like(parse('EGON MULLER\nScharzhofberger Riesling Spatlese\nMosel\n2019\nQualitatswein mit Pradikat'),
    { producer: 'Egon Müller', name: 'Scharzhofberger Riesling Spätlese' }, 'no umlauts read');
  // Outside a German-language context nothing is "corrected".
  like(parse('Domaine Muller\nAlsace\nRiesling\n2020'), { producer: 'Domaine Muller' }, 'Alsace');
  like(parse('Chateau Montelena\nNapa Valley\nChardonnay\n2021'), { producer: 'Chateau Montelena' }, 'US château');
  like(parse('CHATEAU MONTELENA\nCALISTOGA\n2021'), { producer: 'Chateau Montelena' }, 'US château, caps');
});

test('parseLabelText: the appellation a legal line states beats one inside the house name', () => {
  like(parse('DOMAINE DE LA ROMANÉE-\nCONTI\nÉCHÉZEAUX\nAPPELLATION ÉCHÉZEAUX GRAND CRU CONTRÔLÉE\n2018'),
    { producer: 'Domaine de la Romanée-Conti', appellation: 'Échezeaux', name: 'Échezeaux Grand Cru', vintage: 2018 }, 'DRC');
  like(parse('Denomi-\nnazione di Origine Controllata\nBAROLO\nGiacomo Conterno\n2015'), { appellation: 'Barolo', producer: 'Giacomo Conterno' }, 'word split');
});

test('parseLabelText: non-label text yields nothing but a default type', () => {
  assert.deepEqual(parse('random photo text\nthe quick brown fox'), { type: 'Red' });
  assert.deepEqual(parse(''), { type: 'Red' });
  assert.deepEqual(parse('   \n\n  |||  ~~ '), { type: 'Red' });
  assert.deepEqual(parseLabelText(undefined, NOW), { type: 'Red' });
});

test('parseLabelText: long back-label prose stays fast and does not become the name', () => {
  const prose = 'This wine was aged for eighteen months in French oak barrels and shows notes of cassis, cedar and tobacco. '.repeat(30);
  const t0 = performance.now();
  const f = parse(`Chateau Example\nPauillac\n2016\n${prose}`);
  assert.ok(performance.now() - t0 < 500, 'parse took too long');
  assert.equal(f.producer, 'Château Example');
  assert.equal(f.name, undefined);
});

test('parseLabelText: future years are not vintages', () => {
  assert.equal(parse('Chateau Futur\n2031').vintage, undefined);
  assert.equal(parse('Chateau Present\n2026').vintage, 2026);
});

test('parseLabelText: years glued to other numbers (phone, postcode, ranges) are ignored', () => {
  assert.equal(parse('Domaine X\nTél 03 80 21 2015 44').vintage, undefined);
  assert.equal(parse('Domaine X\n1855-2005 anniversary').vintage, undefined);
  assert.equal(parse('Domaine X\nDisgorged 2021\n2012').vintage, 2012);
  assert.equal(parse('Weingut Y\nseit 1650\n2019').vintage, 2019);
  assert.equal(parse('Bodega Z\ndesde 1898\n2016').vintage, 2016);
  assert.equal(parse('Cantina W\ndal 1880\n2015').vintage, 2015);
  assert.equal(parse('Maison V\ndepuis 1731\n2014').vintage, 2014);
});

test('parseLabelText: sizes in ml, cl and litres snap to form sizes', () => {
  assert.equal(parse('Domaine X\n37,5 cl').sizeMl, 375);
  assert.equal(parse('Domaine X\n1.5L').sizeMl, 1500);
  assert.equal(parse('Domaine X\n150cl').sizeMl, 1500);
  assert.equal(parse('Domaine X\n3 L').sizeMl, 3000);
  assert.equal(parse('Domaine X\n700 ml').sizeMl, 750);
  assert.equal(parse('Domaine X\nDouble Magnum').sizeMl, 3000);
  assert.equal(parse('Domaine X\n13.5% vol').sizeMl, undefined);
});

// ---------- guessType ----------

test('guessType covers styles, colour words and grape colours', () => {
  const cases = [
    ['Champagne Brut', 'Sparkling'], ['Cava Brut Nature', 'Sparkling'], ['Crémant de Loire', 'Sparkling'],
    ["Moscato d'Asti", 'Sparkling'], ["Barbera d'Asti", 'Red'], ['Prosecco Superiore', 'Sparkling'],
    ['Vintage Port', 'Fortified'], ['Fino Sherry', 'Fortified'], ['10 Year Old Tawny', 'Fortified'],
    ['Sauternes', 'Dessert'], ['Tokaji Aszú 5 Puttonyos', 'Dessert'], ['Eiswein', 'Dessert'], ['Tokaji Furmint Dry', 'White'],
    ['Rosé', 'Rosé'], ['Tavel', 'Rosé'], ['Château La Rose Figeac', 'Red'], ['Gruaud Larose', 'Red'],
    ['Orange wine, skin contact', 'Orange'],
    ['Sancerre Rouge', 'Red'], ['Rioja Blanco', 'White'], ['Bianco', 'White'], ['Château Cheval Blanc', 'Red'],
    ['Chablis', 'White'], ['Meursault', 'White'], ['Barolo', 'Red'], ['', 'Red'],
  ];
  for (const [text, want] of cases) assert.equal(guessType(text), want, text);
  assert.equal(guessType('Domaine X', { varietal: 'Riesling' }), 'White');
  assert.equal(guessType('Domaine X', { varietal: 'Pinot Noir, Chardonnay' }), 'Red');
  assert.equal(guessType('Domaine X', { appellation: 'Puligny-Montrachet' }), 'White');
});

// ---------- small helpers ----------

test('titleCase fixes all-caps and all-lowercase OCR, leaves mixed case', () => {
  assert.equal(titleCase('CHATEAU DE LA GARDINE'), 'Chateau de la Gardine');
  assert.equal(titleCase("barbera d'asti"), "Barbera d'Asti");
  assert.equal(titleCase("TAYLOR'S"), "Taylor's");
  assert.equal(titleCase('McLaren Vale'), 'McLaren Vale');
  assert.equal(titleCase('SAINT-JULIEN'), 'Saint-Julien');
});

test('snapSize picks the nearest bottle size the form offers', () => {
  assert.deepEqual([700, 720, 750, 1000, 1500, 0, -5, 'x', 187, 5000].map(snapSize), [750, 750, 750, 750, 1500, 750, 750, 750, 187, 6000]);
});

test('fitWithin never upscales and keeps aspect ratio', () => {
  assert.deepEqual(fitWithin(4032, 3024, 1280), { width: 1280, height: 960 });
  assert.deepEqual(fitWithin(800, 600, 1280), { width: 800, height: 600 });
  assert.deepEqual(fitWithin(3024, 4032, 640), { width: 480, height: 640 });
});

test('grayscaleStretch makes a low-contrast image full range and opaque', () => {
  // Pixels between gray 100 and 140, half transparent.
  const px = new Uint8ClampedArray(400 * 4);
  for (let i = 0; i < 400; i++) px.set([100 + (i % 41), 100 + (i % 41), 100 + (i % 41), 128], i * 4);
  grayscaleStretch(px);
  let min = 255;
  let max = 0;
  for (let i = 0; i < px.length; i += 4) {
    assert.equal(px[i], px[i + 1]);
    assert.equal(px[i + 3], 255);
    min = Math.min(min, px[i]);
    max = Math.max(max, px[i]);
  }
  assert.ok(min <= 10 && max >= 245, `range ${min}-${max}`);
  // A flat image is left flat (no divide-by-zero).
  const flat = new Uint8ClampedArray([50, 50, 50, 255, 50, 50, 50, 255]);
  grayscaleStretch(flat);
  assert.equal(flat[0], 50);
});

// ---------- On-device OCR start-up (fake Tesseract global) ----------

test('withTimeout passes results through and rejects late promises with the given error', async () => {
  assert.equal(await withTimeout(Promise.resolve(7), 50, () => new Error('late')), 7);
  await assert.rejects(withTimeout(new Promise(() => {}), 10, () => new Error('late')), /late/);
});

test('ocrLabel fails with a timeout (and stops the half-started worker) when language data never arrives, then retries; a blank first pass is read again', async () => {
  const saved = { T: globalThis.Tesseract, W: globalThis.Worker, t: { ...OCR_TIMEOUTS } };
  const spawned = [];
  globalThis.Worker = class { constructor(url) { this.url = url; spawned.push(this); } terminate() { this.terminated = true; } };
  let calls = 0;
  const psm = [];
  const recognized = [];
  globalThis.Tesseract = {
    createWorker() {
      calls++;
      new globalThis.Worker('tesseract-worker.js'); // tesseract.js spawns its Web Worker synchronously
      if (calls === 1) return new Promise(() => {}); // a blocked language-data host: never settles
      return Promise.resolve({
        setParameters: async (p) => { if (p.tessedit_pageseg_mode) psm.push(p.tessedit_pageseg_mode); },
        // First pass (auto layout) finds nothing; the single-block retry reads the label.
        recognize: async (img, opts) => {
          recognized.push(opts);
          return { data: { text: recognized.length === 1 ? '' : 'CHATEAU MONTROSE\nSAINT-ESTEPHE\n2010' } };
        },
        terminate: async () => {},
      });
    },
  };
  OCR_TIMEOUTS.firstStartMs = OCR_TIMEOUTS.cachedStartMs = 30;
  try {
    const progress = [];
    await assert.rejects(ocrLabel('data:image/jpeg;base64,AAAA', (p) => progress.push(p)),
      (err) => err instanceof LabelError && err.code === 'timeout' && /didn’t start/.test(err.message));
    assert.ok(progress.length > 0, 'progress was reported before failing');
    assert.equal(spawned[0].terminated, true, 'the stuck worker was terminated');
    // The failure isn't cached: the next scan starts the engine again and works.
    const res = await ocrLabel('data:image/jpeg;base64,AAAA');
    assert.equal(calls, 2);
    assert.equal(res.fields.producer, 'Château Montrose');
    assert.equal(res.fields.vintage, 2010);
    assert.deepEqual(recognized, [{ rotateAuto: true }, { rotateAuto: true }], 'straightened, and retried when nothing was read');
    // Start-up sets auto layout, each pass sets its own mode, and auto layout is restored at the end.
    assert.deepEqual(psm, ['3', '3', '6', '3'], 'retry as one text block, then back to auto layout');
  } finally {
    await terminateOcr();
    Object.assign(OCR_TIMEOUTS, saved.t);
    globalThis.Tesseract = saved.T;
    globalThis.Worker = saved.W;
  }
});

test('ocrLabel fails promptly (not after the timeout) when a language download fails', async () => {
  const saved = { T: globalThis.Tesseract, t: { ...OCR_TIMEOUTS } };
  let opts;
  globalThis.Tesseract = {
    createWorker(langs, oem, o) {
      opts = o;
      // tesseract.js reports the failed fetch to errorHandler and never settles createWorker.
      setTimeout(() => o.errorHandler('Error: Network error while fetching eng.traineddata.gz. Response code: 503'), 5);
      return new Promise(() => {});
    },
  };
  OCR_TIMEOUTS.firstStartMs = OCR_TIMEOUTS.cachedStartMs = 60_000;
  try {
    const t0 = Date.now();
    await assert.rejects(ocrLabel('data:image/jpeg;base64,AAAA'),
      (err) => err instanceof LabelError && err.code === 'offline' && /language data/.test(err.message));
    assert.ok(Date.now() - t0 < 5000, 'failed without waiting for the start-up timeout');
    assert.match(opts.workerPath, /\/vendor\/tesseract\.js-5\.1\.1\/worker\.min\.js$/, 'worker is the vendored copy');
    assert.match(opts.corePath, /\/vendor\/tesseract\.js-core-5\.1\.1$/, 'core is the vendored copy');
    assert.equal(opts.workerBlobURL, false);
  } finally {
    await terminateOcr();
    Object.assign(OCR_TIMEOUTS, saved.t);
    globalThis.Tesseract = saved.T;
  }
});

test('splitDataUrl accepts Claude image types only', () => {
  assert.deepEqual(splitDataUrl('data:image/jpeg;base64,AAAA'), { mediaType: 'image/jpeg', data: 'AAAA' });
  assert.equal(splitDataUrl('data:image/jpg;base64,AAAA').mediaType, 'image/jpeg');
  assert.throws(() => splitDataUrl('data:image/heic;base64,AAAA'), (e) => e instanceof LabelError && e.code === 'image');
  assert.throws(() => splitDataUrl('blob:http://x/1'), LabelError);
  assert.throws(() => splitDataUrl(''), LabelError);
});

test('imageFileProblem rejects non-images, empty and huge files', () => {
  assert.match(imageFileProblem(null), /No photo/);
  assert.match(imageFileProblem({ type: 'application/pdf', size: 10 }), /isn’t an image/);
  assert.match(imageFileProblem({ type: 'image/jpeg', size: 0 }), /empty/);
  assert.match(imageFileProblem({ type: 'image/jpeg', size: 70 * 1024 * 1024 }), /too large/);
  assert.equal(imageFileProblem({ type: 'image/jpeg', size: 2e6 }), '');
  assert.equal(imageFileProblem({ type: '', name: 'IMG_1.HEIC', size: 2e6 }), '');
});

// ---------- claudeToFields ----------

const RIDGE = {
  is_wine_label: true, producer: 'Ridge', wine_name: 'Monte Bello', vintage: 2019, wine_type: 'Red', varietal: 'Cabernet Sauvignon',
  appellation: 'Santa Cruz Mountains', region: 'California', country: 'USA', size_ml: 750,
  drink_from_year: 2027, drink_by_year: 2050, window_notes: 'Needs time.', estimated_value_usd: 250, confidence: 'high',
};

test('claudeToFields maps a full answer', () => {
  const f = claudeToFields(RIDGE, NOW);
  assert.deepEqual(f, {
    producer: 'Ridge', name: 'Monte Bello', vintage: 2019, type: 'Red', varietal: 'Cabernet Sauvignon',
    appellation: 'Santa Cruz Mountains', region: 'California', country: 'USA', sizeMl: 750,
    drinkFrom: 2027, drinkBy: 2050, windowNote: 'Needs time.', windowSource: 'claude', value: 250, confidence: 'high',
  });
});

test('claudeToFields discards implausible values', () => {
  const f = claudeToFields({ ...RIDGE, vintage: 2099, size_ml: 720, drink_from_year: 2040, drink_by_year: 2030, estimated_value_usd: -3, wine_type: 'rose', confidence: 'certain', producer: '  Ridge  ' }, NOW);
  assert.equal(f.vintage, '');
  assert.equal(f.sizeMl, 750);
  assert.equal(f.drinkFrom, undefined);
  assert.equal(f.value, undefined);
  assert.equal(f.type, 'Rosé');
  assert.equal(f.confidence, 'low');
  assert.equal(f.producer, 'Ridge');
  // Unknown type: fall back to a guess from the other fields.
  assert.equal(claudeToFields({ ...RIDGE, wine_type: 'Bubbly', varietal: 'Chardonnay', wine_name: 'Brut' }, NOW).type, 'Sparkling');
});

test('claudeToFields: a non-label photo gives empty fields and no window or price', () => {
  const f = claudeToFields({
    is_wine_label: false, producer: '', wine_name: '', vintage: 0, wine_type: 'Red', varietal: '', appellation: '', region: '',
    country: '', size_ml: 750, drink_from_year: 2025, drink_by_year: 2030, window_notes: 'Guess', estimated_value_usd: 20, confidence: 'low',
  }, NOW);
  assert.equal(f.confidence, 'low');
  assert.equal(f.producer, '');
  assert.equal(f.drinkFrom, undefined);
  assert.equal(f.value, undefined);
  // Missing / malformed answer doesn't throw.
  assert.equal(claudeToFields({}, NOW).confidence, 'low');
  assert.equal(claudeToFields(undefined, NOW).sizeMl, 750);
});

// ---------- friendlyClaudeError ----------

// Stand-ins shaped like the SDK's error hierarchy (statics on the default export).
class APIError extends Error { constructor(status, message, extra = {}) { super(message); this.status = status; Object.assign(this, extra); } }
class APIConnectionError extends APIError { constructor(m = 'Connection error.') { super(undefined, m); } }
class APIConnectionTimeoutError extends APIConnectionError { constructor() { super('Request timed out.'); } }
class APIUserAbortError extends APIError { constructor() { super(undefined, 'Request was aborted.'); } }
class AuthenticationError extends APIError { constructor(m) { super(401, m); } }
class PermissionDeniedError extends APIError { constructor(m) { super(403, m); } }
class NotFoundError extends APIError { constructor(m) { super(404, m); } }
class RateLimitError extends APIError { constructor(m) { super(429, m); } }
class BadRequestError extends APIError { constructor(m, extra) { super(400, m, extra); } }
class InternalServerError extends APIError {}
class OverloadedError extends InternalServerError { constructor(m) { super(529, m); } }
const FakeSDK = { APIError, APIConnectionError, APIConnectionTimeoutError, APIUserAbortError, AuthenticationError,
  PermissionDeniedError, NotFoundError, RateLimitError, BadRequestError, InternalServerError, OverloadedError };

test('friendlyClaudeError maps typed SDK errors to actionable messages', () => {
  const code = (err, opts) => friendlyClaudeError(err, FakeSDK, opts).code;
  assert.equal(code(new AuthenticationError('invalid x-api-key')), 'auth');
  assert.equal(code(new PermissionDeniedError('nope')), 'permission');
  assert.equal(code(new NotFoundError('model: x')), 'model');
  assert.equal(code(new RateLimitError('slow down')), 'rate_limit');
  assert.equal(code(new OverloadedError('Overloaded')), 'overloaded');
  assert.equal(code(new InternalServerError(500, 'boom')), 'server');
  assert.equal(code(new APIConnectionTimeoutError()), 'timeout');
  assert.equal(code(new APIConnectionError(), { online: true }), 'network');
  assert.equal(code(new APIConnectionError(), { online: false }), 'offline');
  assert.equal(code(new APIUserAbortError()), 'aborted');
  assert.equal(code(new BadRequestError('x', { type: 'billing_error' })), 'billing');
  assert.equal(code(new BadRequestError('Your credit balance is too low', { apiMessage: 'Your credit balance is too low to access the API.' })), 'billing');
  assert.equal(code(new BadRequestError('bad', { apiMessage: 'Could not process image' })), 'image');
  const bad = friendlyClaudeError(new BadRequestError('bad', { apiMessage: 'max_tokens: too large.' }), FakeSDK);
  assert.equal(bad.code, 'bad_request');
  assert.match(bad.message, /max_tokens: too large$/);
  assert.match(friendlyClaudeError(new NotFoundError('m'), FakeSDK, { model: 'claude-x' }).message, /claude-x/);
});

test('friendlyClaudeError works from status codes alone and keeps the cause', () => {
  const plain = Object.assign(new Error('x'), { status: 401 });
  const e = friendlyClaudeError(plain);
  assert.equal(e.code, 'auth');
  assert.equal(e.cause, plain);
  assert.equal(friendlyClaudeError({ status: 529 }).code, 'overloaded');
  assert.equal(friendlyClaudeError({ status: 503 }).code, 'server');
  assert.equal(friendlyClaudeError(new TypeError('Failed to fetch'), {}, { online: true }).code, 'network');
  assert.equal(friendlyClaudeError(new Error('Failed to parse structured output: x')).code, 'parse');
  const already = new LabelError('m', 'refusal');
  assert.equal(friendlyClaudeError(already), already);
  // Messages never end with a period: the app appends its own sentence.
  for (const s of [401, 403, 404, 429, 500, 529]) assert.doesNotMatch(friendlyClaudeError({ status: s }).message, /\.$/);
});

// ---------- claudeReadLabel with a stand-in SDK ----------

const PARSED = { ...RIDGE };
function fakeSdk({ response, error } = {}) {
  const calls = [];
  class Anthropic {
    constructor(opts) { this.opts = opts; calls.push({ ctor: opts }); }
    get beta() {
      return { messages: { parse: async (params, reqOpts) => {
        calls.push({ params, reqOpts });
        if (error) throw error;
        return response ?? { stop_reason: 'end_turn', parsed_output: PARSED, content: [] };
      } } };
    }
  }
  Object.assign(Anthropic, FakeSDK);
  return { calls, sdk: { Anthropic, betaJSONSchemaOutputFormat: (schema) => ({ type: 'json_schema', schema }) } };
}

test('claudeReadLabel sends the verified request shape', async () => {
  const { calls, sdk } = fakeSdk();
  const ctrl = new AbortController();
  const res = await claudeReadLabel('data:image/jpeg;base64,QUJD', ' sk-test ', undefined, { sdk, signal: ctrl.signal });
  assert.equal(res.fields.producer, 'Ridge');
  const [{ ctor }, { params, reqOpts }] = calls;
  assert.equal(ctor.apiKey, 'sk-test');
  assert.equal(ctor.dangerouslyAllowBrowser, true);
  assert.equal(params.model, 'claude-opus-5-5');
  assert.deepEqual(params.betas, ['server-side-fallback-2026-07-01']);
  assert.equal(params.fallbacks, 'default');
  assert.equal(params.output_config.effort, 'low');
  assert.equal(params.output_config.format.type, 'json_schema');
  assert.ok(params.output_config.format.schema.required.includes('is_wine_label'));
  assert.equal(params.max_tokens, 16000);
  for (const banned of ['temperature', 'top_p', 'top_k', 'thinking', 'system']) assert.equal(params[banned], undefined, banned);
  const [img, txt] = params.messages[0].content;
  assert.deepEqual(img, { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'QUJD' } });
  assert.equal(txt.type, 'text');
  assert.equal(params.messages.length, 1); // no assistant prefill
  assert.equal(reqOpts.signal, ctrl.signal);
});

test('claudeReadLabel turns refusals, truncation and SDK errors into LabelErrors', async () => {
  const run = (o) => claudeReadLabel('data:image/png;base64,QUJD', 'k', 'm', { sdk: fakeSdk(o).sdk });
  await assert.rejects(run({ response: { stop_reason: 'refusal', parsed_output: null } }), (e) => e.code === 'refusal');
  await assert.rejects(run({ response: { stop_reason: 'max_tokens', parsed_output: null } }), (e) => e.code === 'parse');
  await assert.rejects(run({ response: { stop_reason: 'end_turn', parsed_output: null } }), (e) => e.code === 'parse');
  await assert.rejects(run({ error: new AuthenticationError('invalid x-api-key') }), (e) => e instanceof LabelError && e.code === 'auth');
  await assert.rejects(run({ error: new RateLimitError('429') }), (e) => e.code === 'rate_limit');
  await assert.rejects(run({ error: new OverloadedError('529') }), (e) => e.code === 'overloaded');
  await assert.rejects(claudeReadLabel('data:image/png;base64,QUJD', '  ', 'm', { sdk: fakeSdk().sdk }), (e) => e.code === 'auth');
  await assert.rejects(claudeReadLabel('nope', 'k', 'm', { sdk: fakeSdk().sdk }), (e) => e.code === 'image');
});

// ---------- The real SDK, offline, with a canned fetch ----------
// Always against the vendored bundle the app loads (vendor/anthropic-sdk-1.23.0); also
// against an npm install of the SDK when ANTHROPIC_SDK_DIR is set.

test('vendored @anthropic-ai/sdk bundle: request body/headers and error classes', async () => {
  const { CLAUDE_SDK_URL } = await import('../js/label.js');
  assert.match(CLAUDE_SDK_URL, /^file:.*\/vendor\/anthropic-sdk-1\.23\.0\/sdk\.bundle\.mjs$/);
  const { default: Anthropic } = await import(CLAUDE_SDK_URL);
  const { betaJSONSchemaOutputFormat } = await import(new URL('../vendor/anthropic-sdk-1.23.0/json-schema.bundle.mjs', import.meta.url).href);
  await checkRealSdk({ Anthropic, betaJSONSchemaOutputFormat });
});

const SDK_DIR = process.env.ANTHROPIC_SDK_DIR;
test('real @anthropic-ai/sdk: request body/headers and error classes (set ANTHROPIC_SDK_DIR)', { skip: !SDK_DIR && 'ANTHROPIC_SDK_DIR not set' }, async () => {
  const { default: Anthropic } = await import(pathToFileURL(`${SDK_DIR}/index.mjs`).href);
  const { betaJSONSchemaOutputFormat } = await import(pathToFileURL(`${SDK_DIR}/helpers/beta/json-schema.mjs`).href);
  await checkRealSdk({ Anthropic, betaJSONSchemaOutputFormat });
});

async function checkRealSdk(sdk) {
  const seen = [];
  const reply = (status, body, headers = {}) => async (url, init) => {
    seen.push({ url: String(url), init });
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
  };
  const ok = reply(200, {
    id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason: 'end_turn', stop_sequence: null,
    content: [{ type: 'text', text: JSON.stringify(RIDGE) }], usage: { input_tokens: 10, output_tokens: 10 },
  });
  const res = await claudeReadLabel('data:image/jpeg;base64,QUJD', 'sk-test', undefined, { sdk, fetch: ok });
  assert.equal(res.fields.name, 'Monte Bello');
  const { url, init } = seen[0];
  assert.match(url, /\/v1\/messages(\?beta=true)?$/);
  const headers = new Headers(init.headers);
  // SDK 1.23 sends the key as a bearer token; older versions used x-api-key.
  assert.ok(headers.get('authorization') === 'Bearer sk-test' || headers.get('x-api-key') === 'sk-test');
  assert.match(headers.get('anthropic-beta'), /server-side-fallback-2026-07-01/);
  assert.equal(headers.get('anthropic-dangerous-direct-browser-access'), 'true');
  const body = JSON.parse(init.body);
  assert.equal(body.fallbacks, 'default');
  assert.equal(body.output_config.effort, 'low');
  assert.equal(body.output_config.format.type, 'json_schema');
  assert.equal(body.betas, undefined);

  const errBody = (type, message) => ({ type: 'error', error: { type, message } });
  const fails = async (status, body, want) => {
    await assert.rejects(
      claudeReadLabel('data:image/jpeg;base64,QUJD', 'sk-test', undefined, { sdk, fetch: reply(status, body, { 'retry-after-ms': '1', 'x-should-retry': 'false' }) }),
      (e) => { assert.equal(e.code, want, `${status}: ${e.message}`); return true; },
    );
  };
  await fails(401, errBody('authentication_error', 'invalid x-api-key'), 'auth');
  await fails(400, errBody('billing_error', 'Your credit balance is too low'), 'billing');
  await fails(404, errBody('not_found_error', 'model: nope'), 'model');
  await fails(429, errBody('rate_limit_error', 'Rate limited'), 'rate_limit');
  await fails(529, errBody('overloaded_error', 'Overloaded'), 'overloaded');
  await fails(500, errBody('api_error', 'Internal'), 'server');
  await assert.rejects(
    claudeReadLabel('data:image/jpeg;base64,QUJD', 'sk-test', undefined, { sdk, fetch: async () => { throw new TypeError('Failed to fetch'); } }),
    (e) => ['network', 'offline'].includes(e.code),
  );
  const refusal = reply(200, {
    id: 'msg_2', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason: 'refusal', stop_sequence: null,
    content: [], usage: { input_tokens: 10, output_tokens: 0 },
  });
  await assert.rejects(claudeReadLabel('data:image/jpeg;base64,QUJD', 'sk-test', undefined, { sdk, fetch: refusal }), (e) => e.code === 'refusal');
}

// ---------- Reading passes and their images ----------

/** w×h grayscale RGBA from f(x, y) → 0..255. */
function grayImage(w, h, f) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = f(x, y); d[i + 3] = 255; }
  return d;
}
const px = (d, w, x, y) => d[(y * w + x) * 4];

test('adaptiveThreshold keeps dark strokes on a shaded label and drops paper grain', () => {
  const w = 120;
  const h = 60;
  // Light falls off left to right (a curved bottle); a dark bar sits in each half; grain is ±6.
  const d = grayImage(w, h, (x, y) => {
    const paper = 235 - x; // 235 → 116
    const bar = y >= 25 && y < 35 && ((x >= 10 && x < 30) || (x >= 90 && x < 110));
    return bar ? paper - 70 : paper + (((x * 7 + y * 13) % 13) - 6);
  });
  adaptiveThreshold(d, w, h, { radius: 12 });
  assert.equal(px(d, w, 20, 30), 0, 'bar in the bright half');
  assert.equal(px(d, w, 100, 30), 0, 'bar in the dim half');
  assert.equal(px(d, w, 60, 10), 255, 'paper');
  assert.equal(px(d, w, 100, 10), 255, 'dim paper is still paper');
  let black = 0;
  for (let y = 0; y < 20; y++) for (let x = 0; x < w; x++) if (!px(d, w, x, y)) black++;
  assert.equal(black, 0, 'grain stays white');
  assert.ok([...d].every((v, i) => i % 4 === 3 ? v === 255 : v === 0 || v === 255));
});

test('invertPixels and isDarkLabel', () => {
  const dark = grayImage(50, 50, (x, y) => ((x + y) % 9 === 0 ? 220 : 25));
  assert.equal(isDarkLabel(dark, 50, 50), true);
  invertPixels(dark);
  assert.equal(px(dark, 50, 1, 1), 230);
  assert.equal(isDarkLabel(dark, 50, 50), false);
  assert.equal(isDarkLabel(grayImage(4, 4, () => 200), 4, 4), false);
});

test('confidentText drops unsure words, line by line (tesseract.js 5 block layout and flat lines)', () => {
  const line = (...words) => ({ words: words.map(([text, confidence]) => ({ text, confidence })) });
  const data = {
    text: 'all of it',
    blocks: [{ paragraphs: [{ lines: [line(['Duckhorn', 90], ['~', 95], ['Ez', 20]), line(['44', 30], ['A', 10]), line(['Howell', 60], ['Mountain', 70])] }] }],
  };
  assert.equal(confidentText(data, 45), 'Duckhorn\nHowell Mountain');
  assert.equal(confidentText(data, 0), 'all of it', 'no threshold: the whole text');
  assert.equal(confidentText({ lines: [line(['Opus', 80], ['One', 50])] }, 45), 'Opus One');
  assert.equal(confidentText({ text: 'plain' }, 45), 'plain', 'no layout: the text');
});

test('ocrPlan reads a dark label inverted early; every pass names a known mode', () => {
  assert.deepEqual(ocrPlan(false), ['auto', 'sparse', 'block', 'inverted']);
  assert.deepEqual(ocrPlan(true).slice(0, 2), ['auto', 'inverted']);
  for (const k of [...ocrPlan(true), ...ocrPlan(false)]) assert.ok(OCR_PASSES[k]?.psm, k);
  assert.equal(OCR_PASSES.sparse.psm, '11');
});

test('withStallTimeout waits while there is progress, fails when it stops or the cap is reached', async () => {
  let last = Date.now();
  const beat = setInterval(() => { last = Date.now(); }, 5);
  const slow = new Promise((r) => setTimeout(() => r('done'), 120));
  assert.equal(await withStallTimeout(slow, { stallMs: 40, maxMs: 1000 }, () => last, () => new Error('stalled')), 'done');
  clearInterval(beat);
  await assert.rejects(withStallTimeout(new Promise(() => {}), { stallMs: 30, maxMs: 1000 }, () => 0, () => new Error('stalled')), /stalled/);
  const beat2 = setInterval(() => { last = Date.now(); }, 5);
  await assert.rejects(withStallTimeout(new Promise(() => {}), { stallMs: 40, maxMs: 80 }, () => last, () => new Error('cap')), /cap/);
  clearInterval(beat2);
});

test('ocrLabel with a score: tries further passes until a wine is named, keeps the best pass', async () => {
  const saved = globalThis.Tesseract;
  const TEXT = { 3: 'Duekhorn ZA', 11: 'DUCKHORN\nHOWELL MOUNTAIN\n2018', 6: 'never read' };
  let psm = '3';
  const seen = [];
  globalThis.Tesseract = {
    createWorker: async () => ({
      setParameters: async (p) => { if (p.tessedit_pageseg_mode) psm = p.tessedit_pageseg_mode; },
      recognize: async () => { seen.push(psm); return { data: { text: TEXT[psm], confidence: 80 } }; },
      terminate: async () => {},
    }),
  };
  try {
    const score = (t) => (/HOWELL/.test(t) ? 0.95 : /uekhorn/i.test(t) ? 0.5 : 0);
    const res = await ocrLabel('data:image/jpeg;base64,AAAA', () => {}, { score });
    assert.deepEqual(seen, ['3', '11'], 'stopped once the score was good');
    assert.equal(res.rawText, TEXT[11], 'the better pass is the one parsed');
    assert.deepEqual(res.texts, [TEXT[3], TEXT[11]]);
    assert.deepEqual(res.passes.map((p) => p.name), ['auto', 'sparse']);
    assert.equal(res.fields.vintage, 2018);
    // Nothing scores: every pass runs (within the budget), the most-read text wins.
    seen.length = 0;
    const all = await ocrLabel('data:image/jpeg;base64,AAAA', () => {}, { score: () => 0 });
    assert.deepEqual(seen, ['3', '11', '6', '11']);
    assert.equal(all.rawText, TEXT[11]);
    // Over budget after the first pass: no more passes.
    seen.length = 0;
    await ocrLabel('data:image/jpeg;base64,AAAA', () => {}, { score: () => 0, budgetMs: -1 });
    assert.deepEqual(seen, ['3']);
  } finally {
    await terminateOcr();
    globalThis.Tesseract = saved;
  }
});
