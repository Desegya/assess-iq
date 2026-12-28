import { describe, expect, it } from 'vitest'
import { BUILT_IN, SITUATIONS, unknownBlanks, type Situation } from './wordings'
import { chooseReminder, chooseTip, daysBetweenReminders, kindsDue, lagosClock, situationsFor, streakBefore, summarise, type StudyFacts } from './study-emails.rules'

const facts: StudyFacts = {
  hasCourse: true, next: { topic: 'Enzymes', course: 'Biochemistry' }, exam: { course: 'Biochemistry', days: 12 },
  streak: 4, daysAway: 1, topicsDone: 6, dueCards: 8, weak: { topic: 'Osmosis', score: 40 },
}

describe('study email wording', () => {
  it('uses only blanks the situation can fill, and every id is unique', () => {
    const ids = new Set<string>()
    for (const [situation, wordings] of Object.entries(BUILT_IN))
      for (const w of wordings) {
        expect(unknownBlanks(situation as Situation, w.heading + w.body)).toEqual([])
        expect(ids.has(w.id)).toBe(false)
        ids.add(w.id)
      }
    expect(unknownBlanks('cards', 'Hi {name}, {cards}')).toEqual(['name'])
    expect(Object.keys(SITUATIONS)).toEqual(Object.keys(BUILT_IN))
  })

  it('does not repeat a wording until the others are used, nor a situation twice running', () => {
    const used: string[] = []
    for (let i = 0; i < 30; i++) used.unshift(chooseReminder(facts, used)!.key)
    for (let i = 1; i < used.length; i++) expect(used[i]!.split(':')[0]).not.toBe(used[i - 1]!.split(':')[0])
    const exams = used.filter((k) => k.startsWith('exam:')).slice(0, 4)
    expect(new Set(exams).size).toBe(4)
  })

  it('never leaves a blank showing', () => {
    const used: string[] = []
    for (let i = 0; i < 40; i++) {
      const r = chooseReminder({ ...facts, daysAway: i % 2 ? 9 : 1 }, used)!
      expect(r.heading + r.body).not.toMatch(/[{}]|undefined/)
      used.unshift(r.key)
    }
  })

  it('says only what is true', () => {
    expect(situationsFor({ hasCourse: true, streak: 0, daysAway: 2, topicsDone: 0, dueCards: 0 })).toEqual([])
    expect(chooseReminder({ hasCourse: true, streak: 5, daysAway: 1, topicsDone: 3, dueCards: 2 }, [])).toBeNull()
    expect(situationsFor({ ...facts, exam: { course: 'Law', days: 3 } }).map((s) => s.situation)).not.toContain('exam')
    expect(situationsFor({ ...facts, exam: { course: 'Biochemistry', days: 1 } })[0]!.facts.days).toBe('1 day')
  })

  it('sends each tip once, a fitting one first, then stops', () => {
    const sent: string[] = []
    expect(chooseTip({ ...facts, weak: undefined, dueCards: 0 }, [])!.fits).toBe('exam')
    for (let tip = chooseTip(facts, sent); tip; tip = chooseTip(facts, sent)) sent.push(`tip:${tip.id}`)
    expect(new Set(sent).size).toBe(BUILT_IN.tip.length)
  })
})

describe('study email timing', () => {
  it('works on Lagos time', () => {
    expect(lagosClock(new Date('2026-12-28T23:30:00Z'))).toMatchObject({ day: '2026-12-29', hour: 0 })
    expect(lagosClock(new Date('2026-12-28T12:00:00Z')).startsAt.toISOString()).toBe('2026-12-27T23:00:00.000Z')
    expect(kindsDue(new Date('2026-12-28T16:00:00Z'), 17)).toEqual(['REMINDER'])
    expect(kindsDue(new Date('2026-12-28T15:59:00Z'), 17)).toEqual([])
    expect(kindsDue(new Date('2026-12-28T19:00:00Z'), 17)).toEqual([])
    expect(kindsDue(new Date('2026-12-27T14:00:00Z'), 17)).toEqual(['WEEKLY'])
    expect(kindsDue(new Date('2026-12-30T11:00:00Z'), 17)).toEqual(['TIP'])
    expect(kindsDue(new Date('2027-01-01T09:00:00Z'), 17)).toEqual(['MONTHLY'])
  })

  it('slows down, then stops, when reminders are ignored', () => {
    expect([0, 2, 3, 5, 7, 8, 50].map(daysBetweenReminders)).toEqual([1, 1, 3, 7, 7, null, null])
  })

  it('counts a streak up to yesterday', () => {
    expect(streakBefore('2027-01-02', new Set(['2027-01-01', '2026-12-31', '2026-12-29']))).toBe(2)
  })
})

describe('summaries', () => {
  const none = { topics: 0, minutes: 0, quizzes: [], days: 0 }
  it('sends nothing for an empty week', () => expect(summarise('WEEKLY', none, none, new Map())).toBeNull())
  it('reports real change and never points out a drop', () => {
    const at = new Date()
    const s = summarise('WEEKLY', { topics: 6, minutes: 200, days: 4, quizzes: [{ topic: 'Heat', score: 80, at }, { topic: 'Osmosis', score: 40, at }] }, { ...none, topics: 4 }, new Map([['Heat', 45]]))!
    expect(s.heading).toBe('Your week: 6 topics done')
    expect(s.paragraphs).toEqual(['That’s 2 topics more than the week before. Well done.', 'Heat went from 45% to 80%. That’s your work paying off.'])
    expect(s.stats.map((x) => x.value)).toEqual(['6', '3h 20m', '60%'])
    expect(s.items[0]!.title).toContain('Osmosis')
    const fewer = summarise('MONTHLY', { topics: 1, minutes: 20, days: 1, quizzes: [] }, { ...none, topics: 9 }, new Map(), 'December')!
    expect(fewer.heading).toBe('Your December: 1 topic done')
    expect(fewer.paragraphs).toEqual(['You made time to study in December, and it shows.'])
  })
})
