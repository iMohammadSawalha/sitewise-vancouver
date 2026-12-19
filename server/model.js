// Business assumptions, the layer inventory and the scoring measurements.
// Every weight here is an editable teaching assumption, not a market model.
// Regulatory assumptions live in analysis.js and are reported separately.

// Measurements are grouped into families of related evidence. A search
// reports family totals and warns when two weighted measurements move
// together, so related layers are not silently counted twice.
export const families = {
  residents: ['Residents nearby', 'السكان القريبون'],
  activity: ['Shopping activity', 'النشاط التجاري'],
  daytime: ['Daytime workers', 'العاملون نهارًا'],
  visitors: ['Visitors', 'الزوار'],
  students: ['Students', 'الطلاب'],
  families: ['Schools nearby', 'المدارس القريبة'],
  transit: ['Transit access', 'الوصول بالمواصلات'],
  active: ['Cycling access', 'الوصول بالدراجة'],
  car: ['Car access', 'الوصول بالسيارة'],
  footfall: ['Measured foot traffic', 'حركة المشاة المقاسة'],
  amenity: ['Parks and leisure', 'الحدائق والترفيه'],
  competition: ['Competition', 'المنافسة'],
  complements: ['Complementary places', 'أماكن مكمّلة'],
  separation: ['Distance from homes', 'البعد عن المساكن'],
  premises: ['Premises fit', 'ملاءمة المحل'],
  regulatory: ['Zoning confidence', 'موثوقية التصنيف'],
}

const officeKinds = [
  'company',
  'government',
  'insurance',
  'lawyer',
  'accountant',
  'estate_agent',
  'financial',
  'coworking',
  'coworking_space',
  'it',
  'architect',
  'consulting',
  'tax_advisor',
  'engineer',
  'engineering',
  'advertising_agency',
  'notary',
  'employment_agency',
  'financial_advisor',
  'graphic_design',
  'research',
  'telecommunication',
  'association',
  'ngo',
  'union',
  'diplomatic',
  'travel_agent',
  'property_management',
  'logistics',
  'publisher',
  'software',
  'construction_company',
  'courthouse',
  'townhall',
  'office',
]
const visitorKinds = [
  'hotel',
  'guest_house',
  'hostel',
  'motel',
  'attraction',
  'museum',
  'gallery',
  'theatre',
  'viewpoint',
  'arts_centre',
  'cinema',
  'events_venue',
  'ferry_terminal',
  'stadium',
  'conference_centre',
]
const absolute = new Set([
  'streetFront',
  'shoppingCentre',
  'emptyParcel',
  'zoningConfidence',
])
// [id, label, Arabic label, family, better, unit, source, operation]
// better: 'more' or 'less'. A measurement with no observation for a site
// is reported as missing and never receives full credit.
export const measures = Object.fromEntries(
  [
    [
      'residents',
      'Residents in the buffer',
      'السكان ضمن الدائرة',
      'residents',
      'more',
      'people',
      'Census 2021 dissemination areas',
      'Buffer ∩ census polygons, population × overlap share',
    ],
    [
      'storefronts',
      'Active storefronts',
      'المحلات النشطة',
      'activity',
      'more',
      'count',
      'City storefront survey 2026',
      'Active survey points within the buffer',
    ],
    [
      'foodLeisure',
      'Food and leisure storefronts',
      'محلات الطعام والترفيه',
      'activity',
      'more',
      'count',
      'City storefront survey 2026',
      'Food & Beverage plus Entertainment and Leisure points within the buffer',
    ],
    [
      'retail',
      'Shopping storefronts',
      'محلات التسوق',
      'activity',
      'more',
      'count',
      'City storefront survey 2026',
      'Comparison Goods points within the buffer',
    ],
    [
      'convenience',
      'Everyday shops',
      'محلات الاحتياجات اليومية',
      'activity',
      'more',
      'count',
      'City storefront survey 2026',
      'Convenience Goods points within the buffer',
    ],
    [
      'services',
      'Service businesses',
      'محلات الخدمات',
      'activity',
      'more',
      'count',
      'City storefront survey 2026',
      'Service Commercial points within the buffer',
    ],
    [
      'workers',
      'Offices and workplaces',
      'المكاتب وأماكن العمل',
      'daytime',
      'more',
      'count',
      'OpenStreetMap office and workplace points',
      'Points of ' +
        officeKinds.length +
        ' workplace categories within the buffer',
    ],
    [
      'visitors',
      'Hotels and attractions',
      'الفنادق والمعالم',
      'visitors',
      'more',
      'count',
      'OpenStreetMap tourism and culture points',
      'Hotels, museums, theatres and other visitor points within the buffer',
    ],
    [
      'students',
      'Distance to a college or university',
      'المسافة إلى كلية أو جامعة',
      'students',
      'less',
      'm',
      'OpenStreetMap college and university points',
      'Nearest representative point, any distance',
    ],
    [
      'schools',
      'Schools in the buffer',
      'المدارس ضمن الدائرة',
      'families',
      'more',
      'count',
      'City schools',
      'School points within the buffer',
    ],
    [
      'rapidTransit',
      'Distance to rapid transit',
      'المسافة إلى محطة القطار',
      'transit',
      'less',
      'm',
      'City rapid transit stations',
      'Nearest station point (QGIS nearest neighbour)',
    ],
    [
      'busStops',
      'Bus stops in the buffer',
      'مواقف الحافلات ضمن الدائرة',
      'transit',
      'more',
      'count',
      'OpenStreetMap bus stops',
      'Bus stop points within the buffer',
    ],
    [
      'cycling',
      'Distance to a cycle path',
      'المسافة إلى مسار دراجات',
      'active',
      'less',
      'm',
      'OpenStreetMap cycleways',
      'Nearest line (spatial index nearest join)',
    ],
    [
      'parking',
      'Mapped parking',
      'مواقف السيارات',
      'car',
      'more',
      'count',
      'OpenStreetMap parking points',
      'Parking points within the buffer',
    ],
    [
      'mainRoad',
      'Distance to a main road',
      'المسافة إلى شارع رئيسي',
      'car',
      'less',
      'm',
      'City arterial and secondary arterial centrelines',
      'Nearest line (spatial index nearest join)',
    ],
    [
      'pedestrians',
      'Measured pedestrians',
      'المشاة المقاسون',
      'footfall',
      'more',
      'per peak hour',
      'City intersection counts 2018–2024',
      'Nearest counted junction inside the buffer for the selected period',
    ],
    [
      'parks',
      'Distance to a park',
      'المسافة إلى حديقة',
      'amenity',
      'less',
      'm',
      'City park polygons',
      'Nearest polygon edge, zero inside',
    ],
    [
      'competition',
      'Competitor pressure',
      'ضغط المنافسين',
      'competition',
      'less',
      'weighted count',
      'City storefront survey 2026 and OpenStreetMap',
      'Matched competitors within the buffer, each weighted 1 − distance ÷ radius',
    ],
    [
      'complements',
      'Complementary places',
      'أماكن مكمّلة',
      'complements',
      'more',
      'count',
      'OpenStreetMap categories chosen for the business',
      'Points of the listed categories within the buffer',
    ],
    [
      'residentialZone',
      'Distance from residential zoning',
      'البعد عن مناطق السكن',
      'separation',
      'more',
      'm',
      'City zoning districts',
      'Nearest residential district polygon, zero inside',
    ],
    [
      'homes',
      'Distance from mapped homes',
      'البعد عن المساكن المرسومة',
      'separation',
      'more',
      'm',
      'OpenStreetMap housing footprints',
      'Nearest tagged dwelling footprint, zero inside',
    ],
    [
      'streetFront',
      'Street-facing storefront',
      'واجهة على الشارع',
      'premises',
      'more',
      'evidence',
      'Survey, building footprints and street centrelines',
      'Likely street-facing 100, interior or set back 0. Unknown or conflicting frontage is missing evidence',
    ],
    [
      'shoppingCentre',
      'Inside a shopping centre',
      'داخل مركز تسوق',
      'premises',
      'more',
      'evidence',
      'OpenStreetMap shopping centre polygons',
      'Point or parcel inside a mapped centre 100. Outside every mapped centre is missing evidence, because centres can be unmapped',
    ],
    [
      'emptyParcel',
      'Potentially vacant parcel',
      'قطعة أرض قد تكون فارغة',
      'premises',
      'more',
      'evidence',
      'City storefront survey 2026, property parcels, City 2015 outlines and OpenStreetMap buildings',
      'No mapped building and no survey record of any kind on the parcel 100. A mapped building or a survey record 0. A small mapped structure is missing evidence. Never confirmed bare land. Not applicable to existing premises',
    ],
    [
      'zoningConfidence',
      'Zoning confidence',
      'موثوقية التصنيف',
      'regulatory',
      'more',
      'screening level',
      'City zoning districts, the four reviewed schedules and the storefront survey',
      'Reviewed schedule, outright use 100. Reviewed schedule, conditional use 60. Existing storefront or reviewed district with an unlisted use 45. Unreviewed commercial or historic-area district 20. Other land use 10. A screening level, never an approval',
    ],
  ].map(([id, label, ar, family, better, unit, source, operation]) => [
    id,
    {
      id,
      label,
      ar,
      family,
      better,
      unit,
      source,
      operation,
      // Evidence and screening levels earn their own credit. Ranking a
      // yes/no fact by percentile would make a common "no" worth half marks.
      scale: absolute.has(id) ? 'absolute' : 'percentile',
    },
  ]),
)
export const measureKinds = { workers: officeKinds, visitors: visitorKinds }

