// Refer and earn against a real API and PostgreSQL, with Paystack's network calls stubbed.
// Requires the disposable kwikeval_test database (migrated). Never run against production.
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
Object.assign(process.env, { REFERRALS_ENABLED: 'true' })

const prisma = new PrismaClient()
const suffix = randomUUID().slice(0, 8)
const PASSWORD = 'Integration-pass-1!'
let app, base, client, billing, referrals, settings, Rejected, owner
const transfers = {} // reference -> what Paystack holds
let onTransfer // what happens when we ask Paystack to pay
const sent = []

async function call(path, token, body, method = body ? 'POST' : 'GET', headers = {}) {
  if (!token) await new Promise((r) => setTimeout(r, 120))
  const res = await fetch(base + path, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json', ...headers },
    ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  })
  const text = await res.text()
  let parsed
  try { parsed = JSON.parse(text) } catch { parsed = text }
  return { status: res.status, body: parsed }
}
const ok = (r, status = 200) => (assert.equal(r.status, status, JSON.stringify(r.body)), r.body)
async function learner(tag, referralCode, email = `${tag}-${suffix}@mail.test`) {
  const r = ok(await call('/auth/register-student', null, { name: `${tag} Test`, email, password: PASSWORD, ...(referralCode ? { referralCode } : {}) }), 201)
  const user = await prisma.user.update({ where: { email }, data: { emailVerifiedAt: new Date() } })
  return { token: r.accessToken, id: user.id, email }
}
const me = async (L) => ok(await call('/referrals/me', L.token))
async function buy(L, plan = 'MONTH') {
  const quote = ok(await call('/billing/quote', L.token, { plan }), 201)
  ok(await call('/billing/checkout', L.token, { plan, reference: quote.reference }), 201)
  await billing.settle({ reference: quote.reference, status: 'success', amount: quote.amountKobo, currency: 'NGN', channel: 'card', paidAt: null })
  return quote
}
const mature = (L) => prisma.referralEarning.updateMany({ where: { referrerId: L.id }, data: { availableAt: new Date(Date.now() - 1000) } })
const setting = async (key, value) => {
  await prisma.runtimeSetting.upsert({ where: { key }, create: { key, value }, update: { value } })
  settings.cache = null
}
/** A referrer with this many paid friends whose money is ready, and a bank account. */
async function earner(tag, plans = ['SEMESTER']) {
  const L = await learner(tag)
  const { code } = await me(L)
  const quotes = []
  for (const [i, plan] of plans.entries()) quotes.push(await buy(await learner(`${tag}-f${i}`, code), plan))
  await mature(L)
  ok(await call('/referrals/bank-account', L.token, { bankCode: '058', accountNumber: '0123456789' }, 'PUT'))
  return { ...L, quotes }
}
const requestPayout = async (L) => ok(await call('/referrals/payouts', L.token, {}, 'POST'), 201)
const approve = (id, who = owner) => call(`/admin/nightklass/referrals/payouts/${id}/approve`, who.token, {}, 'POST')
const row = (id) => prisma.referralPayout.findUniqueOrThrow({ where: { id } })

