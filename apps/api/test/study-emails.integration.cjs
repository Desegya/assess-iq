// Study emails against a real API and PostgreSQL, with email delivery and AI stubbed.
// Requires the disposable kwikeval_test database (migrated). Never run against production.
require('reflect-metadata')
const { test, before, after, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { NestFactory } = require('@nestjs/core')
const { PrismaClient } = require('../../../packages/db/generated/client')
if (!process.env.DATABASE_URL || new URL(process.env.DATABASE_URL).pathname !== '/kwikeval_test')
  throw new Error('Use disposable database kwikeval_test')
process.env.JWT_SECRET = randomUUID() + randomUUID()
process.env.JWT_REFRESH_SECRET = randomUUID() + randomUUID()
process.env.OPENAI_API_KEY = 'test-only-not-a-real-key'
process.env.R2_ACCESS_KEY_ID = ''
process.env.R2_ENDPOINT = ''
process.env.NIGHTKLASS_URL = 'https://nightklass.test'
process.env.API_URL = 'https://api.nightklass.test'
delete process.env.RAILWAY_PUBLIC_DOMAIN

const prisma = new PrismaClient()
const suffix = randomUUID().slice(0, 8)
const DAY = 86_400_000
let app, base, emails, settings, owner, delivered = [], onDeliver, drafts
const made = []

async function call(path, token, body, method = body ? 'POST' : 'GET', headers = {}) {
  if (!token) await new Promise((r) => setTimeout(r, 350))
  const res = await fetch(base + path, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json', ...headers },
    ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  })
  const text = await res.text()
  try { return { status: res.status, body: JSON.parse(text) } } catch { return { status: res.status, body: text } }
}
const ok = (r, status = 200) => (assert.equal(r.status, status, JSON.stringify(r.body)), r.body)
const setting = async (key, value) => {
  await prisma.runtimeSetting.upsert({ where: { key }, create: { key, value }, update: { value } })
  settings.cache = null
}
async function learner(tag, extra = {}) {
  const user = await prisma.user.create({
    data: { name: `${tag} Test`, email: `${tag}-${suffix}@mail.test`, passwordHash: 'x', role: 'STUDENT', status: 'ACTIVE', emailVerifiedAt: new Date(), createdAt: new Date('2027-01-01T00:00:00Z'), ...extra },
  })
  made.push(user.id)
  return user
}
/** A course with a plan and a topic waiting on `day`. */
async function plan(user, day, { exam = '2027-12-01', title = `Biology ${user.name}` } = {}) {
  const course = await prisma.course.create({ data: { ownerId: user.id, title, subject: 'Biology' } })
  const topic = await prisma.topic.create({ data: { courseId: course.id, name: 'Osmosis' } })
  const p = await prisma.studyPlan.create({ data: { studentId: user.id, courseId: course.id, examDate: new Date(exam) } })
  const session = await prisma.studySession.create({ data: { studyPlanId: p.id, studentId: user.id, courseId: course.id, topicId: topic.id, scheduledDate: new Date(`${day}T00:00:00Z`), estimatedMinutes: 25 } })
  return { course, topic, session }
}
const to = (user) => delivered.filter((m) => m.to === user.email)
const mine = () => delivered.filter((m) => m.to.includes(suffix))
const lagos = (day, time) => new Date(`${day}T${time}:00+01:00`)
/** As if another server ran it: nothing remembered in memory. */
const run = (now) => { emails.finished.clear(); return emails.run(now) }

