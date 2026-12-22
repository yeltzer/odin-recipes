// Run with: node --test wine-cellar/tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  detectExportSource,
  parseCSV, rowsToWines, toCSV, detectDelimiter, decodeText, parseLocaleNumber, parseBottleSize, parseVintage,
  HISTORY_EXPORT_COLUMNS, normHeader,
} from '../js/csv.js';
import { normalizeDate, classifyType } from '../js/sanitize.js';

const importCSV = (text, opts) => rowsToWines(parseCSV(text), opts);

// ---------- Parsing ----------

test('parses quoted fields containing delimiters, quotes and line breaks', () => {
  const rows = parseCSV('a,b,c\r\n"x, y","say ""hi""","line\nbreak"\n');
  assert.deepEqual(rows, [['a', 'b', 'c'], ['x, y', 'say "hi"', 'line\nbreak']]);
});

test('a quote inside an unquoted field is literal', () => {
  assert.deepEqual(parseCSV('a,b\n12" bottle,x')[1], ['12" bottle', 'x']);
});

test('ignores BOM, blank lines and trailing empty lines; handles CR-only endings', () => {
  const rows = parseCSV('\uFEFFProducer,Wine\r\n\r\nRidge,Monte Bello\r\n\r\n\r\n');
  assert.deepEqual(rows, [['Producer', 'Wine'], ['Ridge', 'Monte Bello']]);
  assert.deepEqual(parseCSV('a,b\r1,2\r'), [['a', 'b'], ['1', '2']]);
});

test('keeps empty trailing fields', () => {
  assert.deepEqual(parseCSV('a,b,c\n1,,\n')[1], ['1', '', '']);
});

test('detects comma, semicolon, tab and pipe delimiters from the header line', () => {
  assert.equal(detectDelimiter('Producer,Wine,Vintage\n'), ',');
  assert.equal(detectDelimiter('Producteur;Vin;"Prix, TTC"\n1,2;3'), ';');
  assert.equal(detectDelimiter('Producer\tWine\tNotes, misc\n'), '\t');
  assert.equal(detectDelimiter('a|b|c'), '|');
  // A tab-delimited file keeps commas inside fields.
  assert.deepEqual(parseCSV('Producer\tWine\nRidge\tMonte Bello, Santa Cruz')[1], ['Ridge', 'Monte Bello, Santa Cruz']);
  // A comma file keeps tabs inside fields (the old parser split on both).
  assert.deepEqual(parseCSV('Producer,Wine\nRidge,Monte\tBello')[1], ['Ridge', 'Monte\tBello']);
});

test('honours an Excel "sep=" line', () => {
  const rows = parseCSV('sep=;\r\nProducer;Price\r\nA;12,50\r\n');
  assert.deepEqual(rows, [['Producer', 'Price'], ['A', '12,50']]);
  assert.equal(rows.delimiter, ';');
});

test('decodes UTF-8, UTF-8 BOM, UTF-16 LE/BE (with or without BOM) and Windows-1252', () => {
  const text = 'Producer,Wine\nChâteau Pétrus,Pomerol\n';
  const utf8 = new TextEncoder().encode(text);
  assert.equal(decodeText(utf8), text);
  assert.equal(decodeText(new Uint8Array([0xEF, 0xBB, 0xBF, ...utf8])), text);
  const le = new Uint8Array(text.length * 2);
  for (let i = 0; i < text.length; i++) { le[i * 2] = text.charCodeAt(i) & 0xff; le[i * 2 + 1] = text.charCodeAt(i) >> 8; }
  const be = le.map((_, i) => le[i % 2 ? i - 1 : i + 1]);
  assert.equal(decodeText(new Uint8Array([0xFF, 0xFE, ...le])), text);
  assert.equal(decodeText(le), text);
  assert.equal(decodeText(new Uint8Array([0xFE, 0xFF, ...be])), text);
  const latin1 = Uint8Array.from([...text].map((c) => c.charCodeAt(0))); // â = 0xE2, é = 0xE9
  assert.equal(decodeText(latin1), text);
  assert.equal(decodeText(latin1.buffer), text);
});

