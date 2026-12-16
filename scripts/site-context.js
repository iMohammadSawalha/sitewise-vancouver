// Build a small self-contained context file per site for the hosted image.
// A first map click then reads only the geometries around that candidate.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { gzipSync, gunzipSync } from 'node:zlib'

const index = JSON.parse(gunzipSync(readFileSync('data/nearby.json.gz')))
mkdirSync('data/context', { recursive: true })
for (const [site, refs] of Object.entries(index.sites)) {
  if (!/^[A-Za-z0-9]+$/.test(site)) throw Error('Invalid site ID')
  const subset = { sites: { [site]: refs } }
  for (const [layer, entries] of Object.entries(refs)) {
    subset[layer] = Object.fromEntries(
      entries.map(([id]) => [id, index[layer][id]]),
    )
  }
  writeFileSync(
    'data/context/' + site + '.gz',
    gzipSync(JSON.stringify(subset), { level: 1 }),
  )
}
