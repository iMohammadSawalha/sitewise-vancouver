import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { VectorTile } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'
import { nearestStreet, streetCenter, streetURL } from '../src/streets.js'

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
