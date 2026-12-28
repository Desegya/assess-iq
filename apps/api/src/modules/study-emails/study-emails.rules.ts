import { BUILT_IN, fill, type Situation, type Wording } from './wordings'

const DAY = 86_400_000

/** Lagos has no clock changes, so it is always one hour ahead of UTC. */
export function lagosClock(now: Date) {
  const local = new Date(now.getTime() + 3_600_000)
  const day = local.toISOString().slice(0, 10)
  return {
    day,
    hour: local.getUTCHours(),
    weekday: local.getUTCDay(),
    date: local.getUTCDate(),
    /** When this Lagos day began */
    startsAt: new Date(Date.parse(`${day}T00:00:00Z`) - 3_600_000),
  }
}

export type AutomaticKind = 'REMINDER' | 'WEEKLY' | 'MONTHLY' | 'TIP'
/** A late start still sends, but nobody is emailed at midnight. */
const WINDOW_HOURS = 3

/** Which emails are due now. The earliest one wins the day. */
export function kindsDue(now: Date, reminderHour: number): AutomaticKind[] {
  const { hour, weekday, date } = lagosClock(now)
  const within = (start: number) => hour >= start && hour < start + WINDOW_HOURS && hour < 23
  return [
    ...(date === 1 && within(10) ? (['MONTHLY'] as const) : []),
    ...(weekday === 3 && within(12) ? (['TIP'] as const) : []),
    ...(weekday === 0 && within(15) ? (['WEEKLY'] as const) : []),
    ...(within(reminderHour) ? (['REMINDER'] as const) : []),
  ]
}

/**
 * Reminders slow down when they are not helping: daily, then every 3 days, then weekly,
 * then none until the learner studies again.
 */
export function daysBetweenReminders(ignored: number): number | null {
  if (ignored < 3) return 1
  if (ignored < 5) return 3
  if (ignored < 8) return 7
  return null
}

