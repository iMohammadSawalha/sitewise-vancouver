import { useState, useEffect } from 'react'
import { loadLayer } from './Overlays'

// Site coordinates can represent several units. A footprint is evidence of
// containment only. Never substitute the closest building for a missing match.
export function useSiteShape(site) {
  const [match, setMatch] = useState(null)
  const id = site?.id,
    build = site?.mode === 'build'
  useEffect(() => {
    if (!id) return
    let live = true
    // Parcels beyond the reviewed study set are in lots-extra.
    const lot = (data) =>
      data.features.find((f) => f.properties.id === id)?.geometry
    loadLayer(build ? 'lots' : 'site-shapes')
      .then(async (data) => {
        const shape = build
          ? {
              kind: 'lot',
              geometry: lot(data) ?? lot(await loadLayer('lots-extra')),
            }
          : data[id]
        if (live) setMatch({ id, ...shape })
      })
      .catch(() => {
        if (live) setMatch({ id })
      })
    return () => {
      live = false
    }
  }, [id, build])
  return id && match?.id === id ? match : null
}
