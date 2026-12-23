// Google and Apple sign-in against a real API and PostgreSQL, with keys made here instead of theirs.
// Requires the disposable nightklass_exam_test database (migrated). Never run against production.
require('reflect-metadata')
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID, generateKeyPairSync } = require('node:crypto')
const jwt = require('jsonwebtoken')
const { NestFactory } = require('@nestjs/core')
const { PrismaClient } = require('../../../packages/db/generated/client')
if (!process.env.DATABASE_URL || new URL(process.env.DATABASE_URL).pathname !== '/nightklass_exam_test') throw new Error('Use disposable database nightklass_exam_test')
const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'pem' })
Object.assign(process.env, {
  JWT_SECRET: randomUUID() + randomUUID(),
  JWT_REFRESH_SECRET: randomUUID() + randomUUID(),
  OPENAI_API_KEY: '',
  R2_ACCESS_KEY_ID: '',
  R2_ENDPOINT: '',
  GOOGLE_CLIENT_IDS: 'web.google.test, ios.google.test',
  APPLE_CLIENT_IDS: 'com.nightklass.app,com.nightklass.app.web',
  APPLE_TEAM_ID: 'TEAM123456',
  APPLE_KEY_ID: 'KEY1234567',
  APPLE_PRIVATE_KEY: ec.replace(/\n/g, '\\n'),
  APPLE_WEB_REDIRECT_URI: 'https://nightklass.test/login',
})
const PRIVACY = '2026-10-23'
const prisma = new PrismaClient()
const suffix = randomUUID().slice(0, 8)
const real = generateKeyPairSync('rsa', { modulusLength: 2048 })
const forged = generateKeyPairSync('rsa', { modulusLength: 2048 })
const jwk = { ...real.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256' }
const sent = [], toApple = []
let app, base

const ISS = { GOOGLE: 'https://accounts.google.com', APPLE: 'https://appleid.apple.com' }
const AUD = { GOOGLE: 'web.google.test', APPLE: 'com.nightklass.app' }
function token(provider, claims, { key = real.privateKey, kid = 'k1', ...options } = {}) {
  return jwt.sign({ iss: ISS[provider], aud: AUD[provider], email_verified: true, ...claims }, key, { algorithm: 'RS256', keyid: kid, expiresIn: '1h', ...options })
}
async function call(path, body, { auth, method = 'POST' } = {}) {
  await new Promise((r) => setTimeout(r, 110)) // stay under the anonymous burst limit
  const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(auth && { Authorization: `Bearer ${auth}` }) }, ...(body && { body: JSON.stringify(body) }) })
  return { status: res.status, body: await res.json().catch(() => null) }
}
const social = (provider, idToken, extra = {}) => call('/auth/social', { provider, idToken, ...extra })
const google = (claims, extra, options) => social('GOOGLE', token('GOOGLE', claims, options), extra)
const mail = (name, host = 'gmail.com') => `${name}-${suffix}@${host}`
const register = (email, password = 'Right-horse-9') => call('/auth/register-student', { name: 'Ngozi Bello', email, password, privacyNoticeVersion: PRIVACY })

