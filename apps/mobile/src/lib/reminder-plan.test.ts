import assert from 'node:assert/strict'
import test from 'node:test'
import { planNotes, streakOf, type ReminderFacts } from './reminder-plan.ts'

const NOW = new Date(2026, 11, 23, 12)
const facts = (more: Partial<ReminderFacts> = {}): ReminderFacts => ({
  sessions: [],
  hasPlan: true,
  cards: [],
  streak: { days: 0, doneToday: false },
  exams: [],
  ...more,
})
const session = (d: number, topic: string | null = 'Enzymes') => ({ day: `2026-12-${d}`, topic })
const plan = (more: Partial<ReminderFacts>, time = '19:00', now = NOW) =>
  planNotes(facts(more), time, now).map(
    (n) => `${n.at.getDate()} ${n.at.getHours()}:${n.at.getMinutes()} ${n.title} | ${n.body} > ${n.to}`,
  )

test('names the topic, counts the cards, and opens the right screen', () => {
  const cards = ['2026-12-20T00:00:00.000Z', '2026-12-24T09:00:00.000Z']
  const notes = plan({ sessions: [session(23)], cards })
  assert.equal(
    notes[0],
    '23 19:0 Time to study | Enzymes is on your plan today. 1 card to revise too. > /today',
  )
  assert.match(notes[1]!, /^24 19:0 2 cards to revise \| .* > \/cards$/)
  assert.match(
    plan({ sessions: [session(23, null), session(23)] })[0]!,
    /You have 2 study sessions today, starting with Enzymes\./,
  )
})

test('stays quiet on days with nothing to do', () => {
  assert.deepEqual(
    plan({}).filter((n) => !n.includes('Pick up')),
    [],
  )
})

test('warns once, in the evening, on the day a streak would end', () => {
  const sessions = [23, 24, 25].map((d) => session(d))
  const ends = (streak: ReminderFacts['streak'], time?: string) =>
    plan({ sessions, streak }, time).filter((n) => n.includes('streak'))
  assert.deepEqual(ends({ days: 6, doneToday: false }), [
    '23 20:30 Your 6-day streak ends tonight | Finish one study session to keep it going. > /today',
  ])
  assert.match(ends({ days: 6, doneToday: true })[0]!, /^24 20:30/)
  assert.deepEqual(ends({ days: 1, doneToday: true }), [])
  // Someone who studies late gets one note, at their own time
  const late = plan({ sessions, streak: { days: 6, doneToday: false } }, '21:00')
  assert.equal(late.filter((n) => n.startsWith('23')).length, 1)
  assert.match(late[0]!, /^23 21:0 Your 6-day streak/)
})

test('never warns about a streak when there is no session that could save it', () => {
  assert.ok(!plan({ streak: { days: 6, doneToday: false } }).join().includes('streak'))
})

test('counts down to exams, even for someone who stopped opening the app', () => {
  const notes = plan({ exams: [{ title: 'BCH 201', day: '2027-01-05' }] })
  assert.deepEqual(
    notes.filter((n) => n.includes('exam')).map((n) => n.split(' | ')[0]),
    [
      '29 19:0 BCH 201 exam in 7 days',
      '2 19:0 BCH 201 exam in 3 days',
      '4 19:0 BCH 201 exam tomorrow',
    ],
  )
  const both = plan({ exams: ['A', 'B', 'B'].map((title) => ({ title, day: '2026-12-26' })) })
  assert.match(both[0]!, /2 exams in 3 days/)
})

test('eases off after a few days away, and never sends more than two a day', () => {
  const sessions = Array.from({ length: 9 }, (_, i) => session(23 + i))
  const notes = plan({ sessions, streak: { days: 3, doneToday: false } })
  assert.equal(notes.filter((n) => n.includes('Time to study')).length, 4)
  assert.equal(notes.filter((n) => n.includes('Pick up')).length, 3)
  const perDay = new Map<string, number>()
  for (const n of notes) perDay.set(n.split(' ')[0]!, (perDay.get(n.split(' ')[0]!) ?? 0) + 1)
  assert.ok(Math.max(...perDay.values()) <= 2)
})

test('skips times that have passed today', () => {
  const notes = plan({ sessions: [session(23)] }, '09:00')
  assert.ok(!notes.some((n) => n.startsWith('23')))
})

test('suggests any topic when there is no plan, but not on a day the app was open', () => {
  const notes = plan({ hasPlan: false })
  assert.match(notes[0]!, /^24 .*Pick any topic/)
})

test('counts a streak as the server does, with work it has not seen yet', () => {
  const now = new Date('2026-12-23T18:00:00Z')
  const days = (...done: string[]) =>
    Array.from({ length: 30 }, (_, i) => {
      const date = new Date(Date.UTC(2026, 11, 23 - 29 + i)).toISOString().slice(0, 10)
      return { date, completedCount: done.includes(date) || done[0] === 'all' ? 1 : 0 }
    })
  const progress = { currentStreak: 2, last30Days: days('2026-12-21', '2026-12-22') }
  assert.deepEqual(streakOf(progress, [], now), { days: 2, doneToday: false })
  assert.deepEqual(streakOf(progress, ['2026-12-23T17:00:00Z'], now), { days: 3, doneToday: true })
  // Saved figures from days ago must not promise a streak that has already ended
  assert.equal(streakOf(progress, [], new Date('2026-12-25T18:00:00Z')).days, 0)
  assert.equal(streakOf({ currentStreak: 80, last30Days: days('all') }, [], now).days, 80)
  assert.deepEqual(streakOf(null, [], now), { days: 0, doneToday: false })
})