// ---------- Field parsing ----------

test('parses US and European numbers and currencies', () => {
  const cases = [
    ['$650.00', 650], ['12,50 €', 12.5], ['€ 12', 12], ['1.234,56', 1234.56], ['1,234.56', 1234.56],
    ['1 234,5', 1234.5], ['1\u00A0234,50 €', 1234.5], ["CHF 1'200.00", 1200], ['USD 45', 45], ['1,234', 1234],
    ['-3.5', -3.5], ['94+', 94], ['', NaN], ['n/a', NaN],
  ];
  for (const [s, n] of cases) assert.ok(Object.is(parseLocaleNumber(s), n) || parseLocaleNumber(s) === n, `${s} → ${parseLocaleNumber(s)}`);
  assert.equal(parseLocaleNumber('1,250', { decimalComma: true }), 1.25);
  assert.equal(parseLocaleNumber('1.250', { decimalComma: true }), 1250);
  assert.equal(parseLocaleNumber('1.250'), 1.25);
});

test('normalises dates to YYYY-MM-DD', () => {
  const cases = [
    ['2023-05-01', '2023-05-01'], ['2023/5/1', '2023-05-01'], ['2023-05-01T14:30:00Z', '2023-05-01'],
    ['5/1/2023', '2023-05-01'], ['25/12/2023', '2023-12-25'], ['01.05.2023', '2023-05-01'], ['1-5-23', '2023-01-05'],
    ['1 May 2023', '2023-05-01'], ['May 1, 2023', '2023-05-01'], ['December 3rd, 2021', '2021-12-03'], ['3. Okt. 2022', '2022-10-03'],
    ['Mar 2020', '2020-03-01'], ['45000', '2023-03-15'], ['2023-02-30', ''], ['13/13/2023', ''], ['soon', ''], ['', ''],
  ];
  for (const [s, iso] of cases) assert.equal(normalizeDate(s), iso, s);
  assert.equal(normalizeDate('01/05/2023', { dayFirst: true }), '2023-05-01');
  assert.equal(normalizeDate('01/05/2023'), '2023-01-05');
});

test('parses bottle sizes', () => {
  const cases = [
    ['750ml', 750], ['750 ml', 750], ['75cl', 750], ['37.5 cl', 375], ['1.5L', 1500], ['1,5 l', 1500], ['3.0L', 3000],
    ['Magnum', 1500], ['Double Magnum', 3000], ['Half bottle', 375], ['Demi', 375], ['Jeroboam', 3000], ['Imperial', 6000],
    ['Split', 187], ['Clavelin', 620], ['Magnum (1.5L)', 1500], ['1.5', 1500], ['75', 750], ['375', 375], ['big', NaN],
  ];
  for (const [s, ml] of cases) assert.ok(Object.is(parseBottleSize(s), ml), `${s} → ${parseBottleSize(s)}`);
});

test('parses vintages, treating NV and CellarTracker 1001 as non-vintage', () => {
  assert.equal(parseVintage('2015'), 2015);
  assert.equal(parseVintage('NV'), '');
  assert.equal(parseVintage('N.V.'), '');
  assert.equal(parseVintage('1001'), '');
  assert.equal(parseVintage('0'), '');
  assert.equal(parseVintage(1001), '');
  assert.equal(parseVintage(1982), 1982);
});

