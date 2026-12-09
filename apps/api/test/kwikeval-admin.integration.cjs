// KwikEval admin console against a real API and PostgreSQL. Kept apart from
// kwikeval.integration.cjs so each file stays within the real sign-up rate limits.
// Requires the disposable kwikeval_test database (migrated). Never run against production.
require('reflect-metadata')
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { NestFactory } = require('@nestjs/core')
const { PrismaClient } = require('../../../packages/db/generated/client')
if (!process.env.DATABASE_URL || new URL(process.env.DATABASE_URL).pathname !== '/kwikeval_test') throw new Error('Use disposable database kwikeval_test')
process.env.JWT_SECRET = randomUUID() + randomUUID()
process.env.JWT_REFRESH_SECRET = randomUUID() + randomUUID()
process.env.OPENAI_API_KEY = 'test-only-not-a-real-key'
process.env.R2_ACCESS_KEY_ID = ''
process.env.R2_ENDPOINT = ''
process.env.KWIKEVAL_URL = 'https://kwikeval.test'

const prisma = new PrismaClient()
const suffix = randomUUID().slice(0, 8)
const PASSWORD = 'Integration-pass-1!'
const sent = []
let app, base

const sleep = ms => new Promise(r => setTimeout(r, ms))
async function call(path, token, body, method = body ? 'POST' : 'GET') {
  // Stay under the real 10-per-second anonymous burst limit instead of loosening it for tests.
  if (!token) await sleep(120)
  const res = await fetch(base + path, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const text = await res.text()
  let parsed; try { parsed = JSON.parse(text) } catch { parsed = text }
  return { status: res.status, body: parsed }
}
const expectStatus = (r, status) => assert.equal(r.status, status, JSON.stringify(r.body))

async function lecturer(tag, domain = 'uni.test') {
  const r = await call('/auth/register-lecturer', null, { name: `Dr ${tag}`, email: `${tag}-${suffix}@${domain}`, password: PASSWORD, institution: 'Test University' })
  expectStatus(r, 201)
  return r.body.accessToken
}
async function student(tag, domain = 'st.uni.test', { confirm = true } = {}) {
  const email = `${tag}-${suffix}@${domain}`
  const r = await call('/auth/register-student', null, { name: tag, email, password: PASSWORD, app: 'kwikeval' })
  expectStatus(r, 201)
  if (confirm) {
    const message = sent.findLast(m => m.to === email)
    assert.ok(message, `no confirmation email for ${email}`)
    assert.match(message.subject, /KwikEval/)
    const token = decodeURIComponent(message.text.match(/https:\/\/kwikeval\.test\/verify-email#token=([\w%-]+)/)[1])
    expectStatus(await call('/auth/verify-email', null, { token }), 200)
  }
  return { email, token: r.body.accessToken }
}
async function classWithQuiz(L, { policy = 'OPEN_LINK', domains, questions } = {}) {
  const course = await call('/courses', L, { title: `Class ${randomUUID().slice(0, 4)}`, subject: 'Biology' })
  expectStatus(course, 201)
  const access = await call(`/classes/${course.body.id}/access`, L, { joinPolicy: policy, ...(domains ? { allowedEmailDomains: domains } : {}) }, 'PATCH')
  expectStatus(access, 200)
  const imported = await call('/questions/bulk', L, {
    courseId: course.body.id,
    questions: questions ?? [
      { questionText: 'Chlorophyll is green.', questionType: 'TRUE_FALSE', correctAnswer: 'true', difficulty: 'EASY' },
      { questionText: 'Where does photosynthesis happen?', questionType: 'MCQ', options: [{ key: 'A', text: 'Chloroplast' }, { key: 'B', text: 'Nucleus' }], correctAnswer: 'a', difficulty: 'EASY' },
      { questionText: 'Explain the Calvin cycle.', questionType: 'THEORY', correctAnswer: 'Carbon fixation in the stroma.', difficulty: 'HARD' },
    ],
  })
  expectStatus(imported, 201)
  const quiz = await call('/assessments', L, { title: 'Quiz', courseId: course.body.id, durationMinutes: 10 })
  expectStatus(quiz, 201)
  expectStatus(await call(`/assessments/${quiz.body.id}/questions`, L, { questionIds: imported.body.questions.map(q => q.id) }), 201)
  expectStatus(await call(`/assessments/${quiz.body.id}/publish`, L, {}, 'PATCH'), 200)
  return { courseId: course.body.id, code: access.body.joinCode, quizId: quiz.body.id, questions: imported.body.questions }
}
const sees = async (S, quizId) => (await call('/assessments', S)).body.some(a => a.id === quizId)

before(async () => {
  const { AppModule } = require('../dist/app.module')
  app = await NestFactory.create(AppModule, { logger: false })
  require('../dist/configure-app').configureApp(app)
  app.get(require('../dist/modules/email/email.service').EmailService).deliver = async message => { sent.push(message) }
  await app.listen(0, '127.0.0.1')
  base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`
}, { timeout: 60000 })
after(async () => {
  if (app) await app.close()
  await prisma.$disconnect()
})

const userByEmail = email => prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true, organizationId: true } })
const login = email => call('/auth/login', null, { email, password: PASSWORD })

test('the admin console is closed to everyone without a KwikEval admin grant', async () => {
  const L = await lecturer('adm-none')
  const S = await student('adm-none-student', 'mail.test', { confirm: false })
  for (const token of [L, S.token]) {
    expectStatus(await call('/admin/kwikeval/overview', token), 403)
    expectStatus(await call('/admin/kwikeval/users', token), 403)
  }
  expectStatus(await call('/admin/kwikeval/overview'), 401)
})

test('an owner finds users, looks into classes without seeing tests, and every action is logged', async () => {
  const ownerEmail = `adm-owner-${suffix}@uni.test`
  const O = await lecturer('adm-owner')
  const owner = await userByEmail(ownerEmail)
  await prisma.kwikevalAdmin.create({ data: { userId: owner.id, role: 'OWNER' } })
  assert.equal((await call('/admin/kwikeval/me', O)).body.role, 'OWNER')

  const L = await lecturer('adm-lect')
  const lect = await userByEmail(`adm-lect-${suffix}@uni.test`)
  const { courseId, code, quizId } = await classWithQuiz(L)
  expectStatus(await call(`/assessments/${quizId}/access`, L, { requireCode: true }, 'PATCH'), 200)
  const S = await student('adm-stud', 'mail.test', { confirm: false })
  expectStatus(await call(`/classes/join/${code}`, S.token, {}), 200)
  await student('adm-nightklass-only', 'mail.test', { confirm: false })

  const overview = await call('/admin/kwikeval/overview', O)
  expectStatus(overview, 200)
  assert.ok(overview.body.lecturers >= 2 && overview.body.students >= 1 && overview.body.classes >= 1)

  const lecturers = await call(`/admin/kwikeval/users?kind=lecturer&search=adm-lect-${suffix}`, O)
  assert.deepEqual(lecturers.body.items.map(u => u.kind), ['lecturer'])
  const students = await call(`/admin/kwikeval/users?kind=student&search=${suffix}`, O)
  const emails = students.body.items.map(u => u.email)
  assert.ok(emails.includes(S.email))
  assert.ok(!emails.some(e => e.startsWith('adm-nightklass-only')), 'a student in no class is not a KwikEval user')

  const detail = await call(`/admin/kwikeval/users/${lect.id}`, O)
  assert.equal(detail.body.classes.length, 1)
  assert.equal(typeof detail.body.ai.costUsd30d, 'number')

  const cls = await call(`/admin/kwikeval/classes/${courseId}`, O)
  expectStatus(cls, 200)
  assert.equal(cls.body.roster.length, 1)
  assert.equal(cls.body.tests[0].requiresCode, true)
  const raw = JSON.stringify(cls.body)
  for (const secret of ['accessCode', 'correctAnswer', 'questionText', 'Chloroplast'])
    assert.ok(!raw.includes(secret), `class view leaked ${secret}`)
  expectStatus(await call(`/admin/kwikeval/classes/${randomUUID()}`, O), 404)

  // AI spend is attributed per lecturer
  await prisma.aIUsageLog.create({
    data: { userId: lect.id, organizationId: lect.organizationId, action: 'GENERATE_QUESTIONS', model: 'test', inputTokens: 1000, outputTokens: 500, costUsd: 12.5, durationMs: 1 },
  })
  const spend = await call('/admin/kwikeval/ai-spend?days=7', O)
  const row = spend.body.items.find(r => r.userId === lect.id)
  assert.equal(row.costUsd, 12.5)
  assert.equal(row.tokens, 1500)
  expectStatus(await call('/admin/kwikeval/ai-spend?days=8', O), 400)

  const log = await call(`/admin/kwikeval/audit?search=${courseId}`, O)
  assert.equal(log.body.items[0].action, 'CLASS_VIEWED')
  assert.equal(log.body.items[0].actor.id, owner.id)
})

test('suspending a lecturer ends their sessions at once, with a reason on record', async () => {
  const O = await lecturer('sus-owner')
  const owner = await userByEmail(`sus-owner-${suffix}@uni.test`)
  await prisma.kwikevalAdmin.create({ data: { userId: owner.id, role: 'OWNER' } })
  const email = `sus-lect-${suffix}@uni.test`
  const L = await lecturer('sus-lect')
  const { id } = await userByEmail(email)
  const loggedIn = await login(email)
  expectStatus(loggedIn, 200)

  expectStatus(await call(`/admin/kwikeval/users/${id}/status`, O, { status: 'SUSPENDED', reason: 'no' }, 'PATCH'), 400)
  expectStatus(await call(`/admin/kwikeval/users/${id}/status`, O, { status: 'SUSPENDED', reason: 'Reported for sharing exam papers' }, 'PATCH'), 200)
  expectStatus(await call('/assessments', L), 401)
  expectStatus(await call('/auth/refresh', null, { refreshToken: loggedIn.body.refreshToken }), 401)
  expectStatus(await login(email), 401)
  expectStatus(await call(`/admin/kwikeval/users/${owner.id}/status`, O, { status: 'SUSPENDED', reason: 'Testing self' }, 'PATCH'), 409)

  expectStatus(await call(`/admin/kwikeval/users/${id}/status`, O, { status: 'ACTIVE', reason: 'Investigated, cleared' }, 'PATCH'), 200)
  expectStatus(await login(email), 200)
  const log = await call(`/admin/kwikeval/audit?search=${id}`, O)
  assert.deepEqual(log.body.items.map(i => i.action), ['USER_REACTIVATED', 'USER_SUSPENDED'])
  assert.equal(log.body.items[1].metadata.reason, 'Reported for sharing exam papers')
  assert.equal(log.body.items[1].resourceName, 'Dr sus-lect')
})

test('only owners grant admin access, and revoking it takes effect immediately', async () => {
  const O = await lecturer('acc-owner')
  const owner = await userByEmail(`acc-owner-${suffix}@uni.test`)
  await prisma.kwikevalAdmin.create({ data: { userId: owner.id, role: 'OWNER' } })
  const A = await lecturer('acc-admin')
  const admin = await userByEmail(`acc-admin-${suffix}@uni.test`)
  await lecturer('acc-other')
  const other = await userByEmail(`acc-other-${suffix}@uni.test`)

  expectStatus(await call(`/admin/kwikeval/users/${admin.id}/admin-access`, O, { role: 'ADMIN', reason: 'Joins the support team' }, 'PATCH'), 200)
  expectStatus(await call('/admin/kwikeval/overview', A), 200)
  expectStatus(await call(`/admin/kwikeval/users/${other.id}/admin-access`, A, { role: 'ADMIN', reason: 'Trying to grant' }, 'PATCH'), 403)
  expectStatus(await call(`/admin/kwikeval/users/${owner.id}/status`, A, { status: 'SUSPENDED', reason: 'Trying a takeover' }, 'PATCH'), 409)
  expectStatus(await call(`/admin/kwikeval/users/${owner.id}/admin-access`, O, { role: 'NONE', reason: 'Removing myself' }, 'PATCH'), 409)
  assert.ok((await call('/admin/kwikeval/access', O)).body.some(a => a.user.id === admin.id))

  expectStatus(await call(`/admin/kwikeval/users/${admin.id}/admin-access`, O, { role: 'NONE', reason: 'Left the support team' }, 'PATCH'), 200)
  expectStatus(await call('/admin/kwikeval/overview', A), 403)
  expectStatus(await call('/assessments', A), 200, 'their lecturer account still works')
})
