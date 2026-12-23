// Animated diagrams on request: limits, reuse, access and narration against a real API and PostgreSQL.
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
process.env.YARNGPT_API_KEY = ''
process.env.R2_ACCESS_KEY_ID = ''
process.env.R2_ENDPOINT = ''
const prisma = new PrismaClient()
const suffix = randomUUID().slice(0, 8), password = randomUUID()
let app, base, ai, drawn = 0, usable = true

async function call(path, token, body) {
  const r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) })
  // AI routes allow two requests a second; wait like a person would
  if (r.status === 429) { await new Promise(done => setTimeout(done, 1100)); return call(path, token, body) }
  return { status: r.status, body: await r.json().catch(() => null) }
}
async function learner(name) {
  const user = await prisma.user.create({ data: { name, email: `${name}-${suffix}@example.test`, passwordHash: await hash(password, 4), role: 'STUDENT', status: 'ACTIVE' } })
  const r = await call('/auth/login', null, { email: user.email, password })
  assert.equal(r.status, 200, JSON.stringify(r.body))
  return { ...user, token: r.body.accessToken }
}
async function lessonFor(user) {
  const c = await prisma.course.create({ data: { title: 'Biology', subject: 'Biology', ownerId: user.id } })
  const topic = await prisma.topic.create({ data: { courseId: c.id, name: 'Water', order: 0 } })
  const section = (heading) => ({ heading, body: 'Water evaporates, condenses and falls.' })
  return prisma.topicLesson.create({ data: { topicId: topic.id, version: 1, mode: 'AI', content: { introduction: 'Hi', sections: ['A', 'B', 'C'].map(section) }, sourceChunkIds: [], sourceDocumentIds: [], createdById: user.id } })
}
const cycle = { kind: 'cycle', sectionIndex: 0, title: 'Water cycle', caption: 'It repeats.', alt: 'A loop.', imagePrompt: '', steps: ['Rises', 'Cools', 'Falls'].map(label => ({ label, detail: `${label} [S1].` })) }

before(async () => {
  const { AppModule } = require('../dist/app.module')
  app = await NestFactory.create(AppModule, { logger: false })
  require('../dist/configure-app').configureApp(app)
  ai = app.get(require('../dist/modules/ai/ai.service').AiService)
  ai.explainVisually = async () => { drawn++; return usable ? cycle : { kind: 'graph' } }
  ai.reviewDrawnVisuals = async (_s, plans) => plans.map((_, i) => i)
  await app.listen(0, '127.0.0.1')
  base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`
}, { timeout: 60000 })
after(async () => { if (app) await app.close(); await prisma.$disconnect() })

test('a free learner gets one drawing a day; failures and repeats cost nothing', async () => {
  const user = await learner('free'), lesson = await lessonFor(user)
  const explain = (i) => call(`/learning/lessons/${lesson.id}/sections/${i}/explain`, user.token, {})
  usable = false
  assert.equal((await explain(1)).status, 400)
  usable = true
  const first = await explain(1)
  assert.equal(first.status, 201, JSON.stringify(first.body))
  assert.equal(first.body.sectionIndex, 1)
  assert.equal(first.body.steps[0].detail, 'Rises.')
  const before = drawn
  assert.equal((await explain(1)).body.speechId, first.body.speechId)
  assert.equal(drawn, before)
  const refused = await explain(2)
  assert.equal(refused.status, 403); assert.match(refused.body.message, /Get Premium for more/)
  assert.equal((await explain(9)).status, 404)
  assert.equal((await call('/billing/access', user.token)).body.used.explainers, 1)
  // It comes back with the lesson, and each step has its own words to read
  const read = await call(`/learning/lessons/${lesson.id}`, user.token)
  assert.equal(read.body.explainers[0].title, 'Water cycle')
  const said = await call(`/learning/lessons/${lesson.id}/visuals/${first.body.speechId}/narration`, user.token)
  assert.deepEqual(said.body.blocks.map(b => b.id), [0, 1, 2].map(i => `${first.body.speechId}-${i}`))
  assert.equal(said.body.blocks[0].sentences[0], 'Water cycle.')
  assert.equal((await call(`/learning/lessons/${lesson.id}/speech/${first.body.speechId}-0/audio`, user.token)).body.status, 'unavailable')
})

test('nobody else can draw on, read or hear a private lesson', async () => {
  const owner = await learner('owner'), other = await learner('other'), lesson = await lessonFor(owner)
  const { body } = await call(`/learning/lessons/${lesson.id}/sections/0/explain`, owner.token, {})
  for (const [path, payload] of [[`/learning/lessons/${lesson.id}/sections/1/explain`, {}], [`/learning/lessons/${lesson.id}/visuals/${body.speechId}/narration`], [`/learning/lessons/${lesson.id}/speech/${body.speechId}-0/audio`]])
    assert.ok([403, 404].includes((await call(path, other.token, payload)).status), path)
  // A diagram cannot be read through a different lesson either
  const mine = await lessonFor(other)
  assert.equal((await call(`/learning/lessons/${mine.id}/visuals/${body.speechId}/narration`, other.token)).status, 404)
})

test('Premium learners asking twice at once still end up with one saved drawing', async () => {
  const user = await learner('premium'), lesson = await lessonFor(user)
  await prisma.premiumPass.create({ data: { userId: user.id, startsAt: new Date(Date.now() - 1000), endsAt: new Date(Date.now() + 86400000), source: 'ADMIN' } })
  const replies = await Promise.all([0, 0].map(i => call(`/learning/lessons/${lesson.id}/sections/${i}/explain`, user.token, {})))
  for (const r of replies) assert.equal(r.status, 201, JSON.stringify(r.body))
  assert.equal(replies[0].body.speechId, replies[1].body.speechId)
  assert.equal(await prisma.lessonExplainer.count({ where: { lessonId: lesson.id } }), 1)
  assert.equal((await call(`/learning/lessons/${lesson.id}/sections/1/explain`, user.token, {})).status, 201)
})
