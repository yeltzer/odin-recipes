// Which other shops carry the producers whose wines the usual shops often lack. Made by comparing the
// shops' public catalogues with the wine database, so each shop is asked only about producers it is
// known to stock; shopprices.js loads this when a wine still has no price. Every shop was checked to
// answer a web page and to charge about what others do for wines both have.
/** Shops by country ('' is the US): { place: { host: name } }. CARRIED counts through them in this order. */
export const CARRIERS = {
  '': {
    'arthurcantina.com': 'Arthur Cantina Wine & Liquor', 'artisan.wine': 'Artisan W&S', 'www.benchmarkwineandspirits.com': 'Benchmark Wine and Spirits',
    'www.bleuprovencefinewines.com': 'Bleu Provence Fine Wines', 'bottleshopandtastingroom.com': 'Bottle Shop & Tasting Room', 'bottlesfinewine.com': 'Bottles Fine Wine',
    'www.broadwayspirits.com': 'Broadway Spirits', 'www.buymyliquor.com': 'BuyMyLiquor', 'canals-liquors-pennsauken.myshopify.com': 'Canal’s Liquors Pennsauken',
    'casewinelife.com': 'Case Wine Life', 'chililiquor.com': 'Chili Discount Liquor', 'chipsliquor.com': 'Chips Liquor', 'claritywineshop.com': 'Clarity Wine',
    'communitywineandspirits.com': 'Community Wine and Spirits', 'powerhouse.coolvines.com': 'CoolVines Powerhouse', 'corktreewineandliquors.com': 'Corktree',
    'countrysips.com': 'Country Sips', 'crestviewliquors.com': 'Crestview Liquors', 'dewinespot.co': 'De Wine Spot', 'districtchampagne.com': 'District Champagne',
    'www.donsliquorsandwine.com': 'Don’s Liquors & Wine', 'elcerritoliquor.com': 'El Cerrito Liquor', 'englewoodwinemerchants.com': 'Englewood Wine Merchants',
    'www.envoyerfinewines.com': 'Envoyer Imports', 'flightwineshop.com': 'Flight Wine Shop', 'goldmedalwineclub.com': 'Gold Medal Wine Club', 'grainvine.com': 'Grain & Vine',
    'grwwine.com': 'GRW Wine Collection', 'www.hstliquors.com': 'H St Liquors', 'www.holidayhouseliquor.com': 'Holiday House Liquor', 'jensensliquors.com': 'Jensens Liquors',
    'kakaakowine.com': 'Kakaako Wine', 'winewarehousestore.com': 'Kosher Wine Warehouse', 'labarricavinoteca.com': 'La Barrica Vinoteca', 'www.somoslalicorera.com': 'La Licorera',
    'lastbottlewines.com': 'Last Bottle Wines', 'liquorbardelivery.com': 'Liquor Bar Delivery', 'www.liquorcave.com': 'Liquor Cave', 'liquorverse.com': 'LiquorVerse',
    'ludwigsfinewine.com': 'Ludwig Fine Wine', 'malibuliquorandwine.com': 'Malibu Liquor & Wine', 'mmwineliquor.com': 'MM Wine & Liquor', 'www.nestorliquor.com': 'Nestor Liquor',
    'panamericanwines.com': 'Pan American Wines & Spirits', 'shop.parkplazaliquor.com': 'Park Plaza Liquor and Deli', 'pbexpressliquor.com': 'PB Express', 'pjwine.com': 'PJ Wine',
    'preetliquor.com': 'Preet’s Liquors', 'primalwine.com': 'Primal Wine', 'primoliquors.com': 'Primo Liquors', 'rancholiquoronline.com': 'Rancho Liquor Online',
    'mdpliquorfl.com': 'Rare Pour by MDP Liquor', 'www.rayswine.com': 'Ray’s Wine & Spirits', 'redneckwinecompany.com': 'Redneck Wine Company', 'sommselect.com': 'SommSelect',
    'www.subwine.com': 'Subwine', 'sml-uncorked.com': 'Supermarket Liquors', 'www.tenleymarketliquor.com': 'Tenley Market Liquor', 'www.theboozeoutlet.com': 'The Booze Outlet',
    'www.thebottlehousesd.com': 'The Bottle House', 'theepicureantrader.com': 'The Epicurean Trader', 'thewineconcierge.co': 'The Wine Concierge',
    'thewinefeed.com': 'The Wine Feed', 'theliquorstore.com': 'theliquorstore.com', 'tiburonwines.com': 'Tiburon Wine Library', 'tonyswineonline.com': 'Tony’s Wine',
    'unionsquarewines.shop': 'Union Square Wines', 'unwindbottleshop.com': 'Unwind Bottle Shop', 'valentineliquors.com': 'Valentine Liquors',
    'vinecellarreserve.com': 'Vine & Cellar Reserve', 'vinosite.com': 'Vino Fine Wine & Spirits', 'www.vintage38greendale.com': 'Vintage 38 Wine Merchant',
    'vintagemattituck.com': 'Vintage Mattituck', 'vintagewineandspirits.com': 'Vintage Wine & Spirits', 'vsliquor.com': 'vsliquor.com', 'checkout.wallywine.com': 'Wally’s',
    'wheatleywineandspirits.com': 'Wheatley Wine & Spirits', 'winebarrel.com': 'Wine barrel Plus', 'wineconsigners.com': 'Wine Consigners',
    'www.winedispensary.com': 'Wine Dispensary', 'winepalacemi.com': 'Wine Palace', 'winedrop.co.kr': 'Winedrop', 'winekey.com': 'WineKey',
    'winesfromitaly.com': 'Wines From Italy', 'woodstockwineandliquor.com': 'Woodstock Wine & Liquor',
  },
  Argentina: {
    'tienda.aldosvinoteca.com': 'Aldos Vinoteca',
  },
  Australia: {
    'acellars.com.au': 'Annandale Cellars', 'artisanwine.com.au': 'Artisan Wines', 'www.bathirstliquor.com.au': 'Bathirst Liquor', 'www.boozeit.com.au': 'boozeit.com.au',
    'bottle-stop.com.au': 'Bottle Stop', 'www.bravenewworld.wine': 'BraveNewWorld.Wine', 'canterburywines.au': 'Canterbury Wines',
    'caravanwinesandspirits.com.au': 'Caravan Wines & Spirits', 'cardwellcellars.com': 'Cardwell Cellars', 'carwyncellars.com.au': 'Carwyn Cellars',
    'cbdcellars.sydney': 'CBD Cellars', 'www.divino.com.au': 'divino.com.au', 'eastendcellars.com.au': 'East End Cellars', 'edcellars.com.au': 'Edinburgh Cellars',
    'fivewaycellars.com.au': 'Five Way Cellars', 'goodwoodcellars.com.au': 'Goodwood Cellars', 'www.grandcruwineshop.com.au': 'Grand Cru Wineshop & Cellar',
    'grevilleawines.com.au': 'Grevillea Wines', 'haoyuefinewine.com.au': 'HaoYue Fine Wine', 'www.internationalfinewines.com.au': 'International Fine Wines',
    'liquorcentre.com.au': 'Liquor Centre', 'liquorshed.com.au': 'Liquor Shed', 'mvliquor.com.au': 'Malvern Valley Liquor', 'maneliquor.com.au': 'Mane Specialist Bottleshop',
    'mrwines.com': 'mrwines.com', 'www.paulsliquor.com.au': 'Paul’s Liquor', 'rathdownecellars.com.au': 'Rathdowne Cellars', 'www.rayjordanwine.com.au': 'Ray Jordan Wine',
    'www.sessionsliquorstores.com.au': 'Sessions At Arden', 'spiritstreet.com.au': 'Spirit Street', 'www.templestowecellars.com.au': 'Templestowe Cellars',
    'wine.thestunnedmullet.com.au': 'The Stunned Mullet Wine', 'www.tasmanianwinecentre.com.au': 'The Tasmanian Wine Centre', 'thewhiskyhub.com.au': 'The Whisky Hub',
    'www.whiskywinesake.com.au': 'Whisky Wine Sake', 'wineanimal.com.au': 'Wine Animal', 'www.winecow.com.au': 'Wine Cow', 'winemore.com.au': 'Wine More Cellars',
    'theworldofwine.com.au': 'World Of Wine Store',
  },
  Austria: {
    'vinoboutique.at': 'Vinoboutique', 'vinovistara.com': 'VinoVistara', 'weinstein-finewine.com': 'Weinstein Finewine', 'wine-intelligence.com': 'Wine-Intelligence',
  },
  Belgium: {
    'www.cavesdefrance.be': 'Caves de France', 'www.lambrechtwijnen.be': 'Lambrecht Wijnen', 'spiritswijnen.be': 'Spirits-Wijnen & Co', 'vineur.be': 'Vineur',
    'vitisvin.be': 'Vitis Vin', 'wijnenjacobs.be': 'Wijnen Jacobs', 'wijnenlecompte.be': 'Wijnen Le Compte',
  },
  Brazil: {
    'www.viavini.com.br': 'Via Vini',
  },
  Canada: {
    '1933liquorco.com': '1933 Liquor Co', 'www.bswliquor.com': 'BSW Liquor', 'kenastonwine.com': 'Kenaston Wine Market', 'marketwines.ca': 'Market Wines',
    'mywinecanada.com': 'My Wine Canada', 'www.npwines.com': 'Nicholas Pearce Wines', 'okanagancellars.com': 'Okanagan Estate Wine Cellars',
    'www.parksideliquor.ca': 'Parkside Liquor Beer & Wine', 'spliquor.ca': 'South Park Liquor', 'www.thelivingvine.ca': 'The Living Vine',
    'www.thewinehousewinnipeg.com': 'The Winehouse', 'vinestyles.ca': 'Vine Styles', 'willowparkwines-sk.com': 'willowparkwines-sk.com',
  },
  Chile: {
    'elmundodelvino.cl': 'El Mundo del Vino', 'ewine.cl': 'Ewine.cl', 'tastewine.cl': 'Tastewine', 'thewinery.cl': 'The Winery', 'vinopolis.cl': 'Vinopolis',
    'www.vinospremiumconcon.cl': 'Vinos Premium Concón',
  },
  Colombia: {
    'cava.com.co': 'Cava Wine Bar', 'www.vinissimo.com.co': 'Vinissimo',
  },
  Cyprus: {
    'dynamiccellars.com': 'Dynamic Cellars', 'expresscava.com': 'ExpressCava',
  },
  Denmark: {
    'coolwines.dk': 'Coolwines.dk', 'lundvine.dk': 'Lund Vine', 'vinea.dk': 'Vinea', 'vinobleodense.dk': 'Vinoble Odense', 'whiskyogvin.dk': 'whiskyogvin.dk',
    'winesomm.dk': 'WineSomm',
  },
  Estonia: {
    'winecraft.ee': 'Wine Craft',
  },
  France: {
    'leshop.boutiquevini.com': 'Boutique Vini', 'cave-st-lubin.com': 'Cave saint lubin', 'jusdelavigne.fr': 'JusdelaVigne',
    'www.laboutiquedesvinsetdessaveurs.fr': 'La Boutique des Vins', 'lacrypteduvin.fr': 'La Crypte du Vin', 'vinotheque-troyes.com': 'La Vinothèque de Troyes',
    'www.lebaroudeurduvin.com': 'Le Baroudeur du Vin', 'lecaveaudespepites.com': 'Le caveau des pépites', 'www.lescoqsduvin.fr': 'Les Coqs du Vin',
    'www.mareehaute.vin': 'Marée Haute', 'spirit-wine-select.com': 'Spirit & Wine', 'vin8.fr': 'VIN8', 'vinodelice.com': 'Vinodelice', 'wine-centre.com': 'Wine Centre',
    'www.winenot-morzine.com': 'Winenot Morzine', 'winess.com': 'Winess',
  },
  Germany: {
    'shop.123weine.de': '123Weine', 'aixvinum.de': 'AixVinum', 'baumann-weine.de': 'Baumann', 'bottle-hero.de': 'Bottle Hero', 'die-weinbrueder.de': 'Die Weinbrüder',
    'www.dorner-wein.de': 'Dorner Weinlager', 'favino.de': 'favino.de', 'www.feinste-weine.de': 'feinste-weine.de', 'hauschildweine.de': 'Hauschildweine',
    'israelwein.de': 'israelwein.de', 'jm-weinshop.de': 'Jörg Müller Weinshop', 'leons-weinhaus.de': 'Leons Weinhaus', 'morenaturalwine.com': 'MORE Natural Wine',
    'www.mygreekwine.de': 'Mygreekwine', 'the-winehouse.de': 'The Winehouse', 'vineas.shop': 'Vineas.Shop', 'vinocentral.de': 'Vinocentral', 'vinothello.de': 'Vinothello',
    'vins.de': 'Vins Weinhandel', 'www.wasgau-weinshop.de': 'Wasgau Weinshop', 'www.wein-musketier.de': 'Wein-Musketier', 'weinatolien.de': 'Weinatolien',
    'weingaumen.com': 'weingaumen.com', 'www.weingood.de': 'Weingood', 'www.weinhandel-peral.de': 'Weinhandel Peral',
    'www.weinhandlung-nientiedt.de': 'Weinhandlung Peter Nientiedt', 'weinhaus-paus.de': 'Weinhaus Otto Paus', 'www.weinlager-barkhausen.de': 'Weinlager Barkhausen',
    'weinpalais.eu': 'Weinpalais', 'weinpunktonline.de': 'Weinpunkt', 'weinvertikale.de': 'Weinvertikale', 'wineandsenses.de': 'Wine & Senses',
  },
  Greece: {
    'www.wine.gr': 'Wine.Gr',
  },
  'Hong Kong': {
    'costawinehk.com': 'Costa Wine', 'decowines.hk': 'DECO Wines', 'etcwineshops.com': 'Etc Wine Shops', 'www.frenchwinedirect.com.hk': 'French Wine Direct',
    'grapengrain.com': 'Grape n Grain', 'www.jebsenwinesandspirits.com': 'jebsenwinesandspirits.com', 'www.jointekfinewines.com.hk': 'Jointek Fine Wines',
    'www.mywineman.com': 'My Wine Man', 'www.omycellar.com': 'OMY Cellar', 'onecellarhongkong.com': 'One Cellar Hong Kong', 'openbottle.com.hk': 'Open Bottle',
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
    'criadowines.ie': 'Criado Wines', 'finewines.ie': 'Fine Wines', 'martinsofflicence.ie': 'Martins Off Licence', 'www.obrienswine.ie': 'O’Briens Wine',
    'spiritlytrade.ie': 'Spiritly Trade IE', 'thegrapevinedublin.ie': 'The Grapevine', 'wicklowwineco.ie': 'The Wicklow Wine Co', 'thewinebuff.com': 'The Wine Buff',
    'www.webwines.ie': 'WebWines IE', 'winesdirect.ie': 'Wines Direct Ireland',
  },
  Italy: {
    'bottleofitaly.com': 'Bottle of Italy', 'www.cartadeivinicdv.com': 'Carta dei Vini', 'clickwine.it': 'Clickwine', 'enotecasolaria.com': 'Enoteca Solaria',
    'winelivingitalia.it': 'Enoteca Wine Living', 'enotecailvino.it': 'Enotecailvino', 'www.enotechepiave.it': 'Enoteche Piave', 'www.glassenoteca.it': 'GlassEnoteca',
    'italianwineselection.com': 'Italian Wine Selection', 'johnstonfinewines.com': 'Johnston Fine Wines', 'thegrapesjuice.com': 'The Grapes Juice',
    'www.vineriafavalli.it': 'Vineria Favalli', 'wineemore.com': 'Wine&More', 'winehundred.com': 'Winehundred',
  },
  Japan: {
    'bottleofjapan.com': 'Bottle Of Japan', 'cellardoorfinewine.jp': 'Cellar Door Aoyama', 'vinvino-wineshop.com': 'Vinvino', 'winenation.jp': 'winenation.jp',
  },
  Jersey: {
    'liberationwinebeerstore.je': 'Liberation Wine & Beer Store',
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
  Mexico: {
    'cavacharmat.com': 'Cava Charmat', 'elmaridaje.mx': 'El Maridaje Licorería', 'lasbarricas.mx': 'LasBarricas', 'uncorkmexico.com': 'Uncork Mexico',
    'vinoelvino.mx': 'Vino el Vino', 'vinoparatodos.mx': 'Vino Para Todos', 'vinosylicores.com': 'vinosylicores.com',
  },
  'New Zealand': {
    'beerandwine.co.nz': 'Beer and Wine Co', 'liquorlibrary.co.nz': 'Liquor Library', 'liquorstaronline.co.nz': 'Liquor Star Online',
    'normanbyfinewines.co.nz': 'Normanby Fine Wines', 'unitedcellars.co.nz': 'United Cellars NZ', 'winedirect.co.nz': 'winedirect.co.nz',
  },
  Nigeria: {
    'anytimeliquor.com': 'Anytime Liquor',
  },
  Peru: {
    'kahanlicores.pe': 'Kahan Licores', 'licoreriasunidas.pe': 'Licorerias Unidas', 'zingarowine.com': 'Zingaro Wine',
  },
  Portugal: {
    '1001vinhos.com': '1001 Vinhos', 'domvinho.com': 'Dom Vinho', 'portucalefinewines.com': 'Portucale Fine Wines', 'www.thewinecompany.eu': 'The Wine Company Portugal',
    'www.vinogrande.pt': 'Vinogrande', 'winestuff.pt': 'Wine & Stuff', 'yonwine.com': 'Yon Wine',
  },
  Singapore: {
    'boundbywine.com': 'BoundbyWine', 'grandcruwines.com': 'Grand Cru', 'iwine.sg': 'iWine.sg', 'www.enjoymowine.com': 'Mowine',
    'thevintageclub.sg': 'The Vintage Wine Club Singapore', 'vini-vino.com': 'Vini Vino', 'winecreek.sg': 'Wine Creek', 'www.wineswholesales.com.sg': 'Wines Wholesales',
    'www.winesnspirits.sg': 'Wines ’N’ Spirits',
  },
  'South Africa': {
    'www.drydockliquor.co.za': 'Dry Dock Liquor', 'mothercityliquor.co.za': 'Mothercity Liquor', 'vino.co.za': 'Vino', 'wineinthewarehouse.co.za': 'Wine In The Warehouse',
  },
  'South Korea': {
    'winezip.co.kr': 'winezip.co.kr',
  },
  Spain: {
    'bacoenoteca.es': 'Baco', 'www.cuvee3000.com': 'Cuvée 3000', 'vilavins.com': 'Vila Vins', 'www.vinetibo.es': 'VINETiBO', 'vinumenoteca.es': 'Vinum Enoteca',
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
    'winegod.co.uk': 'Bacchanalia', 'baythornewines.co.uk': 'Baythorne Wines', 'www.beckfordbottleshop.com': 'Beckford Bottle Shop',
    'cambridgewineampthill.com': 'Cambridge Wine Ampthill', 'carousewines.co.uk': 'Carouse Wines', 'chwinemerchants.co.uk': 'CH Wine Merchants',
    'www.charliesdrinksstore.co.uk': 'Charlie’s Drinks Store', 'corkofthenorth.co.uk': 'Cork of the North', 'www.darcywine.co.uk': 'D’Arcy Wines',
    'fadetoblackwine.com': 'Fade to Black Social', 'fairviewwines.co.uk': 'Fairview Wines', 'www.fletcherdrinks.co.uk': 'Fletcher Drinks', 'www.forestwines.com': 'Forest wines',
    'www.harrogatefinewinecompany.com': 'Harrogate Wines', 'haywines.co.uk': 'Hay Wines', 'homedeliverywine.com': 'Home Delivery Wine',
    'checkout.houseofdecant.com': 'House of Decant', 'shop.humblegrape.co.uk': 'Humble Grape', 'latitudewine.co.uk': 'Latitude Wine & Liquor Merchant',
    'www.londonendwines.com': 'London End Wines', 'www.mikeoldfieldwines.co.uk': 'M&M Personal Vintners', 'www.montywines.co.uk': 'Monty Wines',
    'www.oldchapelcellars.co.uk': 'Old Chapel Cellars', 'orchardwines.co.uk': 'Orchard Wines', 'rvdrinks.com': 'R&V Drinks',
    'www.thesalusburywinestore.com': 'Salusbury Winestore & Bar', 'shrinetothevine.co.uk': 'Shrine To The Vine', 'spywinesandspirits.co.uk': 'Spy Wines & Spirits',
    'talkingwines.co.uk': 'Talking Wines', 'www.tanners-wines.co.uk': 'Tanners Wines', 'www.thebottleclub.com': 'The Bottle Club', 'www.thebottleneck.co.uk': 'The Bottleneck',
    'www.thecellarhand.co.uk': 'The Cellarhand', 'www.theenglishwinecollection.co.uk': 'The English Wine Collection', 'www.therealwineco.co.uk': 'The Real Wine Co',
    'www.thewinebox.co.uk': 'The Wine Box', 'thewinerackni.co.uk': 'The Wine Rack', 'thewineroomschewmagna.com': 'The Wine Rooms Chew Magna', 'vinoshop.co.uk': 'The Wine Shop',
    'tilleys-wines.com': 'Tilley’s Wines', 'www.tivoliwines.co.uk': 'Tivoli Wines Cheltenham', 'vineandbine.co.uk': 'Vine & Bine', 'vinofandango.co.uk': 'Vino Fandango',
    'waudhandfordwines.com': 'Waud Handford Wines', 'whiskybrokersassociates.co.uk': 'Whisky Brokers Associates', 'wholebunchwines.co.uk': 'Whole Bunch Wines',
    'winedealdirect.co.uk': 'Wine Deal Direct', 'winenotitaly-shop.co.uk': 'Wine not Italy Store', 'www.wineraks.com': 'Wine Raks', 'www.wine-republic.co.uk': 'Wine Republic',
    'www.wineshop.co.uk': 'Wine Shop', 'www.wine-ta.co.uk': 'Wine Tasting Adventure', 'winecard.co.uk': 'Winecard', 'winepig.co.uk': 'WinePig', 'winespark.co.uk': 'WineSpark',
  },
  'the Netherlands': {
    'albertuswijnen.nl': 'Albertus Wijnen', 'nan-wijn.nl': 'Nan Wijn', 'www.nobelwijnen.nl': 'Nobel Wijnkoperij', 'oenopolis.vin': 'Oenopolis',
    'rootring-wijnen.nl': 'Rootring wijnen', 'totalgrandcru.com': 'Total Grand Cru', 'vendavini.nl': 'VendaVini', 'www.vinio.nl': 'vinio.nl',
    'wijnboodschap.nl': 'Wijn met een boodschap', 'www.wijn.com': 'wijn.com', 'www.arentzwijnen.nl': 'Wijnhandel M. Arentz', 'wijnvloot.nl': 'Wijnvloot',
  },
  'the Philippines': {
    'dplusbwines.com': 'D+B Wine Shop', 'wineclub.ph': 'The Wine Club', 'shop.winestory.com.ph': 'Wine Story', 'winesndrinks.com': 'Wines N Drinks',
  },
  'the UAE': {
    'royalspirit.ae': 'Royal Spirit',
  },
};
/** The producer's name, as houseKey in shopprices.js writes it → the shops' numbers, in base 36. One producer a line. */
export const CARRIED = new Map(`
13th street|3x
1820 tosti|25
1988 salvatore san|6v 6t 6y
29|1h 29
4 kilos vinicola|58
aa badenhorst|42
abadal|av
abbatucci comte|aw
abbazia anastasia santa|6v
accordini stefano|8a
acumen|10
adega eidos|8v
adega moncao|8r
adega pegoes|96 6l
adelsheim|5
agricole vallone|6v 75 5h
aine jaboulet paul|3u 56 4j 4o 6e 9n
air bel lagrave|1i
air bel perponcher|1q
alain brumont|1u 4r
alain chabanon|68
alary|53
albala toro|2x
albert bichot|3u
albert mann|1i
albert morot|3j 6t
alberto|6m
alejandro fernandez|56 1 al
alexandre bain|5f
alexandre filaine|6t
alexandrins|9r 78 66
all saints|6c
allendorf fritz|5b
alloro|2
allram|3r
almerita tasca|70
alorna quinta|7z 82
alpha|5h 3h au
alpha omega|2
alquier jean michel|4e
alta vista|6v 6t
altair|b0 3s
altanza|1q
altos torona|y q 6l
alvaro castro|9k
alvear|5r 43 b0 b1
alves sousa|9x 5x ax
am mayer pfarrplatz|5w
amayna|49
ambrogio folonari giovanni|76
amezola mora|av 5q
andes terrazas|7m 2d
andre mireille tissot|3u
andrea saint|3o
andresen h j|56 7z
angove|2h 7l
anhel clos|4q
annies lane|2k
ansgar clusserath|56 av ar
anthonij rupert|94 6n
anthony road|5 a
antinori|2i
antiyal|4t 49
antoine arena|3
antonin rodet|b3
antony saint|54 53
apogee|2e
appiano michele san|6v 6x 75 6z
aquitania|3u 7w 46 8h 66
ar lenoble|1i 3u 6u 9l
aragona ciacci piccolomini|5v
aragonesas|56
arbois fruitiere vinicole|7e
ardilley devise|6n
arenberg|3u 3a 56 8b 2v
arkenstone|1t
arnaldo caprai|ao 6t
arnaud ente|aw 3g
arnoux lachaux|r 29 aw
arques sieur|58
arras house|31
arthur metz|3c
artinger feiler|57
arzuaga navarro|56 1i 1a
astrolabe|7n 1z 1d 2k 2e
ata rangi|30
atamisque|4t 9q 3s 6o
atauta dominio|1q 1j 1d 1h 56
attila gere|ay
attis|81 5h
aubuisieres|1h 2 al
august kesseler|n 9x b1 aw
aupilhac|3 6p
aurelles|56 8t 51
australia chandon|37
auvenay|aw 4u
auvernier|8w 8z 90
avignonesi|71
avril juliette|1i 5e
awa te|2k
aydie|9e
azores|3f 7z
b baron|2d
bacalhoa|3u
bache bru|3
backsberg|1q 3m
badoux henri|d
bages haut monpelou|3u 8r 6l
baillet hudelot|an
baladoz tour|9h a7
balbo susana|62 ao 7n 3u 56
balnaves coonawarra|2p
balthasar ress|3f 2p
banfi|68
banrock station|2g 2v
banyan big|6h
barahonda|8w
barbadillo|56
barbeito|9f 9e ak
barberani|6z
barboursville|9
barnett|1q
baron lestac|61
baronne|3p 9p
barquero perez|7j
barrabaque|3u
barta|1i
barthod ghislaine|1i
barton guestier|7n
bas|5v
basin big|1j
battaglia fazi|ao 3d 2v
battenfeld spanier|1i
batterieberg immich|1k 3f 2p
bauduc|9n
bava|22
beaubois|6q
beaulieu|3u k
beauregard|1i 34 8j
beauregard clos|9b 99 56
beauregard ducasse|1z 1g 4x
beauvignac|aj
beck judith|3p
becker friedrich|4t
begadanet|5e
belair comte liger|2w
bella stella|9x 9h
bellavista|8a
belle garde|1b
belles graves|1q 5 51
bellet|3f
bellevue|3u 9g
bellevue rose|3c 50
berberana|67
berdugo martin|7w 3y
berger|5
beringer|t 73 6z
berlucchi guido|96 6t
beronia|6d
bersano|an
berthet bondet|9h 6t
bertrand gerard|b 5z 2e
bey tamber|1h 1d 1
beyerskloof|8s 56 8e az 7p 8g
biblia chora|5h 5g al 5i
big house|3u 41
bigi|1x
bilbainas|1i 69 8f 7r
bilbao ramon|3s
bird hand|am
bise pierre|1q 2e
black box|s 1b 1f
black swan|3u
black tower|ai 3u 9j 9n 41
blackstone|1e
blanc mas|k
blanques rives|3u
blass wolf|2g 8b 3b ai 2h 3e
bleasdale|6f
blue mountain|3u 3t 4g 44
bluebell|am
bocopa|5r
bocq petit|3u 3r 3l
boekenhoutskloof|6o
boillot henri|3g 2w
bois clos|28 t 6
boise grand|aq
bokisch|a7 9m
bollinger|68
bolney|a7 a5 an 9g
bolzano|d 6z
bon cadet|4y 9d
bonnet saint|6m
bonny doon|i
bonterra organic|5 g 3u
boplaas|56 8d
borie vitarele|8n
bornard philippe|9k
bornos palacio|7k
bortoli|2e 68 9u a0 3e
boschendal|8r 7b av 8e
bosque casas|1q a2
bota box|7 s g 25
bottega|6i 8e 93
bouchard|8b
bouchard finlayson|4t 8s 56 9l
bouchon j|4z
boudau|a1
boudignon thibaud|e
bougrier|6m
bouillot louis|38
bouland daniel|3u
bouley jean marc thomas|3f 39 92 2p
boundary breaks|a
bourdicotte|9b
bourgeois henri|68 3h 6m
bourillon dorleans|56
bouscaut|f
bousquet|5 3u 19 6l 5v 6j
bouvet ladubay|5v
boyd cantenac|f 89 8a
boyer martenot|1i
brancott|8b ap
branne|4m
bree|5m
bressades mas|7n 3m
bressia|x ad ac ak 6j
breuer georg|56 54 53
bride valley|am
brillant sohnlein|5m
brion pont|c
broc font|4i
brocard jean marc|1o 3d
broglia|6v
brondelle|3n
brookland valley|35 3e 32 2z 2k
brooks|q
brothers brown|8b 8c 2g 2k 2y 2z
brothers krupp|2
broustet|60
bruguiere mas|4n
brulesecaille|3u aj
brunet sebastien|av
bruno clavelier|1i
brutocao|1b 11 1k
brys|28
buhl reichsrat|1i b1 aw
buitenverwachting|av
bundschu gundlach|1d
burgaud jean marc|5
burgerspital|5s
burja|85 9k
burklin dr wolf|5h
burmester|5p 11
burrowing owl|3u 3w
byass gonzalez|7r 34 77
bystander innocent|3u 4t 2h
c j pask|7n
c j roux|2n 2i
ca frati|22
cabarrus pontoise|3l
cabriere haute|3u
cabriz quinta|av 7z
caceres marques|a
cachazo felix lorenzo|av
cacheux jacques|4t 62
cade dirler|1i
cadet mouton|65
cailbourdin|5
calo michele|75
calvet|6i b7
camel valley|9e 9u a7
camou|7j
campbell gould|94 9s
campbells|9x 7n 9u
campillo|83
campo viejo|7m a2 7b
camps juve|8i
canard duchene|1d
canas luis|56 8i
canet valette|9e
canneto|9l 8v 4n
cantegril|86
cap leon veyrin|3u
cap or|6r
capcanes celler|8r 7s 3v 5t ad 9m
cape mentelle|2o
capitain gagnerot|56
capmartin|9m
carano ferrari|1
carchelo|11
carlo rossi|s 25
carneros|2
carolina santa|7v u 48
carpene malvolti|5 56
carrascal chozas|8l
casale giglio|71 6u
castagnier|aw
castano|28 6l 7o
castelbuono|6u
castelmaure|63
castelnau|6t 5t
castera puy|3m
castillo perelada|9d
castle stone|0
castoro|11
catena zapata|2n 56 8b 6j 3f 2p
cauhape|58
caussan haut tour|1i 6q
cavalleri|73
cayrou|e
cazes|ao 56 4z
cebene|9x 4n
cecchi|1v 3u 8r
cecile tremblay|9x
cedarcreek|3u
celia|2n
celler encastell|ak
celler roure|56
cerons|1i
cesari|1r 2p 6t
cetto|7h
chambert marbuzet|aw
chamonix|9l
champet|5
changyu|8a
chanson|6e
chantelys|28
chapel down|a3 a5 3u a2 7b
chapel hill|1i
chapoutier m|9l 6p
charlopin parizot philippe|79
charmes|4g
charmoise|a7
chartron jean|1i 11 3u
chasseloir|9a
chaumont clos|4m
chenet jp|ai b7
cherubino larry|9r
chevalier|av aw 99
chevreau vigneau|q
cheze louis|56
chidaine francois|j
chivite julian|56 9o
chofflet valdenaire|e
choirs three|a5 95
christmann|3f av
christoffel erben joh jos|1j
christophe pichon|1i 56
cie vilmart|13 6 n
cillar silos|56 aq 8l
citra|1q 1m
citran|1i 88 68
clair saint|al ac 8b
clapeau grand olivier|1h 6l
claus preisinger|i 5f 1c q 5j 84
clement pichon|3u 4r
cleray|a7
climens|56 61
cline|11
clos culombu|56
clos eglise vieille|3u aw 3m
clos fees|88
clos fous|1z 43
clos joliette|56 2p
clos paulilles|a7
clos val|28 1i 3u
cluver paul|4t
colosia gutierrez|7s
colture|8r
columbia crest|5 8 3s
commanderie queyret|5s
companhia real velha|1i 8r
comporta herdade|83 7z 7x
comte senard|88 aw
concha toro|7m 93 8b 8 47 7i
cono sur|43 4t 3t 7a 6i
constantia groot|4t 8d
constantia klein|8s
conte vistarino|9v
contino vinedos|1i 7c 1
coonawarra wynns|2g 2k 2e 8b
coopers creek|5z 7n 7o 6a
corcelles|45
cordier|3f 5v
corinne grossot jean pierre|1i
coriole|36 30
corral|89
correas navarro|46
cossart gordon|8o
cosse maisonneuve|4s 6t 4n
costa lazaridi|5h 5i 5g
costers siurana|56
cottanera|71
coucy|8r 8p
courbet|8t
courcel|2r
courtade|4v
cousino macul|al 7m a7
cousins four|7p 7t b7
coustolle|5s
coutelin vieux|9g 89
cove fryers|8r 8e
covey run|28
cramele recas|9x ad
crawford kim|3u
crawford river|2k 2e
creek duck wild|36
creek jacobs|3c 2g 2i 3b ai a2
creek tablas|a1
crema|u
crocker starr|13 f
croft|43 9j 9n 9s
croix moines|4r
croix rambeau|4r
croizille|af
croque michotte|3m
cru grand mailly|3u
cruz perez|4d
cuatro pasos|8m
cuilleron yves|9y
cullen|2k 2v
cultivar|21
cvne|1q 1r am
daene doisy|3u
dagueneau filles serge|5q
dal forno romano|n
dalton|w
dalva|56 4h 7z 4g
daniel landi|1k 56
daniel rion|26 e 79 64
dante robino|9n
dario raccaro|1i
darnaud emmanuel|56 4n
darquier lestage|2n
daughters thorne|8d ah 84
daumas gassac mas|af
dauzac|az
david michael|1d 1e
davis|28 1d l
deicas familia|6m
delaforce|9u a0
delamere|3f 2e
delesvaux philippe|3
delgado zuleta|2m
demeter zoltan|84
depaquit long|ac
der muhr niepoort|1i
desjourneys jules|6u
desmirail|al
dethune paul|1i
deutz|4u
deutz marlborough|7o
deux roches|al 6n
devils lair|2i 3e
diel schlossgut|1j
diemersfontein|4t
dieux|8e
difficulty mount|7p
disznoko|22 5v 3f
do goats roam|13
do herdade peso|82 7x
do herdade rocim|1i 1d 7z
do passadouro quinta|3f 2p 2x
do quinta vallado|8r 5v
do quinta zambujeiro|8v 8a
doluca|5o
domane wachau|3k av 3u
domini veneti|56
dominio tares|8u
dominio valdepusa|56 7y
dominique piron|89 8a
dominique portet|8b 89
dona maria|5 1d 11
donatsch|56
donnhoff|8y
dopff irion|98
dos murcas quinta|2c 9g
douglas green|9d
douhairet monthelie porcheret|1i
dourthe|b5
dows|av
dr heger|5d
dr wehrheim|b1 78
drouhin joseph|8r
drouhin laroze|1i 92
drouhin vaudon|a8
druet jacques pierre|8v
duboeuf georges|6t
duckhorn|26
dugat py|85
dunham|1d
durbanville hills|8e
durigutti|1q e 3w
dutton goldfield|9p p 1i
duval leroy|68 4h
eagles nest|9l 8s az
early mountain|o
ebenauer ebner|8r 8w
eberbach kloster|3u
edgebaston|5s
edward mount|7s 9h 56 7q 2e 7n
edwards felipe luis|a9 6e 8b 3s
egon muller|56 aw
ehlers|27
eisele volker|e
elena walch|4t
elizabeth spencer|6v
ema santa|4b 4t
emiliana|48 3u 41 a4
emilio hidalgo|56
emina|5r 91
en rust vrede|8g 9l 8s
enate|56
enrique mendoza|8m
equipo navazos|a0 2q 31
ernst triebaumer|5w
errazuriz|3u 46 a2 a7 41 4t
erwin sabathi|53
escoces volante|7s 9q af
escorihuela gascon|x
esk valley|7n
espanolas franco|3u
esporao|7x 5 94 7z
estephe marquis saint|50
estoublon|4z
etko|4f
etude|t
evans tate|2z 35 32
exton park|a7 a5
exupery malescot saint|m
f pichler x|1i
fairview|56
falernia|ao
falorca quinta|56 80 7z
falua|3w
familia schroeder|9l 5y f 6d 9g am
farina|5r 6z
farm preston|13 q
farms langtry|v
farnese|6v 9r
farrell gary|b4
faurie petit soutard|4y 6t
faustino|8r
fayau|9s
fayolle fille|9l
ferrand naudin|74
ferrari|1v 68 89 6t
ferreira|6t 7x
ferret j|3u
ferriere|60 68
fesles|6t
fessy henry|a2
fetzer|1x
feudi marzano san|6y 1d 6t
figeac pin tour|z
fillaboa|y
fin mundo|u x y
fines roches|9x
fiumicicoli|ad
fiuza|80 7z
flat rock|3u 3x
fleury vidal|4x
flipflop|h
florent merode prince|aw
florets|1i
florio|4
folonari|7b
foncalieu|1q 6l
fondreche|53
fonne meyer|1c
fonseca jose maria|80 3u 5a 7x
fontanafredda|ao 6t
fontodi|1h ar
foppiano|3u
forges|96 a1
fourcas loubaney|av
fournier o|9l
fourny veuve|j
framingham|2e 9c
francois villard|3u
francs|9l 9m 7d
frank|1d
franz keller|31
franzia|7
fraser gallop|30
fratelli|33
frentana|9t
frescobaldi|6v 85
fritz haag|b1
fritz wassmer|9q 58 5t
frogs leap|c
furst rudolf|59 86 7j 7l
fuzion|av ax
gagnard jean noel|1i 26 92 6n
gaia|7n au
galet papes|p 5q
galil mountain|5c
gallura|1i 6t 89
galoupet|am
gancedo|56 av
gandia vicente|3v
gangloff|1i 5v
ganuza remirez|56 8i
garde roland|26 7j
gardette moulin|56 6p
gardies|6t
gardine|56 af
garnier|81
garzon|3u
gassier michel|1d 8v af
gate quails|3u 3t 3z
gauda terras|5r 81 8a
gayda|9b 9x
geantet pansiot|2b 56 72
geisse|az
gendres tour|6l 51 af 5v
georges gibourg mugneret|1i aw
georges lignier|1i al 92
gerovassiliou|5i au
gesellmann|56
gialdi|8v 91
giant steps|2k
giesen|8b
gil juan|7n 91
gilette|1i
gilles jayer|66
gillot kuhling|53
ginestet|68
girard jacques jean|an 95 8e
giraud latour|ar
girolate|6g
gironville|8r
gitana hidalgo|77 1y a3
giusto rentennano san|6v
glatzer|1q 8z
gleon haut|6l
gobelsburg schloss|2c
godelia|4l
goliath rex|5
gorka izagirre|1i 4t a8
gorman|p
grace|68 8a 2f
graf neipperg|5d 4j
graffigna|12
gramona|ao 8k 9r
grand noir|10 4f 6h
grand ormeau|2u
grand verdus|2b
grandis|a3 99 9u
grangehurst|8s 8d
grasshopper rock|3f
gratien meyer|an
graviere tirecul|1i 6p
greenstone|ag
grelot haut|al 3y
greniere|4i 7n
grgich hills|3u
grivot jean|3u 68
groote post|94 9g
gros moulin|5x
gross|3j
grove sequoia|3u 8b 89
grover zampa|5y
grunhaus maximin|56 54 5j
gue jean|87
guelbenzu|7m
guerrieri rizzardi|56 94
gueules or|a6
guiraud haut|27 3u
gusbourne|89 8a
gut hermannsberg|58 5j 9o
h johner karl|5d
haart reinhold|3u
hahn|v
hallett saint|2i
hamilton hugh|ab 67 6c
handley|p 1i z
hands two|3c
hardie norman|9i
hardys|ai a2 37 2y 3b 9j
harris quarles|3v
harrow hope|an
hauner|71 6v 6z
haut maurac|1q 3y
haut mazeris|13
haynes|1s
head toasted|28
heath hush|a5
heimann|3u
heitz|1d
helm|3d 2e
henkell|y
henri maire|3r
henriques henriques|3u a3 34
herdade malhadinha nova|9e 7x 9l ar
hermann j wiemer|o
herminia|5
heron hill|1p
heymann lowenstein|56 5j 2e 5w
hiedler|3u 56
hill mission|3u
hill scotchmans|2i
hirsch|1i 2p
hispano suizas|56 3q
hobbs paul|11
hochriegl|av
hof saint urbans|6v 5 11
hogue|19
holdvolgy|4t 4z
home sutter|7 3s
hopler|1k
horiot olivier|2s 4n
horrocks mount|2r
horse iron|b 2
horse wild|28
hortus|51 5w 6s
hospital|at
hostens picant|4k
houghton|2g 2z 2y
howard park|35 3e 2v
hugel|9r ad 6t 57
humbert williams|96
idda|79 6y
ilsley|r
inman|9a
inurrieta|5v
isla negra|9j 9w
isole olena|71 6l 8b
j|1x
j lohr|28 1b 1d 1x 1e
j moreau|6l
jackson kendall|3u
jackson triggs|3z 1w 45
jacques|av 4u 6e
jacques selosse|aw 1j 3g 3u 68
jacques tissot|4s
jacqueson|6b
jadot louis|4u 1x 3u 7x 8b 56
jakob kuhn peter|56
james tobin|1z
jaume serra|11
javillier patrick|3u al 56
jean leon|8b 1h 56 8k 89
jean marc millot|62 8h 92 79
jean saint|41
jean stodden|56 av 5v 86
jemms michelas saint|8z
jewell joseph|1i
jimenez landi|af 5l
joao portugal ramos|av 8r
johannisberg schloss|56
joseph perrier|1i 26 96
josh|21 18
josmeyer|68 4n 84
julia kemper|7z
julia santa|7m
jullien mas|1i 4o
k5|3u 9e 3w
kabaj|5f 2m
kabola|4t
kaesler|1d
kaiken|x 49 ah
kairanga te|3d 7n
kalfu|9l 46
kalleske|2k
kaltern kellerei|5k
karthauserhof|1i 53
katarina korta|56 5j
kayra|5o
kefraya|6i
keith tulloch|2e
kenwood|28 1 1k
kenzo|8h
kesselstatt reichsgraf|64 56 a7 4n 5d
kikelet|4n
kir yianni|5g 5i
kiralyudvar|c
kirkland signature|9w 3u
kleine zalze|9l 9b a9 8s 8d
knipser|54 56 5j
knoll|8y
kollwentz|av 56 aw
koyle|3u 49
kozlovic|c az a3 9m
kracher|b2
krans|8s 64 8d
kranz|56
kreydenweiss marc|56
krover nacktarsch|9s
ksara|6i 5y 7d
ktima pavlidis|5h 5i 56
kumala|b7
kunstler|5s av
kunstler weiser|5j
kwv|9g b7
kyperounda|al 9m 8q
labegorce|1d i q
lackner tinnacher|3i j
lafon|9c
lafond|1z
lagunilla|3s
lake yabby|2e
lalaudey|p
lamoreaux landing|9q 9m
lamothe|6a
lamothe vincent|3n a6
landing oxford|ai
landron|4n
lane limerick|1
lane whitehall|2
lange|9p
langlois|5z 6n aw
laniote|1i
lanson|8k
larmande|3l aw
later ranch see ya|3u 3z
latour louis|56 8r 62
layer marine|1q
leaf oak|9
leaf turning|ai
leasingham|2k
leconfield|3a 2t
legaris|7m 7n
lehmann peter|38 9l 6e
leitz|1a ao
lestrille|3r
lestruelle|52
leth|3k
leyda|3s ao 9n 6b 48
liberty school|25
lieser schloss|92 a 8h
lima santos|4p
liquiere|63
lismore|al 8s 4z 9m 8d
litmus|9e
livingston|16
llanos|8n
lodali|9v
longue toque|8p
louis perdrier|7o
louis tete|ao
loups taille|7r
lousteauneuf|3u 5l
loveren|1h
luc massy|8t
luckert zehnthof|78
lustau|3f al 6p 8b 4v
lynch michel|3u 41 6h
lynmar|2
lyrarakis|3o
macari|20 1y
macmurray|6k
macquin pavie|3u
maestro sierra|8u
magneau|5
magnien michel|2p
magnon maxime|4w 39
maillet thibeaud|aw
main ridge|36 30 2e
maipo|3s
manent viu|5 4t av 4z 5t 46
manincor|b1
manzoni rocche|56
maquis|8h
maranones|20
margherita santa|9x
maria quinta vale|3u 54 7c
maria villa|3u 67
marie sainte|6s
markowitsch|8w 8y
marques riscal|7d
marrenon|3u
martinborough|2k 6b 7n
martinelli|8a
martini|u 6e ai a2 8b 6h
martino|6f
martinon|72 7c
mas perie|4w 4n 9k
masi|6i
massaya|28 9x a7
masson paul|1g ai
matetic|4t 4a
matias riccitelli|4t 27 al 9r 2d
matthiasson|1i
matua|8c
mazet roche|6h 50
mcguigan|8b b3 2i 2h 69
mcpherson|1p
mcwilliams|2h 41
meinert|ao 9r
melini|6t
mer rouquette sur|90
mercian|ah 6n
mercier|a2
meridian|4
merotto|6v 6t 6z
mesa zaca|13 28
meyer|3y
meyer nakel|59
meyre|z
mezzacorona|2n 8f 7c 9m
michel torino|3u
michelin saumaize|1i am ao 3f
michelle sainte|23 1d 4t
middle sister|28 11 41
migration|28 3u 41
miguel torres|4a 9r 48 8b
milliere|53
millton|1d 3u 3f
miolo|6d
mionetto|7g 1k
mip nk|3u
mira uva|8s 8d
mirambeau tour|av 1i
mondavi oaks robert twin|7m
mondavi private robert selection|28 21 16 7m
mont or|4t
monte ravasqueira|7z
monteillet|a4
montelena|56 ae
montes|43 ax av 8b
monteviejo|av ar 7w
montgras|7m 93 8a
monticello|1d
montignac pierre|11 4m
montvac|3p
moon valley|i
morande|3s
morey thomas|56 53
moric|9x 5j
motte|8s
motu te|7r
mouline|68
mount pleasant|3d 2g 4t
mucyn|1i 4t
muga|7y
muller|ax b2
murfatlar|28 1n
murganheira|7y 7x
muriel|89
murua|56
myrat|68
napa pina valley|y
naum veiga|6m
nederburg|2j 2n
neethlingshof|56 6t
nepenthe|3c 2g 2z
niepoort|9l 7z ak 5p
nieto senetiner|7u
nieva vinedos|2b
nitida|a7
nittnaus|2e
nobilo|i
noble|52
norton|1n 5z av 6m
nyetimber|a3 a2 6f 3d ac a1
oceans two|6h
ochoa|94 6l 5r 56 4j 6k
odfjell|89 8a
offley|3u b6
ogereau|56 2e 8t
ogier|68 at
ogier stephane|6z
okonomierat rebholz|56 3d 34 5j
okros|8j 2m
oliver|t 1g
opitz willi|al
orgo|o
osborne|8k
ostal|av 6m
ostler|7n
otazu|5r
othegraven|6t
otok zlatan|2m
oupia|5s
owen roe|5
pacheca quinta|7z 82
pagos rey|5t 8n
pajzos|6p b1 3i
palacio|ae
palmer|13 1k 9 8k
pannell sc|3g
papapietro perry|2
pasaeli|5o
pascual toso|15
pascuas perez|5t
paternina|1i 7i 17
patricius|ao
patris|1x 9g 54
pavillon|3 3m
pe tire|6t
pedro san|41 7m 48 46
pedroncelli|p
pegau|6 8v
peique|9x 99
pellegrino|6v 85
peller|3u
penfolds|a2 1e 8b af 33 2g
perdices|5
petaluma|6m
peters pierre|d q e
petit poujeaux ruat|1q 5v
peyrade|av
peyrou|a8
pfaffenheim|3u
pfaffl|6p a0
pfeffingen|1i
pfeiffer|2m
pheasants tears|5f 8j 2
phillip port|3c 2l
piccini|11 76
piedra toro|47
pieropan|6v 73
pierro|2v
pilastri saladini|6t
pin vieux|3u 3x
pine ridge|2a
pinto ramos|80
piqueras|55
pisano|96
pittacum|81 9e 5r 7w 89
pizzini|2e 2c
plageoles|5l 4w
plaimont|av as ar
plain point|7q
plaisance|56 4o
plantagenet|2n
pocas|3u
polz|56
pommery|a2 6u b7
ponce|6 q 1o
pongracz|8s
pourcieux|1u
prats symington|3u
provam|80
provins|8r
prum studert|28 53
pulenta|x 9m 6n 3s
punset|9o
puygueraud|3u a1
pyramid summerhill|41
pyros|6j at
quinta romaneira|1i b0 b3
quixote|1h
radikon|6w
raimat|a
rame|e
ramonet|1d 11
rancho zabaco|3u 41
ravenswood|13 1l a
ray scavi|6t 8a
raymond|al 7j
real sitio ventosilla|3u
recanati|6
rectorie|4o
relvas|9e
revelette|1h 6t 7g
reyes teofilo|u y 6z
reyneke|9l 89
ribeauville|9h a7
riccadonna|7n
richeaume|b0
ridge|1g
ridge tamar|2i
ridgeview|86
riglos|9u ak
rita santa|11 3u 4t
riunite|11 6 1n
robert saint|4y 99
robert weil|3u 56
robert young|1s
roberto voerzio|6g
robertson|3u
robin vieux|1i a1
robles|5n
rocaliere|1z ak
rochemorin|56 av 96 9u 6e 6t
rodriguez telmo|av 31 ar
romate sanchez|9l 2m 2s 5b a0
rondel|24
rosemount|8b 41 39
rotari|6v
roulot|3u
royal tokaji|96 2m 9l 3f
rustenberg|am 3c
rutini|7f
saint supery|28 3u 45
saint thomas|7d
saintsbury|14
salceda|ao
salettes|1z
salomon undhof|2s
saltram|2i
salwey|59 3u a1 5t
samuel tinon|1i 2m
san valero|9s
sandalford|35 3e
sandeman|2n b6 7o
sandi villa|68
santo|au
saparale|4r
sassodisole|3u
sbragia|1q 17
scarpa|l
scheiblhofer|8x 91
scheid|96 9i
schild|3u 30 36
schloss vaux|59 5v 58
schlumberger|5m
schnaitmann|5t
schrader|3u
schuchmann|84
scotto|13 2b 9x
sebastiani|28
secretes terres vignerons|ao
seguin|57
selyem williams|13
seppelt|2i 2p 3f
sequillo|8s
seresin|ao 7s 8k
sergue|84
shingleback|7n
silva|7w 7u 49
silverado|1v
snoqualmie|28
sogrape|1a 41
solar viejo|8n 4c 7w
soleil|1d 8r
sommariva|3 e
sorbee vouette|74 aw
soufrandiere|3f 2p 2x
souverain|2
speri|73
spier|3q
spring|43 40 3v
squerryes|9o
steenberg|8s 8d
steininger|12 3k 6s
stina|5j
stoller|3u
strasser|1i
stratus|3u 43 3x
sula|6h al 33
suvla|5o
symington|99 a7 6m
szepsy|2m 6t
tabali|4z 3s 46
tail yellow|ai 3e a2 9n
taittinger|4u 9q b0
taken|18
tarapaca|ao 7m 4t
tawse|3u 3x
taylors|2n 7z
teho|x 2d 8a
tement|5h 8y
terra valentine|12
testalonga|9t 5f
testarossa|p
thenard|3u 78
thibert|9e
thieuley|3u 5v 5b at
thymiopoulos|4t 2i 6t
tikves|1d 84
tommasi|3u
torello|9z
torremilanos|8j
torres|a2 7k 6e 8b
tourtes|69
toutigeac|5
tradicion|34
trapiche|1r 3c
trefethen|1w
trerose|5u
treytins|9h
trico|1i 8j
trimbach|ao 7s 4u
trius|3u ao
trivento|3u
trumpeter|7u 1b 7f
tsantali|40
tunella|6z
tuquet|aa
turcaud|6l
tyrrells|8b a2 2s 4t ad 9r
uby|7e
umathum|9x 8r 9e
undurraga|3u 7m 45 49 46
valandraud|3u 8h 56
valdamor|9n
valdesil|56 2p 6b
valdivieso|97 49 46
valette|9y 31 39
vallemayor|ah
valserrano|3m
varner|al
varoilles|aw
varvaglione|56 7s 2v
venoge|8h 56 6u
ventisquero|a7 46 7m 43 ae 3s
venus|5
veramonte|56 4c
vergelegen|9l 9s 9r
verus|56 5j 1q 9a
vetus|59 56 9r
vidal|2t
vidigal|7z
villagrande|2c d i
villeneuve|4n 1q 2p
vinatigo|3y
vineland|44
vinkara|2m
vizcarra|1q
vlassides|au 8q
volxem|8y 4t 58 5d 54 2e
voyager|2p 2x
vriesenhof|56
warwick|99 8s 9r
waterford|94 6l 8d
weinert|1q i
winning|3u 54 2e
wirra wirra|6f 2i
wittmann|4t 54
wolffer|f
woodlands|2e
wyndham|ap
yalumba|5
yarden|w
yealands|1q 6 7o
zaccagnini|20
zambartas|8q
zd|1j
zerbina|6z
zevenwacht|9q
zinck|1y
zonin|6h 28 5z
zonnebloem|5y
zorah|9r
zull|6m
`.trim().split('\n').map((l) => l.split('|')));