export interface StudyFacts {
  hasCourse: boolean
  /** First thing waiting in the plan today */
  next?: { topic: string; course: string }
  exam?: { course: string; days: number }
  /** Days studied in a row, up to yesterday */
  streak: number
  daysAway: number | null
  topicsDone: number
  dueCards: number
  weak?: { topic: string; score: number }
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** What is true for this learner today, most useful first, with the facts for each. */
export function situationsFor(f: StudyFacts): { situation: Situation; facts: Record<string, string> }[] {
  if (!f.hasCourse) return [{ situation: 'start', facts: {} }]
  const topic = f.next?.topic ?? ''
  const out: { situation: Situation; facts: Record<string, string> }[] = []
  if (f.daysAway !== null && f.daysAway >= 7 && f.next && f.topicsDone > 0)
    out.push({ situation: 'comeback', facts: { done: count(f.topicsDone, 'topic'), topic } })
  if (f.exam && f.exam.days >= 1 && f.exam.days <= 14 && f.next?.course === f.exam.course)
    out.push({ situation: 'exam', facts: { course: f.exam.course, days: count(f.exam.days, 'day'), topic } })
  if (f.streak >= 3 && f.next) out.push({ situation: 'streak', facts: { streak: count(f.streak, 'day'), topic } })
  if (f.dueCards >= 5) out.push({ situation: 'cards', facts: { cards: count(f.dueCards, 'flashcard') } })
  if (f.weak) out.push({ situation: 'weak', facts: { topic: f.weak.topic, score: `${f.weak.score}%` } })
  if (f.next) out.push({ situation: 'today', facts: { topic, course: f.next.course } })
  return out
}

/** Never used first; otherwise the one used longest ago. `used` is newest first. */
export function leastRecent(wordings: Wording[], used: string[]): Wording | undefined {
  return [...wordings].sort((a, b) => age(b.id) - age(a.id))[0]
  function age(id: string) {
    const i = used.indexOf(id)
    return i < 0 ? Infinity : i
  }
}

export interface Chosen {
  situation: Situation
  key: string
  heading: string
  body: string
}

/** `used` holds the keys of this learner's past reminders ("exam:exam-1"), newest first. */
export function chooseReminder(facts: StudyFacts, used: string[], extra: (Wording & { situation: string })[] = []): Chosen | null {
  const possible = situationsFor(facts)
  const last = used[0]?.split(':')[0]
  // Two in a row about the same thing only when nothing else is true today
  const pick = possible.find((p) => p.situation !== last) ?? possible[0]
  if (!pick) return null
  const wording = leastRecent(
    [...BUILT_IN[pick.situation], ...extra.filter((w) => w.situation === pick.situation)],
    used.map((key) => key.slice(key.indexOf(':') + 1)),
  )!
  return {
    situation: pick.situation,
    key: `${pick.situation}:${wording.id}`,
    heading: fill(wording.heading, pick.facts),
    body: fill(wording.body, pick.facts),
  }
}

/** Each tip goes to a learner once. When they have had them all, tips stop. */
export function chooseTip(facts: StudyFacts, sent: string[], extra: Wording[] = []): Wording | undefined {
  const left = [...BUILT_IN.tip, ...extra].filter((t) => !sent.includes(`tip:${t.id}`))
  const fits = {
    exam: !!facts.exam && facts.exam.days >= 1 && facts.exam.days <= 21,
    weak: !!facts.weak,
    cards: facts.dueCards > 0,
    away: facts.daysAway !== null && facts.daysAway >= 5,
  }
  return left.find((t) => t.fits && fits[t.fits]) ?? left.find((t) => !t.fits) ?? left[0]
}

/** Days in a row with study, counting back from yesterday. Days are "2026-12-28". */
export function streakBefore(day: string, studied: Set<string>) {
  let n = 0
  for (let at = Date.parse(day) - DAY; studied.has(new Date(at).toISOString().slice(0, 10)); at -= DAY) n++
  return n
}

export interface Period {
  topics: number
  minutes: number
  quizzes: { topic: string; score: number; at: Date }[]
  days: number
}

export function studyTime(minutes: number) {
  if (minutes < 60) return `${minutes}m`
  return `${Math.floor(minutes / 60)}h${minutes % 60 ? ` ${minutes % 60}m` : ''}`
}

/** `before` holds each topic's last score from before this period. */
export function summarise(kind: 'WEEKLY' | 'MONTHLY', now: Period, previous: Period, before: Map<string, number>, month = '') {
  if (!now.topics && !now.quizzes.length) return null
  const word = kind === 'WEEKLY' ? 'week' : 'month'
  const latest = new Map([...now.quizzes].sort((a, b) => a.at.getTime() - b.at.getTime()).map((q) => [q.topic, q.score]))
  const better = [...latest]
    .map(([topic, score]) => ({ topic, score, from: before.get(topic) }))
    .filter((t) => t.from !== undefined && t.score - t.from >= 10)
    .sort((a, b) => b.score - b.from! - (a.score - a.from!))[0]
  const low = [...latest].filter(([, score]) => score < 60).sort((a, b) => a[1] - b[1])[0]

  const lines: string[] = []
  const more = now.topics - previous.topics
  if (previous.topics && more > 0) lines.push(`That’s ${count(more, 'topic')} more than the ${word} before. Well done.`)
  else if (now.topics) lines.push(`You made time to study this ${word}, and it shows.`.replace('this month', `in ${month || 'the month'}`))
  else lines.push(`You tested yourself this ${word}, which is one of the best ways to learn.`.replace('this month', `in ${month || 'the month'}`))
  if (better) lines.push(`${better.topic} went from ${better.from}% to ${better.score}%. That’s your work paying off.`)

  const average = now.quizzes.length
    ? Math.round(now.quizzes.reduce((sum, q) => sum + q.score, 0) / now.quizzes.length)
    : null
  const what = now.topics ? `${count(now.topics, 'topic')} done` : `${count(now.quizzes.length, 'quiz', 'quizzes')} taken`
  return {
    heading: kind === 'WEEKLY' ? `Your week: ${what}` : `Your ${month}: ${what}`,
    paragraphs: lines,
    stats: [
      ...(now.topics ? [{ value: String(now.topics), label: now.topics === 1 ? 'topic' : 'topics' }] : []),
      ...(now.minutes ? [{ value: studyTime(now.minutes), label: 'planned study done' }] : [{ value: String(now.days), label: now.days === 1 ? 'study day' : 'study days' }]),
      ...(average !== null ? [{ value: `${average}%`, label: 'quiz average' }] : []),
    ],
    items: low ? [{ title: `Worth another look: ${low[0]}`, detail: `${low[1]}% on your last quiz` }] : [],
  }
}
