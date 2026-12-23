// Nightklass Premium payments against a real API and PostgreSQL, with Paystack's
// network calls stubbed. Requires the disposable kwikeval_test database (migrated).
// Never run against production.
require('reflect-metadata')
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID, createHmac } = require('node:crypto')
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
const SECRET = `sk_test_${randomUUID()}`
process.env.PAYSTACK_SECRET_KEY = SECRET

const prisma = new PrismaClient()
const suffix = randomUUID().slice(0, 8)
const PASSWORD = 'Integration-pass-1!'
const DAY = 86_400_000
let app, base
const initialized = []
const paystack = {} // reference -> transaction Paystack would report

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function call(path, token, body, method = body ? 'POST' : 'GET', headers = {}) {
  if (!token) await sleep(120)
  const res = await fetch(base + path, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      'Content-Type': 'application/json',
      ...headers,
    },
    ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  })
  const text = await res.text()
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    parsed = text
  }
  return { status: res.status, body: parsed }
}
const expectStatus = (r, status) => assert.equal(r.status, status, JSON.stringify(r.body))
const sign = (raw) => createHmac('sha512', SECRET).update(raw).digest('hex')
const webhook = (event, signature) => {
  const raw = JSON.stringify(event)
  return call('/billing/paystack/webhook', null, raw, 'POST', {
    'x-paystack-signature': signature ?? sign(raw),
  })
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

before(
  async () => {
    const { AppModule } = require('../dist/app.module')
    app = await NestFactory.create(AppModule, { logger: false, rawBody: false })
    require('../dist/configure-app').configureApp(app)
    app.get(require('../dist/modules/email/email.service').EmailService).deliver = async () => {}
    const client = app.get(require('../dist/modules/billing/paystack.client').PaystackClient)
    client.initialize = async (input) => {
      initialized.push(input)
      return { authorizationUrl: `https://checkout.paystack.test/${input.reference}` }
    }
    client.verify = async (reference) =>
      paystack[reference] ?? {
        reference,
        status: 'abandoned',
        amount: 0,
        currency: 'NGN',
        channel: null,
        paidAt: null,
      }
    await app.listen(0, '127.0.0.1')
    base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`
  },
  { timeout: 60000 },
)
after(async () => {
  if (app) await app.close()
  await prisma.$disconnect()
})

test('plans show the configured prices', async () => {
  const L = await learner('bill-plans')
  const plans = await call('/billing/plans', L.token)
  expectStatus(plans, 200)
  assert.equal(plans.body.paymentsEnabled, true)
  assert.deepEqual(
    plans.body.plans.map((p) => p.id),
    ['MONTH', 'SEMESTER'],
  )
  const me = await call('/billing/me', L.token)
  assert.equal(me.body.premium, false)
})

test('a signed webhook grants Premium once, and a second pass stacks after the first', async () => {
  const L = await learner('bill-pay')
  const reference = await checkout(L)
  const init = initialized.find((i) => i.reference === reference)
  assert.equal(init.amountKobo, 150000)
  assert.equal(init.email, L.email)
  assert.equal(init.callbackUrl, 'https://nightklass.test/premium/return')

  const event = {
    event: 'charge.success',
    data: {
      reference,
      status: 'success',
      amount: 150000,
      currency: 'NGN',
      channel: 'bank_transfer',
    },
  }
  expectStatus(await webhook(event), 200)
  expectStatus(await webhook(event), 200) // Paystack retries: must not add a second pass
  const passes = await prisma.premiumPass.findMany({ where: { userId: L.id } })
  assert.equal(passes.length, 1)
  assert.equal(Math.round((passes[0].endsAt - passes[0].startsAt) / DAY), 30)

  const confirmed = await call(`/billing/payments/${reference}`, L.token)
  expectStatus(confirmed, 200)
  assert.equal(confirmed.body.payment.status, 'SUCCESS')
  assert.equal(confirmed.body.premium, true)

  // Buying early adds days after the current pass
  const second = await checkout(L, 'SEMESTER')
  paystack[second] = {
    reference: second,
    status: 'success',
    amount: 500000,
    currency: 'NGN',
    channel: 'card',
    paidAt: new Date().toISOString(),
  }
  const viaReturn = await call(`/billing/payments/${second}`, L.token)
  assert.equal(viaReturn.body.payment.status, 'SUCCESS')
  const until = new Date(viaReturn.body.premiumUntil)
  assert.equal(Math.round((until - passes[0].startsAt) / DAY), 150)
})

test('a payment where the customer also paid the Paystack fee still grants Premium', async () => {
  const L = await learner('bill-fees')
  const reference = await checkout(L, 'SEMESTER')
  expectStatus(
    await webhook({
      event: 'charge.success',
      data: {
        reference,
        status: 'success',
        amount: 517767,
        requested_amount: 500000,
        currency: 'NGN',
        channel: 'bank',
      },
    }),
    200,
  )
  assert.equal((await prisma.payment.findUnique({ where: { reference } })).status, 'SUCCESS')

  // Fees on top of the wrong price are still refused
  const other = await checkout(L)
  await webhook({
    event: 'charge.success',
    data: {
      reference: other,
      status: 'success',
      amount: 20000,
      requested_amount: 10000,
      currency: 'NGN',
    },
  })
  assert.equal((await prisma.payment.findUnique({ where: { reference: other } })).status, 'REVIEW')
})

test('unsigned, forged or mismatched payments never grant Premium', async () => {
  const L = await learner('bill-forge')
  const reference = await checkout(L)
  const event = {
    event: 'charge.success',
    data: { reference, status: 'success', amount: 150000, currency: 'NGN' },
  }
  await webhook(event, '0'.repeat(128))
  await webhook(event, '') // missing
  const raw = JSON.stringify(event)
  await call('/billing/paystack/webhook', null, raw, 'POST', {
    'x-paystack-signature': createHmac('sha512', 'wrong').update(raw).digest('hex'),
  })
  assert.equal((await prisma.payment.findUnique({ where: { reference } })).status, 'PENDING')

  // Correctly signed but for less money
  await webhook({
    event: 'charge.success',
    data: { reference, status: 'success', amount: 100, currency: 'NGN' },
  })
  const payment = await prisma.payment.findUnique({ where: { reference } })
  assert.equal(payment.status, 'REVIEW')
  assert.equal(await prisma.premiumPass.count({ where: { userId: L.id } }), 0)

  // Someone else's reference is not visible
  const other = await learner('bill-other')
  expectStatus(await call(`/billing/payments/${reference}`, other.token), 404)
  // An abandoned checkout stays open
  const open = await checkout(L)
  assert.equal((await call(`/billing/payments/${open}`, L.token)).body.payment.status, 'PENDING')
})

test('pausing sales stops new checkouts', async () => {
  const L = await learner('bill-pause')
  const settings = app.get(
    require('../dist/modules/operations/runtime-settings.service').RuntimeSettingsService,
  )
  await prisma.runtimeSetting.upsert({
    where: { key: 'billing.salesPaused' },
    create: { key: 'billing.salesPaused', value: true },
    update: { value: true },
  })
  settings.cache = null
  try {
    const plans = await call('/billing/plans', L.token)
    assert.equal(plans.body.paymentsEnabled, false)
    expectStatus(await call('/billing/checkout', L.token, { plan: 'MONTH' }), 503)
  } finally {
    await prisma.runtimeSetting.delete({ where: { key: 'billing.salesPaused' } })
    settings.cache = null
  }
})

test('a Nightklass admin grants and ends Premium, with an audit trail', async () => {
  const A = await learner('bill-admin')
  await prisma.nightklassAdmin.create({ data: { userId: A.id, role: 'ADMIN' } })
  const L = await learner('bill-granted')
  expectStatus(
    await call(
      `/admin/nightklass/users/${L.id}/premium`,
      L.token,
      { days: 30, reason: 'Scholarship winner' },
      'PATCH',
    ),
    403,
  )

  const granted = await call(
    `/admin/nightklass/users/${L.id}/premium`,
    A.token,
    { days: 30, reason: 'Scholarship winner' },
    'PATCH',
  )
  expectStatus(granted, 200)
  assert.equal((await call('/billing/me', L.token)).body.premium, true)
  const detail = await call(`/admin/nightklass/users/${L.id}`, A.token)
  assert.equal(detail.body.premium.active, true)
  assert.equal(detail.body.premium.passes[0].note, 'Scholarship winner')

  expectStatus(
    await call(
      `/admin/nightklass/users/${L.id}/premium`,
      A.token,
      { days: 0, reason: 'Granted by mistake' },
      'PATCH',
    ),
    200,
  )
  assert.equal((await call('/billing/me', L.token)).body.premium, false)
  const actions = await prisma.nightklassAdminAudit.findMany({
    where: { resourceId: L.id },
    select: { action: true },
  })
  assert.deepEqual(actions.map((a) => a.action).sort(), ['PREMIUM_GRANTED', 'PREMIUM_REVOKED'])
})

test('duration is fixed at checkout and a verified reversal preserves other paid time', async () => {
  const L = await learner('bill-duration')
  const first = await checkout(L)
  const payment = await prisma.payment.findUniqueOrThrow({ where: { reference: first } })
  assert.equal(payment.durationDays, 30)
  const second = await checkout(L)
  const service = app.get(require('../dist/modules/billing/billing.service').BillingService)
  const tx = (reference) => ({
    reference,
    status: 'success',
    amount: 150000,
    currency: 'NGN',
    paidAt: null,
    channel: null,
  })
  await service.settle(tx(first))
  await service.settle(tx(second))
  await service.settle({ ...tx(first), status: 'reversed' })
  const passes = await prisma.premiumPass.findMany({ where: { userId: L.id, revokedAt: null } })
  assert.equal(passes.length, 1)
  assert.ok(passes[0].startsAt <= new Date())
  assert.equal(Math.round((passes[0].endsAt - passes[0].startsAt) / DAY), 30)
  assert.equal(
    (await prisma.payment.findUniqueOrThrow({ where: { reference: first } })).status,
    'REVERSED',
  )
})

test('background reconciliation grants a missed payment and corrections recover review states', async () => {
  const L = await learner('bill-recovery')
  const reference = await checkout(L)
  const service = app.get(require('../dist/modules/billing/billing.service').BillingService)
  await service.settle({
    reference,
    status: 'success',
    amount: 1,
    currency: 'NGN',
    channel: null,
    paidAt: null,
  })
  assert.equal((await prisma.payment.findUniqueOrThrow({ where: { reference } })).status, 'REVIEW')
  paystack[reference] = {
    reference,
    status: 'success',
    amount: 150000,
    currency: 'NGN',
    channel: null,
    paidAt: null,
  }
  const worker = app.get(
    require('../dist/modules/billing/billing-reconciliation.service').BillingReconciliationService,
  )
  // Isolate this worker's bounded scan from older test fixtures.
  await prisma.payment.updateMany({
    where: { reference: { not: reference } },
    data: { nextVerifyAt: new Date(Date.now() + DAY) },
  })
  await worker.run()
  assert.equal((await call('/billing/me', L.token)).body.premium, true)
})

test('owner publishes policies, grants selected free features, and concurrent course creation respects capacity', async () => {
  const A = await learner('access-owner')
  await prisma.nightklassAdmin.create({ data: { userId: A.id, role: 'OWNER' } })
  const L = await learner('access-learner')
  const api = '/admin/nightklass/monetization'
  const plans = await call(api + '/plans', A.token)
  expectStatus(plans, 200)
  const free = plans.body.plans.find((p) => p.tier === 'FREE')
  expectStatus(
    await call(
      api + '/plans/FREE',
      L.token,
      { limits: free.limits, version: free.version, reason: 'Permission check' },
      'PUT',
    ),
    403,
  )
  expectStatus(
    await call(api + `/users/${L.id}/grants`, A.token, {
      feature: 'courses',
      limit: 1,
      expiresAt: new Date(Date.now() + DAY).toISOString(),
      reason: 'Scholarship course capacity',
    }),
    201,
  )
  const responses = await Promise.all([
    call('/courses', L.token, { title: 'First course' }),
    call('/courses', L.token, { title: 'Second course' }),
  ])
  assert.deepEqual(responses.map((r) => r.status).sort(), [201, 403])
  const overview = await call('/billing/access', L.token)
  assert.equal(overview.body.limits.courses, 1)
  assert.equal(overview.body.used.courses, 1)
  const exception = overview.body.overrides[0]
  expectStatus(
    await call(
      api + `/grants/${exception.id}`,
      A.token,
      { reason: 'Scholarship exception ended' },
      'DELETE',
    ),
    200,
  )
  assert.equal((await call('/billing/access', L.token)).body.limits.courses, free.limits.courses)
})

test('a free learner adds three courses, keeps them, and is pointed to Premium for more', async () => {
  const L = await learner('free-courses')
  for (const title of ['One', 'Two', 'Three']) expectStatus(await call('/courses', L.token, { title }), 201)
  const refused = await call('/courses', L.token, { title: 'Four' })
  expectStatus(refused, 403)
  assert.equal(refused.body.message.includes('Get Premium to add more'), true)
  const plans = await call('/billing/plans', L.token)
  assert.equal(plans.body.freeBenefits.courses, 3)
  assert.equal(plans.body.benefits.courses, null)
  assert.equal(plans.body.aiMultiplier, 4)
  assert.equal((await call('/billing/access', L.token)).body.used.courses, 3)
})

test('feature allowances reserve atomically, deduplicate requests, and release definite failures', async () => {
  const A = await learner('quota-owner')
  await prisma.nightklassAdmin.create({ data: { userId: A.id, role: 'OWNER' } })
  const L = await learner('quota-learner')
  const service = app.get(
    require('../dist/modules/entitlements/entitlements.service').EntitlementsService,
  )
  await service.grant(L.id, 'lessons', 1, new Date(Date.now() + DAY), 'Test lesson allowance', A.id)
  const results = await Promise.allSettled([
    service.reserve(L.id, 'lessons', 'request-one'),
    service.reserve(L.id, 'lessons', 'request-two'),
  ])
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  const row = results.find((r) => r.status === 'fulfilled').value
  await assert.rejects(() => service.reserve(L.id, 'lessons', row.requestKey), { status: 409 })
  await service.finish(row.id, false)
  const retry = await service.reserve(L.id, 'lessons', row.requestKey)
  await service.finish(retry.id, true)
  await assert.rejects(() => service.reserve(L.id, 'lessons', 'request-three'), { status: 403 })
})

test('publishing future Premium benefits preserves a purchased pass snapshot', async () => {
  const A = await learner('snapshot-owner')
  await prisma.nightklassAdmin.create({ data: { userId: A.id, role: 'OWNER' } })
  const L = await learner('snapshot-learner')
  const service = app.get(
    require('../dist/modules/entitlements/entitlements.service').EntitlementsService,
  )
  const before = await service.policy('PREMIUM')
  const reference = await checkout(L)
  const billing = app.get(require('../dist/modules/billing/billing.service').BillingService)
  await service.publish(
    'PREMIUM',
    { ...before.limits, courses: 2 },
    before.version,
    'Publish revised course benefits',
    A.id,
  )
  try {
    await billing.settle({
      reference,
      status: 'success',
      amount: 150000,
      currency: 'NGN',
      channel: null,
      paidAt: null,
    })
    assert.equal((await service.resolve(L.id)).limits.courses, before.limits.courses)
    const current = await service.policy('PREMIUM')
    await assert.rejects(
      () =>
        service.publish('PREMIUM', current.limits, before.version, 'Reject a stale editor', A.id),
      { status: 409 },
    )
  } finally {
    const current = await service.policy('PREMIUM')
    await service.publish(
      'PREMIUM',
      before.limits,
      current.version,
      'Restore test plan policy',
      A.id,
    )
  }
})

async function owner(tag) {
  const A = await learner(tag)
  await prisma.nightklassAdmin.create({ data: { userId: A.id, role: 'OWNER' } })
  return A
}
async function offer(A, fields = {}) {
  const r = await call('/admin/nightklass/monetization/promotions', A.token, {
    code: `OFFER_${randomUUID().slice(0, 8)}`,
    kind: 'PERCENT',
    value: 25,
    startsAt: new Date(Date.now() - 1000).toISOString(),
    expiresAt: new Date(Date.now() + DAY).toISOString(),
    maxUses: 10,
    maxPerUser: 1,
    plans: [],
    targetEmails: [],
    reason: 'Integration promotional offer',
    ...fields,
  })
  expectStatus(r, 201)
  return r.body
}

test('discount quote fixes price and duration; checkout retries reuse the provider session', async () => {
  const A = await owner('discount-owner'),
    L = await learner('discount-buyer')
  const promo = await offer(A)
  const quote = await call('/billing/quote', L.token, {
    plan: 'MONTH',
    code: promo.code.toLowerCase(),
  })
  expectStatus(quote, 201)
  assert.equal(quote.body.amountKobo, 112500)
  assert.equal(quote.body.discountKobo, 37500)
  const resumed = await call('/billing/quote', L.token, { plan: 'MONTH', code: promo.code })
  assert.equal(resumed.body.reference, quote.body.reference)
  const settings = app.get(
    require('../dist/modules/operations/runtime-settings.service').RuntimeSettingsService,
  )
  await prisma.runtimeSetting.upsert({
    where: { key: 'billing.monthPriceNgn' },
    create: { key: 'billing.monthPriceNgn', value: 2500 },
    update: { value: 2500 },
  })
  settings.cache = null
  try {
    const before = initialized.length
    const first = await call('/billing/checkout', L.token, {
      plan: 'MONTH',
      reference: quote.body.reference,
    })
    const second = await call('/billing/checkout', L.token, {
      plan: 'MONTH',
      reference: quote.body.reference,
    })
    expectStatus(first, 201)
    expectStatus(second, 201)
    assert.equal(first.body.authorizationUrl, second.body.authorizationUrl)
    assert.equal(initialized.length, before + 1)
    assert.equal(initialized.at(-1).amountKobo, 112500)
  } finally {
    await prisma.runtimeSetting.delete({ where: { key: 'billing.monthPriceNgn' } })
    settings.cache = null
  }
})

test('a 100 percent offer grants Premium exactly once without contacting Paystack', async () => {
  const A = await owner('free-offer-owner'),
    L = await learner('free-offer-buyer')
  const promo = await offer(A, { value: 100, targetEmails: [L.email] })
  const quote = await call('/billing/quote', L.token, { plan: 'MONTH', code: promo.code })
  expectStatus(quote, 201)
  assert.equal(quote.body.amountKobo, 0)
  const before = initialized.length
  const body = { plan: 'MONTH', reference: quote.body.reference }
  const responses = await Promise.all([
    call('/billing/checkout', L.token, body),
    call('/billing/checkout', L.token, body),
  ])
  responses.forEach((r) => expectStatus(r, 201))
  assert.equal(initialized.length, before)
  const passes = await prisma.premiumPass.findMany({ where: { userId: L.id } })
  assert.equal(passes.length, 1)
  assert.equal(passes[0].source, 'PROMOTION')
  const confirmed = await call(`/billing/payments/${quote.body.reference}`, L.token)
  expectStatus(confirmed, 200)
  assert.equal(confirmed.body.premium, true)
})

test('the final available promotion use cannot be reserved by two buyers concurrently', async () => {
  const A = await owner('limited-owner'),
    L = await learner('limited-first'),
    M = await learner('limited-second')
  const promo = await offer(A, { maxUses: 1 })
  const rows = await Promise.all([
    call('/billing/quote', L.token, { plan: 'MONTH', code: promo.code }),
    call('/billing/quote', M.token, { plan: 'MONTH', code: promo.code }),
  ])
  assert.deepEqual(rows.map((r) => r.status).sort(), [201, 400])
})

test('offer audience, schedule, eligible plan and owner authorization are enforced', async () => {
  const A = await owner('eligibility-owner'),
    L = await learner('eligible'),
    M = await learner('ineligible')
  const promo = await offer(A, { targetEmails: [L.email], plans: ['SEMESTER'] })
  expectStatus(await call('/billing/quote', M.token, { plan: 'SEMESTER', code: promo.code }), 400)
  expectStatus(await call('/billing/quote', L.token, { plan: 'MONTH', code: promo.code }), 400)
  const future = await offer(A, {
    startsAt: new Date(Date.now() + DAY).toISOString(),
    expiresAt: new Date(Date.now() + 2 * DAY).toISOString(),
  })
  expectStatus(await call('/billing/quote', L.token, { plan: 'MONTH', code: future.code }), 400)
  expectStatus(
    await call(
      `/admin/nightklass/monetization/promotions/${promo.id}`,
      M.token,
      { enabled: false, reason: 'Unauthorized offer change' },
      'PATCH',
    ),
    403,
  )
  expectStatus(
    await call(
      `/admin/nightklass/monetization/promotions/${promo.id}`,
      A.token,
      { enabled: false, reason: 'End promotional campaign' },
      'PATCH',
    ),
    200,
  )
  expectStatus(await call('/billing/quote', L.token, { plan: 'SEMESTER', code: promo.code }), 400)
})

test('fixed naira discounts clamp to the price and an expired quote cannot start checkout', async () => {
  const A = await owner('fixed-owner'),
    L = await learner('fixed-buyer')
  const promo = await offer(A, { kind: 'FIXED', value: 200000 })
  const quote = await call('/billing/quote', L.token, { plan: 'MONTH', code: promo.code })
  assert.equal(quote.body.amountKobo, 0)
  assert.equal(quote.body.discountKobo, 150000)
  await prisma.payment.update({
    where: { reference: quote.body.reference },
    data: { quoteExpiresAt: new Date(Date.now() - 1000) },
  })
  expectStatus(
    await call('/billing/checkout', L.token, { plan: 'MONTH', reference: quote.body.reference }),
    409,
  )
  assert.equal(await prisma.premiumPass.count({ where: { userId: L.id } }), 0)
})

test('owners can recover a payment with an audit record; learners cannot', async () => {
  const A = await owner('payment-support-owner'),
    L = await learner('payment-support-buyer')
  const reference = await checkout(L)
  paystack[reference] = {
    reference,
    status: 'success',
    amount: 150000,
    currency: 'NGN',
    channel: null,
    paidAt: null,
  }
  const path = `/admin/nightklass/monetization/payments/${reference}/verify`
  expectStatus(await call(path, L.token, { reason: 'Learner must not administer payments' }), 403)
  const result = await call(path, A.token, { reason: 'Recover the reported paid purchase' })
  expectStatus(result, 201)
  assert.equal(result.body.status, 'SUCCESS')
  assert.equal((await call('/billing/me', L.token)).body.premium, true)
  assert.equal(
    await prisma.nightklassAdminAudit.count({
      where: { actorId: A.id, action: 'payment.verify', resourceId: reference },
    }),
    1,
  )
})

test('a persisted refund event survives a verification outage and retries to a targeted reversal', async () => {
  const L = await learner('durable-event-buyer')
  const reference = await checkout(L)
  const service = app.get(require('../dist/modules/billing/billing.service').BillingService)
  await service.settle({
    reference,
    status: 'success',
    amount: 150000,
    currency: 'NGN',
    channel: null,
    paidAt: null,
  })
  const client = app.get(require('../dist/modules/billing/paystack.client').PaystackClient)
  const original = client.verify
  client.verify = async () => {
    throw new Error('Simulated provider outage')
  }
  try {
    expectStatus(
      await webhook({
        event: 'refund.processed',
        data: { transaction: { reference }, amount: 150000, status: 'processed' },
      }),
      500,
    )
  } finally {
    client.verify = original
  }
  const event = await prisma.paymentEvent.findFirstOrThrow({
    where: { reference, processedAt: null },
  })
  paystack[reference] = {
    reference,
    status: 'reversed',
    amount: 150000,
    currency: 'NGN',
    channel: null,
    paidAt: null,
  }
  await prisma.paymentEvent.updateMany({
    where: { id: { not: event.id } },
    data: { nextAttemptAt: new Date(Date.now() + DAY) },
  })
  const worker = app.get(
    require('../dist/modules/billing/billing-reconciliation.service').BillingReconciliationService,
  )
  await worker.run()
  assert.ok((await prisma.paymentEvent.findUniqueOrThrow({ where: { id: event.id } })).processedAt)
  assert.equal(
    (await prisma.payment.findUniqueOrThrow({ where: { reference } })).status,
    'REVERSED',
  )
  assert.equal((await call('/billing/me', L.token)).body.premium, false)
})
