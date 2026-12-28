// Pure study-plan scheduler (docs/nightklass/01-product-vision.md §7-8). No database access, so the same logic
// builds a fresh plan and re-plans the remainder of an existing one.

export interface PlanTopic {
  id: string
  name: string
  estimatedMinutes: number | null
  subtopicCount: number
  // 0-100 from quizzes, null when never assessed
  mastery: number | null
  // Average 1-5 self-rating from completed sessions, null when none
  confidence: number | null
  // Learning minutes already completed for this topic in earlier sessions
  completedMinutes: number
  // When it was last studied or quizzed, and how many times it has been revised
  lastStudied?: Date | null
  reviewsDone?: number
  // From the course's study order: topics it builds on, and how demanding it is (1-3)
  needs?: string[]
  effort?: number
}

export interface PlanSlot {
  date: Date
  startTime: string
  endTime: string
  capacityMinutes: number
}

export interface PlannedSession {
  scheduledDate: Date
  startTime: string
  endTime: string
  estimatedMinutes: number
  topicId: string | null
  kind: 'LEARN' | 'REVIEW' | 'REVISION'
  weekNumber: number
  note?: string
}

export const DEFAULT_TOPIC_MINUTES = 45
const MIN_LEARN_MINUTES = 20
const REVIEW_MINUTES = 20
// Each return to a topic comes later than the last: memory holds longer every time it is refreshed
const REVIEW_GAP_DAYS = [3, 7, 14, 30]
const DAY_MS = 24 * 60 * 60 * 1000

// Weak topics get more time, strong ones less; low self-confidence counts like a weak quiz score
export function topicWeight(t: Pick<PlanTopic, 'mastery' | 'confidence'>): number {
  if (t.mastery !== null) {
    if (t.mastery < 50) return 1.3
    if (t.mastery >= 80) return 0.6
    return 1
  }
  if (t.confidence !== null && t.confidence <= 2) return 1.2
  return 1
}

function baseMinutes(t: PlanTopic): number {
  if (t.estimatedMinutes) return t.estimatedMinutes
  const effort = t.effort === 1 ? 0.8 : t.effort === 3 ? 1.25 : 1
  return Math.min(120, Math.round((DEFAULT_TOPIC_MINUTES + 10 * t.subtopicCount) * effort))
}

export function learningNeed(t: PlanTopic): number {
  return Math.max(0, Math.round(baseMinutes(t) * topicWeight(t)) - t.completedMinutes)
}

const isWeak = (t: PlanTopic) => t.mastery !== null && t.mastery < 50

// By calendar day, so studying in the evening does not push a review a day later
function nextReview(from: Date, level: number): Date {
  const day = Math.floor(from.getTime() / DAY_MS) * DAY_MS
  return new Date(day + REVIEW_GAP_DAYS[Math.min(level, REVIEW_GAP_DAYS.length - 1)]! * DAY_MS)
}