before(async () => {
  const { AppModule } = require('../dist/app.module')
  app = await NestFactory.create(AppModule, { logger: false, rawBody: false })
  require('../dist/configure-app').configureApp(app)
  app.get(require('../dist/modules/email/email.service').EmailService).deliver = async () => {}
  const paystack = require('../dist/modules/billing/paystack.client')
  Rejected = paystack.PaystackRejected
  client = app.get(paystack.PaystackClient)
  client.initialize = async (i) => ({ authorizationUrl: `https://checkout.paystack.test/${i.reference}` })
  client.banks = async () => [{ code: '058', name: 'GTBank' }]
  client.accountName = async (_b, n) => { if (n === '0000000000') throw new Rejected(422, 'Could not resolve account name'); return 'ADA TEST' }
  client.createRecipient = async () => 'RCP_test'
  client.balanceKobo = async () => 5_000_000
  client.verifyTransfer = async (ref) => { if (!transfers[ref]) throw new Rejected(404, 'Transfer not found'); return transfers[ref] }
  client.transfer = async (input) => { sent.push(input); return onTransfer(input) }
  billing = app.get(require('../dist/modules/billing/billing.service').BillingService)
  referrals = app.get(require('../dist/modules/referrals/referrals.service').ReferralsService)
  settings = app.get(require('../dist/modules/operations/runtime-settings.service').RuntimeSettingsService)
  await prisma.runtimeSetting.deleteMany({ where: { key: { startsWith: 'referrals.' } } })
  await app.listen(0, '127.0.0.1')
  base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`
  owner = await learner('owner')
  await prisma.nightklassAdmin.create({ data: { userId: owner.id, role: 'OWNER' } })
}, { timeout: 60000 })
after(async () => {
  await prisma.runtimeSetting.deleteMany({ where: { key: { startsWith: 'referrals.' } } })
  if (app) await app.close()
  await prisma.$disconnect()
})
const pay = (status) => (i) => (transfers[i.reference] = { status, amount: i.amountKobo, transferCode: 'TRF_1' })

test('an invited friend pays less once, and the inviter earns once, after the waiting days', async () => {
  const A = await learner('ada')
  const { code, link } = await me(A)
  assert.equal(link, `https://nightklass.test/register?ref=${code}`)
  assert.equal((await me(A)).code, code)
  assert.deepEqual(ok(await call(`/referrals/invite/${code.toLowerCase()}`)), { valid: true, name: 'ada', friendPercent: 10 })
  assert.deepEqual(ok(await call('/referrals/invite/NOPE')), { valid: false })
  const B = await learner('bola', code.toLowerCase())
  assert.equal(ok(await call('/billing/me', B.token)).friendDiscountPercent, 10)
  const first = await buy(B)
  assert.deepEqual([first.amountKobo, first.discountKobo, first.friendDiscount], [135000, 15000, true])
  let mine = await me(A)
  assert.deepEqual([mine.balance.waitingKobo, mine.balance.availableKobo], [27000, 0])
  assert.equal(mine.friends[0].name, 'bola')
  assert.ok(!JSON.stringify(mine).includes(B.email))
  const second = await buy(B)
  assert.equal(second.amountKobo, 150000)
  assert.equal((await me(A)).balance.waitingKobo, 27000)
  await mature(A)
  assert.equal((await me(A)).balance.availableKobo, 27000)
  ok(await call('/referrals/bank-account', A.token, { bankCode: '058', accountNumber: '0123456789' }, 'PUT'))
  assert.match(JSON.stringify((await call('/referrals/payouts', A.token, {}, 'POST')).body), /1,000/)
})

test('two notifications for one sale at once earn once', async () => {
  const A = await learner('race'); const { code } = await me(A)
  const B = await learner('race-f', code)
  const q = ok(await call('/billing/quote', B.token, { plan: 'MONTH' }), 201)
  ok(await call('/billing/checkout', B.token, { plan: 'MONTH', reference: q.reference }), 201)
  const tx = { reference: q.reference, status: 'success', amount: q.amountKobo, currency: 'NGN', channel: null, paidAt: null }
  await Promise.all([billing.settle(tx), billing.settle(tx), billing.settle(tx)])
  assert.equal(await prisma.referralEarning.count({ where: { referrerId: A.id } }), 1)
})

test('refunds: before approval blocks it, after payment is recovered from later earnings', async () => {
  await setting('referrals.minimumPayoutNgn', 500)
  onTransfer = pay('success')
  const A = await earner('refund2', ['SEMESTER'])
  const p = await requestPayout(A)
  const back = { reference: A.quotes[0].reference, status: 'reversed', amount: 450000, currency: 'NGN', channel: null, paidAt: null }
  await billing.settle(back); await billing.settle(back)
  ok(await approve(p.id), 409)
  assert.equal((await row(p.id)).status, 'REQUESTED')
  ok(await call(`/admin/nightklass/referrals/payouts/${p.id}/reject`, owner.token, { reason: 'The sale was refunded' }, 'POST'))
  assert.equal((await me(A)).balance.availableKobo, 0)
  assert.equal((await me(A)).friends[0].refunded, true)

  const C = await earner('refund3', ['SEMESTER'])
  assert.equal(ok(await approve((await requestPayout(C)).id)).status, 'PAID')
  await billing.settle({ ...back, reference: C.quotes[0].reference })
  assert.equal((await me(C)).balance.availableKobo, 0)
  await buy(await learner('refund3-again', (await me(C)).code), 'SEMESTER')
  await mature(C)
  assert.equal((await me(C)).balance.availableKobo, 0) // 90,000 earned makes up for 90,000 paid out
  await prisma.runtimeSetting.delete({ where: { key: 'referrals.minimumPayoutNgn' } }); settings.cache = null
})

