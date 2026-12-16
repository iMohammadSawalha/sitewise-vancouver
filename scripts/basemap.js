// Local ODbL tile extract. Keep provider attribution and original MVT features.
import { mkdir, writeFile } from 'node:fs/promises'
import { VectorTile } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'
const meta = await (await fetch('https://tiles.openfreemap.org/planet')).json()
const jobs = []
for (const z of [11, 12, 13]) {
  const x = (lon) => Math.floor(((lon + 180) / 360) * 2 ** z)
  const y = (lat) =>
    Math.floor(
      (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) *
        2 ** (z - 1),
    )
  const margin = z === 11 ? 0.11 : z === 12 ? 0.06 : 0.025
  for (let i = x(-123.23 - margin); i <= x(-123.015 + margin); i++) {
    for (let j = y(49.325 + margin); j <= y(49.194 - margin); j++) {
      jobs.push([z, i, j])
    }
  }
}
console.log(jobs.length, 'tiles')
await mkdir('public/base', { recursive: true })
await writeFile(
  'public/base/source.json',
  JSON.stringify({ url: meta.tiles[0], attribution: meta.attribution }),
)
async function worker() {
  while (jobs.length) {
    const [z, x, y] = jobs.shift()
    const url = meta.tiles[0]
      .replace('{z}', z)
      .replace('{x}', x)
      .replace('{y}', y)
    const r = await fetch(url)
    if (!r.ok) throw Error(url + ' ' + r.status)
    const buf = new Uint8Array(await r.arrayBuffer())
    const t = new VectorTile(new PbfReader(buf))
    if (!Object.keys(t.layers).length) throw Error('No layers')
    await writeFile('public/base/' + [z, x, y].join('-') + '.pbf', buf)
  }
}
await Promise.all(Array.from({ length: 4 }, worker))
