import { attachmentParts } from './attachments.js'
import { maxBytes } from '../shared/attachments.js'
import {
  pointFeatures,
  exploreSchema,
  exploreMap,
  featureInputs,
  mapFeatures,
  viewSchema,
} from './map.js'
import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { resolve, extname } from 'node:path'
import { z } from 'zod'
import { connect, metadata } from './tools.js'
import { schema, auditSearch, stores } from './analysis.js'
import {
  rankingSchema,
  draftSchema,
  rankingInputs,
  missingFields,
} from './search.js'
import { createChatAccess } from './chatAccess.js'
import { createChatLimits } from './chatLimits.js'
import { agent } from './chat.js'

const hosted = process.env.RENDER === 'true'
const access = createChatAccess(
  process.env.SITEWISE_ACCESS_CODE?.trim(),
  hosted,
)
const reserveChat = hosted ? createChatLimits() : null
const mcp = await connect()
const meta = metadata(mcp.tools)
const dev = process.argv.includes('--dev')
  ? await (
      await import('vite')
    ).createServer({
      server: {
        middlewareMode: true,
        fs: { deny: ['.env', '.env.*', '**/.git/**', '**/data/raw/**'] },
      },
      appType: 'spa',
    })
  : null
const mapContextSchema = z.object({
  mode: z.enum(['2d', 'city', 'street']),
  highlightedSiteId: z.string().max(40).optional(),
  selected: z
    .object({
      kind: z.enum(['site', 'feature', 'building', 'street']),
      label: z.string().max(400),
      id: z.string().max(40).optional(),
      lat: z.number().min(-90).max(90),
      lon: z.number().min(-180).max(180),
    })
    .optional(),
  layers: z
    .array(
      z.object({
        key: z.string().max(100),
        status: z.enum(['loading', 'ready', 'error']),
        count: z.number().int().nonnegative().optional(),
      }),
    )
    .max(100),
  visibleNames: z.array(z.string().max(120)).max(20),
})
const bodySchema = z.object({
  audience: z.enum(['owner', 'analyst']).default('owner'),
  mapContext: mapContextSchema.optional(),
  config: draftSchema,
  viewport: schema.bounds.optional(),
  view: viewSchema.optional(),
  message: z.string().trim().max(2000).optional(),
  language: z.enum(['en', 'ar']).default('en'),
  previous: z
    .array(z.object({ id: z.string().max(40), address: z.string().max(160) }))
    .max(30)
    .default([]),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(5000),
      }),
    )
    .max(8)
    .default([]),
})
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.gpkg': 'application/geopackage+sqlite3',
  '.qgz': 'application/zip',
}
async function serve(req, res) {
  const path = new URL(req.url, 'http://localhost').pathname
  const json = (data, status = 200) => {
    res.writeHead(status, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(data))
  }
  if (path === '/data/businesses.json') return json([...stores.values()])
  if (path === '/api/meta') {
    res.setHeader('Cache-Control', 'private, no-store')
    return json({
      ...meta,
      access: access.status(req.headers.cookie),
      // Maps Embed uses a public, website-restricted browser key.
      mapsEmbedKey: process.env.PUBLIC_MAPS_EMBED_KEY?.trim() || undefined,
    })
  }
  if (path === '/api/points') {
    try {
      return json(
        pointFeatures(
          new URL(req.url, 'http://localhost').searchParams.get('layer'),
        ),
      )
    } catch {
      return json({ error: 'Unknown category' }, 400)
    }
  }
  if (path === '/api/explore' && req.method === 'GET') {
    try {
      const query = new URL(req.url, 'http://localhost').searchParams.get('q')
      return json(exploreMap(exploreSchema.parse(JSON.parse(query))))
    } catch {
      return json({ error: 'Could not load place selections.' }, 400)
    }
  }
  if (path === '/api/map-features') {
    const params = new URL(req.url, 'http://localhost').searchParams
    try {
      return json(
        mapFeatures(
          featureInputs.parse({
            ids: params.getAll('id'),
            radius: Number(params.get('radius')),
            requested: params.getAll('layer'),
          }),
        ),
      )
    } catch {
      return json({ error: 'Could not load the requested site layers.' }, 400)
    }
  }
  if (path === '/api/competitors') {
    const params = new URL(req.url, 'http://localhost').searchParams
    try {
      return json(
        await mcp.invoke('map_competitors', {
          business: params.get('business'),
          radius: Number(params.get('radius')),
          ids: params.getAll('id'),
          ...(params.has('settings') && {
            settings: JSON.parse(params.get('settings')),
          }),
        }),
      )
    } catch {
      return json({ error: 'Could not load the competitor layer.' }, 400)
    }
  }
  if (path === '/api/nearby') {
    const params = new URL(req.url, 'http://localhost').searchParams
    try {
      return json(
        await mcp.invoke('nearby_features', {
          id: params.get('id'),
          business: params.get('business'),
          radius: params.has('radius')
            ? Number(params.get('radius'))
            : undefined,
          map: true,
          ...(params.has('settings') && {
            settings: JSON.parse(params.get('settings')),
          }),
        }),
      )
    } catch {
      return json({ error: 'Could not load nearby features.' }, 400)
    }
  }
  if (
    (path === '/api/search' ||
      path === '/api/access' ||
      path === '/api/audit' ||
      path === '/api/explore') &&
    req.method === 'POST'
  ) {
    const abort = new AbortController()
    res.on('close', () => {
      if (!res.writableEnded) abort.abort()
    })
    let emit, reservation
    try {
      if (
        !req.headers['content-type']?.startsWith('application/json') ||
        (req.headers.origin &&
          new URL(req.headers.origin).host !== req.headers.host)
      )
        return json({ error: 'Invalid request origin.' }, 403)
      const limit =
        path === '/api/search' ? Math.ceil((maxBytes * 4) / 3) + 66000 : 64000
      let body = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        body += chunk
        if (body.length > limit)
          return json({ error: 'Message too large.' }, 413)
      }
      if (path === '/api/audit')
        return json(
          auditSearch(z.object(rankingSchema).parse(JSON.parse(body))),
        )
      if (path === '/api/explore')
        return json(exploreMap(exploreSchema.parse(JSON.parse(body))))
      if (path === '/api/access') {
        res.setHeader('Cache-Control', 'private, no-store')
        const { code } = z
          .object({ code: z.string().max(200).nullable() })
          .parse(JSON.parse(body))
        const result = access.update(req.headers.cookie, code)
        if (result.error) return json({ error: result.error }, result.status)
        res.setHeader('Set-Cookie', result.cookie)
        return json(result.access)
      }
      const { attachments = [], ...request } = JSON.parse(body)
      if (JSON.stringify(request).length > 64000)
        return json({ error: 'Message too large.' }, 413)
      const {
        message,
        config,
        previous,
        history,
        view,
        language,
        viewport,
        audience,
        mapContext,
      } = bodySchema.parse(request)
      const parts = attachmentParts(attachments)
      if (parts.length && !message)
        return json({ error: 'Enter a question for the attached files.' }, 400)
      const trace = []
      let analysis
      const call = async (name, args) => {
        abort.signal.throwIfAborted()
        const started = performance.now()
        const step = trace.length
        emit?.({ type: 'tool', step, name, args })
        let result
        try {
          result = await mcp.invoke(name, args)
        } catch (err) {
          const entry = {
            name,
            args,
            ms: Math.round(performance.now() - started),
            error: true,
            output: err.message,
          }
          trace.push(entry)
          emit?.({ type: 'toolDone', step, entry })
          throw err
        }
        if (name === 'rank_sites') analysis = result
        const entry = {
          name,
          args,
          ...(result.error && { error: true }),
          ms: Math.round(performance.now() - started),
          output:
            name === 'rank_sites'
              ? {
                  eligible: result.eligible,
                  excluded: result.excluded,
                  ids: result.results.map((s) => s.id),
                }
              : result,
        }
        trace.push(entry)
        emit?.({
          type: 'toolDone',
          step,
          entry,
          analysis: name === 'rank_sites' ? result : undefined,
        })
        return result
      }
      let reply,
        draft = config
      if (!message) {
        if (missingFields(config).length)
          return json({ error: 'Enter a business in chat first.' }, 400)
        await call('zoning_rules', { business: config.business })
        await call('rank_sites', rankingInputs(config))
      } else {
        if (!meta.openai)
          return json(
            {
              error:
                'GPT-6 Luna needs an OpenAI API key. Check the server settings.',
            },
            503,
          )
        if (!access.status(req.headers.cookie).until)
          reservation = reserveChat?.()
        if (reservation?.error) {
          res.setHeader('Retry-After', String(reservation.retry))
          return json({ error: reservation.error }, 429)
        }
        if (req.headers.accept?.includes('application/x-ndjson')) {
          res.writeHead(200, {
            'Content-Type': 'application/x-ndjson; charset=utf-8',
            'Cache-Control': 'no-store, no-transform',
            'X-Accel-Buffering': 'no',
          })
          res.flushHeaders()
          emit = (event) => {
            if (!res.destroyed) res.write(JSON.stringify(event) + '\n')
          }
        }
        const turn = await agent(
          message,
          config,
          previous,
          history,
          mcp.tools,
          call,
          fetch,
          {
            emit,
            signal: abort.signal,
            view,
            language,
            viewport,
            parts,
            audience,
            mapContext,
          },
        )
        reply = turn.reply
        draft = turn.draft
      }
      if (analysis) analysis.config = draft
      const data = { reply, draft, analysis, trace }
      if (emit) {
        emit({ type: 'done', ...data })
        return res.end()
      }
      return json(data)
    } catch (e) {
      if (abort.signal.aborted) return
      const error =
        e instanceof z.ZodError
          ? 'Check filter values or message length.'
          : e.message
      if (emit) {
        emit({ type: 'error', error })
        return res.end()
      }
      return json({ error }, 400)
    } finally {
      reservation?.release?.()
    }
  }
  const project = [
    '/gis/Sitewise.qgz',
    '/gis/Vancouver.gpkg',
    '/gis/Candidates.gpkg',
  ].includes(path)
  // Tile sets are sparse. A missing tile must be a 404, not the app page,
  // or the map reads HTML as a tile and reports an error.
  if (dev && !project && /^\/(buildings|base)\/[\w-]+\.pbf$/.test(path)) {
    const tile = await stat(resolve('public' + path)).catch(() => null)
    if (!tile?.isFile()) {
      res.writeHead(404)
      return res.end('Not found')
    }
  }
  if (dev && !project) return dev.middlewares(req, res)
  try {
    const base = resolve(project ? 'gis' : 'dist')
    const file = project
      ? resolve('.' + path)
      : resolve(base, path === '/' ? 'index.html' : '.' + path)
    if (!file.startsWith(base + '/')) throw Error()
    const info = await stat(file)
    if (!info.isFile()) throw Error()
    res.writeHead(200, {
      'Content-Length': info.size,
      'Content-Type': types[extname(file)] || 'application/octet-stream',
    })
    if (req.method === 'HEAD') return res.end()
    await pipeline(createReadStream(file), res)
  } catch {
    if (res.headersSent) return res.destroy()
    res.writeHead(404)
    res.end('Not found')
  }
}
const port = Number(process.env.PORT || 5173)
const host = process.env.HOST || '127.0.0.1'
createServer(serve).listen(port, host, () =>
  console.log(`Sitewise at http://${host}:${port}`),
)
