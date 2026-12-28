import { dayKey, streakOf, type ReminderFacts } from './reminder-plan.ts'
import { plain } from './text.ts'
import type {
  Course,
  CourseContents,
  Difficulty,
  ExamDates,
  ExamGoal,
  Flashcard,
  LessonResponse,
  PlannedSession,
  Progress,
  Speech,
  QuizResult,
  StudySession,
  Timetable,
} from './types'

/** Named text files belonging to one student. Writing replaces the whole file or nothing. */
export interface Disk {
  read(name: string): string | null
  write(name: string, text: string): void
  remove(name: string): void
}
export type Rating = 'again' | 'hard' | 'good' | 'easy'
export type Work =
  | { type: 'flashcard.review'; flashcardId: string; rating: Rating }
  | { type: 'session.complete'; sessionId: string; topicId?: string; confidenceRating?: number }
  | {
      type: 'quiz.submit'
      topicId: string
      answers: { questionId: string; selectedAnswer?: string }[]
    }
export type Action = Work & { id: string; occurredAt: string }
export interface SyncResult {
  id: string
  status: 'applied' | 'superseded' | 'dropped' | 'failed'
}
/** A lesson as kept on the phone, with the words read-aloud says. */
export type SavedLesson = LessonResponse & { speech?: Speech }
export interface Pack {
  data: CourseContents
  /** Topic to the lesson version on this phone, which can be older than the server's. */
  lessons: Record<string, string>
  /** False until every lesson has arrived. */
  ready: boolean
  bytes: number
  refreshedAt: string
}
type Card = CourseContents['flashcards'][number]
type Quiz = CourseContents['quizzes'][number]['questions']

const QUALITY: Record<Rating, number> = { again: 2, hard: 3, good: 4, easy: 5 }
/** The same schedule the server uses, so a card comes back on the day it would online. */
export function schedule<
  T extends Pick<
    Card,
    'repetitions' | 'easeFactor' | 'intervalDays' | 'dueDate' | 'lastReviewedAt'
  >,
>(card: T, rating: Rating, at: Date): T {
  const quality = QUALITY[rating]
  let { repetitions, intervalDays } = card
  if (quality < 3) {
    repetitions = 0
    intervalDays = 1
  } else {
    intervalDays =
      repetitions === 0 ? 1 : repetitions === 1 ? 6 : Math.round(intervalDays * card.easeFactor)
    repetitions += 1
  }
  const easeFactor = Math.max(
    1.3,
    card.easeFactor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)),
  )
  const due = new Date(at)
  due.setUTCDate(due.getUTCDate() + intervalDays)
  return {
    ...card,
    repetitions,
    intervalDays,
    easeFactor,
    dueDate: due.toISOString(),
    lastReviewedAt: at.toISOString(),
  }
}

const STEPS: Difficulty[] = ['EASY', 'MEDIUM', 'HARD']
/** A preview: the server marks the answers again when they arrive. */
export function markQuiz(questions: Quiz, answers: Record<string, string>): QuizResult {
  const results = questions.map((q) => {
    const isCorrect = answers[q.id] === q.correctAnswer
    return {
      questionId: q.id,
      isCorrect,
      score: isCorrect ? 1 : 0,
      maxScore: 1,
      correctAnswer: q.correctAnswer,
      explanation: q.explanation,
    }
  })
  const right = results.filter((r) => r.isCorrect).length
  const scorePercent = Math.round((right / results.length) * 100)
  const step = Math.max(0, STEPS.indexOf(questions[0]!.difficulty))
  return {
    attemptId: null,
    scorePercent,
    gradingFailed: false,
    mistakes: results.length - right,
    isWeak: scorePercent < 60,
    recommendedDifficulty:
      STEPS[
        scorePercent >= 80
          ? Math.min(2, step + 1)
          : scorePercent < 50
            ? Math.max(0, step - 1)
            : step
      ]!,
    planMessage: null,
    results,
  }
}

const LESSON = /^\/learning\/topics\/([^/]+)\/lesson$/
const COURSE = /^\/courses\/([^/]+)$/
const SPEECH = /^\/learning\/lessons\/([^/]+)\/speech$/
const TODAY = '/study/sessions/today'
/** IDs of cards that were due when the server was last asked. */
const DUE = 'due.json'
export const planPath = (courseId: string) =>
  `/study/plans/current?courseId=${encodeURIComponent(courseId)}`