export function buildPlan(
  topics: PlanTopic[],
  slots: PlanSlot[],
  options: { planStart: Date; examDate: Date; fillPractice?: boolean },
): { sessions: PlannedSession[]; scaledDown: boolean; unscheduledTopics: string[] } {
  const weekOf = (d: Date) => Math.floor((d.getTime() - options.planStart.getTime()) / (7 * DAY_MS)) + 1
  if (slots.length === 0) return { sessions: [], scaledDown: false, unscheduledTopics: topics.map(t => t.name) }

  // 1. Final revision block — bigger when the exam is close
  const daysToExam = (options.examDate.getTime() - slots[0]!.date.getTime()) / DAY_MS
  const revisionShare = daysToExam <= 14 ? 0.25 : 0.15
  const revisionCount = slots.length >= 4 ? Math.max(1, Math.round(slots.length * revisionShare)) : slots.length > 1 ? 1 : 0
  const learnSlots = slots.slice(0, slots.length - revisionCount)
  const revisionSlots = slots.slice(slots.length - revisionCount)

  // 2. How much learning each topic still needs; scale down to fit, keeping room for spaced reviews
  const needs = topics.map(t => ({ topic: t, minutes: learningNeed(t) })).filter(n => n.minutes > 0)
  const capacity = learnSlots.reduce((sum, s) => sum + s.capacityMinutes, 0)
  const totalNeed = needs.reduce((sum, n) => sum + n.minutes, 0)
  const learnBudget = Math.floor(capacity * 0.85)
  let scaledDown = false
  if (totalNeed > learnBudget && totalNeed > 0) {
    scaledDown = true
    const factor = learnBudget / totalNeed
    for (const n of needs) n.minutes = Math.max(MIN_LEARN_MINUTES, Math.round(n.minutes * factor))
  }

  // 3. Fill slots in learning order, coming back to each finished topic at growing intervals
  const sessions: PlannedSession[] = []
  const inNeed = new Set(needs.map(n => n.topic.id))
  const learned = topics.filter(t => !inNeed.has(t.id))
  // Topics finished before this (re)build keep their place in the cycle; a missed review is simply due already
  const reviews = learned
    .filter(t => t.lastStudied)
    .map(topic => {
      const level = Math.max(0, (topic.reviewsDone ?? 0) - (isWeak(topic) ? 1 : 0))
      return { topic, level, due: nextReview(topic.lastStudied!, level) }
    })
  let needIndex = 0
  let practice = 0
  let onlyReviewed = false
  let capacityLeft = capacity
  let needLeft = needs.reduce((sum, n) => sum + n.minutes, 0)
  const unscheduled = new Set(needs.map(n => n.topic.name))
  const started = new Set<string>()

  for (const slot of learnSlots) {
    let remaining = slot.capacityMinutes
    let reviewed = 0
    const push = (s: Omit<PlannedSession, 'scheduledDate' | 'startTime' | 'endTime' | 'weekNumber'>) => {
      const startTime = addMinutes(slot.startTime, slot.capacityMinutes - remaining)
      sessions.push({ ...s, scheduledDate: slot.date, startTime, endTime: addMinutes(startTime, s.estimatedMinutes), weekNumber: weekOf(slot.date) })
      remaining -= s.estimatedMinutes
    }

    // Due reviews first, the longest overdue ahead. They never take more than half a slot that could fit both,
    // never two whole slots in a row, and never the time that new topics still need.
    reviews.sort((a, b) => +a.due - +b.due || (a.topic.mastery ?? 50) - (b.topic.mastery ?? 50))
    for (let i = 0; i < reviews.length; ) {
      const r = reviews[i]!
      if (r.due > slot.date) break
      const learning = needIndex < needs.length
      // Under 15 minutes is too short to start something new, so the review uses it
      const minutes = remaining - REVIEW_MINUTES < 15 ? remaining : REVIEW_MINUTES
      if (
        remaining < 15 ||
        (learning &&
          ((reviewed > 0 && reviewed + minutes > slot.capacityMinutes / 2) ||
            (minutes === remaining && onlyReviewed) ||
            capacityLeft - minutes < needLeft))
      )
        break
      push({ topicId: r.topic.id, kind: 'REVIEW', estimatedMinutes: minutes, note: 'Spaced review' })
      reviewed += minutes
      capacityLeft -= minutes
      reviews.splice(i, 1)
      reviews.push({ topic: r.topic, level: r.level + 1, due: nextReview(slot.date, r.level + 1) })
    }
    onlyReviewed = remaining === 0

    while (remaining > 0 && needIndex < needs.length) {
      const need = needs[needIndex]!
      let chunk = Math.min(need.minutes, remaining)
      // Stop a little early rather than leave the topic a scrap to finish another day
      const tail = need.minutes - chunk
      if (tail > 0 && tail < 15 && chunk + tail >= 30) chunk -= 15 - tail
      // Avoid tiny leftover fragments: a sliver under 15 minutes waits for the next slot
      if (chunk < 15 && need.minutes > chunk) break
      // Time owed to a topic the student already studied fully is extra revision, not first-time learning
      const alreadyLearned = need.topic.completedMinutes >= baseMinutes(need.topic)
      const next = needs.slice(needIndex + 1).find(n => n.topic.needs?.includes(need.topic.id))?.topic.name
      const note = alreadyLearned
        ? isWeak(need.topic) &&
          `Extra revision: quiz average ${Math.round(need.topic.mastery!)}%${next ? `. ${next} builds on it` : ''}`
        : !started.has(need.topic.id) && next && `${next} builds on this`
      push({
        topicId: need.topic.id,
        kind: alreadyLearned ? 'REVIEW' : 'LEARN',
        estimatedMinutes: chunk,
        ...(note && { note }),
      })
      started.add(need.topic.id)
      unscheduled.delete(need.topic.name)
      need.minutes -= chunk
      needLeft -= chunk
      if (need.minutes <= 0) {
        learned.push(need.topic)
        reviews.push({ topic: need.topic, level: 0, due: nextReview(slot.date, 0) })
        needIndex++
      }
    }
    // Practice is only for topics already covered; nobody can recall what they have not learned
    if (options.fillPractice && remaining >= 15 && learned.length) {
      const weakest = [...learned].sort((a, b) => (a.mastery ?? 40) - (b.mastery ?? 40))
      push({ topicId: weakest[practice++ % weakest.length]!.id, kind: 'REVIEW', estimatedMinutes: remaining, note: 'Weekly practice and recall' })
    }
    capacityLeft = learnSlots.slice(learnSlots.indexOf(slot) + 1).reduce((sum, s) => sum + s.capacityMinutes, 0)
  }

  // 4. Revision: weakest (or never-assessed) topics first, rotating through all of them
  const byWeakness = [...topics].sort((a, b) => (a.mastery ?? 40) - (b.mastery ?? 40))
  revisionSlots.forEach((slot, i) => {
    const topic = byWeakness.length ? byWeakness[i % byWeakness.length]! : null
    sessions.push({
      scheduledDate: slot.date,
      startTime: slot.startTime,
      endTime: slot.endTime,
      estimatedMinutes: slot.capacityMinutes,
      topicId: topic?.id ?? null,
      kind: 'REVISION',
      weekNumber: weekOf(slot.date),
      note: topic ? 'Final revision, weakest topics first' : 'Final revision',
    })
  })

  return { sessions, scaledDown, unscheduledTopics: [...unscheduled] }
}

