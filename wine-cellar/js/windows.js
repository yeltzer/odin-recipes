// Drinking-window estimation and drink-plan scheduling.
// Pure functions only (no DOM), so they can be unit-tested under Node.

import { windowFromEntry, entryLabel } from './winedb.js';

export const WINE_TYPES = ['Red', 'White', 'Rosé', 'Sparkling', 'Dessert', 'Fortified', 'Orange'];

// ---------- Text helpers ----------

/** Lower-case, strip accents and unify apostrophes so rules can be plain ASCII. */
function fold(s) {
  return String(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/[\u2018\u2019\u02bc`´]/g, "'")
    .toLowerCase();
}

/** Regex matching `a` and `b` anywhere in the text, in either order. */
function both(a, b) {
  return new RegExp(`\\b(?:${a})\\b.*\\b(?:${b})\\b|\\b(?:${b})\\b.*\\b(?:${a})\\b`);
}

// Which wine types a rule may apply to. A wine with no recognisable type can
// match any rule.
const RED = ['Red'];
const WHITE = ['White'];
const ROSE = ['Rosé'];
const SPARK = ['Sparkling', 'White', 'Rosé']; // traditional-method fizz (users sometimes type a Blanc de Blancs as White)
const FIZZ = ['Sparkling', 'White', 'Rosé', 'Red']; // fresh fizz, incl. red Lambrusco
const SWEET = ['Dessert', 'White'];
const SWEET_FIZZ = ['Dessert', 'White', 'Sparkling'];
const FORT = ['Fortified', 'Dessert', 'Red', 'White']; // unambiguous terms (users sometimes type Port as Red)
const FORT_STRICT = ['Fortified', 'Dessert']; // terms that also appear on table wines
const SHERRY = ['Fortified', 'Dessert', 'White'];

// Region/term groups reused in several rules.
const SPAIN = 'rioja|ribera del duero|ribera|(?<!concha y )toro|navarra|penedes|priorat|tempranillo|tinto fino|tinta de toro|spain|espana';
const NAPA = 'napa|oakville|rutherford|stags?\'? leap|howell mountain|spring mountain|diamond mountain|mount veeder|st\\.? helena|saint helena|calistoga|coombsville|atlas peak|alexander valley|knights valley|santa cruz mountains';
const WASH = 'washington|columbia valley|walla walla|red mountain|yakima|horse heaven hills';
const BDX_RED = 'cabernet|bordeaux blend|meritage';
const AUS_SHIRAZ = 'barossa|mclaren vale|eden valley|clare valley|hunter valley|heathcote|grampians|hilltops';
const SA = 'south africa|stellenbosch|swartland|paarl|franschhoek|western cape|coastal region|citrusdal';

// Narrower region tests for rules whose pattern is wider than one vintage-chart region.
const GERMAN_VQ = /\b(mosel|saar|ruwer|rheingau|rheinhessen|pfalz|nahe|mittelrhein|germany|deutschland)\b/;
const NAPA_VQ = /\b(napa|oakville|rutherford|stags?'? leap|howell mountain|spring mountain|diamond mountain|mount veeder|st\.? helena|saint helena|calistoga|coombsville|atlas peak)\b/;
const SA_VQ = /\b(barossa|mclaren vale|eden valley|clare valley)\b/;

// Aging rules, checked in order: the first rule whose pattern matches the
// wine's folded name/grape/region/appellation/producer text AND whose `types`
// include the wine's type wins. Keep specific rules above generic ones.
//   vq/vqIf   VINTAGE_QUALITY region key for the rule (only when the wine's
//             text also matches vqIf, if given)
//   from/to   years after the vintage
//   nvFrom/nvTo  for non-vintage bottles: years after purchase (or when added)
//   release   "ready on release" styles (tawny, colheita, Madeira, sherry):
//             a vintage on the label is the harvest, not the bottling, so the
//             window also runs at least nvTo years from purchase.
const RULES = [
  // ---- Fortified ----
  { re: /\b(lbv|late[- ]bottled)\b/, types: FORT, from: 4, to: 15, nvFrom: 0, nvTo: 6, label: 'Late Bottled Vintage Port' },
  // "Colheita" also appears on Portuguese table wines, "Ruby" in Ruby Cabernet: fortified/dessert types only.
  { re: /\b(tawny|vintage character)\b/, types: FORT, release: true, from: 0, to: 10, nvFrom: 0, nvTo: 5, label: 'Tawny / Ruby / Colheita Port (ready on release)' },
  { re: /\b(colheita|\d0[- ]?(years?|yr|anos)[- ]old)\b|\bruby\b(?![- ]cabernet)/, types: FORT_STRICT, release: true, from: 0, to: 10, nvFrom: 0, nvTo: 5, label: 'Tawny / Ruby / Colheita Port (ready on release)' },
  { re: /\b(vintage port|porto vintage|vintage porto|single quinta)\b/, types: FORT, from: 15, to: 50, nvFrom: 0, nvTo: 5, label: 'Vintage Port', vq: 'port' },
  { re: /\bporto?\b(?![- ]phillip)/, types: FORT, from: 12, to: 40, nvFrom: 0, nvTo: 5, label: 'Port', vq: 'port' },
  { re: /\bdouro\b/, types: ['Fortified'], from: 12, to: 40, nvFrom: 0, nvTo: 5, label: 'Port', vq: 'port' },
  { re: /\b(madeira|malmsey|malvasia madeira|bual|boal|sercial|frasqueira)\b/, types: FORT, release: true, from: 0, to: 60, nvFrom: 0, nvTo: 30, label: 'Madeira (near-indestructible)' },
  { re: /(?<!tinto )\bfino\b|\bmanzanilla\b/, types: SHERRY, release: true, from: 0, to: 1, nvFrom: 0, nvTo: 1, label: 'Fino / Manzanilla sherry (drink fresh)' },
  { re: /\b(amontillado|oloroso|palo cortado|pedro ximenez|px|cream sherry)\b/, types: SHERRY, release: true, from: 0, to: 10, nvFrom: 0, nvTo: 8, label: 'Oxidative sherry (keeps well)' },
  { re: /\b(sherry|jerez|xeres|montilla)\b/, types: SHERRY, release: true, from: 0, to: 3, nvFrom: 0, nvTo: 3, label: 'Sherry' },
  { re: /\b(rutherglen|topaque|setubal|marsala)\b/, types: FORT_STRICT, release: true, from: 0, to: 15, nvFrom: 0, nvTo: 10, label: 'Aged fortified Muscat / Marsala' },
  { re: /\bmuscat de (beaumes[- ]de[- ]venise|rivesaltes|frontignan|lunel)\b/, types: FORT_STRICT, from: 0, to: 4, nvFrom: 0, nvTo: 3, label: 'Vin doux naturel Muscat (drink young)' },
  { re: /\b(banyuls|maury|rivesaltes|vin doux naturel)\b/, types: FORT_STRICT, release: true, from: 3, to: 25, nvFrom: 0, nvTo: 10, label: 'Banyuls / Maury' },

  // ---- Sweet ----
  { re: /\b(eszencia|esszencia|essencia)\b/, types: SWEET, from: 5, to: 60, label: 'Tokaji Eszencia (noble-rot sweet wine)' },
  { re: /\b(aszu|puttonyos)\b/, types: SWEET, from: 5, to: 35, label: 'Tokaji Aszú (noble-rot sweet wine)' },
  { re: both('tokaji?', 'furmint|harslevelu|dry|szaraz'), types: WHITE, from: 1, to: 8, label: 'Dry Tokaji Furmint' },
  { re: /\b(tokaji?|szamorodni)\b/, types: SWEET, from: 3, to: 20, label: 'Tokaji (noble-rot sweet wine)' },
  { re: /\b(sauternes|barsac)\b/, types: SWEET, from: 5, to: 30, label: 'Sauternes / Barsac (noble-rot sweet wine)', vq: 'bordeaux_sweet' },
  { re: /\b(trockenbeerenauslese|beerenauslese|tba|ausbruch)\b/, types: SWEET, from: 5, to: 40, label: 'Beerenauslese / TBA (noble-rot sweet wine)', vq: 'german_riesling', vqIf: GERMAN_VQ },
  { re: /\b(quarts de chaume|bonnezeaux|coteaux du layon|coteaux de l'aubance|moelleux|liquoreux)\b/, types: SWEET, from: 4, to: 30, label: 'Sweet Loire Chenin (noble-rot sweet wine)' },
  { re: /\b(selection de grains nobles|sgn|vendanges? tardives?)\b/, types: SWEET, from: 3, to: 20, label: 'Alsace late-harvest sweet wine' },
  { re: /\b(loupiac|cadillac|sainte[- ]croix[- ]du[- ]mont|monbazillac|saussignac|jurancon)\b/, types: SWEET, from: 2, to: 15, label: 'Sweet South-West France / Bordeaux satellite' },
  { re: /\b(eiswein|ice[- ]?wine)\b/, types: SWEET, from: 2, to: 20, label: 'Ice wine' },
  { re: /\b(vin santo|recioto|passito|vin de paille|strohwein|sciacchetra)\b/, types: SWEET, from: 3, to: 20, label: 'Dried-grape sweet wine' },
  { re: /\b(moscato|asti spumante|brachetto)\b/, types: SWEET_FIZZ, from: 0, to: 2, nvFrom: 0, nvTo: 1, label: 'Moscato (drink young)' },
  { re: /\blate[- ]harvest\b/, types: SWEET, from: 2, to: 10, label: 'Late-harvest sweet wine' },

  // ---- Sparkling ----
  { re: /(?<!charles )\bkrug\b|\b(dom perignon|cristal|salon|comtes de champagne|grande dame|sir winston churchill|clos du mesnil|clos d'ambonnay|belle epoque|fleur de champagne|grand siecle|dom ruinart|cuvee elisabeth salmon|vieilles vignes francaises|la grande annee|cuvee william deutz|amour de deutz|blanc des millenaires|cuvee louise|clos des goisses|cuvee des enchanteleurs)\b|\bbollinger r\.?d\b/, types: SPARK, from: 8, to: 30, nvFrom: 0, nvTo: 10, label: 'Prestige cuvée Champagne', vq: 'champagne' },
  { re: both('cava', 'gran reserva|paraje'), types: FIZZ, from: 3, to: 12, nvFrom: 0, nvTo: 4, label: 'Cava Gran Reserva' },
  { re: /\b(champagne|franciacorta|trento doc|trentodoc|cap classique|corpinnat|blanc de blancs|blanc de noirs)\b/, types: SPARK, from: 5, to: 20, nvFrom: 0, nvTo: 4, label: 'Traditional-method sparkling', vq: 'champagne', vqIf: /\bchampagne\b/ },
  { re: /\b(prosecco|valdobbiadene|cartizze|cava|cremant|lambrusco|sekt|pet[- ]nat|petillant naturel|spumante|frizzante)\b/, types: FIZZ, from: 0, to: 3, nvFrom: 0, nvTo: 2, label: 'Fresh sparkling' },

  // ---- Rosé ----
  { re: /\b(tavel|bandol)\b/, types: ROSE, from: 0, to: 4, nvFrom: 0, nvTo: 2, label: 'Structured rosé (Tavel / Bandol)' },

  // ---- Burgundy whites (before reds: "Chablis Grand Cru Les Clos" must not read as red) ----
  { re: /(?<!(?:puligny|chassagne)[- ])\bmontrachet\b|\bcorton[- ]charlemagne\b|\bcharlemagne\b/, types: WHITE, from: 5, to: 20, label: 'Grand Cru white Burgundy', vq: 'burgundy_white' },
  { re: both('chablis', 'grand cru|les clos|valmur|vaudesir|grenouilles|blanchot|bougros|preuses'), types: WHITE, from: 4, to: 15, label: 'Chablis Grand Cru', vq: 'burgundy_white' },
  { re: both('chablis', 'premier cru|1er cru'), types: WHITE, from: 3, to: 10, label: 'Chablis Premier Cru', vq: 'burgundy_white' },
  { re: /\b(meursault|puligny|chassagne|saint[- ]aubin|st[- .]*aubin)\b/, types: WHITE, from: 3, to: 12, label: 'Côte de Beaune white Burgundy', vq: 'burgundy_white' },
  { re: /\b(chablis|macon|pouilly[- ]fuisse|pouilly[- ]vinzelles|pouilly[- ]loche|saint[- ]veran|vire[- ]clesse|montagny|rully|bourgogne blanc)\b/, types: WHITE, from: 1, to: 6, label: 'White Burgundy', vq: 'burgundy_white' },
  { re: /\b(bourgogne|burgundy)\b/, types: WHITE, from: 1, to: 6, label: 'White Burgundy', vq: 'burgundy_white' },

  // ---- Burgundy & Beaujolais reds ----
  { re: /(?<!gevrey[- ])\bchambertin\b|(?<!chambolle[- ])\bmusigny\b|(?<!(?:aloxe|ladoix|pernand[- ]vergelesses)[- ])\bcorton\b(?![- ]charlemagne)|\b(bonnes[- ]mares|richebourg|romanee[- ](?:conti|saint[- ]vivant|st[- .]*vivant)|la romanee|la tache|la grande rue|clos de vougeot|clos vougeot|echezeaux|clos de la roche|clos (?:saint|st)[- .]*denis|clos de tart|clos des lambrays)\b/, types: RED, from: 8, to: 25, label: 'Grand Cru red Burgundy', vq: 'burgundy_red' },
  { re: both('grand cru', 'bourgogne|burgundy|cote de nuits|cote d\'or|pinot noir'), types: RED, from: 8, to: 25, label: 'Grand Cru red Burgundy', vq: 'burgundy_red' },
  { re: /\b(gevrey|vosne|chambolle|nuits[- ](?:saint|st)|morey|vougeot|pommard|volnay|beaune|savigny|aloxe[- ]corton|ladoix|pernand|santenay|marsannay|fixin|monthelie|auxey|chorey|blagny|maranges|cote de nuits)\b/, types: RED, from: 4, to: 15, label: 'Village / 1er Cru red Burgundy', vq: 'burgundy_red' },
  { re: /\b(mercurey|givry)\b/, types: RED, from: 2, to: 8, label: 'Côte Chalonnaise red', vq: 'burgundy_red' },
  { re: /\bnouveau\b/, types: RED, from: 0, to: 1, label: 'Beaujolais Nouveau (drink now)' },
  { re: /\b(morgon|moulin[- ]a[- ]vent)\b/, types: RED, from: 2, to: 10, label: 'Cru Beaujolais (Morgon / Moulin-à-Vent)' },
  { re: /\b(fleurie|chenas|julienas|saint[- ]amour|regnie|chiroubles|brouilly)\b/, types: RED, from: 1, to: 6, label: 'Cru Beaujolais' },

  // ---- Rhône ----
  { re: /\b(crozes[- ]hermitage|saint[- ]joseph|st[- .]*joseph)\b/, types: RED, from: 2, to: 10, label: 'Crozes-Hermitage / Saint-Joseph', vq: 'rhone_north' },
  { re: /\b(hermitage|ermitage)\b/, types: RED, from: 10, to: 30, label: 'Hermitage', vq: 'rhone_north' },
  { re: /\b(hermitage|ermitage)\b/, types: WHITE, from: 4, to: 25, label: 'White Hermitage' },
  { re: /\b(cote[- ]rotie|cornas)\b/, types: RED, from: 6, to: 20, label: 'Côte-Rôtie / Cornas', vq: 'rhone_north' },
  { re: /\bchateauneuf\b/, types: RED, from: 4, to: 15, label: 'Châteauneuf-du-Pape', vq: 'rhone_south' },
  { re: /\bchateauneuf\b/, types: WHITE, from: 1, to: 8, label: 'White Châteauneuf-du-Pape' },
  { re: /\b(gigondas|vacqueyras|rasteau|cairanne|lirac|vinsobres)\b/, types: RED, from: 3, to: 12, label: 'Southern Rhône cru', vq: 'rhone_south' },

  // ---- Bordeaux ----
  { re: /\b(lalande[- ]de[- ]pomerol|(?:montagne|lussac|puisseguin|saint[- ]georges)[- ](?:saint|st)[- .]*emilion|canon[- ]fronsac|fronsac|cotes de bourg|cotes de bordeaux|castillon|blaye)\b/, types: RED, from: 3, to: 12, label: 'Bordeaux satellite', vq: 'bordeaux_red' },
  { re: /\b(?:premier |1er )?(?:grand )?cru classe\b|\b(first|second|third|fourth|fifth) growth\b/, types: RED, from: 8, to: 25, label: 'Classified-growth Bordeaux', vq: 'bordeaux_red' },
  { re: /\bcru bourgeois\b/, types: RED, from: 4, to: 12, label: 'Cru Bourgeois Bordeaux', vq: 'bordeaux_red' },
  { re: /\b(pauillac|margaux|saint[- ]julien|st[- .]*julien|saint[- ]estephe|st[- .]*estephe|pessac[- ]leognan|pessac)\b/, types: RED, from: 7, to: 22, label: 'Left-bank Bordeaux commune', vq: 'bordeaux_red' },
  { re: /\bpomerol\b/, types: RED, from: 6, to: 20, label: 'Pomerol', vq: 'bordeaux_red' },
  { re: /\b(saint|st)[- .]*emilion\b/, types: RED, from: 4, to: 15, label: 'Saint-Émilion', vq: 'bordeaux_red' },
  { re: /\b(haut[- ]medoc|medoc|listrac|moulis|graves)\b/, types: RED, from: 4, to: 12, label: 'Médoc / Graves', vq: 'bordeaux_red' },
  { re: /\bbordeaux\b/, types: RED, from: 3, to: 10, label: 'Bordeaux', vq: 'bordeaux_red' },
  { re: /\b(pessac|graves)\b/, types: WHITE, from: 2, to: 12, label: 'White Pessac-Léognan / Graves' },
  { re: /\b(bordeaux|entre[- ]deux[- ]mers)\b/, types: WHITE, from: 0, to: 3, label: 'White Bordeaux' },

  // ---- Other France ----
  { re: /\b(chinon|bourgueil|saumur[- ]champigny|anjou[- ]villages)\b/, types: RED, from: 2, to: 12, label: 'Loire Cabernet Franc' },
  { re: /\b(cahors|madiran|tannat)\b/, types: RED, from: 4, to: 15, label: 'Cahors / Madiran' },
  { re: /\b(vin jaune|chateau[- ]chalon)\b/, types: WHITE, from: 7, to: 50, label: 'Vin jaune' },
  { re: /\b(jura|arbois|savagnin|l'etoile)\b/, types: WHITE, from: 2, to: 10, label: 'Jura white' },
  { re: /\b(jura|arbois|poulsard|ploussard|trousseau)\b/, types: RED, from: 1, to: 6, label: 'Jura red' },
  { re: /\b(languedoc|pic saint[- ]loup|faugeres|saint[- ]chinian|minervois|corbieres|roussillon|terrasses du larzac|fitou)\b/, types: RED, from: 2, to: 8, label: 'Languedoc-Roussillon red' },

  // ---- Italy ----
  { re: both('barolo|barbaresco', 'riserva'), types: RED, from: 10, to: 30, label: 'Barolo / Barbaresco Riserva (Nebbiolo)', vq: 'piedmont' },
  { re: /\b(barolo|barbaresco)\b/, types: RED, from: 8, to: 25, label: 'Barolo / Barbaresco (Nebbiolo)', vq: 'piedmont' },
  { re: /\b(gattinara|ghemme|boca|lessona|carema|valtellina|sforzato|sfursat|inferno|sassella|grumello)\b/, types: RED, from: 5, to: 18, label: 'Alpine Nebbiolo' },
  { re: /\b(nebbiolo|roero)\b/, types: RED, from: 3, to: 10, label: 'Langhe / Roero Nebbiolo' },
  { re: /\bnizza\b|\bbarbera\b.*\bsuperiore\b/, types: RED, from: 3, to: 10, label: 'Barbera Superiore / Nizza' },
  { re: /\bbarbera\b/, types: RED, from: 1, to: 6, label: 'Barbera' },
  { re: /\brosso di (?:montalcino|montepulciano)\b/, types: RED, from: 1, to: 6, label: 'Rosso di Montalcino / Montepulciano', vq: 'tuscany' },
  { re: both('brunello', 'riserva'), types: RED, from: 10, to: 30, label: 'Brunello di Montalcino Riserva', vq: 'tuscany' },
  { re: /\b(brunello|montalcino)\b/, types: RED, from: 8, to: 25, label: 'Brunello di Montalcino', vq: 'tuscany' },
  { re: /\bbolgheri rosso\b(?![- ]superiore)/, types: RED, from: 2, to: 10, label: 'Bolgheri Rosso' },
  { re: /\b(super[- ]tuscan|bolgheri|sassicaia|ornellaia|tignanello|solaia|masseto|guado al tasso|grattamacco|pergole torte|flaccianello|cepparello|percarlo|redigaffi|messorio|paleo|sammarco)\b/, types: RED, from: 6, to: 20, label: 'Super Tuscan' },
  { re: /\bgran selezione\b/, types: RED, from: 5, to: 18, label: 'Chianti Classico Gran Selezione', vq: 'tuscany' },
  { re: both('chianti classico', 'riserva'), types: RED, from: 4, to: 14, label: 'Chianti Classico Riserva', vq: 'tuscany' },
  { re: /\b(vino nobile|carmignano)\b/, types: RED, from: 4, to: 14, label: 'Vino Nobile / Carmignano', vq: 'tuscany' },
  { re: /\b(sagrantino)\b/, types: RED, from: 6, to: 20, label: 'Sagrantino di Montefalco' },
  { re: /\b(chianti|sangiovese|morellino|montecucco|rosso piceno|montefalco rosso)\b/, types: RED, from: 2, to: 8, label: 'Sangiovese', vq: 'tuscany', vqIf: /\b(chianti|montalcino|montepulciano|toscana|tuscany)\b/ },
  { re: /\bamarone\b/, types: RED, from: 5, to: 20, label: 'Amarone' },
  { re: /\bripasso\b/, types: RED, from: 2, to: 7, label: 'Valpolicella Ripasso' },
  { re: /\b(aglianico|taurasi)\b/, types: RED, from: 6, to: 20, label: 'Aglianico / Taurasi' },
  { re: /\b(etna|nerello)\b/, types: RED, from: 3, to: 12, label: 'Etna Rosso' },
  { re: /\b(etna|carricante)\b/, types: WHITE, from: 2, to: 8, label: 'Etna Bianco' },
  { re: /\b(nero d'avola|negroamaro|salice salentino|cannonau|montepulciano d'abruzzo)\b/, types: RED, from: 1, to: 6, label: 'Southern Italian red' },

  // ---- Iberia ----
  { re: /\b(vega sicilia|pingus)\b/, types: RED, from: 10, to: 40, label: 'Iconic Ribera del Duero', vq: 'rioja_ribera' },
  { re: /\bpriorat[o]?\b/, types: RED, from: 4, to: 15, label: 'Priorat' },
  { re: both(SPAIN, 'gran reserva'), types: RED, from: 6, to: 25, label: 'Gran Reserva Tempranillo', vq: 'rioja_ribera', vqIf: /\b(rioja|ribera)\b/ },
  { re: both(SPAIN, 'reserva'), types: RED, from: 4, to: 15, label: 'Reserva Tempranillo', vq: 'rioja_ribera', vqIf: /\b(rioja|ribera)\b/ },
  { re: /\b(ribera del duero|ribera)\b|(?<!concha y )\btoro\b/, types: RED, from: 3, to: 12, label: 'Ribera del Duero / Toro', vq: 'rioja_ribera', vqIf: /\bribera\b/ },
  { re: /\b(rioja|tempranillo|montsant)\b/, types: RED, from: 2, to: 8, label: 'Tempranillo', vq: 'rioja_ribera', vqIf: /\b(rioja|ribera)\b/ },
  { re: /\b(rioja|viura)\b/, types: WHITE, from: 2, to: 10, label: 'White Rioja' },
  { re: /\b(bierzo|mencia|ribeira sacra)\b/, types: RED, from: 2, to: 8, label: 'Mencía' },
  { re: /\bdouro\b/, types: RED, from: 3, to: 15, label: 'Douro red' },
  { re: /\b(bairrada|baga|garrafeira)\b/, types: RED, from: 5, to: 20, label: 'Bairrada / Garrafeira' },
  { re: /\bdao\b/, types: RED, from: 3, to: 12, label: 'Dão' },

  // ---- New World benchmarks ----
  { re: both(NAPA, BDX_RED), types: RED, from: 5, to: 20, label: 'Napa / top California Cabernet', vq: 'napa_cab', vqIf: NAPA_VQ },
  { re: both(WASH, BDX_RED), types: RED, from: 4, to: 15, label: 'Washington Cabernet' },
  { re: both(`${NAPA}|${WASH}`, 'merlot'), types: RED, from: 3, to: 12, label: 'Napa / Washington Merlot' },
  { re: both(WASH, 'syrah'), types: RED, from: 3, to: 12, label: 'Washington Syrah' },
  { re: both('willamette|dundee hills|eola[- ]amity|ribbon ridge|chehalem|oregon', 'pinot noir|pinot'), types: RED, from: 2, to: 10, label: 'Oregon Pinot Noir' },
  { re: both(AUS_SHIRAZ, 'shiraz|syrah'), types: RED, from: 4, to: 15, label: 'Australian premium Shiraz', vq: 'south_australia', vqIf: SA_VQ },
  { re: both('coonawarra|margaret river', 'cabernet'), types: RED, from: 5, to: 18, label: 'Coonawarra / Margaret River Cabernet', vq: 'south_australia', vqIf: /\bcoonawarra\b/ },
  { re: /\bpinotage\b/, types: RED, from: 2, to: 8, label: 'Pinotage' },
  { re: /\b(musar|bekaa)\b/, types: RED, from: 7, to: 25, label: 'Lebanese red (Bekaa)' },
  { re: /\b(xinomavro|naoussa)\b/, types: RED, from: 4, to: 15, label: 'Xinomavro' },

  // ---- Red grapes (generic) ----
  { re: /^(?!.*\bcabernet sauvignon\b).*\bcabernet franc\b/, types: RED, from: 2, to: 10, label: 'Cabernet Franc' },
  { re: /\bcabernet\b(?![- ]franc)/, types: RED, from: 3, to: 12, label: 'Cabernet Sauvignon' },
  { re: /\bmerlot\b/, types: RED, from: 2, to: 10, label: 'Merlot' },
  { re: /\b(syrah|shiraz)\b/, types: RED, from: 3, to: 12, label: 'Syrah / Shiraz' },
  { re: /\b(mourvedre|monastrell|mataro)\b/, types: RED, from: 4, to: 15, label: 'Mourvèdre' },
  { re: /\b(grenache|garnacha|cotes du rhone)\b/, types: RED, from: 1, to: 7, label: 'Grenache', vq: 'rhone_south', vqIf: /\bcotes du rhone\b/ },
  { re: /\b(pinot noir|spa?e?tburgunder|blauburgunder|bourgogne rouge|bourgogne|burgundy)\b/, types: RED, from: 2, to: 8, label: 'Pinot Noir', vq: 'burgundy_red', vqIf: /\b(bourgogne|burgundy)\b/ },
  { re: /\b(malbec|carmenere)\b/, types: RED, from: 2, to: 8, label: 'Malbec / Carmenère' },
  { re: /\b(zinfandel|primitivo)\b/, types: RED, from: 1, to: 7, label: 'Zinfandel' },
  { re: /\b(beaujolais|gamay|dolcetto|valpolicella|grignolino|freisa|lagrein|schiava|zweigelt|frappato)\b/, types: RED, from: 0, to: 4, label: 'Light, fruity red' },

  // ---- Whites (regional, then grapes) ----
  { re: /\bsmaragd\b/, types: WHITE, from: 3, to: 15, label: 'Wachau Smaragd' },
  { re: /\bauslese\b/, types: SWEET, from: 5, to: 25, label: 'Riesling Auslese', vq: 'german_riesling' },
  { re: /\bspa?e?tlese\b/, types: SWEET, from: 3, to: 20, label: 'Riesling Spätlese', vq: 'german_riesling' },
  { re: /\b(grosses gewa?e?chs|erstes gewa?e?chs|gg|grosse lage)\b/, types: WHITE, from: 3, to: 15, label: 'German dry Riesling (Grosses Gewächs)', vq: 'german_riesling' },
  { re: /\bkabinett\b/, types: SWEET, from: 2, to: 12, label: 'Riesling Kabinett', vq: 'german_riesling' },
  { re: both('riesling', 'clare|eden valley'), types: WHITE, from: 2, to: 15, label: 'Clare / Eden Valley Riesling' },
  { re: both('riesling', 'alsace grand cru|grand cru'), types: WHITE, from: 3, to: 15, label: 'Alsace Grand Cru Riesling' },
  { re: /\briesling\b/, types: SWEET, from: 1, to: 10, label: 'Riesling', vq: 'german_riesling', vqIf: GERMAN_VQ },
  { re: /\bsavennieres\b/, types: WHITE, from: 3, to: 20, label: 'Savennières (Chenin Blanc)' },
  { re: /\b(vouvray|montlouis)\b/, types: WHITE, from: 2, to: 15, label: 'Vouvray / Montlouis (Chenin Blanc)' },
  { re: both(SA, 'chenin|steen'), types: WHITE, from: 1, to: 8, label: 'South African Chenin Blanc' },
  { re: /\b(chenin|steen)\b/, types: WHITE, from: 1, to: 10, label: 'Chenin Blanc' },
  { re: both('hunter', 'semillon'), types: WHITE, from: 4, to: 20, label: 'Hunter Valley Sémillon' },
  { re: /\bsemillon\b/, types: WHITE, from: 1, to: 8, label: 'Sémillon' },
  { re: /\b(assyrtiko|santorini)\b/, types: WHITE, from: 2, to: 10, label: 'Assyrtiko' },
  { re: /\b(furmint)\b/, types: WHITE, from: 1, to: 8, label: 'Dry Furmint' },
  { re: both('gru?e?ner|veltliner', 'reserve|erste lage|1\\. ?lage'), types: WHITE, from: 3, to: 12, label: 'Grüner Veltliner Reserve' },
  { re: /\b(gru?e?ner|veltliner)\b/, types: WHITE, from: 1, to: 5, label: 'Grüner Veltliner' },
  { re: /\b(fiano|greco di tufo|verdicchio|timorasso)\b/, types: WHITE, from: 1, to: 8, label: 'Fiano / Greco / Verdicchio' },
  { re: both('alsace', 'pinot gris'), types: SWEET, from: 2, to: 8, label: 'Alsace Pinot Gris' },
  { re: /\bchardonnay\b/, types: WHITE, from: 1, to: 5, label: 'Chardonnay' },
  { re: /\b(viognier|condrieu|marsanne|roussanne)\b/, types: WHITE, from: 1, to: 5, label: 'Rhône white' },
  { re: /\b(sancerre|pouilly[- ]fume)\b/, types: WHITE, from: 1, to: 5, label: 'Sancerre / Pouilly-Fumé' },
  { re: /\b(sauvignon blanc|sauvignon|fume blanc)\b/, types: WHITE, from: 0, to: 3, label: 'Sauvignon Blanc' },
  { re: /\b(pinot grigio|pinot gris|pinot blanc|pinot bianco|albarino|alvarinho|vinho verde|muscadet|picpoul|vermentino|verdejo|torrontes|soave|gavi|cortese|aligote|txakoli|rueda)\b/, types: WHITE, from: 0, to: 3, label: 'Fresh, crisp white' },
  { re: /\bgewu?e?rztraminer\b/, types: SWEET, from: 1, to: 6, label: 'Gewürztraminer' },
];

const TYPE_DEFAULTS = {
  Red: { from: 2, to: 8, label: 'Typical red' },
  White: { from: 0, to: 4, label: 'Typical white' },
  'Rosé': { from: 0, to: 2, nvFrom: 0, nvTo: 1, label: 'Rosé (drink young)' },
  Sparkling: { from: 3, to: 12, nvFrom: 0, nvTo: 3, label: 'Sparkling' },
  Dessert: { from: 3, to: 15, label: 'Dessert wine' },
  Fortified: { from: 5, to: 30, nvFrom: 0, nvTo: 10, label: 'Fortified wine' },
  Orange: { from: 1, to: 6, label: 'Orange / skin-contact wine' },
};

/** Canonical WINE_TYPES entry for a free-text type ("rose", "Rosado", "white - sparkling"…), or null. */
export function normalizeType(t) {
  if (t == null || t === '') return null;
  if (WINE_TYPES.includes(t)) return t;
  const s = fold(t).trim();
  if (/spark|champ|bubbl|fizz|cava|prosecco|cremant|espumoso|spumante|sekt/.test(s)) return 'Sparkling';
  if (/fortif|port|sherry|madeira/.test(s)) return 'Fortified';
  if (/dessert|sweet|stick/.test(s)) return 'Dessert';
  if (/orange|skin|amber/.test(s)) return 'Orange';
  if (/ros[eéa]|rosado|rosato|blush/.test(s)) return 'Rosé';
  if (/white|blanc|blanco|bianco|branco|weiss/.test(s)) return 'White';
  if (/red|rouge|tinto|rosso|rot/.test(s)) return 'Red';
  return null;
}

// Grapes/terms used only to guess a missing type, so a type-less "Bourgogne
// Blanc" or Chardonnay isn't given a Pinot Noir window.
const WHITE_HINT = /\b(chardonnay|sauvignon blanc|riesling|chenin|semillon|viognier|gewurztraminer|pinot gri[sg]i?o?|pinot blanc|gru?e?ner|albarino|furmint|muscadet|marsanne|roussanne|vermentino|verdejo|assyrtiko)\b|\b(bourgogne|bordeaux|rioja|chateauneuf[- ]du[- ]pape|hermitage|crozes[- ]hermitage|cotes du rhone|rhone|graves|pessac[- ]leognan|saint[- ]joseph|sancerre|etna|vin|vino)( superieur)? (blanc|blanco|bianco|branco)\b|\bwhite (rioja|bordeaux|burgundy|wine)\b/;
const RED_HINT = /\b(cabernet|merlot|pinot noir|syrah|shiraz|nebbiolo|sangiovese|tempranillo|grenache|garnacha|malbec|zinfandel|gamay|mourvedre|carmenere|pinotage)\b/;

const SPARKLING_HINT = /\b(champagne|cava|prosecco|cremant|franciacorta|spumante|sekt|brut|blanc de (blancs|noirs))\b/;
const ROSE_HINT = /\b(rose|rosado|rosato|clairet)\b/;

function inferType(w, text) {
  const t = normalizeType(w.type);
  if (t) return t;
  if (SPARKLING_HINT.test(text)) return 'Sparkling';
  if (ROSE_HINT.test(text)) return 'Rosé';
  const grape = fold(w.varietal || '');
  const white = WHITE_HINT.test(text) || WHITE_HINT.test(grape);
  const red = RED_HINT.test(grape);
  if (white && !red) return 'White';
  if (red && !white) return 'Red';
  return null;
}

/** Folded text blob used for rule matching. */
function wineText(w) {
  return fold([w.name, w.varietal, w.region, w.appellation, w.producer, w.country].filter(Boolean).join(' '));
}

function ruleAndText(w) {
  const text = wineText(w);
  const type = inferType(w, text);
  const rule = RULES.find((r) => (!type || r.types.includes(type)) && r.re.test(text));
  return { rule: rule || TYPE_DEFAULTS[type] || TYPE_DEFAULTS.Red, text };
}

/** The first rule matching a wine (or the type default). Exported for testing. */
export function matchRule(w) {
  return ruleAndText(w).rule;
}

// ---------- Vintage quality ----------

// An independent, deliberately coarse approximation of how each harvest went
// in a handful of regions whose wines age, written from broad, widely shared
// consensus (weather, yields, how the wines have been received) in our own
// 1–5 terms: 1 poor, 2 weak, 3 average, 4 good, 5 great. It is not taken from
// any publication's vintage chart or scores. Years with no clear consensus
// (and harvests too recent to judge) are left out rather than guessed; a
// missing year means "no adjustment".
//
// Each region is a run of digits, one per year from 1990, in groups of ten
// (1990s, 2000s, …); "." marks a year that isn't rated.
const VQ_START = 1990;
const VQ_ROWS = {
  bordeaux_red: '5112344243 5424353235 5331455355 52542',
  bordeaux_sweet: '5.11244544 2535353535 4514454434 334',
  burgundy_red: '5324244335 2343253234 5243454445 42432',
  burgundy_white: '4.42244323 4252443443 5343533534 4343',
  rhone_north: '5411343445 3414344325 5344354455 4244',
  rhone_south: '5212342254 4513444524 5342345435 4243',
  champagne: '5233245343 3152434354 2254333244 424',
  piedmont: '5213235444 4513534443 5335245335 45',
  tuscany: '5213243534 3413525433 5344255235 4',
  rioja_ribera: '....543233 3523543334 5442344335 34',
  napa_cab: '4543544524 2543443533 4245445355 2534',
  german_riesling: '5234444433 2543453434 3442354445 4433',
  port: '....5..4.. 4..4...4.. .5....55..', // declared years only
  south_australia: '5433424353 2352444233 5154344443 354',
};

/** region key → { year: rating 1–5 }. */
export const VINTAGE_QUALITY = Object.freeze(Object.fromEntries(Object.entries(VQ_ROWS).map(([region, row]) => {
  const years = {};
  [...row.replace(/\s+/g, '')].forEach((c, i) => { if (c !== '.') years[VQ_START + i] = Number(c); });
  return [region, Object.freeze(years)];
})));

/** How a region reads in a note: "a strong 2016 Bordeaux vintage". */
export const VINTAGE_REGIONS = Object.freeze({
  bordeaux_red: 'Bordeaux',
  bordeaux_sweet: 'Sauternes',
  burgundy_red: 'red Burgundy',
  burgundy_white: 'white Burgundy',
  rhone_north: 'Northern Rhône',
  rhone_south: 'Southern Rhône',
  champagne: 'Champagne',
  piedmont: 'Piedmont',
  tuscany: 'Tuscan',
  rioja_ribera: 'Rioja / Ribera',
  napa_cab: 'Napa Cabernet',
  german_riesling: 'German Riesling',
  port: 'Port',
  south_australia: 'South Australian',
});

const VQ_WORDS = { 1: 'a poor', 2: 'a weak', 3: 'an average', 4: 'a good', 5: 'a strong' };

/** VINTAGE_QUALITY region key for a wine (via its aging rule), or null. */
export function vintageRegion(w) {
  const { rule, text } = ruleAndText(w);
  return regionFor(rule, text);
}

function regionFor(rule, text) {
  if (!rule.vq || (rule.vqIf && !rule.vqIf.test(text))) return null;
  return rule.vq;
}

/** { region, rating } for a wine's vintage, or null when the table has no entry. */
export function vintageQuality(w, today = new Date()) {
  const vintage = parseVintage(w.vintage, today);
  const region = vintage == null ? null : vintageRegion(w);
  const rating = region ? VINTAGE_QUALITY[region][vintage] : undefined;
  return rating ? { region, rating, year: vintage, label: VINTAGE_REGIONS[region] } : null;
}

/**
 * Shift a rule's offsets for the vintage. Great years (5) open a little later
 * and last about 25% longer; weak and poor years (1–2) are ready about 30%
 * sooner and fade about 30% sooner. Average and good years (3–4) are what the
 * rules already describe, so they're unchanged.
 */
function adjustForVintage(fromOff, toOff, rating) {
  const span = Math.max(0, toOff - fromOff);
  if (rating >= 5) {
    const from = fromOff >= 3 ? fromOff + Math.max(1, Math.round(fromOff * 0.15)) : fromOff;
    return [from, from + Math.max(span + 1, Math.round(span * 1.25))];
  }
  if (rating <= 2) {
    const from = Math.round(fromOff * 0.7);
    return [from, from + Math.max(1, Math.round(span * 0.7))];
  }
  return [fromOff, toOff];
}

// ---------- Reference-table windows ----------
//
// A wine matched to Cellarbook's reference table (js/winedb.js) keeps the
// entry's id and confidence (refId, refConf), plus a cache of the window
// worked out when it was matched (refFrom, refTo, refPeak, refNv, refLabel).
// The years are never copied into drinkFrom/drinkBy: they are computed from
// the entry whenever the table is loaded (so a changed vintage or a corrected
// entry shows straight away) and taken from the cache otherwise, so the
// cellar list renders without loading the table.

/** Entry lookup by id, set by the app once the table has loaded (null: use the cache). */
let referenceResolver = null;
/** @param {((id: string) => object|null)|null} fn */
export function setReferenceResolver(fn) {
  referenceResolver = typeof fn === 'function' ? fn : null;
}

export const REF_CONFS = ['high', 'medium', 'low'];
const REF_ID = /^[a-z0-9-]{1,90}$/;
export const isRefId = (v) => typeof v === 'string' && REF_ID.test(v);

/**
 * Calendar window for a reference entry, adjusted for the vintage exactly as
 * a rules estimate is: great years later and longer, weak years sooner. No
 * price adjustment (the entry is this very wine); large formats age slower.
 * @param ew  windowFromEntry(entry, w.vintage, today, { acquired })
 * @param w   the wine (for its bottle size)
 * @param {boolean} [entryNv] the entry is a non-vintage wine (else a missing vintage makes it rough)
 * @returns {{from:number, to:number, peak:number, note:string, vintageNote:string,
 *   vintageQuality:object|null, rough:boolean, nv:boolean, vintageKnown:boolean}}
 */
export function referenceWindow(ew, w = {}, entryNv = false) {
  let { from: fromOff, to: toOff } = ew.offsets;
  let vq = null;
  let note = '';
  let vintageNote = '';
  if (!ew.nv && ew.vintageRegion && VINTAGE_QUALITY[ew.vintageRegion]) {
    const rating = VINTAGE_QUALITY[ew.vintageRegion][ew.base];
    if (rating) {
      vq = { region: ew.vintageRegion, rating, year: ew.base, label: VINTAGE_REGIONS[ew.vintageRegion] };
      [fromOff, toOff] = adjustForVintage(fromOff, toOff, rating);
      if (rating !== 3 && rating !== 4) {
        note = ` — adjusted for ${VQ_WORDS[rating]} ${ew.base} ${VINTAGE_REGIONS[ew.vintageRegion]} vintage`;
        vintageNote = `Adjusted for ${VQ_WORDS[rating]} ${ew.base} ${VINTAGE_REGIONS[ew.vintageRegion]} vintage.`;
      }
    }
  }
  const size = Number(w.sizeMl);
  if (!ew.nv && size >= 1500) {
    toOff = Math.round(toOff * 1.2);
    note += ' (large format ages slower)';
  }
  const from = ew.base + fromOff;
  const to = Math.max(from + 1, ew.base + toOff);
  // Peak: the middle of the entry's peak range, stretched like the window; else 45% in.
  let peak = Math.round(from + (to - from) * 0.45);
  if (ew.offsets.peak) {
    const k = (toOff - fromOff) / Math.max(1, ew.offsets.to - ew.offsets.from);
    const mid = (ew.offsets.peak[0] + ew.offsets.peak[1]) / 2;
    peak = Math.min(to, Math.max(from, Math.round(ew.base + fromOff + (mid - ew.offsets.from) * k)));
  }
  if (!ew.vintageKnown && !entryNv) note += ' (vintage unknown: counted from purchase)';
  return { from, to, peak, note, vintageNote, vintageQuality: vq, rough: !!ew.rough, nv: !!entryNv, vintageKnown: !!ew.vintageKnown };
}

/**
 * The fields to store on a wine matched to `entry`: id, confidence and the
 * window cache. Never touches drinkFrom/drinkBy.
 */
export function referenceFields(entry, w, today = new Date()) {
  const ew = windowFromEntry(entry, w.vintage, today, { acquired: acquiredYear(w, today) });
  const r = referenceWindow(ew, w, !!entry.nv);
  return {
    refId: entry.id, refConf: REF_CONFS.includes(entry.conf) ? entry.conf : 'low',
    refFrom: r.from, refTo: r.to, refPeak: r.peak, refNv: !!entry.nv, refLabel: entryLabel(entry),
  };
}

/** Every reference field, for clearing a match. */
export const REF_FIELDS = ['refId', 'refConf', 'refFrom', 'refTo', 'refPeak', 'refNv', 'refLabel'];

/**
 * A wine's reference window, from the loaded table when possible, else from
 * the cache saved at match time; null when it has none.
 * @returns {{from, to, peak, note, vintageNote, vintageQuality, rough, conf, label, live:boolean}|null}
 */
export function referenceWindowOf(w, today = new Date()) {
  if (!w || !isRefId(w.refId)) return null;
  const conf = REF_CONFS.includes(w.refConf) ? w.refConf : 'low';
  const entry = referenceResolver ? referenceResolver(w.refId) : null;
  if (entry) {
    const ew = windowFromEntry(entry, w.vintage, today, { acquired: acquiredYear(w, today) });
    const r = referenceWindow(ew, w, !!entry.nv);
    // The stored confidence is what the person saw when matching; the entry's wins if it changed.
    return { ...r, conf: entry.conf || conf, rough: entry.conf === 'low' || r.rough, label: entryLabel(entry), live: true };
  }
  // Cache. Records written with the window in drinkFrom/drinkBy and windowSource 'reference' work too.
  const legacy = w.windowSource === 'reference';
  let from = toYear(w.refFrom ?? (legacy ? w.drinkFrom : null));
  let to = toYear(w.refTo ?? (legacy ? w.drinkBy : null));
  if (from == null || to == null) return null;
  if (from > to) [from, to] = [to, from];
  const p = toYear(w.refPeak);
  const peak = p != null ? Math.min(to, Math.max(from, p)) : Math.round(from + (to - from) * 0.45);
  const vintageKnown = parseVintage(w.vintage, today) != null;
  const label = typeof w.refLabel === 'string' ? w.refLabel.trim().slice(0, 200) : '';
  return {
    from, to, peak, note: '', vintageNote: '', vintageQuality: null, conf, label, live: false,
    rough: conf === 'low' || (!vintageKnown && w.refNv !== true), nv: w.refNv === true, vintageKnown,
  };
}

// Precedence of drinking-window sources, highest first:
//   manual > import > web > reference (conf high) > claude > reference (conf medium/low) > rules
// A curated, well-documented reference entry beats Claude's from-memory guess
// from a label; a medium or low one doesn't.
const STRONG_SOURCES = new Set(['manual', 'import', 'web']);

/**
 * Where a wine's effective window comes from:
 * 'manual' | 'import' | 'web' | 'claude' | 'reference' | 'rules'.
 */
export function activeWindowSource(w, today = new Date(), ref = referenceWindowOf(w, today)) {
  const { from, to } = storedYears(w);
  const stored = from != null || to != null ? windowSourceOf(w) : null;
  if (stored && STRONG_SOURCES.has(stored)) return stored;
  if (ref && (!stored || ref.conf === 'high')) return 'reference';
  return stored || 'rules';
}

/**
 * Whether a reference match with confidence `conf` would become this wine's
 * window (it never replaces manual, imported or published windows, and
 * replaces Claude's estimate only when it is high-confidence).
 */
export function referenceWouldApply(w, conf) {
  const { from, to } = storedYears(w);
  if (from == null && to == null) return true;
  const stored = windowSourceOf(w);
  if (STRONG_SOURCES.has(stored)) return false;
  return conf === 'high';
}

/** drinkFrom/drinkBy as years, or null. A legacy 'reference' record's years are a reference cache, not a stored window. */
function storedYears(w) {
  if (!w || w.windowSource === 'reference') return { from: null, to: null };
  return { from: toYear(w.drinkFrom), to: toYear(w.drinkBy) };
}

// ---------- Number / date parsing ----------

const MIN_YEAR = 1800;
const MAX_YEAR = 2300;

/** Integer year in a sane range, else null. Accepts numbers and numeric strings. */
function toYear(v) {
  if (v == null || v === '' || typeof v === 'boolean') return null;
  const n = Number(typeof v === 'string' ? v.trim() : v);
  if (!Number.isFinite(n)) return null;
  const y = Math.trunc(n);
  return y >= MIN_YEAR && y <= MAX_YEAR ? y : null;
}

/**
 * The wine's vintage as an integer, or null for non-vintage. "NV", "", 0,
 * CellarTracker's 1001, and implausible years (more than a few years in the
 * future) all count as non-vintage.
 */
export function parseVintage(v, today = new Date()) {
  const y = toYear(v);
  if (y == null || y > today.getFullYear() + 3) return null;
  return y;
}

/** Lenient money parser: 45, "45", "$1,200.50", "12,50 €". */
function toPrice(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (v == null) return 0;
  let s = String(v).replace(/[^\d.,-]/g, '');
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  else if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.');
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Parse a date without the UTC trap: "2025-01-01" means local midnight, not
 * UTC midnight (which is still 2024 west of Greenwich).
 */
export function parseLocalDate(v) {
  if (v == null || v === '') return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(v).trim());
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Year the bottle was bought (or added), falling back to today's year. */
function acquiredYear(w, today) {
  for (const v of [w.purchaseDate, w.createdAt]) {
    const d = parseLocalDate(v);
    if (d && toYear(d.getFullYear()) != null) return d.getFullYear();
  }
  return today.getFullYear();
}

/** Whole bottles in stock: "3" → 3, 2.7 → 2, -1/""/junk → 0. */
/** Upper bound on bottles of one wine. Larger values are treated as this many,
 * so a typo like 1,000,000,000 can't make the plan allocate a date per bottle. */
export const MAX_BOTTLES = 99999;

export function bottleCount(w) {
  const n = Math.floor(Number(w && w.quantity));
  return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_BOTTLES) : 0;
}

// ---------- Estimation ----------

/**
 * Estimate a drinking window for a wine from its style (the aging rules),
 * adjusted for the vintage, price and bottle size. Never used for a window the
 * user, an import, Claude or a web lookup supplied (see effectiveWindow).
 * @returns {{from:number, to:number, peak:number, basis:string, rule:string,
 *   vintageQuality: {region:string, rating:number, year:number, label:string}|null}}
 */
export function estimateWindow(w, today = new Date()) {
  const { rule, text } = ruleAndText(w);
  const vintage = parseVintage(w.vintage, today);
  const isNV = vintage == null;
  const acquired = acquiredYear(w, today);

  let base;
  let fromOff;
  let toOff;
  if (isNV) {
    base = acquired;
    fromOff = rule.nvFrom ?? 0;
    toOff = rule.nvTo ?? Math.max(2, Math.round((rule.to - rule.from) / 3));
  } else {
    base = vintage;
    fromOff = rule.from;
    toOff = rule.to;
  }

  // Vintage quality, for the regions the table covers.
  let vq = null;
  let vqNote = '';
  if (!isNV && !rule.release) {
    const region = regionFor(rule, text);
    const rating = region ? VINTAGE_QUALITY[region][vintage] : undefined;
    if (rating) {
      vq = { region, rating, year: vintage, label: VINTAGE_REGIONS[region] };
      [fromOff, toOff] = adjustForVintage(fromOff, toOff, rating);
      if (rating !== 3 && rating !== 4) vqNote = ` — adjusted for ${VQ_WORDS[rating]} ${vintage} ${VINTAGE_REGIONS[region]} vintage`;
    }
  }

  // Price is a decent proxy for structure/concentration. Not applied to
  // ready-on-release styles, whose life is set by bottling, not by the price.
  const price = toPrice(w.purchasePrice);
  let note = '';
  if (!isNV && !rule.release && price > 0) {
    if (price < 15 && toOff > 4) {
      toOff = Math.max(fromOff + 2, Math.round(toOff * 0.5));
      note = ' — shortened for an everyday-priced bottle';
    } else if (price >= 150) {
      if (fromOff >= 3) fromOff = Math.round(fromOff * 1.25); // top wines need longer before they open up
      toOff = Math.round(toOff * 1.4);
      note = ' — extended for a top-tier bottle';
    } else if (price >= 60) {
      toOff = Math.round(toOff * 1.2);
      note = ' — extended for a premium bottle';
    }
  }
  // Large formats age more slowly; half bottles faster.
  const size = Number(w.sizeMl);
  if (!isNV && !rule.release && size >= 1500) {
    toOff = Math.round(toOff * 1.2);
    note += ' (large format ages slower)';
  } else if (!isNV && !rule.release && size > 0 && size <= 375 && toOff > 3) {
    toOff = Math.max(fromOff + 1, Math.round(toOff * 0.85));
    note += ' (half bottle ages faster)';
  }

  let from = base + fromOff;
  let to = Math.max(from, base + toOff);
  let basis = isNV
    ? `${rule.label}: non-vintage, best within ${toOff || 1} yr of purchase`
    : `${rule.label}: typically ${fromOff}–${toOff} yrs after vintage${note}${vqNote}`;

  // Ready-on-release wines with a harvest date (colheita, vintage Madeira…):
  // the window runs from purchase for nvTo years, whatever the harvest year.
  if (!isNV && rule.release) {
    const relTo = acquired + (rule.nvTo ?? 3);
    if (relTo > to) {
      from = Math.max(from, Math.min(acquired, relTo));
      to = relTo;
      basis = `${rule.label}: ready on release, best within ${rule.nvTo ?? 3} yrs of purchase`;
    }
  }

  const peak = Math.round(from + (to - from) * 0.45);
  return { from, to, peak, basis, rule: rule.label, vintageQuality: vq };
}

/**
 * Effective window: manual values win over estimates. If only one end is
 * given, the other end comes from the estimate (keeping the estimated span if
 * the given end lies outside it). A reversed manual window is swapped.
 */
export function effectiveWindow(w, today = new Date()) {
  const est = estimateWindow(w, today);
  const ref = referenceWindowOf(w, today);
  const source = activeWindowSource(w, today, ref);
  if (source === 'reference') {
    return {
      from: ref.from, to: ref.to, peak: ref.peak, manual: false, source, rough: ref.rough,
      basis: `Cellarbook reference: typical window for ${ref.label || 'this wine'}${ref.note}`,
      vintageQuality: ref.vintageQuality, softFrom: softStart(w, ref.from, today), softTo: true,
    };
  }
  const stored = storedYears(w);
  let from = stored.from;
  let to = stored.to;
  const manual = from != null && to != null;
  const span = est.to - est.from;
  if (manual) {
    if (from > to) [from, to] = [to, from];
  } else if (from != null) {
    to = from > est.to ? from + span : est.to;
  } else if (to != null) {
    from = Math.min(est.from, to);
  } else {
    from = est.from;
    to = est.to;
  }
  const userPeak = toYear(w.peak);
  const peak = userPeak != null
    ? Math.min(to, Math.max(from, userPeak))
    : Math.round(from + (to - from) * 0.45);
  let basis;
  const src = windowSourceOf(w);
  if (manual) basis = STORED_BASIS[src](w);
  else if (stored.from != null) basis = `${STORED_START[src]}; end estimated (${est.basis})`;
  else if (stored.to != null) basis = `${STORED_END[src]}; start estimated (${est.basis})`;
  else basis = est.basis;
  const rulesOnly = stored.from == null && stored.to == null;
  const guess = !STRONG_SOURCES.has(source);
  return {
    from, to, peak, manual, basis, vintageQuality: rulesOnly ? est.vintageQuality : null,
    source, rough: !manual || source === 'claude',
    softFrom: (guess || stored.from == null) && softStart(w, from, today),
    softTo: guess || stored.to == null,
  };
}

// ---------- Approximate edges ----------
//
// Years the person typed, imported or took from published sources are exact:
// they start and end on 1 January. Estimated and reference years are rough, so
// nothing about a bottle should change overnight at New Year: a window that is
// "2024 to 2026" by estimate opens at the start of April 2024 and isn't over
// until the start of July 2027, with approximate wording around both edges
// (windowEdge). softFrom / softTo on effectiveWindow() say which end is rough.

const SOFT_OPEN_MONTH = 3; // April of the first year
const SOFT_CLOSE_MONTH = 6; // July of the year after the last

/** A non-vintage wine is sold ready to drink: a window that opens the year it was bought has no early edge. */
function softStart(w, from, today) {
  return parseVintage(w.vintage, today) != null || from > acquiredYear(w, today);
}

/** The day a window opens, `years` before its first year. */
const opensOn = (win, years = 0) => new Date(win.from - years, win.softFrom ? SOFT_OPEN_MONTH : 0, 1);

/** True once a window is over: 1 January after its last year, or some months later if that year is an estimate. */
export function isPastWindow(win, today = new Date()) {
  return today >= (win.softTo ? new Date(win.to + 1, SOFT_CLOSE_MONTH, 1) : windowEndExclusive(win.to));
}

/** 'opening' or 'closing' in the months around the rough edge of a window, else ''. */
export function windowEdge(win, today = new Date()) {
  if (win.softTo && today >= new Date(win.to, SOFT_CLOSE_MONTH, 1) && !isPastWindow(win, today)) return 'closing';
  if (win.softFrom && today >= new Date(win.from - 1, SOFT_CLOSE_MONTH, 1) && today < opensOn(win)) return 'opening';
  return '';
}

/** What to say about a bottle around the rough edge of its window, else ''. */
export function edgeAdvice(win, today = new Date()) {
  return {
    closing: `Its window ends around ${win.to}, give or take some months. Best opened soon.`,
    opening: `Its window opens around ${win.from}, give or take some months. A little early, but fine to open.`,
  }[windowEdge(win, today)] || '';
}

// ---------- Window provenance ----------
//
// Where a stored window came from (wine.windowSource):
//   'manual'  you set it (also any stored window with no windowSource: older records)
//   'import'  from a CSV or backup import; windowImportedFrom names the app
//             when known ('CellarTracker', 'Vivino')
//   'claude'  Claude's estimate while reading the label (a rough guide)
//   'web'     published drinking windows found by a web lookup; windowSources
//             lists them ([{ title, url, publisher }]) and windowCheckedAt is
//             the ISO date of the lookup
//   'reference' matched to Cellarbook's reference table: refId/refConf and a
//             cache of the years (see referenceWindowOf). No drinkFrom/drinkBy.
// A wine with no drinkFrom/drinkBy has no stored window: it uses the rules
// ('rules', "Estimated from style"), which is never stored.

/** The stored-window sources, in the order the UI offers them. */
export const WINDOW_SOURCE_KINDS = ['manual', 'import', 'claude', 'web', 'reference'];

/** Normalised windowSource of a wine's stored window ('manual' if missing or unknown). */
export function windowSourceOf(w) {
  const s = w && w.windowSource;
  return WINDOW_SOURCE_KINDS.includes(s) ? s : 'manual';
}

const importedName = (w) => {
  const from = typeof w.windowImportedFrom === 'string' ? w.windowImportedFrom.trim().slice(0, 40) : '';
  return from ? `Imported from ${from}` : 'Imported';
};
const STORED_BASIS = {
  manual: () => 'Your drinking window',
  import: (w) => `${importedName(w)} drinking window`,
  claude: () => 'Drinking window suggested by Claude',
  web: () => 'Drinking window from published sources',
  reference: () => 'Typical window from Cellarbook’s reference table',
};
const STORED_START = { manual: 'Your start year', import: 'Imported start year', claude: 'Claude’s start year', web: 'Published start year', reference: 'Reference start year' };
const STORED_END = { manual: 'Your drink-by year', import: 'Imported drink-by year', claude: 'Claude’s drink-by year', web: 'Published drink-by year', reference: 'Reference drink-by year' };

/** http(s) URL or ''. */
function safeUrl(u) {
  if (typeof u !== 'string' || u.length > 500) return '';
  try {
    const url = new URL(u.trim());
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

/** A wine's stored web sources: http(s) only, at most 10, trimmed text. */
export function cleanWindowSources(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const s of list) {
    if (!s || typeof s !== 'object') continue;
    const url = safeUrl(s.url);
    if (!url) continue;
    const text = (v, n) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
    out.push({ title: text(s.title, 200) || new URL(url).hostname, url, publisher: text(s.publisher, 80) });
    if (out.length >= 10) break;
  }
  return out;
}

/** "2026-03-04" (or a full ISO timestamp) → "4 Mar 2026"; '' if invalid. */
function fmtCheckedAt(v) {
  const d = typeof v === 'string' ? parseLocalDate(v.slice(0, 10)) : null;
  return d ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
}

/**
 * Where a wine's drinking window comes from, for the UI's provenance badge.
 * @returns {{kind:'manual'|'import'|'claude'|'web'|'reference'|'rules', label:string, detail:string,
 *   sources:{title:string,url:string,publisher:string}[], rough:boolean,
 *   checkedAt:string, vintageQuality:object|null}}
 *   rough: an estimate rather than a window someone published or chose
 */
export function windowProvenance(w, today = new Date()) {
  const ref = referenceWindowOf(w, today);
  if (activeWindowSource(w, today, ref) === 'reference') {
    const extra = [
      ref.vintageNote,
      ref.conf === 'low' ? 'An educated guess: treat it as rough.' : '',
      !ref.vintageKnown && !ref.nv ? 'Vintage unknown: counted from when you bought it.' : '',
    ].filter(Boolean).join(' ');
    return {
      kind: 'reference',
      label: 'Cellarbook reference',
      detail: `Typical window for this wine, from Cellarbook’s reference table${ref.label ? ` (${ref.label})` : ''}.${extra ? ` ${extra}` : ''}`,
      sources: [], rough: ref.rough, checkedAt: '', vintageQuality: ref.vintageQuality, conf: ref.conf, refLabel: ref.label,
    };
  }
  const { from, to } = storedYears(w);
  if (from == null && to == null) {
    const est = estimateWindow(w, today);
    return { kind: 'rules', label: 'Estimated from style', detail: est.basis, sources: [], rough: true, checkedAt: '', vintageQuality: est.vintageQuality };
  }
  const kind = windowSourceOf(w);
  const partial = from == null || to == null;
  const half = partial ? (from == null ? ' The start year is estimated from the style.' : ' The end year is estimated from the style.') : '';
  const note = typeof w.windowNote === 'string' ? w.windowNote.trim() : '';
  const base = { kind, sources: [], rough: partial, checkedAt: '', vintageQuality: null };
  if (kind === 'import') {
    return { ...base, label: importedName(w), detail: `Drinking window from your import.${half}` };
  }
  if (kind === 'claude') {
    return { ...base, label: "Claude's estimate", rough: true, detail: `${note || 'Claude’s estimate from the label: a rough guide.'}${half}` };
  }
  if (kind === 'web') {
    const sources = cleanWindowSources(w.windowSources);
    const checked = fmtCheckedAt(w.windowCheckedAt);
    return {
      ...base,
      label: sources.length ? `Published sources (${sources.length})` : 'Published sources',
      detail: `${note || 'Drinking window from published sources.'}${checked ? ` Checked ${checked}.` : ''}${half}`,
      sources,
      checkedAt: checked,
    };
  }
  return { ...base, label: 'Your window', detail: `You set this drinking window.${half}` };
}

// ---------- Quarters ----------

function asDate(d) {
  return d instanceof Date ? d : (parseLocalDate(d) || new Date(NaN));
}

export function quarterOf(date) {
  const d = asDate(date);
  return { year: d.getFullYear(), q: Math.floor(d.getMonth() / 3) + 1 };
}
export function quarterStart({ year, q }) {
  return new Date(year, (q - 1) * 3, 1);
}
export function quarterEnd({ year, q }) {
  return new Date(year, q * 3, 0, 23, 59, 59, 999);
}
export function addQuarters({ year, q }, n) {
  const idx = year * 4 + (q - 1) + n;
  return { year: Math.floor(idx / 4), q: (idx % 4) + 1 };
}
export function quarterLabel({ year, q }) {
  return `Q${q} ${year}`;
}

/** First instant after the window: 1 Jan of the year after `to`. */
function windowEndExclusive(to) {
  return new Date(to + 1, 0, 1);
}

// ---------- Readiness ----------

/** Fractional year, e.g. 1 Jul 2026 ≈ 2026.5. */
function yearFraction(d) {
  const y = d.getFullYear();
  const start = new Date(y, 0, 1);
  return y + (d - start) / (new Date(y + 1, 0, 1) - start);
}

/**
 * Status of a wine's window relative to today.
 * too-young | approaching | ready | peak | late | past
 *   approaching: window opens within a year
 *   late ("Drink soon"): in the last fifth of the window, capped at the final
 *     two years (so a 40-year window isn't "drink soon" for eight years) and at
 *     least the final year
 *   past: the window is over (isPastWindow, the same rule as the plan's "Past window")
 * An estimated or reference window changes status some months after New Year (see "Approximate edges").
 */
export function readiness(w, today = new Date()) {
  const win = effectiveWindow(w, today);
  const { from, to, peak } = win;
  if (isPastWindow(win, today)) return 'past';
  if (today < opensOn(win, 1)) return 'too-young';
  if (today < opensOn(win)) return 'approaching';
  // A rough window's inner steps (peak, drink soon) don't fall on 1 January either.
  const y = yearFraction(today) - (win.softTo ? 0.25 : 0);
  const span = to + 1 - from;
  const remaining = to + 1 - y;
  if (remaining <= Math.max(1, Math.min(2, span * 0.2))) return 'late';
  if (Math.abs(y - (peak + 0.5)) <= Math.max(1, span * 0.15)) return 'peak';
  return 'ready';
}

export const READINESS_LABELS = {
  'too-young': 'Hold',
  approaching: 'Nearly ready',
  ready: 'Ready',
  peak: 'At peak',
  late: 'Drink soon',
  past: 'Past window',
};

// ---------- Drink plan ----------

/**
 * Bottles of each wine removed since the start of today's quarter, from the
 * history log ({wineId, date, qty}). Used to keep a quarter's quota fixed.
 */
function openedThisQuarter(consumed, today) {
  const map = new Map();
  if (!Array.isArray(consumed)) return map;
  const qStart = quarterStart(quarterOf(today));
  for (const c of consumed) {
    if (!c || c.wineId == null) continue;
    const d = parseLocalDate(c.date);
    if (!d || d < qStart || d > today) continue;
    const n = Math.floor(Number(c.qty ?? 1));
    if (!(n > 0)) continue;
    map.set(c.wineId, (map.get(c.wineId) || 0) + n);
  }
  return map;
}

function scheduleWith(w, today, opened, limit = Infinity) {
  const n = Math.min(bottleCount(w), limit);
  if (!n) return [];
  const win = effectiveWindow(w, today);
  // Overdue, or in the months after a rough last year: all now.
  if (today >= windowEndExclusive(win.to)) return Array.from({ length: n }, () => new Date(today));
  // Spread over what's left of the window, anchored to the start of the current
  // quarter (or the window's opening, if later). Bottles already opened this
  // quarter are added back and then dropped from the front of the schedule, so
  // opening this quarter's bottle clears it rather than pulling the next one in.
  const total = bottleCount(w) + opened;
  const winStart = opensOn(win);
  const winEnd = windowEndExclusive(win.to);
  const qStart = quarterStart(quarterOf(today));
  const start = winStart > qStart ? winStart : qStart;
  const step = (winEnd - start) / total;
  const out = [];
  for (let k = opened; k < opened + n; k++) {
    const d = new Date(start.getTime() + step * (k + 0.5));
    out.push(d < today ? new Date(today) : d);
  }
  return out;
}

/**
 * Spread a wine's remaining bottles evenly across what is left of its window,
 * so a case of 12 with 3 years left becomes "one bottle a quarter".
 * Returns one Date per bottle in stock, earliest first.
 * @param {object} [opts] `{ consumed }`: the history log, so bottles opened
 *   earlier this quarter count towards this quarter's quota.
 */
export function scheduleBottles(w, today = new Date(), opts = {}) {
  const opened = openedThisQuarter(opts.consumed, today).get(w.id) || 0;
  return scheduleWith(w, today, opened);
}

export const PLAN_BUCKETS = [
  { key: 'overdue', label: 'Past window', hint: 'Best enjoyed, shared or gifted soon' },
  { key: 'thisQ', label: 'This quarter', hint: '' },
  { key: 'nextQ', label: 'Next quarter', hint: '' },
  { key: 'year', label: 'Within a year', hint: '' },
  { key: 'later', label: 'Later', hint: 'Cellar these' },
];

/**
 * Build the drink plan for a cellar.
 * @param {object} [opts] `{ consumed }`: the history log (see scheduleBottles).
 * @returns {{buckets: Record<string, Array<{wine, count, due:Date, window}>>, totals: Record<string, number>, quarters}}
 *   Buckets are sorted most urgent first: by window end then due date, except
 *   "later", which is sorted by when the next bottle is due.
 */
export function buildPlan(wines, today = new Date(), opts = {}) {
  const thisQ = quarterOf(today);
  const nextQ = addQuarters(thisQ, 1);
  const thisQEnd = quarterEnd(thisQ);
  const nextQEnd = quarterEnd(nextQ);
  const yearEnd = quarterEnd(addQuarters(thisQ, 3));
  const buckets = Object.fromEntries(PLAN_BUCKETS.map((b) => [b.key, []]));
  const totals = Object.fromEntries(PLAN_BUCKETS.map((b) => [b.key, 0]));
  const opened = openedThisQuarter(opts.consumed, today);

  for (const wine of wines || []) {
    if (!wine || !bottleCount(wine)) continue;
    const win = effectiveWindow(wine, today);
    const past = isPastWindow(win, today);
    const dates = scheduleWith(wine, today, opened.get(wine.id) || 0);
    const counts = { overdue: 0, thisQ: 0, nextQ: 0, year: 0, later: 0 };
    const firstDue = {};
    for (const d of dates) {
      const key = past ? 'overdue' : d <= thisQEnd ? 'thisQ' : d <= nextQEnd ? 'nextQ' : d <= yearEnd ? 'year' : 'later';
      counts[key]++;
      if (!firstDue[key]) firstDue[key] = d;
    }
    for (const key of Object.keys(counts)) {
      if (!counts[key]) continue;
      buckets[key].push({ wine, count: counts[key], due: firstDue[key], window: win });
      totals[key] += counts[key];
    }
  }
  for (const key of Object.keys(buckets)) {
    buckets[key].sort(key === 'later'
      ? (a, b) => a.due - b.due || a.window.to - b.window.to
      : (a, b) => a.window.to - b.window.to || a.due - b.due);
  }
  return { buckets, totals, quarters: { thisQ, nextQ } };
}

/** Next suggested opening date for a single wine (first scheduled bottle). */
export function nextOpenDate(w, today = new Date(), opts = {}) {
  // Only the first date is needed: don't build the whole schedule (this runs
  // inside sort comparators).
  const opened = openedThisQuarter(opts.consumed, today).get(w.id) || 0;
  const d = scheduleWith(w, today, opened, 1);
  return d.length ? d[0] : null;
}

/** Bottles grouped by the year their window closes — for the timeline chart. */
export function bottlesByDrinkBy(wines, today = new Date()) {
  const map = new Map();
  for (const w of wines || []) {
    const n = w ? bottleCount(w) : 0;
    if (!n) continue;
    const win = effectiveWindow(w, today);
    // Its rough last year is behind us but it isn't past yet: it closes about now.
    const to = isPastWindow(win, today) ? win.to : Math.max(win.to, today.getFullYear());
    map.set(to, (map.get(to) || 0) + n);
  }
  return [...map.entries()].sort((a, b) => a[0] - b[0]);
}
