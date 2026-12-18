import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { VectorTile } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'
import {
  nearestStreet,
  streetCenter,
  streetURL,
  facingStreet,
  viewTarget,
  blockName,
} from '../src/streets.js'

test('street picking snaps to a segment, clamps at endpoints and faces along the road', () => {
  const road = {
    properties: { hblock: 'Example' },
    geometry: {
      type: 'MultiLineString',
      coordinates: [
        [
          [-123, 49],
          [-123, 49],
          [-122.99, 49],
        ],
        [
          [-122.99, 49],
          [-122.99, 49.01],
        ],
      ],
    },
  }
  const east = nearestStreet([road], { lng: -122.995, lat: 49.0001 })
  assert.equal(east.block, 'Example')
  assert.equal(east.heading, 90)
  assert.equal(east.lat, 49)
  assert.ok(Math.abs(east.metres - 11.132) < 0.01)
  const north = nearestStreet([road], { lng: -122.9899, lat: 49.011 })
  assert.equal(north.heading, 0)
  assert.equal(north.lat, 49.01)
  assert.ok(north.metres > 100)
})

test('Vancouver street links point to the same block with or without embedding', () => {
  const streets = JSON.parse(readFileSync('public/data/streets.json')).features
  const point = streetCenter(
    streets.find((f) => f.properties.hblock === '3200 E BROADWAY'),
  )
  const standalone = new URL(streetURL(point))
  const embedded = new URL(streetURL(point, 'example'))
  assert.equal(standalone.searchParams.get('key'), null)
  assert.equal(
    standalone.searchParams.get('viewpoint'),
    embedded.searchParams.get('location'),
  )
  assert.equal(
    standalone.searchParams.get('heading'),
    embedded.searchParams.get('heading'),
  )
  assert.equal(embedded.pathname, '/maps/embed/v1/streetview')
  assert.equal(embedded.searchParams.get('key'), 'example')
})

test('local 3D tiles carry usable polygon heights and explicit provenance', () => {
  const methods = new Set()
  for (const file of readdirSync('public/buildings').filter((f) =>
    f.endsWith('.pbf'),
  )) {
    const tile = new VectorTile(
      new PbfReader(readFileSync('public/buildings/' + file)),
    )
    const buildings = tile.layers.buildings
    for (let i = 0; i < buildings.length; i++) {
      const f = buildings.feature(i)
      const { method, height, base } = f.properties
      assert.equal(f.type, 3)
      assert.ok(base >= 0 && base < height && height < 400)
      if (method === 'outline') assert.equal(height, 6)
      methods.add(method)
    }
  }
  assert.deepEqual(methods, new Set(['height', 'levels', 'outline']))
})

test('street camera prefers the addressed road, avoids coincident positions and respects the search radius', () => {
  const road = (name, coordinates) => ({
    properties: { hblock: name },
    geometry: { type: 'LineString', coordinates },
  })
  const streets = [
    road('100 MAIN ST', [
      [-123, 49],
      [-123, 49.01],
    ]),
    road('300 W 1ST AV', [
      [-123.005, 49],
      [-122.995, 49],
    ]),
  ]
  const site = viewTarget({
    address: '106 Main Street',
    lat: 49.0001,
    lon: -122.9996,
  })
  const point = facingStreet(streets, site)
  assert.equal(point.block, '100 MAIN ST')
  assert.equal(point.heading, 90)
  assert.equal(point.roadHeading, 0)
  const onRoad = facingStreet(streets, { lat: 49.005, lng: -123 })
  assert.ok(onRoad.metres > 11 && onRoad.metres < 13)
  assert.equal(facingStreet(streets, { lat: 49.3, lng: -123 }), null)
  const building = viewTarget({
    kind: 'building',
    id: 5,
    geometry: {
      type: 'MultiPolygon',
      coordinates: [
        [
          [
            [-123.0004, 49],
            [-123.0002, 49],
            [-123.0002, 49.001],
            [-123.0004, 49],
          ],
        ],
      ],
    },
  })
  assert.equal(building.label, 'Building 5')
  assert.equal(facingStreet(streets, building).heading, 270)
})

test('candidate polygons cover the survey pin or reference the original development parcel', () => {
  const shapes = JSON.parse(readFileSync('public/data/site-shapes.json'))
  const sites = JSON.parse(readFileSync('data/sites.json'))
  const lots = JSON.parse(readFileSync('public/data/lots.json'))
  const ids = new Set(lots.features.map((f) => f.properties.id))
  const inside = ([x, y], ring) =>
    ring.reduce((hit, [a, b], i) => {
      const [c, d] = ring[(i + 1) % ring.length]
      return b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a
        ? !hit
        : hit
    }, false)
  for (const s of sites) {
    if (s.mode === 'build') {
      assert.ok(ids.has(s.id))
      continue
    }
    const match = shapes[s.id]
    if (!match) {
      assert.equal(s.id, 'S11593')
      continue
    }
    const g = match.geometry
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates
    assert.ok(
      polys.some((poly) =>
        poly.reduce((hit, ring) => hit !== inside([s.lon, s.lat], ring), false),
      ),
      s.id,
    )
  }
  assert.equal(shapes.S8468.kind, 'building')
  assert.equal(shapes.S740.kind, 'parcel')
})

test('capitalised City block names read in mixed case', () => {
  assert.equal(blockName('3200 E BROADWAY'), '3200 E Broadway')
  assert.equal(blockName('1000-1100 W 43RD AV'), '1000-1100 W 43rd Ave')
  assert.equal(blockName('7800 ST. GEORGE ST'), '7800 St. George St')
  assert.equal(blockName('2200 MCLEAN DRIVE'), '2200 McLean Drive')
  assert.equal(blockName("100 O'HARA LANE"), "100 O'Hara Lane")
  // Names that already use lowercase, and Arabic text, stay as they are.
  assert.equal(blockName('Public street'), 'Public street')
  assert.equal(blockName('شارع عام'), 'شارع عام')
})