interface KeptDay {
  day: string
  sessions: StudySession[]
}
const PLAN = /^\/study\/plans\/current$/
/** Answers worth showing from last time when there is no internet. */
const KEPT = [
  /^\/users\/me\/profile$/,
  /^\/courses$/,
  COURSE,
  /^\/study\/progress$/,
  /^\/study\/topics\/weak$/,
  /^\/study\/courses\/[^/]+\/readiness$/,
  /^\/study\/courses\/[^/]+\/questions$/,
  /^\/gpa$/,
  /^\/study\/timetables\/current$/,
  PLAN,
  /^\/exam-preparation\/(access|goals)$/,
  /^\/exam-preparation\/goals\/[^/]+\/(calendar|subjects\/[^/]+\/coverage)$/,
]
const fileFor = (path: string) => `last-${encodeURIComponent(path)}.json`

/** One student's saved courses, last answers and unsent work. Knows nothing about the network. */
export class Offline {
  packs: Record<string, Pack> = {}
  queue: Action[] = []
  private readonly disk: Disk
  private readonly newId: () => string
  private readonly now: () => Date

  constructor(disk: Disk, newId: () => string, now: () => Date = () => new Date()) {
    this.disk = disk
    this.newId = newId
    this.now = now
    this.queue = this.load<Action[]>('queue.json') ?? []
    for (const id of this.load<string[]>('courses.json') ?? []) {
      const pack = this.load<Pack>(`course-${id}.json`)
      if (pack) this.packs[id] = pack
    }
  }

  private load<T>(name: string): T | null {
    const text = this.disk.read(name)
    if (!text) return null
    try {
      return JSON.parse(text) as T
    } catch {
      return null
    }
  }

  // ─── Saved courses ──────────────────────────────────────────────────────

  /** Saves everything but the lessons, keeping lessons that are already here. */
  put(data: CourseContents) {
    const id = data.course.id
    const old = this.packs[id]
    const topics = new Set(data.topics.map((t) => t.id))
    const lessons: Pack['lessons'] = {}
    for (const [topicId, lessonId] of Object.entries(old?.lessons ?? {}))
      if (topics.has(topicId)) lessons[topicId] = lessonId
      else this.disk.remove(`lesson-${topicId}.json`)
    this.packs[id] = {
      data,
      lessons,
      ready: old?.ready ?? false,
      bytes: old?.bytes ?? 0,
      refreshedAt: this.now().toISOString(),
    }
    // Work the server has not seen yet still counts here
    for (const action of this.queue) this.reflect(action)
    this.savePack(id)
    this.disk.write('courses.json', JSON.stringify(Object.keys(this.packs)))
  }

  /** Lessons the server has that this phone lacks, new versions included. */
  missing(courseId: string) {
    const pack = this.packs[courseId]
    return pack ? pack.data.lessons.filter((l) => pack.lessons[l.topicId] !== l.id) : []
  }

  putLesson(courseId: string, reply: SavedLesson) {
    const pack = this.packs[courseId]
    if (!pack || !reply.lesson) return
    const name = `lesson-${reply.topic.id}.json`
    const text = JSON.stringify(reply)
    pack.bytes +=
      text.length - (pack.lessons[reply.topic.id] ? (this.disk.read(name)?.length ?? 0) : 0)
    this.disk.write(name, text)
    pack.lessons[reply.topic.id] = reply.lesson.id
    this.savePack(courseId)
  }

  finish(courseId: string) {
    const pack = this.packs[courseId]
    if (!pack) return
    pack.ready = true
    this.savePack(courseId)
  }

  drop(courseId: string) {
    const pack = this.packs[courseId]
    if (!pack) return
    delete this.packs[courseId]
    this.disk.write('courses.json', JSON.stringify(Object.keys(this.packs)))
    for (const topicId of Object.keys(pack.lessons)) this.disk.remove(`lesson-${topicId}.json`)
    this.disk.remove(`course-${courseId}.json`)
  }

  private savePack(id: string) {
    this.disk.write(`course-${id}.json`, JSON.stringify(this.packs[id]))
  }

