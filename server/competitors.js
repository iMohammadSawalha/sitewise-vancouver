import { catalog, rivalsFor, stores } from './analysis.js'
import { nearestShop, shopDistance, shopIds } from './catchments.js'

// One survey ID can fall inside several buffers. Preserve each relationship,
// including distinct businesses that share the same parcel-centre coordinates.
export function competitorMap(sites, business, radius, visible = true) {
  if (!visible) return { visible: false }
  const matches = rivalsFor(catalog.find((b) => b.name === business))
  const points = new Map()
  const candidates = sites.map((site, index) => {
    const inside = shopIds(site, radius).filter((id) => matches.has(id))
    const nearest = nearestShop(site.id, matches)
    const ids = inside.length || !nearest ? inside : [nearest.id]
    for (const id of ids) {
      const [, name, category, lon, lat, address] = stores.get(id)
      if (!points.has(id))
        points.set(id, { id, name, category, address, lat, lon, distances: [] })
      points
        .get(id)
        .distances.push({
          rank: index + 1,
          metres: shopDistance(site.id, id),
          outside: !inside.length,
        })
    }
    return { id: site.id, rank: index + 1, inside: inside.length }
  })
  const places = [...points.values()]
  for (const p of places)
    p.distances.sort((a, b) => a.metres - b.metres || a.rank - b.rank)
  places.sort(
    (a, b) => a.distances[0].metres - b.distances[0].metres || a.id - b.id,
  )
  return {
    visible: true,
    business,
    radius,
    candidates,
    places,
    inside: places.filter((p) => p.distances.some((d) => !d.outside)).length,
    coverage:
      'Possible competitors matched by survey name in Vancouver. For a site with no match inside its buffer, the closest mapped rival is marked outside.',
  }
}