// Every layer in the project and how the search uses it. Layers marked
// "context" or "filter" can still be requested in rules or on the map.
export const inventory = [
  ['census', 'Census 2021 population', 'scored', ['residents']],
  [
    'storefronts',
    'Storefront survey 2026',
    'scored',
    [
      'storefronts',
      'foodLeisure',
      'retail',
      'convenience',
      'services',
      'competition',
    ],
  ],
  [
    'vacancies',
    'Surveyed vacancies',
    'candidates',
    [],
    'Vacant and under-construction records are the existing premises.',
  ],
  [
    'parcels',
    'Property parcels',
    'candidates',
    ['emptyParcel'],
    'Commercial, historic-area and storefront-bearing parcels are redevelopment candidates. See the ledger.',
  ],
  [
    'zoning',
    'Zoning districts',
    'scored',
    ['residentialZone', 'zoningConfidence'],
    'Land-use eligibility and preliminary use review. Never an approval.',
  ],
  [
    'areas',
    'Local area boundaries',
    'filter',
    [],
    'Neighbourhood filter and diversity grouping.',
  ],
  ['stations', 'Rapid transit stations', 'scored', ['rapidTransit']],
  [
    'rail',
    'Rapid transit lines',
    'context',
    [],
    'Stations measure where people board. Lines would count the same access twice.',
  ],
  ['schools', 'Schools', 'scored', ['schools']],
  [
    'flow',
    'Intersection counts 2018–2024',
    'scored',
    ['pedestrians'],
    'Missing where no counted junction lies inside the buffer.',
  ],
  [
    'traffic',
    'Traffic study index',
    'context',
    [],
    'An index of study locations without counts. The counted junctions supersede it.',
  ],
  ['parks', 'Parks', 'scored', ['parks']],
  [
    'streets',
    'Public streets',
    'premises',
    ['mainRoad'],
    'Street access and frontage evidence for each candidate.',
  ],
  [
    'buildings',
    'Building footprints (City 2015 and OSM)',
    'premises',
    ['emptyParcel'],
    'Containment, and the absence of any building in the potentially vacant land test. A footprint never gives a unit size, floor or occupancy.',
  ],
  ['shoppingCentres', 'Shopping centres (OSM)', 'premises', ['shoppingCentre']],
  [
    'osmPlaces',
    'OpenStreetMap places, 548 categories',
    'scored',
    [
      'workers',
      'visitors',
      'students',
      'busStops',
      'parking',
      'complements',
      'competition',
    ],
    'Any other category can be added as a rule or a weighted preference.',
  ],
  [
    'homes',
    'Tagged housing footprints (OSM)',
    'scored',
    ['homes'],
    'Used only when a business profile or a person asks for distance from homes.',
  ],
  ['cycleways', 'Cycle paths (OSM)', 'scored', ['cycling']],
  ['arterials', 'Main roads', 'scored', ['mainRoad']],
  [
    'collectors',
    'Collector streets',
    'context',
    [],
    'Available as a distance rule. Main roads already measure drive-by access.',
  ],
  [
    'quietStreets',
    'Residential streets',
    'context',
    [],
    'Available as a distance rule. Most parcels touch one, so it does not separate candidates.',
  ],
  ['housingZones', 'Residential zoning', 'scored', ['residentialZone']],
  [
    'industrial',
    'Industrial zoning',
    'context',
    [],
    'Land-use evidence. Industrial parcels count as candidates only with a storefront record.',
  ],
  [
    'commercial',
    'Commercial zoning',
    'context',
    [],
    'Land-use evidence for candidates and opportunity areas.',
  ],
  [
    'development',
    'Comprehensive development zoning',
    'context',
    [],
    'Site-specific by-laws. Never treated as a permission.',
  ],
  [
    'pedestrianWays',
    'Pedestrian ways (OSM)',
    'context',
    [],
    'Available as a distance rule. Coverage is uneven.',
  ],
  [
    'stairs',
    'Stairs (OSM)',
    'context',
    [],
    'Available as a distance rule. Not an accessibility audit.',
  ],
  [
    'highways',
    'Highways (OSM)',
    'context',
    [],
    'Limited-access roads rarely give storefront access. Available as a distance rule.',
  ],
  [
    'railways',
    'Railways (OSM)',
    'context',
    [],
    'Available as a distance rule, for example to stay away from noise.',
  ],
  ['streams', 'Streams (OSM)', 'context', [], 'Available as a distance rule.'],
  ['bridges', 'Bridges (OSM)', 'context', [], 'Available as a distance rule.'],
  [
    'grid',
    'Opportunity grid, 250 m cells',
    'discovery',
    [],
    'Scores areas, not premises. Shows land use and recorded storefronts in each cell.',
  ],
  ['buildings3d', '3D buildings', 'display', [], 'Display only.'],
  ['basemap', 'Basemap', 'display', [], 'Display only.'],
].map(([id, label, use, uses = [], note]) => ({
  id,
  label,
  use,
  measures: uses,
  ...(note && { note }),
}))