test('maps colour + category combinations to app types', () => {
  assert.equal(classifyType('White', 'Sparkling'), 'Sparkling');
  assert.equal(classifyType('Red', 'Sparkling'), 'Sparkling');
  assert.equal(classifyType('White - Sweet/Dessert'), 'Dessert');
  assert.equal(classifyType('Red', 'Fortified'), 'Fortified');
  assert.equal(classifyType('White', 'Fortified'), 'Fortified');
  assert.equal(classifyType('Red', 'Dry'), 'Red');
  assert.equal(classifyType('Rosé', 'Dry'), 'Rosé');
  assert.equal(classifyType('Rose'), 'Rosé');
  assert.equal(classifyType('Amber'), 'Orange');
  assert.equal(classifyType('White', 'Orange'), 'Orange');
  assert.equal(classifyType('Red wine'), 'Red');
  assert.equal(classifyType('Dessert wine'), 'Dessert');
  assert.equal(classifyType('Fortified Wine'), 'Fortified');
  assert.equal(classifyType('Sparkling'), 'Sparkling');
  assert.equal(classifyType('Rouge'), 'Red');
  assert.equal(classifyType('Blanc'), 'White');
  assert.equal(classifyType('Sport'), ''); // no false "port" match
  assert.equal(classifyType(''), '');
});

test('normalises header names', () => {
  assert.equal(normHeader('Size (ml)'), 'sizeml');
  assert.equal(normHeader('\uFEFFWine name'), 'winename');
  assert.equal(normHeader('Millésime'), 'millesime');
  assert.equal(normHeader('CT Score'), 'ctscore');
});

// ---------- Real-world exports ----------

test('imports a CellarTracker "My Cellar" export', () => {
  const csv = [
    'iWine,Type,Color,Category,Size,Currency,Value,Price,Quantity,Pending,Vintage,Wine,Locale,Producer,Varietal,MasterVarietal,Designation,Vineyard,Country,Region,SubRegion,Appellation,BeginConsume,EndConsume,PScore,CScore,Location,Bin,PurchaseDate',
    '123,White - Sparkling,White,Sparkling,750ml,USD,85,"$75.00",2,0,1001,Bollinger Special Cuvée Brut,"France, Champagne",Bollinger,Champagne Blend,Champagne Blend,Special Cuvée Brut,Unknown,France,Champagne,Unknown,Champagne,9999,9999,,90.5,Fridge,Shelf 5,11/20/2025',
    '456,Red,Red,Dry,1.5L,USD,320,260,1,0,2016,Giacomo Conterno Barolo Cascina Francia,"Italy, Piedmont, Langhe, Barolo",Giacomo Conterno,Nebbiolo,Nebbiolo,Cascina Francia,Cascina Francia,Italy,Piedmont,Langhe,Barolo,2026,2045,97,96.2,Cellar,A4,3/5/2020',
    '789,White - Sweet/Dessert,White,Dessert,375ml,USD,,40,2,0,2015,Château Suduiraut,"France, Bordeaux, Sauternes, Sauternes",Château Suduiraut,Bordeaux Blend,Bordeaux Blend,,,France,Bordeaux,Sauternes,Sauternes,2020,2045,,93,Cellar,C1,',
    '790,Red - Fortified,Red,Fortified,750ml,USD,130,95,2,0,2011,Taylor Fladgate Vintage Port,"Portugal, Douro, Porto",Taylor Fladgate,Port Blend,Port Blend,Vintage Port,,Portugal,Douro,Unknown,Porto,2030,2070,,95,Cellar,C2,',
  ].join('\r\n');
  const [nv, barolo, sauternes, port] = importCSV(csv);
  assert.equal(nv.producer, 'Bollinger');
  assert.equal(nv.name, 'Special Cuvée Brut'); // producer prefix removed from "Wine"
  assert.deepEqual([nv.vintage, nv.type, nv.sizeMl, nv.quantity, nv.purchasePrice, nv.value], ['', 'Sparkling', 750, 2, 75, 85]);
  assert.deepEqual([nv.drinkFrom, nv.drinkBy, nv.purchaseDate, nv.location, nv.bin], ['', '', '2025-11-20', 'Fridge', 'Shelf 5']);
  assert.equal(nv.score, 90.5); // falls back to community score when there's no personal score

  assert.equal(barolo.name, 'Barolo Cascina Francia');
  assert.deepEqual([barolo.vintage, barolo.type, barolo.sizeMl, barolo.drinkFrom, barolo.drinkBy, barolo.score], [2016, 'Red', 1500, 2026, 2045, 97]);
  assert.deepEqual([barolo.country, barolo.region, barolo.appellation, barolo.varietal], ['Italy', 'Piedmont', 'Barolo', 'Nebbiolo']);
  assert.equal(barolo.purchaseDate, '2020-03-05');

  assert.equal(sauternes.type, 'Dessert');
  assert.equal(sauternes.name, undefined); // "Wine" just repeats the producer
  assert.equal(sauternes.sizeMl, 375);
  assert.equal(port.type, 'Fortified');
  assert.equal(port.name, 'Vintage Port');
});

