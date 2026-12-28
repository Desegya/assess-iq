// Offline study: downloads, syncing and app sessions against a real API and PostgreSQL.
// Requires the disposable nightklass_exam_test database (migrated). Never run against production.
require('reflect-metadata')
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { NestFactory } = require('@nestjs/core')
const { PrismaClient } = require('../../../packages/db/generated/client')
const { hash } = require('bcryptjs')
if (!process.env.DATABASE_URL || new URL(process.env.DATABASE_URL).pathname !== '/nightklass_exam_test') throw new Error('Use disposable database nightklass_exam_test')
process.env.JWT_SECRET = randomUUID() + randomUUID()
process.env.JWT_REFRESH_SECRET = randomUUID() + randomUUID()
process.env.OPENAI_API_KEY = 'test-only-not-a-real-key'
process.env.R2_ACCESS_KEY_ID = ''
process.env.R2_ENDPOINT = ''
const prisma = new PrismaClient()
const suffix = randomUUID().slice(0, 8), password = randomUUID(), DAY = 86400000
let app, base

async function call(path, token, body, method = body ? 'POST' : 'GET') {
  const r = await fetch(base + path, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) })
  const text = await r.text()
  let parsed; try { parsed = JSON.parse(text) } catch { parsed = text }
  return { status: r.status, body: parsed }
}
async function learner(name, client) {
  const user = await prisma.user.create({ data: { name, email: `${name}-${suffix}@example.test`, passwordHash: await hash(password, 4), role: 'STUDENT', status: 'ACTIVE' } })
  await new Promise(r => setTimeout(r, 120))
  const r = await call('/auth/login', null, { email: user.email, password, ...(client ? { client } : {}) })
  assert.equal(r.status, 200, JSON.stringify(r.body))
  return { ...user, ...r.body, token: r.body.accessToken }
}
// Everything is created ten days ago, so there is a past to have studied in
const long = new Date(Date.now() - 10 * DAY)
async function course(user, title = 'Physics') {
  const c = await prisma.course.create({ data: { title, subject: title, ownerId: user.id } })
  const topic = await prisma.topic.create({ data: { courseId: c.id, name: 'Waves', order: 0 } })
  const content = { introduction: 'Waves carry energy.', sections: [], visuals: [{ kind: 'illustration', storageKey: `lesson-visuals/${topic.id}/a.png`, bytes: 5000 }] }
  await prisma.topicLesson.create({ data: { topicId: topic.id, version: 1, mode: 'AI', content, sourceChunkIds: [], sourceDocumentIds: [], createdById: user.id } })
  const lesson = await prisma.topicLesson.create({ data: { topicId: topic.id, version: 2, mode: 'AI', content, sourceChunkIds: [], sourceDocumentIds: [], createdById: user.id } })
  const question = (tags, extra = {}) => prisma.question.create({ data: { createdById: user.id, topicId: topic.id, courseId: c.id, questionText: 'Carry?', questionType: 'MCQ', options: [{ key: 'A', text: 'Energy' }, { key: 'B', text: 'Matter' }], correctAnswer: 'A', difficulty: 'EASY', status: 'APPROVED', tags, createdAt: long, ...extra } })
  const card = await prisma.flashcard.create({ data: { studentId: user.id, courseId: c.id, topicId: topic.id, front: 'F', back: 'B', createdAt: long } })
  return { ...c, topic, lesson, card, question }
}
const action = (type, extra, daysAgo = 0) => ({ id: randomUUID(), type, occurredAt: new Date(Date.now() - daysAgo * DAY).toISOString(), ...extra })
const sync = (user, actions, sentAt = new Date()) => call('/offline/sync', user.token, { sentAt: sentAt.toISOString(), actions })
const near = (value, time, slack = 60000) => assert.ok(Math.abs(new Date(value) - time) < slack, `${new Date(value).toISOString()} is not near ${new Date(time).toISOString()}`)

