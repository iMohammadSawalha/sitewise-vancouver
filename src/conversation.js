import { useLegacyTraffic } from './Traffic'
import {
  defaultView,
  changeView,
  rankedView,
  maxPlaceQueries,
  competitorQueries,
  competitorMode,
  withCompetitors,
} from '../shared/map.js'
import { useEffect, useRef, useState, useMemo } from 'react'
import { lines } from '../shared/lines'
import { language } from './i18n.js'

const key = 'sitewise-conversation-v1'
const empty = { items: [], active: null }

function answerContext(turn) {
  const workflows = turn.trace.filter(
    (s) => s.name === 'show_workflow' && !s.error && s.output?.nodes,
  )
  const diagrams = workflows.map(({ output }) => [
    output.title,
    output.nodes.map(({ kind, label, from }) => [kind, label, from]),
  ])
  const full =
    turn.reply +
    '\nWorkflow reference ' +
    JSON.stringify(workflows.map((s) => s.output))
  if (workflows.length && full.length <= 5000) return full
  return (
    turn.reply +
    (diagrams.length
      ? '\nWorkflow reference [title, steps [kind, label, from]] ' +
        JSON.stringify(diagrams)
      : '')
  ).slice(0, 5000)
}

function load() {
  try {
    const journal = JSON.parse(localStorage.getItem(key))
    if (Array.isArray(journal?.items)) {
      for (const entry of journal.items) {
        entry.config.orderBy ??= 'Suitability'
        entry.config.trafficWeight ??= 0
        entry.config.trafficPeriod ??= 'Morning'
        entry.config.trafficMode ??= 'Pedestrians'
        entry.config.minTraffic ??= 0
        if (!entry.view) {
          const defaults = rankedView(
            defaultView,
            entry.config,
            entry.analysis?.results.length,
          )
          const visible = entry.showCompetitors ?? layerAction(entry)?.visible
          entry.view =
            visible == null
              ? defaults
              : changeView(
                  defaults,
                  visible
                    ? { show: ['competitors'] }
                    : { hide: ['competitors'] },
                )
        }
        // Old versions kept only the manually edited view. Recover the
        // original map from the last successful tool receipt when possible.
        if (!entry.answerView) {
          const steps = entry.trace ?? []
          const last = steps.findLastIndex(
            (t) => t.name === 'set_map_view' && t.output?.view && !t.error,
          )
          entry.answerView = steps
            .slice(last < 0 ? 0 : last)
            .filter((t) => t.name !== 'rank_sites')
            .reduce((v, t) => applyStep(v, t, entry.analysis), entry.view)
        }
      }
      return journal
    }
  } catch {}
  return empty
}

// A restored answer has its own ancestors. A follow-up branches from that
// snapshot without deleting later answers or sending them to the model.
function lineage({ items, active }) {
  const path = []
  let id = active
  for (let i = items.length - 1; i >= 0 && id; i--) {
    if (items[i].id === id) {
      path.unshift(items[i])
      id = items[i].parent
    }
  }
  return path
}

async function receive(response, onEvent) {
  if (!response.headers.get('content-type')?.includes('application/x-ndjson')) {
    const data = await response.json()
    if (!response.ok || data.error)
      throw Error(data.error || 'The search failed.')
    return data
  }
  for await (const line of lines(response.body)) {
    if (!line) continue
    const event = JSON.parse(line)
    if (event.type === 'error') throw Error(event.error)
    if (event.type === 'done') return event
    onEvent(event)
  }
  throw Error('The connection ended before the answer was complete.')
}

// Batch paint work to the display refresh rate and soften bursts from the API.
// Never generate text, and flush any backlog quickly on completion.
function textQueue(paint, signal) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  let text = '',
    shown = 0,
    frame,
    finish
  function tick() {
    frame = null
    if (signal.aborted) return
    const count = Math.max(2, Math.ceil((text.length - shown) / 16))
    shown = Math.min(text.length, shown + count)
    if (shown < text.length && /[\uD800-\uDBFF]/.test(text[shown - 1])) shown++
    paint(text.slice(0, shown))
    if (shown < text.length) frame = requestAnimationFrame(tick)
    else finish?.()
  }
  const clear = () => {
    cancelAnimationFrame(frame)
    frame = null
    finish?.()
  }
  signal.addEventListener('abort', clear, { once: true })
  return {
    add(chunk) {
      text += chunk
      if (reduced) paint(text)
      else if (!frame) frame = requestAnimationFrame(tick)
    },
    reset() {
      clear()
      text = ''
      shown = 0
      paint('')
    },
    async drain(reply) {
      if (!frame || text !== reply || document.hidden) return clear()
      await new Promise((resolve) => {
        const timer = setTimeout(() => clear(), 700)
        finish = () => {
          clearTimeout(timer)
          resolve()
        }
      })
    },
  }
}