  /** Questions written from the exact lesson on this phone, or null. */
  quiz(topicId: string): Quiz | null {
    for (const pack of Object.values(this.packs)) {
      const found = pack.data.quizzes.find(
        (q) => q.topicId === topicId && q.lessonId === pack.lessons[topicId],
      )
      if (found?.questions.length) return found.questions
    }
    return null
  }

  /** The topic whose saved lesson this is, if it is on this phone. */
  topicOf(lessonId: string) {
    for (const pack of Object.values(this.packs))
      for (const [topicId, id] of Object.entries(pack.lessons)) if (id === lessonId) return topicId
    return undefined
  }

  /** Small things this phone remembers for the student, such as where they stopped listening. */
  note(name: string, value: unknown) {
    this.disk.write(`note-${name}.json`, JSON.stringify(value))
  }
  noted<T>(name: string) {
    return this.load<T>(`note-${name}.json`)
  }

  /** What reminders need to know, from saved courses and the last answers for the others. */
  reminderFacts(): ReminderFacts {
    const now = this.now()
    const packs = Object.values(this.packs)
    const saved = <T>(path: string) => (this.answer(path) ?? null) as T | null
    const courses = saved<Course[]>('/courses') ?? []
    const names = new Map([...courses, ...packs.map((p) => p.data.course)].map((c) => [c.id, c]))

    // Each course from one place only, since an old copy may list sessions that were moved since
    const all: { id: string; day: string; topic: string | null; status: string; at?: string }[] = []
    for (const { data } of packs)
      for (const s of data.sessions)
        all.push({
          id: s.id,
          day: s.scheduledDate.slice(0, 10),
          topic: this.topic(data, s.topicId)?.name ?? null,
          status: s.status,
          at: s.completedAt ?? undefined,
        })
    const planned = new Set(packs.map((p) => p.data.course.id))
    for (const { id } of saved<Timetable>('/study/timetables/current')?.courses ?? []) {
      if (planned.has(id)) continue
      const plan = saved<{ sessions: PlannedSession[] }>(planPath(id))
      if (!plan) continue
      planned.add(id)
      for (const s of plan.sessions)
        all.push({
          id: s.id,
          day: s.scheduledDate.slice(0, 10),
          topic: s.topic?.name ?? null,
          status: s.status,
        })
    }
    const today = this.load<KeptDay>('today.json')
    if (today?.day === dayKey(now))
      for (const s of this.overlay(TODAY, today.sessions))
        if (!planned.has(s.course.id) || s.status === 'COMPLETED')
          all.push({
            id: s.id,
            day: today.day,
            topic: s.topic?.name ?? null,
            status: s.status,
          })
    const done = new Set(all.filter((s) => s.status === 'COMPLETED').map((s) => s.id))
    const open = new Map(
      all
        .filter((s) => !done.has(s.id) && ['NOT_STARTED', 'IN_PROGRESS'].includes(s.status))
        .map((s) => [s.id, { day: s.day, topic: s.topic && plain(s.topic) }]),
    )

    const cards = new Map((this.load<string[]>(DUE) ?? []).map((id) => [id, now.toISOString()]))
    for (const { data } of packs) for (const c of data.flashcards) cards.set(c.id, c.dueDate)

    const exams = [...names.values()].flatMap((c) =>
      c.targetExamDate
        ? [{ title: c.courseCode ?? c.title, day: c.targetExamDate.slice(0, 10) }]
        : [],
    )
    for (const goal of saved<ExamGoal[]>('/exam-preparation/goals') ?? []) {
      const dates = saved<ExamDates>(`/exam-preparation/goals/${goal.id}/calendar`)
      for (const paper of dates?.papers ?? [])
        exams.push({ title: `${goal.exam} ${paper.subject}`, day: paper.date.slice(0, 10) })
      if (dates?.calendar && !dates.papers.length)
        exams.push({ title: goal.exam, day: dates.calendar.startDate.slice(0, 10) })
    }

    return {
      sessions: [...open.values()],
      hasPlan: all.length > 0,
      cards: [...cards.values()],
      streak: streakOf(
        saved<Progress>('/study/progress'),
        [
          ...this.queue.flatMap((a) => (a.type === 'session.complete' ? [a.occurredAt] : [])),
          ...all.flatMap((s) => (s.at && s.status === 'COMPLETED' ? [s.at] : [])),
        ],
        now,
      ),
      exams,
    }
  }

