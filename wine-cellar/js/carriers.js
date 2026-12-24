// Which other shops carry the producers whose wines the usual shops often lack. Made by comparing the
// shops' public catalogues with the wine database, so each shop is asked only about producers it is
// known to stock; shopprices.js loads this when a wine still has no price. Every shop was checked to
// answer a web page and to charge about what others do for wines both have.
/** Shops by country ('' is the US): { place: { host: name } }. CARRIED counts through them in this order. */
export const CARRIERS = {
  '': {
    'atozliquorny.com': 'A To Z Liquor', 'arthurcantina.com': 'Arthur Cantina Wine & Liquor', 'artisan.wine': 'Artisan W&S',
    'www.benchmarkwineandspirits.com': 'Benchmark Wine and Spirits', 'www.bleuprovencefinewines.com': 'Bleu Provence Fine Wines',
    'bottleshopandtastingroom.com': 'Bottle Shop & Tasting Room', 'bottlesfinewine.com': 'Bottles Fine Wine', 'thebourboncentral.com': 'Bourbon Central',
    'www.broadwayspirits.com': 'Broadway Spirits', 'www.buymyliquor.com': 'BuyMyLiquor', 'canals-liquors-pennsauken.myshopify.com': 'Canal’s Liquors Pennsauken',
    'casewinelife.com': 'Case Wine Life', 'chambersstwines.com': 'Chambers Street Wines', 'chililiquor.com': 'Chili Discount Liquor', 'chipsliquor.com': 'Chips Liquor',
    'claritywineshop.com': 'Clarity Wine', 'communitywineandspirits.com': 'Community Wine and Spirits', 'powerhouse.coolvines.com': 'CoolVines Powerhouse',
    'corktreewineandliquors.com': 'Corktree', 'countrysips.com': 'Country Sips', 'crestviewliquors.com': 'Crestview Liquors', 'dewinespot.co': 'De Wine Spot',
    'districtchampagne.com': 'District Champagne', 'www.donsliquorsandwine.com': 'Don’s Liquors & Wine', 'dosolivosmarkets.com': 'Dos Olivos Markets',
    'dripliquor.com': 'Drip Liquor', 'elcerritoliquor.com': 'El Cerrito Liquor', 'englewoodwinemerchants.com': 'Englewood Wine Merchants',
    'www.envoyerfinewines.com': 'Envoyer Imports', 'flightwineshop.com': 'Flight Wine Shop', 'goldmedalwineclub.com': 'Gold Medal Wine Club', 'grainvine.com': 'Grain & Vine',
    'grwwine.com': 'GRW Wine Collection', 'www.hstliquors.com': 'H St Liquors', 'www.hamptonswineshoppe.com': 'Hamptons Wine Shoppe',
    'www.holidayhouseliquor.com': 'Holiday House Liquor', 'jensensliquors.com': 'Jensens Liquors', 'kakaakowine.com': 'Kakaako Wine',
    'winewarehousestore.com': 'Kosher Wine Warehouse', 'labarricavinoteca.com': 'La Barrica Vinoteca', 'www.somoslalicorera.com': 'La Licorera',
    'lastbottlewines.com': 'Last Bottle Wines', 'liquorbardelivery.com': 'Liquor Bar Delivery', 'www.liquorcave.com': 'Liquor Cave', 'www.liquorexpress.us': 'Liquor Express',
    'liquorverse.com': 'LiquorVerse', 'ludwigsfinewine.com': 'Ludwig Fine Wine', 'macyswineshop.com': 'MacysWine Shop', 'malibuliquorandwine.com': 'Malibu Liquor & Wine',
    'melville-wine.com': 'Melville Wine', 'merchantofwine.com': 'Merchant of Wine', 'mmwineliquor.com': 'MM Wine & Liquor', 'www.nestorliquor.com': 'Nestor Liquor',
    'panamericanwines.com': 'Pan American Wines & Spirits', 'shop.parkplazaliquor.com': 'Park Plaza Liquor and Deli', 'pbexpressliquor.com': 'PB Express', 'pjwine.com': 'PJ Wine',
    'preetliquor.com': 'Preet’s Liquors', 'primalwine.com': 'Primal Wine', 'primoliquors.com': 'Primo Liquors', 'rancholiquoronline.com': 'Rancho Liquor Online',
    'mdpliquorfl.com': 'Rare Pour by MDP Liquor', 'www.rayswine.com': 'Ray’s Wine & Spirits', 'www.realliquor1.com': 'Real Liquor',
    'redneckwinecompany.com': 'Redneck Wine Company', 'sailinliquor.com': 'Sail In Market', 'sommselect.com': 'SommSelect', 'www.subwine.com': 'Subwine',
    'superkingmarkets.com': 'Super King Markets', 'sml-uncorked.com': 'Supermarket Liquors', 'www.tenleymarketliquor.com': 'Tenley Market Liquor',
    'thebestwinestore.com': 'The Best Wine Store', 'www.theboozeoutlet.com': 'The Booze Outlet', 'www.thebottlehousesd.com': 'The Bottle House',
    'theepicureantrader.com': 'The Epicurean Trader', 'theliquorstore.com': 'The Liquor Store', 'www.thewinecellargroup.com': 'The Wine Cellar Group',
    'thewineconcierge.co': 'The Wine Concierge', 'thewinefeed.com': 'The Wine Feed', 'winesf.com': 'The Wine House', 'tiburonwines.com': 'Tiburon Wine Library',
    'tonyswineonline.com': 'Tony’s Wine', 'unionsquarewines.shop': 'Union Square Wines', 'unwindbottleshop.com': 'Unwind Bottle Shop', 'valentineliquors.com': 'Valentine Liquors',
    'vervewine.com': 'Verve Wine', 'vinecellarreserve.com': 'Vine & Cellar Reserve', 'vinosite.com': 'Vino Fine Wine & Spirits',
    'www.vintage38greendale.com': 'Vintage 38 Wine Merchant', 'www.vintageberkeley.com': 'Vintage Berkeley', 'vintagemattituck.com': 'Vintage Mattituck',
    'vintagewineandspirits.com': 'Vintage Wine & Spirits', 'vsliquor.com': 'vsliquor.com', 'checkout.wallywine.com': 'Wally’s',
    'wheatleywineandspirits.com': 'Wheatley Wine & Spirits', 'www.whitehorsewine.com': 'White Horse Wine and Spirits', 'winebarrel.com': 'Wine barrel Plus',
    'wineconsigners.com': 'Wine Consigners', 'www.winedispensary.com': 'Wine Dispensary', 'www.winemonthclub.com': 'Wine of the Month Club', 'winepalacemi.com': 'Wine Palace',
    'winekey.com': 'WineKey', 'winesfromitaly.com': 'Wines From Italy', 'woodstockwineandliquor.com': 'Woodstock Wine & Liquor',
  },
  Argentina: {
    'tienda.aldosvinoteca.com': 'Aldos Vinoteca',
  },
  Aruba: {
    'groceriestogoaruba.com': 'GroceriesToGo Aruba',
  },
  Australia: {
    'acellars.com.au': 'Annandale Cellars', 'artisanwine.com.au': 'Artisan Wines', 'www.bathirstliquor.com.au': 'Bathirst Liquor', 'www.boozeit.com.au': 'boozeit.com.au',
    'bottle-stop.com.au': 'Bottle Stop', 'www.bravenewworld.wine': 'BraveNewWorld.Wine', 'buywines.com.au': 'Buy Wines', 'canterburywines.au': 'Canterbury Wines',
    'caravanwinesandspirits.com.au': 'Caravan Wines & Spirits', 'cardwellcellars.com': 'Cardwell Cellars', 'carwyncellars.com.au': 'Carwyn Cellars',
    'cbdcellars.sydney': 'CBD Cellars', 'www.divino.com.au': 'divino.com.au', 'eastendcellars.com.au': 'East End Cellars', 'edcellars.com.au': 'Edinburgh Cellars',
    'fivewaycellars.com.au': 'Five Way Cellars', 'goodwoodcellars.com.au': 'Goodwood Cellars', 'www.grandcruwineshop.com.au': 'Grand Cru Wineshop & Cellar',
    'grevilleawines.com.au': 'Grevillea Wines', 'haoyuefinewine.com.au': 'HaoYue Fine Wine', 'www.internationalfinewines.com.au': 'International Fine Wines',
    'shop.lamontscott.com.au': 'Lamont’s Cottesloe', 'liquorcentre.com.au': 'Liquor Centre', 'liquorshed.com.au': 'Liquor Shed', 'mvliquor.com.au': 'Malvern Valley Liquor',
    'maneliquor.com.au': 'Mane Specialist Bottleshop', 'missameliegourmet.com.au': 'Miss Amelie Gourmet', 'www.monacellars.com.au': 'Monacellars Wine & Spirits',
    'mrwines.com': 'mrwines.com', 'www.paulsliquor.com.au': 'Paul’s Liquor', 'rathdownecellars.com.au': 'Rathdowne Cellars', 'www.rayjordanwine.com.au': 'Ray Jordan Wine',
    'www.sessionsliquorstores.com.au': 'Sessions At Arden', 'spiritstreet.com.au': 'Spirit Street', 'www.templestowecellars.com.au': 'Templestowe Cellars',
    'wine.thestunnedmullet.com.au': 'The Stunned Mullet Wine', 'www.tasmanianwinecentre.com.au': 'The Tasmanian Wine Centre', 'thewhiskyclub.com.au': 'The Whisky Club AU',
    'thewhiskyhub.com.au': 'The Whisky Hub', 'www.whiskywinesake.com.au': 'Whisky Wine Sake', 'wineanimal.com.au': 'Wine Animal', 'www.winecow.com.au': 'Wine Cow',
    'winemore.com.au': 'Wine More Cellars', 'winetrust.com': 'Winetrust', 'theworldofwine.com.au': 'World Of Wine Store',
  },
  Austria: {
    'shop.doellerer.at': 'Döllerer Weinhaus', 'www.trinkvergnuegen.shop': 'Trinkvergnügen', 'vinoboutique.at': 'Vinoboutique', 'vinovistara.com': 'VinoVistara',
    'www.weinatelier-agnes.com': 'Weinatelier Agnes', 'weinstein-finewine.com': 'Weinstein Finewine', 'wine-intelligence.com': 'Wine-Intelligence',
  },
  Belgium: {
    'www.cavesdefrance.be': 'Caves de France', 'www.drinksonline.be': 'Drinksonline', 'ginwinkel.be': 'Gin & Wine Store', 'ginsonline.com': 'Ginsonline',
    'www.lambrechtwijnen.be': 'Lambrecht Wijnen', 'larco.shop': 'L’ARCO Shop', 'spiritswijnen.be': 'Spirits-Wijnen & Co', 'vineur.be': 'Vineur', 'vitisvin.be': 'Vitis Vin',
    'wijnenjacobs.be': 'Wijnen Jacobs', 'wijnenlecompte.be': 'Wijnen Le Compte',
  },
  Brazil: {
    'www.viavini.com.br': 'Via Vini', 'wineaholic.com.br': 'Wineaholic',
  },
  Canada: {
    '1933liquorco.com': '1933 Liquor Co', 'www.bswliquor.com': 'BSW Liquor', 'clbspirits.com': 'CLB Spirits', 'craftcellars.ca': 'Craft Cellars',
    'kenastonwine.com': 'Kenaston Wine Market', 'limeliquor.ca': 'Lime Liquor', 'liquorvalet.ca': 'Liquor Valet', 'marketwines.ca': 'Market Wines',
    'mywinecanada.com': 'My Wine Canada', 'www.npwines.com': 'Nicholas Pearce Wines', 'okanagancellars.com': 'Okanagan Estate Wine Cellars',
    'www.parksideliquor.ca': 'Parkside Liquor Beer & Wine', 'spliquor.ca': 'South Park Liquor', 'www.thelivingvine.ca': 'The Living Vine',
    'www.thewinehousewinnipeg.com': 'The Winehouse', 'vinearts.ca': 'Vine Arts', 'vinestyles.ca': 'Vine Styles', 'willowparkwines-sk.com': 'willowparkwines-sk.com',
  },
  Chile: {
    'clickwine.cl': 'Clickwine', 'elmundodelvino.cl': 'El Mundo del Vino', 'ewine.cl': 'Ewine.cl', 'tastewine.cl': 'Tastewine', 'thewinery.cl': 'The Winery',
    'vinopolis.cl': 'Vinopolis', 'www.vinospremiumconcon.cl': 'Vinos Premium Concón',
  },
  Colombia: {
    'cava.com.co': 'Cava Wine Bar', 'dislicores.com': 'Dislicores', 'www.vinissimo.com.co': 'Vinissimo',
  },
  Cyprus: {
    'dynamiccellars.com': 'Dynamic Cellars', 'expresscava.com': 'ExpressCava',
  },
  Denmark: {
    'coolwines.dk': 'Coolwines.dk', 'lundvine.dk': 'Lund Vine', 'www.theis-vine.dk': 'Theis Vine', 'vinea.dk': 'Vinea', 'vinobleodense.dk': 'Vinoble Odense',
    'whiskyogvin.dk': 'whiskyogvin.dk', 'winesomm.dk': 'WineSomm',
  },
  Estonia: {
    'winecraft.ee': 'Wine Craft',
  },
  France: {
    'leshop.boutiquevini.com': 'Boutique Vini', 'checkout.callmewine.fr': 'Callmewine FR', 'cave-st-lubin.com': 'Cave saint lubin',
    'checkout.gourmet.galerieslafayette.com': 'Galeries Lafayette Le Gourmet', 'jusdelavigne.fr': 'JusdelaVigne', 'www.laboutiquedesvinsetdessaveurs.fr': 'La Boutique des Vins',
    'cave-du-moros.myshopify.com': 'La cave du Moros', 'lacaverossi.fr': 'La Cave Rossi', 'lacrypteduvin.fr': 'La Crypte du Vin',
    'vinotheque-troyes.com': 'La Vinothèque de Troyes', 'www.lebaroudeurduvin.com': 'Le Baroudeur du Vin', 'lecaveaudespepites.com': 'Le caveau des pépites',
    'www.lescoqsduvin.fr': 'Les Coqs du Vin', 'www.lesvinsdecarole.com': 'Les Vins de Carole', 'www.mareehaute.vin': 'Marée Haute', 'spirit-wine-select.com': 'Spirit & Wine',
    'trinquay.fr': 'Trinquay', 'vin8.fr': 'VIN8', 'vinodelice.com': 'Vinodelice', 'wine-centre.com': 'Wine Centre', 'www.winenot-morzine.com': 'Winenot Morzine',
    'winess.com': 'Winess',
  },
  Germany: {
    'shop.123weine.de': '123Weine', 'aixvinum.de': 'AixVinum', 'baumann-weine.de': 'Baumann', 'bottle-hero.de': 'Bottle Hero', 'shop.club-of-wine.de': 'Club of Wine',
    'die-weinbrueder.de': 'Die Weinbrüder', 'www.dorner-wein.de': 'Dorner Weinlager', 'favino.de': 'favino.de', 'www.feinste-weine.de': 'feinste-weine.de',
    'stralsund-greifswald.food-pipe.de': 'foodpipe Stralsund & Greifswald', 'hauschildweine.de': 'Hauschildweine', 'israelwein.de': 'israelwein.de',
    'jm-weinshop.de': 'Jörg Müller Weinshop', 'shop.klauss.de': 'Klauss & Klauss', 'leons-weinhaus.de': 'Leons Weinhaus', 'morenaturalwine.com': 'MORE Natural Wine',
    'www.mygreekwine.de': 'Mygreekwine', 'rossini-shop.de': 'Rossini', 'the-winehouse.de': 'The Winehouse', 'www.videli.de': 'viDeli', 'vineas.shop': 'Vineas.Shop',
    'vinocentral.de': 'Vinocentral', 'vinosas.com': 'Vinosas', 'vinothello.de': 'Vinothello', 'vins.de': 'Vins Weinhandel', 'www.wasgau-weinshop.de': 'Wasgau Weinshop',
    'www.wein-musketier.de': 'Wein-Musketier', 'weinatolien.de': 'Weinatolien', 'weingaumen.com': 'weingaumen.com', 'www.weingood.de': 'Weingood',
    'genusshandwerk.berlin': 'Weingärtners Genusshandwerk', 'holygrailwines.de': 'Weinhandel Holy Grail Köln', 'www.weinhandel-peral.de': 'Weinhandel Peral',
    'www.weinhandlung-nientiedt.de': 'Weinhandlung Peter Nientiedt', 'weinhaus-paus.de': 'Weinhaus Otto Paus', 'www.weinlager-barkhausen.de': 'Weinlager Barkhausen',
    'weinpalais.eu': 'Weinpalais', 'weinpunktonline.de': 'Weinpunkt', 'weinvertikale.de': 'Weinvertikale', 'wineandsenses.de': 'Wine & Senses', 'winefactory.shop': 'WineFactory',
  },
  Greece: {
    'www.wine.gr': 'Wine.Gr',
  },
  Guatemala: {
    'vinoteca.gt': 'Vinoteca Guatemala',
  },
  Honduras: {
    'super-del-corral.myshopify.com': 'Super del Corral',
  },
  'Hong Kong': {
    'costawinehk.com': 'Costa Wine', 'decowines.hk': 'DECO Wines', 'etcwineshops.com': 'Etc Wine Shops', 'www.frenchwinedirect.com.hk': 'French Wine Direct',
    'ginsbergchan.com': 'Ginsberg+Chan Wine Merchants Asia', 'grapengrain.com': 'Grape n Grain', 'hkonlinewineshop.com': 'HKOnlineWineShop',
    'www.jebsenwinesandspirits.com': 'jebsenwinesandspirits.com', 'www.jointekfinewines.com.hk': 'Jointek Fine Wines', 'www.mywineman.com': 'My Wine Man',
    'www.omycellar.com': 'OMY Cellar', 'onecellarhongkong.com': 'One Cellar Hong Kong', 'openbottle.com.hk': 'Open Bottle', 'www.twomoreglasses.com': 'twomoreglasses.com',
    'victoriawines.com.hk': 'Victoria Wines', 'www.winebrothers.com.hk': 'Wine Brothers', 'winecloud.hk': 'Wine Cloud', 'winematchhk.com': 'Wine Match',
    'winepleasehk.com': 'Wine Please! Hong Kong', 'winedeals.wineworld.com.hk': 'WineWorld HK',
  },
  India: {
    'bottlestoreblr.com': 'Bottle Store',
  },
  Iraq: {
    'gbottleshop.com': 'G Bottle Shop',
  },
  Ireland: {
    'www.cavavin.ie': 'Cavavin Ireland', 'criadowines.ie': 'Criado Wines', 'finewines.ie': 'Fine Wines', 'martinsofflicence.ie': 'Martins Off Licence',
    'www.obrienswine.ie': 'O’Briens Wine', 'spiritlytrade.ie': 'Spiritly Trade IE', 'thegrapevinedublin.ie': 'The Grapevine', 'www.thenudewineco.ie': 'The Nude Wine Co',
    'wicklowwineco.ie': 'The Wicklow Wine Co', 'thewinebuff.com': 'The Wine Buff', 'www.webwines.ie': 'WebWines IE', 'winesdirect.ie': 'Wines Direct Ireland',
  },
  Italy: {
    'anno.wine': 'ANNO', 'bacchusenoteca.com': 'Bacchus Enoteca', 'bottleofitaly.com': 'Bottle of Italy', 'www.cartadeivinicdv.com': 'Carta dei Vini', 'clickwine.it': 'Clickwine',
    'drinkshopstore.com': 'drinkshopstore.com', 'enotecaciccotti.it': 'Enoteca Ciccotti', 'enotecasolaria.com': 'Enoteca Solaria', 'winelivingitalia.it': 'Enoteca Wine Living',
    'enotecailvino.it': 'Enotecailvino', 'www.enotechepiave.it': 'Enoteche Piave', 'www.glassenoteca.it': 'GlassEnoteca', 'htshop.it': 'htshop.it',
    'italianwineselection.com': 'Italian Wine Selection', 'johnstonfinewines.com': 'Johnston Fine Wines', 'supergal-s-r-l.myshopify.com': 'Supergal',
    'thegrapesjuice.com': 'The Grapes Juice', 'www.vineriafavalli.it': 'Vineria Favalli', 'wineemore.com': 'Wine&More', 'winehundred.com': 'Winehundred',
  },
  Japan: {
    'bottleofjapan.com': 'Bottle Of Japan', 'cellardoorfinewine.jp': 'Cellar Door Aoyama', 'linx-as.store': 'linx-as.store', 'vinvino-wineshop.com': 'Vinvino',
    'winenation.jp': 'winenation.jp',
  },
  Jersey: {
    'liberationwinebeerstore.je': 'Liberation Wine & Beer Store', 'lovewine.je': 'Love Wine',
  },
  Jordan: {
    'dara.jo': 'Dara',
  },
  Lebanon: {
    'www.enoteca.com.lb': 'Enoteca',
  },
  Lithuania: {
    'vinsdefrance.lt': 'VinsdeFrance.lt', 'vinvin.lt': 'Vinvin',
  },
  Luxembourg: {
    'www.vinoteca.lu': 'Vinoteca.lu',
  },
  Malaysia: {
    'klec.jayagrocer.com': 'Jaya Grocer',
  },
  Mexico: {
    'cavacharmat.com': 'Cava Charmat', 'elmaridaje.mx': 'El Maridaje Licorería', 'enoterra.mx': 'Enoterra Wine Market', 'www.importacionescantabria.com': 'ImportacionesCantabria',
    'lasbarricas.mx': 'LasBarricas', 'uncorkmexico.com': 'Uncork Mexico', 'vinoelvino.mx': 'Vino el Vino', 'vinoparatodos.mx': 'Vino Para Todos',
    'vinosylicores.com': 'vinosylicores.com',
  },
  'New Zealand': {
    'advintage.co.nz': 'Advintage Wine', 'beerandwine.co.nz': 'Beer and Wine Co', 'blackbullliquorthames.co.nz': 'Black Bull Liquor Thames',
    'liquorlibrary.co.nz': 'Liquor Library', 'liquorstaronline.co.nz': 'Liquor Star Online', 'normanbyfinewines.co.nz': 'Normanby Fine Wines',
    'thirstyliquorpukekohe.co.nz': 'Thirsty Liquor Pukekohe', 'unitedcellars.co.nz': 'United Cellars NZ', 'winedirect.co.nz': 'winedirect.co.nz',
  },
  Nigeria: {
    'anytimeliquor.com': 'Anytime Liquor',
  },
  Peru: {
    'kahanlicores.pe': 'Kahan Licores', 'licoreriasunidas.pe': 'Licorerias Unidas', 'zingarowine.com': 'Zingaro Wine',
  },
  Portugal: {
    '1001vinhos.com': '1001 Vinhos', 'www.almadeportugal.com': 'Alma de Portugal', 'www.creative-gourmet.com': 'Creative Gourmet', 'domvinho.com': 'Dom Vinho',
    'garrafeiradailha.com': 'Garrafeira da Ilha', 'portucalefinewines.com': 'Portucale Fine Wines', 'www.thewinecompany.eu': 'The Wine Company Portugal',
    'www.vinogrande.pt': 'Vinogrande', 'winestuff.pt': 'Wine & Stuff', 'yonwine.com': 'Yon Wine',
  },
  Singapore: {
    '1976winehours.com': '1976 Winehours', 'boundbywine.com': 'BoundbyWine', 'centurywines.com.sg': 'Century Wines', 'grandcruwines.com': 'Grand Cru', 'iwine.sg': 'iWine.sg',
    'www.enjoymowine.com': 'Mowine', 'popupwine.com.sg': 'Pop Up Wine', 'thevintageclub.sg': 'The Vintage Wine Club Singapore', 'vini-vino.com': 'Vini Vino',
    'winecreek.sg': 'Wine Creek', 'www.wineswholesales.com.sg': 'Wines Wholesales', 'www.winesnspirits.sg': 'Wines ’N’ Spirits',
  },
  'South Africa': {
    'www.drydockliquor.co.za': 'Dry Dock Liquor', 'mothercityliquor.co.za': 'Mothercity Liquor', 'vino.co.za': 'Vino', 'wineinthewarehouse.co.za': 'Wine In The Warehouse',
  },
  'South Korea': {
    'winedrop.co.kr': 'Winedrop', 'winezip.co.kr': 'winezip.co.kr',
  },
  Spain: {
    'bacoenoteca.es': 'Baco', 'www.clubcuvee.com': 'Club Cuvée', 'www.cuvee3000.com': 'Cuvée 3000', 'www.elcuentavinos.com': 'ElCuentavinos',
    'www.masquecervezas.es': 'Mas Que Cervezas', 'www.pirineugourmet.com': 'Pirineu Gourmet', 'vilavins.com': 'Vila Vins', 'www.vinetibo.es': 'VINETiBO',
    'vinnalia.com': 'Vinnalia', 'vinumenoteca.es': 'Vinum Enoteca',
  },
  Sweden: {
    'densidsteflaske.se': 'Den Sidste Flaske SE', 'livelywines.se': 'Lively Wines',
  },
  Switzerland: {
    'www.caveamann.swiss': 'Cave Amann SA', 'donativini.ch': 'Donati Vini', 'fuxweine.ch': 'Fux Weine', 'kapweine.ch': 'Kapweine', 'caveaudebacchus.ch': 'Le Caveau de Bacchus',
    'meineweine.ch': 'meineweine.ch', 'www.mein-wein.ch': 'MeinWein', 'www.mehrwein.ch': 'Réka wein&mehr', 'schumacherweine.ch': 'schumacherweine.ch',
    'sonidovino.ch': 'SonidoVino', 'thewinefamily.ch': 'thewinefamily.ch', 'www.torevitis.ch': 'Torevitis', 'unicovino.ch': 'Unicovino Schweiz',
    'www.vinodiverso.ch': 'Vino Diverso',
  },
  Taiwan: {
    'domaine.com.tw': 'Domaine Wine Cellars',
  },
  Thailand: {
    'thebottlesbkk.store': 'The Bottles BKK Store',
  },
  UK: {
    'abbeyfinewines.com': 'Abbey Fine Wines', 'addisonwines.com': 'Addison Wines', 'aitkenwines.com': 'Aitken’s', 'www.alticciowinestore.co.uk': 'Alticcio Wine Store',
    'winegod.co.uk': 'Bacchanalia', 'baythornewines.co.uk': 'Baythorne Wines', 'www.beckfordbottleshop.com': 'Beckford Bottle Shop', 'www.billericaywines.com': 'Billericay Wines',
    'cambridgewineampthill.com': 'Cambridge Wine Ampthill', 'carousewines.co.uk': 'Carouse Wines', 'chwinemerchants.co.uk': 'CH Wine Merchants',
    'www.charliesdrinksstore.co.uk': 'Charlie’s Drinks Store', 'corkofthenorth.co.uk': 'Cork of the North', 'www.drinkfinder.co.uk': 'Drink Finder',
    'www.darcywine.co.uk': 'D’Arcy Wines', 'fadetoblackwine.com': 'Fade to Black Social', 'fairviewwines.co.uk': 'Fairview Wines', 'www.finewinecellar.co.uk': 'Fine Wine Cellar',
    'www.finewinedirect.co.uk': 'Fine Wine Direct', 'www.fletcherdrinks.co.uk': 'Fletcher Drinks', 'www.forestwines.com': 'Forest wines', 'grapesandhops.co.uk': 'GrapesAndHops',
    'www.harrogatefinewinecompany.com': 'Harrogate Wines', 'haywines.co.uk': 'Hay Wines', 'hedonism.co.uk': 'Hedonism Wines', 'homedeliverywine.com': 'Home Delivery Wine',
    'checkout.houseofdecant.com': 'House of Decant', 'latitudewine.co.uk': 'Latitude Wine & Liquor Merchant', 'www.londonendwines.com': 'London End Wines',
    'www.mikeoldfieldwines.co.uk': 'M&M Personal Vintners', 'maharajadrinks.com': 'Maharaja Drinks', 'www.montywines.co.uk': 'Monty Wines',
    'www.oldchapelcellars.co.uk': 'Old Chapel Cellars', 'orchardwines.co.uk': 'Orchard Wines', 'kksshopping.co.uk': 'Premier Kirkconnel', 'rvdrinks.com': 'R&V Drinks',
    'www.thesalusburywinestore.com': 'Salusbury Winestore & Bar', 'shrinetothevine.co.uk': 'Shrine To The Vine', 'southafricanshoplondon.co.uk': 'South African Shop London',
    'spywinesandspirits.co.uk': 'Spy Wines & Spirits', 'talkingwines.co.uk': 'Talking Wines', 'www.tanners-wines.co.uk': 'Tanners Wines',
    'www.thebottleclub.com': 'The Bottle Club', 'www.thebottleneck.co.uk': 'The Bottleneck', 'www.thecellarhand.co.uk': 'The Cellarhand',
    'www.theenglishwinecollection.co.uk': 'The English Wine Collection', 'generalwine.com': 'The General Wine Company', 'www.thegoodwineshop.co.uk': 'The Good Wine Shop',
    'www.therealwineco.co.uk': 'The Real Wine Co', 'www.thewinebox.co.uk': 'The Wine Box', 'thewinerackni.co.uk': 'The Wine Rack',
    'thewineroomschewmagna.com': 'The Wine Rooms Chew Magna', 'vinoshop.co.uk': 'The Wine Shop', 'tilleys-wines.com': 'Tilley’s Wines',
    'www.tivoliwines.co.uk': 'Tivoli Wines Cheltenham', 'topshopmaltby.com': 'Top Shop Premier Maltby', 'www.villeneuvewines.com': 'Villeneuve Wines',
    'vincowines.com': 'Vinco Fine Wines', 'vineandbine.co.uk': 'Vine & Bine', 'vinofandango.co.uk': 'Vino Fandango', 'waudhandfordwines.com': 'Waud Handford Wines',
    'whiskybrokersassociates.co.uk': 'Whisky Brokers Associates', 'wholebunchwines.co.uk': 'Whole Bunch Wines', 'winedealdirect.co.uk': 'Wine Deal Direct',
    'winenotitaly-shop.co.uk': 'Wine not Italy Store', 'www.wineraks.com': 'Wine Raks', 'www.wine-republic.co.uk': 'Wine Republic', 'www.wineshop.co.uk': 'Wine Shop',
    'www.wine-ta.co.uk': 'Wine Tasting Adventure', 'winecard.co.uk': 'Winecard', 'winepig.co.uk': 'WinePig', 'winespark.co.uk': 'WineSpark',
  },
  'the Netherlands': {
    'albertuswijnen.nl': 'Albertus Wijnen', 'epiceriedepijp.nl': 'Epicerie De Pijp', 'www.grapesandbarrels.nl': 'Grapes & Barrels', 'www.klossewines.nl': 'Klosse Wines',
    'nan-wijn.nl': 'Nan Wijn', 'www.nobelwijnen.nl': 'Nobel Wijnkoperij', 'oenopolis.vin': 'Oenopolis', 'rootring-wijnen.nl': 'Rootring wijnen',
    'totalgrandcru.com': 'Total Grand Cru', 'vendavini.nl': 'VendaVini', 'www.vinio.nl': 'vinio.nl', 'shop.walsjerot.nl': 'Walsjérôt',
    'wijnboodschap.nl': 'Wijn met een boodschap', 'www.wijn.com': 'wijn.com', 'www.arentzwijnen.nl': 'Wijnhandel M. Arentz', 'wijnvloot.nl': 'Wijnvloot',
  },
  'the Philippines': {
    'dplusbwines.com': 'D+B Wine Shop', 'shopsuki.ph': 'Shop Suki', 'wineclub.ph': 'The Wine Club', 'shop.winestory.com.ph': 'Wine Story', 'winesndrinks.com': 'Wines N Drinks',
  },
  'the UAE': {
    'royalspirit.ae': 'Royal Spirit',
  },
};
/** The producer's name, as houseKey in shopprices.js writes it → the shops' numbers, in base 36. One producer a line. */
export const CARRIED = new Map(`
13th street|4z
1820 tosti|2o
1988 salvatore san|8p 8n 8u
29|1s au
4 kilos vinicola|6l
7 8|8l
aa badenhorst|54 6j
abadal|dv 9k
abbatucci comte|dw 1v
abbazia anastasia santa|8p
accordini stefano|an
acumen|16 1r
adega cooperativa redondo|a9
adega eidos|be
adega moncao|ba
adega pegoes|bq 8c
adelsheim|6
agricole vallone|8p 93 6x
aine bouchard|7l
aine jaboulet paul|4s 6i 5p 5v 84 cd
air bel lagrave|1u
air bel perponcher|26
alain brumont|2a 61
alain chabanon|7x
alary|6f
albala toro|3i
albert bichot|4s
albert mann|1u
albert morot|8n 4c
alberto|8d
aldinger|6s 6y
alejandro fernandez|6i 2 di
alejandro san|18 4q
alexandre bain|6u
alexandre filaine|8n
alexandrins|cg 7v 96
alianca|a8
all saints|82
allendorf fritz|6p
alloro|3
allram|4o
almeida eugenio fundacao|ad a7 aa a9
almerita tasca|8w 4j
alorna quinta|a9 ac
alpha|49 6x du
alpha omega|3
alquier jean michel|5j
alta vista|1r 8p 8n
altair|e1 4p
altanza|26
altesino|7r
altos torona|14 v 8c
alvaro castro|c8
alvear|7b 55 e1 e2
alves sousa|co 7h dx
am mayer pfarrplatz|7g
amayna|5d
ambrogio folonari giovanni|94
amezola mora|dv 78
amiel mas|18
amiot pierre|cc
amiot servelle|8l
andes terrazas|9q 2w
andre mireille tissot|4s
andrea saint|4l 4g
andresen h j|a9 6 6i a5
angles|7j cc
angove|31 9p
anhel clos|5y
annies lane|35
ansgar clusserath|6i dv do
anthonij rupert|bo 8e
anthony road|6 d
antigua finca|bk
antinori|32
antiyal|63 9g 5d
antoine arena|4
antonin rodet|e4
antony saint|6g 6y 6f
apogee|2y
appiano michele san|8p 8t 93 8v
aquitania|4s a3 5a av 7v
ar lenoble|1u 4s 8o ca
aragona ciacci piccolomini|7f
aragonesas|6i
arbois fruitiere vinicole|9e
ardilley devise|8e
arenberg|4s 3y 6i ao 3g
argyros|7a
arkenstone|29
arlay|4g
armajan ormes|2r
arnaldo caprai|dl 8n
arnaud ente|dw 46
arnould michel|80
arnoux lachaux|w dw au
arques sieur|6l
arras house|3n
arthur metz|41
artinger feiler|6k
arvay|2d
arzuaga navarro|6i 1u 1k
astrolabe|9s 2g 1n 35 2y
ata rangi|3m
atamisque|63 cf 4p 8f
atauta dominio|26 1v 1n 1s 6i
attila gere|dy
attis|ab 6x
aubuisieres|1s 3 di
august kesseler|s co e2 dw
aupilhac|4 8h
aurelles|6i bc 6d
australia chandon|7t 3v
auvenay|d9 64 dw 8l 7r
auvernier|bf bi bj
avignonesi|8y 5u
avril juliette|1u 9g 6t
awa te|35
aydie|bz
azores|44 a9
b baron|2w
bacalhoa|4s
bache bru|4
backsberg|26 1e 4i
badagoni|0
badoux henri|g
bages haut monpelou|4s ba 8c
baillet hudelot|d9 dk
baladoz tour|c3 d1
balbo susana|4s dl 7p 9s 6i 53
baldacci|4t
balnaves coonawarra|3a
balthasar ress|44 3a
banfi|7x 7t 80
banrock station|30 9h 3g
banyan big|87
barahonda|bf
barbadillo|6i
barbeito|c0 dh bz
barberani|8v
barbier rene|ax
barboursville|b
barkan|90
barnett|26
baron lestac|7o dp
baronne|4m
barquero perez|2q 9n
barrabaque|4s
barta|1u
barthod ghislaine|1u
bartoli marco|8v 5u
barton guestier|9s
bas|7f
basin big|1v
bassermann dr geheimer jordan rat|8l
batasiolo|80
battaglia fazi|dl 42 3g
battenfeld spanier|1u
batterieberg immich|1x 44 3a
bauduc|cd
bava|2k
beaubois|8i
beaulieu|4s n 1t
beauregard|1u 7t 80 3s ay
beauregard clos|bw bt 6i
beauregard ducasse|2g 1q 68
beauvignac|dg
beck judith|4m
becker friedrich|63
begadanet|6t
belair comte liger|3h
bella stella|c3 co
bellavista|an
belle garde|1l
belles graves|26 6 6d
bellet|44
bellevue|4s c2
bellevue rose|41 6c
bending branch|o
benoit droin jean paul|7r cc
benton lane|18
berberana|7w
berdugo martin|a3 50
berens fort|4x
bergaglio castellari|cy
berger|6
beringer|z 8v 91
berlucchi guido|bq 8n
bernard moreau|8l
beronia|83
bersano|dk
berthet bondet|c3 8n
bertrand gerard|e 7k 2y
bey tamber|1s 1n 2
beyer leon|b1
beyerskloof|bb 6i cq ar e0 9v
bibian|dq
biblia chora|6x 6v di 6z
bichon cassignols|18
big house|4s 53
bigi|2e
bilbainas|1u 7y 9s as 9y
bilbao ramon|4p
bird hand|dj
bise pierre|26 2y
biston brillette|69 cc 5z
black box|x 1l 1p
black swan|4s
black tower|df 4s bv c7 cd 53
blackstone|1o
blanc mas|n
blandys|18
blanques rives|4s
blass wolf|40 ao 30 df 43 31
bleasdale|85
blue mountain|4s 4r 56 5l 57
bluebell|dj
bocopa|7b
bocq petit|4s 4o 4e
boekenhoutskloof|l 18 4w 8f bb ab
boillot henri|46 3h
boillot jean marc|27
bois clos|2s z 8
boise grand|dn
bokisch|d1 cb
bollinger|7x
bolney|d1 cx c2 dk
bolzano|g 8v
bon cadet|6a by
bonnet saint|8d
bonny doon|l
bonterra organic|6 j 4s
boplaas|6i aq
borie vitarele|b6
bornard philippe|c8
bornos palacio|9o
bortoli|2y 7x 18 ck 3p cs
boschendal|dv 9a ba ar
bosque casas|26 59 cu
bosque matasnos|b0 b4
bota box|9 x j 2o
bottega|88 ar bn
bouchard|ao cc cy 8l
bouchard finlayson|bb 6i ca dj 63
bouchon j|6b
boudau|ct
boudignon thibaud|h
bougrier|8d
bouillot louis|3w
bouland daniel|4s
bouley jean marc thomas|44 3x bm 3a
boundary breaks|d
bourdicotte|bw
bourgeois henri|49 7x 8d
bourillon dorleans|6i
bouscaut|i
bousquet|6 4s 1j 8c 7f 8a
bouvet ladubay|7f
bouza|cz
boxwood|18
boyd cantenac|i am an
boyer martenot|1u
brancott|ao 9t dm
branne|5s
bree|74
breeze lake|24
bressades mas|9s 4i
bressia|13 da cf d6 8a
breton|10
breuer georg|6i 6g 3b
bricco maiolica|4j
bride valley|dj
brillant sohnlein|74
brion pont|f
broc font|5o
brocard jean marc|22 42
broglia|8p
brondelle|4k
brookland valley|43 3t 3q 3l 35
brooks|v
brothers brown|ao ap 30 35 3k 3l
brothers krupp|3
broustet|7n
bruguiere mas|5t
brulesecaille|4s dg
brunet sebastien|dv
bruno clavelier|1u
bruno colin|8l
brutocao|1l 17 1x
brys|2s
buhl reichsrat|1u e2 dw
buisson charles|cc
buitenverwachting|dv
bundschu gundlach|1n
burgaud jean marc|6
burgerspital|7c
burja|ah c8
burklin dr wolf|6x
burmester|77 a5 17 a9
burrowing owl|4s 4y
byass gonzalez|d8 9y 3s 95
bystander innocent|4s 31 63
c j pask|9s
c j roux|38 32
ca frati|2k
cabarrus pontoise|4e
cabriere haute|4s
cabriz quinta|dv a9
caceres marques|d
cachazo felix lorenzo|dv
cacheux jacques|63 7p
cade dirler|1u
cadet mouton|7u
cailbourdin|6
cailloux|cc
callejo felix|18
calo michele|93
calvet|88 e9
camel valley|bz ck d1
camou|9n
campbell gould|bo ch
campbells|ck 9s co
campillo|ad
campo viejo|9q cu 9a
camps juve|a2 aw
canard duchene|1n
canas luis|6i aw
canet valette|d9 bz
canneto|ca be 5t
canon pecresse|5w
cantegril|ai
canti|9t
canyon corbett|2n 1r
cap leon veyrin|4s
cap or|8j
capcanes celler|ba 9z 4v 7d da cb
cape mentelle|39
capitain gagnerot|6i
capmartin|cb
carano ferrari|2
carchelo|17
carlisle|27
carlo rossi|x 2n e5 2o
carmen|4t
carmo do quinta|ad a9 9a
carneros|3
carneros schug|79
carolina santa|a2 10 5c 5h
carpene malvolti|6 6i
carrascal chozas|b3
carrion garcia j|17 5h
casale giglio|8y 8o
cases leoville|c5
castagnier|dw
castano|2s 8c 4n 9u
castelbuono|8o
castelmaure|7q
castelnau|8n 7d
castera puy|4i
castillo perelada|by
castle stone|1
castoro|17
catena zapata|13 38 6i ao 8a 44
cauhape|6l
caussan haut tour|1u 8i
cavalleri|91
cayrou|h
cazes|dl 80 6i 6b
cebene|co 5t
cecchi|2b 4s ba
cecile tremblay|co 8l cc
cedarcreek|4s
celia|38
celler encastell|dh
celler roure|6i
cerons|1u
cesari|23 8n 3a
cetto|9j
chambert marbuzet|dw
chamonix|ca
champault roger|8g
champet|6
champy|18
changyu|an
chanson|84
chantelys|2s
chapel down|cv cx 4s cu 9a
chapel hill|1u 2r
chapoutier m|ca 8h 66
charlopin parizot philippe|98 7t d9 80
charmes|5l
charmoise|d1
chartogne taillet|7r
chartron jean|1u 17 4s
chasseloir|bu
chaumont clos|5s
chemin royal|1w
chenet jp|df e9
cherubino larry|cg
chevalier|dv dw bt
chevreau vigneau|v
cheze louis|6i
chidaine francois|m
chivite julian|6i b4 9k ce
chofflet valdenaire|h
choirs three|bp cx
christmann|dv 44
christoffel erben joh jos|1v
christophe pichon|1u 6i 66
christophe prieure saint|d9 7r
cie vilmart|1a 8 s
cillar silos|6i dn b3
cimarossa|ae
citra|26 20
citran|1u al 7x
clair saint|d6 di ao
clapeau grand olivier|1s 8c
claude lafond|24 5z
claus preisinger|l 6u 1m v 70 af
clement pichon|4s 61
cleray|d1
climens|6i 7o
cline|17
clos culombu|6i
clos eglise vieille|4s d9 dw
clos fees|al
clos fous|2g 55
clos frantin|cc 4f
clos joliette|6i 3a
clos landry|60
clos paulilles|d1
clos val|2s 1u 4s
cluver paul|63
col orcia|8m 79 4j
colin marc|cc
colosia gutierrez|9z
colterenzio|7t 80
colture|ba
columbia crest|6 a 4p
commanderie queyret|7c
companhia real velha|1u 8p ba 9q do
comporta herdade|ad a9 a4
comte senard|al 9k dw
comtes lafon|8l
concha toro|9q bn ao a 32 a2 cu 4p 5b
cono sur|55 4r 63 99 88
constantia groot|63 aq
constantia klein|bb
conte vistarino|cl
contino vinedos|1u 9c 2
coonawarra parker|7t 80
coonawarra rymill|7t 80
coonawarra wynns|30 35 2y ao
coopers creek|7k 9s 9u 7z
coppola ford francis|1z
corcelles|58
cordier|44 7f
corinne grossot jean pierre|1u
coriole|3u 3m
corral|am
correas navarro|a2 5a 7l 5h
corsin|bv
corsini principe|6w
cossart gordon|m b7
cosse maisonneuve|8n 62 5t
costa lazaridi|6x 6z 6v
costers siurana|6i
cote montpezat|cc
coteau haut|89
cottanera|8y
coucy|ba b8
couhins lurton|9b
courbet|bc
courcel|3c
courtade|65
cousino macul|9q di d1
cousins four|9v a0 e9
coustolle|7c
coutelin vieux|c2 am
coutet|69 8l
cove fryers|ba ar
covey run|2s
cramele recas|da co
crawford kim|4s
crawford river|35 2y
creek duck wild|3u
creek jacobs|40 30 32 df
creek liberty|2n
creek tablas|ct
crema|10
crocker starr|1a 1e i
croft|55 c7 a8 ch cd
croix moines|61
croix rambeau|61
croizille|dc
croque michotte|4i
cros|24
cru grand mailly|4s
cruz perez|5i
cuatro pasos|b5
cuilleron yves|c cp
cullen|35 3g
cultivar|2j
cvne|26 23 7v dj 9k
daene doisy|4s
dagueneau filles serge|78
dal forno romano|s
dalton|12
dalva|5m 6i a7
daniel landi|1x 6i
daniel rion|2p h 7s 98
dante robino|cd
dario raccaro|1u
darnaud emmanuel|6i 5t
darquier lestage|38
daughters thorne|aq de af
daumas gassac mas|dc
dautel|6s
dauzac|e0
david michael|1n 1o
davis|2s 1n q
deicas familia|8d
delaforce|ck cs
delamere|44 2y
delesvaux philippe|4
delgado zuleta|37
demeter zoltan|af
denis mortet|7r
depaquit long|d6
der muhr niepoort|1u
desire petit|dz
desjourneys jules|8o
desmirail|di
dethune paul|1u
deutz|64
deutz marlborough|9u
deux roches|di 8e
devils lair|43 32
diel schlossgut|1v
diemersfontein|63
dieux|ar
difficulty mount|9v
disznoko|2k 7f 44
do goats roam|1a
do herdade peso|ac a4
do herdade rocim|1n 1u a9
do passadouro quinta|44 3a 3i
do quinta vallado|ba 7f
do quinta zambujeiro|be an
doisy dubroca|dq
doluca|76
domane wachau|4d dv 4s
domini veneti|6i
dominio tares|bd
dominio valdepusa|6i a7
dominique piron|am an
dominique portet|ao am
dona maria|6 1n 17
donatsch|6i
donnhoff|bh 7r cc
dopff irion|bs
dos murcas quinta|2v c2
douglas green|bv by
douhairet monthelie porcheret|1u
dourthe|7t e7 80
dows|dv a5
dr frank konstantin|ae 18
dr heger|6r
dr wehrheim|e2 96
drouhin joseph|ba
drouhin laroze|1u bm
drouhin vaudon|d2
druet jacques pierre|be
duboeuf georges|8n 9k
duchman|o
duckhorn|2p
dugat py|ah
dunham|1n
durbanville hills|ar ag cq
durigutti|26 h 4y
duroche|d9 8l 7r
dutton goldfield|u 1u
duval leroy|5m 7x
eagles nest|ca bb e0
early mountain|t
ebenauer ebner|ba bf
eberbach kloster|4s
edgebaston|7c
edward mount|9z c3 6i 9s 2y
edwards felipe luis|d3 84 ao 4p
egon muller|8l 6i cc dw
ehlers|2q
eisele volker|h
elena walch|63
elizabeth spencer|8p
ellen glen|1r
ema santa|5f 63
emiliana|5c 4s 53 cw
emilio hidalgo|6i cc 34
emina|7b bl
en rust vrede|at c6 ca bb
enate|6i
enrique mendoza|b5
equipo navazos|2y 3b cs 3n
ermelinda freitas|a9
ernst triebaumer|7g
errazuriz|4s 5a cu d1 9h 53
erwin sabathi|7f 6f
escoces volante|cf 9z dc
escorihuela gascon|13
esk valley|9s
espanolas franco|18 4s
esporao|a8 a9 6 bo a4 ad
estephe marquis saint|6c
estoublon|6b
etchart|5z
etko|5k
etude|z
evans tate|3l 3t 3q
exton park|d1 cx
extra mm|6o
exupery malescot saint|r
f pichler x|1u 71 cc
fairview|6i
falernia|dl
falorca quinta|6i aa a9
falua|4y
familia schroeder|ca 7i i c2 83 dj
farina|7b 8v
farm preston|1a v
farms langtry|11
farnese|8p cg
farrell gary|e6
faurie petit soutard|6a 8n
faustino|ba
fayau|ch
fayolle fille|ca
feitoria lavradores|bk
felix solis|6o ak
ferd max richter|8l
ferrand naudin|92
ferrari|2b 7x am 8n
ferreira|8n a4
ferret j|4s
ferriere|7n 7x
fesles|8n
fessy henry|cu
fetzer|2e
feudi marzano san|8u 1n 8n
fidelitas|18
figeac pin tour|15
fillaboa|14
fin mundo|10 13 14
fines roches|co
fiumicicoli|da
fiuza|aa a9
flat rock|4s 4z
fleury vidal|68 8l
flipflop|k
florent merode prince|cc dw
florets|1u
florio|5 8n 5u
folonari|9a
foncalieu|26 8c
fondreche|6f
fonne meyer|1m
fonseca jose maria|aa 4s ad a6 6n a9
fontana|9r 74
fontanafredda|dl 8n
fontcreuse|60
fontis|5z
fontodi|1s do
foppiano|4s
forges|bq ct
fourcas loubaney|dv
fournier o|ca
fourny veuve|m
framingham|2y bx
francois villard|4s
francs|ca cb 9d
frank|1n
franz keller|3n
franzia|9
fraser gallop|3m
fratelli|3r
freixenet|ax a2 7m 4w
french rabbit|18
frentana|cj
frescobaldi|8p ah
fritsch|dr
fritz haag|e2
fritz wassmer|cf 6l 7d
frogs leap|f
furst metternich|6s 6o
furst rudolf|6m ai 9n
fuzion|dv dx
gagnard jean noel|1u 2p cc bm 8e
gaia|9s du
galet papes|u 78
galil mountain|6q
gallura|1u 8n am
galoupet|dj
gancedo|6i dv
gandia vicente|4v
gangloff|1u 7f
ganuza remirez|6i aw
garces silva|18
garcia silvano|ch
garde roland|2p 9n
gardette moulin|6i 8h
gardies|8n
gardine|6i dc
garnier|ab
garzon|4s
gassier michel|1n be dc
gate quails|4s 4r 51
gaubert vieux|cc
gauda terras|7b ab an
gayda|bw co
gazin mondesir|18
geantet pansiot|2u 6i 8z
geisse|e0
gendres tour|8c dc 6d 7f
georges gibourg mugneret|1u dw
georges lignier|1u di bm
germanier jean rene|7t 80 7r
gerovassiliou|6z du
gesellmann|6i
gialdi|be bl
giant steps|35
giesen|ao
gil juan|18 9s bl
gilette|1u
gilles jayer|7v
gillot kuhling|6f
ginestet|7x
girard jacques jean|dk bp ar
giraud henri|7r
giraud latour|do
girolate|86
gironville|ba
gitana hidalgo|95 1u 2f cv
giusto rentennano san|8p
glatzer|26 bi
gleon haut|8c
gnarly head|1z 18 2x
gobelsburg schloss|2v
godelia|5r
goldener oktober|4w
goliath rex|6 p 2n
gorka izagirre|1u d2 63
gorman|u
grace|7x an 2z
graf neipperg|6r 5p
graffigna|19
grahams|4g
gramona|dl b2 cg
grand granins poujeaux|5z
grand noir|16 5k 87
grand ormeau|3f
grand verdus|2u
grandis|bt cv ck
grangehurst|bb aq
grasshopper rock|44
gratien meyer|dk
gravas|az
graviere tirecul|1u cz 8h db
greenstone|dd
grelot haut|di 50
greniere|9s 5o
gretzky wayne|4s
grgich hills|4s
grifo|b0
gris|4f
grivot jean|4s cc 7x
groote post|bo c2
gros moulin|7h
gross|4c
grove sequoia|4s ao am
grover zampa|7i
grunhaus maximin|6i 6g 70
gue jean|aj
guelbenzu|9q
guerrieri rizzardi|6i bo
gueules or|d0
guilhem puy|c9
guiraud haut|2q 4s
gusbourne|am an
gut hermannsberg|6l 70 ce
h johner karl|6r
haart reinhold|4s
hahn|11
hallett saint|4u 32
halos jupiter|4w
hambledon|cc
hamilton hugh|d5 7w 82
handley|u 1u 15
hands two|41
hardie norman|c4
hardys|df 40 3v c7 3k cu
harris quarles|4v
harrow hope|dk
hartenberg|cc
hattingley valley|cc
hatzidakis|18
hauner|8p 8y 8v
haut maurac|26 50
haut mazeris|1a
haynes|28
head toasted|2s
heath hush|cx
heggies|3o
heidi schrock|dr
heimann|4s
heitz|1n ae
helena santa|7m
helm|42 2y
henkell|14
henri maire|4o
henriques henriques|44 4s cv 3s 3a 2y
henry pelham|4t
herdade malhadinha nova|bz a4 ca do
hermann j wiemer|t
herminia|6
heron hill|25
hess|1t
heymann lowenstein|6i 70 2y 7g
hiedler|4s 6i
hill mission|4s
hill scotchmans|32
hill trinity|9r
hillinger leo|18
hirsch|1u 3a
hispano suizas|6i 4n
hobbs paul|17
hochriegl|dv
hof saint urbans|8p 6 17
hogue|1j
holdvolgy|63 6b
home sutter|p 9 4p
hopler|1x
horiot olivier|3d 5t
horrocks mount|3c
horse iron|e 3
horse wild|2s
horton|18
hortus|6d 7g 66
hospital|dt
hostens picant|5q
houghton|30 3l 3f
hourbanon|cz cc
howard park|43 3t 3g
hubert lamy|d9
hugel|cg da 8n 6k
humbert williams|c1 bq 8n
idda|8u 98
ilsley|w
inman|bu
inniskillin|56
inurrieta|7f
ironstone|79
isla negra|c7 cm cn
isole olena|8y 8c ao
j|2e
j lohr|2s 1l 1n 2e 1o
j moreau|8c
jackson kendall|18 4s 4w
jackson triggs|51 2c 4w 58
jacques|dv 84 64
jacques selosse|dw 1v 46 4s d9 7x
jacques tissot|62
jacqueson|81
jadot louis|64 2e 4s 7t a4 9k
jaffelin|8x
jakob kuhn peter|6i
james tobin|2g
jaume serra|17
javillier patrick|4s 6i di
jean leon|ao 1s 6i b2 am
jean marc millot|7p av d9 bm
jean saint|53
jean stodden|6i dv 7f ai
jemms michelas saint|bi
jewell joseph|4w 1u y
jimenez landi|dc 73
joanis val|69
joao portugal ramos|dv a9 ba a4
johannisberg schloss|8l 6i
jorge ordonez|45 9l
joseph perrier|1u 2p bo
josh|2j 1i
josmeyer|7x 5t af
julia kemper|a9
julia santa|9q
jullien mas|1u 5v d9
jurtschitsch|4b
k5|4s bz 4y
kabaj|6u 37
kabola|63
kaesler|1n
kaiken|13 5d de
kairanga te|42 9s
kalfu|ca 5a
kalleske|35
kaltern kellerei|72
kanonkop|7t 80
karthauserhof|1u 6f
katarina korta|6i 70
kathryn kennedy|ae
kayra|76
kefraya|88
keith tulloch|2y
kenwood|2s 2 1x
kenzo|av 97
kesselstatt reichsgraf|7s 6i d1 71 5t 6r
kettmeir|4j
kikelet|5t
killeen stanton|44 3o 2k q 2y 3a
kir yianni|6v 6z
kiralyudvar|2d f 79
kirkland signature|cn 4s
kleine zalze|ca bw d3 bb aq
knipser|6g 6i 70
knoll|bh
kollwentz|dv 6i dw
koyle|4s 5d
kozlovic|f e0 cv cb
kracher|e3
krans|bb 7s aq
kranz|6i
kreydenweiss marc|6i
krohn wiese|6i
krover nacktarsch|ch
krsma|7
krutzler|4u
ksara|88 7i 9d
ktima pavlidis|6x 6z 6i
kumala|d7 e9
kunstler|7c dv
kunstler weiser|70
kwv|c2 e9
kyperounda|di cb b9
labegorce|1n l v
lackner tinnacher|4a m
lacuesta martinez|b4
lafaurie peyraguey|48
lafon|bx
lafond|2g
lagrezette|cc
lagunilla|4p
lake yabby|2y
lalaudey|u
lamoreaux landing|cf cb
lamothe|7z
lamothe vincent|4k d0
landing oxford|df
landron|5t
lane limerick|2 4g
lane whitehall|3
langetwins|18
langlois|7k 8e dw
laniote|1u
lanson|b2
larmande|4e dw
later ranch see ya|4s 51
latour louis|6i cc 7p ba
layer marine|26
leaf oak|b 1t
leaf turning|df
leasingham|35
leconfield|3y 3e
legaris|9q 9s
lehmann peter|3w ca 84
leitz|1k dl
lenz moser|6o
lestrille|4o
lestruelle|6e
leth|4d
leyda|4p dl 81 cd 5c
liberty school|2o
lieser schloss|bm d av
lima santos|5x
linden|18
liquiere|7q
lisennes|5z
lismore|di aq bb cb
litmus|bz
livingston|1g
llanos|b6
lodali|cl
longue toque|b8
louis perdrier|9u
louis sipp|18
louis tete|dl
loups taille|9y
lousteauneuf|4s 73
loveren|1s
luc massy|bc
luckert zehnthof|96
lustau|44 2l 17 dl di 8h
lynch michel|4s 53 8d
lynmar|3
lyrarakis|4l
macari|2f 2i
macmurray|8b
macquin pavie|4s
macul quebrada|18
madrone smith|18
maestro sierra|bd
magneau|6
magnien michel|3a
magnon maxime|67 3x
maillet thibeaud|dw
main ridge|3u 3m 2y
maipo|4p
malen ruca|18
malesan|9h
mancedre|4u
manent viu|6 63 dv 6b 7d 5a
manincor|e2
manzoni rocche|6i
maquis|av
maranones|2i
mardon|5z
margherita santa|co
maria quinta vale|4s 6g 9c
maria villa|4s 9x 7w
marie sainte|8k
marin|4t
marisco|9t
markowitsch|bf bh
markus molitor|7t dr 8r 80 8l
marques riscal|9d
marrenon|4s
martinborough|81 9s 35
martinelli|an
martini|10 84 df e8 ao 9d
martino|85
martinon|8z 9c
mas perie|67 5t c8
masi|88
massaya|2s co d1
masson paul|1q df
matarromera|b4
matetic|63 5e
matias riccitelli|63 2q di cg 2w
matilde villa|4j
matthiasson|1u
matua|ap
maucaillou|5z
mazails|4q
mazet roche|1b 6c dp 87
mcguigan|ao e4 32 31 7y
mcpherson|18 25
mcwilliams|31 53
meinert|dl cg
melini|8n
mer rouquette sur|bj
mercer|1d
mercian|de 18 8e
mercier|cu
meridian|5
merlin|7t 80
merotto|8p 8n 8v
merryvale|4t
mesa zaca|1a 2s
meyer|50
meyer nakel|6m
meyre|15
mezzacorona|38 as 9c cb
michel torino|4s
michelin saumaize|1u dj dl 44
michelle sainte|2l 1n 18 63
middle sister|2s 1z 17 53
migration|2s 4s 53
miguel torres|5e cg 5c ao
milliere|6f
millton|1n 4w 4s 44
minor sean|18
miolo|83
mionetto|9i 1x ax
mip nk|4s
mira uva|bb aq
mirambeau tour|dv 1u
moillard|a2
monardiere|cc
mondavi oaks robert twin|9q
mondavi private robert selection|2s 2j 1g 9q
mont or|63
monte ravasqueira|a9
monteillet|cw
montelena|6i db
montes|55 dx dv ao
monteviejo|dv do a3
montgras|9q a2 bn an 59
monticello|1n
montignac pierre|17 5s
montvac|4m
moon valley|l
morande|4p
mordoree|66
morey thomas|6i d9 6f
moric|co 70
morris|3p cd 3z 3l 3d
motte|bb
motu te|9y
mouline|7x
mount pleasant|42 30 63
mucyn|1u 63
muga|a7
muller|dx e3
mumm|2x
mumm napa|18
mure rene|66
murfatlar|2s 21
murganheira|a7 a4
muriel|am
murua|6i
myrat|7x
napa pina valley|14
naum veiga|8d
nederburg|9h 33 38
neethlingshof|6i c1 8n
nepenthe|41 30 3l
nicolas saint|7t 80 70
niepoort|ca a9 dh 77
nieto senetiner|a1
nieva vinedos|2u
nitida|d1
nittnaus|2y
nobilo|l
noble|6e
norton|21 7k dv 8d
nyetimber|cv d6 85 42 cu ct
oceans two|87
ochoa|bo 8c 7b 6i 5p 8b
odfjell|am an
offley|4s e8
ogereau|6i 2y bc
ogier|1e 7x dt
ogier stephane|8v
okonomierat rebholz|6i 42 79 3s 70
okros|ay 37
oliveiras|1e 4o
oliver|z 1q
opitz willi|di
orgo|t
osborne|6j 6o b2
ostal|dv 8d
ostler|9s
otazu|7b
othegraven|8n
otok zlatan|2h 37
oupia|7c
owen roe|6
pacheca quinta|a9 ac
pagos rey|7d az b6 34
paixar|5n
pajzos|8h e2 4a
palacio|db
palmer|1a 1x b b2
palmina|18
pannell sc|46
papapietro perry|3
pasaeli|76
pascual toso|1f
pascuas perez|7d
paternel|60
paternina|1u 9m 1h
patricius|dl
patris|2e c2 6g
pauillac rose|9g
pavillon|4 4i
pe tire|8n
pedro san|53 9q 5c 5a
pedroncelli|u
pegau|8 be
peique|bt co
pellegrino|8p ah
peller|4s
penfolds|30 40 ao dc 3r 1o
perdices|6
petaluma|8d
peter vella|1z
peters pierre|g v h
petit poujeaux ruat|26 7f
peyrade|dv
peyrou|d2
pfaffenheim|4s
pfaffl|8h cs
pfeffingen|1u
pfeiffer|37 2y
pheasants tears|6u ay 3
philippe ravier sylvain|27 5z
phillip port|41 36
piada|7r
piattelli|7
piccini|17 94
piedra toro|5b
pieropan|8p 91
pierro|3g
pilastri saladini|8n
pin tour|cc 5z
pin vieux|4s 4z
pine ridge|2t
pinto ramos|aa
piqueras|6h
pisano|bq
pittacum|ab bz 7b a3 am
pizzini|2y 2v
plageoles|73 67
plaimont|dv ds do
plain point|9w
plaisance|6i 5v
plantagenet|38
pocas|4s
pockl|4b 48
pointe sparkling|i
polz|6i
pommery|8o cu e9
ponce|8 v 22
pongracz|bb d8
pourcieux|2a
prats symington|4s
provam|a5 aa ac
provins|ba
prum studert|2s 6f
pulenta|13 cb 8e 4p
punset|ce
purcari|4w cc
puygueraud|4s ct
pyramid summerhill|53
pyros|8a dt
quinta romaneira|1u e1 e4
quixote|1s
radikon|8s
raimat|d
rame|h
ramonet|1n 17 d9
rancho zabaco|4s 53
rapet|3j
ravenswood|1a 1y d
ray scavi|8n an
raymond|di 9n
real sitio ventosilla|4s
recanati|8
rectorie|5v
relvas|bz
reveilo|ci
revelette|1s 8n 9i
reverdi|4h
reyes teofilo|10 14 8v
reyneke|ca am
ribeauville|c3 d1
riccadonna|9s
richeaume|e1
ridge|1q
ridge tamar|32
ridgeview|ai
riglos|ck dh
riojanas|18
rita santa|17 4s 63
riunite|17 21 8
robert saint|6a bt
robert weil|4s c6 6i
robert young|28
roberto voerzio|86
robertson|18 4s 4w
robin vieux|1u ct
robles|75
rocaliere|2g dh
rochemorin|6i dv ck bq 8n 84
rodriguez telmo|dv 3n do dx 3d
roger sabon|8l
romate sanchez|ca 37 6p 3d cs
rondel|2m
rosemount|ao 53 3x
rotari|8p
rotkappchen|6o
rouillac|ag
roulot|4s
royal tokaji|cc cf 7t 37 ca bq
ruinart|8q
rustenberg|dj 41
rutini|80 9f
saarstein schloss|18
saint supery|2s 4s 58
saint thomas|9d
saintsbury|1c
salceda|dl
salettes|2g
salomon undhof|3d
saltram|32
salwey|6m 4s ct 7d
samuel tinon|1u 37
san valero|ch
sandalford|3t 43
sandeman|9 38 e8 aq a9 a4
sandi villa|7x
santo|du
saparale|61
sartori|4j
sartre|5z
sassodisole|4s
sauska|9l
sawtooth|18
sbragia|26 1h
scarpa|q
scheiblhofer|bg bl
scheid|bq c4
schiefer uwe|4b
schild|3u 3m 4s
schloss vaux|6m 7f 6l
schlumberger|74
schnaitmann|7d
schrader|4s
schuchmann|af cc
scotto|1a 2u ca
sebastiani|2s
secretes terres vignerons|dl
seguin|6k
selyem williams|1a
seppelt|32 3p 40 44 3a
sequillo|bb
seresin|dl 9z b2
sergue|af
shingleback|9s
silva|a3 a1 5d
silverado|2b
snoqualmie|2s
soave|4j
sogrape|4w 1k bq 53 cg a8
solar viejo|a2 a3 5g b6 ax
soleil|1n ba
sommariva|4 h
sorbee vouette|92 dw
souch|5u
soucherie|cc
soufrandiere|44 3a 3i
souverain|3
speri|91
spier|4n
spring|55 56 52 4v
squerryes|ce
steenberg|bb aq
steininger|19 4d 8k
stina|4w 70 4t
stoller|4s
strasser|1u
stratus|4s 55 4z
sula|87 di 3r
suvla|76
symington|bt d1 8d
szepsy|37 8n
tabali|6b 4p 5a
tail yellow|df 43 cu cn
taittinger|5m cf 64
taken|1i
talty|2r
tarapaca|dl 9q 63
tariquet|4h
tarsus|b0 b4
tawse|4s 4z 86
taylors|38 a9
tbilvino|24
teho|13 2w an
tement|6x 47 bh
terra valentine|19
testalonga|cj 6u
testarossa|u
thenard|4s 96
thibert|bz 66
thieuley|4s 6p 7f dt
thummerer|4g
thymiopoulos|32 8n 63
tikves|1n af
tisdale|1z p
tommasi|4s
torello|cr
torremilanos|ay
torres|9o cu d1 84 ao
tourtes|7y
toutigeac|6
tradicion|3s
trapiche|23 41
trefethen|2c
trerose|7e
treytins|c3
trico|1u ay
trimbach|dl 9z 64
trius|4s 4w dl
trivento|4s 9h
trumpeter|a1 1l 9f
tsantali|52
tunella|8v
tuquet|d4
turcaud|8c
tyrrells|ao da 3p 3d cu 63
uby|9e 60
umathum|co ba bz
undurraga|4s 9q 4u 58 5d 5a
valandraud|4s av 6i
valdamor|cd
valdesil|6i 81 3a
valdivieso|br 5d 5a
valduga|b4
valette|cp 3n 3x
vallemayor|de
valoux|5z
valserrano|4i
varner|di
varoilles|dw cc
varvaglione|6i 9z 3g
venoge|av 6i 8o
ventisquero|d1 5a 9q 55 db 4p
venus|6
veramonte|6i 5g
vergelegen|ca ch cg
verus|6i 70 26 bu
vetus|6m 6i cg
vidal|3e
vidigal|a9
villagrande|2v g l
villeneuve|5t 26 3a
vinatigo|50
vinci|7
vineland|4s 57 4w
vinkara|37
vistalba|c1
vizcarra|26
vlassides|du b9
volver|18
volxem|bh 63 6l 6r 6g 2y
voyager|3a 3i
vriesenhof|6i
vylyan|4g
wachter wiesler|6m
warwick|bt bb cg
waterford|bo 8c aq
wegeler|6i 6f
weinert|26 l
winning|4s 6g 2y
wirra wirra|85 32
wittmann|63 6g
wolffer|i
woodlands|2y
wyfold|24
wyndham|dm
yalumba|6
yarden|12
yealands|26 8 9u
ysios|1d
zaccagnini|2i
zambartas|b9
zd|1v
zenato|36 8r
zerbina|8v
zevenwacht|cf
zilliken|7g
zinck|2f
zonin|87 2s 7k 9h
zonnebloem|7i
zorah|cg
zull|8d
`.trim().split('\n').map((l) => l.split('|')));
