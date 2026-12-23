import { DRAWN_KINDS, type DrawnKind, type LessonVisual, type LessonVisualPlan, type VisualGraph } from '@assessiq/types'

/** The most a single lesson may carry, whatever the plan allows. */
const MAX_PLANS = 7 // 6 diagrams and a picture
type Clean = (v: unknown) => string

export const isDrawn = (visual: Pick<LessonVisual, 'kind'>) =>
  (DRAWN_KINDS as readonly string[]).includes(visual.kind)

const MIN_STEPS: Record<DrawnKind, number> = { process: 2, cycle: 3, timeline: 2, worked: 2, graph: 2 }

const record = (value: unknown) =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : null
const items = (value: unknown, max: number): Record<string, unknown>[] =>
  (Array.isArray(value) ? (value as unknown[]).slice(0, max) : []).flatMap((v): Record<string, unknown>[] => {
    const r = record(v)
    return r ? [r] : []
  })
const inGrid = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : null

type Point = { x: number; y: number }
const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const segments = (points: Point[]) => points.slice(1).map((end, i) => [points[i]!, end] as const)
const round = (p: Point) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 })

function crossing([a, b]: readonly [Point, Point], [c, d]: readonly [Point, Point]): Point | null {
  const [abx, aby, cdx, cdy] = [b.x - a.x, b.y - a.y, d.x - c.x, d.y - c.y]
  const cross = abx * cdy - aby * cdx
  if (Math.abs(cross) < 1e-9) return null
  const t = ((c.x - a.x) * cdy - (c.y - a.y) * cdx) / cross
  const u = ((c.x - a.x) * aby - (c.y - a.y) * abx) / cross
  return t < 0 || t > 1 || u < 0 || u > 1 ? null : { x: a.x + t * abx, y: a.y + t * aby }
}

function closestOn([a, b]: readonly [Point, Point], p: Point): Point {
  const [dx, dy] = [b.x - a.x, b.y - a.y]
  const length = dx * dx + dy * dy
  const t = length ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length)) : 0
  return { x: a.x + t * dx, y: a.y + t * dy }
}

/**
 * The model places points by eye. Move each one onto the crossing, or the line, it was clearly meant for,
 * and hold it back until the lines it sits on have been drawn.
 */
function snap<T extends Point & { fromStep: number }>(marker: T, lines: VisualGraph['lines']): T {
  type Spot = Point & { after: number }
  const nearest = (points: Spot[], within: number) =>
    points.filter((p) => apart(p, marker) <= within).sort((a, b) => apart(a, marker) - apart(b, marker))[0]
  const all = lines.map((l) => ({ after: l.fromStep, parts: segments(l.points) }))
  const crossings = all.flatMap((one, i) =>
    all.slice(i + 1).flatMap((other) =>
      one.parts.flatMap((s) =>
        other.parts.flatMap((t) => {
          const p = crossing(s, t)
          return p ? [{ ...p, after: Math.max(one.after, other.after) }] : []
        }),
      ),
    ),
  )
  const onLines = all.flatMap((l) => l.parts.map((s) => ({ ...closestOn(s, marker), after: l.after })))
  const spot = nearest(crossings, 12) ?? nearest(onLines, 6)
  return spot ? { ...marker, ...round(spot), fromStep: Math.max(marker.fromStep, spot.after) } : marker
}

function sanitizeGraph(value: unknown, stepCount: number, clean: Clean): VisualGraph | null {
  const g = record(value)
  if (!g) return null
  const xLabel = clean(g.xLabel).slice(0, 60)
  const yLabel = clean(g.yLabel).slice(0, 60)
  const step = (v: unknown) => (Number.isInteger(v) ? Math.min(stepCount - 1, Math.max(0, Number(v))) : 0)
  const lines = items(g.lines, 4).flatMap((line) => {
    const label = clean(line.label).slice(0, 40)
    const points = items(line.points, 16).flatMap((p) => {
      const x = inGrid(p.x)
      const y = inGrid(p.y)
      return x === null || y === null ? [] : [{ x, y }]
    })
    const length = points.some((p) => p.x !== points[0]!.x || p.y !== points[0]!.y)
    return label && length ? [{ label, fromStep: step(line.fromStep), points }] : []
  })
  const markers = items(g.markers, 6).flatMap((marker) => {
    const label = clean(marker.label).slice(0, 40)
    const x = inGrid(marker.x)
    const y = inGrid(marker.y)
    return label && x !== null && y !== null
      ? [snap({ label, fromStep: step(marker.fromStep), x, y }, lines)]
      : []
  })
  return xLabel && yLabel && lines.length ? { xLabel, yLabel, lines, markers } : null
}

/** Bound untrusted model output before rendering it or sending it to the image API. */
export function sanitizeVisualPlans(value: unknown, sectionCount: number, clean: Clean): LessonVisualPlan[] {
  if (!Array.isArray(value)) return []
  const plans: LessonVisualPlan[] = []
  let illustration = false
  for (const item of value) {
    const p = record(item)
    if (!p || plans.length >= MAX_PLANS) continue
    if (!Number.isInteger(p.sectionIndex) || Number(p.sectionIndex) < 0 || Number(p.sectionIndex) >= sectionCount)
      continue
    const drawn = DRAWN_KINDS.find((kind) => kind === p.kind)
    if (!drawn && p.kind !== 'illustration') continue
    const title = clean(p.title).slice(0, 160)
    const caption = clean(p.caption).slice(0, 1200)
    const alt = clean(p.alt).slice(0, 1200)
    if (!title || !caption || !alt) continue
    const base = { sectionIndex: Number(p.sectionIndex), title, caption, alt }

    if (!drawn) {
      const imagePrompt = clean(p.imagePrompt).slice(0, 3000)
      if (illustration || !imagePrompt) continue
      illustration = true
      plans.push({ kind: 'illustration', ...base, steps: [], imagePrompt })
      continue
    }
    const steps = items(p.steps, 6).flatMap((s) => {
      const label = clean(s.label).slice(0, 160)
      const detail = clean(s.detail).slice(0, 600)
      return label && detail ? [{ label, detail }] : []
    })
    if (steps.length < MIN_STEPS[drawn]) continue
    if (drawn === 'graph') {
      const graph = sanitizeGraph(p.graph, steps.length, clean)
      if (graph) plans.push({ kind: drawn, ...base, steps, graph, imagePrompt: '' })
    } else plans.push({ kind: drawn, ...base, steps, imagePrompt: '' })
  }
  return plans
}

/** Explicit release gate until billing supplies per-user premium entitlements. */
export function canGenerateLessonVisuals(
  access: string,
  userId: string,
  allowedUsers: string,
  premium = false,
): boolean {
  if (access === 'all') return true
  if (access === 'premium') return premium
  return (
    access === 'allowlist' &&
    allowedUsers
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean)
      .includes(userId)
  )
}
