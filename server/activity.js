import { trafficAt } from './traffic.js'
import { measurement } from './proximity.js'

// A transparent activity proxy, not a prediction of customers or real-time flow.
export function activityMeasure(config, stores, b) {
  const campus = measurement(
    { target: 'place', category: 'university' },
    stores,
    b,
    config.radius,
  )
  const pedestrian = { ...config, trafficMode: 'Pedestrians' }
  return (site, ids) => {
    const junction = trafficAt(site, pedestrian)
    const mix = new Set()
    let destinations = 0
    for (const id of ids) {
      const category = stores.get(id)[2]
      mix.add(category)
      if (['Food & Beverage', 'Entertainment and Leisure'].includes(category))
        destinations++
    }
    const universities = campus(site)
    const scale = (500 / config.radius) ** 2
    const factors = [
      [30, (ids.length * scale) / 150],
      [15, mix.size / 6],
      [15, (destinations * scale) / 40],
      [10, 1 - site.transit / 1500],
      [5, universities],
    ]
    if (junction) factors.push([25, junction.component / 100])
    const points = factors.reduce(
      (sum, [weight, x]) => sum + weight * Math.min(1, Math.max(0, x)),
      0,
    )
    const total = factors.reduce((sum, [weight]) => sum + weight, 0)
    return {
      value: Math.round((100 * points) / total),
      categories: mix.size,
      destinations,
      universities,
      pedestrians: junction?.value ?? null,
      date: junction?.periods[junction.period].date,
      metres: junction?.metres,
      p95: junction?.p95,
    }
  }
}
