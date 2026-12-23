import assert from 'node:assert/strict'
import test from 'node:test'
import { markQuiz, Offline, schedule, type Disk } from './offline-core.ts'
import type { CourseContents, Flashcard, LessonResponse, StudySession } from './types.ts'

const NOW = new Date(2026, 11, 23, 12)
const contents = (extra: Partial<CourseContents> = {}): CourseContents => ({
  course: { id: 'c1', title: 'Biochemistry', courseCode: 'BCH 201', level: 200, semester: 'FIRST' },
  topics: [{ id: 't1', name: 'Enzymes', description: null, parentTopicId: null, order: 0 }],
  lessons: [{ id: 'l1', topicId: 't1', version: 1, pictures: 0, approxBytes: 10 }],
  approxBytes: 10,
  flashcards: [
    {
      id: 'f1',
      topicId: 't1',
      front: 'Q',
      back: 'A',
      dueDate: '2026-12-20T00:00:00.000Z',
      intervalDays: 6,
      easeFactor: 2.5,
      repetitions: 2,
      lastReviewedAt: null,
    },
  ],
  sessions: [
    {
      id: 's1',
      topicId: 't1',
      scheduledDate: '2026-12-23T00:00:00.000Z',
      startTime: null,
      endTime: null,
      kind: 'LEARN',
      note: null,
      estimatedMinutes: 40,
      status: 'NOT_STARTED',
      completedAt: null,
    },
  ],
  quizzes: [
    {
      topicId: 't1',
      lessonId: 'l1',
      questions: ['q1', 'q2'].map((id) => ({
        id,
        questionText: 'Why?',
        questionType: 'MCQ',
        options: [
          { key: 'A', text: 'x' },
          { key: 'B', text: 'y' },
        ],
        correctAnswer: 'A',
        explanation: null,
        difficulty: 'MEDIUM',
      })),
    },
  ],
  explainers: [],
  generatedAt: NOW.toISOString(),
  ...extra,
})
const lesson = (id = 'l1') =>
  ({
    topic: { id: 't1', name: 'Enzymes', courseId: 'c1' },
    hasMaterial: false,
    lesson: { id },
  }) as LessonResponse

function setup() {
  const files = new Map<string, string>()
  const disk: Disk = {
    read: (n) => files.get(n) ?? null,
    write: (n, t) => void files.set(n, t),
    remove: (n) => void files.delete(n),
  }
  let n = 0
  const open = () =>
    new Offline(
      disk,
      () => `action-${++n}`,
      () => NOW,
    )
  return { files, open }
}
function saved() {
  const s = setup()
  const box = s.open()
  box.put(contents())
  box.putLesson('c1', lesson())
  box.finish('c1')
  return { ...s, box }
}

test('a saved course answers every study screen after the app restarts', () => {
  const box = (({ open }) => open())(saved())
  assert.equal((box.answer('/learning/topics/t1/lesson') as LessonResponse).lesson!.id, 'l1')
  assert.equal((box.answer('/study/flashcards/due') as Flashcard[])[0]!.topic!.name, 'Enzymes')
  assert.equal((box.answer('/study/sessions/today?timeZone=X') as StudySession[])[0]!.id, 's1')
  assert.equal((box.answer('/courses/c1') as { topics: unknown[] }).topics.length, 1)
  assert.equal((box.answer('/courses') as unknown[]).length, 1)
  assert.equal(box.quiz('t1')!.length, 2)
  assert.equal(box.packs.c1!.ready, true)
})

test('finished work shows at once, survives a restart and is sent until settled', () => {
  const { box, open } = saved()
  box.add({ type: 'flashcard.review', flashcardId: 'f1', rating: 'good' })
  box.add({ type: 'session.complete', sessionId: 's1' })
  const again = open()
  assert.deepEqual(again.answer('/study/flashcards/due'), [])
  assert.equal((again.answer('/study/sessions/today') as StudySession[])[0]!.status, 'COMPLETED')
  assert.equal(again.queue.length, 2)
  again.settle([
    { id: again.queue[0]!.id, status: 'applied' },
    { id: again.queue[1]!.id, status: 'failed' },
  ])
  assert.deepEqual(
    open().queue.map((a) => a.type),
    ['session.complete'],
  )
})

test('a refresh from the server does not undo unsent work', () => {
  const { box } = saved()
  box.add({ type: 'flashcard.review', flashcardId: 'f1', rating: 'good' })
  box.add({ type: 'session.complete', sessionId: 's1' })
  box.put(contents())
  assert.deepEqual(box.answer('/study/flashcards/due'), [])
  assert.equal(box.packs.c1!.data.sessions[0]!.status, 'COMPLETED')
  assert.deepEqual(box.overlay('/study/flashcards/due', [{ id: 'f1' }, { id: 'f2' }]), [
    { id: 'f2' },
  ])
})