test('folds a CellarTracker per-bottle export into quantities', () => {
  const csv = 'iInventory,iWine,Vintage,Wine,Producer,Color,Category,Location,Bin\n'
    + '1,456,2016,Barolo,Conterno,Red,Dry,Cellar,A1\n'
    + '2,456,2016,Barolo,Conterno,Red,Dry,Cellar,A2\n'
    + '3,456,2016,Barolo,Conterno,Red,Dry,Fridge,\n'
    + '4,999,2020,Morgon,Lapierre,Red,Dry,Cellar,B1\n';
  const wines = importCSV(csv);
  assert.equal(wines.length, 3);
  assert.deepEqual(wines.map((w) => [w.name, w.location, w.quantity, w.bin]), [
    ['Barolo', 'Cellar', 2, 'A1, A2'], ['Barolo', 'Fridge', 1, undefined], ['Morgon', 'Cellar', 1, 'B1'],
  ]);
});

test('imports a Vivino export', () => {
  const csv = 'Winery,Wine name,Vintage,Region,Country,Regional wine style,Average rating,Scan date,Scan/Review Location,Your rating,Your review,Wine price,Wine type,Drinking Window,Link to wine,Label image,User cellar count\n'
    + 'Cloudy Bay,Sauvignon Blanc,2023,Marlborough,New Zealand,New Zealand Sauvignon Blanc,4.1,2024-06-02 18:22:01,,4,"Zesty, passion fruit",28.99,White wine,2023 - 2026,https://www.vivino.com/w/1,https://images.vivino.com/x.png,3\n'
    + 'Bollinger,Special Cuvée Brut,N.V.,Champagne,France,Champagne,4.3,2024-01-01,,,,75,Sparkling,,https://www.vivino.com/w/2,,1\n';
  const [cb, boll] = importCSV(csv);
  assert.deepEqual([cb.producer, cb.name, cb.vintage, cb.region, cb.country, cb.type], ['Cloudy Bay', 'Sauvignon Blanc', 2023, 'Marlborough', 'New Zealand', 'White']);
  assert.deepEqual([cb.quantity, cb.score, cb.purchasePrice, cb.notes, cb.drinkFrom, cb.drinkBy], [3, 4, 28.99, 'Zesty, passion fruit', 2023, 2026]);
  assert.equal(cb.photo, undefined); // remote label images aren't imported
  assert.deepEqual([boll.vintage, boll.type, boll.score], ['', 'Sparkling', 4.3]);
});

test('imports a semicolon-delimited European spreadsheet', () => {
  const csv = 'Producteur;Vin;Millésime;Couleur;Format;Quantité;Prix;Date achat;Emplacement\r\n'
    + 'Domaine Huet;Vouvray Le Haut-Lieu Sec;2021;Blanc;75 cl;6;"24,50 €";03/04/2023;Cave\r\n'
    + 'Château Musar;Rouge;2004;Rouge;Magnum;1;1.250,00;15.11.2019;Cave\r\n';
  const wines = importCSV(csv);
  assert.equal(wines.length, 2);
  assert.deepEqual([wines[0].name, wines[0].vintage, wines[0].type, wines[0].sizeMl, wines[0].quantity, wines[0].purchasePrice], ['Vouvray Le Haut-Lieu Sec', 2021, 'White', 750, 6, 24.5]);
  assert.equal(wines[0].purchaseDate, '2023-04-03'); // day-first in a semicolon file
  assert.deepEqual([wines[0].producer, wines[0].location], ['Domaine Huet', 'Cave']);
  assert.deepEqual([wines[1].type, wines[1].sizeMl, wines[1].purchasePrice, wines[1].purchaseDate], ['Red', 1500, 1250, '2019-11-15']);
});