before(async () => {
  const { AppModule } = require('../dist/app.module')
  app = await NestFactory.create(AppModule, { logger: false })
  require('../dist/configure-app').configureApp(app)
  await app.listen(0, '127.0.0.1')
  base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`
}, { timeout: 60000 })
after(async () => {
  if (app) await app.close()
  await prisma.$disconnect()
})

test('a review done offline is dated when it happened and counts once, however often it is sent', async () => {
  const user = await learner('review'), c = await course(user)
  const review = action('flashcard.review', { flashcardId: c.card.id, rating: 'good' }, 3)
  // The same batch arrives several times at once, as with a phone retrying on a bad network
  const replies = await Promise.all(Array.from({ length: 5 }, () => sync(user, [review])))
  for (const r of replies) { assert.equal(r.status, 200, JSON.stringify(r.body)); assert.deepEqual(r.body.results, [{ id: review.id, status: 'applied' }]) }
  let card = await prisma.flashcard.findUnique({ where: { id: c.card.id } })
  assert.equal(card.repetitions, 1)
  near(card.lastReviewedAt, Date.now() - 3 * DAY); near(card.dueDate, Date.now() - 2 * DAY)
  // Work from before that review must not overwrite the newer schedule
  const older = await sync(user, [action('flashcard.review', { flashcardId: c.card.id, rating: 'again' }, 5)])
  assert.equal(older.body.results[0].status, 'superseded')
  // Two reviews in one batch apply in order
  await sync(user, [action('flashcard.review', { flashcardId: c.card.id, rating: 'good' }, 2), action('flashcard.review', { flashcardId: c.card.id, rating: 'good' }, 1)])
  card = await prisma.flashcard.findUnique({ where: { id: c.card.id } })
  assert.equal(card.repetitions, 3)
})

test('a wrong phone clock is corrected, and impossible dates fall back to now', async () => {
  const user = await learner('clock'), c = await course(user)
  // The phone thinks it is a year ahead; the review was one day before sending
  const ahead = Date.now() + 365 * DAY
  await sync(user, [{ ...action('flashcard.review', { flashcardId: c.card.id, rating: 'good' }), occurredAt: new Date(ahead - DAY).toISOString() }], new Date(ahead))
  near((await prisma.flashcard.findUnique({ where: { id: c.card.id } })).lastReviewedAt, Date.now() - DAY)
  // Before the card existed, although the clock is right now
  await prisma.flashcard.update({ where: { id: c.card.id }, data: { lastReviewedAt: null } })
  await sync(user, [action('flashcard.review', { flashcardId: c.card.id, rating: 'good' }, 900)])
  near((await prisma.flashcard.findUnique({ where: { id: c.card.id } })).lastReviewedAt, Date.now())
})

test('quizzes are marked by the server, dated correctly and saved once', async () => {
  const user = await learner('quiz'), c = await course(user)
  const [one, two] = [await c.question([]), await c.question([])]
  const quiz = action('quiz.submit', { topicId: c.topic.id, answers: [{ questionId: one.id, selectedAnswer: 'A' }, { questionId: two.id, selectedAnswer: 'B' }] }, 2)
  for (let i = 0; i < 2; i++) assert.deepEqual((await sync(user, [quiz])).body.results, [{ id: quiz.id, status: 'applied', scorePercent: 50 }])
  const attempts = await prisma.selfQuizAttempt.findMany({ where: { studentId: user.id } })
  assert.equal(attempts.length, 1); assert.equal(attempts[0].questionCount, 2); near(attempts[0].createdAt, Date.now() - 2 * DAY)
  const mastery = await prisma.topicMastery.findFirst({ where: { studentId: user.id } })
  assert.equal(mastery.quizAverage, 50); assert.equal(mastery.revisionCount, 1); near(mastery.lastAssessedAt, Date.now() - 2 * DAY)
})

test('a finished session keeps its day, and survives the plan being rebuilt meanwhile', async () => {
  const user = await learner('session'), c = await course(user)
  const plan = await prisma.studyPlan.create({ data: { studentId: user.id, courseId: c.id, examDate: new Date(Date.now() + 60 * DAY) } })
  const session = days => prisma.studySession.create({ data: { studyPlanId: plan.id, studentId: user.id, courseId: c.id, topicId: c.topic.id, scheduledDate: new Date(Date.now() - days * DAY), estimatedMinutes: 30, createdAt: long } })
  const first = await session(3), second = await session(1)
  const done = await sync(user, [action('session.complete', { sessionId: first.id, topicId: c.topic.id, confidenceRating: 4 }, 3)])
  assert.equal(done.body.results[0].status, 'applied')
  near((await prisma.studySession.findUnique({ where: { id: first.id } })).completedAt, Date.now() - 3 * DAY)
  assert.equal((await sync(user, [action('session.complete', { sessionId: first.id }, 1)])).body.results[0].status, 'superseded')
  const replaced = await sync(user, [action('session.complete', { sessionId: 'rebuilt-away', topicId: c.topic.id }, 1)])
  assert.equal(replaced.body.results[0].status, 'applied')
  assert.equal((await prisma.studySession.findUnique({ where: { id: second.id } })).status, 'COMPLETED')
  assert.equal((await sync(user, [action('session.complete', { sessionId: 'gone' })])).body.results[0].status, 'dropped')
})

test('nobody can sync onto, download or list another student’s work', async () => {
  const owner = await learner('victim'), other = await learner('intruder'), c = await course(owner)
  const q = await c.question([`lesson:${c.lesson.id}`])
  const { body } = await sync(other, [
    action('flashcard.review', { flashcardId: c.card.id, rating: 'easy' }),
    action('quiz.submit', { topicId: c.topic.id, answers: [{ questionId: q.id, selectedAnswer: 'A' }] }),
  ])
  assert.deepEqual(body.results.map(r => r.status), ['dropped', 'dropped'])
  assert.equal((await prisma.flashcard.findUnique({ where: { id: c.card.id } })).repetitions, 0)
  assert.equal((await call(`/offline/courses/${c.id}`, other.token, undefined, 'PUT')).status, 404)
  // Action IDs belong to one student: the same ID from someone else is separate work
  const shared = action('flashcard.review', { flashcardId: c.card.id, rating: 'good' })
  await sync(other, [shared])
  assert.equal((await sync(owner, [shared])).body.results[0].status, 'applied')
  assert.equal((await sync(owner, [{ ...shared, id: randomUUID(), rating: 'perfect' }])).status, 400)
  assert.equal((await sync(owner, [action('quiz.submit', { topicId: c.topic.id })])).status, 400)
  assert.equal((await call('/offline/sync', null, { sentAt: new Date().toISOString(), actions: [shared] })).status, 401)
})

test('finishing a topic’s quiz ticks it off today’s plan, and only that topic', async () => {
  const user = await learner('done'), c = await course(user)
  const other = await prisma.topic.create({ data: { courseId: c.id, name: 'Optics', order: 1 } })
  const plan = await prisma.studyPlan.create({ data: { studentId: user.id, courseId: c.id, examDate: new Date(Date.now() + 30 * DAY), status: 'ACTIVE' } })
  const day = (offset) => new Date(`${new Date(Date.now() + offset * DAY).toISOString().slice(0, 10)}T00:00:00Z`)
  const session = (topicId, offset) => prisma.studySession.create({ data: { studyPlanId: plan.id, studentId: user.id, courseId: c.id, topicId, scheduledDate: day(offset), estimatedMinutes: 40 } })
  const [missed, first, second, later, optics] = [await session(c.topic.id, -2), await session(c.topic.id, 0), await session(c.topic.id, 0), await session(c.topic.id, 3), await session(other.id, 0)]
  const [one, two] = [await c.question([]), await c.question([])]
  const status = async (s) => (await prisma.studySession.findUnique({ where: { id: s.id } }))?.status
  const submit = (answers) => call(`/study/topics/${c.topic.id}/quiz/submit?timeZone=UTC`, user.token, { answers })

  const blank = await submit([{ questionId: one.id }, { questionId: two.id }])
  assert.equal(blank.body.sessionDone, false); assert.equal(await status(first), 'NOT_STARTED')

  // A poor score still means the session was studied
  const poor = await submit([{ questionId: one.id, selectedAnswer: 'B' }, { questionId: two.id, selectedAnswer: 'B' }])
  assert.equal(poor.body.sessionDone, true, JSON.stringify(poor.body)); assert.equal(poor.body.isWeak, true)
  assert.deepEqual([await status(first), await status(second)], ['COMPLETED', 'COMPLETED'])
  assert.notEqual(await status(optics), 'COMPLETED'); assert.notEqual(await status(later), 'COMPLETED')
  const today = await call('/study/sessions/today?timeZone=UTC', user.token)
  assert.ok(today.body.filter(s => s.topicId === c.topic.id).every(s => s.status === 'COMPLETED'), JSON.stringify(today.body))
  assert.ok(missed)
})

test('a missed topic leads the next study day, Today says so, and the course order is respected', async () => {
  const user = await learner('missed'), c = await course(user)
  await prisma.course.update({ where: { id: c.id }, data: { createdAt: long } })
  const names = ['Optics', 'Lenses', 'Telescopes']
  const [optics, lenses, scopes] = await Promise.all(names.map((name, i) => prisma.topic.create({ data: { courseId: c.id, name, order: i + 1, estimatedMinutes: 45 } })))
  // Best learned as Optics, Waves, Lenses, Telescopes
  const step = (id, needs) => ({ id, needs, effort: 2 })
  await prisma.course.update({ where: { id: c.id }, data: { studyOrder: { key: 'test', topics: [step(optics.id, []), step(c.topic.id, [optics.id]), step(lenses.id, [c.topic.id]), step(scopes.id, [lenses.id])] } } })
  const settings = { courses: [{ courseId: c.id }], schedulingStyle: 'DAILY', weeklyHours: 7, dailyMinutes: 60, maxCoursesPerDay: 1, weeks: 4, studyDays: [0, 1, 2, 3, 4, 5, 6], timeZone: 'UTC', autoAdjust: true }
  const applied = await call('/study/timetables/apply', user.token, settings)
  assert.ok(applied.status < 300, JSON.stringify(applied.body))
  const today = () => call('/study/sessions/today?timeZone=UTC', user.token)
  const moved = async () => (await call('/study/sessions/moved?timeZone=UTC', user.token)).body
  assert.equal((await today()).body[0].topic.name, 'Optics')
  assert.deepEqual(await moved(), [])

  // A day passes with nothing studied
  const plan = await prisma.studyPlan.findFirst({ where: { studentId: user.id, status: 'ACTIVE' } })
  const yesterday = new Date(Date.now() - DAY).toISOString().slice(0, 10)
  const passDay = async () => {
    for (const s of await prisma.studySession.findMany({ where: { studyPlanId: plan.id }, orderBy: { scheduledDate: 'asc' } }))
      await prisma.studySession.update({ where: { id: s.id }, data: { scheduledDate: new Date(+s.scheduledDate - DAY) } })
    const { schedulingPreferences } = await prisma.studyPlan.findUnique({ where: { id: plan.id } })
    await prisma.studyPlan.update({ where: { id: plan.id }, data: { startDate: new Date(yesterday), schedulingPreferences: { ...schedulingPreferences, anchorStart: yesterday, lastAutoAdjustedDay: yesterday } } })
  }
  await passDay()
  const next = (await today()).body
  assert.equal(next[0].topic.name, 'Optics', 'the missed topic comes back today, before what builds on it')
  const told = await moved()
  assert.equal(told[0].topic.name, 'Optics'); assert.equal(told[0].from.slice(0, 10), yesterday)
  assert.equal(told[0].to.slice(0, 10), new Date().toISOString().slice(0, 10))
  assert.deepEqual((await call('/study/sessions/overdue?timeZone=UTC', user.token)).body, [])
  // Opening Today again changes nothing
  assert.deepEqual((await today()).body.map(s => s.id), next.map(s => s.id))

  // Once studied there is nothing left to say, and its first review is booked
  const learn = next.filter(s => s.topic.name === 'Optics')
  for (const s of learn) assert.ok((await call(`/study/sessions/${s.id}/complete`, user.token, { confidenceRating: 4 })).status < 300)
  assert.ok(!(await moved()).some(m => m.topic.name === 'Optics'))
  const review = await prisma.studySession.findFirst({ where: { studyPlanId: plan.id, topicId: optics.id, kind: 'REVIEW', status: 'NOT_STARTED' }, orderBy: { scheduledDate: 'asc' } })
  assert.ok(review, 'a finished topic keeps its spaced review after a rebuild')

  // With work already done today, a new miss waits for tomorrow instead of changing today
  const before = (await today()).body.map(s => s.id)
  await call(`/study/plans/${plan.id}/adapt`, user.token, {})
  assert.deepEqual((await today()).body.map(s => s.id), before)

  // Nobody else can see or arrange it, and an AI failure leaves the plan standing
  const other = await learner('nosy')
  assert.deepEqual((await call('/study/sessions/moved?timeZone=UTC', other.token)).body, [])
  assert.deepEqual((await call('/study/topic-order', other.token, { courseIds: [c.id] })).body, { arranged: 0 })
  assert.deepEqual((await prisma.course.findUnique({ where: { id: c.id } })).studyOrder.key, 'test')
})

test('a download has the newest lesson, only its own quiz, and nothing secret', async () => {
  const user = await learner('download'), c = await course(user)
  const mine = await c.question(['nightklass-self-quiz', `lesson:${c.lesson.id}`])
  await c.question(['nightklass-self-quiz', 'lesson:older-version'])
  await c.question(['exam-bank'])
  await c.question([`lesson:${c.lesson.id}`], { questionType: 'THEORY' })
  assert.equal((await call(`/offline/courses/${c.id}`, user.token)).status, 404)
  const { status, body } = await call(`/offline/courses/${c.id}`, user.token, undefined, 'PUT')
  assert.equal(status, 200, JSON.stringify(body))
  assert.equal(body.lessons.length, 1)
  assert.equal(body.lessons[0].id, c.lesson.id); assert.equal(body.lessons[0].version, 2); assert.equal(body.lessons[0].pictures, 1)
  assert.ok(body.approxBytes > 5000 && body.approxBytes < 6000)
  assert.deepEqual(body.quizzes.map(q => q.questions.map(x => x.id)), [[mine.id]])
  assert.equal(body.quizzes[0].questions[0].correctAnswer, 'A')
  assert.equal(body.flashcards.length, 1)
  assert.ok(!JSON.stringify(body).includes('storageKey') && !JSON.stringify(body).includes(user.id))
  assert.equal((await call(`/offline/courses/${c.id}`, user.token)).status, 200)
})

test('the plan limit holds against simultaneous taps, frees up on removal, and Premium lifts it', async () => {
  const user = await learner('limit'), courses = [await course(user, 'One'), await course(user, 'Two')]
  const save = c => call(`/offline/courses/${c.id}`, user.token, undefined, 'PUT')
  const results = await Promise.all(courses.map(save))
  assert.deepEqual(results.map(r => r.status).sort(), [200, 403])
  assert.equal(results.find(r => r.status === 403).body.code ?? results.find(r => r.status === 403).body.message?.code ?? 'FEATURE_LIMIT', 'FEATURE_LIMIT')
  const kept = courses[results.findIndex(r => r.status === 200)], blocked = courses.find(c => c !== kept)
  assert.equal((await save(kept)).status, 200)
  assert.equal((await call('/billing/access', user.token)).body.used.offlineCourses, 1)
  await call(`/offline/courses/${kept.id}`, user.token, undefined, 'DELETE')
  assert.equal((await save(blocked)).status, 200)
  // A pass bought before this limit existed has no entry for it, and must not break
  const pass = await prisma.premiumPass.create({ data: { userId: user.id, source: 'ADMIN', startsAt: long, endsAt: new Date(Date.now() + DAY), benefits: { courses: null, subjects: null, documents: null, documentsPerCourse: null, storageBytes: null, uploadBytes: 1000, lessons: null, quizzes: null, flashcards: null, chat: null, studyPlans: null, mocks: null, visuals: null, voiceChars: null } } })
  assert.equal((await save(kept)).status, 200)
  assert.equal((await call('/offline/courses', user.token)).body.limit, null)
  // When Premium ends, both stay readable
  await prisma.premiumPass.delete({ where: { id: pass.id } })
  const list = (await call('/offline/courses', user.token)).body
  assert.equal(list.limit, 1); assert.equal(list.courses.length, 2)
  for (const c of courses) assert.equal((await call(`/offline/courses/${c.id}`, user.token)).status, 200)
})

test('app sessions last longer, and a login renewal whose reply was lost can be retried', async () => {
  const user = await learner('app', 'app')
  near((await prisma.refreshToken.findFirst({ where: { userId: user.id } })).expiresAt, Date.now() + 90 * DAY)
  const requestId = randomUUID()
  const lost = await call('/auth/refresh', null, { refreshToken: user.refreshToken, requestId })
  assert.equal(lost.status, 200)
  // Ten minutes offline: far past the grace period for tabs refreshing together
  const age = () => prisma.refreshToken.updateMany({ where: { userId: user.id, rotatedAt: { not: null } }, data: { rotatedAt: new Date(Date.now() - 600000) } })
  await age()
  const retry = await call('/auth/refresh', null, { refreshToken: user.refreshToken, requestId })
  assert.equal(retry.status, 200, JSON.stringify(retry.body))
  const live = await prisma.refreshToken.findMany({ where: { userId: user.id, isRevoked: false } })
  for (const t of live) { assert.equal(t.client, 'app'); near(t.expiresAt, Date.now() + 90 * DAY) }
  // The same old token without that ID is still treated as stolen
  assert.equal((await call('/auth/refresh', null, { refreshToken: user.refreshToken, requestId: randomUUID() })).status, 401)
  assert.equal((await call('/auth/refresh', null, { refreshToken: retry.body.refreshToken })).status, 401)
  const web = await learner('web')
  near((await prisma.refreshToken.findFirst({ where: { userId: web.id } })).expiresAt, Date.now() + 7 * DAY)
})

test('a retried renewal cannot revive a logged-out session', async () => {
  const user = await learner('logout', 'app'), requestId = randomUUID()
  const next = await call('/auth/refresh', null, { refreshToken: user.refreshToken, requestId })
  await call('/auth/logout', user.token, { refreshToken: next.body.refreshToken })
  assert.equal((await call('/auth/refresh', null, { refreshToken: user.refreshToken, requestId })).status, 401)
})

test('app configuration is public, and deleting the account clears offline records', async () => {
  assert.deepEqual((await call('/app/config')).body, { minimumBuild: { android: 0, ios: 0 } })
  const user = await learner('delete'), c = await course(user)
  await call(`/offline/courses/${c.id}`, user.token, undefined, 'PUT')
  await sync(user, [action('flashcard.review', { flashcardId: c.card.id, rating: 'good' })])
  const r = await call('/users/me', user.token, { password, confirmation: 'DELETE MY ACCOUNT' }, 'DELETE')
  assert.equal(r.status, 200, JSON.stringify(r.body))
  assert.equal(await prisma.studyAction.count({ where: { userId: user.id } }), 0)
  assert.equal(await prisma.offlineCourse.count({ where: { userId: user.id } }), 0)
})