test('a new lesson version is offered, never swapped in, and its quiz waits for it', () => {
  const { box } = saved()
  box.put(
    contents({
      lessons: [{ id: 'l2', topicId: 't1', version: 2, pictures: 0, approxBytes: 10 }],
      quizzes: [{ ...contents().quizzes[0]!, lessonId: 'l2' }],
    }),
  )
  assert.equal((box.answer('/learning/topics/t1/lesson') as LessonResponse).lesson!.id, 'l1')
  assert.equal(box.quiz('t1'), null)
  assert.deepEqual(
    box.missing('c1').map((l) => l.id),
    ['l2'],
  )
  box.putLesson('c1', lesson('l2'))
  assert.equal(box.quiz('t1')!.length, 2)
  assert.deepEqual(box.missing('c1'), [])
})

test('removing a course leaves nothing of it behind', () => {
  const { box, files } = saved()
  box.drop('c1')
  assert.deepEqual([...files.keys()], ['courses.json'])
  assert.equal(box.answer('/learning/topics/t1/lesson'), undefined)
})

test('last answers are kept only for screens that make sense offline', () => {
  const box = setup().open()
  box.remember('/study/progress', { currentStreak: 3 })
  box.remember('/study/timetables/current', undefined)
  box.remember('/study/topics/t1/quiz/history', {})
  assert.deepEqual(box.answer('/study/progress'), { currentStreak: 3 })
  assert.equal(box.answer('/study/timetables/current'), null)
  assert.equal(box.answer('/study/topics/t1/quiz/history'), undefined)
  assert.equal(box.has('/study/progress'), true)
})

test('cards are scheduled as the server does', () => {
  const at = new Date('2026-12-23T18:00:00Z')
  const card = {
    repetitions: 2,
    intervalDays: 6,
    easeFactor: 2.5,
    dueDate: '',
    lastReviewedAt: null,
  }
  assert.deepEqual(schedule(card, 'good', at), {
    repetitions: 3,
    intervalDays: 15,
    easeFactor: 2.5,
    dueDate: '2027-01-07T18:00:00.000Z',
    lastReviewedAt: at.toISOString(),
  })
  assert.equal(schedule(card, 'again', at).repetitions, 0)
  assert.equal(schedule(card, 'again', at).dueDate, '2026-12-24T18:00:00.000Z')
})

test('a downloaded quiz is marked on the phone', () => {
  const result = markQuiz(contents().quizzes[0]!.questions, { q1: 'A' })
  assert.equal(result.scorePercent, 50)
  assert.equal(result.mistakes, 1)
  assert.equal(result.isWeak, true)
  assert.equal(result.recommendedDifficulty, 'MEDIUM')
})

test('today still lists courses that are not saved, but only on the same day', () => {
  const { box } = saved()
  const other = {
    id: 's9',
    status: 'NOT_STARTED',
    startTime: null,
    course: { id: 'c9', title: 'Maths' },
  }
  box.remember('/study/sessions/today?timeZone=X', [
    other,
    { ...other, id: 's1', course: { id: 'c1' } },
  ])
  const ids = () => (box.answer('/study/sessions/today') as StudySession[]).map((s) => s.id)
  assert.deepEqual(ids(), ['s1', 's9'])
  box.add({ type: 'session.complete', sessionId: 's9' })
  assert.equal((box.answer('/study/sessions/today') as StudySession[])[1]!.status, 'COMPLETED')
  ;(box as any).now = () => new Date(2026, 11, 24, 12)
  assert.deepEqual(ids(), [])
})

test('reminders say what is due that day, and stay quiet when nothing is', () => {
  const { box } = saved()
  const at = (d: number) => new Date(2026, 11, d, 19)
  assert.equal(box.reminder(at(23)), 'You have 1 study session and 1 card to revise today.')
  assert.equal(box.reminder(at(24)), 'You have 1 card to revise today.')
  box.add({ type: 'session.complete', sessionId: 's1' })
  box.add({ type: 'flashcard.review', flashcardId: 'f1', rating: 'good' })
  assert.equal(box.reminder(at(24)), null)
  assert.match(setup().open().reminder(at(23))!, /streak/)
})

test('read-aloud words are saved with the lesson', () => {
  const { box } = saved()
  const speech = { blocks: [{ id: 'intro', title: 'Intro', sentences: ['Hello.'] }] }
  box.putLesson('c1', { ...lesson(), speech } as never)
  assert.deepEqual(box.answer('/learning/lessons/l1/speech'), speech)
  assert.equal(box.answer('/learning/lessons/l9/speech'), undefined)
})
