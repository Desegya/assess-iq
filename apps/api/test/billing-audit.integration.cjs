// Audit reproductions: assertions document CURRENT behaviour, including defects.
// Not remediation acceptance tests. No real provider calls or charges.
// Nightklass Premium payments against a real API and PostgreSQL, with Paystack's
// network calls stubbed. Requires the disposable kwikeval_test database (migrated).
// Never run against production.
require('reflect-metadata')
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID, createHmac } = require('node:crypto')
const { NestFactory } = require('@nestjs/core')
const { PrismaClient } = require('../../../packages/db/generated/client')
if (!process.env.DATABASE_URL || new URL(process.env.DATABASE_URL).pathname !== '/kwikeval_test') throw new Error('Use disposable database kwikeval_test')
process.env.JWT_SECRET = randomUUID() + randomUUID()
process.env.JWT_REFRESH_SECRET = randomUUID() + randomUUID()
process.env.OPENAI_API_KEY = 'test-only-not-a-real-key'
process.env.R2_ACCESS_KEY_ID = ''
process.env.R2_ENDPOINT = ''
process.env.NIGHTKLASS_URL = 'https://nightklass.test'
const SECRET = `sk_test_${randomUUID()}`
process.env.PAYSTACK_SECRET_KEY = SECRET

const prisma = new PrismaClient()
const suffix = randomUUID().slice(0, 8)
const PASSWORD = 'Integration-pass-1!'
const DAY = 86_400_000
let app, base
const initialized = []
const paystack = {} // reference -> transaction Paystack would report

const sleep = ms => new Promise(r => setTimeout(r, ms))
async function call(path, token, body, method = body ? 'POST' : 'GET', headers = {}) {
  if (!token) await sleep(120)
  const res = await fetch(base + path, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json', ...headers },
    ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  })
  const text = await res.text()
  let parsed; try { parsed = JSON.parse(text) } catch { parsed = text }
  return { status: res.status, body: parsed }
}
const expectStatus = (r, status) => assert.equal(r.status, status, JSON.stringify(r.body))
const sign = raw => createHmac('sha512', SECRET).update(raw).digest('hex')
const webhook = (event, signature) => {
  const raw = JSON.stringify(event)
  return call('/billing/paystack/webhook', null, raw, 'POST', { 'x-paystack-signature': signature ?? sign(raw) })
}

async function learner(tag) {
  const email = `${tag}-${suffix}@mail.test`
  const r = await call('/auth/register-student', null, { name: tag, email, password: PASSWORD })
  expectStatus(r, 201)
  const user = await prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true } })
  return { token: r.body.accessToken, id: user.id, email }
}
async function checkout(L, plan = 'MONTH') {
  const r = await call('/billing/checkout', L.token, { plan })
  expectStatus(r, 201)
  return r.body.reference
}

