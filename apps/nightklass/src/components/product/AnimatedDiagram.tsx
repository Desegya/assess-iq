'use client'

import { useEffect, useRef } from 'react'
import Link from 'next/link'
import type { LessonVisual, VisualGraph } from '@assessiq/types'
import { useDiagramPlayer } from '@/hooks/use-diagram-player'
import { Icon } from './Icon'
import { MathText } from './MathText'

type Steps = LessonVisual['steps']
/** `step` is the one being explained, or null when the whole diagram is on show. */
interface StageProps {
  steps: Steps
  step: number | null
}
const shown = (index: number, step: number | null) => step === null || index <= step
const FADE = 'transition-all duration-500 motion-reduce:transition-none'
const appear = (index: number, step: number | null) =>
  `${FADE} ${shown(index, step) ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'}`

export function AnimatedDiagram({ visual, lessonId }: { visual: LessonVisual; lessonId: string }) {
  const { steps } = visual
  const player = useDiagramPlayer({
    lessonId,
    speechId: visual.speechId,
    texts: steps.map((s) => `${s.label}. ${s.detail}`),
  })
  const { step, playing } = player
  const drawn = visual.kind === 'cycle' || (visual.kind === 'graph' && visual.graph)
  const button =
    'inline-flex h-11 min-w-11 items-center justify-center rounded-xl border border-violet-100 bg-white px-3 text-sm font-medium text-violet-700 hover:bg-violet-50 disabled:opacity-40'

  return (
    <div className="p-4 sm:p-5">
      <p className="sr-only">{visual.alt}</p>
      {visual.kind === 'cycle' && <Cycle steps={steps} step={step} />}
      {visual.kind === 'graph' && visual.graph && <Graph graph={visual.graph} step={step} />}
      <div role="group" aria-label={`Play: ${visual.title}`} className={`flex flex-wrap items-center gap-2 ${drawn ? 'mt-3' : 'mb-4'}`}>
        <button
          type="button"
          onClick={player.toggle}
          className="inline-flex h-11 items-center gap-2 rounded-xl bg-violet-700 px-4 text-sm font-semibold text-[#ffffff] hover:opacity-90"
        >
          <Icon name={playing ? 'pause' : 'play'} className="h-4 w-4" />
          {playing ? 'Pause' : step === null ? 'Watch it explained' : 'Continue'}
        </button>
        <button
          type="button"
          aria-label="Previous step"
          disabled={step === null || step <= 0}
          onClick={() => player.go((step ?? 0) - 1)}
          className={button}
        >
          <Icon name="back" className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label={step === null ? 'Go through it step by step' : 'Next step'}
          onClick={() => player.go(step === null ? 0 : step + 1)}
          className={button}
        >
          <Icon name="arrow" className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-pressed={player.muted}
          onClick={() => player.setMuted(!player.muted)}
          className={button}
        >
          {player.muted ? 'Sound off' : 'Sound on'}
        </button>
        <p role="status" className="text-xs text-slate-600">
          {player.preparing
            ? 'Getting the voice ready…'
            : step !== null && step >= 0
              ? `Step ${step + 1} of ${steps.length}`
              : ''}
        </p>
      </div>
      {player.note === 'tap' && (
        <p className="my-2 text-xs text-slate-600">The voice is ready. Tap Continue to listen.</p>
      )}
      {player.note === 'allowance' && (
        <p className="my-2 text-xs text-slate-600">
          You’ve used this month’s free Nigerian voice, so your phone is reading.{' '}
          <Link href="/premium" className="font-semibold text-violet-700 underline">
            Get more with Premium
          </Link>
        </p>
      )}
      {drawn ? (
        <Captions steps={steps} step={step} />
      ) : (
        <StepList steps={steps} step={step} kind={visual.kind} />
      )}
    </div>
  )
}

