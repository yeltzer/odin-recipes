// Sample cellar for exploring the app. Years are relative to today so the
// dashboard always has something in every bucket.
const Y = new Date().getFullYear();

export const SAMPLE_WINES = [
  { producer: 'Château Montrose', name: 'Saint-Estèphe', vintage: Y - 16, type: 'Red', varietal: 'Cabernet Sauvignon, Merlot', appellation: 'Saint-Estèphe', region: 'Bordeaux', country: 'France', quantity: 6, sizeMl: 750, location: 'Basement rack A', bin: 'Row 2', purchasePrice: 140, value: 210, drinkFrom: Y - 3, drinkBy: Y + 15, score: 95 },
  { producer: 'Giacomo Conterno', name: 'Barolo Cascina Francia', vintage: Y - 10, type: 'Red', varietal: 'Nebbiolo', appellation: 'Barolo', region: 'Piedmont', country: 'Italy', quantity: 3, sizeMl: 750, location: 'Basement rack A', bin: 'Row 4', purchasePrice: 260, value: 320, score: 97 },
  { producer: 'Château Léoville Las Cases', name: 'Grand Vin', vintage: Y - 4, type: 'Red', varietal: 'Cabernet Sauvignon, Merlot', appellation: 'Saint-Julien', region: 'Bordeaux', country: 'France', quantity: 6, sizeMl: 750, location: 'Basement rack A', bin: 'Row 1', purchasePrice: 220, value: 240, score: 98 },
  { producer: 'Ridge', name: 'Monte Bello', vintage: Y - 3, type: 'Red', varietal: 'Cabernet Sauvignon', appellation: 'Santa Cruz Mountains', region: 'California', country: 'USA', quantity: 2, sizeMl: 750, location: 'Basement rack A', bin: 'Row 1', purchasePrice: 250, value: 260, drinkFrom: Y + 2, drinkBy: Y + 25 },
  { producer: 'Domaine Tempier', name: 'Bandol Rouge', vintage: Y - 7, type: 'Red', varietal: 'Mourvèdre', appellation: 'Bandol', region: 'Provence', country: 'France', quantity: 4, sizeMl: 750, location: 'Basement rack B', purchasePrice: 52, value: 58 },
  { producer: 'Ridge', name: 'Lytton Springs', vintage: Y - 6, type: 'Red', varietal: 'Zinfandel', region: 'Sonoma', country: 'USA', quantity: 5, sizeMl: 750, location: 'Wine fridge', bin: 'Shelf 3', purchasePrice: 45, value: 48 },
  { producer: 'Marcel Lapierre', name: 'Morgon', vintage: Y - 3, type: 'Red', varietal: 'Gamay', appellation: 'Morgon', region: 'Beaujolais', country: 'France', quantity: 3, sizeMl: 750, location: 'Wine fridge', bin: 'Shelf 1', purchasePrice: 32, value: 32 },
  { producer: 'La Rioja Alta', name: 'Gran Reserva 904', vintage: Y - 14, type: 'Red', varietal: 'Tempranillo', appellation: 'Rioja', region: 'Rioja', country: 'Spain', quantity: 2, sizeMl: 750, location: 'Basement rack B', purchasePrice: 70, value: 85, drinkFrom: Y - 4, drinkBy: Y, score: 94 },
  { producer: 'Penfolds', name: 'Bin 389', vintage: Y - 9, type: 'Red', varietal: 'Cabernet Sauvignon, Shiraz', region: 'South Australia', country: 'Australia', quantity: 2, sizeMl: 750, location: 'Basement rack B', purchasePrice: 60, value: 75, drinkFrom: Y - 6, drinkBy: Y - 1 },
  { producer: 'Felton Road', name: 'Bannockburn Pinot Noir', vintage: Y - 5, type: 'Red', varietal: 'Pinot Noir', region: 'Central Otago', country: 'New Zealand', quantity: 4, sizeMl: 750, location: 'Wine fridge', bin: 'Shelf 2', purchasePrice: 55, value: 60 },
  { producer: 'Château Musar', name: 'Rouge', vintage: Y - 22, type: 'Red', varietal: 'Cabernet Sauvignon, Cinsault, Carignan', region: 'Bekaa Valley', country: 'Lebanon', quantity: 1, sizeMl: 1500, location: 'Basement rack A', bin: 'Magnums', purchasePrice: 120, value: 160, drinkFrom: Y - 10, drinkBy: Y + 1 },
  { producer: 'Domaine Leflaive', name: 'Puligny-Montrachet', vintage: Y - 5, type: 'White', varietal: 'Chardonnay', appellation: 'Puligny-Montrachet', region: 'Burgundy', country: 'France', quantity: 3, sizeMl: 750, location: 'Wine fridge', bin: 'Shelf 4', purchasePrice: 130, value: 150 },
  { producer: 'Dr. Loosen', name: 'Wehlener Sonnenuhr Riesling Spätlese', vintage: Y - 8, type: 'White', varietal: 'Riesling', region: 'Mosel', country: 'Germany', quantity: 6, sizeMl: 750, location: 'Basement rack C', purchasePrice: 35, value: 40 },
  { producer: 'Cloudy Bay', name: 'Sauvignon Blanc', vintage: Y - 2, type: 'White', varietal: 'Sauvignon Blanc', region: 'Marlborough', country: 'New Zealand', quantity: 2, sizeMl: 750, location: 'Wine fridge', bin: 'Door', purchasePrice: 28, value: 28 },
  { producer: 'Domaine Huet', name: 'Vouvray Le Haut-Lieu Sec', vintage: Y - 4, type: 'White', varietal: 'Chenin Blanc', appellation: 'Vouvray', region: 'Loire', country: 'France', quantity: 3, sizeMl: 750, location: 'Basement rack C', purchasePrice: 42, value: 45 },
  { producer: 'Château d’Esclans', name: 'Whispering Angel', vintage: Y - 1, type: 'Rosé', varietal: 'Grenache, Cinsault', region: 'Provence', country: 'France', quantity: 4, sizeMl: 750, location: 'Wine fridge', bin: 'Door', purchasePrice: 22, value: 22 },
  { producer: 'Bollinger', name: 'Special Cuvée Brut', vintage: '', type: 'Sparkling', varietal: 'Pinot Noir, Chardonnay', appellation: 'Champagne', region: 'Champagne', country: 'France', quantity: 3, sizeMl: 750, location: 'Wine fridge', bin: 'Shelf 5', purchasePrice: 75, value: 80, purchaseDate: `${Y - 1}-11-20` },
  { producer: 'Taylor’s', name: 'Vintage Port', vintage: Y - 15, type: 'Fortified', varietal: 'Touriga Nacional', region: 'Douro', country: 'Portugal', quantity: 2, sizeMl: 750, location: 'Basement rack C', purchasePrice: 95, value: 130 },
  { producer: 'Château Suduiraut', name: 'Sauternes', vintage: Y - 11, type: 'Dessert', varietal: 'Sémillon, Sauvignon Blanc', appellation: 'Sauternes', region: 'Bordeaux', country: 'France', quantity: 2, sizeMl: 375, location: 'Basement rack C', purchasePrice: 40, value: 50 },
];

