import { useCallback, useEffect, useRef, useState } from 'react'
import type { LessonVisual, VisualGraph } from '@assessiq/types'
import { Md } from './base'

export const DIAGRAM_CSS = `
.dg{margin:20px 0 4px;border:1px solid var(--lineTint);background:var(--tint);border-radius:20px;padding:16px}
.dg h3{margin:0 0 2px}.dg .cap{color:var(--muted);font-size:.86em;line-height:1.5;margin:0 0 14px}
.dg p{margin:0}.dg img{display:block;width:100%;border-radius:14px}
.dg .ctl{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:12px 0}
.dg .ctl button{min-height:44px;min-width:44px;border-radius:12px;border:1px solid var(--lineTint);background:var(--surface);color:var(--accent);padding:0 14px;font-weight:600;font-size:15px}
.dg .ctl button.go{background:var(--button);border-color:var(--button);color:var(--onButton)}
.dg .ctl button:disabled{opacity:.4}.dg .ctl small{color:var(--muted)}
.dg ol{list-style:none;padding:0;margin:0}
.dg li{position:relative;display:flex;gap:12px;margin:0;padding-bottom:14px;transition:opacity .45s,transform .45s}
.dg li:last-child{padding-bottom:0}
.dg li.off{opacity:0;transform:translateY(8px)}
.dg .dot{flex:none;width:32px;height:32px;border-radius:50%;display:grid;place-items:center;font-size:13px;font-weight:600;background:var(--tintStrong);color:var(--accent);transition:all .45s}
.dg .on .dot{background:var(--button);color:var(--onButton);transform:scale(1.1)}
.dg .rail{position:absolute;left:15px;top:34px;bottom:2px;width:2px;background:var(--button);transform-origin:top;transition:transform .6s}
.dg .rail.off{transform:scaleY(0)}
.dg .box{flex:1;min-width:0;background:var(--surface);border:1.5px solid var(--lineTint);border-radius:14px;padding:12px;transition:border-color .45s;overflow-x:auto}
.dg .on .box{border-color:var(--button)}
.dg .box b{display:block;font-weight:600;line-height:1.4}.dg .box div{font-size:.88em;line-height:1.55;color:var(--muted);margin-top:3px}
.dg .ring{position:relative;width:100%;max-width:380px;aspect-ratio:1;margin:0 auto}
.dg .ring svg{position:absolute;inset:0;width:100%;height:100%}
.dg .node{position:absolute;width:32%;transform:translate(-50%,-50%);border:1.5px solid var(--lineTint);background:var(--surface);border-radius:12px;padding:8px 4px;text-align:center;font-size:12px;font-weight:600;line-height:1.25;transition:all .45s}
.dg .node.off{opacity:0}.dg .node.on{background:var(--button);border-color:var(--button);color:var(--onButton)}
.dg .plot{background:var(--surface);border:1px solid var(--lineTint);border-radius:14px;padding:8px}
.dg .plot svg{display:block;width:100%;height:auto}
.dg .draw{stroke-dasharray:1;transition:stroke-dashoffset .9s ease-out,opacity .3s}
.dg .fade{transition:opacity .45s}
.dg .plot text{font-size:11.5px;font-weight:600;paint-order:stroke;stroke:var(--surface);stroke-width:3px;stroke-linejoin:round}
.dg .plot .axis{font-weight:400;fill:var(--muted)}
.dg .plot small{display:block;text-align:right;color:var(--muted);font-size:11px}
`
type Steps = LessonVisual['steps']
/** `step` is the one being explained, or null when the whole diagram is on show. */
interface Stage {
  steps: Steps
  step: number | null
}
const shown = (i: number, step: number | null) => step === null || i <= step
const state = (i: number, step: number | null) =>
  shown(i, step) ? (step === i ? 'on' : '') : 'off'
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

export interface Speaker {
  /** Reads one step aloud and resolves when it ends; false when there is no voice at all. */
  say: (speechId: string | null, index: number, text: string) => Promise<boolean>
  hush: () => Promise<void>
}