  // ─── Work waiting to be sent ────────────────────────────────────────────

  add(work: Work) {
    const action: Action = { ...work, id: this.newId(), occurredAt: this.now().toISOString() }
    this.queue = [...this.queue, action]
    // Saved before anything else changes, so closing the app cannot lose it
    this.disk.write('queue.json', JSON.stringify(this.queue))
    const id = this.reflect(action)
    if (id) this.savePack(id)
    if (work.type === 'flashcard.review') {
      const due = this.load<string[]>(DUE) ?? []
      if (due.includes(work.flashcardId))
        this.disk.write(DUE, JSON.stringify(due.filter((c) => c !== work.flashcardId)))
    }
    return action
  }

  /** Shows finished work in the saved course at once. Returns the course it touched. */
  private reflect(action: Action) {
    if (action.type === 'quiz.submit') return null
    for (const [id, { data }] of Object.entries(this.packs)) {
      if (action.type === 'flashcard.review') {
        const i = data.flashcards.findIndex((c) => c.id === action.flashcardId)
        if (i < 0) continue
        const at = new Date(action.occurredAt)
        const last = data.flashcards[i]!.lastReviewedAt
        if (!last || new Date(last) < at)
          data.flashcards[i] = schedule(data.flashcards[i]!, action.rating, at)
        return id
      }
      const session = data.sessions.find((s) => s.id === action.sessionId)
      if (!session) continue
      session.status = 'COMPLETED'
      session.completedAt = action.occurredAt
      return id
    }
    return null
  }

  /** Forgets work the server has dealt with. Failed work, and anything after it, stays in order. */
  settle(results: SyncResult[]) {
    const settled = new Set(results.filter((r) => r.status !== 'failed').map((r) => r.id))
    this.queue = this.queue.filter((a) => !settled.has(a.id))
    this.disk.write('queue.json', JSON.stringify(this.queue))
  }

  // ─── Answers without internet ───────────────────────────────────────────

  remember(path: string, value: unknown) {
    if (path.split('?')[0] === TODAY) {
      const kept: KeptDay = { day: dayKey(this.now()), sessions: value as StudySession[] }
      return this.disk.write('today.json', JSON.stringify(kept))
    }
    if (path === '/study/flashcards/due')
      return this.disk.write(DUE, JSON.stringify((value as Flashcard[]).map((c) => c.id)))
    if (!KEPT.some((kept) => kept.test(path.split('?')[0]!))) return
    const text = JSON.stringify(value ?? null)
    if (this.disk.read(fileFor(path)) !== text) this.disk.write(fileFor(path), text)
  }

  /** Cheap check, without reading a whole lesson. */
  has(path: string) {
    const lesson = LESSON.exec(path.split('?')[0]!)
    if (lesson) return Object.values(this.packs).some((p) => p.lessons[lesson[1]!])
    return this.answer(path) !== undefined
  }

  /** The reply this phone can give by itself, in the server's shape, or undefined. */
  answer(path: string): unknown {
    const route = path.split('?')[0]!
    const packs = Object.values(this.packs)
    const lesson = LESSON.exec(route)
    if (lesson) return this.lesson(lesson[1]!)
    if (route === '/study/flashcards/due' && packs.length) return this.dueCards()
    const speech = SPEECH.exec(route)
    if (speech) {
      const topicId = this.topicOf(speech[1]!)
      return topicId && (this.load<SavedLesson>(`lesson-${topicId}.json`)?.speech ?? undefined)
    }
    if (route === TODAY) return this.today()
    if (route === '/study/sessions/overdue' || route === '/study/sessions/moved') return []

    const course = COURSE.exec(route)
    if (course && this.packs[course[1]!]) {
      const { data } = this.packs[course[1]!]!
      return {
        ...data.course,
        description: null,
        topics: data.topics.map((t) => ({ ...t, source: 'OUTLINE' })),
      }
    }
    const kept = this.load<unknown>(fileFor(path))
    if (kept !== null) return this.overlay(path, kept)
    // An empty answer was kept on purpose: "no plan yet" is worth knowing too
    if (this.disk.read(fileFor(path)) === 'null') return null
    if (route === '/courses' && packs.length)
      return packs.map(({ data }) => ({ ...data.course, description: null }) as Course)
    return undefined
  }