test('finds the header row below a title line', () => {
  const wines = importCSV('My cellar export\n\nProducer,Wine,Vintage\nRidge,Monte Bello,2019\n');
  assert.deepEqual(wines, [{ producer: 'Ridge', name: 'Monte Bello', vintage: 2019, quantity: 1 }]);
});

test('import cleans values: control characters, ranges, swapped windows', () => {
  const wines = importCSV('Producer,Wine,Vintage,Quantity,Score,Begin Consume,End Consume,Size\n'
    + '"Bad\u0007 Name\u202E",Cuvée,3000,-4,250,2040,2030,999999\n');
  assert.equal(wines[0].producer, 'Bad Name');
  assert.deepEqual([wines[0].vintage, wines[0].quantity, wines[0].score, wines[0].drinkFrom, wines[0].drinkBy, wines[0].sizeMl], ['', 0, '', 2030, 2040, '']);
});

test('rows without producer or name are skipped', () => {
  assert.equal(importCSV('Producer,Wine,Vintage\n,,2019\nA,,\n').length, 1);
  assert.deepEqual(importCSV('Producer\n'), []);
  assert.deepEqual(importCSV(''), []);
});

// ---------- Export ----------

test('export neutralises spreadsheet formulas and round-trips them', () => {
  const evil = [
    { producer: '=HYPERLINK("http://evil.example","x")', name: '+1+1', notes: '@SUM(A1)', location: '-2+3', bin: '\tTab', quantity: -1, value: '-12.5' },
  ];
  const csv = toCSV(evil, undefined, { bom: false });
  const cells = parseCSV(csv)[1];
  for (const c of cells) assert.ok(!/^[=+\-@\t\r]/.test(c) || /^-\d/.test(c), `unsafe cell: ${JSON.stringify(c)}`);
  assert.ok(csv.includes(`"'=HYPERLINK(""http://evil.example"",""x"")"`));
  assert.ok(csv.includes(',-1,')); // real numbers stay numbers
  const back = rowsToWines(parseCSV(csv))[0];
  assert.equal(back.producer, evil[0].producer);
  assert.equal(back.name, '+1+1');
  assert.equal(back.notes, '@SUM(A1)');
  assert.equal(back.location, '-2+3');
});

test('export adds a UTF-8 BOM for Excel by default, and supports other delimiters', () => {
  assert.ok(toCSV([]).startsWith('\uFEFFProducer,'));
  assert.ok(!toCSV([], undefined, { bom: false }).startsWith('\uFEFF'));
  const semi = toCSV([{ producer: 'A;B', name: 'x' }], undefined, { bom: false, delimiter: ';' });
  assert.equal(parseCSV(semi)[1][0], 'A;B');
  assert.equal(parseCSV(semi).delimiter, ';');
});

test('history export columns produce a CSV', () => {
  const csv = toCSV([{ date: '2026-01-02', wineLabel: 'Ridge Monte Bello 2019', reason: 'drank', qty: 1, rating: 5, notes: '=cmd' }], HISTORY_EXPORT_COLUMNS, { bom: false });
  const rows = parseCSV(csv);
  assert.equal(rows[0][0], 'Date');
  assert.equal(rows[1][1], 'Ridge Monte Bello 2019');
  assert.equal(rows[1].at(-1), "'=cmd");
});