export function Diagram({ visual, speaker }: { visual: LessonVisual; speaker: Speaker }) {
  const { steps } = visual
  const [step, setStep] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const quiet = useRef(false)
  const run = useRef(0)

  const stop = useCallback(() => {
    run.current++
    setPlaying(false)
    void speaker.hush()
  }, [speaker])
  // Only one diagram plays at a time
  useEffect(() => {
    const other = (event: Event) =>
      (event as CustomEvent).detail !== run && (run.current++, setPlaying(false))
    window.addEventListener('nk-play', other)
    return () => window.removeEventListener('nk-play', other)
  }, [])
  useEffect(() => () => void run.current++, [])

  async function play(from: number) {
    window.dispatchEvent(new CustomEvent('nk-play', { detail: run }))
    const token = ++run.current
    await speaker.hush()
    if (run.current !== token) return
    setPlaying(true)
    if (from === 0) {
      setStep(-1)
      await wait(80)
    }
    for (let i = from; i < steps.length; i++) {
      if (run.current !== token) return
      setStep(i)
      const text = `${steps[i]!.label}. ${steps[i]!.detail}`
      const spoken = quiet.current
        ? false
        : await speaker.say(visual.speechId ?? null, i, text).catch(() => false)
      if (run.current !== token) return
      await wait(spoken ? 350 : Math.max(1800, text.length * 55))
    }
    if (run.current !== token) return
    setStep(null)
    setPlaying(false)
  }
  function go(to: number) {
    stop()
    setStep(to >= steps.length ? null : Math.max(0, to))
  }

  if (visual.kind === 'illustration')
    return (
      <figure className="dg">
        <h3>{visual.title}</h3>
        {visual.url && <img src={visual.url} alt={visual.alt} />}
        <p className="cap" style={{ margin: '10px 0 0' }}>
          {visual.caption}
        </p>
      </figure>
    )

  const drawing = visual.kind === 'cycle' || (visual.kind === 'graph' && !!visual.graph)
  const now = step !== null && step >= 0 ? step : null
  return (
    <section className="dg" aria-label={visual.title}>
      <h3>{visual.title}</h3>
      <p className="cap">{visual.caption}</p>
      {visual.kind === 'cycle' && <Cycle steps={steps} step={step} />}
      {visual.kind === 'graph' && visual.graph && (
        <Graph graph={visual.graph} step={step} label={visual.alt} />
      )}
      <div className="ctl">
        <button
          type="button"
          className="go"
          aria-label={playing || now !== null ? undefined : `Watch it explained: ${visual.title}`}
          onClick={() => (playing ? stop() : void play(now ?? 0))}
        >
          {playing ? 'Pause' : now === null ? '▶ Watch' : '▶ Continue'}
        </button>
        <button
          type="button"
          aria-label="Previous step"
          disabled={!now}
          onClick={() => go((now ?? 0) - 1)}
        >
          ←
        </button>
        <button type="button" aria-label="Next step" onClick={() => go(now === null ? 0 : now + 1)}>
          →
        </button>
        <button
          type="button"
          aria-pressed={muted}
          onClick={() => {
            quiet.current = !muted
            setMuted(!muted)
            if (playing) void play(now ?? 0)
          }}
        >
          {muted ? 'Sound off' : 'Sound on'}
        </button>
        <small role="status">{now === null ? '' : `Step ${now + 1} of ${steps.length}`}</small>
      </div>
      <ol>
        {steps.map((s, i) =>
          drawing && step !== null && Math.max(0, step) !== i ? null : (
            <li key={i} className={drawing ? '' : state(i, step)}>
              {!drawing && i < steps.length - 1 && (
                <span className={`rail ${shown(i + 1, step) ? '' : 'off'}`} />
              )}
              <span className="dot" aria-hidden="true">
                {visual.kind === 'timeline' ? '●' : i + 1}
              </span>
              <div className="box">
                <b>
                  <Md>{s.label}</Md>
                </b>
                <div>
                  <Md>{s.detail}</Md>
                </div>
              </div>
            </li>
          ),
        )}
      </ol>
    </section>
  )
}

function Cycle({ steps, step }: Stage) {
  const n = steps.length
  const at = (turn: number) => {
    const angle = turn * 2 * Math.PI - Math.PI / 2
    return { x: 50 + 36 * Math.cos(angle), y: 50 + 36 * Math.sin(angle) }
  }
  // How far round an arrow must stop to clear a stage's box, which is wider than it is tall
  const clear = (i: number) => {
    const angle = (i / n) * 2 * Math.PI
    const reach = Math.min(
      16 / Math.abs(Math.cos(angle) || 1e-6),
      9 / Math.abs(Math.sin(angle) || 1e-6),
    )
    return (reach + 2.5) / (2 * Math.PI * 36)
  }
  const arrow = (i: number) => (i === n - 1 ? step === null || step === n - 1 : shown(i + 1, step))
  return (
    <div className="ring" aria-hidden="true">
      <svg viewBox="0 0 100 100" style={{ color: 'var(--accent)' }}>
        {steps.map((_, i) => {
          const from = at(i / n + clear(i))
          const end = (i + 1) / n - clear(i + 1)
          const to = at(end)
          return (
            <g key={i}>
              <path
                className="draw"
                d={`M${from.x} ${from.y} A36 36 0 0 1 ${to.x} ${to.y}`}
                fill="none"
                stroke="currentColor"
                strokeWidth="1"
                strokeLinecap="round"
                pathLength={1}
                strokeDashoffset={arrow(i) ? 0 : 1}
                opacity={arrow(i) ? 1 : 0}
              />
              <path
                className="fade"
                d="M-2 -1.8 L1.2 0 L-2 1.8 Z"
                fill="currentColor"
                transform={`translate(${to.x} ${to.y}) rotate(${end * 360})`}
                opacity={arrow(i) ? 1 : 0}
              />
            </g>
          )
        })}
      </svg>
      {steps.map((s, i) => {
        const { x, y } = at(i / n)
        return (
          <div key={i} className={`node ${state(i, step)}`} style={{ left: `${x}%`, top: `${y}%` }}>
            <Md>{s.label}</Md>
          </div>
        )
      })}
    </div>
  )
}

