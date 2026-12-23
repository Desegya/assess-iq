// The Nigerian voice from request to stored recording, against a real API and PostgreSQL with a
// stand-in for YarnGPT. Requires the disposable nightklass_exam_test database (migrated).
require('reflect-metadata')
const { test, before, after, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { NestFactory } = require('@nestjs/core')
const { PrismaClient } = require('../../../packages/db/generated/client')
const { hash } = require('bcryptjs')
if (!process.env.DATABASE_URL || new URL(process.env.DATABASE_URL).pathname !== '/nightklass_exam_test') throw new Error('Use disposable database nightklass_exam_test')
Object.assign(process.env, { JWT_SECRET: randomUUID() + randomUUID(), JWT_REFRESH_SECRET: randomUUID() + randomUUID(), OPENAI_API_KEY: '', YARNGPT_API_KEY: 'test-only', R2_ACCESS_KEY_ID: '', R2_ENDPOINT: '', VOICE_GLOBAL_MONTHLY_CHARS: '90000000', VOICE_PREMIUM_MONTHLY_LESSONS: '2', VOICE_FREE_MONTHLY_LESSONS: '0', VOICE_PAUSED: 'false' })
const prisma = new PrismaClient()
const suffix = randomUUID().slice(0, 8), password = randomUUID()
let app, base, recorder, settings, yarn, jobs, onCreate, onStatus

async function call(path, token, body, method = body ? 'POST' : 'GET') {
  const r = await fetch(base + path, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) })
  if (r.status === 429) { await new Promise(done => setTimeout(done, 1100)); return call(path, token, body, method) }
  return { status: r.status, body: await r.json().catch(() => null) }
}
async function learner(name, premium) {
  const user = await prisma.user.create({ data: { name, email: `${name}-${randomUUID().slice(0, 8)}@example.test`, passwordHash: await hash(password, 4), role: 'STUDENT', status: 'ACTIVE' } })
  if (premium) await prisma.premiumPass.create({ data: { userId: user.id, source: 'ADMIN', startsAt: new Date(Date.now() - 1000), endsAt: new Date(Date.now() + 86400000) } })
  const r = await call('/auth/login', null, { email: user.email, password })
  return { ...user, token: r.body.accessToken }
}
async function lessonFor(user) {
  const c = await prisma.course.create({ data: { title: 'Biology', subject: 'Biology', ownerId: user.id } })
  const topic = await prisma.topic.create({ data: { courseId: c.id, name: 'Water', order: 0 } })
  const visuals = [{ kind: 'cycle', sectionIndex: 0, title: 'Water cycle', caption: 'It repeats.', alt: 'A loop.', imagePrompt: '', steps: ['Rises', 'Cools', 'Falls'].map(label => ({ label, detail: `${label} up.` })) }]
  return prisma.topicLesson.create({ data: { topicId: topic.id, version: 1, mode: 'AI', content: { introduction: 'Water moves.', sections: [{ heading: 'Heat', body: 'Heat moves from hot to cold. '.repeat(120) }, { heading: 'Rain', body: 'Rain falls.' }], visuals }, sourceChunkIds: [], sourceDocumentIds: [], createdById: user.id } })
}
const clips = (lesson) => prisma.lessonAudioClip.findMany({ where: { lessonId: lesson.id }, orderBy: { position: 'asc' } })
/** Rounds of the recorder with the waiting between tries removed. */
async function rounds(n) {
  for (let i = 0; i < n; i++) {
    await prisma.lessonAudioClip.updateMany({ where: { status: 'PENDING' }, data: { nextAttemptAt: new Date(0) } })
    await recorder.run()
  }
}
const json = (status, body, headers) => new Response(JSON.stringify(body), { status, headers })

