// What wine shops ask for a bottle now: free, no key, no account.
//
// Many US wine shops run on Shopify, whose Storefront API answers product searches from any web page
// without a key (shopify.dev/docs/api/storefront, "tokenless access"). This asks the shops below for
// the wine and keeps only listings that are plainly this wine, this vintage and this bottle size.
// Titles are free text, so the rule is strict: every word that names the wine must be there, and any
// other word in the title must be one that can't make it a different wine. No price beats a wrong one.
//
// Pure apart from fetch; tests/shopprices.test.mjs holds the titles it was tuned on.
export const SHOPS = {
  'flaskfinewines.com': 'Flask Fine Wines', 'www.mrdwine.com': 'Mr. D Wine', 'vintagewinessd.com': 'Vintage Wines San Diego',
  'www.winechateau.com': 'Wine Chateau', 'www.crushwineco.com': 'Crush Wine & Spirits', 'www.chambersstwines.com': 'Chambers Street Wines',
  'www.vervewine.com': 'Verve Wine', 'www.cellar.com': 'Cellar.com', 'www.wineonsale.com': 'Wine on Sale', 'bottlebarn.com': 'Bottle Barn',
  'woodswholesalewine.com': 'Woods Wholesale Wine', 'www.blackwellswines.com': 'Blackwell’s Wines', 'www.missionliquor.com': 'Mission Liquor',
  'www.dandm.com': 'D&M Wines', 'www.plumpjackwines.com': 'PlumpJack Wines', 'www.internetwines.com': 'Internet Wines',
  'www.zachys.com': 'Zachys', 'cellaraiders.com': 'Cellaraiders', 'nyc.flatiron-wines.com': 'Flatiron Wines', 'leonandsonwine.com': 'Leon & Son',
  '67wine.com': '67 Wine', 'vinchicago.com': 'Vin Chicago', 'solanocellars.com': 'Solano Cellars', 'www.linerandelsen.com': 'Liner & Elsen',
  'www.pogoswine.com': 'Pogo’s Wine', 'bassins.com': 'MacArthur Beverages', 'www.grandwinecellar.com': 'Grand Wine Cellar',
  'www.gordonswine.com': 'Gordon’s Fine Wines', 'buywinesonline.com': 'BuyWinesOnline', 'vinodivino.com': 'Vino Divino', 'columbuscirclewine.com': 'Columbus Circle Wine',
  'wallywine.com': 'Wally’s', 'www.wineandcheeseplace.com': 'The Wine & Cheese Place', 'topwine.com': 'TopWine', 'www.grapesthewineco.com': 'Grapes The Wine Company',
  'canawineco.com': 'Cana Wine Company', 'grandcruliquidassets.com': 'Grand Cru Liquid Assets', 'cultwine.com': 'CultWine', 'www.bighammerwines.com': 'Big Hammer Wines',
  'theliquorbarn.com': 'The Liquor Barn', 'sf.flatiron-wines.com': 'Flatiron Wines San Francisco',
};
// More US shops with fair prices, found by looking for the wines the ones above don't have, and asked
// only when those have no price: most of what they sell is there already.
export const MORE_SHOPS = {
  'onlineliquor.com': 'OnlineLiquor', 'finding.wine': 'Finding.wine', 'woodencork.com': 'Wooden Cork', 'liquorbasket.com': 'Liquor Basket',
  'waterfordwine.com': 'Waterford Wine & Spirits', 'pointwineandspirits.com': 'Point Wine & Spirits', 'cwspirits.com': 'Country Wine & Spirits',
  'grapebottle.com': 'Grapebottle', 'goodpour.com': 'The Good Pour', 'www.winesolutions.com': 'Wine Solutions', 'www.walkerwineco.com': 'Walker Wine Co.',
  'www.secwines.com': 'Sec Wines', 'donganhillsbottleshoppe.com': 'Dongan Hills Bottle Shoppe', 'www.pensacolaliquors.com': 'Pensacola Liquors',
  'liquorcork.com': 'Liquor Cork', 'jerseywineandspirits.com': 'Jersey Wine and Spirits', 'www.remedyliquor.com': 'Remedy Liquor',
  'www.grandislandwineandspirits.com': 'Grand Island Wine & Spirits', 'atlaswineshop.com': 'Atlas Wine', 'www.kingswineandspirits.com': 'Kings Wine & Spirits',
  'thewineclub.com': 'The Wine Club', 'taylorswineshop.com': 'Taylor’s Wine Shop', 'louelladurham.com': 'LouElla', 'buonvinocellars.com': 'Buon Vino Cellars',
  'brightonliquor.com': 'Brighton Liquor',
};
// Wineries with a store of their own on Shopify, each asked only about its own wines. They often leave
// their name out of the title ("2021 Napa Valley Merlot"), so it is added before matching. A store that
// sells several houses says which by `vendor`; anything else in it is passed over. Each was checked by
// hand to be that winery: wayfarerwines.com, for one, is an English namesake of the Sonoma house.
export const WINERIES = {
  '4vydj0-8b.myshopify.com': { 'Duckhorn Vineyards': 'Duckhorn', Decoy: 'Decoy', Goldeneye: 'Goldeneye', Paraduxx: 'Paraduxx', Migration: 'Migration', Canvasback: 'Canvasback', Calera: 'Calera', Greenwing: 'Greenwing' },
  'shop.farniente.com': { 'Far Niente': 'Far Niente', 'Nickel & Nickel': 'Nickel & Nickel', 'Bella Union': 'Bella Union', 'Post & Beam': 'Post & Beam', EnRoute: 'EnRoute', Dolce: 'Dolce' },
  'louislatourwine.com': { 'Louis Latour': 'Louis Latour', 'Simonnet-Febvre': 'Simonnet-Febvre' }, // the house's own US store
  'www.bvwines.com': 'Beaulieu Vineyard', 'gerard-bertrand.shop': 'Gérard Bertrand', 'shopfreixenet.com': 'Freixenet', // the last two, the houses' own US stores
  'www.treasurywineshop.com': { FFV: 'Frank Family', DAO: 'Daou', DAOU: 'Daou', PEW: 'Penfolds', PEWCA: 'Penfolds' },
  'silveroak.com': { 'Silver Oak': 'Silver Oak', Twomey: 'Twomey' },
  'hallwines.com': { 'Hall Wines': 'Hall', 'Walt Wines': 'Walt', 'Baca Wines': 'Baca' },
  'duckpondcellars.com': { duckpondcellars: 'Duck Pond', 'Duck Pond Cellars': 'Duck Pond', firesteed: 'Firesteed', 'Ransom Wines': 'Ransom' },
  'www.turleywinecellars.com': 'Turley', 'www.beringer.com': 'Beringer', 'sojourncellars.com': 'Sojourn', 'kostabrowne.com': 'Kosta Browne',
  'www.francisfordcoppolawinery.com': 'Francis Ford Coppola', 'www.stagsleap.com': 'Stags’ Leap Winery', 'www.etudewines.com': 'Etude',
  'www.chimneyrock.com': 'Chimney Rock', 'arkenstone.com': 'Arkenstone', 'robertmondaviwinery.com': 'Robert Mondavi', 'schradercellars.com': 'Schrader',
  'www.sterlingvineyards.com': 'Sterling', 'www.closduval.com': 'Clos du Val', 'theprisonerwinecompany.com': 'The Prisoner', 'ruddwines.com': 'Rudd',
  'www.sonomacutrer.com': 'Sonoma-Cutrer', 'kanzlervineyards.com': 'Kanzler', 'rarecatwines.com': 'Rarecat', 'www.rutherfordhill.com': 'Rutherford Hill',
  'tewines.com': 'Cuvaison', 'www.caldwellvineyard.com': 'Caldwell', 'ovidnapavalley.com': 'Ovid Napa Valley', 'blacksears.com': 'Black Sears', 'lunavineyards.com': 'Luna',
  'cartercellars.com': 'Carter', 'www.hewittvineyard.com': 'Hewitt', 'www.hafnervineyard.com': 'Hafner', 'www.ponzivineyards.com': 'Ponzi', 'elvwines.com': 'Evening Land',
  'linguafranca.wine': 'Lingua Franca', 'www.halterranch.com': 'Halter Ranch', 'langetwins.com': 'LangeTwins', 'efeste.com': 'Efeste', 'seasmoke.com': 'Sea Smoke',
  'shop.unionwinecompany.com': 'Union Wine', 'bookerwines.com': 'Booker', 'www.lieuditwinery.com': 'Lieu Dit', 'sandhiwines.com': 'Sandhi',
  'www.stsupery.com': 'St. Supéry', 'www.retrocellars.com': 'Retro Cellars', 'club.springmountainvineyard.com': 'Spring Mountain Vineyard',
  '19crimes.com': '19 Crimes', 'duplinwinery.com': 'Duplin', 'shop.biltmore.com': 'Biltmore',
  'www.toothandnailwine.com': 'Tooth & Nail', 'wolffer.com': 'Wölffer', 'rednewt.com': 'Red Newt', 'store.joshcellars.com': 'Josh',
};
// Asked only if the person allows it, and only for a wine nobody above has a price for: these stock the
// Italian, Australian, English and French wines that US shops don't. Checked with 450 wines: typically
// 27% from the US price where both have the same wine, so about as good as the estimates below.
export const ABROAD = {
  'www.xtrawine.com': ['Xtrawine', 'Italy'], 'checkout.callmewine.com': ['Callmewine', 'Italy'], 'www.tannico.it': ['Tannico', 'Italy'],
  'nywines.co.uk': ['NY Wines', 'UK'], 'hic.wine': ['Hic!', 'UK'], 'highburyvintners.co.uk': ['Highbury Vintners', 'UK'],
  'barrelandbatch.com.au': ['Barrel & Batch', 'Australia'], 'jimscellars.com.au': ['Jim’s Cellars', 'Australia'], 'www.boccaccio.com.au': ['Boccaccio Cellars', 'Australia'],
  'zyn.ca': ['Zyn', 'Canada'],
  // Asked only about wines from the countries named, which they know best. true: its prices at home are
  // about half those elsewhere, so it's used only when nobody else has the wine.
  'www.wineandbeyond.ca': ['Wine and Beyond', 'Canada', 'Argentina, Australia, Canada, Chile, France, Georgia, Germany, Greece, Hungary, India, Israel, Italy, Lebanon, Luxembourg, New Zealand, Portugal, South Africa, Spain, USA'],
  'bidvino.com': ['Bidvino', 'Hong Kong', 'Argentina, Australia'],
  'wineonline.ie': ['WineOnline', 'Ireland', 'Argentina, Australia, Bulgaria, Chile, France, Italy, New Zealand, Portugal, South Africa, Spain, USA'],
  'vinosamerica.com': ['Vinos América', 'Mexico', 'Argentina, Australia, France, Mexico, Spain, USA'],
  'perfectewijn.nl': ['Perfecte Wijn', 'the Netherlands', 'Argentina, Australia, Chile, France, Germany, Hungary, Italy, Portugal, South Africa, Spain, United Kingdom'],
  'worldwine.com.au': ['World Wine', 'Australia', 'Australia, Austria, Chile, France, Germany, Italy, New Zealand, Portugal, Spain, United Kingdom'],
  'kingsburycellars.com.au': ['Kingsbury Cellars', 'Australia', 'Australia'],
  'www.winecentral.co.nz': ['Wine Central', 'New Zealand', 'Australia, Chile, France, Germany, Italy, New Zealand, Portugal'],
  'unitedcellars.com.au': ['United Cellars', 'Australia', 'Australia, France, Italy'],
  'www.noteswine.com.au': ['Notes Wine', 'Australia', 'Australia'],
  'lyndhurstwine.com': ['Lyndhurst Wine', 'Hong Kong', 'Australia, China, France, Germany, Italy, South Africa, Spain, USA'],
  'marketwinestore.com.au': ['Market Wine Store', 'Australia', 'Australia, Austria, France, Georgia, Germany, Italy, Japan, New Zealand'],
  'camperdowncellars.com.au': ['Camperdown Cellars', 'Australia', 'Australia'],
  'www.vinoscout.de': ['Vinoscout', 'Germany', 'Chile, France, Germany, Israel, Italy, Portugal, South Africa, Spain, USA, United Kingdom'],
  'www.directcave.fr': ['DirectCave', 'France', 'France'],
  'finewines.dk': ['FineWines', 'Denmark', 'France, Italy, USA'],
  'www.vindict.nl': ['Vindict', 'the Netherlands', 'France, Germany, Hungary, Italy, New Zealand, Portugal, South Africa'],
  'www.cheerswinemerchants.co.uk': ['Cheers Wine Merchants', 'UK', 'France, New Zealand, Portugal'],
  'www.whiskyandmore.co.nz': ['Whisky and More', 'New Zealand', 'France, New Zealand'],
  'winevins.com': ['WineVins', 'Portugal', 'France, Germany, Portugal'],
  'somersetwinecompany.com': ['The Somerset Wine Co.', 'UK', 'France, Italy'],
  'buzzwines.com': ['Buzz Wines', 'Australia', 'France, Germany'],
  'www.reservewines.co.uk': ['Reserve Wines', 'UK', 'France, Italy, New Zealand, Portugal, South Africa, Spain'],
  'www.thecorkscrew.ie': ['The Corkscrew', 'Ireland', 'France, South Africa, Uruguay'],
  'www.perfectcellar.com': ['Perfect Cellar', 'UK', 'France, New Zealand, South Africa'],
  'secretbottleshop.co.uk': ['Secret Bottle Shop', 'UK', 'France, Portugal'],
  'www.altcellars.com': ['Altcellars', 'France', 'Georgia, Spain, Turkey'],
  'www.villagewines.co.nz': ['Village Wines', 'New Zealand', 'New Zealand'],
  'garrafeiramundo.com': ['Garrafeira Mundo', 'Portugal', 'Portugal'],
  'givino.co.uk': ['Givino', 'UK', 'Portugal, South Africa, Spain, United Kingdom'],
  'www.wineofthemonth.co.za': ['Wine of the Month', 'South Africa', 'South Africa', true],
  'stillwine.de': ['StillWine', 'Germany', 'South Africa'],
  'www.encopadebalon.com': ['En Copa de Balón', 'Spain', 'Spain'],
};
// Wineries that sell through Vinoshipper, whose product feeds are made for other web pages to show: the
// winery's number there and its name here. Only those that price wines no shop has.
export const FEEDS_HOST = 'vinoshipper.com';
export const FEEDS = {
  1: 'Inman Family Wines', 99: 'Quady North', 219: 'Messina Hof', 252: 'Lamoreaux Landing', 931: 'Left Foot Charley', 1194: 'Horton Vineyards', 1426: 'Huston Vineyards', 1497: 'Johan Vineyards',
  1599: 'Bending Branch Winery', 2837: 'Pindar Vineyards', 3140: 'Glenora Wine Cellars', 3218: 'Keswick Vineyards', 4298: 'Wallis Family Estate', 5563: 'Gary Farrell Winery',
};
// Wineries in other countries with a store of their own, each asked only about its own wines, only if
// shops abroad are allowed and only when no shop has a price. What a winery asks at home is typically a
// third less than the wine costs in the US, so the app says whose price it is. Each was checked against
// its wines in the database; stores that price by the case or list a namesake's wines are left out.
export const WINERIES_ABROAD = {
  Australia: {
    'www.ashtonhills.com.au': 'Ashton Hills', 'baileysofglenrowan.com': 'Baileys of Glenrowan', 'bannockburnvineyards.com': 'Bannockburn',
    'barwangwines.com.au': 'Barwang', 'bayoffireswines.com.au': 'Bay of Fires', 'shop.birdinhand.com.au': 'Bird in Hand', 'www.brandslaira.com': 'Brand’s Laira',
    'brooklandvalley.com.au': 'Brookland Valley', 'www.campbellswines.com.au': 'Campbells', 'chateautanunda.com': 'Chateau Tanunda',
    'clonakilla.com.au': 'Clonakilla', 'www.coriole.com': 'Coriole', 'cullenwines.com.au': 'Cullen', 'domainenaturaliste.com.au': 'Domaine Naturaliste',
    'dominiqueportet.com': 'Dominique Portet', 'eldertonwines.com.au': 'Elderton', 'foxcreekwines.com': 'Fox Creek', 'franklandestate.com.au': 'Frankland Estate',
    'freycinetvineyard.com.au': 'Freycinet', 'www.frogmorecreek.com.au': 'Frogmore Creek', 'gemtreewines.com': 'Gemtree', 'grantburgewines.com.au': 'Grant Burge',
    'greenockcreekwines.com.au': 'Greenock Creek', 'hahndorfhill.com.au': 'Hahndorf Hill', 'hardyswines.com': 'Hardys', 'hayshedhill.com.au': 'Hay Shed Hill',
    'www.henschke.com.au': 'Henschke', 'www.hoddlescreekestate.com.au': 'Hoddles Creek Estate', 'kalleske.com': 'Kalleske',
    'katnookestate.com.au': 'Katnook', 'kilikanoon.com.au': 'Kilikanoon', 'knappstein.com.au': 'Knappstein', 'www.lakebreeze.com.au': 'Lake Breeze',
    'www.langmeilwinery.com.au': 'Langmeil', 'www.mitchelton.com.au': 'Mitchelton', 'www.olearywalkerwines.com': 'O’Leary Walker',
    'www.paulettwines.com.au': 'Paulett', 'penley.com.au': 'Penley Estate', 'petaluma.com.au': 'Petaluma', 'www.peterlehmannwines.com': 'Peter Lehmann',
    'pikeswines.com.au': 'Pikes', 'www.pizzini.com.au': 'Pizzini', 'plantagenetwines.com': 'Plantagenet', 'primoestate.com.au': 'Primo Estate',
    'seppeltsfield.com.au': 'Seppeltsfield', 'sidewood.com.au': 'Sidewood', 'sthallett.com.au': 'St Hallett', 'www.stantonandkilleen.com.au': 'Stanton & Killeen',
    'taltarni.com.au': 'Taltarni', 'www.taylorswines.com.au': 'Taylors', 'teusner.com.au': 'Teusner', 'www.thomaswines.com.au': 'Thomas Wines',
    'timadamswines.com.au': 'Tim Adams', 'torbreck.com': 'Torbreck', 'turkeyflat.com.au': 'Turkey Flat', 'twohandswines.com': 'Two Hands',
    'www.voyagerestate.com.au': 'Voyager Estate', 'wirrawirra.com': 'Wirra Wirra', 'www.woodlandswines.com': 'Woodlands',
    'www.yangarra.com': 'Yangarra Estate Vineyard',
  },
  'United Kingdom': { 'chapeldown.com': 'Chapel Down' },
  'New Zealand': {
    'yealandswinecellar.co.nz': 'Yealands', 'allanscott.com': 'Allan Scott', 'amisfield.co.nz': 'Amisfield', 'bilancia.co.nz': 'Bilancia', 'blackestate.co.nz': 'Black Estate',
    'www.brookfieldsvineyards.co.nz': 'Brookfields', 'burncottage.com': 'Burn Cottage', 'church-road.com': 'Church Road', 'churtonwines.co.nz': 'Churton',
    'www.clearviewestate.co.nz': 'Clearview Estate', 'closhenri.com': 'Clos Henri', 'craggyrange.com': 'Craggy Range', 'elephanthill.co.nz': 'Elephant Hill',
    'escarpment.co.nz': 'Escarpment', 'framingham.co.nz': 'Framingham', 'frommwinery.co.nz': 'Fromm', 'www.giesenwines.com': 'Giesen', 'hunters.co.nz': 'Hunter’s',
    'www.jacksonestate.co.nz': 'Jackson Estate', 'kumeuriver.co.nz': 'Kumeu River', 'www.manowar.co.nz': 'Man O’ War', 'www.missionestate.co.nz': 'Mission Estate',
    'neudorf.co.nz': 'Neudorf', 'www.no1familyestate.co.nz': 'No. 1 Family Estate', 'www.pegasusbay.com': 'Pegasus Bay', 'www.quartzreef.co.nz': 'Quartz Reef',
    'rippon.co.nz': 'Rippon', 'saintclair.co.nz': 'Saint Clair', 'seifried.co.nz': 'Seifried', 'soljans.co.nz': 'Soljans', 'spyvalleywine.co.nz': 'Spy Valley',
    'stonecroft.co.nz': 'Stonecroft', 'stonyridge.com': 'Stonyridge', 'whitehaven.co.nz': 'Whitehaven', 'witherhills.co.nz': 'Wither Hills',
  },
  Italy: {
    'shop.barberani.com': 'Barberani',
    'shop.antonellisanmarco.it': 'Antonelli San Marco', 'bastianich.com': 'Bastianich', 'shop.bersano.it': 'Bersano', 'shop.brancaia.it': 'Brancaia',
    'shop.coldorcia.it': 'Col d’Orcia', 'store.masciarelli.it': 'Masciarelli', 'mazzei.it': 'Mazzei', 'www.michelechiarlo.it': 'Michele Chiarlo',
    'www.montelvini.it': 'Montelvini', 'siddura.com': 'Siddùra', 'shop.tascadalmerita.it': 'Tasca d’Almerita', 'it.valdo.com': 'Valdo',
  },
  'South Africa': {
    'grootepost.shop': 'Groote Post', 'checkout.la-motte.com': 'La Motte',
    'aabadenhorst.com': 'AA Badenhorst Family Wines', 'allesverloren.co.za': 'Allesverloren', 'degrendel.co.za': 'De Grendel', 'ernieelswines.com': 'Ernie Els',
    'flagstonewines.com': 'Flagstone', 'raats.co.za': 'Raats', 'shop.vergelegen.co.za': 'Vergelegen', 'shop.waterfordestate.co.za': 'Waterford Estate',
  },
  France: {
    'www.gerard-bertrand.com': 'Gérard Bertrand', 'nicolas-feuillatte.com': 'Nicolas Feuillatte', 'domaine-josmeyer.com': 'Josmeyer',
    'chateaubeauchene.com': 'Château Beauchêne', 'www.jeanfaure.com': 'Château Jean Faure', 'shop.lepinbeausoleil.com': 'Château Le Pin Beausoleil',
    'www.domainecady.fr': 'Domaine Cady', 'www.charlesjoguet.com': 'Domaine Charles Joguet', 'domainedupelican.fr': 'Domaine du Pélican',
    'lesalexandrins.com': 'Domaine Les Alexandrins', 'fr.familleperrin.com': 'Famille Perrin', 'hechtbannier.com': 'Hecht & Bannier', 'lanson.com': 'Lanson',
    'maisonmirabeau.com': 'Maison Mirabeau', 'masdelecriture.com': 'Mas de l’Écriture', 'boutique-albert-bichot.com': 'Albert Bichot',
  },
  Canada: {
    'benjaminbridge.com': 'Benjamin Bridge', 'www.clossonchase.com': 'Closson Chase', 'store.henryofpelham.com': 'Henry of Pelham',
    'malivoire.com': 'Malivoire Wine', 'normanhardie.com': 'Norman Hardie', 'ravinevineyard.com': 'Ravine Vineyard Estate Winery',
    'tantalus.ca': 'Tantalus Vineyards',
  },
  Mexico: {
    'madero.com': 'Casa Madero', 'shop.montexanic.com': 'Monte Xanic',
  },
  Lebanon: {
    'www.domainedestourelles.com': 'Domaine des Tourelles', 'shop.ixsir.com': 'Ixsir',
  },
  UK: {
    'biddendenvineyards.com': 'Biddenden', 'blackchalkwine.co.uk': 'Black Chalk', 'www.denbies.co.uk': 'Denbies',
    'hambledonvineyard.co.uk': 'Hambledon', 'hattingleyvalley.com': 'Hattingley Valley', 'shop.herberthall.co.uk': 'Herbert Hall', 'simpsonswine.com': 'Simpsons',
    'www.sugruesouthdowns.com': 'Sugrue South Downs', 'www.westwellwines.com': 'Westwell',
  },
  Spain: {
    'cortijolosaguilares.com': 'Bodega Cortijo Los Aguilares', 'bodegasbaron.es': 'Bodegas Barón', 'tienda.bodegasborsao.com': 'Bodegas Borsao',
    'vallegarcia.com': 'Bodegas Vallegarcía', 'marquesdemurrieta.com': 'Marqués de Murrieta', 'toroalbala.com': 'Toro Albalá', 'vinazorzalwines.com': 'Viña Zorzal',
  },
  Austria: {
    'nittnaus.shop': 'Nittnaus', 'shop-weingut-krutzler.myshopify.com': 'Krutzler', 'shop.huber.wine': 'Markus Huber',
    'www.gutoggau.com': 'Gut Oggau', 'pittnauer.com': 'Pittnauer',
  },
  Germany: {
    'weingut-stodden.com': 'Jean Stodden', 'chat-sauvage.de': 'Chat Sauvage', 'weingut-winter.de': 'Weingut Winter', 'weingut-wehrheim.de': 'Dr. Wehrheim',
    'castell.de': 'Castell', 'drloosen.de': 'Dr. Loosen',
  },
  Portugal: {
    'drinkchurchills.com': 'Churchill’s', 'www.lavradoresdefeitoria.pt': 'Lavradores de Feitoria',
  },
  Israel: {
    'closdegat.com': 'Clos de Gat',
  },
  Argentina: {
    'tienda.susanabalbowines.com.ar': 'Susana Balbo', 'shop.norton.com.ar': 'Norton', 'wines.monteviejo.com.ar': 'Monteviejo',
    'gauchezco.com': 'Gauchezco',
  },
  Chile: { 'tienda.antiyal.com': 'Antiyal', 'tienda.viumanent.cl': 'Viu Manent' },
};
export const RATES_URL = 'https://api.frankfurter.dev/v2/rates?base=USD&quotes=AED,ARS,AUD,BRL,CAD,CHF,CLP,COP,DKK,EUR,GBP,GTQ,HKD,HNL,INR,JOD,JPY,MXN,MYR,NGN,NZD,PEN,PHP,SEK,SGD,THB,TWD,ZAR'; // central banks' own, free, no key
const API_PATH = '/api/2026-04/graphql.json';
// One request: this vintage, and the wine in any vintage (see `near` below).
const FIELDS = 'nodes{title handle vendor variants(first:4){nodes{title availableForSale price{amount currencyCode}}}}';
const QUERY = `query($q:String!,$any:String!,$n:Int!,$m:Int!){exact:products(first:$n,query:$q){${FIELDS}} any:products(first:$m,query:$any){${FIELDS}}}`;
const TIMEOUT_MS = 12_000;