before(async () => {
  const { AppModule } = require('../dist/app.module')
  app = await NestFactory.create(AppModule, { logger: false, rawBody: false })
  require('../dist/configure-app').configureApp(app)
  app.get(require('../dist/modules/email/email.service').EmailService).deliver = async () => {}
  const client = app.get(require('../dist/modules/billing/paystack.client').PaystackClient)
  client.initialize = async input => {
    initialized.push(input)
    return { authorizationUrl: `https://checkout.paystack.test/${input.reference}` }
  }
  client.verify = async reference => paystack[reference] ?? { reference, status: 'abandoned', amount: 0, currency: 'NGN', channel: null, paidAt: null }
  await app.listen(0, '127.0.0.1')
  base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`
}, { timeout: 60000 })
after(async () => {
  if (app) await app.close()
  await prisma.$disconnect()
})

const success = (reference, extra = {}) => ({ reference, status: 'success', amount: 150000, currency: 'NGN', channel: 'card', paidAt: new Date().toISOString(), ...extra })
const billing = () => app.get(require('../dist/modules/billing/billing.service').BillingService)
const client = () => app.get(require('../dist/modules/billing/paystack.client').PaystackClient)
const settings = () => app.get(require('../dist/modules/operations/runtime-settings.service').RuntimeSettingsService)
async function override(key, value, fn) {
  const previous = await prisma.runtimeSetting.findUnique({ where: { key } })
  await prisma.runtimeSetting.upsert({ where: { key }, create: { key, value }, update: { value } })
  settings().cache = null
  try { return await fn() } finally {
    if (previous) await prisma.runtimeSetting.update({ where: { key }, data: { value: previous.value } })
    else await prisma.runtimeSetting.delete({ where: { key } })
    settings().cache = null
  }
}

test('AUDIT: pass duration changes between checkout and fulfilment', async () => {
  const L = await learner('audit-duration')
  let reference
  await override('billing.monthDays', 30, async () => { reference = await checkout(L) })
  await override('billing.monthDays', 7, async () => {
    await billing().settle(success(reference))
  })
  const pass = await prisma.premiumPass.findUniqueOrThrow({ where: { paymentId: (await prisma.payment.findUniqueOrThrow({ where: { reference } })).id } })
  assert.equal((pass.endsAt - pass.startsAt) / DAY, 7) // sold as 30; fulfilled as 7
})

test('AUDIT: refunded payment stays successful and its Premium pass stays active', async () => {
  const L = await learner('audit-refund')
  const reference = await checkout(L)
  await billing().settle(success(reference))
  expectStatus(await webhook({ event: 'refund.processed', data: { transaction: { reference }, amount: 150000, status: 'processed' } }), 200)
  assert.equal((await prisma.payment.findUniqueOrThrow({ where: { reference } })).status, 'SUCCESS')
  assert.equal((await call('/billing/me', L.token)).body.premium, true)
})

test('AUDIT: even an explicitly verified reversal cannot update an already-successful payment', async () => {
  const L = await learner('audit-reversal')
  const reference = await checkout(L)
  await billing().settle(success(reference))
  await billing().settle(success(reference, { status: 'reversed' }))
  assert.equal((await call('/billing/me', L.token)).body.premium, true)
  assert.equal((await prisma.payment.findUniqueOrThrow({ where: { reference } })).status, 'SUCCESS')
})

test('AUDIT: success after failure is silently ignored', async () => {
  const L = await learner('audit-late-success')
  const reference = await checkout(L)
  await billing().settle(success(reference, { status: 'failed' }))
  expectStatus(await webhook({ event: 'charge.success', data: success(reference) }), 200)
  assert.equal((await prisma.payment.findUniqueOrThrow({ where: { reference } })).status, 'FAILED')
  assert.equal((await call('/billing/me', L.token)).body.premium, false)
})

test('AUDIT: a mismatched event permanently prevents a later matching settlement', async () => {
  const L = await learner('audit-mismatch')
  const reference = await checkout(L)
  await billing().settle(success(reference, { amount: 100 }))
  await billing().settle(success(reference))
  assert.equal((await prisma.payment.findUniqueOrThrow({ where: { reference } })).status, 'FAILED')
  assert.equal((await call('/billing/me', L.token)).body.premium, false)
})

test('AUDIT: opening payment history does not reconcile a paid pending transaction', async () => {
  const L = await learner('audit-history')
  const reference = await checkout(L)
  paystack[reference] = success(reference)
  const history = await call('/billing/me', L.token)
  assert.equal(history.body.premium, false)
  assert.equal(history.body.payments[0].status, 'PENDING')
  assert.equal((await call(`/billing/payments/${reference}`, L.token)).body.premium, true)
})

test('AUDIT: initialization timeout leaves an unresolved pending record; retry creates another reference', async () => {
  const L = await learner('audit-timeout')
  const original = client().initialize
  client().initialize = async () => { throw new (require('@nestjs/common').ServiceUnavailableException)('simulated timeout') }
  try { expectStatus(await call('/billing/checkout', L.token, { plan: 'MONTH' }), 503) }
  finally { client().initialize = original }
  await checkout(L)
  const rows = await prisma.payment.findMany({ where: { userId: L.id } })
  assert.equal(rows.length, 2)
  assert.ok(rows.every(p => p.status === 'PENDING'))
})

test('AUDIT: repeated checkout requests create separate payable purchases', async () => {
  const L = await learner('audit-duplicate-checkout')
  const references = await Promise.all([checkout(L), checkout(L)])
  assert.notEqual(references[0], references[1])
  await Promise.all(references.map(reference => billing().settle(success(reference))))
  assert.equal(await prisma.premiumPass.count({ where: { userId: L.id } }), 2)
})

test('AUDIT: a price change after plans load charges the new price without quote acceptance', async () => {
  const L = await learner('audit-price')
  await override('billing.monthPriceNgn', 1500, async () => {
    assert.equal((await call('/billing/plans', L.token)).body.plans[0].priceNgn, 1500)
    await override('billing.monthPriceNgn', 2500, async () => {
      const reference = await checkout(L)
      assert.equal(initialized.find(i => i.reference === reference).amountKobo, 250000)
    })
  })
})

test('AUDIT: currently documented Paystack-Signature delivery is acknowledged but not processed', async () => {
  const L = await learner('audit-provider-format')
  const reference = await checkout(L)
  const raw = JSON.stringify({ event: 'charge.success', data: success(reference) })
  const secret = 'whsec_audit_only_not_a_real_secret'
  const timestamp = String(Math.floor(Date.now() / 1000))
  // Legitimate fixture using the provider-documented signing format, not a bypass probe.
  const signature = createHmac('sha512', secret).update(timestamp + '.').update(raw).digest('hex')
  const previous = process.env.PAYSTACK_WEBHOOK_SECRET
  process.env.PAYSTACK_WEBHOOK_SECRET = secret
  try {
    const r = await call('/billing/paystack/webhook', null, raw, 'POST', { 'paystack-signature': `t=${timestamp},v1=whk_audit:${signature}` })
    expectStatus(r, 200)
    assert.deepEqual(r.body, { ok: false })
    assert.equal((await prisma.payment.findUniqueOrThrow({ where: { reference } })).status, 'PENDING')
  } finally {
    if (previous === undefined) delete process.env.PAYSTACK_WEBHOOK_SECRET
    else process.env.PAYSTACK_WEBHOOK_SECRET = previous
  }
})

test('CONTROL: concurrent callback and duplicate deliveries grant exactly one pass', async () => {
  const L = await learner('audit-race')
  const reference = await checkout(L)
  paystack[reference] = success(reference)
  const event = { event: 'charge.success', data: success(reference) }
  const results = await Promise.all([webhook(event), webhook(event), call(`/billing/payments/${reference}`, L.token)])
  results.forEach(r => expectStatus(r, 200))
  assert.equal(await prisma.premiumPass.count({ where: { userId: L.id } }), 1)
})

test('CONTROL: simultaneous different purchases stack without overlap', async () => {
  const L = await learner('audit-stack')
  const references = await Promise.all([checkout(L), checkout(L), checkout(L)])
  await Promise.all(references.map(reference => billing().settle(success(reference))))
  const passes = await prisma.premiumPass.findMany({ where: { userId: L.id }, orderBy: { startsAt: 'asc' } })
  assert.equal(passes.length, 3)
  assert.equal(+passes[0].endsAt, +passes[1].startsAt)
  assert.equal(+passes[1].endsAt, +passes[2].startsAt)
})

test('CONTROL: settlement failure rolls back the paid status and a retry recovers', async () => {
  const L = await learner('audit-rollback')
  const reference = await checkout(L)
  await assert.rejects(() => billing().settle(success(reference, { paidAt: 'invalid-date' })))
  assert.equal((await prisma.payment.findUniqueOrThrow({ where: { reference } })).status, 'PENDING')
  assert.equal(await prisma.premiumPass.count({ where: { userId: L.id } }), 0)
  await billing().settle(success(reference))
  assert.equal(await prisma.premiumPass.count({ where: { userId: L.id } }), 1)
})

test('CONTROL: sales pause does not prevent an earlier checkout from settling', async () => {
  const L = await learner('audit-pause-settle')
  const reference = await checkout(L)
  await override('billing.salesPaused', true, async () => {
    await billing().settle(success(reference))
    assert.equal((await call('/billing/me', L.token)).body.premium, true)
  })
})

test('AUDIT: missing provider key still creates a pending payment before returning an error', async () => {
  const L = await learner('audit-unconfigured')
  const original = client().initialize
  const previous = process.env.PAYSTACK_SECRET_KEY
  delete process.env.PAYSTACK_SECRET_KEY
  delete client().initialize // use the real client, which rejects before any network call
  try {
    assert.equal((await call('/billing/plans', L.token)).body.paymentsEnabled, false)
    expectStatus(await call('/billing/checkout', L.token, { plan: 'MONTH' }), 503)
    assert.equal(await prisma.payment.count({ where: { userId: L.id, status: 'PENDING' } }), 1)
  } finally {
    process.env.PAYSTACK_SECRET_KEY = previous
    client().initialize = original
  }
})

test('CONTROL: future, expired and revoked passes do not activate Premium', async () => {
  const L = await learner('audit-expiry')
  const now = Date.now()
  await prisma.premiumPass.create({ data: { userId: L.id, source: 'ADMIN', startsAt: new Date(now - 2 * DAY), endsAt: new Date(now - DAY) } })
  const future = await prisma.premiumPass.create({ data: { userId: L.id, source: 'ADMIN', startsAt: new Date(now + DAY), endsAt: new Date(now + 2 * DAY) } })
  assert.equal(await billing().isActive(L.id), false)
  assert.equal((await call('/billing/me', L.token)).body.premium, false)
  await prisma.premiumPass.update({ where: { id: future.id }, data: { startsAt: new Date(now - 1000) } })
  assert.equal(await billing().isActive(L.id), true)
  await prisma.premiumPass.update({ where: { id: future.id }, data: { revokedAt: new Date() } })
  assert.equal(await billing().isActive(L.id), false)
})

test('CONTROL: checkout validation rejects unsupported plans and non-learner products', async () => {
  const L = await learner('audit-validation')
  expectStatus(await call('/billing/checkout', L.token, { plan: 'YEAR' }), 400)
  expectStatus(await call('/billing/checkout', L.token, { plan: 'MONTH', amountKobo: 1 }), 400)
  await assert.rejects(() => billing().checkout({ id: L.id, organizationId: 'school', role: 'STUDENT' }, 'MONTH'), { status: 403 })
  await assert.rejects(() => billing().checkout({ id: L.id, organizationId: null, role: 'TEACHER' }, 'MONTH'), { status: 403 })
  assert.equal(await prisma.payment.count({ where: { userId: L.id } }), 0)
})

test('CONTROL: purchasing Premium raises the actual AI allowance and revoking it removes that allowance', async () => {
  const L = await learner('audit-ai-entitlement')
  const { AiQuotaService } = require('../dist/modules/ai/ai-quota.service')
  const values = { 'ai.paused': false, 'ai.globalDailyBudgetUsd': 10000, 'ai.userDailyBudgetUsd': 0.05, 'ai.adminDailyBudgetUsd': 1, 'ai.userDailyRequests': 200, 'ai.premiumDailyBudgetUsd': 2, 'ai.premiumDailyRequests': 1000 }
  const quota = new AiQuotaService(prisma, { get: async key => values[key] })
  const input = { userId: L.id, action: 'GENERATE_SUMMARY', estimateUsd: 0.1 }
  await assert.rejects(() => quota.reserve(input), { status: 429 })
  const reference = await checkout(L)
  await billing().settle(success(reference))
  const reservation = await quota.reserve(input)
  assert.ok(reservation)
  await prisma.premiumPass.updateMany({ where: { userId: L.id }, data: { revokedAt: new Date() } })
  await assert.rejects(() => quota.reserve(input), { status: 429 })
})

test('AUDIT: a burst of valid webhook deliveries shares the anonymous per-IP rate limit', async () => {
  const L = await learner('audit-webhook-burst')
  const reference = await checkout(L)
  await sleep(1100)
  const event = { event: 'charge.success', data: success(reference) }
  const responses = await Promise.all(Array.from({ length: 25 }, () => webhook(event)))
  assert.ok(responses.some(r => r.status === 200))
  assert.ok(responses.some(r => r.status === 429))
  assert.equal(await prisma.premiumPass.count({ where: { userId: L.id } }), 1)
})
