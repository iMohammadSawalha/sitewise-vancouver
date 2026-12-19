import { profileFor } from './analysis.js'
import { competitorsFor } from './measures.js'
import { sitePoint } from './catchments.js'

// One competitor can fall inside several buffers. Preserve each relationship,
// including distinct businesses that share the same parcel-centre coordinates.
// Competitors come from the same definition as the ranking: storefront
// survey names, OSM categories and OSM places merged with the survey.
export function competitorMap(
  sites,
  business,
  radius,
  visible = true,
  config = {},
) {
  if (!visible) return { visible: false }
  const set = competitorsFor(profileFor(business, config).competitors)
  const points = new Map()
  const candidates = sites.map((site, index) => {
    const [x, y] = sitePoint(site.id) ?? [site.x, site.y]
    const hits = []
    let nearest = null
    for (const p of set.points) {
      const d = Math.hypot(p.x - x, p.y - y)
      if (d <= radius) hits.push([p, d])
      if (!nearest || d < nearest[1]) nearest = [p, d]
    }
    const ids = hits.length || !nearest ? hits : [nearest]
    for (const [p, d] of ids) {
      if (!points.has(p.id))
        points.set(p.id, {
          id: p.id,
          name: p.name,
          category: p.category,
          address: p.address,
          lat: p.lat,
          lon: p.lon,
          source: p.source === 'osm' ? 'osm' : p.osm ? 'survey+osm' : 'survey',
          distances: [],
        })
      points.get(p.id).distances.push({
        rank: index + 1,
        metres: Math.round(d),
        outside: !hits.length,
      })
    }
    return { id: site.id, rank: index + 1, inside: hits.length }
  })
  const places = [...points.values()]
  for (const p of places)
    p.distances.sort((a, b) => a.metres - b.metres || a.rank - b.rank)
  places.sort(
    (a, b) =>
      a.distances[0].metres - b.distances[0].metres ||
      String(a.id).localeCompare(String(b.id)),
  )
  return {
    visible: true,
    business,
    radius,
    candidates,
    places,
    inside: places.filter((p) => p.distances.some((d) => !d.outside)).length,
    sources: set.counts,
    coverage:
      'Possible competitors matched by whole words and category in the 2026 storefront survey, plus OpenStreetMap places of the matching categories. An OSM place within 40 m of a similar survey name is the same business. For a site with no match inside its buffer, the closest mapped competitor is marked outside.',
  }
}
