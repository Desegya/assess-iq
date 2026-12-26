/** Decides what to remind a student of, and when. Knows nothing about the phone or the network. */

export interface ReminderFacts {
  /** Unfinished study sessions. Days are YYYY-MM-DD on the phone's calendar. */
  sessions: { day: string; topic: string | null }[]
  /** Whether the student has a study plan at all, even with nothing left on it. */
  hasPlan: boolean
  /** When each flashcard is due. */
  cards: string[]
  /** Finishing a session keeps a streak going; cards and quizzes do not count towards it. */
  streak: { days: number; doneToday: boolean }
  exams: { title: string; day: string }[]
}
export type Destination = '/today' | '/cards' | '/courses'
export interface ReminderNote {
  at: Date
  title: string
  body: string
  to: Destination
}

const DAYS_AHEAD = 14
/** Someone who stays away longer than this hears less from us, not the same thing every day. */
const DAILY_UNTIL = 3
const COME_BACK = [5, 9, 13]
const EXAM_IN = [14, 7, 3, 1]
/** Late enough to be a last call, early enough to finish a session and not to wake anyone. */
const LAST_CALL = { hour: 20, minute: 30 }
/** Two notes closer together than this become one. */
const APART_MINUTES = 45

export const dayKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** At most two notes a day, for the next two weeks, as if the student does nothing from now on. */
export function planNotes(facts: ReminderFacts, time: string, now: Date): ReminderNote[] {
  const [hour = 19, minute = 0] = time.split(':').map(Number)
  const notes: ReminderNote[] = []
  for (let ahead = 0; ahead < DAYS_AHEAD; ahead++) {
    const on = (h: number, m: number) => {
      const at = new Date(now)
      at.setDate(at.getDate() + ahead)
      at.setHours(h, m, 0, 0)
      return at
    }
    const at = on(hour, minute)
    const last = on(LAST_CALL.hour, LAST_CALL.minute)
    // A streak can only end on the first day without a finished session
    const ending =
      facts.streak.days >= 2 &&
      ahead === (facts.streak.doneToday ? 1 : 0) &&
      facts.sessions.some((s) => s.day === dayKey(at))
    const together = ending && (last.getTime() - at.getTime()) / 60_000 < APART_MINUTES
    const note = daily(facts, at, ahead, together)
    if (note && at > now) notes.push(note)
    if (ending && !together && last > now)
      notes.push({ at: last, ...streakNote(facts.streak.days), to: '/today' })
  }
  return notes
}

const streakNote = (days: number) => ({
  title: `Your ${days}-day streak ends tonight`,
  body: 'Finish one study session to keep it going.',
})

function daily(
  facts: ReminderFacts,
  at: Date,
  ahead: number,
  streakEnds: boolean,
): ReminderNote | null {
  const work = due(facts, at)
  const exam = examSoon(facts, at)
  if (exam)
    return {
      at,
      title: exam,
      body: work?.body ?? 'A short revision today will help. Pick a topic and go over it.',
      to: work?.to ?? '/courses',
    }
  if (streakEnds) return { at, ...streakNote(facts.streak.days), to: '/today' }
  if (ahead > DAILY_UNTIL)
    return COME_BACK.includes(ahead)
      ? {
          at,
          title: 'Pick up where you left off',
          body: 'Your courses are here when you’re ready. Ten minutes is a good start.',
          to: '/courses',
        }
      : null
  if (work) return { at, ...work }
  // With no plan there is no way to know they are done, so never nag on a day they opened the app
  if (!facts.hasPlan && ahead > 0)
    return { at, title: 'Time to study', body: 'Pick any topic and give it ten minutes.', to: '/courses' }
  return null
}

function due(facts: ReminderFacts, at: Date): Omit<ReminderNote, 'at'> | null {
  const key = dayKey(at)
  const sessions = facts.sessions.filter((s) => s.day === key)
  const cards = facts.cards.filter((d) => new Date(d) <= at).length
  if (sessions.length) {
    const topic = sessions.find((s) => s.topic)?.topic
    const plan =
      sessions.length === 1
        ? topic
          ? `${topic} is on your plan today.`
          : 'You have a study session today.'
        : `You have ${sessions.length} study sessions today${topic ? `, starting with ${topic}` : ''}.`
    return {
      title: 'Time to study',
      body: cards ? `${plan} ${plural(cards, 'card')} to revise too.` : plan,
      to: '/today',
    }
  }
  if (cards)
    return {
      title: `${plural(cards, 'card')} to revise`,
      body: 'Go through them today, before you start to forget.',
      to: '/cards',
    }
  return null
}

function examSoon(facts: ReminderFacts, at: Date) {
  for (const days of EXAM_IN) {
    const then = new Date(at)
    then.setDate(then.getDate() + days)
    const key = dayKey(then)
    const exams = [...new Set(facts.exams.filter((e) => e.day === key).map((e) => e.title))]
    if (!exams.length) continue
    const when = days === 1 ? 'tomorrow' : `in ${days} days`
    return exams.length === 1 ? `${exams[0]} exam ${when}` : `${exams.length} exams ${when}`
  }
  return null
}

/** Days in a row with a finished session, counted the way the server does: by UTC date. */
export function streakOf(
  progress: { currentStreak: number; last30Days: { date: string; completedCount: number }[] } | null,
  finishedAt: string[],
  now: Date,
): ReminderFacts['streak'] {
  const known = progress?.last30Days ?? []
  const counted = new Set(known.filter((d) => d.completedCount > 0).map((d) => d.date))
  const studied = new Set([...counted, ...finishedAt.map((at) => at.slice(0, 10))])
  const today = now.toISOString().slice(0, 10)
  const doneToday = studied.has(today)
  const cursor = new Date(`${today}T00:00:00Z`)
  if (!doneToday) cursor.setUTCDate(cursor.getUTCDate() - 1)
  let days = 0
  let first = ''
  while (studied.has(cursor.toISOString().slice(0, 10))) {
    first = cursor.toISOString().slice(0, 10)
    days++
    cursor.setUTCDate(cursor.getUTCDate() - 1)
  }
  // Longer than the server's 30-day list: its own count reaches further back
  if (progress && first && first <= (known[0]?.date ?? ''))
    days = progress.currentStreak + [...studied].filter((d) => d >= first && !counted.has(d)).length
  return { days, doneToday }
}
