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
    loadLayer(build ? 'lots' : 'site-shapes')
      .then((data) => {
        const shape = build
          ? {
              kind: 'lot',
              geometry: data.features.find((f) => f.properties.id === id)
                ?.geometry,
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