export const SAMPLE_CONSUMED = (wines) => {
  const byName = (n) => wines.find((w) => `${w.producer} ${w.name}`.includes(n));
  const d = (monthsAgo, day = 12) => {
    const t = new Date();
    t.setMonth(t.getMonth() - monthsAgo, day);
    return t.toISOString().slice(0, 10);
  };
  const entry = (w, monthsAgo, rating, notes, occasion = '', reason = 'drank') => w && ({
    id: `sample-${Math.random().toString(36).slice(2)}`, wineId: w.id, date: d(monthsAgo), qty: 1, reason, rating, notes, occasion,
    wineLabel: `${w.producer} ${w.name} ${w.vintage || 'NV'}`, type: w.type, price: w.value, ...(w.purchasePrice ? { paid: w.purchasePrice } : {}),
  });
  return [
    entry(byName('Lytton'), 1, 4, 'Brambly fruit, pepper, still a bit oaky. Great with ribs.', 'BBQ'),
    entry(byName('Morgon'), 2, 5, 'Pure joy. Crunchy cherry, silky.', 'Tuesday roast chicken'),
    entry(byName('Special Cuvée'), 3, 4, 'Toasty and generous.', 'Birthday'),
    entry(byName('Bin 389'), 4, 3, 'Fruit starting to fade; drink up the rest.', ''),
    entry(byName('Whispering'), 5, 3, '', 'Picnic'),
    entry(byName('Sonnenuhr'), 7, 5, 'Petrol, lime, slate. Beautiful balance.', 'Thai takeaway'),
    entry(byName('Montrose'), 9, 5, 'Opening up: cassis, cedar, graphite. Decant 2 hours.', 'Anniversary'),
    entry(byName('Bannockburn'), 10, 4, 'Red fruit, thyme.', ''),
    entry(byName('Cloudy'), 11, null, '', 'Gift for neighbours', 'gifted'),
  ].filter(Boolean);
};
