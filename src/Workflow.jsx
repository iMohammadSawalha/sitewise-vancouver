import React, { useEffect, useRef, useState, useId, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { graphlib, layout } from '@dagrejs/dagre'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Expand,
  Maximize,
  Minus,
  Plus,
  Workflow,
  X,
} from 'lucide-react'
import { t, num } from './i18n'
import { formatRadius } from './units'
import './workflow.css'

const colors = {
  input: ['#e0f1ff', '#6ca8df', '#164d83', 'Input data'],
  operation: ['#fff3c9', '#deb149', '#73470b', 'Operation'],
  output: ['#dcf7e9', '#56b994', '#105e48', 'Output data'],
}

function arrange(nodes) {
  const g = new graphlib.Graph()
    .setGraph({
      rankdir: 'TB',
      nodesep: 18,
      ranksep: 32,
      marginx: 14,
      marginy: 16,
    })
    .setDefaultEdgeLabel(() => ({}))
  const pen = document.createElement('canvas').getContext('2d')
  pen.font = '600 14px Arial'
  nodes.forEach(({ label }, i) => {
    const lines = ['']
    for (const token of label.split(/\s+/)) {
      let word = token
      const line = lines.at(-1)
      if (line && pen.measureText(line + ' ' + word).width > 152) lines.push('')
      while (pen.measureText(word).width > 152) {
        let cut = 1
        while (
          cut < word.length &&
          pen.measureText(word.slice(0, cut + 1)).width <= 152
        )
          cut++
        lines[lines.length - 1] = word.slice(0, cut)
        lines.push('')
        word = word.slice(cut)
      }
      lines[lines.length - 1] = (lines.at(-1) + ' ' + word).trim()
    }
    g.setNode(String(i + 1), {
      width: 184,
      height: Math.max(48, lines.length * 19 + 20),
      lines,
    })
  })
  nodes.forEach((n, i) =>
    n.from.forEach((id) => g.setEdge(String(id), String(i + 1))),
  )
  layout(g)
  return g
}
function IconButton({ label, children, ...props }) {
  return (
    <button type="button" aria-label={label} title={label} {...props}>
      {children}
    </button>
  )
}
function Diagram({ graph, large, expand, selected, select }) {
  const { title, nodes } = graph
  const g = useMemo(() => arrange(nodes), [nodes])
  const { width, height } = g.graph()
  const arrow = 'arrow' + useId().replace(/[^a-zA-Z0-9]/g, '')
  const svg = useRef(null)
  const [zoom, setZoom] = useState(null)
  const [fit, setFit] = useState(1)
  useEffect(() => {
    if (!large) return
    const container = svg.current.parentElement
    const observer = new ResizeObserver(() =>
      setFit(
        Math.min(
          1.3,
          container.clientWidth / width,
          (window.innerHeight * 0.6) / height,
        ),
      ),
    )
    observer.observe(container)
    return () => observer.disconnect()
  }, [large, width, height])
  const current = nodes[selected]
  function download() {
    const copy = svg.current.cloneNode(true)
    copy.removeAttribute('style')
    copy.setAttribute('width', width)
    copy.setAttribute('height', height)
    const url = URL.createObjectURL(
      new Blob([new XMLSerializer().serializeToString(copy)], {
        type: 'image/svg+xml',
      }),
    )
    const link = document.createElement('a')
    link.href = url
    link.download = title.replace(/[^\p{L}\p{N}-]+/gu, '-') + '.svg'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
  const choose = (i) => {
    select(i)
    svg.current
      .querySelectorAll('g')
      [i]?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  return (
    <>
      <div className="wf-bar">
        {large && (
          <>
            <b dir="auto">{title}</b>
            <IconButton
              label={t('Shrink diagram')}
              onClick={() =>
                setZoom(
                  Math.max(
                    0.02,
                    (zoom ?? svg.current.clientWidth / width) / 1.25,
                  ),
                )
              }
            >
              <Minus />
            </IconButton>
            <IconButton label={t('Fit diagram')} onClick={() => setZoom(null)}>
              <Maximize />
            </IconButton>
            <IconButton
              label={t('Enlarge diagram')}
              onClick={() =>
                setZoom(
                  Math.min(4, (zoom ?? svg.current.clientWidth / width) * 1.25),
                )
              }
            >
              <Plus />
            </IconButton>
          </>
        )}
        {!large && <span>{t('Select a step for details')}</span>}
        <IconButton label={t('Download SVG')} onClick={download}>
          <Download />
        </IconButton>
        <IconButton
          label={large ? t('Close') : t('Expand diagram')}
          onClick={expand}
        >
          {large ? <X /> : <Expand />}
        </IconButton>
      </div>
      <div className="wf-scroll" dir="ltr">
        <svg
          ref={svg}
          xmlns="http://www.w3.org/2000/svg"
          aria-label={t('Workflow diagram')}
          viewBox={`0 0 ${width} ${height}`}
          style={
            large
              ? { width: width * (zoom ?? fit) }
              : { width: '100%', maxWidth: width, minWidth: width * 0.78 }
          }
        >
          <title>{title}</title>
          <defs>
            <marker
              id={arrow}
              markerWidth="7"
              markerHeight="7"
              refX="6"
              refY="3"
              orient="auto"
            >
              <path d="M0 0 L6 3 L0 6 Z" fill="#697b95" />
            </marker>
          </defs>
          {g.edges().map((e) => (
            <polyline
              key={e.v + '-' + e.w}
              points={g
                .edge(e)
                .points.map((p) => p.x + ',' + p.y)
                .join(' ')}
              fill="none"
              stroke="#697b95"
              strokeWidth="1.6"
              markerEnd={'url(#' + arrow + ')'}
            />
          ))}
          {nodes.map(({ kind, label, detail }, i) => {
            const box = g.node(String(i + 1)),
              [fill, stroke, ink, type] = colors[kind]
            return (
              <g
                key={i}
                role="button"
                tabIndex={0}
                aria-label={i + 1 + '. ' + label}
                aria-pressed={selected === i}
                transform={`translate(${box.x},${box.y})`}
                onClick={() => select(i)}
                onKeyDown={(event) => {
                  if (['Enter', ' '].includes(event.key)) {
                    event.preventDefault()
                    select(i)
                  }
                }}
              >
                <title>{t(type) + ' · ' + detail}</title>
                <rect
                  x={-box.width / 2}
                  y={-box.height / 2}
                  width={box.width}
                  height={box.height}
                  rx={kind === 'operation' ? 9 : 24}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth="1.5"
                />
                <text
                  textAnchor="middle"
                  fontFamily="Arial, sans-serif"
                  fontWeight="600"
                  fontSize="14"
                  fill={ink}
                  direction={/[\u0600-\u06ff]/.test(label) ? 'rtl' : 'ltr'}
                >
                  {box.lines.map((line, j) => (
                    <tspan
                      key={j}
                      x="0"
                      y={5 + (j - (box.lines.length - 1) / 2) * 19}
                    >
                      {line}
                    </tspan>
                  ))}
                </text>
              </g>
            )
          })}
        </svg>
      </div>
      {current && (
        <div className="wf-info" aria-live="polite">
          <div className="wf-bar">
            <b>
              {t(colors[current.kind][3])} · {selected + 1}/{nodes.length}
            </b>
            <IconButton
              label={t('Previous step')}
              disabled={!selected}
              onClick={() => choose(selected - 1)}
            >
              <ChevronLeft />
            </IconButton>
            <IconButton
              label={t('Next step')}
              disabled={selected === nodes.length - 1}
              onClick={() => choose(selected + 1)}
            >
              <ChevronRight />
            </IconButton>
          </div>
          <strong dir="auto">{current.label}</strong>
          <div dir="auto">{current.detail}</div>
        </div>
      )}
    </>
  )
}
function Card({ graph, executed = false, history }) {
  const [open, setOpen] = useState(!history && !executed)
  const [large, setLarge] = useState(false)
  const [selected, select] = useState(null)
  const dialog = useRef(null)
  useEffect(() => {
    if (large) dialog.current.showModal()
  }, [large])
  const props = { graph, selected, select }
  return (
    <div className="wf-card">
      <button
        className="wf-toggle"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Workflow size={18} />
        <span>
          <b dir="auto">{graph.title}</b>
          <small>
            {executed
              ? t('Executed search')
              : t('Workflow preview · Not executed')}
          </small>
        </span>
        <ChevronDown size={16} />
      </button>
      {open && <Diagram {...props} expand={() => setLarge(true)} />}
      {large &&
        createPortal(
          <dialog
            className="wf-dialog"
            aria-label={t('Workflow diagram')}
            ref={dialog}
            onClose={() => setLarge(false)}
          >
            <Diagram {...props} large expand={() => dialog.current.close()} />
          </dialog>,
          document.body,
        )}
    </div>
  )
}
function searchGraph(turn) {
  const { business, radius, area } = turn.trace.findLast(
    (s) => s.name === 'rank_sites' && !s.error && !s.running,
  ).args
  const { total, eligible, results, orderBy } = turn.analysis
  return {
    title: t('View workflow') + ' · ' + t(business),
    nodes: [
      {
        kind: 'input',
        label: t('{n} study sites', { n: num(total) }),
        detail: t(business) + ' · ' + t(area),
        from: [],
      },
      {
        kind: 'operation',
        label: t('Measure and filter'),
        detail:
          t('Buffer · {radius}', { radius: formatRadius(radius) }) +
          ' · ' +
          t('Matching sites · {n}', { n: num(eligible) }),
        from: [1],
      },
      {
        kind: 'operation',
        label: t('Rank and shortlist'),
        detail: t('Order · {order}', { order: t(orderBy) }),
        from: [2],
      },
      {
        kind: 'output',
        label: t('{n} sites shown', { n: num(results.length) }),
        detail:
          results.map((s) => s.address).join(' · ') ||
          t('Matching sites · {n}', { n: 0 }),
        from: [3],
      },
    ],
  }
}
export function Workflows({ turn, history }) {
  const ranked =
    turn.analysis &&
    turn.trace.some((s) => s.name === 'rank_sites' && !s.error && !s.running)
  return (
    <>
      {turn.trace.map((s, i) =>
        s.name === 'show_workflow' && !s.error && s.output?.nodes ? (
          <Card key={i} graph={s.output} history={history} />
        ) : null,
      )}
      {ranked && <Card graph={searchGraph(turn)} executed />}
    </>
  )
}