test('rates come from admin settings, apply to new sales only, and off stops new earnings but not withdrawals', async () => {
  const save = (key, value, who = owner) => call('/admin/nightklass/operations/settings', who.token, { key, value }, 'PUT')
  const A = await learner('rates'); const { code } = await me(A)
  ok(await save('referrals.percent', 30, A), 403)
  const B = await learner('rates-f1', code); await buy(B) // 270
  ok(await save('referrals.percent', 30)); ok(await save('referrals.friendPercent', 0)); ok(await save('referrals.purchasesPerFriend', 2))
  ok(await save('referrals.percent', 80), 400); ok(await save('referrals.percent', 12.5), 400)
  const C = await learner('rates-f2', code)
  assert.equal(ok(await call('/billing/me', C.token)).friendDiscountPercent, null)
  assert.equal((await buy(C)).amountKobo, 150000) // earns 450
  await buy(C); await buy(C) // second earns 450, third nothing
  const earned = (await prisma.referralEarning.findMany({ where: { referrerId: A.id }, orderBy: { createdAt: 'asc' } })).map((e) => e.amountKobo)
  assert.deepEqual(earned, [27000, 45000, 45000])
  ok(await save('referrals.enabled', false))
  const D = await learner('rates-f3', code)
  assert.equal(await prisma.referral.count({ where: { friendId: D.id } }), 0)
  await buy(B)
  assert.equal(await prisma.referralEarning.count({ where: { referrerId: A.id } }), 3)
  await mature(A)
  ok(await call('/referrals/bank-account', A.token, { bankCode: '058', accountNumber: '1111111111' }, 'PUT'))
  onTransfer = pay('success')
  assert.equal(ok(await approve((await requestPayout(A)).id)).status, 'PAID')
  await prisma.runtimeSetting.deleteMany({ where: { key: { startsWith: 'referrals.' } } }); settings.cache = null
})

test('no self-invites, late claims, second inviters or free-pass earnings; a new student can type the code at checkout', async () => {
  const A = await learner('self', undefined, `self.${suffix}@gmail.com`); const { code } = await me(A)
  const twin = await learner('twin', code, `self${suffix}+2@gmail.com`)
  assert.equal(await prisma.referral.count({ where: { friendId: twin.id } }), 0)
  const quote = (L, c) => call('/billing/quote', L.token, { plan: 'MONTH', code: c })
  ok(await quote(A, code), 400); ok(await quote(twin, code), 400)
  const late = await learner('late')
  await prisma.user.update({ where: { id: late.id }, data: { createdAt: new Date(Date.now() - 8 * 86400000) } })
  ok(await quote(late, code), 400)
  const fresh = await learner('fresh')
  const q = ok(await quote(fresh, ` ${code.toLowerCase()} `), 201)
  assert.equal(q.amountKobo, 135000)
  const other = await learner('other-inviter')
  ok(await quote(fresh, (await me(other)).code), 400)
  // A 100% promotion is not a sale
  await prisma.promotion.create({ data: { code: `FREE${suffix}`.toUpperCase(), kind: 'PERCENT', value: 100, startsAt: new Date(0), expiresAt: new Date(Date.now() + 1e8), maxUses: 9, plans: [], userIds: [], createdById: owner.id } })
  const free = ok(await quote(fresh, `FREE${suffix}`), 201)
  ok(await call('/billing/checkout', fresh.token, { plan: 'MONTH', reference: free.reference }), 201)
  assert.equal(await prisma.referralEarning.count({ where: { referrerId: A.id } }), 0)
  assert.equal((await buy(fresh)).amountKobo, 135000) // still their first purchase
  assert.equal(await prisma.referralEarning.count({ where: { referrerId: A.id } }), 1)
})

test('asking for the money: needs a confirmed email, a real account, and only one at a time', async () => {
  const A = await earner('ask', ['SEMESTER', 'SEMESTER'])
  ok(await call('/referrals/bank-account', A.token, { bankCode: '999', accountNumber: '0123456789' }, 'PUT'), 429)
  await prisma.user.update({ where: { id: A.id }, data: { emailVerifiedAt: null } })
  ok(await call('/referrals/payouts', A.token, {}, 'POST'), 400)
  await prisma.user.update({ where: { id: A.id }, data: { emailVerifiedAt: new Date() } })
  const tries = await Promise.all([1, 2, 3].map(() => call('/referrals/payouts', A.token, {}, 'POST')))
  assert.deepEqual(tries.map((t) => t.status).sort(), [201, 409, 409])
  assert.equal((await me(A)).balance.availableKobo, 0)
  assert.ok(!JSON.stringify(await me(A)).includes('0123456789'))
})

