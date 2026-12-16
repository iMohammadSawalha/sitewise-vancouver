import React, { useState, useEffect } from 'react'
import { ExternalLink, Search, X, RotateCw, MapPin } from 'lucide-react'
import L from 'leaflet'
import { loadLayer } from './Overlays'
import { nearestStreet, streetCenter, streetURL } from './streets'

export function StreetCard({ point, embedKey, close, show3D }) {
  const [reverse, setReverse] = useState(false)
  const [embed, setEmbed] = useState(false)
  const view = {
    ...point,
    heading: (point.heading + (reverse ? 180 : 0)) % 360,
  }
  return (
    <div className={'street-card float' + (embed ? ' expanded' : '')}>
      <div className="line">
        <b>{point.block}</b>
        <button aria-label="Close street view" onClick={close}>
          <X size={17} />
        </button>
      </div>
      <small>
        {point.roadClass || 'Street'} · Facing {Math.round(view.heading) % 360}°
      </small>
      {embed && (
        <iframe
          title="360° street panorama"
          src={streetURL(view, embedKey)}
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      )}
      <div className="street-actions">
        {embedKey && !embed ? (
          <button className="primary" onClick={() => setEmbed(true)}>
            Show 360° panorama
          </button>
        ) : (
          <a
            className="primary"
            href={streetURL(view)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Google Street View <ExternalLink size={14} />
          </a>
        )}
        {show3D && (
          <button
            title="Show this block in 3D"
            aria-label="Show this block in 3D"
            onClick={() => show3D(point)}
          >
            3D
          </button>
        )}
        <button
          title="Reverse direction"
          aria-label="Reverse direction"
          onClick={() => setReverse(!reverse)}
        >
          <RotateCw size={17} />
        </button>
      </div>
      <small>
        Google opens the nearest available panorama. Coverage varies by street.
      </small>
    </div>
  )
}

export default function StreetView({
  map,
  initial,
  near,
  embedKey,
  close,
  show3D,
}) {
  const [point, setPoint] = useState(initial)
  const [streets, setStreets] = useState(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  useEffect(() => {
    let live = true
    loadLayer('streets')
      .then((data) => {
        if (!live) return
        setStreets(data.features)
        if (!initial && near) {
          const closest = nearestStreet(data.features, near)
          if (closest?.metres <= 100) setPoint(closest)
        }
      })
      .catch(() => {
        if (live) setError('Street layer unavailable. Try again.')
      })
    return () => {
      live = false
    }
  }, [initial, near])
  useEffect(() => {
    if (!streets) return
    const click = ({ latlng }) => {
      const nearest = nearestStreet(streets, latlng)
      setQuery('')
      if (!nearest || nearest.metres > 100) {
        setError(
          'No public street within 100 m. Select a point closer to a road.',
        )
        setPoint(null)
      } else {
        setPoint(nearest)
        setError('')
      }
    }
    map.on('click', click)
    return () => map.off('click', click)
  }, [map, streets])
  useEffect(() => {
    if (!point) return
    const group = L.layerGroup().addTo(map)
    L.geoJSON(point.geometry, {
      style: { color: '#15758c', weight: 7, opacity: 0.85 },
      interactive: false,
    }).addTo(group)
    L.circleMarker(point, {
      radius: 9,
      fillColor: '#116780',
      color: 'white',
      weight: 3,
      fillOpacity: 1,
      interactive: false,
    }).addTo(group)
    const zoom = Math.max(map.getZoom(), 16.4)
    const center = map.project(point, zoom).add([0, 40])
    map.setView(map.unproject(center, zoom), zoom, { animate: false })
    return () => group.remove()
  }, [map, point])
  const text = query
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
    .replace(
      /\b(east|west|north|south|street|avenue|boulevard|road|drive|place)\b/g,
      (word) =>
        ({
          east: 'e',
          west: 'w',
          north: 'n',
          south: 's',
          street: 'st',
          avenue: 'av',
          boulevard: 'blvd',
          road: 'rd',
          drive: 'dr',
          place: 'pl',
        })[word],
    )
  const matches = []
  if (text && streets) {
    const blocks = new Set()
    for (const f of streets) {
      const name = f.properties.hblock
      if (!name || blocks.has(name) || !name.toLowerCase().includes(text))
        continue
      blocks.add(name)
      matches.push(f)
      if (matches.length === 6) break
    }
  }
  return (
    <>
      <div className="street-search float">
        <div className="inline">
          <Search size={17} />
          <input
            placeholder="Find a street or block"
            aria-label="Find a street or block"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setError('')
            }}
          />
          <button aria-label="Exit street selection" onClick={close}>
            <X size={17} />
          </button>
        </div>
        {text && streets ? (
          matches.length ? (
            matches.map((f, i) => (
              <button
                key={i}
                onClick={() => {
                  setPoint(streetCenter(f))
                  setQuery('')
                }}
              >
                <MapPin size={14} />
                {f.properties.hblock}
              </button>
            ))
          ) : (
            <p>No matching blocks</p>
          )
        ) : (
          <p>
            {error ||
              (!streets
                ? 'Loading public streets…'
                : 'Click a street on the map to explore it in 360°.')}
          </p>
        )}
      </div>
      {point && !text && (
        <StreetCard
          key={point.lat + ',' + point.lng}
          point={point}
          show3D={show3D}
          embedKey={embedKey}
          close={() => setPoint(null)}
        />
      )}
    </>
  )
}