before(async () => {
  const { AppModule } = require('../dist/app.module')
  app = await NestFactory.create(AppModule, { logger: false })
  require('../dist/configure-app').configureApp(app)
  const { EmailService } = require('../dist/modules/email/email.service')
  app.get(EmailService).deliver = async (m) => { if (onDeliver) await onDeliver(m); delivered.push(m) }
  app.get(require('../dist/modules/ai/ai.service').AiService).draftEmails = async (brief, count) => drafts(brief, count)
  emails = app.get(require('../dist/modules/study-emails/study-emails.service').StudyEmailsService)
  emails.spacingMs = 0
  settings = app.get(require('../dist/modules/operations/runtime-settings.service').RuntimeSettingsService)
  await prisma.runtimeSetting.deleteMany({ where: { key: { startsWith: 'email.' } } })
  // Other suites leave learners behind; only this suite's may be emailed
  await prisma.user.updateMany({ where: { emailVerifiedAt: { not: null } }, data: { emailVerifiedAt: null } })
  await prisma.emailSend.deleteMany({})
  await prisma.bulletin.deleteMany({})
  await prisma.emailWording.deleteMany({})
  await app.listen(0, '127.0.0.1')
  base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`
  const r = ok(await call('/auth/register-student', null, { name: 'owner Test', email: `owner-${suffix}@mail.test`, password: 'Integration-pass-1!' }), 201)
  owner = { token: r.accessToken, id: r.user.id, email: `owner-${suffix}@mail.test` }
  await prisma.nightklassAdmin.create({ data: { userId: owner.id, role: 'OWNER' } })
}, { timeout: 60000 })
beforeEach(async () => {
  delivered = []; onDeliver = undefined
  // Tests use different future dates, which would otherwise count towards each other's day
  await prisma.emailSend.deleteMany({ where: { userId: { in: made } } })
  await prisma.user.updateMany({ where: { id: { in: made } }, data: { emailVerifiedAt: null } })
  await prisma.runtimeSetting.deleteMany({ where: { key: { startsWith: 'email.' } } })
  settings.cache = null
})
after(async () => {
  await prisma.runtimeSetting.deleteMany({ where: { key: { startsWith: 'email.' } } })
  if (app) await app.close()
  await prisma.$disconnect()
})

test('nothing is sent until the owner turns it on, then once a day at the right hour', async () => {
  const A = await learner('ada')
  await plan(A, '2027-03-02')
  await run(lagos('2027-03-02', '17:05'))
  assert.equal(mine().length, 0)
  await setting('email.reminders', true)
  await run(lagos('2027-03-02', '16:55'))
  assert.equal(mine().length, 0)
  await Promise.all([run(lagos('2027-03-02', '17:05')), emails.automatic('REMINDER', lagos('2027-03-02', '17:05')), emails.automatic('REMINDER', lagos('2027-03-02', '17:06'))])
  await run(lagos('2027-03-02', '18:30'))
  assert.equal(to(A).length, 1)
  const [m] = to(A)
  assert.match(m.text, /Osmosis/)
  assert.match(m.text, /about 25 minutes/)
  assert.match(m.text, /Hi Ada,/)
  assert.match(m.html, /Stop study reminders/)
  assert.match(m.headers['List-Unsubscribe'], /^<https:\/\/api\.nightklass\.test\/api\/v1\/emails\/unsubscribe\?token=[\w-]+&stop=reminders>$/)
  assert.equal(m.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click')
})

test('only learners who should get it', async () => {
  await setting('email.reminders', true)
  const day = '2027-03-03'
  const people = {
    good: await learner('good'),
    unconfirmed: await learner('unconfirmed', { emailVerifiedAt: null }),
    suspended: await learner('suspended', { status: 'SUSPENDED' }),
    lecturer: await learner('lecturer', { role: 'TEACHER' }),
    studied: await learner('studied'),
    free: await learner('nothingdue'),
    fresh: await learner('fresh', { createdAt: lagos(day, '09:00') }),
  }
  for (const [k, u] of Object.entries(people)) if (k !== 'free') await plan(u, day)
  await prisma.course.create({ data: { ownerId: people.free.id, title: 'Empty', subject: 'x' } })
  await prisma.selfQuizAttempt.create({ data: { studentId: people.studied.id, topicId: 'gone', courseId: 'c', difficulty: 'EASY', scorePercent: 90, questionCount: 5, results: [], createdAt: lagos(day, '08:00') } })
  // A KwikEval student: joined a class, never set up NightKlass
  const kwik = await learner('kwik')
  const klass = await prisma.course.create({ data: { ownerId: people.lecturer.id, title: 'Class', subject: 'x' } })
  await prisma.courseEnrollment.create({ data: { courseId: klass.id, studentId: kwik.id } })
  await run(lagos(day, '17:00'))
  assert.deepEqual(mine().map((m) => m.to), [people.good.email])
})

test('reminders slow down and stop when ignored, and start again after studying', async () => {
  await setting('email.reminders', true)
  const A = await learner('ignored')
  const { session } = await plan(A, '2027-04-01')
  const days = []
  const step = async (n) => {
    const day = new Date(Date.parse('2027-04-01') + n * DAY).toISOString().slice(0, 10)
    const before = to(A).length
    await run(lagos(day, '17:10'))
    if (to(A).length > before) days.push(n)
  }
  for (let n = 0; n < 60; n++) await step(n)
  assert.deepEqual(days, [0, 1, 2, 5, 8, 15, 22, 29])
  const subjects = to(A).map((m) => m.subject)
  assert.ok(new Set(subjects).size >= 4, subjects.join(' | '))
  await prisma.studySession.create({ data: { ...session, id: undefined, status: 'COMPLETED', completedAt: lagos('2027-05-31', '09:00') } })
  await step(60)
  await step(61)
  assert.deepEqual(days.slice(-1), [61])
})

test('an exam that is near is named with the right number of days', async () => {
  await setting('email.reminders', true)
  const A = await learner('exam')
  await plan(A, '2027-06-01', { exam: '2027-06-13', title: 'Law 101' })
  await run(lagos('2027-06-01', '17:00'))
  assert.match(to(A)[0].subject + to(A)[0].text, /12 days/)
  assert.match(to(A)[0].text, /Law 101/)
})

test('weekly and monthly summaries use real numbers, and quiet weeks get nothing', async () => {
  await setting('email.weekly', true)
  await setting('email.monthly', true)
  const A = await learner('week')
  const B = await learner('quiet')
  await plan(B, '2027-07-04')
  const { session, topic, course } = await plan(A, '2027-07-01')
  await prisma.studySession.update({ where: { id: session.id }, data: { status: 'COMPLETED', completedAt: lagos('2027-07-02', '10:00'), actualMinutes: 75 } })
  const quiz = (scorePercent, day) => prisma.selfQuizAttempt.create({ data: { studentId: A.id, topicId: topic.id, courseId: course.id, difficulty: 'EASY', scorePercent, questionCount: 5, results: [], createdAt: lagos(day, '11:00') } })
  await quiz(40, '2027-06-10')
  await quiz(80, '2027-07-02')
  await run(lagos('2027-07-04', '15:10')) // a Sunday
  assert.equal(to(B).length, 0)
  assert.equal(to(A)[0].subject, 'Your week: 1 topic done')
  assert.match(to(A)[0].text, /Osmosis went from 40% to 80%/)
  assert.match(to(A)[0].text, /1h 15m/)
  await run(lagos('2027-08-01', '10:10'))
  assert.equal(to(A)[1].subject, 'Your July: 1 topic done')
  // The 1st was a Sunday too: one email a day
  await run(lagos('2027-08-01', '15:10'))
  assert.equal(to(A).length, 2)
})

test('each tip goes out once', async () => {
  await setting('email.tips', true)
  const A = await learner('tips')
  for (let n = 0; n < 20; n++) await run(new Date(lagos('2027-09-01', '12:10').getTime() + n * 7 * DAY))
  const subjects = to(A).map((m) => m.subject)
  assert.equal(subjects.length, 16)
  assert.equal(new Set(subjects).size, 16)
})

test('stopping works from the email with no sign-in, from the mail app, and from the account', async () => {
  await setting('email.reminders', true)
  const A = await learner('stop')
  await plan(A, '2027-10-04')
  await run(lagos('2027-10-04', '17:00'))
  const [m] = to(A)
  const link = m.text.match(/Stop study reminders: (\S+)/)[1]
  assert.match(link, /^https:\/\/nightklass\.test\/emails#token=[\w-]+&stop=reminders$/)
  const token = new URLSearchParams(new URL(link).hash.slice(1)).get('token')
  assert.deepEqual(ok(await call('/emails/by-link', null, { token, reminders: false })), { reminders: false, summaries: true, news: true })
  await run(lagos('2027-10-05', '17:00'))
  assert.equal(to(A).length, 1)
  ok(await call('/emails/by-link', null, { token, reminders: true }))
  // Exactly what Gmail sends
  const oneClick = m.headers['List-Unsubscribe'].slice(1, -1).replace('https://api.nightklass.test/api/v1', '')
  ok(await call(oneClick, null, 'List-Unsubscribe=One-Click', 'POST', { 'Content-Type': 'application/x-www-form-urlencoded' }))
  assert.deepEqual(ok(await call('/emails/by-link', null, { token })), { reminders: false, summaries: true, news: true })
  assert.equal((await call('/emails/by-link', null, { token: 'wrong' })).status, 404)
  assert.equal((await call('/emails/choices')).status, 401)
  assert.deepEqual(ok(await call('/emails/choices', owner.token, { news: false }, 'PATCH')), { reminders: true, summaries: true, news: false })
  assert.deepEqual(ok(await call('/emails/choices', owner.token)), { reminders: true, summaries: true, news: false })
  ok(await call('/emails/choices', owner.token, { news: true }, 'PATCH'))
})

test('the daily limit holds, and a failed send is recorded and not repeated', async () => {
  await setting('email.reminders', true)
  await setting('email.dailyLimit', 2)
  for (const t of ['l1', 'l2', 'l3']) await plan(await learner(t), '2027-11-01')
  await run(lagos('2027-11-01', '17:00'))
  assert.equal(mine().length, 2)
  await setting('email.dailyLimit', 100)
  onDeliver = async () => { throw new Error('provider down') }
  await run(lagos('2027-11-02', '17:00'))
  onDeliver = undefined
  await run(lagos('2027-11-02', '17:30'))
  assert.equal(mine().length, 2)
  assert.equal(await prisma.emailSend.count({ where: { slot: '2027-11-02', status: 'FAILED' } }), 3)
})

const admin = (path, body, method) => call(`/admin/nightklass/emails${path}`, owner.token, body, method)
const settle = async (id, status) => {
  for (let i = 0; i < 100; i++) {
    const b = await prisma.bulletin.findUnique({ where: { id } })
    if (b.status === status) return b
    await new Promise((r) => setTimeout(r, 50))
  }
  assert.fail('bulletin did not reach ' + status)
}

test('a bulletin is drafted, tested on the owner, then sent once to the right people', async () => {
  const A = await learner('b-free'); const B = await learner('b-premium'); const C = await learner('b-off')
  await prisma.premiumPass.create({ data: { userId: B.id, plan: 'MONTH', source: 'ADMIN', startsAt: new Date(Date.now() - DAY), endsAt: new Date(Date.now() + 30 * DAY) } })
  await prisma.user.updateMany({ where: { id: { in: [A.id, B.id, C.id] } }, data: { createdAt: new Date(Date.now() - 60 * DAY) } })
  await prisma.emailPreference.create({ data: { userId: C.id, token: randomUUID(), news: false } })
  drafts = async (brief) => (assert.match(brief, /new semester/), [{ heading: 'Welcome back', body: 'First.\n\nSecond.' }])
  const draft = ok(await admin('/bulletins/draft', { brief: 'Welcome them to the new semester' }))
  const b = ok(await admin('/bulletins', { ...draft, buttonLabel: 'Open', buttonUrl: '/courses', audience: 'FREE' }), 201)
  assert.match(ok(await admin('/bulletins/preview', { ...draft, audience: 'FREE' })).html, /Second\./)
  ok(await admin(`/bulletins/${b.id}/test`, {}))
  assert.deepEqual(delivered.map((m) => m.to), [owner.email])
  delivered = []
  const both = await Promise.all([admin(`/bulletins/${b.id}/send`, {}), admin(`/bulletins/${b.id}/send`, {})])
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409])
  await settle(b.id, 'SENT')
  await run(new Date())
  assert.deepEqual(mine().map((m) => m.to), [A.email])
  assert.match(mine()[0].text, /Open: https:\/\/nightklass\.test\/courses/)
  assert.equal((await admin(`/bulletins/${b.id}`, { ...draft, audience: 'EVERYONE' }, 'PATCH')).status, 409)
  assert.equal((await admin(`/bulletins/${b.id}`, undefined, 'DELETE')).status, 409)
  const o = ok(await admin(''))
  assert.equal(o.bulletins.find((x) => x.id === b.id).sent, 1)
  assert.deepEqual([o.reach.EVERYONE, o.reach.FREE, o.reach.PREMIUM], [2, 1, 1])
})

test('a stopped bulletin stops, and can carry on without repeating anyone', async () => {
  const people = []
  for (const t of ['s1', 's2', 's3']) people.push(await learner(t, { createdAt: new Date(Date.now() - 60 * DAY) }))
  const b = ok(await admin('/bulletins', { heading: 'Hello all', body: 'A longer message here.', audience: 'EVERYONE' }), 201)
  onDeliver = async () => { onDeliver = undefined; ok(await admin(`/bulletins/${b.id}/stop`, {})) }
  ok(await admin(`/bulletins/${b.id}/send`, {}))
  await settle(b.id, 'STOPPED')
  while (emails.running) await new Promise((r) => setTimeout(r, 20))
  assert.equal(mine().length, 1)
  ok(await admin(`/bulletins/${b.id}/send`, {}))
  await settle(b.id, 'SENT')
  assert.deepEqual(mine().map((m) => m.to).sort(), people.map((p) => p.email).sort())
})

test('AI wordings are checked and used only after approval', async () => {
  drafts = async () => [
    { heading: 'A fresh way to say {topic}', body: 'Come and do {topic} today, gently.' },
    { heading: 'Bad one', body: 'Dear {name}, this cannot be filled.' },
  ]
  assert.deepEqual(ok(await admin('/wordings', { situation: 'today' }), 201), { added: 1 })
  const [w] = await prisma.emailWording.findMany({})
  await setting('email.reminders', true)
  const A = await learner('wording')
  await plan(A, '2027-12-06')
  const headings = async (from) => { for (let n = 0; n < 5; n++) { await prisma.emailSend.deleteMany({ where: { userId: A.id, slot: { lt: '2027' } } }); await run(new Date(lagos(from, '17:00').getTime() + n * DAY)) } return to(A).map((m) => m.subject) }
  assert.ok(!(await headings('2027-12-06')).includes('A fresh way to say Osmosis'))
  assert.equal((await admin(`/wordings/${w.id}`, { body: 'Hello there {name}, hello' }, 'PATCH')).status, 400)
  ok(await admin(`/wordings/${w.id}`, { approved: true }, 'PATCH'))
  await prisma.emailSend.updateMany({ where: { userId: A.id }, data: { createdAt: new Date('2027-01-05') } })
  await prisma.studyAction.create({ data: { userId: A.id, actionId: 'x', type: 'x', status: 'x', occurredAt: new Date('2027-12-19') } })
  assert.ok((await headings('2027-12-20')).includes('A fresh way to say Osmosis'))
})

test('only the owner can send, and samples go only to them', async () => {
  const admin2 = ok(await call('/auth/register-student', null, { name: 'x y', email: `support-${suffix}@mail.test`, password: 'Integration-pass-1!' }), 201)
  assert.equal((await call('/admin/nightklass/emails', admin2.accessToken)).status, 403)
  const roles = (await prisma.$queryRaw`SELECT unnest(enum_range(NULL::"NightklassAdminRole"))::text AS r`).map((x) => x.r)
  await prisma.nightklassAdmin.create({ data: { userId: admin2.user.id, role: roles.find((r) => r !== 'OWNER') } })
  assert.equal((await call('/admin/nightklass/emails', admin2.accessToken)).status, 200)
  assert.equal((await call('/admin/nightklass/emails/sample', admin2.accessToken, { kind: 'WEEKLY' })).status, 403)
  delivered = []
  for (const kind of ['REMINDER', 'WEEKLY', 'MONTHLY', 'TIP']) ok(await admin('/sample', { kind }))
  assert.deepEqual([...new Set(delivered.map((m) => m.to))], [owner.email])
  assert.equal(await prisma.emailSend.count({ where: { userId: owner.id } }), 0)
})

test('the account export includes emails and deletion removes them', async () => {
  const email = `gone-${suffix}@mail.test`
  const r = ok(await call('/auth/register-student', null, { name: 'Gone Test', email, password: 'Integration-pass-1!' }), 201)
  ok(await call('/emails/choices', r.accessToken, { reminders: false }, 'PATCH'))
  await prisma.emailSend.create({ data: { userId: r.user.id, kind: 'TIP', slot: 's', key: 'k', status: 'SENT' } })
  const data = ok(await call('/users/me/export', r.accessToken))
  assert.equal(data.emailPreferences[0].reminders, false)
  assert.equal(data.emailsSent.length, 1)
  assert.ok(!JSON.stringify(data.emailPreferences).includes('token'))
  ok(await call('/users/me', r.accessToken, { password: 'Integration-pass-1!', confirmation: 'DELETE MY ACCOUNT' }, 'DELETE'))
  assert.equal(await prisma.emailSend.count({ where: { userId: r.user.id } }), 0)
  assert.equal(await prisma.emailPreference.count({ where: { userId: r.user.id } }), 0)
})