test('paying: owner only, never twice, and unclear answers are checked instead of resent', async () => {
  const A = await earner('pay', ['SEMESTER', 'SEMESTER'])
  const p = await requestPayout(A); assert.equal(p.amountKobo, 180000)
  const staff = await learner('staff'); await prisma.nightklassAdmin.create({ data: { userId: staff.id, role: 'ADMIN' } })
  ok(await approve(p.id, A), 403); ok(await approve(p.id, staff), 403)
  assert.ok(!JSON.stringify(ok(await call('/admin/nightklass/referrals', staff.token))).includes('0123456789'))
  const view = ok(await call('/admin/nightklass/referrals', owner.token))
  const open = view.open.find((o) => o.id === p.id)
  assert.equal(view.paystackKobo, 5_000_000); assert.equal(open.accountNumber, '0123456789'); assert.equal(open.sales.length, 2); assert.ok(open.sameBank >= 1)

  // The connection drops after Paystack got the request
  sent.length = 0
  onTransfer = (i) => { pay('pending')(i); throw new Error('timeout') }
  const both = await Promise.all([approve(p.id), approve(p.id)])
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409])
  assert.equal(sent.length, 1)
  assert.equal((await row(p.id)).status, 'SENDING')
  const { reference } = await row(p.id)
  await referrals.checkPayout(reference); assert.equal((await row(p.id)).status, 'SENDING')
  transfers[reference].status = 'success'
  await prisma.referralPayout.update({ where: { id: p.id }, data: { nextCheckAt: new Date(0) } })
  await referrals.checkSending()
  assert.equal((await row(p.id)).status, 'PAID')
  assert.equal((await me(A)).balance.paidKobo, 180000)

  // The bank returns it later, reported by a signed webhook
  transfers[reference].status = 'reversed'
  const raw = JSON.stringify({ event: 'transfer.reversed', data: { reference, amount: 180000, status: 'reversed' } })
  ok(await call('/billing/paystack/webhook', null, raw, 'POST', { 'x-paystack-signature': 'a'.repeat(128) }), 401)
  assert.equal((await row(p.id)).status, 'PAID')
  ok(await call('/billing/paystack/webhook', null, raw, 'POST', { 'x-paystack-signature': createHmac('sha512', SECRET).update(raw).digest('hex') }))
  assert.equal((await row(p.id)).status, 'FAILED')
  assert.equal((await me(A)).balance.availableKobo, 180000)
})

test('Paystack refusing, losing or asking for a code', async () => {
  const A = await earner('refuse', ['SEMESTER', 'SEMESTER'])
  const p = await requestPayout(A)
  onTransfer = () => { throw new Rejected(400, 'Your balance is not enough to fulfil this request') }
  const refused = ok(await approve(p.id))
  assert.equal(refused.status, 'REQUESTED'); assert.match(refused.note, /not enough/)
  assert.equal((await me(A)).payouts[0].note, null) // the learner is not shown our balance

  onTransfer = () => { throw new Error('timeout') } // never arrived
  assert.equal(ok(await approve(p.id)).status, 'SENDING')
  const { reference } = await row(p.id)
  await referrals.checkPayout(reference); assert.equal((await row(p.id)).status, 'SENDING') // too early to say
  await prisma.referralPayout.update({ where: { id: p.id }, data: { decidedAt: new Date(Date.now() - 11 * 60000) } })
  await referrals.checkPayout(reference); assert.equal((await row(p.id)).status, 'REQUESTED')

  onTransfer = pay('otp')
  const waiting = ok(await approve(p.id)); assert.equal(waiting.needsOtp, true)
  assert.equal((await row(p.id)).reference, reference) // same reference on every try
  client.finalizeTransfer = async (_c, otp) => { if (otp !== '123456') throw new Rejected(400, 'Invalid OTP'); transfers[reference].status = 'success' }
  ok(await call(`/admin/nightklass/referrals/payouts/${p.id}/otp`, owner.token, { otp: '000000' }, 'POST'), 400)
  assert.equal(ok(await call(`/admin/nightklass/referrals/payouts/${p.id}/otp`, owner.token, { otp: '123456' }, 'POST')).status, 'PAID')
  assert.ok((await prisma.nightklassAdminAudit.count({ where: { resourceId: p.id } })) >= 4)
})

test('export includes earnings; deleting the account removes bank details and cancels an unpaid withdrawal', async () => {
  const A = await earner('leave', ['SEMESTER', 'SEMESTER'])
  const p = await requestPayout(A)
  const data = ok(await call('/users/me/export', A.token))
  assert.equal(data.referralEarnings.length, 2); assert.equal(data.referralBankAccount[0].accountNumber, '0123456789')
  ok(await call('/users/me', A.token, { password: PASSWORD, confirmation: 'DELETE MY ACCOUNT' }, 'DELETE'))
  assert.equal((await row(p.id)).status, 'REJECTED')
  assert.equal(await prisma.referralBankAccount.count({ where: { userId: A.id } }), 0)
})
