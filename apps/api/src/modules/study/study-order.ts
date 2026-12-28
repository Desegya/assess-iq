import { createHash } from 'node:crypto'

/** The path through a course that makes it easiest to understand, worked out once by AI and kept on the course. */
export interface StudyOrder {
  /** Changes when the outline does, so an old path is worked out again */
  key: string
  /** In the best order to learn them */
  topics: OrderedTopic[]
}
export interface OrderedTopic {
  id: string
  /** Topics that must be understood first */
  needs: string[]
  /** 1 light, 2 usual, 3 demanding */
  effort: number
}

export const orderKey = (topics: { id: string; name: string }[]) =>
  createHash('sha256')
    .update(JSON.stringify(topics.map((t) => [t.id, t.name])))
    .digest('hex')
    .slice(0, 16)

export function savedOrder(value: unknown): StudyOrder | null {
  const order = value as StudyOrder | null
  return order && Array.isArray(order.topics) ? order : null
}

/** Checks the AI's answer, which refers to topics by their number in the list it was given. */
export function readOrder(raw: unknown[], topics: { id: string; name: string }[]): StudyOrder {
  const at = (n: unknown) => topics[Number(n) - 1]?.id
  const seen = new Set<string>()
  const ordered: OrderedTopic[] = []
  for (const item of raw as { topic?: unknown; needs?: unknown; effort?: unknown }[]) {
    const id = at(item?.topic)
    if (!id || seen.has(id)) continue
    seen.add(id)
    const needs = (Array.isArray(item.needs) ? item.needs : [])
      .map(at)
      .filter((need): need is string => !!need && need !== id)
    const effort = Math.round(Number(item.effort))
    ordered.push({ id, needs: [...new Set(needs)], effort: effort >= 1 && effort <= 3 ? effort : 2 })
  }
  // A half-answer would scatter the forgotten topics, so the outline's own order is safer
  if (ordered.length < topics.length * 0.8) throw new Error('The study order left topics out')
  return { key: orderKey(topics), topics: ordered }
}

/**
 * Puts topics in learning order, and never before something they build on, whatever the saved list says.
 * Topics added since stay just after the topic they follow in the outline.
 */
export function arrangeTopics<T extends { id: string }>(
  outline: T[],
  order: StudyOrder | null,
): (T & { needs?: string[]; effort?: number })[] {
  if (!order) return outline
  const known = new Map(order.topics.map((t, i) => [t.id, { ...t, rank: i }]))
  let last = -1
  const waiting = outline
    .map((topic, i) => {
      const saved = known.get(topic.id)
      if (saved) last = saved.rank
      return { topic, saved, rank: saved ? saved.rank : last + 0.5, i }
    })
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
  const present = new Set(outline.map((t) => t.id))
  const placed = new Set<string>()
  const result: (T & { needs?: string[]; effort?: number })[] = []
  while (waiting.length) {
    const ready = waiting.findIndex((w) =>
      (w.saved?.needs ?? []).every((need) => placed.has(need) || !present.has(need)),
    )
    // Topics that each claim to need the other: take them as listed
    const [next] = waiting.splice(Math.max(0, ready), 1)
    placed.add(next!.topic.id)
    result.push({
      ...next!.topic,
      ...(next!.saved && {
        needs: next!.saved.needs.filter((need) => present.has(need)),
        effort: next!.saved.effort,
      }),
    })
  }
  return result
}

interface DaySession {
  courseId: string
  topicId: string | null
  kind: string
  startTime: string | null
}

/**
 * The order to work through one day: the course with the most demanding new topic first, while the mind is
 * fresh. Inside a course, whatever a topic builds on comes before it. Set times are always kept.
 */
export function arrangeDay<S extends DaySession>(sessions: S[], orders: Map<string, StudyOrder | null>): S[] {
  const place = (s: S) => {
    const topics = orders.get(s.courseId)?.topics ?? []
    const rank = topics.findIndex((t) => t.id === s.topicId)
    return { rank: rank < 0 ? topics.length : rank, effort: topics[rank]?.effort ?? 2 }
  }
  const demand = new Map<string, number>()
  for (const s of sessions)
    demand.set(
      s.courseId,
      Math.max(demand.get(s.courseId) ?? 0, s.kind === 'LEARN' ? place(s).effort : 0),
    )
  return [...sessions].sort(
    (a, b) =>
      (a.startTime ?? '').localeCompare(b.startTime ?? '') ||
      demand.get(b.courseId)! - demand.get(a.courseId)! ||
      a.courseId.localeCompare(b.courseId) ||
      place(a).rank - place(b).rank,
  )
}