// Competitor definitions. Terms match whole words in a normalized name.
// A category restricts survey matches. OSM kinds and cuisine add mapped
// places that the survey name alone would miss.
const shops = {
  coffee: {
    terms: [
      'coffee',
      'cafe',
      'espresso',
      'roaster',
      'roasters',
      'roastery',
      'caffe',
      'coffeehouse',
      'coffee house',
      'coffee bar',
    ],
    stems: ['coffee'],
    brands: [
      'starbucks',
      'tim hortons',
      'blenz',
      'jj bean',
      'waves',
      'second cup',
      'bean around the world',
      '49th parallel',
      'matchstick',
      'prado',
      'revolver',
      'nemesis',
      'timbertrain',
      'elysian',
      'kafka',
      'aroma',
      'cafe artigiano',
    ],
    categories: ['Food & Beverage', 'Convenience Goods'],
    exclude: [
      'internet cafe',
      'cat cafe',
      'bubble tea',
      'boba',
      'coffee beans',
    ],
    osm: ['cafe', 'coffee'],
    notCuisine: ['bubble_tea', 'ice_cream'],
  },
  supermarket: {
    terms: [
      'supermarket',
      'grocery',
      'grocer',
      'groceries',
      'foods',
      'food market',
      'farm market',
      'fruit market',
      'produce market',
      'fresh market',
      'produce',
      'market',
    ],
    exclude: [
      'fish market',
      'meat',
      'meats',
      'butcher',
      'flea market',
      'night market',
      'art market',
      'money mart',
      'drug mart',
      'sleep mart',
      'cartridge',
    ],
    brands: [
      'safeway',
      'save on foods',
      'no frills',
      't t',
      'whole foods',
      'iga',
      'choices',
      'nesters',
      'h mart',
      'fresh st',
      'urban fare',
      'superstore',
      'walmart',
      'buy low',
      'kin s farm',
      'famous foods',
    ],
    categories: ['Convenience Goods'],
    osm: ['supermarket', 'grocery'],
  },
  gaming: {
    terms: [
      'gaming',
      'esports',
      'e sports',
      'arcade',
      'internet cafe',
      'pc bang',
      'game lounge',
      'gamer',
      'lan centre',
      'lan center',
      'vr arcade',
      'virtual reality',
    ],
    exclude: ['golf', 'casino', 'lottery', 'bingo'],
    categories: [
      'Entertainment and Leisure',
      'Food & Beverage',
      'Service Commercial',
    ],
    osm: ['amusement_arcade', 'internet_cafe'],
  },
  clothing: {
    terms: [
      'apparel',
      'clothing',
      'clothes',
      'fashion',
      'boutique',
      'wear',
      'denim',
      'outfitters',
    ],
    brands: [
      'aritzia',
      'lululemon',
      'h m',
      'zara',
      'uniqlo',
      'gap',
      'roots',
      'simons',
      'winners',
      'old navy',
      'urban outfitters',
      'banana republic',
      'club monaco',
      'arc teryx',
    ],
    categories: ['Comparison Goods'],
    osm: ['clothes', 'clothing', 'boutique', 'fashion_accessories'],
  },
  bakery: {
    terms: [
      'bakery',
      'bake',
      'bakeshop',
      'bakehouse',
      'bread',
      'pastry',
      'pastries',
      'patisserie',
      'boulangerie',
      'donut',
      'donuts',
      'doughnut',
      'doughnuts',
      'croissant',
    ],
    categories: ['Food & Beverage', 'Convenience Goods'],
    osm: ['bakery', 'pastry'],
  },
  restaurant: {
    terms: [],
    categories: ['Food & Beverage'],
    exclude: [
      'coffee',
      'cafe',
      'espresso',
      'bakery',
      'bubble tea',
      'boba',
      'tea',
      'ice cream',
      'gelato',
      'juice',
      'donut',
      'chocolate',
      'candy',
      'liquor',
      'starbucks',
      'tim hortons',
      'creamery',
      'dessert',
      'milk tea',
      'teahouse',
      'patisserie',
      'pastry',
      'gelateria',
      'frozen yogurt',
      'roaster',
      'roastery',
      'coffeehouse',
      'blenz',
      'jj bean',
      'waves',
      'second cup',
      'bean around the world',
      '49th parallel',
      'cafe artigiano',
      'chatime',
      'coco fresh',
      'sharetea',
      'gong cha',
      'presotea',
      'dairy queen',
      'marble slab',
      'menchie s',
      'cupcake',
      'cupcakes',
      'fudge',
      'beer wine',
      'wine store',
      'cold beer',
    ],
    keep: ['restaurant', 'bistro', 'grill', 'diner', 'kitchen', 'eatery'],
    excludeStems: ['coffee'],
    // OSM restaurant tags are trusted even when the name says café or tea.
    trustOsm: true,
    osm: ['restaurant', 'food_court'],
  },
  bubbleTea: {
    terms: [
      'bubble tea',
      'boba',
      'milk tea',
      'tapioca',
      'teahouse',
      'tea house',
    ],
    brands: [
      'chatime',
      'coco fresh',
      'sharetea',
      'gong cha',
      'the alley',
      'presotea',
      'yi fang',
      'xing fu tang',
      'machi machi',
      'tiger sugar',
      'chicha san chen',
      'onezo',
      'ten ren',
      'pearl fever',
      'truedan',
      'molly tea',
    ],
    categories: ['Food & Beverage'],
    osm: [],
    cuisine: { kinds: ['cafe', 'fast_food', 'tea'], values: ['bubble_tea'] },
  },
  pizza: {
    terms: ['pizza', 'pizzeria'],
    brands: [
      'domino s',
      'pizza hut',
      'panago',
      'little caesars',
      'freshslice',
      'megabite',
    ],
    categories: ['Food & Beverage'],
    osm: [],
    cuisine: { kinds: ['restaurant', 'fast_food'], values: ['pizza'] },
  },
  iceCream: {
    terms: [
      'ice cream',
      'gelato',
      'gelateria',
      'frozen yogurt',
      'froyo',
      'soft serve',
      'creamery',
    ],
    brands: [
      'dairy queen',
      'marble slab',
      'rain or shine',
      'earnest',
      'la casa gelato',
      'bella gelateria',
      'menchie s',
    ],
    categories: ['Food & Beverage'],
    osm: ['ice_cream'],
    cuisine: {
      kinds: ['cafe', 'fast_food'],
      values: ['ice_cream', 'frozen_yogurt'],
    },
  },
  convenience: {
    terms: [
      'convenience',
      'corner store',
      'mini mart',
      'minimart',
      'variety',
      'confectionery',
    ],
    brands: ['7 eleven', 'circle k', 'mac s', 'hasty market', 'quickie'],
    categories: ['Convenience Goods'],
    osm: ['convenience', 'variety_store'],
  },
  books: {
    terms: ['book', 'books', 'bookstore', 'bookshop', 'comics', 'comic'],
    brands: ['indigo', 'chapters', 'kidsbooks'],
    categories: ['Comparison Goods'],
    osm: ['books'],
  },
  florist: {
    terms: [
      'florist',
      'florists',
      'flower',
      'flowers',
      'floral',
      'blooms',
      'bouquet',
    ],
    categories: ['Comparison Goods', 'Convenience Goods', 'Service Commercial'],
    osm: ['florist'],
  },
  bike: {
    terms: [
      'bike',
      'bikes',
      'bicycle',
      'bicycles',
      'cycle',
      'cycles',
      'cycling',
      'cyclery',
    ],
    exclude: ['motorcycle', 'motorcycles', 'motorbike', 'recycle'],
    categories: [
      'Comparison Goods',
      'Service Commercial',
      'Automotive Goods & Services',
    ],
    osm: ['bicycle'],
  },
  shoes: {
    terms: ['shoe', 'shoes', 'footwear', 'sneaker', 'sneakers', 'boots'],
    brands: ['foot locker', 'aldo', 'browns', 'livestock', 'skechers'],
    exclude: ['shoe repair'],
    categories: ['Comparison Goods'],
    osm: ['shoes'],
  },
  jewellery: {
    terms: [
      'jewel',
      'jewels',
      'jeweller',
      'jewellers',
      'jewellery',
      'jewelry',
      'jeweler',
      'goldsmith',
      'diamond',
      'diamonds',
      'watch',
      'watches',
    ],
    categories: ['Comparison Goods'],
    osm: ['jewelry', 'jeweller', 'watches'],
  },
  pets: {
    terms: [
      'pet',
      'pets',
      'pet food',
      'kibble',
      'aquarium',
      'aquariums',
      'pet store',
      'pet supply',
      'pet supplies',
    ],
    brands: ['petsmart', 'pet valu', 'bosley s', 'petcetera', 'tisol'],
    exclude: ['veterinary', 'vet', 'grooming'],
    categories: ['Comparison Goods', 'Convenience Goods'],
    osm: ['pet'],
  },
  electronics: {
    terms: [
      'electronics',
      'electronic',
      'computer',
      'computers',
      'mobile',
      'phone',
      'phones',
      'cellular',
      'wireless',
      'gadgets',
    ],
    brands: [
      'best buy',
      'apple',
      'the source',
      'memory express',
      'london drugs',
    ],
    exclude: ['repair'],
    categories: ['Comparison Goods'],
    osm: ['electronics', 'computer', 'mobile_phone', 'hifi'],
  },
  gifts: {
    terms: ['gift', 'gifts', 'souvenir', 'souvenirs', 'novelty', 'curios'],
    categories: ['Comparison Goods'],
    osm: ['gift', 'souvenir'],
  },
  thrift: {
    terms: [
      'thrift',
      'second hand',
      'secondhand',
      'vintage',
      'consignment',
      'resale',
      'used',
    ],
    brands: [
      'value village',
      'salvation army',
      'mcc',
      'wildlife thrift',
      'hospice',
    ],
    categories: ['Comparison Goods'],
    osm: ['second_hand', 'charity'],
  },
  hair: {
    terms: [
      'hair',
      'salon',
      'stylist',
      'stylists',
      'hairdresser',
      'hairdressing',
      'blowout',
      'coiffure',
      'hairstyling',
      'hairstylist',
      'hairstyle',
      'hair studio',
    ],
    stems: ['salon'],
    keep: ['hair', 'haircut', 'haircuts', 'hairstyling', 'hair design'],
    exclude: [
      'nail',
      'nails',
      'tanning',
      'lash',
      'lashes',
      'brow',
      'brows',
      'barber',
      'barbers',
      'barbershop',
      'fade',
      'fades',
      'pet',
      'dog',
    ],
    excludeStems: ['barber', 'nail', 'tanning'],
    categories: ['Service Commercial'],
    osm: [],
    named: {
      kinds: ['hairdresser'],
      exclude: ['barber', 'barbers', 'barbershop', 'fade', 'fades'],
      excludeStems: ['barber'],
    },
  },
  barber: {
    terms: ['barber', 'barbers', 'barbershop', 'barbering', 'fade', 'fades'],
    stems: ['barber'],
    categories: ['Service Commercial'],
    osm: [],
    named: {
      kinds: ['hairdresser'],
      terms: ['barber', 'barbers', 'barbershop', 'fade', 'fades'],
      stems: ['barber'],
    },
  },
  nails: {
    terms: ['nail', 'nails', 'manicure', 'pedicure'],
    stems: ['nail'],
    exclude: ['snail', 'snails'],
    categories: ['Service Commercial'],
    osm: [],
    named: {
      kinds: ['beauty'],
      terms: ['nail', 'nails', 'manicure'],
      stems: ['nail'],
      exclude: ['snail'],
    },
  },
  gym: {
    terms: [
      'gym',
      'fitness',
      'crossfit',
      'strength',
      'bootcamp',
      'athletic club',
      'personal training',
    ],
    brands: [
      'anytime fitness',
      'fit4less',
      'goodlife',
      'steve nash',
      'f45',
      'orangetheory',
      'planet fitness',
      'club16',
      'ymca',
      'crunch',
    ],
    categories: ['Service Commercial', 'Entertainment and Leisure'],
    osm: ['fitness_centre', 'fitness'],
  },
  yoga: {
    terms: ['yoga', 'pilates', 'barre'],
    brands: ['yyoga', 'modo', 'oxygen yoga'],
    categories: ['Service Commercial', 'Entertainment and Leisure'],
    osm: ['yoga', 'pilates', 'barre'],
  },
  dental: {
    terms: [
      'dental',
      'dentist',
      'dentists',
      'dentistry',
      'orthodontic',
      'orthodontics',
      'orthodontist',
      'denture',
      'dentures',
    ],
    categories: ['Service Commercial'],
    osm: ['dentist'],
  },
  physio: {
    terms: [
      'physio',
      'physiotherapy',
      'physiotherapist',
      'rehab',
      'rehabilitation',
      'kinesiology',
      'sports medicine',
    ],
    stems: ['physio'],
    categories: ['Service Commercial'],
    osm: ['physiotherapist', 'rehabilitation'],
  },
  photo: {
    terms: [
      'photo',
      'photos',
      'photography',
      'photographer',
      'photographers',
      'portrait',
      'portraits',
    ],
    exclude: ['photo booth'],
    categories: ['Service Commercial', 'Comparison Goods'],
    osm: ['photographer'],
  },
  laundry: {
    terms: [
      'laundromat',
      'laundry',
      'coin wash',
      'dry clean',
      'dry cleaner',
      'dry cleaners',
      'dry cleaning',
      'cleaners',
    ],
    categories: ['Service Commercial'],
    osm: ['laundry', 'dry_cleaning'],
  },
  bowling: {
    terms: ['bowling', 'bowladrome', '5 pin', '10 pin', 'lanes'],
    categories: ['Entertainment and Leisure'],
    osm: ['bowling_alley', '5pin', '10pin'],
  },
  pool: {
    terms: ['billiard', 'billiards', 'pool hall', 'snooker', 'cue'],
    categories: ['Entertainment and Leisure', 'Food & Beverage'],
    osm: ['billiards', 'pool_hall'],
  },
}

