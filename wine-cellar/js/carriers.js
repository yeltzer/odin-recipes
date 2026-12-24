// Which other shops carry the producers whose wines the usual shops often lack. Made by comparing the
// shops' public catalogues with the wine database, so each shop is asked only about producers it is
// known to stock; shopprices.js loads this when a wine still has no price. Every shop was checked to
// answer a web page and to charge about what others do for wines both have.
/** Shops by country ('' is the US): { place: { host: name } }. CARRIED counts through them in this order. */
export const CARRIERS = {
  '': {
    'atozliquorny.com': 'A To Z Liquor', 'arthurcantina.com': 'Arthur Cantina Wine & Liquor', 'artisan.wine': 'Artisan W&S',
    'www.benchmarkwineandspirits.com': 'Benchmark Wine and Spirits', 'biondivino.com': 'Biondivino', 'www.bleuprovencefinewines.com': 'Bleu Provence Fine Wines',
    'bottleshopandtastingroom.com': 'Bottle Shop & Tasting Room', 'bottlesfinewine.com': 'Bottles Fine Wine', 'thebourboncentral.com': 'Bourbon Central',
    'www.broadwayspirits.com': 'Broadway Spirits', 'www.buymyliquor.com': 'BuyMyLiquor', 'canals-liquors-pennsauken.myshopify.com': 'Canal’s Liquors Pennsauken',
    'casewinelife.com': 'Case Wine Life', 'chambersstwines.com': 'Chambers Street Wines', 'chililiquor.com': 'Chili Discount Liquor', 'chipsliquor.com': 'Chips Liquor',
    'claritywineshop.com': 'Clarity Wine', 'shop.claytonwinehouse.com': 'Clayton Winehouse', 'communitywineandspirits.com': 'Community Wine and Spirits',
    'complinewine.com': 'Compline Wine Shop', 'powerhouse.coolvines.com': 'CoolVines Powerhouse', 'corktreewineandliquors.com': 'Corktree', 'countrysips.com': 'Country Sips',
    'crestviewliquors.com': 'Crestview Liquors', 'dewinespot.co': 'De Wine Spot', 'districtchampagne.com': 'District Champagne',
    'www.donsliquorsandwine.com': 'Don’s Liquors & Wine', 'dosolivosmarkets.com': 'Dos Olivos Markets', 'dripliquor.com': 'Drip Liquor',
    'elcerritoliquor.com': 'El Cerrito Liquor', 'englewoodwinemerchants.com': 'Englewood Wine Merchants', 'www.envoyerfinewines.com': 'Envoyer Imports',
    'finchfinewines.com': 'Finch Fine Wines', 'flightwineshop.com': 'Flight Wine Shop', 'goldmedalwineclub.com': 'Gold Medal Wine Club', 'grainvine.com': 'Grain & Vine',
    'grapesandhopsdeli.com': 'Grapes and Hops', 'grwwine.com': 'GRW Wine Collection', 'www.hstliquors.com': 'H St Liquors', 'www.hamptonswineshoppe.com': 'Hamptons Wine Shoppe',
    'www.holidayhouseliquor.com': 'Holiday House Liquor', 'jensensliquors.com': 'Jensens Liquors', 'kakaakowine.com': 'Kakaako Wine',
    'winewarehousestore.com': 'Kosher Wine Warehouse', 'labarricavinoteca.com': 'La Barrica Vinoteca', 'www.somoslalicorera.com': 'La Licorera',
    'lastbottlewines.com': 'Last Bottle Wines', 'liquorbardelivery.com': 'Liquor Bar Delivery', 'www.liquorcave.com': 'Liquor Cave', 'www.liquorexpress.us': 'Liquor Express',
    'liquorverse.com': 'LiquorVerse', 'lpwinesandliquors.com': 'LP Wines & Liquors', 'ludwigsfinewine.com': 'Ludwig Fine Wine', 'macyswineshop.com': 'MacysWine Shop',
    'malibuliquorandwine.com': 'Malibu Liquor & Wine', 'melville-wine.com': 'Melville Wine', 'merchantofwine.com': 'Merchant of Wine', 'mmwineliquor.com': 'MM Wine & Liquor',
    'www.nestorliquor.com': 'Nestor Liquor', 'panamericanwines.com': 'Pan American Wines & Spirits', 'parcellewine.com': 'Parcelle Wine',
    'shop.parkplazaliquor.com': 'Park Plaza Liquor and Deli', 'pbexpressliquor.com': 'PB Express', 'pjwine.com': 'PJ Wine', 'preetliquor.com': 'Preet’s Liquors',
    'primalwine.com': 'Primal Wine', 'primoliquors.com': 'Primo Liquors', 'rancholiquoronline.com': 'Rancho Liquor Online', 'mdpliquorfl.com': 'Rare Pour by MDP Liquor',
    'www.rayswine.com': 'Ray’s Wine & Spirits', 'www.realliquor1.com': 'Real Liquor', 'redneckwinecompany.com': 'Redneck Wine Company', 'sailinliquor.com': 'Sail In Market',
    'sommselect.com': 'SommSelect', 'www.subwine.com': 'Subwine', 'superkingmarkets.com': 'Super King Markets', 'sml-uncorked.com': 'Supermarket Liquors',
    'www.tenleymarketliquor.com': 'Tenley Market Liquor', 'thebestwinestore.com': 'The Best Wine Store', 'www.theboozeoutlet.com': 'The Booze Outlet',
    'www.thebottlehousesd.com': 'The Bottle House', 'theepicureantrader.com': 'The Epicurean Trader', 'theliquorstore.com': 'The Liquor Store',
    'www.thewinecellargroup.com': 'The Wine Cellar Group', 'thewineconcierge.co': 'The Wine Concierge', 'thewinefeed.com': 'The Wine Feed', 'winesf.com': 'The Wine House',
    'tiburonwines.com': 'Tiburon Wine Library', 'tonyswineonline.com': 'Tony’s Wine', 'unionsquarewines.shop': 'Union Square Wines', 'unwindbottleshop.com': 'Unwind Bottle Shop',
    'valentineliquors.com': 'Valentine Liquors', 'vervewine.com': 'Verve Wine', 'vinecellarreserve.com': 'Vine & Cellar Reserve', 'vinosite.com': 'Vino Fine Wine & Spirits',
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
    'shop.lamontscott.com.au': 'Lamont’s Cottesloe', 'liquorcentre.com.au': 'Liquor Centre', 'liquorshed.com.au': 'Liquor Shed', 'www.liquorday.com.au': 'LiquorDay',
    'mvliquor.com.au': 'Malvern Valley Liquor', 'maneliquor.com.au': 'Mane Specialist Bottleshop', 'missameliegourmet.com.au': 'Miss Amelie Gourmet',
    'www.monacellars.com.au': 'Monacellars Wine & Spirits', 'mrwines.com': 'mrwines.com', 'www.paulsliquor.com.au': 'Paul’s Liquor',
    'rathdownecellars.com.au': 'Rathdowne Cellars', 'www.rayjordanwine.com.au': 'Ray Jordan Wine', 'www.sessionsliquorstores.com.au': 'Sessions At Arden',
    'spiritstreet.com.au': 'Spirit Street', 'www.templestowecellars.com.au': 'Templestowe Cellars', 'wine.thestunnedmullet.com.au': 'The Stunned Mullet Wine',
    'www.tasmanianwinecentre.com.au': 'The Tasmanian Wine Centre', 'thewhiskyclub.com.au': 'The Whisky Club AU', 'thewhiskyhub.com.au': 'The Whisky Hub',
    'www.whiskywinesake.com.au': 'Whisky Wine Sake', 'wineanimal.com.au': 'Wine Animal', 'www.winecow.com.au': 'Wine Cow', 'winemore.com.au': 'Wine More Cellars',
    'winetrust.com': 'Winetrust', 'theworldofwine.com.au': 'World Of Wine Store',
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
    'cava.com.co': 'Cava Wine Bar', 'www.vinissimo.com.co': 'Vinissimo',
  },
  Cyprus: {
    'dynamiccellars.com': 'Dynamic Cellars', 'expresscava.com': 'ExpressCava',
  },
  Denmark: {
    'coolwines.dk': 'Coolwines.dk', 'dhwines.dk': 'DH Wines', 'lundvine.dk': 'Lund Vine', 'www.theis-vine.dk': 'Theis Vine', 'vinea.dk': 'Vinea',
    'vinobleodense.dk': 'Vinoble Odense', 'whiskyogvin.dk': 'whiskyogvin.dk', 'winesomm.dk': 'WineSomm',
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
    'blackrockcellar.com': 'Blackrock Cellar', 'www.cavavin.ie': 'Cavavin Ireland', 'criadowines.ie': 'Criado Wines', 'finewines.ie': 'Fine Wines',
    'grapeandbean.ie': 'Grape & Bean', 'martinsofflicence.ie': 'Martins Off Licence', 'www.obrienswine.ie': 'O’Briens Wine', 'thegrapevinedublin.ie': 'The Grapevine',
    'www.thenudewineco.ie': 'The Nude Wine Co', 'wicklowwineco.ie': 'The Wicklow Wine Co', 'thewinebuff.com': 'The Wine Buff', 'www.webwines.ie': 'WebWines IE',
    'winesdirect.ie': 'Wines Direct Ireland',
  },
  Italy: {
    'anno.wine': 'ANNO', 'bacchusenoteca.com': 'Bacchus Enoteca', 'bottleofitaly.com': 'Bottle of Italy', 'www.cartadeivinicdv.com': 'Carta dei Vini', 'clickwine.it': 'Clickwine',
    'drinkshopstore.com': 'drinkshopstore.com', 'enotecaciccotti.it': 'Enoteca Ciccotti', 'enotecasolaria.com': 'Enoteca Solaria', 'winelivingitalia.it': 'Enoteca Wine Living',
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
    'thirstyliquorpukekohe.co.nz': 'Thirsty Liquor Pukekohe', 'unitedcellars.co.nz': 'United Cellars NZ', 'www.vicroadwinebar.co.nz': 'Vic Road Wine Bar & Cellar',
    'winedirect.co.nz': 'winedirect.co.nz',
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
    'www.uncorkwines.pt': 'Uncork Wines', 'www.vinogrande.pt': 'Vinogrande', 'winestuff.pt': 'Wine & Stuff', 'yonwine.com': 'Yon Wine',
  },
  Singapore: {
    '1976winehours.com': '1976 Winehours', 'boundbywine.com': 'BoundbyWine', 'centurywines.com.sg': 'Century Wines', 'grandcruwines.com': 'Grand Cru', 'iwine.sg': 'iWine.sg',
    'www.enjoymowine.com': 'Mowine', 'popupwine.com.sg': 'Pop Up Wine', 'thevintageclub.sg': 'The Vintage Wine Club Singapore', 'vini-vino.com': 'Vini Vino',
    'winecreek.sg': 'Wine Creek', 'www.wineswholesales.com.sg': 'Wines Wholesales', 'www.winesnspirits.sg': 'Wines ’N’ Spirits',
  },
  Slovakia: {
    'vino.sk': 'Vino.Sk',
  },
  'South Africa': {
    'www.drydockliquor.co.za': 'Dry Dock Liquor', 'mothercityliquor.co.za': 'Mothercity Liquor', 'vino.co.za': 'Vino', 'wineinthewarehouse.co.za': 'Wine In The Warehouse',
  },
  'South Korea': {
    'winedrop.co.kr': 'Winedrop', 'winezip.co.kr': 'winezip.co.kr',
  },
  Spain: {
    'bodegaslacatedral.com': 'Bodegas La Catedral', 'www.clubcuvee.com': 'Club Cuvée', 'www.cuvee3000.com': 'Cuvée 3000', 'www.elcuentavinos.com': 'ElCuentavinos',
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
    'thebottlesbkk.com': 'The Bottles BKK',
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
13th street|57
1820 tosti|2v
1988 salvatore san|8y 8w
29|1z b5
4 kilos vinicola|6t
7 8|8u
aa badenhorst|5c 6r
abadal|e6 9s
abbatucci comte|e7 22
abbazia anastasia santa|8y
accomasso lorenzo|1o
accordini stefano|ax
acumen|1b 1y
adega cooperativa redondo|ai
adega eidos|bp
adega moncao|bl
adega pegoes|c1 ae 8m
adelsheim|7
agricole vallone|8y 9b 75
aine bouchard|7t
aine jaboulet paul|6q 50 5x 63 8c 85
air bel lagrave|21
air bel perponcher|2d
alain brumont|2h 69
alain chabanon|85
alary|6n
albala toro|3p
albert bichot|50
albert mann|21
albert morot|8w 4k
alberto|8n
aldinger|70 76
alejandro fernandez|6q 2 dt
alejandro san|1d 4y
alexandre bain|72
alexandre filaine|1o 8w
alexandrins|cr 83 9e
alianca|ah
all saints|8a
allendorf fritz|6x
alloro|3
allram|4w
almeida eugenio fundacao|an ag ak ai aj
almerita tasca|94 4r
alorna quinta|ai am
alpha|4h 75 e5
alpha omega|3
alquier jean michel|5q
alta celler mas|dv bl 4w
alta vista|1y 8y 8w
altair|ec 4x
altanza|2d
altesino|7z
altos torona|19 z 8h
alvaro castro|cj
alvear|7j 5d ec ed
alves sousa|cz 7p ak e8
am mayer pfarrplatz|7o
amayna|5l
ambrogio folonari giovanni|9c
amezola mora|e6 7g
amiel mas|1d
amiot pierre|cn
amiot servelle|8u
andes terrazas|9y 33
andre mireille tissot|35 50 5e cn 1o 3j
andrea saint|4t 4o
andresen h j|ai 7 6q ae
angles|7r cn
angove|38 9x
anhel clos|66
anne jean marc marie vincent|1o
annies lane|3c
ansgar clusserath|6q e6 dz
anthonij rupert|bz 5t
anthony road|7 e
antigua finca|bv
antinori|39
antiyal|6b 9o 5l
antoine arena|5
antonelli marco san|5e
antonin rodet|ef
antony saint|6o 76 6n
apogee|35
appiano michele san|8y 92 9b 93
aquitania|b6 ac 5i 50 83
ar lenoble|21 cl 8x 50
aragona ciacci piccolomini|7n
aragonesas|6q
arbois fruitiere vinicole|9m
ardilley devise|8l
arenberg|46 6q 50 ay 3n
argyros|7i
arkenstone|2g
arlay|4o
armajan ormes|2y
arnaldo caprai|dw 8w
arnaud ente|e7 4e
arnould michel|88
arnoux lachaux|11 e7 b5
arques sieur|6t
arras house|3v
arthur metz|49
artinger feiler|6s
arvay|2k
arzuaga navarro|6q 21 1r
astrolabe|a0 2n 1u 3c 35
ata rangi|3u
atamisque|6b cq 4x 8o
atauta dominio|2d 22 1u 1z 6q
attila gere|e9
attis|al 75
aubuisieres|1z 3 dt
august kesseler|v cz ed e7
aupilhac|5 8q
aurelles|6q bn 6l
australia chandon|81 43
auvenay|dk 6c e7 1o 8u 7z
auvernier|bq bt bu
avignonesi|96 62
avril juliette|21 9o 71
awa te|3c
aydie|ca
azores|4c ak ai
b baron|33
bacalhoa|50
bache bru|5
backsberg|2d 1k 4q
badagoni|0
badoux henri|i
bages haut monpelou|50 bl 8m
baillet hudelot|1o dv dk
baladoz tour|ce dc
balbo susana|dw 6q 7x a0 50 5b
baldacci|51
balnaves coonawarra|3h
balthasar ress|4c 3h
bandit|w
banfi|85 81 88
banrock station|37 9p 3n
banyan big|8f
barahonda|8h bq
barbadillo|6q
barbeito|cb ds ca
barberani|93
barbier rene|b8
barboursville|c
barkan|98
barnett|2d
baron lestac|7w e0
baronne|4u
barquero perez|2x 9v
barrabaque|50
barraud daniel martine|50 51
barta|21
barthod ghislaine|21
bartoli marco|4 93 62
barton guestier|a0
bas|7n
basin big|22
bassermann dr geheimer jordan rat|6z 8u 7k 4g 79
batasiolo|88
battaglia fazi|dw 4a 3n
battenfeld spanier|21
batterieberg immich|24 4c 3h
bauduc|co
bava|2r
beaubois|8r
beaulieu|50 q 20
beauregard|21 81 88 40 b9
beauregard clos|c7 c4 6q
beauregard ducasse|2n 1x 6g
beauvignac|dr
beck judith|4u
becker friedrich|6b
bedrock|j
begadanet|71
belair comte liger|3o
bella stella|ce cz
bellavista|ax
belle garde|1s
belles graves|2d 7 6l
bellet|4c
bellevue|cd 50
bellevue rose|49 6k
bending branch|r
benoit droin jean paul|7z cn
benton lane|1d
berberana|84
berdugo martin|ac 58
berens fort|55
bergaglio castellari|d9
berger|7
beringer|14 93 99
berlucchi guido|c1 8w
bernard moreau|8u
beronia|8b
bersano|dv
berthet bondet|ce 8w
bertrand gerard|f 7s 35
bey tamber|1z 1u 2
beyer leon|bc
beyerskloof|bm 6q d1 b2 eb a3
bibian|e1
biblia chora|73 75 dt 77
bichon cassignols|1d
big house|50 5b
bigi|2l
bilbainas|21 86 a0 b3 a6
bilbao ramon|4x
bird hand|du
bise pierre|2d j 35
biston brillette|6h cn 67
black box|12 1s 26 1w w 24
black swan|50
black tower|dq 50 c6 ci co 5b
blackstone|1v
blanc mas|q
blandys|1d
blanques rives|50
blass wolf|48 37 ay 4b dq 38
bleasdale|8d
blue mountain|50 4z 5e 5s 5f
bluebell|du
bocopa|7j
bocq petit|50 4w 4m
boekenhoutskloof|o 1d 54 8o bm al
boillot henri|4e 3o
boillot jean marc|2e
bois clos|2z 14 9
boise grand|dy
bokisch|dc cm
bollinger|85
bolney|dc d8 cd dv
bolzano|i 93
bon cadet|6i c9
bonnet saint|8n
bonny doon|o
bonterra organic|7 m 50
boplaas|6q b1 5t
borie vitarele|bh
bornard philippe|cj
bornos palacio|9w
bortoli|35 85 1d cv 3x d3
boschendal|e6 9i bl b2
bosque casas|2d 5h d5
bosque matasnos|bb bf
bota box|a 12 m 2v
bottega|8g b2 by
bouchard|ay cn d9 8u
bouchard finlayson|bm 6q cl du 6b
bouchon j|6j
boudau|d4
boudignon thibaud|k
bougrier|8n
bouillot louis|44
bouland daniel|50
bouley jean marc thomas|4c 45 bx 3h
boundary breaks|e
bourdicotte|c7
bourgeois henri|4h 85 8n
bourillon dorleans|6q
bouscaut|l
bousquet|7 50 1q 8m 7n 8j
bouvet ladubay|7n
bouza|da
boxwood|1d
boyd cantenac|l aw ax
boyer martenot|21
brancott|ay a1 dx
branne|60
bree|7c
breeze lake|2b
bressades mas|a0 4q
bressia|18 cq dh dl 8h 8j
breton|15
breuer georg|6q 6o 3i
bricco maiolica|4r
bride valley|du
brillant sohnlein|7c
brion pont|g
broc font|5w
brocard jean marc|29 4a
broglia|8y
brondelle|4s
brookland valley|4b 41 3y 3s 3c
brooks|z
brothers brown|ay az 37 3c 3r 3s
brothers krupp|3
broustet|7v
bruguiere mas|61
brulesecaille|50 dr
brunet sebastien|e6
bruno clavelier|21
bruno colin|8u
brutocao|1s 1c 24
brys|2z
buhl reichsrat|21 ed e7
buisson charles|cn
buitenverwachting|e6
bundschu gundlach|1u
burgaud jean marc|7
burgerspital|7k
burja|ar cj
burklin dr wolf|75
burmester|7f ai 1c ae
burrowing owl|50 56
byass gonzalez|dj a6 40 9d
bystander innocent|50 38 6b
c j pask|a0
c j roux|39 3f
ca frati|2r
cabarrus pontoise|4m
cabriere haute|50
cabriz quinta|e6 ai
caceres marques|e
cachazo felix lorenzo|e6
cacheux jacques|7x 6b
cade dirler|21
cadet mouton|82
cafayate porvenir|4z cc
cailbourdin|7
cailloux|cn
callejo felix|1d
calo michele|9b
calvet|8g ek
camel valley|ca cv dc
camou|9v
campbell gould|bz cs
campbells|cv a0 cz
campillo|an
campo viejo|9y d5 9i
camps juve|b7 ab
canard duchene|1u
canas luis|6q 8h
canet valette|dk ca
canneto|cl bp 61
canon pecresse|64
cantegril|as
canti|a1
canyon corbett|2u 1y
canyon woodward|10
cap leon veyrin|50
cap or|8s
capcanes celler|bl a8 53 7l dl cm
cape mentelle|3g
capitain gagnerot|6q
capmartin|cm
carano ferrari|2
carchelo|1c
carlisle|2e
carlo rossi|12 2u eg 2v
carmen|51
carmo do nossa nova quinta senhora|ak
carmo do quinta|an ak ai
carneros|3
carneros schug|7h
carolina santa|ab 15 5k
carpene malvolti|7 6q
carrascal chozas|be
carrion garcia j|1c
casale giglio|96 8x
cases leoville|cg
castagnier|e7
castano|2z 8m 4v a2
castelbuono|8x
castelmaure|7y
castelnau|8w 7l
castera puy|4q
castillo perelada|c9
castle stone|1
castoro|1c
catena zapata|18 6q 3f ay 8j 4c
cauhape|6t
caussan haut tour|21 8r
cavalleri|99
cayrou|k
cazes|dw 88 6q 6j 5t
cebene|cz 61
cecchi|2i 50 bl
cecile tremblay|cz 8u cn
cedarcreek|50
celia|3f
celler encastell|ds
celler roure|6q
cerons|21
cesari|2a 8w 3h
cetto|9r
chambert marbuzet|e7
chamonix|cl
champault roger|8p
champet|7
champy|1d
changyu|ax
chanson|8c
chantelys|2z
chapel down|d6 d8 50 d5 9i
chapel hill|21 2y
chapoutier m|cl 8q 6e
charlopin parizot philippe|9g 81 88 dk
charmes|5s
charmoise|dc
chartogne taillet|7z
chartron jean|21 1c 50
chasseloir|c5
chaumont clos|60
chemin royal|23
chenet jp|dq ek
cherubino larry|cr
chevalier|e6 e7 c4
chevreau vigneau|z
cheysson emile|53 d7 c3
cheze louis|6q
chidaine francois|p
chivite julian|6q bf 9s cp
chofflet valdenaire|k
choirs three|c0 d8
christmann|e6 4c
christoffel erben joh jos|22
christophe pichon|21 6q 6e
christophe prieure saint|dk 7z
cie vilmart|1g 9 v
cillar silos|6q dy be
cimarossa|ao
citra|2d 27
citran|21 av 85
clair saint|dh dt ay
clapeau grand olivier|1z 8m
claude lafond|2b 67
claus preisinger|o 72 1t z 78 ap
clement pichon|50 69
cleray|dc
climens|6q 7w
cline|1c 8l
clos culombu|6q
clos eglise vieille|50 dk e7
clos fees|av
clos fous|2n 5d
clos frantin|cn 4n
clos joliette|6q 3h
clos landry|68
clos paulilles|dc
clos val|2z 21 50
cluver paul|6b
col orcia|7h 8v 4r
colin marc|cn
colosia gutierrez|a8
colterenzio|81 88
colture|bl
columbia crest|7 b 4x
commanderie queyret|7k
companhia real velha|21 8y bl 9y ai
comporta herdade|an ak ai
comte senard|av 9s e7
comtes lafon|8u
concha toro|9y by ay b 39 ab d5 4x 5j
cono sur|5d 4z 6b 9h 8g
constantia groot|6b b1
constantia klein|bm
conte vistarino|cw
contino vinedos|21 9k 2
coonawarra parker|81 88
coonawarra rymill|81 88
coonawarra wynns|37 3c 3t 35 ay
cooperatives samos union winemaking|7s 8h e5 d0
coopers creek|7s a0 a2 87
coppola ford francis|26 1c
corcelles|5g
cordier|4c 7n
corinne grossot jean pierre|6u 21 95 50 56
coriole|42 3u
corral|aw
correas navarro|ab 5i 7t
corsin|c6
corsini principe|74
cossart gordon|p bi
cosse maisonneuve|8w 6a 61
costa lazaridi|75 77 73
costers siurana|6q
cote montpezat|cn
coteau haut|8i
cottanera|96
coucy|bl bj
couhins lurton|9j
courbet|bn
courcel|3j
courtade|6d
cousino macul|9y dt dc
cousins four|a3 a9 ek
coustolle|7k
coutelin vieux|cd aw
coutet|6h 8u
cove fryers|bl b2
covela quinta|ah am
covey run|2z
cramele recas|dl cz
crawford kim|50
crawford river|3c 35
creek duck wild|42
creek jacobs|37 39 48 49 dq
creek liberty|w 2u 24
creek tablas|d4
crema|15
crocker starr|1g 1k l
croft|5d ci ah cs co
croix moines|69
croix rambeau|69
croizille|dn
croque michotte|4q
cros|2b
cru grand mailly|50
cruz perez|5p
cuatro pasos|bg
cuilleron yves|d d0
cullen|3c 3n
cultivar|2q
cvne|2d 2a 83 du 9s
daene doisy|50
dagueneau filles serge|7g
dal forno romano|v
dalton|17
dalva|5u 6q ag
daniel landi|24 6q
daniel rion|2w k 80 9g
dante robino|co
dario raccaro|21
darnaud emmanuel|6q 61
darquier lestage|3f
daughters thorne|8h b1 dp
daumas gassac mas|dn
dautel|70
dauzac|eb
david michael|1u 1v
davis|2z 1u t
deicas familia|8n
delaforce|cv d3
delamere|4c 35
delesvaux philippe|5
delgado zuleta|3e
demeter zoltan|ap
denis mortet|7z
depaquit long|dh
der muhr niepoort|21
desire petit|ea
desjourneys jules|8x
desmirail|dt
dethune paul|21
deutz|6c
deutz marlborough|a2
deux folie|1f
deux roches|dt
devils lair|39 4b
diel schlossgut|22
diemersfontein|6b
dieux|b2
difficulty mount|a3
disznoko|2r 7n 4c
do goats roam|1g
do herdade peso|am ad
do herdade rocim|1u 21 ak
do passadouro quinta|4c 3h 3p
do quinta vallado|bl 7n
do quinta zambujeiro|bp ax
doisy dubroca|e1
doluca|7e
domane wachau|4l e6 50
domini veneti|6q
dominio tares|bo
dominio valdepusa|6q b0 ag
dominique piron|aw ax
dominique portet|ay aw
dona maria|7 1u 1c
donatsch|6q
donnhoff|bs 7z cn
dopff irion|c3
dos murcas quinta|32 cd
douglas green|c6 c9
douhairet monthelie porcheret|21
dourthe|81 ei 88
dows|e6 ae
dr frank konstantin|ao 1d
dr heger|6z
dr wehrheim|ed 9e
drouhin joseph|bl
drouhin laroze|21 bx
drouhin vaudon|dd
druet jacques pierre|bp
duboeuf georges|8w 9s
duchessa lia|w
duchman|r
duckhorn|2w
dugat py|ar
dunham|1u
durbanville hills|b2 aq d1
durigutti|2d k 56
duroche|dk 8u 7z
dutton goldfield|y 21
duval leroy|5u 85
eagles nest|cl bm eb
early mountain|x
ebenauer ebner|bl bq
eberbach kloster|50
edgebaston|7k
edward mount|a8 ce 6q a0 35
edwards felipe luis|de 8c ay 4x
egon muller|8u 6q cn e7
ehlers|2x
eisele volker|k
elena walch|6b
elizabeth spencer|8y
ellen glen|1y
ema santa|5n 6b
emiliana|5k 50 5b d7
emilio hidalgo|6q cn 3b
emina|7j bw
en rust vrede|b4 ch cl bm
enate|6q
enrique mendoza|bg
equipo navazos|35 3i d3 3v
ermelinda freitas|ai
ernst triebaumer|7o
errazuriz|50 5i d5 dc 9p 5b
erwin sabathi|7n 6n
escoces volante|cq a8 dn
escorihuela gascon|18
esk valley|a0
espanolas franco|1d 50
esporao|ai ah 7 bz ad an
estephe marquis saint|6k
estoublon|6j
etchart|67
etko|5r
etude|14
evans tate|3s 41 3y
exton park|dc d8
extra mm|6w
exupery malescot saint|u
f pichler x|21 79 cn
fairview|6q 5t
falernia|dw
falorca quinta|6q ai aj
falua|56
familia schroeder|cl 7q l cd 8b du
farina|7j 93
farm preston|1g z
farms langtry|16
farnese|8y cr
farrell gary|eh
faurie petit soutard|6i 8w
faustino|bl
fayau|cs
fayolle fille|cl
feitoria lavradores|bv
felix solis|6w au
ferd max richter|8u
ferrand naudin|9a
ferrari|2i 85 aw 8w
ferreira|8w ad
ferret j|50
ferriere|7v 85
fesles|8w
fessy henry|d5
fetzer|2l
feudi marzano san|1u 5t 8w
fidelitas|1d
figeac pin tour|1a
fillaboa|19
fin mundo|15 18 19
fines roches|cz
fiumicicoli|dl
fiuza|ai aj
flat rock|50 57
fleury vidal|6g 8u
flipflop|n
florent merode prince|cn e7
florets|21
florio|6 8w 62
folonari|9i
foncalieu|2d 8m
fondreche|6n
fonne meyer|1t
fonseca jose maria|aj 50 an af 6v ai
fontana|9z 7c
fontanafredda|dw 8w
fontcreuse|68
fontis|67
fontodi|1z dz
foppiano|50
forges|c1 d4
fourcas loubaney|e6
fournier o|cl
fourny veuve|p
framingham|35 c8
francois villard|50
francs|cl cm 9l
frank|1u
franz keller|3v
franzia|2z 1p 24 a
fraser gallop|3u
fratelli|3z
fratelli tedeschi|96 97 78
freixenet|b8 ab 7u 54
french rabbit|1d
frentana|cu
frescobaldi|8y ar
fritsch|e2
fritz haag|8h ed
fritz wassmer|cq 6t 7l
frogs leap|g
furst metternich|6w 70
furst rudolf|6u 1o as 9v
fuzion|e6 e8
gagnard jean noel|21 2w cn bx e7
gaia|a0 e5
galet papes|y 7g
galil mountain|6y
gallura|21 8w aw
galoupet|du
gancedo|6q e6
gandia vicente|53
gangloff|21 7n
ganuza remirez|6q
garces silva|1d
garcia silvano|cs
garde roland|2w 9v
gardette moulin|6q 8h 8q
gardies|8w
gardine|6q dn
garnier|al
garzon|50
gassier michel|1u bp dn
gate quails|50 4z 59
gaubert vieux|cn
gauda terras|7j al ax
gayda|c7 cz
gazin mondesir|1d
geantet pansiot|31 6q 97
geisse|eb
gendres tour|8h dn 6l 8m 7n
georges gibourg mugneret|21 e7
georges lignier|21 dt bx
germanier jean rene|81 88 7z
gernot heike heinrich und|7h 70 6q bp
gerovassiliou|77 e5
gesellmann|6q
gialdi|bp bw
giant steps|3c
giesen|ay
gil juan|1d a0 bw
gilette|21
gilles jayer|83
gillot kuhling|6n
ginestet|85
girard jacques jean|dv c0 b2
giraud henri|7z
giraud latour|dz
girolate|8e
gironville|bl
gitana hidalgo|9d 21 2m d6
giusto rentennano san|8y
glatzer|2d bt
gleon haut|8m
gnarly head|26 1d 34
gobelsburg schloss|32
godelia|5z
goldener oktober|54
goliath rex|7 s 2u
gorka izagirre|21 dd 6b
gorman|y
grace|85 ax 36
graf neipperg|6z 5x
graffigna|1e
grahams|4o
gramona|dw bd cr
grand granins poujeaux|67
grand noir|1b 5r 8f
grand ormeau|3m
grand verdus|31
grandis|c4 d6 cv
grangehurst|bm b1
grasshopper rock|4c
gratien meyer|dv
gravas|ba
graviere tirecul|21 da 8q dm
greenstone|do
grelot haut|dt 58
greniere|a0 5w
gretzky wayne|50
grgich hills|50
grifo|bb
gris|4n
grivot jean|50 cn 85
groote post|bz cd
gros moulin|7p
gross|4k
grove sequoia|50 ay aw
grover zampa|7q
grunhaus maximin|6q 6o 78
gue jean|at
guelbenzu|9y
guerrieri rizzardi|6q bz
gueules or|db
guilhem puy|ck
guiraud haut|2x 50
gusbourne|aw ax
gut hermannsberg|6t 78 cp
h johner karl|6z
haart reinhold|50
hahn|16
hallett saint|52 39
halos jupiter|54
hambledon|cn
hamilton hugh|dg 84 8a
handley|y 21 1a
hands two|49
hardie norman|cf
hardys|dq 43 ci 48 3r d5
harris quarles|53
harrow hope|dv
hartenberg|cn
hattingley valley|cn
hatzidakis|1d
hauner|8y 96 93
haut maurac|2d 58
haut mazeris|1g
haynes|2f
head toasted|2z
heath hush|d8
heggies|3w
heidi schrock|e2
heimann|50
heitz|1u ao
helena santa|7u
helm|4a 35
henkell|19
henri maire|4w
henriques henriques|4c d6 50 40 3h 35
henry pelham|51
herdade malhadinha nova|ca ad cl dz
hermann j wiemer|x
herminia|7
heron hill|2c
hess|20
heymann lowenstein|6q 78 35 7o
hiedler|6q 50
hill mission|50
hill scotchmans|39
hill trinity|9z
hillinger leo|1d 8l
hirsch|21 3h
hispano suizas|6q 4v
hobbs paul|1c
hochriegl|e6
hof saint urbans|8y 7 1c
hogue|1q
holdvolgy|6b 6j
home sutter|s a 4x
hopler|24
horiot olivier|3k 61
horrocks mount|3j
horse iron|f 3
horse wild|2z
horton|1d
hortus|6l 7o 6e
hospital|e4
hostens picant|5y
houghton|37 3s 3m
hourbanon|da cn
howard park|4b 41 3n
hubert lamy|dk
huberts saint|3c 3x 3t
hugel|cr dl 8w 6s
humbert williams|cc c1 8w
idda|9g
ilsley|11
inman|c5
inniskillin|5e
inurrieta|7n
ironstone|7h
isla negra|ci cx cy
isole olena|96 8m ay
j|2l
j lohr|2z 1s 1u 2l 1v
j moreau|8m
jackson kendall|1d 50 54
jackson triggs|59 2j 54 5g
jacques|e6 8c 6c
jacques selosse|e7 22 4e 50 dk 85
jacques tissot|6a
jacqueson|89 1o
jadot louis|6c 2l 6q 81 9s ad
jaffelin|95
jakob kuhn peter|6q
james tobin|2n
jaume serra|1c
javillier patrick|6q 50 dt
jean leon|1z b7 6q bd ay aw
jean marc millot|7x b6 dk bx
jean saint|5b
jean stodden|6q e6 7n as
jemms michelas saint|bt
jewell joseph|54 21 13
jimenez landi|dn 7b
joanis val|6h
joao portugal ramos|e6 ai bl ad
johannisberg schloss|8u 6q
jorge ordonez|4d 9t
joseph perrier|21 2w bz
josh|2q 1p
josmeyer|85 61 ap
julia kemper|ak ai
julia santa|9y
jullien mas|21 63 dk
jurtschitsch|4j
k5|50 ca 56
kabaj|72 3e
kabola|6b
kaesler|1u
kaiken|18 5l dp
kairanga te|4a a0
kalfu|cl 5i
kalleske|3c
kaltern kellerei|7a
kanonkop|81 88
karthauserhof|21 6n
katarina korta|6q 78
kathryn kennedy|ao
kayra|7e
kefraya|8g
keith tulloch|35
kenwood|2z 2 24
kenzo|b6 9f
kesselstatt reichsgraf|80 6q dc 79 61 6z
kettmeir|4r
kikelet|61
killeen stanton|4c 3w 2r t 35 3h
kir yianni|73 77
kiralyudvar|2k g 7h
kirkland signature|cy 50
kleine zalze|c7 cl de cv bm b1
knipser|6o 6q 78
knoll|bs
kollwentz|e6 6q e7
koyle|50 5l
kozlovic|g eb d6 cm
kracher|ee
krans|bm 80 b1
kranz|6q
kreydenweiss marc|6q
krohn wiese|6q ae
krover nacktarsch|cs
krsma|8
krutzler|52
ksara|8g 7q 9l
ktima pavlidis|75 77 6q
kumala|di ek
kunstler|7k e6
kunstler weiser|78
kwv|cd ek
kyperounda|dt cm bk
labegorce|1u o z
lackner tinnacher|4i p
lacuesta martinez|bf
lafaurie peyraguey|4g
lafon|c8
lafond|2n
lagrezette|cn
lagunilla|4x
lake yabby|35
lalaudey|y
lamoreaux landing|cq cm
lamothe|87
lamothe vincent|4s db
landing oxford|dq
landron|61
lane limerick|h 2 4o
lane whitehall|3
langetwins|1d
langlois|7s e7
laniote|21
lanson|bd
larmande|4m e7
later ranch see ya|50 59
latour louis|6q cn 7x bl
layer marine|2d
leaf oak|c 20
leaf turning|dq
leasingham|3c
leconfield|46 3l
legaris|9y a0
lehmann peter|44 cl 8c
leitz|1r dw
lenz moser|6w
lestrille|4w
lestruelle|6m
leth|4l
leyda|4x dw 89 co 5k
liberty school|2v
lieser schloss|bx e b6
lima santos|65
linden|1d
liquiere|7y
lisennes|67
lismore|dt b1 bm cm
litmus|ca
livingston|1m
llanos|bh
lodali|cw
longue toque|bj
louis perdrier|a2
louis sipp|1d
louis tete|dw
loups taille|a6
lousteauneuf|50 7b
loveren|1z
luc massy|bn
luckert zehnthof|9e
lustau|4c 2s 1c dw dt 8q
lynch michel|50 5b 8f
lynmar|3
lyrarakis|4t
macari|2m 2p
macmurray|8k
macquin pavie|50
macul quebrada|1d
madrone smith|1d
maestro sierra|bo
magneau|7
magnien michel|3h
magnon maxime|6f 45
maillet thibeaud|e7
main ridge|42 3u 35
maipo|4x
malamatina|1r
malen ruca|1d
malesan|9p
malibran|4
mancedre|52
manent viu|7 6b e6 6j 7l 5i
manincor|ed
manzoni rocche|6q
maquis|b6
maranones|2p
mardon|67
margherita santa|cz
maria quinta vale|50 6o 9k
maria villa|50 a5 84
marie sainte|8t
marin|51
marisco|a1
markowitsch|bq bs
markus molitor|81 e2 90 88 8u
marques riscal|9l
marrenon|50
martinborough|89 a0 3c
martinelli|ax
martini|15 8c dq ej ay 9l
martino|8d
martinon|97 9k
mas perie|6f cj 61
masi|8g
massaya|2z cz dc
masson paul|1x dq
matarromera|bf
matetic|6b 5m
matias riccitelli|6b 2x dt cr 33
matilde villa|4r
matthiasson|21
matua|az
maucaillou|67
mazails|4y
mazet roche|1h 6k e0 8f
mcguigan|ay ef 39 38 86
mcpherson|1d 2c
mcwilliams|38 5b
meinert|dw cr
melini|8w
mer rouquette sur|bu
mercer|1j
mercian|dp 1d
mercier|d5
mercues|1f
meridian|6
merlin|81 88
merotto|8y 8w 93
merryvale|w 51
mesa zaca|1g 2z
meyer|58
meyer nakel|6u
meyre|1a
mezzacorona|3f b3 9k cm
michel torino|50
michelin saumaize|21 du dw 4c
michelle sainte|2a m 2s 8 f 1u 1d 6b s 1l 24
middle sister|2z 26 1c 5b
migration|2z 50 5b
miguel torres|5m cr 5k ay
milliere|6n
millton|1u 54 50 4c
minor sean|1d
miolo|8b
mionetto|9q 24 b8
mip nk|50
mira uva|bm b1
mirambeau tour|e6 21
moillard|ab
monardiere|cn
mondavi oaks robert twin|9y
mondavi private robert selection|2z 2q 1m 9y
mont or|6b
monte ravasqueira|ai
monteillet|d7
montelena|6q dm
montes|5d e8 e6 ay
monteviejo|e6 dz ac
montgras|9y ab by ax 5h
monticello|1u
montignac pierre|1c 60
montvac|4u
moon valley|o
morande|4x
mordoree|6e
morey thomas|6q dk 6n
moric|cz 78
morris|3x co 47 3s 3k
motte|bm
motu te|a6
mouline|85
mount pleasant|4a 37 6b
mucyn|21 6b
muga|ag
muller|e8 ee
mumm|34
mumm napa|1d
mure rene|6e
murfatlar|2z 28
murganheira|ag ad
muriel|aw
murua|6q
myrat|85
napa pina valley|19
naum veiga|8n
nederburg|9p 3a 3f
neethlingshof|6q cc 8w
nepenthe|49 37 3s
nicolas saint|81 88 78
niepoort|cl ai ds 7f
nieto senetiner|aa
nieva vinedos|31
nitida|dc
nittnaus|35
nobilo|o
noble|6m
norton|28 7s e6 8n
nyetimber|d6 dh 8d 4a d5 d4
oceans two|8f
ochoa|bz 8m 7j 6q 5x 8k
odfjell|aw ax
offley|ej 50
ogereau|6q 35 bn
ogier|1k 85 e4
ogier stephane|93
okonomierat rebholz|6q 4a 7h 40 78
okros|b9 3e
oliveiras|1k 4w
oliver|14 1x
opitz willi|dt
orgo|x
osborne|6r 6w bd
ostal|e6 8n
ostler|a0
otazu|7j
othegraven|8w
otok zlatan|2o 3e
oupia|8h 7k
owen roe|7
pacheca quinta|ai am
pagos rey|7l bh ba 3b
paixar|5v
pajzos|8q ed 4i
palacio|dm
palmer|1g 24 c bd
palmina|1d
pannell sc|4e
paolo terredora|2 96 4r
papapietro perry|3
pasaeli|7e
pascual toso|1l
pascuas perez|7l
paternel|68
paternina|21 9u 1n
patricius|dw
patris|2l cd 6o
pauillac rose|9o
pavillon|5 4q
pe tire|8w
pedro san|5b 9y 5k 5i
pedroncelli|y
pegau|9 bp
peique|c4 cz
pellegrino|8y ar
peller|50
penfolds|37 39 ay dn 3z 1v
perdices|7
petaluma|8n
peter vella|26
peters pierre|i z k
petit poujeaux ruat|2d 7n
peyrade|e6
peyrou|dd
pfaffenheim|50
pfaffl|8q d3
pfeffingen|21
pfeiffer|3e 35
pheasants tears|72 b9 3
philippe ravier sylvain|2e 67
phillip port|49 3d
piada|7z
piattelli|8
piccini|1c 9c
piedra toro|5j
pieropan|8y 99
pierro|3n
pilastri saladini|8w
pin tour|cn 67
pin vieux|50 57
pine ridge|30
pinto ramos|aj
piqueras|6p
pisano|c1
pittacum|al ca 7j ac aw
pizzini|35 32
plageoles|7b 6f
plaimont|e6 e3 dz
plain point|a4
plaisance|6q 63
plantagenet|3f
pocas|50
pockl|4j 4g
pointe sparkling|l
polz|6q
pommery|8x d5 ek
ponce|9 z 29
pongracz|bm dj
pourcieux|2h
prats symington|50
provam|aj ae am
provins|bl
prum studert|2z 6n
pulenta|18 cm 4x
punset|cp
purcari|54 cn
puygueraud|50 d4
pyramid summerhill|5b
pyros|8j e4
quinta romaneira|21 ec ef
quixote|1z
radikon|91
raimat|e
rame|k
ramonet|1u 1c dk
rancho zabaco|50 5b
rapet|3q
ravenswood|1g 25 e
ray scavi|8w ax
raymond|dt 9v
real sitio ventosilla|50
recanati|9
rectorie|63
relvas|ca
reveilo|ct
revelette|1z 8w 9q
reverdi|4p
reyes teofilo|15 19 93
reyneke|cl aw
ribeauville|ce dc
riccadonna|a0
richeaume|ec
ridge|1x
ridge tamar|39
ridgeview|as
riglos|cv ds
riojanas|1d
rita santa|1c 50 6b
riunite|1c 28 9
robert saint|6i c4
robert weil|6q ch 50
robert young|2f
roberto voerzio|8e
robertson|1d 50 54
robin vieux|21 d4
robles|7d
rocaliere|2n ds
rochemorin|6q e6 cv c1 8w 8c
rodriguez telmo|e6 3v dz e8 3k
roger sabon|8u
romate sanchez|cl 3e 6x 3k d3
rondel|2t
rosemount|ay 5b 45
rotari|8y
rotkappchen|6w
rouillac|aq
roulot|50
royal tokaji|cn cq 81 3e cl c1
ruinart|8z
rustenberg|du 49
rutini|88 9n
saarstein schloss|1d
saint supery|2z 50 5g
saint thomas|9l
saintsbury|1i
salceda|dw 5t
salettes|2n
salomon undhof|3k
saltram|39
salwey|6u 50 d4 7l
samuel tinon|21 3e
san valero|cs
sancta terra|a7
sandalford|41 4b
sandeman|a ej 3f ai b1 ad
sandi villa|85
santo|e5
saparale|69
sartori|4r
sartre|67
sassodisole|50
sauska|9t
sawtooth|1d
sbragia|2d 1n
scarpa|t
scheiblhofer|br bw
scheid|c1 cf
schiefer uwe|4j
schild|42 3u 50
schloss vaux|6u 7n 6t
schlumberger|7c
schnaitmann|7l
schrader|50
schuchmann|ap cn
scotto|1g 31 cl
sebastiani|2z
secretes terres vignerons|dw
seguin|6s
selyem williams|1g
seppelt|39 3x 48 4c 3h
sequillo|bm
seresin|dw a8 bd
sergue|ap
shingleback|a0
silva|ac aa 5l
silverado|2i
snoqualmie|2z
soave|4r
sogrape|54 1r c1 5b cr ai
solar viejo|ab bh 5o ac b8
soleil|1u bl
sommariva|5 k
sorbee vouette|9a e7
souch|62
soucherie|cn
soufrandiere|4c 3h 3p
souverain|3
speri|99
spier|4v
spring|5d 5e 5a 53
squerryes|cp
steenberg|bm b1
steininger|1e 4l 8t
stina|54 78 51
stoller|50
strasser|21
stratus|5d 50 57
sula|8f dt 3z
suvla|7e
symington|c4 dc 8n
szepsy|3e 8w
tabali|6j 4x 5i
tail yellow|dq 4b d5 cy
taittinger|cq 5u 6c
taken|1p
talty|2y
tarapaca|dw 9y 6b
tariquet|4p
tarsus|bb bf
tawse|50 57 8e
taylors|3f ai
tbilvino|2b
teho|18 33 ax
tement|75 4f bs
terra valentine|1e
testalonga|cu 72
testarossa|y
thenard|50 9e
thibert|ca 6e
thieuley|50 7n 6x e4
thummerer|4o
thymiopoulos|39 8w 6b
tikves|1u ap
tisdale|s 26
tommasi|50
torello|d2
torremilanos|b9
torres|9w d5 dc 8c ay
tourtes|86
toutigeac|7
tradicion|40
trapiche|2a 49
trefethen|2j
trerose|7m
treytins|ce
trico|21 b9
trimbach|dw a8 6c
trius|dw 54 50
trivento|50 9p
trumpeter|aa 1s 9n
tsantali|5a
tunella|93
tuquet|df
turcaud|8m
tyrrells|ay dl 3x 3k d5 6b
uby|9m 68
umathum|cz bl ca
undurraga|52 9y 50 5g 5l 5i
valandraud|b6 6q 50
valdamor|co
valdesil|6q 89 3h
valdivieso|c2 5l 5i
valduga|bf
valette|d0 3v 45
vallemayor|dp
valoux|67
valserrano|4q
varner|dt
varoilles|e7 cn
varvaglione|6q a8 3n
venoge|b6 6q 8x
ventisquero|dc 5i 9y 5d dm 4x
venus|7
veramonte|6q 5o
vergelegen|cl cs cr
verus|6q 78 2d c5
vetus|6u 6q cr
vidal|3l
vidigal|ai
villagrande|32 i o
villeneuve|2d 61 3h 63
vinatigo|58
vinci|8
vineland|50 5f 54
vinkara|3e
vistalba|cc
vizcarra|2d
vlassides|e5 bk
volver|1d
volxem|bs 6b 6t 6z 6o 35
voyager|3h 3p
vriesenhof|6q 5t
vylyan|4o
wachter wiesler|6u
warwick|c4 bm cr
waterford|bz 8m b1
wegeler|6q 6n
weinert|2d o
winning|50 6o 35
wirra wirra|8d 39
wittmann|6b 6o
wolffer|l
woodlands|35
wyfold|2b
wyndham|dx
yalumba|7
yarden|17
yealands|2d 9 a2
ysios|1j
zaccagnini|2p
zambartas|bk
zd|22
zenato|3d 90
zerbina|93
zevenwacht|cq
zilliken|7o
zinck|2m
zonin|8f 2z 7s 9p
zonnebloem|7q
zorah|cr
zull|8n
`.trim().split('\n').map((l) => l.split('|')));