const LINES = ['var(--accent)', 'var(--good)', 'var(--warn)', 'var(--bad)']
const BOX = { left: 34, top: 14, width: 290, height: 200 }
const px = (x: number) => BOX.left + (x / 100) * BOX.width
const py = (y: number) => BOX.top + BOX.height - (y / 100) * BOX.height
const bare = (text: string) =>
  text.replace(/\\(?:text|mathrm)\{([^}]*)\}/g, '$1').replace(/[$\\{}]/g, '')

/** Breaks a line's name to fit the space beside the graph. */
function rowsOf(label: string) {
  const rows: string[] = []
  for (const word of bare(label).split(' ')) {
    const last = rows.at(-1)
    if (last !== undefined && `${last} ${word}`.length <= 11)
      rows[rows.length - 1] = `${last} ${word}`
    else rows.push(word)
  }
  return rows.slice(0, 3)
}

function Graph({ graph, step, label }: { graph: VisualGraph; step: number | null; label: string }) {
  // Names sit just past each line's end, pushed apart where lines finish close together
  const names = graph.lines
    .map((line, i) => ({
      i,
      x: px(line.points.at(-1)!.x) + 6,
      y: py(line.points.at(-1)!.y) + 4,
      rows: rowsOf(line.label),
    }))
    .sort((a, b) => a.y - b.y)
  names.forEach((name, k) => {
    const above = names[k - 1]
    if (above && Math.abs(above.x - name.x) < 70)
      name.y = Math.max(name.y, above.y + above.rows.length * 12 + 1)
  })
  return (
    <div className="plot">
      <svg viewBox="0 0 400 250" role="img" aria-label={label}>
        <path
          d={`M${BOX.left} ${BOX.top - 6} V${BOX.top + BOX.height} H${BOX.left + BOX.width + 6}`}
          fill="none"
          stroke="var(--muted)"
          strokeWidth="1.2"
        />
        <text
          className="axis"
          x={BOX.left + BOX.width}
          y={BOX.top + BOX.height + 20}
          textAnchor="end"
        >
          {bare(graph.xLabel)}
        </text>
        <text
          className="axis"
          transform={`translate(${BOX.left - 12} ${BOX.top}) rotate(-90)`}
          textAnchor="end"
        >
          {bare(graph.yLabel)}
        </text>
        {graph.lines.map((line, i) => (
          <path
            key={i}
            className="draw"
            d={line.points.map((p, k) => `${k ? 'L' : 'M'}${px(p.x)} ${py(p.y)}`).join(' ')}
            fill="none"
            stroke={LINES[i % LINES.length]}
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            pathLength={1}
            strokeDashoffset={shown(line.fromStep, step) ? 0 : 1}
            opacity={shown(line.fromStep, step) ? 1 : 0}
          />
        ))}
        {names.map(({ i, x, y, rows }) => (
          <text
            key={i}
            className="fade"
            x={x}
            y={y}
            fill={LINES[i % LINES.length]}
            opacity={shown(graph.lines[i]!.fromStep, step) ? 1 : 0}
          >
            {rows.map((row, k) => (
              <tspan key={k} x={x} dy={k ? 12 : 0}>
                {row}
              </tspan>
            ))}
          </text>
        ))}
        {graph.markers.map((m, i) => (
          <g key={i} className="fade" fill="var(--ink)" opacity={shown(m.fromStep, step) ? 1 : 0}>
            <circle cx={px(m.x)} cy={py(m.y)} r="4" />
            <text x={px(m.x)} y={py(m.y) - 9} textAnchor="middle">
              {bare(m.label)}
            </text>
          </g>
        ))}
      </svg>
      <small>Sketch, not to scale</small>
    </div>
  )
}