/** Processes, timelines and worked solutions: the list itself is the picture. */
function StepList({ steps, step, kind }: StageProps & { kind: LessonVisual['kind'] }) {
  const list = useRef<HTMLOListElement>(null)
  useEffect(() => {
    if (step === null || step < 0) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    list.current?.children[step]?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' })
  }, [step])

  return (
    <ol ref={list}>
      {steps.map((s, i) => {
        const last = i === steps.length - 1
        return (
          <li key={i} className={`relative flex min-w-0 scroll-my-24 gap-3 ${last ? '' : 'pb-4'} ${appear(i, step)}`}>
            {!last && (
              <span aria-hidden="true" className="absolute bottom-0 left-[15px] top-8 w-0.5 bg-violet-100">
                <span
                  className={`block w-full origin-top bg-violet-600 transition-transform duration-700 motion-reduce:transition-none ${shown(i + 1, step) ? 'scale-y-100' : 'scale-y-0'} h-full`}
                />
              </span>
            )}
            <span
              aria-hidden="true"
              className={`relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${FADE} ${step === i ? 'scale-110 bg-violet-700 text-[#ffffff]' : 'bg-violet-100 text-violet-700'}`}
            >
              {kind === 'timeline' ? <span className="h-2 w-2 rounded-full bg-current" /> : i + 1}
            </span>
            <div
              className={`min-w-0 flex-1 rounded-xl border bg-white p-3 ${FADE} ${step === i ? 'border-violet-600' : 'border-violet-100'}`}
            >
              <p className={`font-semibold text-slate-900 ${kind === 'worked' ? 'overflow-x-auto text-base' : ''}`}>
                <MathText>{s.label}</MathText>
              </p>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">
                <MathText>{s.detail}</MathText>
              </p>
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/** Words under a drawing: one step while it plays, all of them otherwise. */
function Captions({ steps, step }: StageProps) {
  return (
    <ol className="mt-4 space-y-2">
      {steps.map((s, i) => (
        <li
          key={i}
          hidden={step !== null && Math.max(0, step) !== i}
          className="rounded-xl border border-violet-100 bg-white p-3"
        >
          <p className="font-semibold text-slate-900">
            <span className="mr-1.5 text-violet-700">{i + 1}.</span>
            <MathText>{s.label}</MathText>
          </p>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">
            <MathText>{s.detail}</MathText>
          </p>
        </li>
      ))}
    </ol>
  )
}

const DRAW = 'transition-[stroke-dashoffset] duration-1000 ease-out motion-reduce:transition-none'

function Cycle({ steps, step }: StageProps) {
  const n = steps.length
  const at = (turn: number, radius: number) => {
    const angle = turn * 2 * Math.PI - Math.PI / 2
    return { x: 50 + radius * Math.cos(angle), y: 50 + radius * Math.sin(angle) }
  }
  /** How far round an arrow must stay from a stage to clear its box, which is wider than it is tall. */
  const clear = (i: number) => {
    const angle = (i / n) * 2 * Math.PI
    const distance = Math.min(16 / Math.abs(Math.cos(angle) || 1e-6), 9 / Math.abs(Math.sin(angle) || 1e-6))
    return (distance + 2.5) / (2 * Math.PI * 36)
  }
  // The arrow into a stage arrives with it; the last one closes the loop at the end
  const arcShown = (i: number) => (i === n - 1 ? step === null || step === n - 1 : shown(i + 1, step))
  return (
    <div aria-hidden="true" className="relative mx-auto aspect-square w-full max-w-sm">
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full text-violet-600">
        {steps.map((_, i) => {
          const start = i / n + clear(i)
          const end = (i + 1) / n - clear(i + 1)
          const from = at(start, 36)
          const to = at(end, 36)
          const heading = end * 360
          return (
            <g key={i}>
              <path
                d={`M${from.x} ${from.y} A36 36 0 0 1 ${to.x} ${to.y}`}
                fill="none"
                stroke="currentColor"
                strokeWidth="1"
                strokeLinecap="round"
                pathLength={1}
                strokeDasharray={1}
                strokeDashoffset={arcShown(i) ? 0 : 1}
                className={DRAW}
              />
              <path
                d="M-2 -1.8 L1.2 0 L-2 1.8 Z"
                fill="currentColor"
                transform={`translate(${to.x} ${to.y}) rotate(${heading})`}
                className={`${FADE} ${arcShown(i) ? 'opacity-100 delay-700' : 'opacity-0'}`}
              />
            </g>
          )
        })}
      </svg>
      {steps.map((s, i) => {
        const { x, y } = at(i / n, 36)
        return (
          <div
            key={i}
            style={{ left: `${x}%`, top: `${y}%` }}
            className={`absolute w-[32%] -translate-x-1/2 -translate-y-1/2 rounded-xl border px-1 py-2 text-center text-[10px] min-[400px]:text-[11px] font-semibold leading-tight sm:text-xs ${FADE} ${shown(i, step) ? 'opacity-100' : 'opacity-0'} ${step === i ? 'scale-105 border-violet-700 bg-violet-700 text-[#ffffff]' : 'border-violet-100 bg-white text-slate-900'}`}
          >
            <MathText>{s.label}</MathText>
          </div>
        )
      })}
    </div>
  )
}

const LINE_COLOURS = ['text-violet-700', 'text-emerald-700', 'text-amber-700', 'text-red-700']
// Drawing area inside the 400 x 250 picture; the space on the right is for line names
const BOX = { left: 34, top: 14, width: 290, height: 200 }
const px = (x: number) => BOX.left + (x / 100) * BOX.width
const py = (y: number) => BOX.top + BOX.height - (y / 100) * BOX.height
/** Picture labels are plain text, so formula marks are dropped. */
const plain = (text: string) => text.replace(/\\(?:text|mathrm)\{([^}]*)\}/g, '$1').replace(/[$\\{}]/g, '')

/** Breaks a line's name to fit the space beside the graph. */
function wrapLabel(label: string) {
  const rows: string[] = []
  for (const word of label.split(' ')) {
    const last = rows.at(-1)
    if (last !== undefined && `${last} ${word}`.length <= 11) rows[rows.length - 1] = `${last} ${word}`
    else rows.push(word)
  }
  return rows.slice(0, 3)
}

function Graph({ graph, step }: { graph: VisualGraph; step: number | null }) {
  // Names sit just past the end of each line, pushed apart where lines finish close together
  const names = graph.lines
    .map((line, i) => ({
      i,
      x: px(line.points.at(-1)!.x) + 6,
      y: py(line.points.at(-1)!.y) + 4,
      rows: wrapLabel(plain(line.label)),
    }))
    .sort((a, b) => a.y - b.y)
  names.forEach((name, k) => {
    const above = names[k - 1]
    if (above && Math.abs(above.x - name.x) < 70) name.y = Math.max(name.y, above.y + above.rows.length * 12 + 1)
  })
  const text = 'fill-current text-[11px] font-semibold [paint-order:stroke] [stroke-linejoin:round] [stroke-width:3px]'
  const halo = { stroke: 'rgb(var(--bg-white, 255 255 255))' }
  return (
    <div aria-hidden="true" className="mx-auto max-w-lg rounded-xl border border-violet-100 bg-white p-2">
      <svg viewBox="0 0 400 250" className="h-auto w-full">
        <g className="text-slate-500" stroke="currentColor" strokeWidth="1.2" fill="none">
          <path d={`M${BOX.left} ${BOX.top - 6} V${BOX.top + BOX.height} H${BOX.left + BOX.width + 6}`} />
        </g>
        <text x={BOX.left + BOX.width} y={BOX.top + BOX.height + 20} textAnchor="end" className="fill-current text-[11px] text-slate-600">
          {plain(graph.xLabel)}
        </text>
        <text
          transform={`translate(${BOX.left - 12} ${BOX.top}) rotate(-90)`}
          textAnchor="end"
          className="fill-current text-[11px] text-slate-600"
        >
          {plain(graph.yLabel)}
        </text>
        {graph.lines.map((line, i) => (
          <g key={i} className={LINE_COLOURS[i]}>
            <path
              d={line.points.map((p, k) => `${k ? 'L' : 'M'}${px(p.x)} ${py(p.y)}`).join(' ')}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              pathLength={1}
              strokeDasharray={1}
              strokeDashoffset={shown(line.fromStep, step) ? 0 : 1}
              className={`${DRAW} ${shown(line.fromStep, step) ? 'opacity-100' : 'opacity-0'}`}
            />
          </g>
        ))}
        {names.map(({ i, x, y, rows }) => (
          <text
            key={i}
            x={x}
            y={y}
            style={halo}
            className={`${text} ${LINE_COLOURS[i]} ${FADE} ${shown(graph.lines[i]!.fromStep, step) ? 'opacity-100' : 'opacity-0'}`}
          >
            {rows.map((row, k) => (
              <tspan key={k} x={x} dy={k ? 12 : 0}>
                {row}
              </tspan>
            ))}
          </text>
        ))}
        {graph.markers.map((m, i) => (
            <g key={i} className={`text-slate-900 ${FADE} ${shown(m.fromStep, step) ? 'opacity-100 delay-500' : 'opacity-0'}`}>
              <circle cx={px(m.x)} cy={py(m.y)} r="4" fill="currentColor" />
              <text
                x={px(m.x)}
                y={py(m.y) - 9}
                textAnchor="middle"
                style={halo}
                className={text}
              >
                {plain(m.label)}
              </text>
            </g>
        ))}
      </svg>
      <p className="px-2 pb-1 text-right text-[10px] text-slate-500">Sketch, not to scale</p>
    </div>
  )
}
