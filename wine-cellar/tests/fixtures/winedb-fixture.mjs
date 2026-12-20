// Reference-table fixture: realistic entries with tricky neighbours (tests/winedb.test.mjs).
import { fold } from '../../js/winedb.js';

let seq = 0;
const E = (producer, wine, type, country, region, extra = {}) => {
  seq++;
  const e = {
    id: `t-${seq}-${fold(`${producer} ${wine}`).replace(/ /g, '-')}`, producer, wine, country, region, type,
    tier: 'premium', from: 2, to: 10, conf: 'high', ...extra,
  };
  if (e.peak && (e.peak[0] < e.from || e.peak[1] > e.to)) delete e.peak;
  for (const k of Object.keys(e)) if (e[k] === undefined) delete e[k];
  return e;
};
const BDX = { appellation: 'Margaux', vq: 'bordeaux_red', tier: 'icon', from: 10, to: 40, peak: [15, 30] };
export const FIX = [
  // Penfolds: many wines, no grand vin.
  E('Penfolds', 'Grange', 'red', 'Australia', 'South Australia', { aliases: ['Grange Hermitage', 'Penfolds Grange Bin 95'], tier: 'icon', from: 10, to: 40, peak: [15, 30], vq: 'barossa' }),
  E('Penfolds', 'Bin 389 Cabernet Shiraz', 'red', 'Australia', 'South Australia', { aliases: ['Poor Man\'s Grange'], from: 5, to: 20, peak: [8, 15] }),
  E('Penfolds', 'Bin 407 Cabernet Sauvignon', 'red', 'Australia', 'South Australia', { from: 5, to: 20 }),
  E('Penfolds', 'Bin 28 Kalimna Shiraz', 'red', 'Australia', 'South Australia', { from: 4, to: 15 }),
  E('Penfolds', 'St Henri Shiraz', 'red', 'Australia', 'South Australia', { from: 6, to: 25 }),
  E('Penfolds', 'Koonunga Hill Shiraz Cabernet', 'red', 'Australia', 'South Australia', { tier: 'everyday', from: 0, to: 5 }),
  // Margaux: the château, its second and white wines, neighbours in the same appellation.
  E('Château Margaux', '', 'red', 'France', 'Bordeaux', { ...BDX, aliases: ['Margaux', 'Chateau Margaux Premier Grand Cru Classé'] }),
  E('Château Margaux', 'Pavillon Rouge', 'red', 'France', 'Bordeaux', { ...BDX, tier: 'fine', from: 6, to: 20, aliases: ['Pavillon Rouge du Château Margaux'] }),
  E('Château Margaux', 'Pavillon Blanc', 'white', 'France', 'Bordeaux', { appellation: 'Bordeaux', tier: 'fine', from: 3, to: 15 }),
  E('Château Palmer', '', 'red', 'France', 'Bordeaux', { ...BDX }),
  E('Château Palmer', 'Alter Ego', 'red', 'France', 'Bordeaux', { ...BDX, tier: 'fine', from: 5, to: 15 }),
  E('Château Rauzan-Ségla', '', 'red', 'France', 'Bordeaux', { ...BDX, tier: 'fine' }),
  E('Château Brane-Cantenac', '', 'red', 'France', 'Bordeaux', { ...BDX, tier: 'fine' }),
  E('Château Montrose', '', 'red', 'France', 'Bordeaux', { appellation: 'Saint-Estèphe', tier: 'icon', from: 12, to: 45, vq: 'bordeaux_red' }),
  E('Château Montrose', 'La Dame de Montrose', 'red', 'France', 'Bordeaux', { appellation: 'Saint-Estèphe', tier: 'fine', from: 5, to: 18 }),
  E('Château Haut-Brion', '', 'red', 'France', 'Bordeaux', { appellation: 'Pessac-Léognan', tier: 'icon', from: 12, to: 45 }),
  E('Château Lafite Rothschild', '', 'red', 'France', 'Bordeaux', { appellation: 'Pauillac', tier: 'icon', from: 12, to: 50 }),
  E('Château Mouton Rothschild', '', 'red', 'France', 'Bordeaux', { appellation: 'Pauillac', tier: 'icon', from: 12, to: 50 }),
  E('Mouton Cadet', 'Rouge', 'red', 'France', 'Bordeaux', { appellation: 'Bordeaux', tier: 'everyday', from: 0, to: 4 }),
  E('Château d\'Yquem', '', 'dessert', 'France', 'Bordeaux', { appellation: 'Sauternes', tier: 'icon', from: 10, to: 80, vq: 'bordeaux_sweet' }),
  // Burgundy: DRC and other Richebourgs.
  E('Domaine de la Romanée-Conti', 'La Tâche', 'red', 'France', 'Burgundy', { appellation: 'La Tâche Grand Cru', tier: 'icon', from: 10, to: 35, aliases: ['DRC La Tâche'], vq: 'burgundy_red' }),
  E('Domaine de la Romanée-Conti', 'Romanée-Conti', 'red', 'France', 'Burgundy', { appellation: 'Romanée-Conti Grand Cru', tier: 'icon', from: 12, to: 40, vq: 'burgundy_red' }),
  E('Domaine de la Romanée-Conti', 'Richebourg', 'red', 'France', 'Burgundy', { appellation: 'Richebourg Grand Cru', tier: 'icon', from: 10, to: 30, vq: 'burgundy_red' }),
  E('Domaine de la Romanée-Conti', 'Échezeaux', 'red', 'France', 'Burgundy', { appellation: 'Échezeaux Grand Cru', tier: 'icon', from: 8, to: 25, vq: 'burgundy_red' }),
  E('Domaine Leroy', 'Richebourg', 'red', 'France', 'Burgundy', { appellation: 'Richebourg Grand Cru', tier: 'icon', from: 10, to: 30 }),
  E('Domaine Anne Gros', 'Richebourg', 'red', 'France', 'Burgundy', { appellation: 'Richebourg Grand Cru', tier: 'icon', from: 8, to: 25 }),
  // Champagne.
  E('Moët & Chandon', 'Impérial', 'sparkling', 'France', 'Champagne', { aliases: ['Brut Impérial'], nv: true, tier: 'premium', from: 0, to: 3, vq: 'champagne' }),
  E('Moët & Chandon', 'Rosé Impérial', 'sparkling', 'France', 'Champagne', { nv: true, from: 0, to: 3 }),
  E('Moët & Chandon', 'Grand Vintage', 'sparkling', 'France', 'Champagne', { tier: 'fine', from: 4, to: 15, vq: 'champagne' }),
  E('Dom Pérignon', '', 'sparkling', 'France', 'Champagne', { aliases: ['Moët & Chandon Dom Pérignon'], tier: 'icon', from: 8, to: 30, vq: 'champagne' }),
  E('Dom Pérignon', 'Rosé', 'sparkling', 'France', 'Champagne', { tier: 'icon', from: 10, to: 30, vq: 'champagne' }),
  E('Veuve Clicquot Ponsardin', 'Brut Carte Jaune', 'sparkling', 'France', 'Champagne', { aliases: ['Veuve Clicquot Yellow Label'], nv: true, from: 0, to: 3 }),
  E('Bollinger', 'Special Cuvée', 'sparkling', 'France', 'Champagne', { nv: true, from: 0, to: 5 }),
  // Mass-market brands.
  E('Yellow Tail', 'Shiraz', 'red', 'Australia', 'South Eastern Australia', { aliases: ['[yellow tail] Shiraz'], tier: 'everyday', from: 0, to: 2 }),
  E('Yellow Tail', 'Shiraz Cabernet', 'red', 'Australia', 'South Eastern Australia', { tier: 'everyday', from: 0, to: 2 }),
  E('Yellow Tail', 'Chardonnay', 'white', 'Australia', 'South Eastern Australia', { tier: 'everyday', from: 0, to: 2 }),
  E('Yellow Tail', 'Merlot', 'red', 'Australia', 'South Eastern Australia', { tier: 'everyday', from: 0, to: 2 }),
  E('Barefoot', 'Pinot Grigio', 'white', 'USA', 'California', { tier: 'everyday', from: 0, to: 2 }),
  E('Kendall-Jackson', 'Vintner\'s Reserve Chardonnay', 'white', 'USA', 'California', { tier: 'everyday', from: 0, to: 4 }),
  E('Concha y Toro', 'Casillero del Diablo Cabernet Sauvignon', 'red', 'Chile', 'Central Valley', { tier: 'everyday', from: 0, to: 4 }),
  // New World and others.
  E('Caymus Vineyards', 'Cabernet Sauvignon', 'red', 'USA', 'Napa Valley', { tier: 'fine', from: 3, to: 15, vq: 'napa_cab' }),
  E('Robert Mondavi Winery', 'Napa Valley Cabernet Sauvignon', 'red', 'USA', 'Napa Valley', { from: 3, to: 12, vq: 'napa_cab' }),
  E('Opus One', '', 'red', 'USA', 'Napa Valley', { appellation: 'Oakville', tier: 'icon', from: 8, to: 30, vq: 'napa_cab' }),
  E('Cloudy Bay', 'Sauvignon Blanc', 'white', 'New Zealand', 'Marlborough', { from: 0, to: 3 }),
  E('Tenuta San Guido', 'Sassicaia', 'red', 'Italy', 'Tuscany', { appellation: 'Bolgheri Sassicaia DOC', aliases: ['Sassicaia'], tier: 'icon', from: 8, to: 30, vq: 'tuscany' }),
  E('Vega Sicilia', 'Único', 'red', 'Spain', 'Castilla y León', { appellation: 'Ribera del Duero', aliases: ['Unico'], tier: 'icon', from: 10, to: 40, vq: 'ribera' }),
  E('Marqués de Riscal', 'Reserva', 'red', 'Spain', 'Rioja', { from: 3, to: 12, vq: 'rioja' }),
  E('Marqués de Riscal', 'Gran Reserva', 'red', 'Spain', 'Rioja', { tier: 'fine', from: 6, to: 20, vq: 'rioja' }),
  E('Taylor\'s', 'Vintage Port', 'fortified', 'Portugal', 'Douro', { tier: 'fine', from: 15, to: 50, vq: 'port' }),
  E('Taylor\'s', '10 Year Old Tawny', 'fortified', 'Portugal', 'Douro', { nv: true, from: 0, to: 5 }),
  E('E. Guigal', 'Côtes du Rhône Rouge', 'red', 'France', 'Rhône', { tier: 'everyday', from: 1, to: 5 }),
  E('Petrus', '', 'red', 'France', 'Bordeaux', { appellation: 'Pomerol', aliases: ['Château Pétrus'], tier: 'icon', from: 12, to: 45, vq: 'bordeaux_red' }),
];
