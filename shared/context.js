// The same IDs name map overlays and precomputed candidate-to-geometry joins.
export const contextLayers = {
  housingZones: ['Residential zoning', '#bb6f3b'],
  industrial: ['Industrial zoning', '#9255b5'],
  commercial: ['Commercial zoning', '#315fc5'],
  development: ['Comprehensive development zones', '#89643c'],
  arterials: ['Main roads', '#db582c'],
  collectors: ['Collector streets', '#ad6a22'],
  quietStreets: ['Residential streets', '#25857b'],
  highways: ['Highways', '#a3343c'],
  cycleways: ['Cycle paths', '#00865d'],
  pedestrianWays: ['Pedestrian streets', '#8358ad'],
  stairs: ['Outdoor steps', '#a86c40'],
  bridges: ['Road and foot bridges', '#535bb6'],
  railways: ['Rail tracks', '#ac3f74'],
  streams: ['Streams and canals', '#007eb0'],
}
export const areaLayers = [
  'housingZones',
  'industrial',
  'commercial',
  'development',
]
export const isPointLayer = (key) => key.startsWith('poi:')
export const pointKey = (kind) => 'poi:' + kind
export const pointColor = (key) =>
  ['#09795a', '#bb4523', '#3854bd', '#a13c79', '#77552c', '#32718e'][
    Array.from(key).reduce((n, c) => n + c.charCodeAt(0), 0) % 6
  ]
