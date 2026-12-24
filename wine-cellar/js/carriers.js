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
    'casewinelife.com': 'Case Wine Life', 'chililiquor.com': 'Chili Discount Liquor', 'chipsliquor.com': 'Chips Liquor', 'claritywineshop.com': 'Clarity Wine',
    'communitywineandspirits.com': 'Community Wine and Spirits', 'powerhouse.coolvines.com': 'CoolVines Powerhouse', 'corktreewineandliquors.com': 'Corktree',
    'countrysips.com': 'Country Sips', 'crestviewliquors.com': 'Crestview Liquors', 'dewinespot.co': 'De Wine Spot', 'districtchampagne.com': 'District Champagne',
    'www.donsliquorsandwine.com': 'Don’s Liquors & Wine', 'dosolivosmarkets.com': 'Dos Olivos Markets', 'dripliquor.com': 'Drip Liquor',
    'elcerritoliquor.com': 'El Cerrito Liquor', 'englewoodwinemerchants.com': 'Englewood Wine Merchants', 'www.envoyerfinewines.com': 'Envoyer Imports',
    'flightwineshop.com': 'Flight Wine Shop', 'goldmedalwineclub.com': 'Gold Medal Wine Club', 'grainvine.com': 'Grain & Vine', 'grwwine.com': 'GRW Wine Collection',
    'www.hstliquors.com': 'H St Liquors', 'www.hamptonswineshoppe.com': 'Hamptons Wine Shoppe', 'www.holidayhouseliquor.com': 'Holiday House Liquor',
    'jensensliquors.com': 'Jensens Liquors', 'kakaakowine.com': 'Kakaako Wine', 'winewarehousestore.com': 'Kosher Wine Warehouse', 'labarricavinoteca.com': 'La Barrica Vinoteca',
    'www.somoslalicorera.com': 'La Licorera', 'lastbottlewines.com': 'Last Bottle Wines', 'liquorbardelivery.com': 'Liquor Bar Delivery', 'www.liquorcave.com': 'Liquor Cave',
    'www.liquorexpress.us': 'Liquor Express', 'liquorverse.com': 'LiquorVerse', 'ludwigsfinewine.com': 'Ludwig Fine Wine', 'macyswineshop.com': 'MacysWine Shop',
    'malibuliquorandwine.com': 'Malibu Liquor & Wine', 'melville-wine.com': 'Melville Wine', 'mmwineliquor.com': 'MM Wine & Liquor', 'www.nestorliquor.com': 'Nestor Liquor',
    'panamericanwines.com': 'Pan American Wines & Spirits', 'shop.parkplazaliquor.com': 'Park Plaza Liquor and Deli', 'pbexpressliquor.com': 'PB Express', 'pjwine.com': 'PJ Wine',
    'preetliquor.com': 'Preet’s Liquors', 'primalwine.com': 'Primal Wine', 'primoliquors.com': 'Primo Liquors', 'rancholiquoronline.com': 'Rancho Liquor Online',
    'mdpliquorfl.com': 'Rare Pour by MDP Liquor', 'www.rayswine.com': 'Ray’s Wine & Spirits', 'www.realliquor1.com': 'Real Liquor',
    'redneckwinecompany.com': 'Redneck Wine Company', 'sailinliquor.com': 'Sail In Market', 'sommselect.com': 'SommSelect', 'www.subwine.com': 'Subwine',
    'superkingmarkets.com': 'Super King Markets', 'sml-uncorked.com': 'Supermarket Liquors', 'www.tenleymarketliquor.com': 'Tenley Market Liquor',
    'thebestwinestore.com': 'The Best Wine Store', 'www.theboozeoutlet.com': 'The Booze Outlet', 'www.thebottlehousesd.com': 'The Bottle House',
    'theepicureantrader.com': 'The Epicurean Trader', 'theliquorstore.com': 'The Liquor Store', 'www.thewinecellargroup.com': 'The Wine Cellar Group',
    'thewineconcierge.co': 'The Wine Concierge', 'thewinefeed.com': 'The Wine Feed', 'winesf.com': 'The Wine House', 'tiburonwines.com': 'Tiburon Wine Library',
    'tonyswineonline.com': 'Tony’s Wine', 'unionsquarewines.shop': 'Union Square Wines', 'unwindbottleshop.com': 'Unwind Bottle Shop', 'valentineliquors.com': 'Valentine Liquors',
    'vinecellarreserve.com': 'Vine & Cellar Reserve', 'vinosite.com': 'Vino Fine Wine & Spirits', 'www.vintage38greendale.com': 'Vintage 38 Wine Merchant',
    'www.vintageberkeley.com': 'Vintage Berkeley', 'vintagemattituck.com': 'Vintage Mattituck', 'vintagewineandspirits.com': 'Vintage Wine & Spirits',
    'vsliquor.com': 'vsliquor.com', 'checkout.wallywine.com': 'Wally’s', 'wheatleywineandspirits.com': 'Wheatley Wine & Spirits',
    'www.whitehorsewine.com': 'White Horse Wine and Spirits', 'winebarrel.com': 'Wine barrel Plus', 'wineconsigners.com': 'Wine Consigners',
    'www.winedispensary.com': 'Wine Dispensary', 'www.winemonthclub.com': 'Wine of the Month Club', 'winepalacemi.com': 'Wine Palace', 'winekey.com': 'WineKey',
    'winesfromitaly.com': 'Wines From Italy', 'woodstockwineandliquor.com': 'Woodstock Wine & Liquor',
  },
  Argentina: {
    'tienda.aldosvinoteca.com': 'Aldos Vinoteca',
  },
  Aruba: {
    'groceriestogoaruba.com': 'GroceriesToGo Aruba',
  },
  Australia: {
    'acellars.com.au': 'Annandale Cellars', 'artisanwine.com.au': 'Artisan Wines', 'www.bathirstliquor.com.au': 'Bathirst Liquor', 'www.boozeit.com.au': 'boozeit.com.au',
    'bottle-stop.com.au': 'Bottle Stop', 'www.bravenewworld.wine': 'BraveNewWorld.Wine', 'canterburywines.au': 'Canterbury Wines',
    'caravanwinesandspirits.com.au': 'Caravan Wines & Spirits', 'cardwellcellars.com': 'Cardwell Cellars', 'carwyncellars.com.au': 'Carwyn Cellars',
    'cbdcellars.sydney': 'CBD Cellars', 'www.divino.com.au': 'divino.com.au', 'eastendcellars.com.au': 'East End Cellars', 'edcellars.com.au': 'Edinburgh Cellars',
    'fivewaycellars.com.au': 'Five Way Cellars', 'goodwoodcellars.com.au': 'Goodwood Cellars', 'www.grandcruwineshop.com.au': 'Grand Cru Wineshop & Cellar',
    'grevilleawines.com.au': 'Grevillea Wines', 'haoyuefinewine.com.au': 'HaoYue Fine Wine', 'www.internationalfinewines.com.au': 'International Fine Wines',
    'shop.lamontscott.com.au': 'Lamont’s Cottesloe', 'liquorcentre.com.au': 'Liquor Centre', 'liquorshed.com.au': 'Liquor Shed', 'mvliquor.com.au': 'Malvern Valley Liquor',
    'maneliquor.com.au': 'Mane Specialist Bottleshop', 'missameliegourmet.com.au': 'Miss Amelie Gourmet', 'www.monacellars.com.au': 'Monacellars Wine & Spirits',
    'mrwines.com': 'mrwines.com', 'www.paulsliquor.com.au': 'Paul’s Liquor', 'rathdownecellars.com.au': 'Rathdowne Cellars', 'www.rayjordanwine.com.au': 'Ray Jordan Wine',
    'www.sessionsliquorstores.com.au': 'Sessions At Arden', 'spiritstreet.com.au': 'Spirit Street', 'www.templestowecellars.com.au': 'Templestowe Cellars',
    'wine.thestunnedmullet.com.au': 'The Stunned Mullet Wine', 'www.tasmanianwinecentre.com.au': 'The Tasmanian Wine Centre', 'thewhiskyhub.com.au': 'The Whisky Hub',
    'www.whiskywinesake.com.au': 'Whisky Wine Sake', 'wineanimal.com.au': 'Wine Animal', 'www.winecow.com.au': 'Wine Cow', 'winemore.com.au': 'Wine More Cellars',
    'theworldofwine.com.au': 'World Of Wine Store',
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
    'www.viavini.com.br': 'Via Vini',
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
    'leshop.boutiquevini.com': 'Boutique Vini', 'cave-st-lubin.com': 'Cave saint lubin', 'checkout.gourmet.galerieslafayette.com': 'Galeries Lafayette Le Gourmet',
    'jusdelavigne.fr': 'JusdelaVigne', 'www.laboutiquedesvinsetdessaveurs.fr': 'La Boutique des Vins', 'cave-du-moros.myshopify.com': 'La cave du Moros',
    'lacaverossi.fr': 'La Cave Rossi', 'lacrypteduvin.fr': 'La Crypte du Vin', 'vinotheque-troyes.com': 'La Vinothèque de Troyes',
    'www.lebaroudeurduvin.com': 'Le Baroudeur du Vin', 'lecaveaudespepites.com': 'Le caveau des pépites', 'www.lescoqsduvin.fr': 'Les Coqs du Vin',
    'www.lesvinsdecarole.com': 'Les Vins de Carole', 'www.mareehaute.vin': 'Marée Haute', 'spirit-wine-select.com': 'Spirit & Wine', 'trinquay.fr': 'Trinquay', 'vin8.fr': 'VIN8',
    'vinodelice.com': 'Vinodelice', 'wine-centre.com': 'Wine Centre', 'www.winenot-morzine.com': 'Winenot Morzine', 'winess.com': 'Winess',
  },
  Germany: {
    'shop.123weine.de': '123Weine', 'aixvinum.de': 'AixVinum', 'baumann-weine.de': 'Baumann', 'bottle-hero.de': 'Bottle Hero', 'shop.club-of-wine.de': 'Club of Wine',
    'die-weinbrueder.de': 'Die Weinbrüder', 'www.dorner-wein.de': 'Dorner Weinlager', 'favino.de': 'favino.de', 'www.feinste-weine.de': 'feinste-weine.de',
    'stralsund-greifswald.food-pipe.de': 'foodpipe Stralsund & Greifswald', 'hauschildweine.de': 'Hauschildweine', 'israelwein.de': 'israelwein.de',
    'jm-weinshop.de': 'Jörg Müller Weinshop', 'shop.klauss.de': 'Klauss & Klauss', 'leons-weinhaus.de': 'Leons Weinhaus', 'morenaturalwine.com': 'MORE Natural Wine',
    'www.mygreekwine.de': 'Mygreekwine', 'rossini-shop.de': 'Rossini', 'the-winehouse.de': 'The Winehouse', 'www.videli.de': 'viDeli', 'vineas.shop': 'Vineas.Shop',
    'vinocentral.de': 'Vinocentral', 'vinosas.com': 'Vinosas', 'vinothello.de': 'Vinothello', 'vins.de': 'Vins Weinhandel', 'www.wasgau-weinshop.de': 'Wasgau Weinshop',
    'www.wein-musketier.de': 'Wein-Musketier', 'weinatolien.de': 'Weinatolien', 'weingaumen.com': 'weingaumen.com', 'www.weingood.de': 'Weingood',
    'genusshandwerk.berlin': 'Weingärtners Genusshandwerk', 'www.weinhandel-peral.de': 'Weinhandel Peral', 'www.weinhandlung-nientiedt.de': 'Weinhandlung Peter Nientiedt',
    'weinhaus-paus.de': 'Weinhaus Otto Paus', 'www.weinlager-barkhausen.de': 'Weinlager Barkhausen', 'weinpalais.eu': 'Weinpalais', 'weinpunktonline.de': 'Weinpunkt',
    'weinvertikale.de': 'Weinvertikale', 'wineandsenses.de': 'Wine & Senses', 'winefactory.shop': 'WineFactory',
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
    'www.obrienswine.ie': 'O’Briens Wine', 'spiritlytrade.ie': 'Spiritly Trade IE', 'thegrapevinedublin.ie': 'The Grapevine', 'wicklowwineco.ie': 'The Wicklow Wine Co',
    'thewinebuff.com': 'The Wine Buff', 'www.webwines.ie': 'WebWines IE', 'winesdirect.ie': 'Wines Direct Ireland',
  },
  Italy: {
    'anno.wine': 'ANNO', 'bacchusenoteca.com': 'Bacchus Enoteca', 'bottleofitaly.com': 'Bottle of Italy', 'www.cartadeivinicdv.com': 'Carta dei Vini', 'clickwine.it': 'Clickwine',
    'drinkshopstore.com': 'drinkshopstore.com', 'enotecasolaria.com': 'Enoteca Solaria', 'winelivingitalia.it': 'Enoteca Wine Living', 'enotecailvino.it': 'Enotecailvino',
    'www.enotechepiave.it': 'Enoteche Piave', 'www.glassenoteca.it': 'GlassEnoteca', 'htshop.it': 'htshop.it', 'italianwineselection.com': 'Italian Wine Selection',
    'johnstonfinewines.com': 'Johnston Fine Wines', 'supergal-s-r-l.myshopify.com': 'Supergal', 'thegrapesjuice.com': 'The Grapes Juice',
    'www.vineriafavalli.it': 'Vineria Favalli', 'wineemore.com': 'Wine&More', 'winehundred.com': 'Winehundred',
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
    'www.enjoymowine.com': 'Mowine', 'thevintageclub.sg': 'The Vintage Wine Club Singapore', 'vini-vino.com': 'Vini Vino', 'winecreek.sg': 'Wine Creek',
    'www.wineswholesales.com.sg': 'Wines Wholesales', 'www.winesnspirits.sg': 'Wines ’N’ Spirits',
  },
  'South Africa': {
    'www.drydockliquor.co.za': 'Dry Dock Liquor', 'mothercityliquor.co.za': 'Mothercity Liquor', 'vino.co.za': 'Vino', 'wineinthewarehouse.co.za': 'Wine In The Warehouse',
  },
  'South Korea': {
    'winedrop.co.kr': 'Winedrop', 'winezip.co.kr': 'winezip.co.kr',
  },
  Spain: {
    'bacoenoteca.es': 'Baco', 'www.clubcuvee.com': 'Club Cuvée', 'www.cuvee3000.com': 'Cuvée 3000', 'www.masquecervezas.es': 'Mas Que Cervezas',
    'www.pirineugourmet.com': 'Pirineu Gourmet', 'vilavins.com': 'Vila Vins', 'www.vinetibo.es': 'VINETiBO', 'vinnalia.com': 'Vinnalia', 'vinumenoteca.es': 'Vinum Enoteca',
  },
  Sweden: {
    'densidsteflaske.se': 'Den Sidste Flaske SE', 'livelywines.se': 'Lively Wines',
  },
  Switzerland: {
    'www.caveamann.swiss': 'Cave Amann SA', 'donativini.ch': 'Donati Vini', 'fuxweine.ch': 'Fux Weine', 'kapweine.ch': 'Kapweine', 'caveaudebacchus.ch': 'Le Caveau de Bacchus',
    'meineweine.ch': 'meineweine.ch', 'www.mein-wein.ch': 'MeinWein', 'www.mehrwein.ch': 'Réka wein&mehr', 'schumacherweine.ch': 'schumacherweine.ch',
    'sonidovino.ch': 'SonidoVino', 'thewinefamily.ch': 'thewinefamily.ch', 'www.torevitis.ch': 'Torevitis', 'www.vinodiverso.ch': 'Vino Diverso',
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
    'www.tivoliwines.co.uk': 'Tivoli Wines Cheltenham', 'topshopmaltby.com': 'Top Shop Premier Maltby', 'vincowines.com': 'Vinco Fine Wines', 'vineandbine.co.uk': 'Vine & Bine',
    'vinofandango.co.uk': 'Vino Fandango', 'waudhandfordwines.com': 'Waud Handford Wines', 'whiskybrokersassociates.co.uk': 'Whisky Brokers Associates',
    'wholebunchwines.co.uk': 'Whole Bunch Wines', 'winedealdirect.co.uk': 'Wine Deal Direct', 'winenotitaly-shop.co.uk': 'Wine not Italy Store', 'www.wineraks.com': 'Wine Raks',
    'www.wine-republic.co.uk': 'Wine Republic', 'www.wineshop.co.uk': 'Wine Shop', 'www.wine-ta.co.uk': 'Wine Tasting Adventure', 'winecard.co.uk': 'Winecard',
    'winepig.co.uk': 'WinePig', 'winespark.co.uk': 'WineSpark',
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
13th street|4s
1820 tosti|2l
1988 salvatore san|8f 8d 8j
29|1q ai
4 kilos vinicola|6d
7 8|8b
aa badenhorst|4x 6b
abadal|dg 99
abbatucci comte|dh
abbazia anastasia santa|8f
accordini stefano|ab
acumen|15 1p
adega eidos|b1
adega moncao|ax
adega pegoes|bc 83
adelsheim|6
agricole vallone|8f 8s 6p
aine bouchard|7c
aine jaboulet paul|4l 6a 5i 5n 7v bz
air bel lagrave|1s
air bel perponcher|24
alain brumont|28 5t
alain chabanon|7o
alary|67
albala toro|3e
albert bichot|4l
albert mann|1s
albert morot|8d 46
alberto|84
aldinger|6k 6q
alejandro fernandez|6a 2 d3
alejandro san|17
alexandre bain|6m
alexandre filaine|8d
alexandrins|c2 7m 8v
alianca|9x
all saints|7t
allendorf fritz|6h
alloro|3
allram|4i
almerita tasca|8l
alorna quinta|9y a1
alpha|43 6p df
alpha omega|3
alquier jean michel|5c
alta vista|1p 8f 8d
altair|dm 4j
altanza|24
altesino|7i
altos torona|13 u 83
alvaro castro|bu
alvear|72 4y dm dn
alves sousa|ca 78 di
am mayer pfarrplatz|77
amayna|56
ambrogio folonari giovanni|8t
amezola mora|dg 70
amiel mas|17
amiot pierre|by
amiot servelle|8b
andes terrazas|9f 2t
andre mireille tissot|4l
andrea saint|4f 4a
andresen h j|6a 9y
angles|7a by
angove|2y 9e
anhel clos|5q
annies lane|31
ansgar clusserath|6a dg d9
anthonij rupert|ba 85
anthony road|6 c
antinori|2z
antiyal|5v 95 56
antoine arena|4
antonin rodet|dp
antony saint|68 6q 67
apogee|2v
appiano michele san|8f 8i 8s 8k
aquitania|4l 9s 53 aj 7m
ar lenoble|1s 4l 8e bw
aragona ciacci piccolomini|76
aragonesas|6a
arbois fruitiere vinicole|93
ardilley devise|85
arenberg|4l 3u 6a ac 3c
arkenstone|27
arlay|4a
armajan ormes|2o
arnaldo caprai|d6 8d
arnaud ente|dh 40
arnould michel|7r
arnoux lachaux|v dh ai
arques sieur|6d
arras house|3j
arthur metz|3w
artinger feiler|6c
arzuaga navarro|6a 1s 1i
astrolabe|9h 2d 1l 31 2v
ata rangi|3i
atamisque|5v c1 4j 86
atauta dominio|24 1t 1l 1q 6a
attila gere|dj
attis|a0 6p
aubuisieres|1q 3 d3
august kesseler|r ca dn dh
aupilhac|4 87
aurelles|6a az 65
australia chandon|7k 3r
auvenay|cu 5w dh 8b 7i
auvernier|b2 b5 b6
avignonesi|8n
avril juliette|1s 95 6l
awa te|31
aydie|bl
azores|3z 9y
b baron|2t
bacalhoa|4l
bache bru|4
backsberg|24 4c
badagoni|0
badoux henri|f
bages haut monpelou|4l ax 83
baillet hudelot|cu d5
baladoz tour|bp cn
balbo susana|4l d6 7g 9h 6a 4w
baldacci|4m
balnaves coonawarra|36
balthasar ress|3z 36
banfi|7o
banrock station|2x 96 3c
banyan big|7y
barahonda|b2
barbadillo|6a
barbeito|bm d2 bl
barberani|8k
barbier rene|al
barboursville|b
barkan|8p
barnett|24
baron lestac|7f da
baronne|4g
barquero perez|9c
barrabaque|4l
barta|1s
barthod ghislaine|1s
barton guestier|9h
bas|76
basin big|1t
bassermann dr geheimer jordan rat|8b
batasiolo|7r
battaglia fazi|d6 3x 3c
battenfeld spanier|1s
batterieberg immich|1v 3z 36
bauduc|bz
bava|2h
beaubois|88
beaulieu|4l m 1r
beauregard|1s 7k 7r 3o am
beauregard clos|bi bf 6a
beauregard ducasse|2d 1o 60
beauvignac|d1
beck judith|4g
becker friedrich|5v
begadanet|6l
belair comte liger|3d
bella stella|bp ca
bellavista|ab
belle garde|1j
belles graves|24 6 65
bellet|3z
bellevue|4l bo
bellevue rose|3w 64
bending branch|n
benoit droin jean paul|7i by
benton lane|17
berberana|7n
berdugo martin|9s 4t
berens fort|4q
bergaglio castellari|ck
berger|6
beringer|y 8k 8q
berlucchi guido|bc 8d
bernard moreau|8b
beronia|7u
bersano|d5
berthet bondet|bp 8d
bertrand gerard|d 7b 2v
bey tamber|1q 1l 2
beyer leon|ao
beyerskloof|ay 6a cc af dl 9k
bibian|db
biblia chora|6p 6n d3 6r
bichon cassignols|17
big house|4l 4w
bigi|2b
bilbainas|1s 7p ag 9n
bilbao ramon|4j
bird hand|d4
bise pierre|24 2v
biston brillette|61 by 5r
black box|w 1j 1n
black swan|4l
black tower|d0 4l bh bt bz 4w
blackstone|1m
blanc mas|m
blandys|17
blanques rives|4l
blass wolf|3v ac 2x d0 3y 2y
bleasdale|7w
blue mountain|4l 4k 4z 5e 50
bluebell|d4
bocopa|72
bocq petit|4l 4i 48
boekenhoutskloof|17 86
boillot henri|40 3d
boillot jean marc|25
bois clos|2p y 8
boise grand|d8
bokisch|cn bx
bollinger|7o
bolney|cn cj bo d5
bolzano|f 8k
bon cadet|62 bk
bonnet saint|84
bonny doon|k
bonterra organic|6 i 4l
boplaas|6a ae
borie vitarele|at
bornard philippe|bu
bornos palacio|9d
bortoli|2v 7o 17 c6 3l ce
boschendal|dg 8z ax af
bosque casas|24 52 cg
bosque matasnos|an ar
bota box|9 w i 2l
bottega|7z af b9
bouchard|ac by ck 8b
bouchard finlayson|ay 6a bw d4 5v
bouchon j|63
boudau|cf
boudignon thibaud|g
bougrier|84
bouillot louis|3s
bouland daniel|4l
bouley jean marc thomas|3z 3t b8 36
boundary breaks|c
bourdicotte|bi
bourgeois henri|43 7o 84
bourillon dorleans|6a
bouscaut|h
bousquet|6 4l 1h 83 76 81
bouvet ladubay|76
bouza|cl
boxwood|17
boyd cantenac|h aa ab
boyer martenot|1s
brancott|ac 9i d7
branne|5l
bree|6w
breeze lake|22
bressades mas|9h 4c
bressia|12 cv c1 cs 81
breuer georg|6a 68 37
bricco maiolica|4d
bride valley|d4
brillant sohnlein|6w
brion pont|e
broc font|5h
brocard jean marc|20 3x
broglia|8f
brondelle|4e
brookland valley|3y 3p 3m 3h 31
brooks|u
brothers brown|ac ad 2x 31 3g 3h
brothers krupp|3
broustet|7e
bruguiere mas|5m
brulesecaille|4l d1
brunet sebastien|dg
bruno clavelier|1s
bruno colin|8b
brutocao|1j 16 1v
brys|2p
buhl reichsrat|1s dn dh
buisson charles|by
buitenverwachting|dg
bundschu gundlach|1l
burgaud jean marc|6
burgerspital|73
burja|a6 bu
burklin dr wolf|6p
burmester|6z 16
burrowing owl|4l 4r
byass gonzalez|9n 3o 8u
bystander innocent|4l 2y 5v
c j pask|9h
c j roux|34 2z
ca frati|2h
cabarrus pontoise|48
cabriere haute|4l
cabriz quinta|dg 9y
caceres marques|c
cachazo felix lorenzo|dg
cacheux jacques|5v 7g
cade dirler|1s
cadet mouton|7l
cailbourdin|6
cailloux|by
callejo felix|17
calo michele|8s
calvet|7z du
camel valley|bl c6 cn
camou|9c
campbell gould|ba c3
campbells|c6 9h ca
campillo|a2
campo viejo|9f cg 8z
camps juve|9r ak
canard duchene|1l
canas luis|6a ak
canet valette|cu bl
canneto|bw b1 5m
canon pecresse|5o
cantegril|a7
canti|9i
canyon corbett|2k 1p
cap leon veyrin|4l
cap or|89
capcanes celler|ax 9o 4o 74 cv bx
cape mentelle|35
capitain gagnerot|6a
capmartin|bx
carano ferrari|2
carchelo|16
carlisle|25
carlo rossi|w 2k dq 2l
carmen|4m
carneros|3
carneros schug|71
carolina santa|9r z 55 5a
carpene malvolti|6 6a
carrascal chozas|aq
casale giglio|8n 8e
cases leoville|br
castagnier|dh
castano|2p 83 9j
castelbuono|8e
castelmaure|7h
castelnau|8d 74
castera puy|4c
castillo perelada|bk
castle stone|1
castoro|16
catena zapata|34 6a ac 81 3z 36
cauhape|6d
caussan haut tour|1s 88
cavalleri|8q
cayrou|g
cazes|d6 7r 6a 63
cebene|ca 5m
cecchi|29 4l ax
cecile tremblay|ca 8b by
cedarcreek|4l
celia|34
celler encastell|d2
celler roure|6a
cerons|1s
cesari|21 8d 36
cetto|98
chambert marbuzet|dh
chamonix|bw
champet|6
champy|17
changyu|ab
chanson|7v
chantelys|2p
chapel down|ch cj 4l cg 8z
chapel hill|1s 2o
chapoutier m|bw 87 5y
charlopin parizot philippe|8x 7k cu 7r
charmes|5e
charmoise|cn
chartogne taillet|7i
chartron jean|1s 16 4l
chasseloir|bg
chaumont clos|5l
chemin royal|1u
chenet jp|d0 du
cherubino larry|c2
chevalier|dg dh bf
chevreau vigneau|u
cheze louis|6a
chidaine francois|l
chivite julian|6a ar 99 c0
chofflet valdenaire|g
choirs three|bb cj
christmann|dg 3z
christoffel erben joh jos|1t
christophe pichon|1s 6a 5y
christophe prieure saint|cu 7i
cie vilmart|19 8 r
cillar silos|6a d8 aq
cimarossa|a3
citra|24 1y
citran|1s a9 7o
clair saint|cs d3 ac
clapeau grand olivier|1q 83
claude lafond|22 5r
claus preisinger|k 6m 1k u 6s a4
clement pichon|4l 5t
cleray|cn
climens|6a 7f
cline|16
clos culombu|6a
clos eglise vieille|4l cu dh
clos fees|a9
clos fous|2d 4y
clos frantin|by 49
clos joliette|6a 36
clos landry|5s
clos paulilles|cn
clos val|2p 1s 4l
cluver paul|5v
col orcia|8c 71 4d
colin marc|by
colosia gutierrez|9o
colterenzio|7k 7r
colture|ax
columbia crest|6 a 4j
commanderie queyret|73
companhia real velha|1s ax
comporta herdade|a2 9y 9t
comte senard|a9 99 dh
comtes lafon|8b
concha toro|9f b9 ac a 54 9b
cono sur|4y 4k 5v 8y 7z
constantia groot|5v ae
constantia klein|ay
conte vistarino|c7
contino vinedos|1s 91 2
coonawarra parker|7k 7r
coonawarra rymill|7k 7r
coonawarra wynns|2x 31 2v ac
coopers creek|7b 9h 9j 7q
coppola ford francis|1x
corcelles|51
cordier|3z 76
corinne grossot jean pierre|1s
coriole|3q 3i
corral|aa
correas navarro|9r 53 7c 5a
corsin|bh
corsini principe|6o
cossart gordon|au
cosse maisonneuve|8d 5u 5m
costa lazaridi|6p 6r 6n
costers siurana|6a
cote montpezat|by
coteau haut|80
cottanera|8n
coucy|ax av
couhins lurton|90
courbet|az
courcel|38
courtade|5x
cousino macul|9f d3 cn
cousins four|9k 9p du
coustolle|73
coutelin vieux|bo aa
coutet|61 8b
cove fryers|ax af
covey run|2p
cramele recas|cv ca
crawford kim|4l
crawford river|31 2v
creek duck wild|3q
creek jacobs|3v 2x 2z d0
creek liberty|2k
creek tablas|cf
crema|z
crocker starr|19 h
croft|4y bt 9x c3 bz
croix moines|5t
croix rambeau|5t
croizille|cx
croque michotte|4c
cros|22
cru grand mailly|4l
cruz perez|5b
cuatro pasos|as
cuilleron yves|cb
cullen|31 3c
cultivar|2g
cvne|24 21 d4
daene doisy|4l
dagueneau filles serge|70
dal forno romano|r
dalton|11
dalva|5f 6a 9w
daniel landi|1v 6a
daniel rion|2m g 7j 8x
dante robino|bz
dario raccaro|1s
darnaud emmanuel|6a 5m
darquier lestage|34
daughters thorne|ae cz a4
daumas gassac mas|cx
dautel|6k
dauzac|dl
david michael|1l 1m
davis|2p 1l p
deicas familia|84
delaforce|c6 ce
delamere|3z 2v
delesvaux philippe|4
delgado zuleta|33
demeter zoltan|a4
denis mortet|7i
depaquit long|cs
der muhr niepoort|1s
desire petit|dk
desjourneys jules|8e
desmirail|d3
dethune paul|1s
deutz|5w
deutz marlborough|9j
deux roches|d3 85
devils lair|3y 2z
diel schlossgut|1t
diemersfontein|5v
dieux|af
difficulty mount|9k
disznoko|2h 76 3z
do goats roam|19
do herdade peso|a1 9t
do herdade rocim|1l 1s 9y
do passadouro quinta|3z 36 3e
do quinta vallado|ax 76
do quinta zambujeiro|b1 ab
doisy dubroca|db
doluca|6y
domane wachau|47 dg 4l
domini veneti|6a
dominio tares|b0
dominio valdepusa|6a 9w
dominique piron|aa ab
dominique portet|ac aa
dona maria|6 1l 16
donatsch|6a
donnhoff|b4 7i by
dopff irion|be
dos murcas quinta|2s bo
douglas green|bh bk
douhairet monthelie porcheret|1s
dourthe|7k ds 7r
dows|dg 9u
dr frank konstantin|a3 17
dr heger|6j
dr wehrheim|dn 8v
drouhin joseph|ax
drouhin laroze|1s b8
drouhin vaudon|co
druet jacques pierre|b1
duboeuf georges|8d 99
duchman|n
duckhorn|2m
dugat py|a6
dunham|1l
durbanville hills|af a5 cc
durigutti|24 g 4r
duroche|cu 8b 7i
dutton goldfield|t 1s
duval leroy|5f 7o
eagles nest|bw ay dl
early mountain|s
ebenauer ebner|ax b2
eberbach kloster|4l
edgebaston|73
edward mount|9o bp 6a 9h 2v
edwards felipe luis|cp 7v ac 4j
egon muller|8b 6a by dh
ehlers|2n
eisele volker|g
elena walch|5v
elizabeth spencer|8f
ellen glen|1p
ema santa|58 5v
emiliana|55 4l 4w ci
emilio hidalgo|6a by
emina|72 b7
en rust vrede|ah bs bw ay
enate|6a
enrique mendoza|as
equipo navazos|37 ce 3j
ernst triebaumer|77
errazuriz|4l 53 cg cn 96 4w
erwin sabathi|76 67
escoces volante|c1 9o cx
escorihuela gascon|12
esk valley|9h
espanolas franco|17 4l
esporao|9x 9t 6 ba 9y
estephe marquis saint|64
estoublon|63
etchart|5r
etko|5d
etude|y
evans tate|3h 3p 3m
exton park|cn cj
extra mm|6g
exupery malescot saint|q
f pichler x|1s 6t by
fairview|6a
falernia|d6
falorca quinta|6a 9z 9y
falua|4r
familia schroeder|bw 79 h bo 7u d4
farina|72 8k
farm preston|19 u
farms langtry|10
farnese|8f c2
farrell gary|dr
faurie petit soutard|62 8d
faustino|ax
fayau|c3
fayolle fille|bw
ferd max richter|8b
ferrand naudin|8r
ferrari|29 7o aa 8d
ferreira|8d 9t
ferret j|4l
ferriere|7e 7o
fesles|8d
fessy henry|cg
fetzer|2b
feudi marzano san|8j 1l 8d
fidelitas|17
figeac pin tour|14
fillaboa|13
fin mundo|z 12 13
fines roches|ca
fiumicicoli|cv
fiuza|9z 9y
flat rock|4l 4s
fleury vidal|60 8b
flipflop|j
florent merode prince|by dh
florets|1s
florio|5
folonari|8z
foncalieu|24 83
fondreche|67
fonne meyer|1k
fonseca jose maria|9z 4l 9v 6f 9t
fontana|9g 6w
fontanafredda|d6 8d
fontcreuse|5s
fontis|5r
fontodi|1q d9
foppiano|4l
forges|bc cf
fourcas loubaney|dg
fournier o|bw
fourny veuve|l
framingham|2v bj
francois villard|4l
francs|bw bx 92
frank|1l
franz keller|3j
franzia|9
fraser gallop|3i
fratelli|3n
freixenet|al 9r 7d 4p
french rabbit|17
frentana|c5
frescobaldi|8f a6
fritsch|dc
fritz haag|dn
fritz wassmer|c1 6d 74
frogs leap|e
furst metternich|6k 6g
furst rudolf|6e a7 9c
fuzion|dg di
gagnard jean noel|1s 2m by b8 85
gaia|9h df
galet papes|t 70
galil mountain|6i
gallura|1s 8d aa
galoupet|d4
gancedo|6a dg
gandia vicente|4o
gangloff|1s 76
ganuza remirez|6a ak
garces silva|17
garde roland|2m 9c
gardette moulin|6a 87
gardies|8d
gardine|6a cx
garnier|a0
garzon|4l
gassier michel|1l b1 cx
gate quails|4l 4k 4u
gaubert vieux|by
gauda terras|72 a0 ab
gayda|bi ca
gazin mondesir|17
geantet pansiot|2r 6a 8o
geisse|dl
gendres tour|83 cx 65 76
georges gibourg mugneret|1s dh
georges lignier|1s d3 b8
germanier jean rene|7k 7r 7i
gerovassiliou|6r df
gesellmann|6a
gialdi|b1 b7
giant steps|31
giesen|ac
gil juan|17 9h b7
gilette|1s
gilles jayer|7m
gillot kuhling|67
ginestet|7o
girard jacques jean|d5 bb af
giraud henri|7i
giraud latour|d9
girolate|7x
gironville|ax
gitana hidalgo|8u 2c ch
giusto rentennano san|8f
glatzer|24 b5
gleon haut|83
gnarly head|1x 17 2u
gobelsburg schloss|2s
godelia|5k
goldener oktober|4p
goliath rex|6 o 2k
gorka izagirre|1s co 5v
gorman|t
grace|7o ab 2w
graf neipperg|6j 5i
graffigna|18
grahams|4a
gramona|d6 ap c2
grand granins poujeaux|5r
grand noir|15 5d 7y
grand ormeau|3b
grand verdus|2r
grandis|bf ch c6
grangehurst|ay ae
grasshopper rock|3z
gratien meyer|d5
graviere tirecul|1s 87
greenstone|cy
grelot haut|d3 4t
greniere|9h 5h
gretzky wayne|4l
grgich hills|4l
grifo|an
gris|49
grivot jean|4l by 7o
groote post|ba bo
gros moulin|78
gross|46
grove sequoia|4l ac aa
grover zampa|79
grunhaus maximin|6a 68 6s
gue jean|a8
guelbenzu|9f
guerrieri rizzardi|6a ba
gueules or|cm
guilhem puy|bv
guiraud haut|2n 4l
gusbourne|aa ab
gut hermannsberg|6d 6s c0
h johner karl|6j
haart reinhold|4l
hahn|10
hallett saint|4n 2z
halos jupiter|4p
hambledon|by
hamilton hugh|cr 7n 7t
handley|t 1s 14
hands two|3w
hardie norman|bq
hardys|d0 3v 3r bt 3g cg
harris quarles|4o
harrow hope|d5
hartenberg|by
hattingley valley|by
hatzidakis|17
hauner|8f 8n 8k
haut maurac|24 4t
haut mazeris|19
haynes|26
head toasted|2p
heath hush|cj
heggies|3k
heidi schrock|dc
heimann|4l
heitz|1l a3
helena santa|7d
helm|3x 2v
henkell|13
henri maire|4i
henriques henriques|4l ch 3o
henry pelham|4m
herdade malhadinha nova|bl 9t bw d9
hermann j wiemer|s
herminia|6
heron hill|23
hess|1r
heymann lowenstein|6a 6s 2v 77
hiedler|4l 6a
hill mission|4l
hill scotchmans|2z
hill trinity|9g
hillinger leo|17
hirsch|1s 36
hispano suizas|6a 4h
hobbs paul|16
hochriegl|dg
hof saint urbans|8f 6 16
hogue|1h
holdvolgy|5v 63
home sutter|o 9 4j
hopler|1v
horiot olivier|39 5m
horrocks mount|38
horse iron|d 3
horse wild|2p
horton|17
hortus|65 77 5y
hospital|de
hostens picant|5j
houghton|2x 3h 3b
hourbanon|cl by
howard park|3y 3p 3c
hubert lamy|cu
hugel|c2 cv 8d 6c
humbert williams|bc
idda|8j 8x
ilsley|v
inman|bg
inniskillin|4z
inurrieta|76
ironstone|71
isla negra|bt c8 c9
isole olena|8n 83 ac
j|2b
j lohr|2p 1j 1l 2b 1m
j moreau|83
jackson kendall|17 4l 4p
jackson triggs|4u 2a 4p 51
jacques|dg 7v 5w
jacques selosse|dh 1t 40 4l cu 7o
jacques tissot|5u
jacqueson|7s
jadot louis|5w 2b 4l 7k 9t 99
jaffelin|8m
jakob kuhn peter|6a
james tobin|2d
jaume serra|16
javillier patrick|4l 6a d3
jean leon|ac 1q 6a ap aa
jean marc millot|7g aj cu b8
jean saint|4w
jean stodden|6a dg 76 a7
jemms michelas saint|b5
jewell joseph|4p 1s x
jimenez landi|cx 6v
joanis val|61
joao portugal ramos|dg ax
johannisberg schloss|8b 6a
jorge ordonez|9a
joseph perrier|1s 2m ba
josh|2g 1g
josmeyer|7o 5m a4
julia kemper|9y
julia santa|9f
jullien mas|1s 5n cu
jurtschitsch|45
k5|4l bl 4r
kabaj|6m 33
kabola|5v
kaesler|1l
kaiken|12 56 cz
kairanga te|3x 9h
kalfu|bw 53
kalleske|31
kaltern kellerei|6u
kanonkop|7k 7r
karthauserhof|1s 67
katarina korta|6a 6s
kathryn kennedy|a3
kayra|6y
kefraya|7z
keith tulloch|2v
kenwood|2p 2 1v
kenzo|aj 8w
kesselstatt reichsgraf|7j 6a cn 6t 5m 6j
kettmeir|4d
kikelet|5m
killeen stanton|3k
kir yianni|6n 6r
kiralyudvar|e
kirkland signature|c9 4l
kleine zalze|bw bi cp ay ae
knipser|68 6a 6s
knoll|b4
kollwentz|dg 6a dh
koyle|4l 56
kozlovic|e dl ch bx
kracher|do
krans|ay 7j ae
kranz|6a
kreydenweiss marc|6a
krover nacktarsch|c3
krsma|7
krutzler|4n
ksara|7z 79 92
ktima pavlidis|6p 6r 6a
kumala|ct du
kunstler|73 dg
kunstler weiser|6s
kwv|bo du
kyperounda|d3 bx aw
labegorce|1l k u
lackner tinnacher|44 l
lacuesta martinez|ar
lafaurie peyraguey|42
lafon|bj
lafond|2d
lagrezette|by
lagunilla|4j
lake yabby|2v
lalaudey|t
lamoreaux landing|c1 bx
lamothe|7q
lamothe vincent|4e cm
landing oxford|d0
landron|5m
lane limerick|2 4a
lane whitehall|3
langetwins|17
langlois|7b 85 dh
laniote|1s
lanson|ap
larmande|48 dh
later ranch see ya|4l 4u
latour louis|6a by 7g ax
layer marine|24
leaf oak|b 1r
leaf turning|d0
leasingham|31
leconfield|3u 3a
legaris|9f 9h
lehmann peter|3s bw 7v
leitz|1i d6
lenz moser|6g
lestrille|4i
lestruelle|66
leth|47
leyda|4j d6 7s bz 55
liberty school|2l
lieser schloss|b8 c aj
lima santos|5p
linden|17
liquiere|7h
lisennes|5r
lismore|d3 ae ay bx
litmus|bl
livingston|1e
llanos|at
lodali|c7
longue toque|av
louis perdrier|9j
louis sipp|17
louis tete|d6
loups taille|9n
lousteauneuf|4l 6v
loveren|1q
luc massy|az
luckert zehnthof|8v
lustau|3z d3 87 ac 5x
lynch michel|4l 4w 84
lynmar|3
lyrarakis|4f
macari|2c 2f
macmurray|82
macquin pavie|4l
macul quebrada|17
madrone smith|17
maestro sierra|b0
magneau|6
magnien michel|36
magnon maxime|5z 3t
maillet thibeaud|dh
main ridge|3q 3i 2v
maipo|4j
malen ruca|17
malesan|96
mancedre|4n
manent viu|6 5v dg 63 74 53
manincor|dn
manzoni rocche|6a
maquis|aj
maranones|2f
mardon|5r
margherita santa|ca
maria quinta vale|4l 68 91
maria villa|4l 9m 7n
marie sainte|8a
marin|4m
marisco|9i
markowitsch|b2 b4
markus molitor|7k dc 7r 8b
marques riscal|92
marrenon|4l
martinborough|7s 9h 31
martinelli|ab
martini|z 7v d0 dt ac 92
martino|7w
martinon|8o 91
mas perie|5z 5m bu
masi|7z
massaya|2p ca cn
masson paul|1o d0
matarromera|ar
matetic|5v 57
matias riccitelli|5v 2n d3 c2 2t
matilde villa|4d
matthiasson|1s
matua|ad
maucaillou|5r
mazet roche|1a 64 da 7y
mcguigan|ac dp 2z 2y 7p
mcpherson|17 23
mcwilliams|2y 4w
meinert|d6 c2
melini|8d
mer rouquette sur|b6
mercer|1c
mercian|cz 17 85
mercier|cg
meridian|5
merlin|7k 7r
merotto|8f 8d 8k
merryvale|4m
mesa zaca|19 2p
meyer|4t
meyer nakel|6e
meyre|14
mezzacorona|34 ag 91 bx
michel torino|4l
michelin saumaize|1s d4 d6 3z
michelle sainte|2i 1l 17 5v
middle sister|2p 1x 16 4w
migration|2p 4l 4w
miguel torres|57 c2 55 ac
milliere|67
millton|1l 4p 4l 3z
minor sean|17
miolo|7u
mionetto|97 1v
mip nk|4l
mira uva|ay ae
mirambeau tour|dg 1s
moillard|9r
monardiere|by
mondavi oaks robert twin|9f
mondavi private robert selection|2p 2g 1e 9f
mont or|5v
monte ravasqueira|9y
monteillet|ci
montelena|6a cw
montes|4y di dg ac
monteviejo|dg d9 9s
montgras|9f 9r b9 ab 52
monticello|1l
montignac pierre|16 5l
montvac|4g
moon valley|k
morande|4j
mordoree|5y
morey thomas|6a cu 67
moric|ca 6s
morris|3l
motte|ay
motu te|9n
mouline|7o
mount pleasant|3x 2x 5v
mucyn|1s 5v
muga|9w
muller|di do
mumm|2u
mumm napa|17
mure rene|5y
murfatlar|2p 1z
murganheira|9w 9t
muriel|aa
murua|6a
myrat|7o
napa pina valley|13
naum veiga|84
nederburg|96 30 34
neethlingshof|6a bn 8d
nepenthe|3w 2x 3h
nicolas saint|7k 7r 6s
niepoort|bw 9y d2 6z
nieto senetiner|9q
nieva vinedos|2r
nitida|cn
nittnaus|2v
nobilo|k
noble|66
norton|1z 7b dg 84
nyetimber|ch cs 7w 3x cg cf
oceans two|7y
ochoa|ba 83 72 6a 5i 82
odfjell|aa ab
offley|4l dt
ogereau|6a 2v az
ogier|7o de
ogier stephane|8k
okonomierat rebholz|6a 3x 71 3o 6s
okros|am 33
oliver|y 1o
opitz willi|d3
orgo|s
osborne|6b 6g ap
ostal|dg 84
ostler|9h
otazu|72
othegraven|8d
otok zlatan|2e 33
oupia|73
owen roe|6
pacheca quinta|9y a1
pagos rey|74 at
paixar|5g
pajzos|87 dn 44
palacio|cw
palmer|19 1v b ap
palmina|17
pannell sc|40
papapietro perry|3
pasaeli|6y
pascual toso|1d
pascuas perez|74
paternel|5s
paternina|1s 9b 1f
patricius|d6
patris|2b bo 68
pauillac rose|95
pavillon|4 4c
pe tire|8d
pedro san|4w 9f 55 53
pedroncelli|t
pegau|8 b1
peique|bf ca
pellegrino|8f a6
peller|4l
penfolds|2x 3v ac cx 3n 1m
perdices|6
petaluma|84
peter vella|1x
peters pierre|f u g
petit poujeaux ruat|24 76
peyrade|dg
peyrou|co
pfaffenheim|4l
pfaffl|87 ce
pfeffingen|1s
pfeiffer|33
pheasants tears|6m am 3
philippe ravier sylvain|25 5r
phillip port|3w 32
piada|7i
piattelli|7
piccini|16 8t
piedra toro|54
pieropan|8f 8q
pierro|3c
pilastri saladini|8d
pin tour|by 5r
pin vieux|4l 4s
pine ridge|2q
pinto ramos|9z
piqueras|69
pisano|bc
pittacum|a0 bl 72 9s aa
pizzini|2v 2s
plageoles|6v 5z
plaimont|dg dd d9
plain point|9l
plaisance|6a 5n
plantagenet|34
pocas|4l
pockl|45 42
polz|6a
pommery|8e cg du
ponce|8 u 20
pongracz|ay
pourcieux|28
prats symington|4l
provam|9z
provins|ax
prum studert|2p 67
pulenta|12 bx 85 4j
punset|c0
purcari|4p by
puygueraud|4l cf
pyramid summerhill|4w
pyros|81 de
quinta romaneira|1s dm dp
quixote|1q
radikon|8h
raimat|c
rame|g
ramonet|1l 16 cu
rancho zabaco|4l 4w
rapet|3f
ravenswood|19 1w c
ray scavi|8d ab
raymond|d3 9c
real sitio ventosilla|4l
recanati|8
rectorie|5n
relvas|bl
reveilo|c4
revelette|1q 8d 97
reverdi|4b
reyes teofilo|z 13 8k
reyneke|bw aa
ribeauville|bp cn
riccadonna|9h
richeaume|dm
ridge|1o
ridge tamar|2z
ridgeview|a7
riglos|c6 d2
riojanas|17
rita santa|16 4l 5v
riunite|16 1z 8
robert saint|62 bf
robert weil|4l bs 6a
robert young|26
roberto voerzio|7x
robertson|17 4l 4p
robin vieux|1s cf
robles|6x
rocaliere|2d d2
rochemorin|6a dg c6 bc 8d 7v
rodriguez telmo|dg 3j d9
roger sabon|8b
romate sanchez|bw 33 6h 39 ce
rondel|2j
rosemount|ac 4w 3t
rotari|8f
rotkappchen|6g
rouillac|a5
roulot|4l
royal tokaji|c1 by 33 bw bc
ruinart|8g
rustenberg|d4 3w
rutini|7r 94
saarstein schloss|17
saint supery|2p 4l 51
saint thomas|92
saintsbury|1b
salceda|d6
salettes|2d
salomon undhof|39
saltram|2z
salwey|6e 4l cf 74
samuel tinon|1s 33
san valero|c3
sandalford|3p 3y
sandeman|34 dt ae
sandi villa|7o
santo|df
saparale|5t
sartori|4d
sartre|5r
sassodisole|4l
sauska|9a
sawtooth|17
sbragia|24 1f
scarpa|p
scheiblhofer|b3 b7
scheid|bc bq
schiefer uwe|45
schild|3q 3i 4l
schloss vaux|6e 76 6d
schlumberger|6w
schnaitmann|74
schrader|4l
schuchmann|a4 by
scotto|19 2r bw
sebastiani|2p
secretes terres vignerons|d6
seguin|6c
selyem williams|19
seppelt|2z 3l 3v 3z 36
sequillo|ay
seresin|d6 9o ap
sergue|a4
shingleback|9h
silva|9s 9q 56
silverado|29
snoqualmie|2p
soave|4d
sogrape|4p 1i 4w
solar viejo|9r 9s 59 at al
soleil|1l ax
sommariva|4 g
sorbee vouette|8r dh
soucherie|by
soufrandiere|3z 36 3e
souverain|3
speri|8q
spier|4h
spring|4y 4z 4v 4o
squerryes|c0
steenberg|ay ae
steininger|18 47 8a
stina|4p 6s 4m
stoller|4l
strasser|1s
stratus|4l 4y 4s
sula|7y d3 3n
suvla|6y
symington|bf cn 84
szepsy|33 8d
tabali|63 4j 53
tail yellow|d0 3y cg c9
taittinger|5f c1 5w
taken|1g
talty|2o
tarapaca|d6 9f 5v
tariquet|4b
tarsus|an ar
tawse|4l 4s 7x
taylors|34 9y
tbilvino|22
teho|12 2t ab
tement|6p 41 b4
terra valentine|18
testalonga|c5 6m
testarossa|t
thenard|4l 8v
thibert|bl 5y
thieuley|4l 6h 76 de
thummerer|4a
thymiopoulos|2z 8d 5v
tikves|1l a4
tisdale|1x o
tommasi|4l
torello|cd
torremilanos|am
torres|9d cg 7v ac
tourtes|7p
toutigeac|6
tradicion|3o
trapiche|21 3w
trefethen|2a
trerose|75
treytins|bp
trico|1s am
trimbach|d6 9o 5w
trius|4l 4p d6
trivento|4l 96
trumpeter|9q 1j 94
tsantali|4v
tunella|8k
tuquet|cq
turcaud|83
tyrrells|ac cv 3l 39 cg 5v
uby|93 5s
umathum|ca ax bl
undurraga|4l 9f 4n 51 56 53
valandraud|4l aj 6a
valdamor|bz
valdesil|6a 7s 36
valdivieso|bd 56 53
valduga|ar
valette|cb 3j 3t
vallemayor|cz
valoux|5r
valserrano|4c
varner|d3
varoilles|dh by
varvaglione|6a 9o 3c
venoge|aj 6a 8e
ventisquero|cn 53 9f 4y cw 4j
venus|6
veramonte|6a 59
vergelegen|bw c3 c2
verus|6a 6s 24 bg
vetus|6e 6a c2
vidal|3a
vidigal|9y
villagrande|2s f k
villeneuve|5m 24 36
vinatigo|4t
vinci|7
vineland|4l 50 4p
vinkara|33
vistalba|bn
vizcarra|24
vlassides|df aw
volver|17
volxem|b4 5v 6d 6j 68 2v
voyager|36 3e
vriesenhof|6a
vylyan|4a
wachter wiesler|6e
warwick|bf ay c2
waterford|ba 83 ae
wegeler|6a 67
weinert|24 k
winning|4l 68 2v
wirra wirra|7w 2z
wittmann|5v 68
wolffer|h
woodlands|2v
wyfold|22
wyndham|d7
yalumba|6
yarden|11
yealands|24 8 9j
ysios|1c
zaccagnini|2f
zambartas|aw
zd|1t
zerbina|8k
zevenwacht|c1
zilliken|77
zinck|2c
zonin|7y 2p 7b 96
zonnebloem|79
zorah|c2
zull|84
`.trim().split('\n').map((l) => l.split('|')));