before(async () => {
  await prisma.lessonAudioClip.deleteMany({ where: { status: 'PENDING' } }) // left by an interrupted run
  const { AppModule } = require('../dist/app.module')
  app = await NestFactory.create(AppModule, { logger: false })
  require('../dist/configure-app').configureApp(app)
  recorder = app.get(require('../dist/modules/learning/lesson-recorder.service').LessonRecorderService)
  recorder.wake = () => {} // rounds are run by hand here
  recorder.onModuleDestroy()
  yarn = app.get(require('../dist/modules/learning/yarngpt.client').YarnGptClient)
  settings = app.get(require('../dist/modules/operations/runtime-settings.service').RuntimeSettingsService)
  const real = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    url = String(url)
    if (url === 'https://yarn.test/a.mp3') return new Response(Buffer.from('mp3-bytes'))
    if (!url.startsWith('https://api.yarngpt.ai')) return real(url, init)
    if (url.endsWith('/tts')) {
      const key = init.headers['Idempotency-Key'], { text } = JSON.parse(init.body)
      const other = onCreate(text, key)
      if (other) return other
      jobs.push({ key, text })
      return json(202, { job_id: `job-${key}` })
    }
    return onStatus(url.split('/').at(-1)) ?? json(200, { status: 'completed', audio_url: 'https://yarn.test/a.mp3' })
  }
  await app.listen(0, '127.0.0.1')
  base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`
}, { timeout: 60000 })
beforeEach(() => { jobs = []; onCreate = () => null; onStatus = () => null; Object.assign(yarn, { blockedUntil: 0, restUntil: 0, slips: 0 }) })
after(async () => { if (app) await app.close(); await prisma.$disconnect() })

test('one tap records the whole lesson in order, starting with the part being waited for', async () => {
  const user = await learner('ada', true), lesson = await lessonFor(user), at = `/learning/lessons/${lesson.id}/speech`
  const open = (await call(at, user.token)).body
  const ids = open.blocks.map(b => b.id)
  assert.deepEqual(ids, ['intro', 'section-0', 'section-0-p2', 'section-0-p3', 'section-1'])
  assert.equal(open.blocks[2].onPage, 'section-0')
  assert.deepEqual([open.voice.available, open.voice.lessonsLeft, open.voice.lessonsLimit, open.voice.readyBlocks.length], [true, 2, 2, 0])
  assert.equal((await call(`${at}/section-1/audio`, user.token)).body.status, 'missing')

  // Two taps at once still queue each part once
  const taps = await Promise.all([1, 2].map(() => call(`${at}/section-1/audio`, user.token, {})))
  assert.deepEqual(taps.map(t => t.body.status), ['pending', 'pending'])
  assert.equal((await clips(lesson)).length, 5)
  await recorder.run()
  assert.equal(jobs.length, 4) // no more than four at a time
  assert.match(jobs.map(j => j.text).join('|'), /Rain falls/)
  await rounds(3)
  assert.ok((await clips(lesson)).every(c => c.status === 'READY'))
  assert.equal(jobs.length, 5)
  assert.match((await call(`${at}/intro/audio`, user.token)).body.url, /^http/)

  const later = (await call(at, user.token)).body.voice
  assert.deepEqual([later.lessonsLeft, later.readyBlocks.length, later.reason], [1, 5, null])
  // Its diagrams are part of the same lesson
  assert.equal((await call(`${at}/visual-0-1/audio`, user.token, {})).body.status, 'pending')
  assert.equal((await call(at, user.token)).body.voice.lessonsLeft, 1)
  await rounds(3)
})

test('limits are by lesson, and finished recordings still play', async () => {
  const user = await learner('bola', true), all = [await lessonFor(user), await lessonFor(user), await lessonFor(user)]
  const tap = (l) => call(`/learning/lessons/${l.id}/speech/intro/audio`, user.token, {})
  assert.equal((await tap(all[0])).body.status, 'pending')
  assert.equal((await tap(all[1])).body.status, 'pending')
  const third = (await tap(all[2])).body
  assert.deepEqual([third.status, third.reason], ['unavailable', 'allowance'])
  assert.equal((await clips(all[2])).length, 0)
  await rounds(6)
  assert.equal((await tap(all[0])).body.status, 'ready')
  assert.equal((await call(`/learning/lessons/${all[2].id}/speech`, user.token)).body.voice.available, false)

  // Premium over: nothing new, but what was recorded is still theirs
  await prisma.premiumPass.deleteMany({ where: { userId: user.id } })
  assert.equal((await tap(all[0])).body.status, 'ready')
  const refused = (await tap(all[2])).body
  assert.match(refused.message, /come with Premium/)
  assert.equal((await call('/billing/access', user.token)).status < 500, true)
})

test('a rate limit or a broken reply is waited out, and the same request is never billed twice', async () => {
  const user = await learner('chike', true), lesson = await lessonFor(user), at = `/learning/lessons/${lesson.id}/speech`
  await call(`${at}/intro/audio`, user.token, {})
  const keys = []
  onCreate = (_t, key) => { keys.push(key); return keys.length === 1 ? json(429, { error: { code: 'RATE_LIMITED' } }, { 'Retry-After': '5' }) : json(503, { error: { code: 'SERVICE_UNAVAILABLE' } }) }
  await rounds(1)
  assert.equal((await call(at, user.token)).body.voice.available, true)
  assert.equal((await call(`${at}/intro/audio`, user.token)).body.status, 'pending')
  onCreate = () => null
  yarn.restUntil = 0; yarn.blockedUntil = 0
  await rounds(4)
  assert.ok((await clips(lesson)).every(c => c.status === 'READY'))
  assert.ok(keys.every(k => jobs.filter(j => j.key === k).length === 1))
})

test('a job that fails is made again with a new key; words that are refused stop there', async () => {
  const user = await learner('dayo', true), lesson = await lessonFor(user), at = `/learning/lessons/${lesson.id}/speech`
  await call(`${at}/intro/audio`, user.token, {})
  let failures = 0
  onStatus = () => failures++ < 2 ? json(200, { status: 'failed', user_message: 'Oops' }) : null
  onCreate = (text) => /Rain/.test(text) ? json(400, { error: { code: 'TEXT_TOO_LONG' } }) : null
  await rounds(8)
  const done = await clips(lesson)
  assert.deepEqual(done.map(c => c.status), ['READY', 'READY', 'READY', 'READY', 'FAILED'])
  assert.equal(done[4].error, 'TEXT_TOO_LONG')
  assert.equal(new Set(jobs.map(j => j.key)).size, jobs.length)
  assert.equal((await call(`${at}/section-1/audio`, user.token, {})).body.reason, 'failed')
})

test('out of credit: students are told, work waits, and it resumes by itself', async () => {
  const user = await learner('efe', true), lesson = await lessonFor(user), at = `/learning/lessons/${lesson.id}/speech`
  await call(`${at}/intro/audio`, user.token, {})
  onCreate = () => json(402, { error: { code: 'QUOTA_EXCEEDED' } })
  await rounds(1)
  assert.equal((await call(`${at}/intro/audio`, user.token)).body.reason, 'out_of_credit')
  assert.equal((await clips(lesson)).filter(c => c.status === 'FAILED').length, 0)
  onCreate = () => null; yarn.blockedUntil = 0
  await rounds(4)
  assert.ok((await clips(lesson)).every(c => c.status === 'READY'))

  // The shared monthly cap refuses a whole lesson, never half of one
  const next = await lessonFor(user), get = settings.get.bind(settings)
  settings.get = async (k) => k === 'voice.globalMonthlyChars' ? 100 : get(k)
  try {
    assert.equal((await call(`/learning/lessons/${next.id}/speech/intro/audio`, user.token, {})).body.reason, 'shared_limit')
  } finally { settings.get = get }
  assert.equal((await clips(next)).length, 0)
  const audio = app.get(require('../dist/modules/learning/lesson-audio.service').LessonAudioService)
  const health = await audio.health()
  assert.ok(health.month.chars > 0 && health.month.lessons > 0 && health.problems.some(p => p.reason === 'TEXT_TOO_LONG'))
})

test('nobody hears a lesson they cannot read', async () => {
  const user = await learner('femi', true), other = await learner('gbenga', true), lesson = await lessonFor(user)
  for (const body of [undefined, {}]) assert.ok([403, 404].includes((await call(`/learning/lessons/${lesson.id}/speech/intro/audio`, other.token, body)).status))
  assert.equal((await call(`/learning/lessons/${lesson.id}/speech/nothing/audio`, user.token, {})).status, 404)
})