// ─── Sharing study time between courses ─────────────────────────────────────

export interface PlanWindow {
  id: string
  // Exclusive: the plan uses slots strictly before this date
  end: Date
  // Relative share of a slot on a given date (e.g. credit units, boosted near the exam)
  weight: (date: Date) => number
}

const MIN_SPLIT_MINUTES = 25

function addMinutes(time: string, minutes: number): string {
  const [h, m] = time.split(':').map(Number)
  const total = h! * 60 + m! + minutes
  return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

// Divides the student's study slots between their active course plans so sessions never overlap.
// A slot is split into consecutive time windows by weight; when a split would leave a course under
// MIN_SPLIT_MINUTES, the whole slot goes to whichever course is most owed time so far (fair rotation).
export function allocateSlots(windows: PlanWindow[], slots: PlanSlot[]): Map<string, PlanSlot[]> {
  const result = new Map<string, PlanSlot[]>(windows.map(w => [w.id, []]))
  const owed = new Map<string, number>(windows.map(w => [w.id, 0]))

  for (const slot of slots) {
    const active = windows.filter(w => slot.date < w.end)
    if (active.length === 0) continue
    const weights = active.map(w => Math.max(0.01, w.weight(slot.date)))
    const total = weights.reduce((a, b) => a + b, 0)
    const shares = weights.map(w => (slot.capacityMinutes * w) / total)

    if (active.length === 1 || Math.min(...shares) >= MIN_SPLIT_MINUTES) {
      let offset = 0
      active.forEach((w, i) => {
        // Last course takes the remainder so rounding never loses minutes
        const minutes = i === active.length - 1 ? slot.capacityMinutes - offset : Math.floor(shares[i]!)
        const startTime = addMinutes(slot.startTime, offset)
        result.get(w.id)!.push({ date: slot.date, startTime, endTime: addMinutes(startTime, minutes), capacityMinutes: minutes })
        offset += minutes
      })
    } else {
      active.forEach((w, i) => owed.set(w.id, owed.get(w.id)! + shares[i]!))
      const pick = active.reduce((best, w) => (owed.get(w.id)! > owed.get(best.id)! ? w : best))
      owed.set(pick.id, owed.get(pick.id)! - slot.capacityMinutes)
      result.get(pick.id)!.push(slot)
    }
  }
  return result
}
