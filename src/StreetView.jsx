import React, { useState, useEffect, useRef } from 'react'
import {
  ExternalLink,
  Maximize2,
  Minimize2,
  LocateFixed,
  Search,
  X,
  RotateCw,
  MapPin,
  Crosshair,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import L from 'leaflet'
import { loadLayer } from './Overlays'
import Viewfinder from './Viewfinder'
import {
  nearestStreet,
  streetCenter,
  streetURL,
  facingStreet,
  viewTarget,
} from './streets'

export function StreetCard({
  point,
  embedKey,
  close,
  show3D,
  panorama = false,
  sites,
  onCandidate,
}) {
  const dialog = useRef(null)
  const expandButton = useRef(null)
  const [inspection, setInspection] = useState(false)
  const [opened, setOpened] = useState(null)
  const embed = Boolean(embedKey && (panorama || opened === point))
  const target = point.target
  const rank = sites.findIndex((s) => s.id === target?.siteId)
  const [settings, setSettings] = useState(null)
  const camera =
    settings?.point === point
      ? settings
      : { heading: point.heading, fov: 85, revision: 0 }
  const heading = Math.round(camera.heading + 360) % 360
  const aim = (degrees, fov = camera.fov) =>
    setSettings({
      point,
      heading: (degrees + 360) % 360,
      fov,
      revision: camera.revision + 1,
    })
  const view = { ...point, heading, fov: camera.fov }
  const face =
    target?.kind === 'building'
      ? 'Recenter on building'
      : target?.kind === 'site'
        ? 'Recenter on site'
        : target
          ? 'Recenter on target'
          : 'Recenter'
  const resize = (full) => {
    // Keep the same iframe mounted so dragging or walking survives resizing.
    const card = dialog.current
    card.close()
    if (full) card.showModal()
    else card.show()
    setInspection(full)
    expandButton.current?.focus({ preventScroll: true })
  }
  const [unavailable, setUnavailable] = useState('')
  const move = async (step) => {
    const streets = await loadLayer('streets').catch(() => null)
    if (!streets) return setUnavailable('Street data unavailable. Try again.')
    for (let n = 1; n <= sites.length; n++) {
      const next =
        ((rank < 0 && step < 0 ? 0 : rank) + step * n + sites.length) %
        sites.length
      if (next === rank) break
      const site = sites[next]
      const location = facingStreet(streets.features, viewTarget(site))
      if (location) {
        setUnavailable('')
        onCandidate(location, site)
        return
      }
    }
    setUnavailable('No other candidate has a public street within 100 m.')
  }
  const fullscreenLabel = inspection ? 'Exit full screen' : 'Full screen'
  const Toggle = inspection ? Minimize2 : Maximize2
  return (
    <dialog
      ref={dialog}
      open
      aria-label="Street View inspection"
      className={'street-card float' + (embed ? ' expanded' : '')}
      onCancel={(event) => {
        event.preventDefault()
        resize(false)
      }}
    >
      <div className="line inspection-head">
        <div className="street-title" aria-live="polite">
          <b title={target?.label || point.block}>
            {target?.label || point.block}
          </b>
          <small>
            {target
              ? point.block +
                ' · ' +
                Math.round(point.metres) +
                (embed ? ' m' : ' m to target')
              : point.roadClass || 'Public street'}
            {!embed && ' · ' + heading + '°'}
          </small>
        </div>
        {embed && sites.length > 1 && (
          <div
            className="site-stepper"
            role="group"
            aria-label="Compare candidates"
          >
            <button
              aria-label="Previous candidate"
              title="Previous candidate"
              onClick={() => move(-1)}
            >
              <ChevronLeft size={17} />
            </button>
            <span>{rank >= 0 ? rank + 1 + ' / ' + sites.length : 'Sites'}</span>
            <button
              aria-label="Next candidate"
              title="Next candidate"
              onClick={() => move(1)}
            >
              <ChevronRight size={17} />
            </button>
          </div>
        )}
        {embed && (
          <button
            className="expand-street"
            ref={expandButton}
            aria-label={fullscreenLabel}
            title={fullscreenLabel}
            onClick={() => resize(!inspection)}
          >
            <Toggle size={16} />
            <span>{fullscreenLabel}</span>
          </button>
        )}
        <button
          aria-label="Close street view"
          title="Close street view"
          onClick={close}
        >
          <X size={17} />
        </button>
      </div>
      {unavailable && <small role="status">{unavailable}</small>}
      {embed && (
        <div className="panorama-pair">
          <iframe
            key={[point.lat, point.lng, target?.siteId, camera.revision].join(
              ',',
            )}
            title="360° street panorama"
            src={streetURL(view, embedKey)}
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
          <Viewfinder
            point={point}
            heading={heading}
            fov={camera.fov}
            aim={aim}
            rank={rank + 1}
          />
        </div>
      )}
      <div className="camera-modes">
        {(target || embed) && (
          <button className="recenter" onClick={() => aim(point.heading, 85)}>
            <LocateFixed size={15} />
            {face}
          </button>
        )}
        <button onClick={() => aim(point.roadHeading ?? point.heading, 85)}>
          Along street
        </button>
        <button
          aria-pressed={camera.fov === 100}
          onClick={() => aim(heading, camera.fov === 100 ? 85 : 100)}
        >
          Wide view
        </button>
      </div>
      <div className="street-actions">
        {embedKey && !embed ? (
          <button className="primary" onClick={() => setOpened(point)}>
            Show 360° panorama
          </button>
        ) : (
          <a
            className={embed ? 'open-maps' : 'primary'}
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
        {embed && (
          <button
            aria-label="Turn left 15 degrees"
            title="Turn left 15°"
            onClick={() => aim(heading - 15)}
          >
            <ChevronLeft size={18} />
          </button>
        )}
        <button
          title="Reverse direction"
          aria-label="Reverse direction"
          onClick={() => aim(heading + 180)}
        >
          <RotateCw size={17} />
        </button>
        {embed && (
          <button
            aria-label="Turn right 15 degrees"
            title="Turn right 15°"
            onClick={() => aim(heading + 15)}
          >
            <ChevronRight size={18} />
          </button>
        )}
      </div>
      <small className="view-note">
        {embed
          ? 'Drag to look around or tap the map to aim. The map shows the estimated starting view only.'
          : 'Google opens the nearest available panorama. Coverage varies by street.'}
        {inspection && (
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noopener noreferrer"
          >
            © OpenStreetMap · OpenFreeMap · OpenMapTiles
          </a>
        )}
      </small>
    </dialog>
  )
}

export default function StreetView({
  map,
  initial,
  near,
  sites,
  panorama,
  embedKey,
  close,
  show3D,
}) {
  const [point, setPoint] = useState(initial)
  const [aiming, setAiming] = useState(false)
  const [openNow, setOpenNow] = useState(panorama)
  function select(value, open = false) {
    setOpenNow(open)
    setPoint(value)
    setQuery('')
    setAiming(false)
    setError(
      value
        ? ''
        : 'No public street within 100 m. Select a point closer to a road.',
    )
  }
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
          select(facingStreet(data.features, near), panorama)
        }
      })
      .catch(() => {
        if (live) setError('Street layer unavailable. Try again.')
      })
    return () => {
      live = false
    }
  }, [initial, near, panorama])
  useEffect(() => {
    if (!streets) return
    const click = ({ latlng }) => {
      if (aiming) {
        select(
          facingStreet(streets, {
            lat: latlng.lat,
            lng: latlng.lng,
            label: 'Selected point',
            kind: 'point',
          }),
        )
        return
      }
      const nearest = nearestStreet(streets, latlng)
      select(nearest?.metres <= 100 ? nearest : null)
    }
    map.on('click', click)
    return () => map.off('click', click)
  }, [map, streets, aiming])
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
    if (point.target) {
      L.polyline([point, point.target], {
        color: '#573cee',
        weight: 2,
        dashArray: '4 4',
        interactive: false,
      }).addTo(group)
      L.circleMarker(point.target, {
        radius: 7,
        color: '#fff',
        weight: 2,
        fillColor: '#6039e8',
        fillOpacity: 1,
        interactive: false,
      }).addTo(group)
    }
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
  const currentSite = sites.findIndex(
    (site) => site.id === point?.target?.siteId,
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
        {!text && streets && (
          <div className="aim-tools">
            <button
              aria-pressed={aiming}
              onClick={() => {
                setAiming(!aiming)
                setError('')
              }}
            >
              <Crosshair size={14} />
              {aiming ? 'Cancel aim' : 'Aim at map'}
            </button>
            {!!sites.length && (
              <select
                aria-label="View a candidate in 360°"
                value={currentSite < 0 ? '' : currentSite}
                onChange={(e) =>
                  select(
                    facingStreet(
                      streets,
                      viewTarget(sites[Number(e.target.value)]),
                    ),
                    true,
                  )
                }
              >
                <option value="" disabled>
                  View candidate…
                </option>
                {sites.map((s, i) => (
                  <option key={s.id} value={i}>
                    #{i + 1} · {s.address}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
        {text && streets ? (
          matches.length ? (
            matches.map((f, i) => (
              <button
                key={i}
                onClick={() => {
                  select(streetCenter(f))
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
          (!point || aiming) && (
            <p>
              {error ||
                (aiming
                  ? 'Click a building or point to face it from the street.'
                  : '') ||
                (!streets
                  ? 'Loading public streets…'
                  : 'Click a street on the map to explore it in 360°.')}
            </p>
          )
        )}
      </div>
      {point && !text && !aiming && (
        <StreetCard
          sites={sites}
          onCandidate={(next) => select(next, true)}
          panorama={openNow}
          point={point}
          show3D={show3D}
          embedKey={embedKey}
          close={() => setPoint(null)}
        />
      )}
    </>
  )
}