// Teaching weights by business. Columns are measure IDs. Each profile also
// names the customers it assumes and complementary places. Premises fit is
// part of the weights: streetFront for street-facing businesses and
// shoppingCentre for those that also trade well inside a mall. Regulatory use is kept separately in analysis.js.
const P = (weights, complements = []) => ({ weights, complements })
const profiles = {
  'Coffee shop': [
    'coffee',
    'commuters, office workers and residents',
    P(
      {
        residents: 12,
        workers: 15,
        storefronts: 10,
        rapidTransit: 12,
        busStops: 5,
        pedestrians: 10,
        students: 6,
        competition: 20,
        streetFront: 10,
      },
      ['coworking', 'library', 'university', 'college'],
    ),
  ],
  Supermarket: [
    'supermarket',
    'households doing weekly shopping',
    P(
      {
        residents: 35,
        mainRoad: 10,
        parking: 10,
        rapidTransit: 10,
        busStops: 5,
        competition: 25,
        streetFront: 5,
      },
      ['pharmacy', 'bank'],
    ),
  ],
  'Gaming café': [
    'gaming',
    'students and young adults, evenings',
    P(
      {
        students: 20,
        residents: 10,
        foodLeisure: 15,
        rapidTransit: 15,
        busStops: 5,
        pedestrians: 5,
        competition: 15,
        residentialZone: 10,
        visitors: 5,
      },
      ['video_games', 'games', 'computer', 'fast_food'],
    ),
  ],
  'Clothing store': [
    'clothing',
    'shoppers comparing stores',
    P(
      {
        retail: 30,
        pedestrians: 15,
        visitors: 10,
        rapidTransit: 15,
        competition: 10,
        residents: 5,
        streetFront: 10,
        shoppingCentre: 10,
      },
      [
        'shoes',
        'jewelry',
        'department_store',
        'fashion_accessories',
        'cosmetics',
      ],
    ),
  ],
  'Bakery café': [
    'bakery',
    'residents on daily errands',
    P(
      {
        residents: 25,
        storefronts: 10,
        pedestrians: 10,
        rapidTransit: 10,
        workers: 10,
        competition: 20,
        streetFront: 10,
        busStops: 5,
      },
      ['deli', 'greengrocer', 'butcher', 'cheese', 'supermarket'],
    ),
  ],
  Restaurant: [
    'restaurant',
    'diners, workers and visitors',
    P(
      {
        foodLeisure: 20,
        residents: 15,
        workers: 10,
        visitors: 10,
        rapidTransit: 10,
        pedestrians: 10,
        competition: 15,
        streetFront: 10,
      },
      ['bar', 'pub', 'theatre', 'cinema', 'hotel'],
    ),
  ],
  'Bubble tea shop': [
    'bubbleTea',
    'students and teenagers',
    P(
      {
        students: 20,
        schools: 10,
        foodLeisure: 15,
        rapidTransit: 15,
        pedestrians: 10,
        competition: 20,
        streetFront: 5,
        shoppingCentre: 10,
      },
      ['university', 'college', 'cinema', 'mall', 'games'],
    ),
  ],
  'Pizza shop': [
    'pizza',
    'households ordering takeout and delivery',
    P(
      {
        residents: 35,
        students: 10,
        mainRoad: 10,
        parking: 5,
        competition: 25,
        foodLeisure: 5,
        busStops: 5,
        streetFront: 5,
      },
      ['pub', 'bar', 'university', 'college'],
    ),
  ],
  'Ice cream shop': [
    'iceCream',
    'families and visitors near parks',
    P(
      {
        parks: 20,
        visitors: 15,
        pedestrians: 15,
        foodLeisure: 10,
        residents: 10,
        competition: 20,
        streetFront: 10,
      },
      ['beach', 'playground', 'cinema', 'viewpoint'],
    ),
  ],
  'Convenience store': [
    'convenience',
    'nearby residents',
    P(
      {
        residents: 40,
        busStops: 10,
        pedestrians: 10,
        competition: 30,
        streetFront: 10,
      },
      ['fuel', 'atm', 'laundry'],
    ),
  ],
  Bookstore: [
    'books',
    'readers and students',
    P(
      {
        students: 15,
        retail: 15,
        foodLeisure: 10,
        residents: 15,
        rapidTransit: 15,
        competition: 15,
        complements: 15,
        shoppingCentre: 5,
      },
      ['library', 'university', 'college', 'cafe'],
    ),
  ],
  Florist: [
    'florist',
    'gift buyers and event customers',
    P(
      {
        residents: 20,
        complements: 25,
        workers: 10,
        pedestrians: 10,
        competition: 20,
        streetFront: 10,
        mainRoad: 5,
      },
      [
        'hospital',
        'funeral_directors',
        'place_of_worship',
        'events_venue',
        'nursing_home',
      ],
    ),
  ],
  'Bike shop': [
    'bike',
    'riders and commuters',
    P(
      {
        cycling: 30,
        residents: 20,
        competition: 20,
        complements: 10,
        parks: 10,
        students: 10,
      },
      ['bicycle_rental', 'bicycle_repair_station', 'sports'],
    ),
  ],
  'Shoe store': [
    'shoes',
    'shoppers comparing stores',
    P(
      {
        retail: 30,
        pedestrians: 15,
        rapidTransit: 15,
        competition: 10,
        residents: 10,
        visitors: 10,
        streetFront: 5,
        shoppingCentre: 10,
      },
      ['clothes', 'department_store', 'mall', 'sports'],
    ),
  ],
  'Jewellery store': [
    'jewellery',
    'shoppers and visitors',
    P(
      {
        retail: 30,
        visitors: 15,
        pedestrians: 15,
        rapidTransit: 10,
        competition: 10,
        residents: 10,
        streetFront: 5,
        shoppingCentre: 15,
      },
      ['clothes', 'watches', 'mall', 'department_store', 'cosmetics'],
    ),
  ],
  'Pet supply store': [
    'pets',
    'pet owners in nearby homes',
    P(
      {
        residents: 30,
        parks: 15,
        complements: 15,
        parking: 10,
        competition: 20,
        mainRoad: 10,
      },
      ['veterinary', 'dog_park', 'pet_grooming', 'animal_boarding'],
    ),
  ],
  'Electronics store': [
    'electronics',
    'destination shoppers',
    P(
      {
        retail: 20,
        rapidTransit: 15,
        mainRoad: 10,
        parking: 10,
        students: 10,
        residents: 10,
        competition: 15,
        workers: 10,
        shoppingCentre: 10,
      },
      ['mall', 'department_store', 'copyshop', 'coworking'],
    ),
  ],
  'Gift shop': [
    'gifts',
    'visitors and shoppers',
    P(
      {
        visitors: 30,
        retail: 15,
        pedestrians: 20,
        rapidTransit: 10,
        competition: 15,
        streetFront: 10,
        shoppingCentre: 5,
      },
      ['hotel', 'attraction', 'museum', 'gallery', 'artwork', 'viewpoint'],
    ),
  ],
  'Thrift store': [
    'thrift',
    'students and budget shoppers',
    P(
      {
        residents: 25,
        students: 15,
        retail: 15,
        busStops: 10,
        competition: 15,
        rapidTransit: 10,
        streetFront: 10,
      },
      ['university', 'college', 'laundry', 'community_centre'],
    ),
  ],
  'Hair salon': [
    'hair',
    'regular local clients',
    P(
      {
        residents: 30,
        workers: 15,
        services: 10,
        busStops: 10,
        competition: 25,
        streetFront: 10,
      },
      ['beauty', 'cosmetics', 'massage'],
    ),
  ],
  'Barber shop': [
    'barber',
    'regular local clients',
    P(
      {
        residents: 30,
        workers: 15,
        students: 10,
        busStops: 10,
        competition: 25,
        streetFront: 10,
      },
      ['fitness_centre', 'pub', 'tattoo'],
    ),
  ],
  'Nail salon': [
    'nails',
    'regular local clients',
    P(
      {
        residents: 25,
        workers: 15,
        retail: 10,
        services: 10,
        competition: 25,
        pedestrians: 5,
        streetFront: 5,
        shoppingCentre: 10,
      },
      ['hairdresser', 'cosmetics', 'massage'],
    ),
  ],
  Gym: [
    'gym',
    'members who live or work nearby',
    P(
      {
        residents: 30,
        workers: 15,
        mainRoad: 10,
        parking: 10,
        busStops: 10,
        rapidTransit: 10,
        competition: 15,
      },
      ['sports', 'nutrition_supplements', 'physiotherapist', 'health_food'],
    ),
  ],
  'Yoga studio': [
    'yoga',
    'members who live nearby',
    P(
      {
        residents: 30,
        workers: 10,
        parks: 10,
        competition: 25,
        busStops: 10,
        rapidTransit: 10,
        complements: 5,
      },
      ['health_food', 'massage', 'physiotherapist', 'alternative'],
    ),
  ],
  'Dental clinic': [
    'dental',
    'nearby households',
    P(
      {
        residents: 40,
        workers: 10,
        busStops: 10,
        parking: 10,
        competition: 25,
        complements: 5,
      },
      ['pharmacy', 'doctors', 'doctor', 'clinic', 'optometrist'],
    ),
  ],
  'Physiotherapy clinic': [
    'physio',
    'patients referred by clinics and sports facilities',
    P(
      {
        residents: 25,
        complements: 25,
        parking: 15,
        busStops: 10,
        competition: 20,
        mainRoad: 5,
      },
      [
        'clinic',
        'doctors',
        'doctor',
        'hospital',
        'pharmacy',
        'fitness_centre',
        'sports_centre',
      ],
    ),
  ],
  'Photo studio': [
    'photo',
    'clients booking sessions',
    P(
      {
        workers: 15,
        visitors: 10,
        residents: 15,
        competition: 20,
        rapidTransit: 10,
        parking: 15,
        complements: 15,
      },
      ['events_venue', 'gallery', 'arts_centre', 'studio'],
    ),
  ],
  Laundromat: [
    'laundry',
    'renters without laundry at home',
    P({ residents: 50, competition: 30, busStops: 10, convenience: 10 }, [
      'convenience',
      'cafe',
    ]),
  ],
  'Bowling alley': [
    'bowling',
    'groups and families, evenings',
    P(
      {
        residents: 25,
        students: 10,
        mainRoad: 15,
        parking: 15,
        competition: 15,
        residentialZone: 10,
        foodLeisure: 10,
      },
      ['bar', 'pub', 'fast_food', 'cinema'],
    ),
  ],
  'Pool hall': [
    'pool',
    'adults in the evening',
    P(
      {
        students: 15,
        foodLeisure: 20,
        rapidTransit: 15,
        residentialZone: 15,
        competition: 15,
        residents: 10,
        busStops: 10,
      },
      ['bar', 'pub', 'nightclub', 'fast_food'],
    ),
  ],
}
export function builtInProfile(name) {
  const entry = profiles[name]
  if (!entry) return null
  const [key, customers, profile] = entry
  return { ...profile, competitors: shops[key], customers }
}

