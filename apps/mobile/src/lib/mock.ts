import type { MockAttempt, MockQuestion, MockSection } from './types'

/** Some WAEC sections let the student choose, e.g. "answer 4 of 6". Returns null when all count. */
export function sectionOf(attempt: MockAttempt, question: MockQuestion): MockSection | null {
  return attempt.specification.sections?.find((s) => s.id === question.sectionId) ?? null
}
export const isChoice = (section: MockSection | null) => !!section && section.choose < section.count
const pickedIn = (attempt: MockAttempt, section: MockSection, picked: string[]) =>
  attempt.questions.filter((q) => q.sectionId === section.id && picked.includes(q.id)).length

/** Whether this question may be answered now, picking it first where the student has a choice. */
export function canAnswer(attempt: MockAttempt, question: MockQuestion, picked: string[]) {
  const section = sectionOf(attempt, question)
  return (
    !section ||
    !isChoice(section) ||
    picked.includes(question.id) ||
    pickedIn(attempt, section, picked) < section.choose
  )
}

/** How much of what counts has been answered. */
export function answered(
  attempt: MockAttempt,
  answers: Record<string, string>,
  picked: string[],
): { done: number; of: number } {
  const sections = attempt.specification.sections
  return {
    of: sections ? sections.reduce((sum, s) => sum + s.choose, 0) : attempt.questions.length,
    done: attempt.questions.filter(
      (q) => !!answers[q.id]?.trim() && (!isChoice(sectionOf(attempt, q)) || picked.includes(q.id)),
    ).length,
  }
}

/**
 * The server accepts a paper only when every choice section has its full number picked. Fills the
 * gaps, taking questions with writing in them first; a blank one scores zero either way.
 */
export function fillPicks(
  attempt: MockAttempt,
  answers: Record<string, string>,
  picked: string[],
): string[] {
  const all = [...picked]
  for (const section of attempt.specification.sections ?? []) {
    if (!isChoice(section)) continue
    const spare = attempt.questions
      .filter((q) => q.sectionId === section.id && !all.includes(q.id))
      .sort((a, b) => Number(!!answers[b.id]?.trim()) - Number(!!answers[a.id]?.trim()))
    all.push(
      ...spare
        .slice(0, Math.max(0, section.choose - pickedIn(attempt, section, all)))
        .map((q) => q.id),
    )
  }
  return all
}

/** The topic that would gain the most from another look, or null when nothing went badly. */
export function weakestTopic(attempt: MockAttempt): { subjectKey: string; topic: string } | null {
  const marks = new Map(attempt.result?.results?.map((r) => [r.questionId, r]))
  const topics = new Map<string, { subjectKey: string; topic: string; got: number; of: number }>()
  for (const q of attempt.questions) {
    const mark = marks.get(q.id)
    // Unpicked and unmarked written questions say nothing about the student
    if (attempt.result?.results && mark?.score == null) continue
    const key = `${q.subjectKey}\n${q.topic}`
    const topic = topics.get(key) ?? { subjectKey: q.subjectKey, topic: q.topic, got: 0, of: 0 }
    topic.got += mark ? mark.score! : attempt.answers[q.id] === q.correctAnswer ? 1 : 0
    topic.of += mark?.maxScore ?? 1
    topics.set(key, topic)
  }
  const worst = [...topics.values()].sort((a, b) => b.of - b.got - (a.of - a.got))[0]
  return worst && worst.got / worst.of < 0.7
    ? { subjectKey: worst.subjectKey, topic: worst.topic }
    : null
}

export function clock(seconds: number) {
  const two = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(seconds / 3600)
  const m = Math.floor(seconds / 60) % 60
  return `${h ? `${h}:${two(m)}` : m}:${two(seconds % 60)}`
}

/** "in 12 days", for an exam that starts on a published date. */
export const daysAway = (days: number) =>
  days > 1
    ? `${days} days to go`
    : days === 1
      ? 'Starts tomorrow'
      : days === 0
        ? 'Starts today'
        : 'Already started'