function layerAction(turn) {
  return turn?.trace.findLast(
    (t) => t.name === 'map_competitors' && !t.error && !t.running,
  )?.output
}
function applyStep(view, step, analysis) {
  if (step.error) return view
  if (step.name === 'set_map_view') return step.output.view ?? view
  if (step.name === 'map_competitors')
    return changeView(
      view,
      step.output.visible
        ? { show: ['competitors'] }
        : { hide: ['competitors'] },
    )
  if (step.name === 'rank_sites' && analysis)
    return rankedView(view, analysis.config, analysis.results.length)
  return view
}
export function useConversation(defaults) {
  const [stored, setJournal] = useState(load)
  const upgrade = useLegacyTraffic(
    stored.items.some((t) =>
      t.analysis?.results.some((s) => s.flow === undefined),
    ),
  )
  // Enrich old answers in memory without consuming their history storage budget.
  const enrich = useMemo(() => {
    const cache = new WeakMap()
    return (turn) => {
      const { analysis } = turn
      if (!analysis?.results.some((s) => s.flow === undefined)) return turn
      if (!cache.has(analysis))
        cache.set(analysis, {
          ...analysis,
          results: analysis.results.map(upgrade),
        })
      return { ...turn, analysis: cache.get(analysis) }
    }
  }, [upgrade])
  const journal = useMemo(
    () => (upgrade ? { ...stored, items: stored.items.map(enrich) } : stored),
    [stored, upgrade, enrich],
  )
  const [pending, setPending] = useState(null)
  const [error, setError] = useState('')
  const [unavailable, setUnavailable] = useState(false)
  const [initial, setInitial] = useState(defaults)
  const controller = useRef()
  const path = lineage(journal)
  const current = path.at(-1)
  const analysis = current?.analysis
  const config = current?.config ?? initial
  const currentLayer = layerAction(current)
  const liveLayer = layerAction(pending)
  const [initialView, setInitialView] = useState(defaultView)
  const activeView = current?.view ?? initialView
  const view = pending?.view ?? activeView
  const manualView = useRef()
  const activeSelection = competitorQueries(view)
  const selection = activeSelection.length
    ? activeSelection
    : (current?.lastSelection ?? competitorQueries(current?.answerView))
  const mode = competitorMode(view)
  const atLimit =
    (view.places?.length ?? 0) -
      activeSelection.length +
      Math.max(selection.length, 1) >
    maxPlaceQueries
  function setView(next) {
    if (pending) {
      manualView.current = next
      setPending((p) => (p ? { ...p, view: next } : p))
    } else if (!current) setInitialView(next)
    else
      setJournal((j) => ({
        ...j,
        items: j.items.map((item) =>
          item.id === j.active
            ? {
                ...item,
                view: next,
                ...(activeSelection.length && {
                  lastSelection: activeSelection,
                }),
              }
            : item,
        ),
      }))
  }
  function setCompetition(next) {
    setView(withCompetitors(view, next, selection))
  }
  useEffect(() => {
    try {
      if (stored.items.length) localStorage.setItem(key, JSON.stringify(stored))
      else localStorage.removeItem(key)
      setUnavailable(false)
    } catch {
      setUnavailable(true)
    }
  }, [stored])
  useEffect(() => () => controller.current?.abort(), [])
  function stop() {
    controller.current?.abort()
    controller.current = null
    setPending(null)
  }
  function select(id, clear = false, replay = false, override) {
    stop()
    setError('')
    setInitial(defaults)
    setInitialView(defaultView)
    setJournal((j) =>
      clear
        ? empty
        : {
            ...j,
            active: id,
            items: replay
              ? j.items.map((t) =>
                  t.id === id
                    ? { ...t, view: override ?? t.answerView ?? t.view }
                    : t,
                )
              : j.items,
          },
    )
  }
  async function send(
    c,
    message = '',
    viewport,
    files = [],
    { audience, mapContext } = {},
  ) {
    if (!message && !analysis && !c.business) {
      setInitial(c)
      return
    }
    stop()
    setError('')
    manualView.current = undefined
    let previewView = activeView
    const abort = new AbortController()
    controller.current = abort
    const { signal } = abort
    const start = Date.now()
    const id = crypto.randomUUID()
    const base = {
      id,
      parent: current?.id,
      question: message,
      ...(message &&
        mapContext?.selected && { reference: mapContext.selected }),
      ...(files.length && {
        files: files.map(({ name }) => ({ name })),
      }),
      at: start,
      config: c,
    }
    setPending({
      ...base,
      reply: '',
      summary: '',
      phase: message ? 'start' : 'filters',
      trace: [],
    })
    const patch = (change) => {
      if (!signal.aborted)
        setPending((p) => (p?.id === id ? { ...p, ...change } : p))
    }
    const queue = textQueue((reply) => patch({ reply }), signal)
    let summary = '',
      ranked
    const trace = []
    try {
      const history = path
        .filter((t) => t.question)
        .slice(-4)
        .flatMap((t) => [
          {
            role: 'user',
            content: t.reference
              ? JSON.stringify({ selected: t.reference, question: t.question })
              : t.question,
          },
          { role: 'assistant', content: answerContext(t) },
        ])
      const response = await fetch('/api/search', {
        method: 'POST',
        signal,
        headers: {
          'Content-Type': 'application/json',
          Accept: message ? 'application/x-ndjson' : 'application/json',
        },
        body: JSON.stringify({
          config: c,
          viewport,
          ...(message && { audience, mapContext }),
          ...(files.length && {
            attachments: files.map(({ name, data }) => ({ name, data })),
          }),
          view: activeView,
          message,
          language: language(),
          previous: analysis?.results.map(({ id, address }) => ({
            id,
            address,
          })),
          history,
        }),
      })
      const data = await receive(response, (event) => {
        if (event.type === 'delta') queue.add(event.text)
        if (event.type === 'summary') {
          summary += event.text
          patch({ summary })
        }
        if (event.type === 'phase') patch({ phase: event.phase })
        if (event.type === 'tool') {
          queue.reset()
          trace[event.step] = {
            name: event.name,
            args: event.args,
            running: true,
          }
          patch({ phase: 'tool', trace: [...trace] })
        }
        if (event.type === 'toolDone') {
          trace[event.step] = event.entry
          if (event.analysis) ranked = event.analysis
          previewView = applyStep(previewView, event.entry, event.analysis)
          patch({
            trace: [...trace],
            view: manualView.current ?? previewView,
            ...(event.analysis ? { analysis: event.analysis } : {}),
          })
        }
      })
      await queue.drain(data.reply)
      if (signal.aborted) return
      const entry = {
        ...base,
        config: data.draft ?? data.analysis?.config ?? c,
        analysis: ranked ?? data.analysis ?? analysis,
        trace: data.trace,
        reply: data.reply || '',
        summary: summary.trim(),
        ms: Date.now() - start,
      }
      entry.answerView = entry.trace.reduce(
        (v, step) => applyStep(v, step, data.analysis),
        activeView,
      )
      entry.view = manualView.current ?? entry.answerView
      if (selection.length && entry.config.business === config.business)
        entry.lastSelection = selection
      setJournal((j) => {
        const items = [...j.items, entry].slice(-80)
        // Keep space for device bookmarks and other origin settings.
        let size = 0
        for (let i = items.length - 1; i >= 0; i--) {
          size += JSON.stringify(items[i]).length
          if (size > 1900000 && i < items.length - 1) {
            items.splice(0, i + 1)
            break
          }
        }
        return { items, active: id }
      })
      return false
    } catch (e) {
      if (!signal.aborted) {
        setError(e.message)
        return message
      }
    } finally {
      if (controller.current === abort) {
        controller.current = null
        abort.abort()
        setPending(null)
      }
    }
  }
  return {
    config,
    analysis,
    view,
    setView,
    competition: { mode, selection, set: setCompetition, atLimit },
    competitorLayer: liveLayer ?? currentLayer,
    trace: current?.trace ?? [],
    pending,
    path,
    journal,
    select,
    stop,
    send,
    error,
    setError,
    unavailable,
  }
}