// ---------- Words ----------
/** Lower case without accents; punctuation stays, as sizes and packs need it ("1.5L", "6 / 750ml"). */
const fold = (s) => String(s ?? '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/ß/g, 'ss').replace(/ø/g, 'o')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const SHORT = { st: 'saint', ste: 'sainte', mt: 'mount' };
const set = (s) => new Set(s.split(/\s+/).filter(Boolean));
const words = (s) => fold(String(s ?? '')).replace(/['’`]s\b/g, 's').replace(/['’`]/g, ' ').split(/[^a-z0-9]+/).filter(Boolean).map((w) => (Object.hasOwn(SHORT, w) ? SHORT[w] : w));

// Parts of a house's name that shops add or leave out.
const HOUSE = set(`chateau ch domaine domaines dom estate estates winery wineries vineyard vineyards cellar cellars wine wines cantina cantine tenuta
  tenute bodega bodegas azienda agricola weingut maison casa cave caves champagne family fattoria podere poderi vina castello marchesi marchese vigneto vigneti co company fattorie beni barone fils pere freres figli famille dinastia vinhos weinlaubenhof`);
// "Gripa Saint-Péray" is Domaine Bernard Gripa's: shops drop first names, or add one the label hasn't
// ("Franz Hirtzberger"). Not for surnames that several houses share: Moreau may be Alex, Bernard or Benoît.
const GIVEN = set(`agnes alain albert alberto aldo alessandro alexandre alfredo alois andre andreas angelo anne anthony antoine anton antonin antonio armand arnaud aurelio bartolo
  benedicte benjamin benoit bernard bernhard bertrand bruno carlo cecile cedric cesar charles chris christian christine christoph christophe claude damien daniel david
  denis didier dirk domenico dominique dorli edi edouard egly elena elio emilio emmanuel enrico eric ernst etienne eugene ezio fabio fabrice felix ferdinand fernand
  florian francesco francis franco francois francoise frantz franz frederic friedrich fritz gaston georg georges gerard gernot ghislaine giacomo gianfranco gianni
  gilles giovanni giuseppe guido gustave guy hannes hans heinrich helmut henri henry herve hippolyte hubert hugues isabelle ivan jacques jean jeanne jerome jm joao
  jochen joel johann jonathan jorge jose josef joseph juan jules julian julien julius karl kilian klaus kurt laurent leon leonce lionel louis luca lucas lucien ludovic
  ludwig luigi luis manuel marc marcel marco marie mario mark markus martin massimo mathieu matthias matthieu mauro max maxime michael michel miguel moritz nathalie
  nicola nicolas nino noel norbert odette odilon olek olivier paolo pascal patrick paul pavel pedro peter philip philippe pierre pio rainer ramon raphael raul raymond
  regis reinhold remi renato rene richard robert roberto rodolphe roger romain rudi sebastien sepp serge sergio silvano silvio simon stefan stefano stephane sybille
  sylvain sylvie theo thibaud thibault thierry thomas tomas tristan txomin ulysse umberto uwe veronique victor vincent vittorio walter wilhelm willi winfried wolfgang
  xavier yann yannick yves yvon`);
const SHARED = set(`bouchard jaboulet alessandria amiot arroyo arthur bachelet becker bergaglio berlucchi bianco black boillot boisson bonneau bosca bouley breton bridge buisson burgaud cailbourdin
  carillon cesari chandon chave chavy clair clerget clusserath coche colin collet confuron conterno corino cotat couly crochet defaix diebolt drouhin dugat duplessis
  emile faurie felluga fevre foley fournier gagnard gallo garcia gassier germain gilbert girard girardin giraud gonet gros haart hall heidsieck henriot hidalgo hill
  huber hudelot jadot jobard juillot keller krug kuhn lafarge lafon lafond lambert lamy landi lapierre lassalle latour lauer leccia leclerc leflaive legras leroux
  leroy liger lignier lopez lorenzo lurton lynch magnien maillet maria marin martinez martini martray mascarello masson mellot meyer michel millot molino moncuit
  mondavi moreau morey mosbacher moser muga mugneret mugnier muller negri noellat ogier paillard palacios paris pato perez pernot perrier perrin peters pichler pichon
  pillot pinard pira pithon prieur principe prum quenard raimbault reverdy ricci riffault rinaldi rion rivera road robin rocca rock roederer roger rojo romero
  rossignol rosso rouget rousseau sanchez scott shaw simcic sipp smith stone swan taylor tissot torres trapet usseglio vacheron vernay vietti villa voerzio weil weiss
  white wood young`);
// The short name shops use, by a word or two of the full one.
const SHORTER = ['gernot heike heinrich>heinrich', 'andre mireille tissot>tissot', 'bassermann jordan>bassermann jordan', 'fratelli tedeschi>tedeschi', 'daniel martine barraud>barraud', 'anne marie jean marc vincent>jean marc vincent',
  'feudi san marzano>san marzano', 'guido berlucchi>berlucchi', 'leo hillinger>hillinger', 'celler mas alta>mas alta', 'corinne jean pierre grossot>grossot', 'cooperatives samos>samos', 'attilio contini>contini',
  'gianfranco soldera>soldera', 'schug carneros>schug', 'chloe collection>chloe', 'bonterra organic>bonterra', 'quinta nova>quinta nova', 'porvenir cafayate>porvenir', 'francis ford coppola>coppola', 'hazlitt 1852>hazlitt',
  'woodbridge robert mondavi>woodbridge', 'barbatella>barbatella', 'alice bonaccorsi>bonaccorsi', 'andre figuiere>figuiere', 'jerzu>jerzu', 'lacaussade>lacaussade', 'hermanos sastre>sastre', 'lorenzo accomasso>accomasso',
  'fayolle fille>fayolle', 'antonelli san marco>antonelli', 'terredora paolo>terredora', 'emile cheysson>cheysson', 'quinta covela>covela', 'wiese krohn>krohn', 'tosti 1820>tosti', 'pina napa>pina', 'ovid napa>ovid',
  'wynns coonawarra>wynns', 'saint urbans hof>urbans hof', 'clos triguedina>triguedina', 'adega pegoes>pegoes'].map((x) => x.split('>').map((y) => y.split(' ')));
const shorter = (producer) => SHORTER.find(([full]) => full.every((w) => producer.includes(w)))?.[1] || null;
function surname(own) {
  const i = own.findIndex((w) => !GIVEN.has(w));
  return i > 0 && own[i].length > 3 && !SHARED.has(own[i]) ? own.slice(i) : null;
}
const LITTLE = set('the and of de du des d la le les l il lo i gli di del della dei delle da y e et el los las a au aux in by von van zu no n s ried');
// Can appear in any title without making it another wine.
const PLAIN = set(`red white rouge blanc bianco rosso tinto vino vin blend proprietary proprietaire table bottle btl each standard default title label
  usa us united states america american california ca washington wa oregon or france french italy italian spain spanish portugal germany german australia australian
  austria argentina chile grown cv new zealand south africa ava aoc aop doc docg docga igt igp do doca dop
  pts pt points point rated rating wa ws we wine spectator advocate enthusiast vinous suckling dunnuck parker galloni decanter jeb james
  organic biodynamic vdp dac new arrival sale special offer limited edition rare in stock nv non vintage ml net valley county bx inc vyds 1otw otw qba confezione vinho weiss wein weisswein rotwein
  available regular ea botella annee bio delivery vqa rrv weinguter`);
const BORDEAUX_PLAIN = set('bourgeois exceptionnel grand vin cru classe classes 1er premier 2eme deuxieme 3eme troisieme 4eme quatrieme 5eme cinquieme growth bordeaux left right bank');
// Say how good, not which wine: never enough by themselves.
const CLASS_WORDS = set('grand cru 1er premier gran reserva riserva reserve classico superiore brut rose rosato rouge rosso blanc bianco vieilles vignes old vine vines cuvee vintage port selection');
// Wider places: fine if the wine is from there, or if nobody said where it is from.
const REGIONS = set(`napa valley sonoma county coast north central mendocino monterey santa barbara lake paso robles columbia willamette bordeaux burgundy bourgogne rhone
  loire alsace champagne provence languedoc beaujolais tuscany toscana piedmont piemonte veneto sicily sicilia rioja ribera duero priorat douro mosel barossa mclaren vale marlborough mendoza`);
const GRAPES = { cabernet: 'cabernet', cab: 'cabernet', cabs: 'cabernet', merlot: 'merlot', franc: 'franc', pinot: 'pinot', noir: 'noir', gris: 'gris', grigio: 'gris', chardonnay: 'chardonnay', chard: 'chardonnay',
  zinfandel: 'zinfandel', zin: 'zinfandel', syrah: 'syrah', shiraz: 'syrah', grenache: 'grenache', garnacha: 'grenache', mourvedre: 'mourvedre', monastrell: 'mourvedre', riesling: 'riesling',
  sangiovese: 'sangiovese', nebbiolo: 'nebbiolo', barbera: 'barbera', dolcetto: 'dolcetto', tempranillo: 'tempranillo', malbec: 'malbec', petit: 'petit', petite: 'petite', verdot: 'verdot', sirah: 'sirah',
  semillon: 'semillon', viognier: 'viognier', chenin: 'chenin', gewurztraminer: 'gewurztraminer', carignan: 'carignan', carignane: 'carignan', gamay: 'gamay', albarino: 'albarino', vermentino: 'vermentino',
  fiano: 'fiano', aglianico: 'aglianico', touriga: 'touriga', roussanne: 'roussanne', marsanne: 'marsanne', meunier: 'meunier', sauvignon: 'sauvignon', sauv: 'sauvignon', muscat: 'muscat', moscato: 'muscat', cs: 'cabernet', pn: 'pinot' };
// More about a wine that is already named by a word of its own ("Right Bank, Oak Knoll District").
const ABOUT = set('cuvee meritage gsm monopole monopol old vine vines vieilles vignes unfiltered');
const DOSAGE = set('sparkling extra zero dry nature sec dosage grand premier cru methode traditionnelle traditionelle'); // of a sparkling wine with a name of its own
/** Two ways of writing one thing, as one. */
const alike = (s) => s.replace(/\bc\.?v\.?n\.?e\b\.?|\bcune\b/g, 'cvne').replace(/\bv\.?\s?o\.?\s?r\.?\s?s\b\.?/g, 'vors').replace(/\bv\.\s?o\.\s?s\b\.?/g, 'vos')
  .replace(/\b(\d\d)\s*-?\s*(?:years?|yrs?|y\.?o|anos|anni|jahre)\b\.?(?:[\s-]*old\b)?/g, '$1 year old').replace(/\bgrosses gewachs\b/g, 'gg').replace(/\bpetite? syrah\b/g, 'petite sirah');
/** Whether two words are one letter apart: one changed, or one more. A last vowel (Marchese, Marchesa) is another word. */
function nearly(a, b) {
  if (a[0] !== b[0] || Math.abs(a.length - b.length) > 1 || a === b) return false;
  let i = 0;
  while (a[i] === b[i]) i++;
  if (i >= Math.min(a.length, b.length) - 1) return false;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || a.slice(i) === b.slice(i + 1);
}
// Real words a letter apart: neither is the other misspelt.
const REAL = set(`griffons griffins pavillon papillon heritage hermitage chambertin chamberlin combottes combettes chaillots chaillets chaillees vignottes vignettes perrieres pierrieres
  fremiets fremiers attitude altitude touraine tourtine vignolle vignoble geisberg gaisberg calcaire calvaire calcario calvario rotenberg rothenberg rosenberg revolution redvolution resolution
  contessa conteisa cristina christina catarina catalina caterina castello castillo casanova casanuova hallberg hollberg christins christians christine christiane kollmutz kollmitz`);
/** A shop's misspelling of a long word in the wine's name ("Traditionelle", "Schartzhofberger"), put right. */
function respell(t, s) {
  const long = t.must.filter((w) => w.length > 7 && !CLASS_WORDS.has(w) && !/\d/.test(w) && !s.includes(w));
  if (!long.length) return s;
  return s.replace(/\b[a-z]{7,}\b/g, (w) => (t.said.has(w) || t.place.has(w) || REAL.has(w) || CLASS_WORDS.has(w) || GRAPES[w] ? w : long.find((m) => nearly(m, w)) || w));
}
const NAPA_SONOMA = /\b(?:oak knoll|howell mountain|rutherford|oakville|yountville|(?:st|saint) helena|calistoga|atlas peak|(?:mt|mount) veeder|coombsville|stags leap|diamond mountain|spring mountain|dry creek|alexander|russian river|knights|chalk hill|sonoma mountain|moon mountain)(?: district| valley)?\b/g;
// Famous enough that shops leave out the house, or the house out of the name.
const ALONE = `dom perignon|sassicaia|tignanello|solaia|ornellaia|masseto|cristal|casillero del diablo|marques de casa concha|gato negro|castillo de molina|root 1|saint felicien
  |porta da ravessa|marques de marialva|condado de haza|condado de oriza|thomas barton|vina pomal|vina zaco|castillo de monseran|monasterio de las vinas|baltasar gracian|porcupine ridge|wolftrap
  |rocca sveva|casal mendes|frei joao|indian wells|conde de vimioso|il pumo|cartuxa|pera manca|foral de evora|scala coeli|la guita|don simon seleccion|pata negra|lancers|loios|jose de sousa
  |pasmados|periquita|nine hats|angeline|finca valpiedra|vina bujanda|mateus|quinta dos carvalhais|silk spice|silk and spice|altano|scaia|nozzole|contino|villa doluca|moss roxx|vina albali|mucho mas
  |clos du marquis|vina real|castillo ygay|pillar box|tres bagos|royal oporto|porca de murca|dom martinho|monte velho|grao vasco|ponte das canas|heredad ugarte|lorinon|lady langoa
  |varanda do conde|treana|terras do po|donna marzia`.split(/\s*\|/);

// What shops add to a house's name or to all its wines: Hartford Family's label says Hartford Court.
const ALSO = [['hess', /\bhess collection\b/g], ['hartford', /\bhartford court\b/g], ['lustau', /\bemilio\b/g], ['blankiet', /\bparadise hills(?=.*\b(?:rive droite|prince of hearts)\b)/g],
  // One wine, whose label says more than its name here; the third is what else must be in the title.
  ['lumina', /\bruffino\b/g], ['cakebread', /\btwo creeks\b/g, 'anderson'], ['kistler', /\bnatalie\b/g, 'silver'], ['dumol', /\bisobel\b/g, 'heintz'], ['ecole', /\bseven hills\b/g, 'perigee'],
  ['antinori', /\bbraccesca\b/g, 'bramasole'], ['gagliardo', /\bfallegro\b/g], ['pojer', /\bpalai\b/g], ['cour', /\b(?:jean louis )?dutraive\b/g], ['latour', /\bchameroy\b/g], ['nyetimber', /\bdemi\b/g, 'cherie'],
  ['garzon', /\breserva\b/g, 'albarino'], ['girlan', /\briserva\b/g, 'flora'], ['duseigneur', /\bantares\b/g], ['ganuza', /\breserva\b/g, 'fincas'], ['fantino', /\b(?:vigna )?pressenda\b/g], ['mikulski', /\bmilieu\b/g],
  ['lallier', /\br\W?0?\d\d\b/g]];

// Bottles in the pack as a variant of its own: "750ml / 12 / 2021".
const PACK_COUNT = /\/\s*(?!0?1\s*\/)\d{1,2}\s*\//;
const PACK = /\b(?:(?!1\b)\d{1,2}\s*\/|\d+\s*-?\s*(?:pack|pk|packs|bottles|btls|btl|bottle)\b|\d+\s*x\s*\d*|x\s*\d+\b|case|cases|vertical|horizontal|gift|set|sets|bundle|assortment|assorted|mixed|dozen|cajas?|cartone|karton|caisse|probierpaket|sampler|trio|duo|library collection|lot of|pack)\b/;
const NOT_WINE = /\b(?:glass|glasses|decanters?|corkscrew|candle|shirt|hat|book|poster|tasting|ticket|event|dinner|card|empty|futures?|en primeur|whiske?y|bourbon|scotch|cognac|vodka|gin|rum|tequila|beer|cigars?|membership|club|preorder|deposit)\b/;
const NO_ALCOHOL = /(?:^|\s)0(?:[.,]0)?\s?%|\b(?:alcohol[\s-]*(?:free|removed)|(?:non|zero)[\s-]*alcohol(?:ic)?|de-?alcoholi[sz]ed|alkoholfrei)\b/;
// A shop's option for one ordinary bottle, in its words: "Bottle", "Single Bottle", "BOTT", "Botella 750ml", "RRP".
const ONE_BOTTLE = /^(?:(?:1|one|single|standard|individual|per|by(?: the)?)\s*(?:x\s*)?)*(?:bottles?(?:\s*\(s\))?|bott|btl|bouteille|botella|bottiglia|flasche|garrafa|unit|rrp|single|standard|each)?[\s,(-]*(0?[.,]75\d?\s*l|75\s*cl|750\s*ml)?\s*\)?$/i;
const optionText = (variant) => (/^default title$/i.test(variant) ? '' : String(variant).split(/\s+\/\s+/).map((x) => { const one = x.trim().match(ONE_BOTTLE); return one ? one[1] || '' : x; }).filter(Boolean).join(' / '));
/** Mark-up out, and "lt. 0.75", "D.O.C.G." and "N.V." as others write them. */
const plainText = (x) => String(x).replace(/<[^>]*>/g, ' ').replace(/\blt?\.?\s*(\d[.,]\d+)(?!\d|\s*[cm]?l)/gi, ' $1 l ').replace(/\bd\.\s?o\.\s?c\.(?:\s?g\.)?/gi, ' docg ').replace(/\bn\.v\./gi, 'nv');
const FLAWED = /\b(?:damaged?|stained?|torn|soiled|scuffed|nicked|signed|autographed|etched|engraved|low fill|low shoulder|mid shoulder|bin soiled|missing label|no label)\b/;

/** Bottle size in ml named in some text: 0 if none, -1 if it names several. */
export function sizeIn(text) {
  const s = fold(text);
  const found = new Set();
  for (const m of s.matchAll(/(\d+(?:[.,]\d+)?)\s*-?\s*(ml|cl|ltr|lt|liters?|litres?|l)\b/g)) {
    const n = Number(m[1].replace(',', '.'));
    found.add(Math.round(n * (m[2] === 'ml' ? 1 : m[2] === 'cl' ? 10 : 1000)));
  }
  if (/\bdouble[\s-]*(?:magnum|mag)\b/.test(s)) found.add(3000);
  else if (/\b(?:magnums?|mag)\b/.test(s)) found.add(1500);
  if (/\b(?:half|375|demi[\s-]*(?:bouteille|bottle|btl))\b/.test(s)) found.add(375);
  if (/\b(?:split|187)\b/.test(s)) found.add(187);
  if (/\b(?:jeroboam|rehoboam|methuselah|imperial|salmanazar|balthazar|nebuchadnezzar)\b/.test(s)) found.add(3001); // sizes differ by region: never a match
  return found.size > 1 ? -1 : [...found][0] || 0;
}
const SIZE_WORDS = /\b\d+(?:[.,]\d+)?\s*-?\s*(?:ml|cl|ltr|lt|liters?|litres?|l)\b|\b(?:double|magnums?|mag|half|375|750|split|187)\b/g;
const SCORES = /\b(?:w&s|w & s|d|s|a|rp|ws|we|jd|js|vm|v|ag|wa|jr|jg|bh|dec|jh|wk|ck|ne|wi|cg|aw|ta|st|wsw)\s?-?\s?(?:8|9)\d\+?(?!\d)|\b(?:8\d|9\d|100)\s?\+?\s?-?\s?(?:pts?|points?|rated)?\b(?!\d)/g;

const yearsIn = (s) => (s.match(/\b(?:1[89]|20)\d\d\b/g) || []).map(Number);

/** What to look for, worked out once per wine; null if there is too little to be sure of a match. */
export function wineTerms(wine) {
  const producer = words(wine.producer);
  const name = words(alike(fold(wine.name)));
  const place = new Set(words(`${wine.appellation || ''} ${wine.region || ''} ${wine.country || ''}`));
  let own = producer.filter((t) => !HOUSE.has(t) && !LITTLE.has(t));
  // "M. Chapoutier" is often just "Chapoutier"; "J Vineyards" is all there is.
  if (own.some((t) => t.length > 1)) own = own.filter((t) => t.length > 1);
  if (!own.length) return null;
  const bare = shorter(producer) || surname(own);
  const grape = (t) => GRAPES[t];
  const cuvee = name.filter((t) => !grape(t) && !LITTLE.has(t) && !producer.includes(t) && !['red', 'white', 'wine', 'blend', 'proprietary', 'estate', 'nv', 'valley', 'county'].includes(t));
  // A broad region in the name ("Napa Valley Cabernet") may be left out of a title; a district may not.
  const bordeaux = place.has('bordeaux');
  const appellation = new Set(words(wine.appellation));
  let must = cuvee.filter((t) => (!REGIONS.has(t) || t === 'coast') && !(bordeaux && BORDEAUX_PLAIN.has(t)) && !(/^red$/i.test(wine.type) && ['rouge', 'tinto'].includes(t)));
  // "Côte-Rôtie La Mouline": La Mouline says it all. A Bordeaux château's name says it without the
  // commune; but "Puligny-Montrachet" or "Howell Mountain" alone is what tells a house's wines apart.
  const beyond = must.filter((t) => !appellation.has(t) && !CLASS_WORDS.has(t));
  if (beyond.length || bordeaux) must = must.filter((t) => !appellation.has(t) && !/^(?:1er|premier)$/.test(t));
  // "Cuvée Marie" is also just "Marie".
  if (beyond.some((w) => w !== 'cuvee')) must = must.filter((w) => w !== 'cuvee');
  // "Walker Hill Vineyard" is also just "Walker Hill".
  if (must.some((w) => !/^vineyards?$/.test(w) && !CLASS_WORDS.has(w))) must = must.filter((w) => !/^vineyards?$/.test(w));
  const alone = ALONE.find((a) => ` ${name.join(' ')} `.includes(` ${a} `) || ` ${producer.join(' ')} `.includes(` ${a} `));
  return {
    own, must, alone, bare,
    // "d'Arenberg", "l'Ecole": what comes before the apostrophe, by the word after it.
    owners: new Set([...fold(`${wine.producer || ''} ${wine.name || ''}`).matchAll(/([a-z]{2,})['’`]s\b/g)].map((m) => `${m[1]}s`)), // "Frog's" → frogs
    elided: new Map([...fold(`${wine.producer || ''} ${wine.name || ''}`).matchAll(/\b([a-z]{1,5})['’`]([a-z]{2,})/g)].map((m) => [m[2], m[1]])),
    named: beyond.length > 0 || !!alone,
    wideNapa: /^(?:napa|sonoma) (?:valley|county|coast)$/i.test(wine.appellation || ''),
    // "Château Margaux": the house is named after a place, so "Margaux" by itself proves nothing.
    placeName: own.every((t) => words(wine.appellation).includes(t) || REGIONS.has(t)),
    producer, name,
    said: new Set([...producer, ...name]),
    place,
    grapes: new Set(name.map(grape).filter(Boolean)),
    allGrapes: new Set([...name, ...words(wine.varietal)].map(grape).filter(Boolean)),
    grapeWords: new Set(String(wine.varietal || '').split(',').length < 3 ? words(wine.varietal) : []), // those GRAPES doesn't know: Vranec, Plavec; one of a blend's many is another wine
    district: words(wine.appellation).filter((t) => !REGIONS.has(t) && !LITTLE.has(t)),
    bordeaux,
    type: String(wine.type || '').toLowerCase(),
    vintage: Number(wine.vintage) || 0,
    sizeMl: Number(wine.sizeMl) > 0 ? Math.round(Number(wine.sizeMl)) : 750,
  };
}

// Shops' searches take words as they are written, so ask for every way of writing one: "saint" finds no
// "St.", and "arenberg" no "d'Arenberg".
const SPELLED = new Map(Object.entries({ saint: ['st'], sainte: ['ste'], mount: ['mt'], premier: ['1er'], '1er': ['premier'], syrah: ['shiraz'], grenache: ['garnacha'], gris: ['grigio'], mourvedre: ['monastrell'], muscat: ['moscato'], carignan: ['carignane'], cvne: ['cune'], year: ['years', 'anos', 'anni', 'yr', 'yo'], vors: ['30'], vos: ['20'] }));
function anySpelling(t, word) {
  const ways = [word, ...(SPELLED.get(word) || [])];
  if (t.elided.has(word)) ways.push(`${t.elided.get(word)}'${word}`);
  if (t.owners.has(word)) ways.push(`${word.slice(0, -1)}'s`);
  return ways.length > 1 ? `(${ways.join(' OR ')})` : word;
}
const query = (t, list) => [...new Set(list.filter(Boolean).flatMap((w) => String(w).split(' ')))].filter((w, _, all) => !(w === 'old' && all.includes('year'))).map((w) => anySpelling(t, w)).join(' ');

const brandWords = (s) => s.split(' ').filter((w) => !LITTLE.has(w));

/** The search text for the shops: the words any title of this wine must have. */
export function searchText(t, { vintage = true } = {}) {
  const must = t.alone ? [...brandWords(t.alone), ...t.must] : [...(t.bare || t.own), ...t.must];
  return query(t, [...must, ...(t.must.length && !t.alone ? [] : [...t.grapes].slice(0, 1)), vintage && t.vintage]);
}

/** Its own store's search: without the winery's name, which most of its titles don't have. */
function ownSearch(t, vintage) {
  const about = [...new Set([...t.must, ...(t.must.length ? [] : [...t.grapes].slice(0, 1))])];
  return query(t, [...(about.length ? about : t.own), vintage && t.vintage]);
}

const ownVariables = (t) => ({ q: ownSearch(t, true), any: ownSearch(t, false), n: 25, m: 60 });

/** Marks a price from the winery itself in its source's name. */
export const AT_WINERY = ' (the winery)';
export const wineryNames = () => [...new Set([...Object.values(WINERIES).flatMap(housesOf), ...Object.values(FEEDS)])].sort((a, b) => a.localeCompare(b));
export const houseKey = (s) => words(s).filter((w) => !HOUSE.has(w) && !LITTLE.has(w)).sort().join(' ');
const housesOf = (w) => (typeof w === 'string' ? [w] : Object.values(w));
/** The winery's own store: its host, or null. */
export function wineryOf(wine) {
  const key = houseKey(wine.producer);
  // Stags' Leap Winery, not Stag's Leap Wine Cellars.
  if (!key || (key === 'leap stags' && !words(wine.producer).includes('winery'))) return null;
  return Object.keys(WINERIES).find((h) => housesOf(WINERIES[h]).some((x) => houseKey(x) === key)) || null;
}

const COUNTRY = { england: 'uk', 'united kingdom': 'uk', wales: 'uk', 'united states': 'usa', us: 'usa' };
const countryKey = (s) => { const k = words(s).join(' '); return COUNTRY[k] || k; };
const HOMES = new Map(Object.entries(WINERIES_ABROAD).flatMap(([place, list]) => Object.entries(list).map(([host, name]) => [`${countryKey(place)}|${houseKey(name)}`, { host, name }])));
/** Its own store in another country, { host, name } or null. The country must match: names repeat. */
export const wineryAbroad = (wine) => HOMES.get(`${countryKey(wine.country)}|${houseKey(wine.producer)}`) || null;

/** Is this title this wine? '' if so, else why not (for tests and tuning). */
export function titleProblem(t, title, variant = '') {
  const variantText = plainText(optionText(variant));
  title = plainText(title);
  const raw = `${title} ${variantText}`;
  const s = respell(t, ` ${alike(fold(raw)).replace(/['’`]s\b/g, 's').replace(/['’`]/g, ' ')} `);
  const packy = s.replace(/\b\d+(?:[.,]\d+)?\s*(?:ml|cl|l)\b/g, ' ').replace(/\b(?:1[89]|20)\d\d\b(?=\s*(?:bottle|btl))/g, ' '); // "2025 Bottle" is a year
  if (PACK_COUNT.test(packy)) return 'pack';
  if (PACK.test(packy) && !/\b1\s*(?:bottle|btl|pack)\b/.test(packy)) return 'pack';
  if ((s.match(new RegExp(NOT_WINE, 'g')) || []).some((w) => !t.said.has(w))) return 'not a bottle of wine'; // but Chicken Dinner Red is
  if (NO_ALCOHOL.test(s) && !t.said.has('alcohol') && !t.said.has('0')) return 'without alcohol';
  if (FLAWED.test(s)) return 'flawed or signed bottle';
  // Moët Impérial and CVNE Imperial are wines, not the six-litre bottle.
  const big = (x) => sizeIn(t.said.has('imperial') ? fold(x).replace(/\bimperial\b/g, ' ') : x);
  const sizes = new Set([big(variantText), big(title)].filter(Boolean));
  const size = sizes.size > 1 ? -1 : [...sizes][0] || 750;
  if (size !== t.sizeMl) return `size ${size}`;
  const years = [...new Set(yearsIn(s))].filter((y) => y === t.vintage || !t.said.has(String(y)));
  if (t.vintage ? years.length !== 1 || years[0] !== t.vintage : years.length) return `vintage ${years.join(', ') || 'missing'}`;

  const has = new Set(words(s.replace(SIZE_WORDS, ' ')));
  const lacks = (list) => list.filter((w) => !has.has(w) && !(w.length > 3 && has.has(`${w}s`)));
  if (t.alone ? lacks(brandWords(t.alone)).length : lacks(t.bare || t.own).length) return 'producer';
  // Ravines isn't Ravine, though "Duckhorn's Merlot" is Duckhorn.
  const main = t.bare || t.own;
  if (!t.alone && main.length === 1 && !has.has(main[0]) && !fold(raw).replace(/[’`]/g, "'").includes(`${main[0]}'s`)) return 'producer';
  const telling = t.must.some((w) => !CLASS_WORDS.has(w) && !t.place.has(w)); // a cuvée or vineyard, which says it as well
  if (t.placeName && !telling && !new RegExp(`\\b${t.producer.map((p) => (p === 'chateau' ? '(?:chateau|ch)' : p)).join('\\W+')}\\b`).test(s)) return 'only the place';
  // Houses that share a name: Domaine and Maison Leroy, Stag's Leap Wine Cellars and Stags' Leap Winery.
  const said = (w) => t.producer.includes(w);
  const kinds = ['domaine', 'maison', 'chateau'];
  // Chanson and Valette call themselves both.
  const other = ['chanson', 'valette'].includes(t.own[0]) ? ['chateau'] : kinds;
  if (other.some((k) => has.has(k) && !said(k) && !t.place.has(k)) && kinds.some(said) && !kinds.some((k) => has.has(k) && said(k))) return 'another house';
  if (t.own.join(' ') === 'alamos' && /\blos alamos\b/.test(s)) return 'another house'; // a valley in Santa Barbara
  if (/\bextra (?:trocken|dry)\b/.test(s) && !t.said.has('extra') && ['trocken', 'dry'].some((w) => t.said.has(w))) return 'also says extra';
  if (t.own.join(' ') === 'stags leap' && has.has('winery') !== said('winery')) return 'another house';
  if (/\bgrands? echezeaux\b/.test(s) && !t.said.has('grands')) return 'another grand cru';
  const itsOwn = t.must.includes('grand') && !t.place.has('chablis') && !t.place.has('alsace'); // the vineyard is the appellation
  const spared = (w) => (w === 'vors' && /\b30 year old\b/.test(s)) || (w === 'vos' && /\b20 year old\b/.test(s)) || (w === 'superiore' && has.has('cartizze')) || (w === 'frasqueira' && !!t.vintage) || (w === 'rutherglen' && t.must.length > 1) || ((telling || itsOwn) && (t.place.has('burgundy') || t.place.has('alsace')) && /^(?:grand|cru|1er|premier)$/.test(w) && !(t.must.includes('grand') && (has.has('1er') || has.has('premier')))) // Corton Renardes can only be Grand Cru
    // "Bockstein Kabinett" is the Ockfener Bockstein: the vineyard says the village.
    || (t.place.has('germany') && w === t.name[0] && /^.{4,}er$/.test(w) && t.must.some((x) => x !== w && x.length > 4 && !CLASS_WORDS.has(x) && !/^(?:kabinett|spatlese|auslese|trocken|feinherb|eiswein|beerenauslese|trockenbeerenauslese|erste|lagen?|alte|reben)$/.test(x)))
    || (w === 'blanc' && t.grapes.has('sauvignon') && !t.grapes.has('cabernet') && has.has('sauvignon') && !has.has('cabernet'));
  const missing = (t.alone ? lacks(t.must.filter((w) => !t.alone.split(' ').includes(w))) : lacks(t.must)).filter((w) => !spared(w));
  if (missing.length) return `without ${missing.join(' ')}`;
  // Second wines are "X du Château Y".
  if (/\b(?:du|de|of) (?:chateau|ch|domaine)\b/.test(s) && !/\b(?:du|de|of) (?:chateau|domaine)\b/.test(` ${t.producer.join(' ')} ${t.name.join(' ')} `)) return 'second wine';

  // ... or "Echo de Lynch-Bages", "St-Estèphe de Calon-Ségur".
  const of = new RegExp(`\\bd(?:e|es|u)?\\W+(?:l[ae]s?\\W+)?${t.own[0]}\\b`);
  if (t.bordeaux && of.test(s.replace(/\b(?:chateau|ch) d(?:es?|u)?\W+/g, ' chateau ')) && !of.test([...t.producer, ...t.name].join(' '))) return 'second wine';

  // A sweet-wine château's "Bordeaux" is its dry white or its red.
  if (t.bordeaux && t.type === 'dessert' && has.has('bordeaux') && lacks(t.district).length) return 'plain Bordeaux';

  const grapes = new Set([...has].map((w) => GRAPES[w]).filter(Boolean));
  if (t.grapes.size) {
    // The wine is known by its grape, so the title must say it ("Cabernet" is enough for Cabernet Sauvignon).
    const need = [...t.grapes].filter((g) => !(g === 'sauvignon' && t.grapes.has('cabernet')));
    // A numbered bin says it without the grape.
    if (need.some((g) => !grapes.has(g)) && !t.must.some((w) => /^\d{3}$/.test(w))) return 'grape missing';
  }
  for (const g of grapes) if (!t.allGrapes.has(g) && !t.said.has(g) && !(g === 'sauvignon' && t.allGrapes.has('cabernet'))) return `grape ${g}`;

  const colour = { rose: 'ros', rosato: 'ros', rosado: 'ros', blanc: 'white', bianco: 'white', blanco: 'white', branco: 'white', white: 'white', rouge: 'red', rosso: 'red', red: 'red', tinto: 'red' };
  const bubbly = t.type.startsWith('spark');
  const hue = bubbly && telling ? new Set(words(s.replace(/\bblanc de (?:blancs?|noirs?)\b/g, ' '))) : has; // more about it, not another wine
  for (const [w, c] of Object.entries(colour)) {
    if (hue.has(w) && !t.said.has(w) && !t.type.startsWith(c)) return `colour ${w}`;
  }
  // A plain varietal from a district ("Howell Mountain") isn't the house's regional bottling.
  const region = [...has].some((w) => REGIONS.has(w) && w !== 'valley');
  if (!t.must.length && t.grapes.size && t.district.length && region && lacks(t.district).length) return 'wider region';

  // "California Cabernet Sauvignon" is a house's cheaper line, not its Napa Valley one.
  if (t.wideNapa && /\bcalifornia (?:cabernet|merlot|chardonnay|pinot|sauvignon|zinfandel|red)\b/.test(s) && !t.said.has('california') && ![...has].some((w) => w !== 'california' && t.place.has(w))) return 'wider region';

  let told = s.replace(/\bbordeaux(?:[ -]style)? blend\b/g, ' ');
  if (t.named && t.wideNapa) told = told.replace(NAPA_SONOMA, ' ');
  if (t.place.has('burgundy')) told = told.replace(/\bcotes? de (?:nuits|beaune)\b(?!\W+vill)/g, ' ');
  for (const [own, also, along] of ALSO) if (t.own.includes(own) && (!along || has.has(along))) told = told.replace(also, ' ');
  if (t.type.startsWith('fort')) told = told.replace(/\b(?:porto?|sherry|madeira|jerez)\b/g, ' ');
  if (bubbly) told = told.replace(telling ? /\b(?:blanc de (?:blancs?|noirs?)|sparkling)\b/g : /\bsparkling\b/g, ' ');
  if (!SHARED.has(main[0])) told = told.replace(new RegExp(`((?:\\b[a-z]+\\W+){0,2})\\b${main[0]}\\b(?:,\\W*([a-z]+)\\b)?`, 'g'), (m, a, b) => `${words(a).filter((w) => !GIVEN.has(w)).join(' ')} ${main[0]} ${b && !GIVEN.has(b) ? b : ''} `);
  if (t.must.includes('kalon')) told = told.replace(/\bbeckstoffer\b/g, ' ');
  // Dry, as a named single-vineyard Riesling without a sweetness level is.
  if (t.named && !/\b(?:kabinett|spatlese|auslese|beerenauslese|trockenbeerenauslese|eiswein|feinherb)\b/.test(t.name.join(' '))) told = told.replace(/\b(?:trocken|dry)\b/g, ' ');
  if (t.must.includes('trocken')) told = told.replace(/\bdry\b/g, ' ');
  // "Otima 10" is a ten-year-old tawny.
  if (t.type === 'fortified') told = told.replace(/\b(\d\d) year old\b(?: tawny\b)?/g, (m, n) => (t.said.has(n) ? ' ' : m));
  if (t.must.includes('vors')) told = told.replace(/\b30 year old\b/g, ' ');
  if (t.must.includes('vos')) told = told.replace(/\b20 year old\b/g, ' ');
  const rest = words(told.replace(/\b1\s*(?:\/|(?=bottle|btl)|x\s*\d+(?:[.,]\d+)?\s*[cm]?l\b)/g, ' ').replace(SIZE_WORDS, ' ').replace(SCORES, ' ')).filter((w) => !t.said.has(w) && !t.place.has(w) && !LITTLE.has(w) && !HOUSE.has(w) && !PLAIN.has(w) && !t.grapeWords.has(w)
    && !GRAPES[w] && !colour[w] && !(w.length > 4 && w.endsWith('s') && t.said.has(w.slice(0, -1))) && !(t.named && ABOUT.has(w)) && Number(w) !== t.vintage && !(w.length === 2 && Number(w) === t.vintage % 100)
    && !(t.bordeaux && BORDEAUX_PLAIN.has(w)) && !(w === 'brut' && bubbly) && !(bubbly && telling && DOSAGE.has(w)) && !(!t.place.size && REGIONS.has(w)) && !(t.alone && ['moet', 'chandon', 'antinori', 'guido', 'san', 'roederer', 'louis', 'bolgheri', 'brut'].includes(w)));
  if (/^\s*(?:\d+\s*)?y d/.test(s) && !t.said.has('y')) return 'also says y'; // "Y" is Yquem's dry wine
  return rest.length ? `also says ${rest.join(' ')}` : '';
}

const median = (sorted) => {
  const m = sorted.length >> 1;
  return sorted.length % 2 ? sorted[m] : Math.round((sorted[m - 1] + sorted[m]) * 50) / 100;
};
const FAR = 2.2; // times dearer or cheaper than the rest: another wine, or a mistake

/** In its own store a wine is told apart from the house's others by less than in a shop. */
function houseProblem(t, title) {
  const has = new Set(words(title));
  // Stags' Leap Winery's "The Leap" isn't its plain Cabernet.
  const part = t.own.filter((w) => has.has(w));
  if (part.length === 1 && t.own.length > 1 && !t.name.includes(part[0])) return `also says ${part[0]}`;
  // "The Prisoner" is a blend, "The Prisoner Cabernet Sauvignon" another wine.
  if (t.name.length && !t.must.length && !t.grapes.size && [...has].some((w) => GRAPES[w])) return 'names a grape';
  if (t.name.includes('estate') && !has.has('estate')) return 'without estate';
  const from = t.name.filter((w) => REGIONS.has(w) && !['valley', 'county', 'coast'].includes(w));
  if (has.has('california') && from.length && !from.some((w) => has.has(w))) return 'wider region';
  return '';
}
const problem = (t, l) => (l.house ? houseProblem(t, l.title) || titleProblem(t, `${l.house} ${l.title}`, l.variant) : titleProblem(t, l.title, l.variant));

// No shop has this vintage: the very same wine in others, or sold without saying which, tells roughly
// what it costs. Checked by hiding known prices and estimating them from the rest, for 220 wines and then
// 159 more. Vintages up to 3 years away were typically 13% out, and up to 6 years away 16 to 18% for a
// wine under $250. Rough, but as good as prices abroad: 7 to 9 years under $250 (22%) and 10 to 14 under
// $100 (23%); about half of those are within 25%. A dearer wine's other vintages, or older ones still,
// were 35 to 100% out. A listing without a vintage is a guide only for a recent wine under $100. Before
// 2000 age and rarity set the price, so nothing else says what it is.
const NEAR_FROM = 2000;
const NEAR_SPREAD = 2; // dearest to cheapest: more, and they say nothing about this one
const CHEAP = 100;
const DEAR = 250;
/** Vintages this many years away give only a rough guide, and the app says so. */
export const ROUGH_YEARS = 6;
const UNDATED_YEARS = 11; // a listing without a vintage is of a recent one

/** Offers for the same wine in other vintages, or undated ones: { offers, vintages, price } or null. */
function nearOffers(wine, t, listings, thisYear) {
  if (!(t.vintage >= NEAR_FROM)) return null;
  const terms = new Map(); // by vintage, 0 for none
  const found = [];
  for (const l of listings) {
    if (!sane(l)) continue;
    const [y = 0, ...more] = [...new Set(yearsIn(`${l.title} ${l.variant}`))].filter((x) => !t.said.has(String(x)));
    if (more.length || y === t.vintage || (y && (y < NEAR_FROM || Math.abs(y - t.vintage) > 14))) continue;
    if (!terms.has(y)) terms.set(y, wineTerms({ ...wine, vintage: y || '' }));
    if (!problem(terms.get(y), l)) found.push({ ...l, vintage: y });
  }
  const within = (years) => found.filter((l) => l.vintage && Math.abs(l.vintage - t.vintage) <= years);
  return estimate(within(3)) || estimate(within(6), DEAR)
    // Not when dated listings disagree or are dearer: one that doesn't say its vintage can't settle that.
    || (!within(6).length && t.vintage >= thisYear - UNDATED_YEARS ? estimate(found.filter((l) => !l.vintage), CHEAP) : null)
    || (!within(6).length ? estimate(within(9), DEAR) : null) || (!within(9).length ? estimate(within(14), CHEAP) : null);
}
/** The middle of each vintage's middle price; null if there is none, they disagree or it's over `max`. */
function estimate(listings, max = Infinity) {
  const best = new Map(); // by shop and vintage
  for (const l of listings) {
    const key = `${l.shop}|${l.vintage}`;
    if (better(l, best.get(key))) best.set(key, l);
  }
  let offers = agreeing([...best.values()]);
  if (offers.some((o) => o.inStock)) offers = offers.filter((o) => o.inStock);
  if (!offers.length) return null;
  offers.sort((x, y) => x.price - y.price);
  const vintages = [...new Set(offers.map((o) => o.vintage))].sort();
  const mids = vintages.map((y) => median(offers.filter((o) => o.vintage === y).map((o) => o.price))).sort((x, y) => x - y);
  const spread = vintages[0] ? mids.at(-1) / mids[0] : offers.at(-1).price / offers[0].price;
  const price = median(mids);
  return spread > NEAR_SPREAD || price >= max ? null : { offers, vintages, price };
}
/** Without those far from the rest: a case's price on a bottle, or another wine. */
function agreeing(offers) {
  if (offers.length < 3) return offers;
  const mid = median(offers.map((o) => o.price).sort((a, b) => a - b));
  return offers.filter((o) => o.price <= mid * FAR && o.price >= mid / FAR);
}
const sane = (l) => l.price >= 3 && l.price < 100_000 && l.currency === 'USD';
// One offer a shop, so that none counts twice: in stock first, then the cheapest.
const better = (l, prev) => !prev || (l.inStock && !prev.inStock) || (l.inStock === prev.inStock && l.price < prev.price);

/**
 * Listings → a price. `vintages` is set when none is for this vintage and the price is estimated
 * from those, `undated` when it is from listings that don't say their vintage: { price, low, high, currency, soldOut, vintages, undated, sources: [{title, url, publisher, price}] }, price null if there is none.
 */
export function priceFromListings(wine, listings, { thisYear = new Date().getFullYear() } = {}) {
  const none = { price: null, low: null, high: null, currency: 'USD', soldOut: false, vintages: null, undated: false, sources: [] };
  const t = wineTerms(wine);
  if (!t) return none;
  const byShop = new Map();
  for (const l of listings) {
    if (sane(l) && !problem(t, l) && better(l, byShop.get(l.shop))) byShop.set(l.shop, l);
  }
  // Agreement is judged on every offer, sold out or not: two that differ this much are two wines.
  let offers = [...byShop.values()].sort((a, b) => a.price - b.price);
  if (offers.length === 2 && offers[1].price > offers[0].price * FAR) {
    // Other vintages can tell which of the two is right.
    const usual = nearOffers(wine, t, listings, thisYear)?.price;
    offers = usual ? offers.filter((o) => o.price <= usual * 1.5 && o.price >= usual / 1.5) : [];
    if (offers.length !== 1) return none;
  }
  offers = agreeing(offers);
  const inStock = offers.some((o) => o.inStock);
  if (inStock) offers = offers.filter((o) => o.inStock);
  const near = offers.length ? null : nearOffers(wine, t, listings, thisYear);
  if (near) offers = near.offers;
  if (!offers.length) return none;
  const prices = offers.map((o) => o.price);
  return { price: near ? near.price : median(prices), low: prices[0], high: prices.at(-1), currency: 'USD', soldOut: !offers.some((o) => o.inStock), vintages: near?.vintages[0] ? near.vintages : null, undated: near?.vintages[0] === 0,
    sources: offers.slice(0, 10).map((o) => ({ title: o.title, url: o.url, publisher: o.house ? `${o.house}${AT_WINERY}` : o.from || SHOPS[o.shop] || MORE_SHOPS[o.shop] || (Object.hasOwn(ABROAD, o.shop) ? `${ABROAD[o.shop][0]} (${ABROAD[o.shop][1]})` : o.shop), price: o.price })) };
}

// ---------- Asking the shops ----------
async function askShop(shop, variables, { fetch: fetchFn, signal, timeoutMs }, houses = Object.hasOwn(WINERIES, shop) ? WINERIES[shop] : null, from = '') {
  const ctl = new AbortController();
  const stop = () => ctl.abort();
  if (signal?.aborted) stop();
  signal?.addEventListener('abort', stop, { once: true });
  const timer = setTimeout(stop, timeoutMs);
  try {
    const res = await fetchFn(`https://${shop}${API_PATH}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: QUERY, variables }),
      credentials: 'omit', referrerPolicy: 'no-referrer', signal: ctl.signal,
    });
    if (!res.ok) return null;
    const { exact, any } = (await res.json())?.data || {};
    if (!Array.isArray(exact?.nodes) || !Array.isArray(any?.nodes)) return null;
    const found = new Map([...any.nodes, ...exact.nodes].map((p) => [String(p?.handle), p])); // the two overlap
    const house = (p) => (typeof houses === 'string' ? houses : Object.hasOwn(houses, p?.vendor) ? houses[p.vendor] : '');
    return [...found.values()].filter((p) => !houses || house(p)).flatMap((p) => (p?.variants?.nodes || []).map((v) => ({
      shop, ...(from ? { from } : {}), ...(houses ? { house: house(p) } : {}), title: String(p.title || '').slice(0, 200), variant: String(v.title || '').slice(0, 100), inStock: v.availableForSale === true,
      price: Number(v.price?.amount), currency: String(v.price?.currencyCode || ''),
      // Only ever a link to the shop asked.
      url: `https://${shop}/products/${encodeURIComponent(String(p.handle || ''))}`,
    })));
  } catch {
    return null; // a shop that is down, slow or refuses is left out
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

/** The winery's number at Vinoshipper, or null. */
export const feedOf = (wine) => (/^(?:usa?|united states.*)$/i.test(String(wine.country || 'USA').trim()) && Object.keys(FEEDS).find((id) => houseKey(FEEDS[id]) === houseKey(wine.producer))) || null;
const FEED_ENTITIES = { quot: '"', amp: '&', apos: "'" };
/** What a winery sells there, as listings like a shop's: its public feed says vintage, grape and size apart from the name. */
async function askFeed(id, { fetch: fetchFn, signal, timeoutMs }) {
  const ctl = new AbortController();
  const stop = () => ctl.abort();
  if (signal?.aborted) stop();
  signal?.addEventListener('abort', stop, { once: true });
  const timer = setTimeout(stop, timeoutMs);
  try {
    const res = await fetchFn(`https://${FEEDS_HOST}/api/v3/feeds/vs/${id}/products`, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: ctl.signal });
    const got = res.ok ? (await res.json())?.products : null;
    if (!Array.isArray(got)) return null;
    return got.filter((p) => p?.productCategory === 'Wine' && !p.pack && !p.memberOnly).slice(0, 500).map((p) => {
      const { vintage, varietal, bottleSize } = p.alcoholMeta || {};
      const name = String(p.name || '').slice(0, 200).replace(/&(?:#(\d{1,5})|(quot|amp|apos));/g, (m, code, word) => (code ? String.fromCharCode(code) : FEED_ENTITIES[word]));
      const grape = String(varietal || '').slice(0, 60);
      const told = words(name);
      const add = grape && !/blend/i.test(grape) && !words(grape).every((w) => told.includes(w)) ? ` ${grape}` : '';
      const year = /^(?:19|20)\d\d$/.test(vintage || '') && !name.includes(vintage) ? `${vintage} ` : '';
      return { shop: FEEDS_HOST, house: FEEDS[id], title: `${year}${name}${add}`, variant: Number(bottleSize?.ml) ? `${Number(bottleSize.ml)} ml` : '', inStock: Number(p.inventory) > 0,
        price: Number(p.price), currency: 'USD', url: String(p.url || '').startsWith(`https://${FEEDS_HOST}/`) ? p.url : `https://${FEEDS_HOST}/` };
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

let rates = null; // { day, of } once fetched: units of each currency to a US dollar
async function dollarRates({ fetch: fetchFn, signal, timeoutMs }) {
  const day = new Date().toDateString();
  if (rates?.day === day) return rates.of;
  const ctl = new AbortController();
  const stop = () => ctl.abort();
  signal?.addEventListener('abort', stop, { once: true });
  const timer = setTimeout(stop, timeoutMs);
  try {
    const res = await fetchFn(RATES_URL, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: ctl.signal });
    const got = res.ok ? await res.json() : null;
    const of = Object.fromEntries((Array.isArray(got) ? got : []).filter((x) => /^[A-Z]{3}$/.test(x?.quote) && Number.isFinite(x.rate) && x.rate > 0.01 && x.rate < 1e5).map((x) => [x.quote, x.rate]));
    if (!Object.keys(of).length) return null;
    rates = { day, of };
    return of;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

/** The shops abroad to ask about a wine: the general ones, and those that know its country's wines. */
export const abroadFor = (wine) => Object.keys(ABROAD).filter((h) => !ABROAD[h][2] || ABROAD[h][2].split(', ').some((c) => countryKey(c) === countryKey(wine.country)));

// Sold by the box, jug or carton: seldom or never in an ordinary bottle.
const BIG_PACKS = new Set(['Franzia', 'Liberty Creek', 'Almaden', 'Livingston Cellars', 'Carlo Rossi', 'Bandit', 'Black Box', 'Peter Vella', 'Paul Masson', 'Bota Box', 'Glen Ellen', 'Gallo Family Vineyards', 'Malamatina', 'House Wine'].map(houseKey));
/** Sizes a price may be for when it isn't for the ordinary bottle. */
export const OTHER_SIZES = [500, 1000, 1500, 3000, 4000, 5000];
/** Sherries, Tokajis and other sweet wines are often sold only by the half litre, and some brands only in boxes and jugs: `bottle` is then that size in ml. */
function anyBottle(wine, listings) {
  const r = priceFromListings(wine, listings);
  if (r.price != null || (Number(wine.sizeMl) || 750) !== 750) return r;
  const sizes = BIG_PACKS.has(houseKey(wine.producer)) ? OTHER_SIZES : /^(?:fortified|dessert)$/i.test(wine.type || '') ? [500] : [];
  // The size most shops have, the larger if as many do.
  return sizes.map((bottle) => ({ ...priceFromListings({ ...wine, sizeMl: bottle }, listings), bottle })).filter((x) => x.price != null)
    .sort((a, b) => b.sources.length - a.sources.length || b.bottle - a.bottle)[0] || r;
}

/** What shops abroad ask, else its winery abroad, in dollars: priceFromListings' result with `abroad`, or null. */
async function abroadPrice(wine, t, variables, opts, carriers, unlisted) {
  const [of, ...replies] = await Promise.all([dollarRates(opts), ...abroadFor(wine).map((s) => askShop(s, variables, opts)), ...carriers.map((c) => askShop(c.host, variables, opts, null, `${c.name} (${c.place})`))]);
  if (!of) { unlisted.sure = false; return null; }
  const enough = replies.slice(0, replies.length - carriers.length); // the general shops; those known to stock it must all have answered
  if (!mostly(enough) || replies.slice(enough.length).some((x) => !x)) unlisted.sure = false;
  unlisted.see(replies.filter(Boolean).flat());
  const inDollars = (listings) => (listings || []).filter((l) => l.currency === 'USD' || Object.hasOwn(of, l.currency))
    .map((l) => ({ ...l, price: Math.round((l.price / (l.currency === 'USD' ? 1 : of[l.currency])) * 100) / 100, currency: 'USD' }));
  const all = inDollars(replies.filter(Boolean).flat());
  const last = (l) => ABROAD[l.shop]?.[3];
  let r = anyBottle(wine, all.filter((l) => !last(l)));
  if (r.price == null && all.some(last)) r = anyBottle(wine, all);
  const home = r.price == null ? wineryAbroad(wine) : null;
  if (home) {
    const own = await askShop(home.host, ownVariables(t), opts, home.name);
    if (own) unlisted.see(own); else unlisted.sure = false;
    r = priceFromListings(wine, inDollars(own));
  }
  return r.price == null ? null : { ...r, abroad: true };
}

let carried = null; // js/carriers.js once loaded: { shops: [{host, name, place}], of }
/** The other shops known to carry this producer: [{ host, name, place }], place '' in the US. */
export async function carriersOf(wine) {
  if (!carried) {
    try {
      const { CARRIERS, CARRIED } = await import('./carriers.js');
      carried = { shops: Object.entries(CARRIERS).flatMap(([place, list]) => Object.entries(list).map(([host, name]) => ({ host, name, place }))), of: CARRIED };
    } catch { return []; } // offline before it was ever kept: the usual shops are enough
  }
  return (carried.of.get(houseKey(wine.producer)) || '').split(' ').filter(Boolean).map((n) => carried.shops[parseInt(n, 36)]).filter(Boolean);
}
const mostly = (replies) => replies.filter(Boolean).length >= replies.length * 0.9;
/** Is any of these listings this wine, whatever its vintage or bottle size? */
export function listsWine(wine, listings) {
  const terms = new Map();
  return listings.some((l) => {
    for (const vintage of new Set(['', ...yearsIn(`${l.title} ${l.variant}`)])) {
      for (const sizeMl of [750, 375, ...OTHER_SIZES]) {
        const key = `${vintage} ${sizeMl}`;
        if (!terms.has(key)) terms.set(key, wineTerms({ ...wine, vintage, sizeMl }));
        const t = terms.get(key);
        if (t && !problem(t, l)) return true;
      }
    }
    return false;
  });
}
/**
 * Ask the main shops for a wine, and its winery if that has a store; if none has it, the other US shops, with those known to carry its producer. With `abroad`, shops in other countries too if none of them has it. Sends its name, vintage and nothing else.
 * `unlisted` is true only if everyone was asked, abroad too, nearly all answered, and none lists this wine in any vintage or size.
 * Resolves priceFromListings' result plus { asked, answered, unlisted, checkedAt? }; throws { code: 'aborted' | 'offline' }.
 */
export async function shopPrice(wine, { fetch: fetchFn = (...a) => fetch(...a), signal, timeoutMs = TIMEOUT_MS, shops = Object.keys(SHOPS), more = Object.keys(MORE_SHOPS), carriers = carriersOf, abroad = false } = {}) {
  const t = wineTerms(wine);
  if (!t) return { ...priceFromListings(wine, []), asked: 0, answered: 0 };
  const opts = { fetch: fetchFn, signal, timeoutMs };
  const variables = { q: searchText(t), any: searchText(t, { vintage: false }), n: 8, m: 25 };
  const winery = wineryOf(wine);
  const asks = shops.map((s) => askShop(s, variables, opts));
  if (winery) asks.push(askShop(winery, ownVariables(t), opts));
  const first = await Promise.all(asks);
  const answered = first.filter(Boolean);
  const seen = [...answered];
  const unlisted = { sure: abroad && mostly(first) && !(winery && !first.at(-1)), see: (listings) => { seen.push(listings); } };
  if (signal?.aborted) throw Object.assign(new Error('Price check cancelled'), { code: 'aborted' });
  if (!answered.length) throw Object.assign(new Error('None of the wine shops could be reached. Check your connection and try again'), { code: 'offline' });
  let r = priceFromListings(wine, answered.flat());
  const known = r.price == null ? await carriers(wine) : [];
  const feed = r.price == null ? feedOf(wine) : null;
  const next = r.price == null ? [...(feed ? [askFeed(feed, opts)] : []), ...more.map((s) => askShop(s, variables, opts)), ...known.filter((c) => !c.place).map((c) => askShop(c.host, variables, opts, null, c.name))] : [];
  if (next.length) {
    asks.push(...next);
    const replies = await Promise.all(next);
    if (!mostly(replies.filter((_, i) => i >= (feed ? 1 : 0) && i < (feed ? 1 : 0) + more.length)) || replies.some((x, i) => !x && ((feed && !i) || i >= (feed ? 1 : 0) + more.length))) unlisted.sure = false;
    answered.push(...replies.filter(Boolean));
    seen.push(...replies.filter(Boolean));
    r = anyBottle(wine, answered.flat());
  }
  const far = abroad && r.price == null ? await abroadPrice(wine, t, variables, opts, known.filter((c) => c.place), unlisted) : null;
  if (signal?.aborted) throw Object.assign(new Error('Price check cancelled'), { code: 'aborted' });
  // The list of who stocks what couldn't be loaded: then someone wasn't asked.
  if (carriers === carriersOf && !carried) unlisted.sure = false;
  const result = far || r;
  const listed = result.price != null || listsWine(wine, seen.flat());
  return { ...result, asked: asks.length, answered: answered.length, listed, unlisted: unlisted.sure && !listed };
}