before(async () => {
  const { AppModule } = require('../dist/app.module')
  app = await NestFactory.create(AppModule, { logger: false })
  require('../dist/configure-app').configureApp(app)
  app.get(require('../dist/modules/email/email.service').EmailService).deliver = async (m) => void sent.push(m)
  const service = app.get(require('../dist/modules/auth/social-identity.service').SocialIdentityService)
  service.fetchKeys = async () => [jwk]
  const realFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith('https://appleid.apple.com')) return realFetch(url, init)
    toApple.push({ path: new URL(url).pathname, form: Object.fromEntries(init.body) })
    return new Response(JSON.stringify({ refresh_token: 'apple-refresh-secret' }))
  }
  await app.listen(0, '127.0.0.1')
  base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`
}, { timeout: 30000 })
after(async () => { if (app) await app.close(); await prisma.$disconnect() })

test('a new person is asked to agree before an account is made, then signs in to the same one', async () => {
  const claims = { sub: `g1-${suffix}`, email: mail('New').toUpperCase(), name: 'Amaka Obi' }
  const first = await google(claims)
  assert.equal(first.status, 409)
  assert.equal(first.body.code, 'NEW_ACCOUNT')
  assert.equal(await prisma.user.count({ where: { email: mail('new') } }), 0)

  const made = await google(claims, { privacyNoticeVersion: PRIVACY, client: 'app' })
  assert.equal(made.status, 200)
  assert.equal(made.body.created, true)
  assert.equal(made.body.user.name, 'Amaka Obi')
  assert.equal(made.body.user.hasPassword, false)
  assert.equal(made.body.user.passwordHash, undefined)
  assert.ok(made.body.user.emailVerifiedAt)
  const me = await call('/auth/me', null, { auth: made.body.accessToken, method: 'GET' })
  assert.deepEqual(me.body.signInWith, ['GOOGLE'])

  // Their Google email changing must not lose them, and nobody else inherits the old one
  const later = await google({ ...claims, email: mail('renamed') })
  assert.equal(later.body.user.id, made.body.user.id)
  assert.equal(later.body.created, false)
})

test('tokens that Google did not make for us are refused', async () => {
  const claims = { sub: `g2-${suffix}`, email: mail('bad') }
  const agree = { privacyNoticeVersion: PRIVACY }
  const cases = {
    'signed by someone else': token('GOOGLE', claims, { key: forged.privateKey }),
    'unknown key': token('GOOGLE', claims, { kid: 'other' }),
    'made for another app': token('GOOGLE', { ...claims, aud: 'someone-else' }),
    'wrong issuer': token('GOOGLE', { ...claims, iss: 'https://evil.test' }),
    'an Apple token sent as Google': token('APPLE', claims),
    expired: token('GOOGLE', { ...claims, iat: Math.floor(Date.now() / 1000) - 7200 }),
    'issued too long ago': token('GOOGLE', { ...claims, iat: Math.floor(Date.now() / 1000) - 1200 }),
    unsigned: jwt.sign({ iss: ISS.GOOGLE, aud: AUD.GOOGLE, ...claims }, '', { algorithm: 'none', keyid: 'k1' }),
    'signed with our public key as a password': jwt.sign({ iss: ISS.GOOGLE, aud: AUD.GOOGLE, ...claims }, 'x'.repeat(40), { algorithm: 'HS256', keyid: 'k1' }),
    'not a token': 'this-is-not-a-token-at-all',
  }
  for (const [name, idToken] of Object.entries(cases))
    assert.equal((await social('GOOGLE', idToken, agree)).status, 401, name)
  assert.equal(await prisma.user.count({ where: { email: claims.email } }), 0)
})

test('an account nobody proved the email of is joined only with its password', async () => {
  const email = mail('squat')
  const { body: before } = await register(email)
  const claims = { sub: `g3-${suffix}`, email }
  const asked = await google(claims, { privacyNoticeVersion: PRIVACY })
  assert.equal(asked.status, 409)
  assert.equal(asked.body.code, 'PASSWORD_REQUIRED')
  assert.equal((await google(claims, { password: 'Wrong-horse-9' })).status, 401)
  assert.equal(await prisma.userIdentity.count({ where: { userId: before.user.id } }), 0)
  const joined = await google(claims, { password: 'Right-horse-9' })
  assert.equal(joined.status, 200)
  assert.equal(joined.body.user.id, before.user.id)
  // Normal sign-in still works beside it
  assert.equal((await call('/auth/login', { email, password: 'Right-horse-9' })).status, 200)
})

test('when both sides proved the email, accounts join without a password', async () => {
  const email = mail('Proved')
  const { body } = await register(email)
  await prisma.user.update({ where: { id: body.user.id }, data: { emailVerifiedAt: new Date() } })
  const joined = await google({ sub: `g4-${suffix}`, email: email.toLowerCase() })
  assert.equal(joined.status, 200)
  assert.equal(joined.body.user.id, body.user.id)
  // One Google account each: a second one cannot attach itself to the same learner
  assert.notEqual((await google({ sub: `g4b-${suffix}`, email })).status, 200)
})

test('Google is not trusted for mailboxes it does not run', async () => {
  const email = mail('outside', 'school.test')
  const { body } = await register(email)
  await prisma.user.update({ where: { id: body.user.id }, data: { emailVerifiedAt: new Date() } })
  assert.equal((await google({ sub: `g5-${suffix}`, email })).body.code, 'PASSWORD_REQUIRED')
  assert.equal((await google({ sub: `g5-${suffix}`, email, hd: 'school.test' })).status, 200)
  const fresh = await google({ sub: `g6-${suffix}`, email: mail('fresh', 'yahoo.test') }, { privacyNoticeVersion: PRIVACY })
  assert.equal(fresh.body.user.emailVerifiedAt, null)
  assert.ok(sent.some((m) => JSON.stringify(m).includes(mail('fresh', 'yahoo.test'))))
})

test('lecturer, school and suspended accounts cannot come in this way', async () => {
  const user = (name, data) => prisma.user.create({ data: { name, email: mail(name), passwordHash: 'x', role: 'STUDENT', status: 'ACTIVE', emailVerifiedAt: new Date(), ...data } })
  await user('lecturer', { role: 'TEACHER' })
  await user('blocked', { status: 'SUSPENDED' })
  assert.equal((await google({ sub: `g7-${suffix}`, email: mail('lecturer') })).body.code, 'USE_PASSWORD')
  assert.equal((await google({ sub: `g8-${suffix}`, email: mail('blocked') })).status, 401)
})

test('two taps at once make one account', async () => {
  const idToken = token('GOOGLE', { sub: `g9-${suffix}`, email: mail('twice') })
  const both = await Promise.all([1, 2].map(() => social('GOOGLE', idToken, { privacyNoticeVersion: PRIVACY })))
  assert.deepEqual(both.map((r) => r.status), [200, 200])
  assert.equal(both[0].body.user.id, both[1].body.user.id)
})

test('Apple: hidden email works, and deleting the account disconnects it', async () => {
  const claims = { sub: `a1-${suffix}`, email: mail('x', 'privaterelay.appleid.com'), email_verified: 'true' }
  const made = await social('APPLE', token('APPLE', claims), { privacyNoticeVersion: PRIVACY, name: 'Chidi Eze', authorizationCode: 'one-time-code' })
  assert.equal(made.status, 200)
  assert.equal(made.body.user.name, 'Chidi Eze')
  assert.equal(toApple[0].path, '/auth/token')
  assert.equal(toApple[0].form.redirect_uri, undefined)
  const secret = jwt.decode(toApple[0].form.client_secret, { complete: true })
  assert.equal(secret.header.alg, 'ES256')
  assert.equal(secret.payload.sub, 'com.nightklass.app')
  assert.equal(secret.payload.iss, 'TEAM123456')
  const link = await prisma.userIdentity.findFirst({ where: { subject: claims.sub } })
  assert.ok(link.revokeToken && !link.revokeToken.includes('apple-refresh-secret'), 'stored sealed')

  // The website's codes need its return address
  await social('APPLE', token('APPLE', { ...claims, sub: `a2-${suffix}`, email: mail('y', 'privaterelay.appleid.com'), aud: 'com.nightklass.app.web' }), { privacyNoticeVersion: PRIVACY, authorizationCode: 'code' })
  assert.equal(toApple[1].form.redirect_uri, 'https://nightklass.test/login')

  const auth = made.body.accessToken
  const remove = (body) => call('/users/me', { confirmation: 'DELETE MY ACCOUNT', ...body }, { auth, method: 'DELETE' })
  assert.equal((await remove({})).status, 401)
  assert.equal((await remove({ password: 'guess-guess' })).status, 401)
  assert.equal((await remove({ social: { provider: 'APPLE', idToken: token('APPLE', { ...claims, sub: `a2-${suffix}` }) } })).status, 401)
  assert.equal((await remove({ social: { provider: 'APPLE', idToken: token('APPLE', claims) } })).status, 200)
  assert.equal(toApple[2].path, '/auth/revoke')
  assert.equal(toApple[2].form.token, 'apple-refresh-secret')
  assert.equal(await prisma.userIdentity.count({ where: { subject: claims.sub } }), 0)
  // Coming back later is a fresh start
  assert.equal((await social('APPLE', token('APPLE', claims))).body.code, 'NEW_ACCOUNT')
})

test('someone who joined with Google can add a password by reset link', async () => {
  const email = mail('addpass')
  const { body } = await google({ sub: `g10-${suffix}`, email }, { privacyNoticeVersion: PRIVACY })
  sent.length = 0
  await call('/auth/forgot-password', { email })
  const link = /token=([\w-]+)/.exec(JSON.stringify(sent))[1]
  assert.equal((await call('/auth/reset-password', { token: link, password: 'Fresh-start-7' })).status, 200)
  assert.equal((await call('/auth/login', { email, password: 'Fresh-start-7' })).status, 200)
  assert.equal((await prisma.user.findUnique({ where: { id: body.user.id } })).hasPassword, true)
  assert.equal((await google({ sub: `g10-${suffix}`, email })).status, 200)
})