test('a full export of every field round-trips', () => {
  const src = {
    producer: 'Château Montrose', name: 'Saint-Estèphe', vintage: 2010, type: 'Red', varietal: 'Cabernet Sauvignon, Merlot',
    appellation: 'Saint-Estèphe', region: 'Bordeaux', country: 'France', sizeMl: 1500, quantity: 6, location: 'Rack A', bin: 'Row 2',
    purchaseDate: '2015-03-01', purchasePrice: 140.5, value: 210, drinkFrom: 2023, drinkBy: 2045, score: 95, notes: 'Decant, 2 hours',
  };
  // The window comes back labelled as imported (the CSV has no provenance column), with no app name.
  assert.deepEqual(rowsToWines(parseCSV(toCSV([src])))[0], { ...src, windowSource: 'import' });
});

test('imported drinking windows are labelled with their source app', () => {
  const ct = 'iWine,Vintage,Wine,Producer,Color,Category,BeginConsume,EndConsume\n'
    + '456,2016,Barolo,Conterno,Red,Dry,2026,2045\n'
    + '457,2019,Morgon,Lapierre,Red,Dry,9999,9999\n'
    + '458,2018,Hermitage,Chave,Red,Dry,,2050\n';
  const [barolo, morgon, herm] = importCSV(ct);
  assert.deepEqual([barolo.windowSource, barolo.windowImportedFrom], ['import', 'CellarTracker']);
  assert.equal(morgon.windowSource, undefined); // 9999 = no window: nothing to label
  assert.equal(morgon.windowImportedFrom, undefined);
  assert.deepEqual([herm.drinkBy, herm.windowSource, herm.windowImportedFrom], [2050, 'import', 'CellarTracker']);

  // CellarTracker without iWine: still recognised from its other columns.
  const ct2 = importCSV('Wine,Producer,Vintage,Locale,MasterVarietal,BeginConsume,EndConsume\nMonte Bello,Ridge,2019,"USA, California",Cabernet Sauvignon,2027,2045\n');
  assert.equal(ct2[0].windowImportedFrom, 'CellarTracker');

  const viv = importCSV('Winery,Wine name,Vintage,Scan date,Drinking Window,Link to wine\nCloudy Bay,Sauvignon Blanc,2023,2024-06-02,2023 - 2026,https://www.vivino.com/w/1\n');
  assert.deepEqual([viv[0].drinkFrom, viv[0].drinkBy, viv[0].windowSource, viv[0].windowImportedFrom], [2023, 2026, 'import', 'Vivino']);

  // A plain spreadsheet (or Cellarbook's own export): imported, app unknown.
  const plain = importCSV('Producer,Wine,Vintage,Begin Consume,End Consume\nRidge,Monte Bello,2019,2027,2045\nRidge,Lytton Springs,2021,,\n');
  assert.deepEqual([plain[0].windowSource, plain[0].windowImportedFrom], ['import', undefined]);
  assert.equal(plain[1].windowSource, undefined);
  assert.equal(detectExportSource(['producer', 'wine', 'beginconsume', 'endconsume', 'sizeml']), '');
  assert.equal(detectExportSource(['iwine', 'wine']), 'CellarTracker');
});

test('per-bottle export: other sizes and other purchases stay separate', () => {
  const csv = 'iInventory,iWine,Vintage,Wine,Producer,Location,Bin,Size,Price,PurchaseDate,Notes\n'
    + '1,456,2010,Barolo,Conterno,Home,A1,750ml,40,2012-03-01,gift\n'
    + '2,456,2010,Barolo,Conterno,Home,A2,750ml,40,2012-03-01,from Ann\n'
    + '3,456,2010,Barolo,Conterno,Home,A3,750ml,90,2020-05-01,\n'
    + '4,456,2010,Barolo,Conterno,Home,A4,1.5L,200,2012-03-01,\n';
  assert.deepEqual(importCSV(csv).map((w) => [w.quantity, w.sizeMl, w.purchasePrice, w.purchaseDate, w.bin]), [
    [2, 750, 40, '2012-03-01', 'A1, A2'], [1, 750, 90, '2020-05-01', 'A3'], [1, 1500, 200, '2012-03-01', 'A4'],
  ]);
  assert.equal(importCSV(csv)[0].notes, 'gift\nfrom Ann');
});