// Businesses without a built-in profile start from the closest archetype.
// The archetype, competitor words and weights are assumptions the person
// or the chat can edit.
export const archetypes = {
  food: [
    'restaurant|kitchen|grill|bistro|diner|eatery|food|noodle|dumpling|sushi|taco|burger|bar|pub|brewery|juice|dessert|tea|cafe|café|coffee|bakery',
    P(
      {
        foodLeisure: 20,
        residents: 15,
        workers: 10,
        visitors: 10,
        rapidTransit: 10,
        pedestrians: 10,
        competition: 15,
        streetFront: 10,
      },
      ['bar', 'pub', 'cinema'],
    ),
  ],
  leisure: [
    'lounge|game|games|arcade|club|karaoke|escape|bowling|billiard|axe|climbing|trampoline',
    P(
      {
        foodLeisure: 20,
        students: 15,
        rapidTransit: 15,
        residentialZone: 10,
        competition: 20,
        residents: 10,
        pedestrians: 10,
      },
      ['bar', 'pub', 'fast_food', 'cinema'],
    ),
  ],
  lessons: [
    'school|lesson|lessons|tutor|tutoring|academy|class|classes|learning|teach|music|piano|guitar|violin|language|art school',
    P(
      {
        residents: 30,
        schools: 25,
        competition: 20,
        busStops: 10,
        parking: 10,
        complements: 5,
      },
      ['school', 'library', 'community_centre'],
    ),
  ],
  studio: [
    'studio|pottery|ceramic|ceramics|craft|crafts|paint|painting|art|tattoo|recording|maker',
    P(
      {
        residents: 25,
        students: 10,
        competition: 20,
        parking: 10,
        busStops: 10,
        complements: 10,
        rapidTransit: 10,
        workers: 5,
      },
      ['arts_centre', 'gallery', 'art', 'craft'],
    ),
  ],
  health: [
    'clinic|therapy|therapist|health|medical|dental|massage|chiro|chiropractic|optometr|acupuncture|pharmacy|wellness|spa|counselling',
    P(
      {
        residents: 35,
        complements: 15,
        parking: 10,
        busStops: 10,
        competition: 25,
        workers: 5,
      },
      ['pharmacy', 'doctors', 'clinic'],
    ),
  ],
  fitness: [
    'gym|fitness|yoga|pilates|martial|boxing|dance|crossfit|spin|cycling studio',
    P(
      {
        residents: 30,
        workers: 15,
        busStops: 10,
        rapidTransit: 10,
        parking: 10,
        competition: 25,
      },
      ['sports', 'health_food'],
    ),
  ],
  retail: [
    'shop|store|boutique|market|mart|outlet|supply|supplies|goods|toys|games store|furniture|hardware',
    P(
      {
        retail: 20,
        residents: 20,
        pedestrians: 10,
        rapidTransit: 10,
        competition: 20,
        streetFront: 10,
        busStops: 10,
      },
      ['mall', 'department_store'],
    ),
  ],
  general: [
    '',
    P(
      {
        residents: 25,
        storefronts: 15,
        rapidTransit: 15,
        busStops: 10,
        competition: 25,
        streetFront: 10,
      },
      [],
    ),
  ],
}
const generic = new Set([
  'studio',
  'shop',
  'store',
  'lounge',
  'school',
  'centre',
  'center',
  'the',
  'and',
  'of',
  'a',
  'an',
  'for',
  'my',
  'new',
  'small',
  'local',
  'place',
  'business',
  'services',
  'service',
  'company',
  'co',
  'club',
  'house',
  'bar',
  'room',
])
// Close synonyms only. They widen recall for names without the exact word.
const synonyms = {
  pottery: ['pottery', 'ceramic', 'ceramics', 'clay'],
  piano: [
    'piano',
    'pianos',
    'music lessons',
    'music school',
    'conservatory',
    'keyboard',
  ],
  'board game': [
    'board game',
    'board games',
    'boardgame',
    'tabletop',
    'game cafe',
  ],
  game: ['games', 'gaming'],
  tea: ['tea', 'teahouse'],
  dance: ['dance', 'dancing', 'ballet'],
  tutor: ['tutor', 'tutoring', 'learning centre', 'education'],
  massage: ['massage', 'rmt'],
  tattoo: ['tattoo', 'tattoos', 'ink'],
  vape: ['vape', 'vapes', 'vapour', 'smoke shop'],
  cannabis: ['cannabis', 'dispensary', 'weed'],
}
const osmFor = {
  pottery: ['pottery'],
  'board game': ['games'],
  piano: ['music_school'],
  music: ['music_school', 'musical_instrument'],
  dance: ['dance', 'dancing_school'],
  tattoo: ['tattoo'],
  massage: ['massage'],
  cannabis: ['cannabis'],
  karaoke: [],
  climbing: ['climbing'],
  escape: ['escape_game'],
  tutor: ['prep_school'],
  language: ['language_school'],
  art: ['art', 'art_school'],
  pharmacy: ['pharmacy'],
  optometrist: ['optometrist', 'optician'],
  chiropractor: [],
  tea: ['tea'],
  vape: ['e-cigarette'],
}
export const normalizeName = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' ')
    .replace(/['’]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

export function archetypeFor(name) {
  const n = normalizeName(name)
  for (const [id, [pattern]] of Object.entries(archetypes))
    if (pattern && new RegExp('\\b(?:' + pattern + ')', 'i').test(n)) return id
  return 'general'
}
export function customCompetitors(name) {
  const n = normalizeName(name)
  const terms = new Set(),
    osm = new Set()
  for (const [key, list] of Object.entries(synonyms))
    if (new RegExp('\\b' + key + '\\b').test(n))
      list.forEach((t) => terms.add(t))
  for (const [key, list] of Object.entries(osmFor))
    if (new RegExp('\\b' + key).test(n)) list.forEach((k) => osm.add(k))
  const words = n.split(' ').filter((w) => w.length > 2 && !generic.has(w))
  if (!terms.size && words.length) terms.add(words.join(' '))
  for (const w of words) if (!terms.size || w.length > 4) terms.add(w)
  return { terms: [...terms], osm: [...osm], categories: [], custom: true }
}

// Whole-word matching on normalized names. A trailing s is optional so that
// "bike" matches "Bikes" but "tea" never matches "Steakhouse". Stems match
// inside a word, for compound names such as "FloPhysio" or "EuroNails";
// they need at least four letters so that short words cannot leak. Keep
// words win over exclusions ("Paul Bakery, Cafe and Restaurant").
export function nameMatcher({
  terms = [],
  brands = [],
  exclude = [],
  stems = [],
  excludeStems = [],
  keep = [],
}) {
  const words = [...terms, ...brands].map(normalizeName).filter(Boolean)
  const bad = exclude.map(normalizeName).filter(Boolean)
  const toRe = (list) =>
    list.length
      ? new RegExp(
          '(?:^| )(?:' +
            list.map((w) => RegExp.escape(w).replace(/\\ /g, ' ')).join('|') +
            ')s?(?= |$)',
        )
      : null
  const stemRe = (list) => {
    const clean = list
      .map(normalizeName)
      .filter((w) => w && w.length >= 4 && !w.includes(' '))
    return clean.length
      ? new RegExp('(?:' + clean.map((w) => RegExp.escape(w)).join('|') + ')')
      : null
  }
  const yes = toRe(words),
    no = toRe(bad),
    yesStem = stemRe(stems),
    noStem = stemRe(excludeStems),
    keeps = toRe(keep.map(normalizeName).filter(Boolean))
  const any = words.length || yesStem
  return (name) => {
    const n = normalizeName(name)
    if (keeps?.test(n)) return true
    if (no?.test(n) || noStem?.test(n)) return false
    if (!any) return true
    return Boolean(yes?.test(n) || yesStem?.test(n))
  }
}

// The profile used by one search: built-in or archetype defaults, then any
// edits from the search settings. Records each assumption and its origin.
export function assumptionsFor(name, config = {}) {
  const builtIn = builtInProfile(name)
  const archetype =
    config.archetype ?? (builtIn ? null : archetypeFor(name ?? ''))
  const base = builtIn ?? {
    ...archetypes[archetype][1],
    competitors: customCompetitors(name ?? ''),
    customers: 'assumed from the business name',
  }
  // The profile's own weights. Search edits ({measure, weight} pairs) are
  // applied by weightsFor in analysis.js, which records their origin.
  const weights = { ...base.weights }
  // Edited words replace the profile's words and brands. A word ending in *
  // matches inside longer names ("physio*" finds "FloPhysio").
  const edit = config.competitors
  const words = edit?.terms?.map((w) => w.trim()).filter(Boolean)
  const competitors = edit
    ? {
        terms: words
          ? words.filter((w) => !w.endsWith('*'))
          : (base.competitors.terms ?? []),
        brands: words ? [] : (base.competitors.brands ?? []),
        stems: words
          ? words.filter((w) => w.endsWith('*')).map((w) => w.slice(0, -1))
          : (base.competitors.stems ?? []),
        exclude: edit.exclude ?? base.competitors.exclude ?? [],
        excludeStems: edit.exclude ? [] : (base.competitors.excludeStems ?? []),
        keep: base.competitors.keep ?? [],
        osm: edit.osm ?? base.competitors.osm ?? [],
        categories: edit.categories ?? base.competitors.categories ?? [],
        cuisine: edit.osm ? null : (base.competitors.cuisine ?? null),
        named: edit.osm ? null : (base.competitors.named ?? null),
        ...(base.competitors.notCuisine && {
          notCuisine: base.competitors.notCuisine,
        }),
        ...(base.competitors.trustOsm && { trustOsm: true }),
        ...(base.competitors.custom && { custom: true }),
        edited: true,
      }
    : base.competitors
  return {
    name,
    builtIn: !!builtIn,
    archetype: builtIn ? null : archetype,
    customers: base.customers,
    weights,
    edited: !!(
      config.weights?.length ||
      config.competitors ||
      config.complements
    ),
    complements: config.complements ?? base.complements,
    competitors,
  }
}
export const catalogNames = Object.keys(profiles)