  /** Adds unsent work to an answer, so finished things never come back while they wait. */
  overlay<T>(path: string, value: T): T {
    if (!this.queue.length || (!Array.isArray(value) && !PLAN.test(path.split('?')[0]!)))
      return value
    const route = path.split('?')[0]!
    if (route === '/study/flashcards/due') {
      const reviewed = new Set(
        this.queue.map((a) => (a.type === 'flashcard.review' ? a.flashcardId : '')),
      )
      return (value as Flashcard[]).filter((c) => !reviewed.has(c.id)) as T
    }
    const done = new Set(this.queue.map((a) => (a.type === 'session.complete' ? a.sessionId : '')))
    const mark = <S extends { id: string; status: string }>(list: S[]) =>
      list.map((s) => (done.has(s.id) ? { ...s, status: 'COMPLETED' } : s))
    if (route === TODAY) return mark(value as StudySession[]) as T
    if (route === '/study/sessions/overdue')
      return (value as { id: string }[]).filter((s) => !done.has(s.id)) as T
    if (PLAN.test(route)) {
      const plan = value as { sessions: StudySession[] }
      return { ...plan, sessions: mark(plan.sessions) } as T
    }
    return value
  }

  private lesson(topicId: string): LessonResponse | undefined {
    const pack = Object.values(this.packs).find((p) => p.lessons[topicId])
    if (!pack) return undefined
    const reply = this.load<LessonResponse>(`lesson-${topicId}.json`)
    if (!reply?.lesson) return undefined
    // Diagrams asked for since the download arrive with the small updates
    const known = new Map(reply.lesson.explainers?.map((v) => [JSON.stringify(v), v]))
    for (const e of pack.data.explainers)
      if (e.lessonId === reply.lesson.id) known.set(JSON.stringify(e.visual), e.visual)
    return { ...reply, lesson: { ...reply.lesson, explainers: [...known.values()] } }
  }

  private dueCards(): Flashcard[] {
    const now = this.now()
    return Object.values(this.packs)
      .flatMap(({ data }) =>
        data.flashcards
          .filter((card) => new Date(card.dueDate) <= now)
          .map((card) => ({
            card,
            topic: this.topic(data, card.topicId),
            course: this.course(data),
          })),
      )
      .sort((a, b) => a.card.dueDate.localeCompare(b.card.dueDate))
      .map(({ card, topic, course }) => ({
        id: card.id,
        front: card.front,
        back: card.back,
        topic,
        course,
      }))
  }

  /** Today's unfinished sessions on a topic, which taking its quiz completes. */
  openSessions(topicId: string) {
    return (this.today() ?? []).filter((s) => s.topic?.id === topicId && s.status !== 'COMPLETED')
  }
  private today(): StudySession[] | undefined {
    const today = dayKey(this.now())
    // Today's list from earlier also covers courses that are not saved here
    const kept = this.load<KeptDay>('today.json')
    const earlier = kept?.day === today ? this.overlay(TODAY, kept.sessions) : null
    const packs = Object.values(this.packs)
    if (!earlier && !packs.length) return undefined
    const saved = new Set(packs.map((p) => p.data.course.id))
    return packs
      .flatMap(({ data }) =>
        data.sessions
          .filter(
            (s) =>
              s.scheduledDate.slice(0, 10) === today &&
              ['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED'].includes(s.status),
          )
          .map((s) => ({ ...s, topic: this.topic(data, s.topicId), course: this.course(data) })),
      )
      .concat((earlier ?? []).filter((s) => !saved.has(s.course.id)) as never[])
      .sort((a, b) => (a.startTime ?? '').localeCompare(b.startTime ?? ''))
  }

  private topic(data: CourseContents, id: string | null) {
    const topic = data.topics.find((t) => t.id === id)
    return topic ? { id: topic.id, name: topic.name } : null
  }
  private course(data: CourseContents) {
    return { id: data.course.id, title: data.course.title }
  }
}
