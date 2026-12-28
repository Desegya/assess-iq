import { test, expect, type Page } from '@playwright/test'

const user = { id: 'refer-learner', name: 'Ada Obi', email: 'ada@example.test', role: 'STUDENT', organizationId: null }
const bank = { bankCode: '058', bankName: 'Guaranty Trust Bank', accountName: 'ADA OBI', ending: '6789' }
const refer = {
  enabled: true, percent: 20, friendPercent: 10, purchasesPerFriend: 1, holdDays: 14, minimumPayoutNgn: 1000,
  code: 'ADA7K2', link: 'https://nightklass.com/register?ref=ADA7K2',
  balance: { waitingKobo: 27000, availableKobo: 135000, paidKobo: 0 },
  friendCount: 3,
  friends: [
    { name: 'Tunde', joinedAt: '2026-12-20T00:00:00Z', earnedKobo: 27000, readyAt: '2099-01-03T00:00:00Z', refunded: false },
    { name: 'Chidinma', joinedAt: '2026-12-18T00:00:00Z', earnedKobo: 0, readyAt: null, refunded: false },
    { name: 'Musa', joinedAt: '2026-12-10T00:00:00Z', earnedKobo: 0, readyAt: null, refunded: true },
  ],
  payouts: [] as unknown[],
  bank: null as typeof bank | null,
}
const empty = { ...refer, balance: { waitingKobo: 0, availableKobo: 0, paidKobo: 0 }, friendCount: 0, friends: [] }

async function signedIn(page: Page, me: unknown, open = true) {
  await page.context().addCookies([{ name: 'nk_session', value: '1', domain: '127.0.0.1', path: '/' }])
  await page.addInitScript((u) => {
    localStorage.setItem('nightklass:user', JSON.stringify(u))
    localStorage.setItem('nightklass:refreshToken', 'refresh')
  }, user)
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname
    const json = path.endsWith('/auth/refresh') ? { accessToken: 'a', refreshToken: 'refresh', expiresIn: 900 }
      : path.endsWith('/auth/me') ? user
      : path.endsWith('/users/me/profile') ? { studyPathway: 'TERTIARY' }
      : path.endsWith('/referrals/open') ? { open }
      : path.endsWith('/referrals/me') ? me
      : path.endsWith('/referrals/banks') ? [{ code: '058', name: 'Guaranty Trust Bank' }, { code: '999992', name: 'OPay' }]
      : []
    return route.fulfill({ json })
  })
}
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

for (const view of ['light', 'dark', 'phone'] as const)
  test(`a learner adds a bank account and withdraws (${view})`, async ({ page }, info) => {
    if (view === 'phone') await page.setViewportSize({ width: 375, height: 800 })
    if (view === 'dark') await page.addInitScript(() => localStorage.setItem('nightklass:theme', 'dark'))
    let me: any = refer
    await signedIn(page, refer)
    await page.route('**/referrals/me', (route) => route.fulfill({ json: me }))
    await page.route('**/referrals/bank-account', (route) => {
      expect(route.request().postDataJSON()).toEqual({ bankCode: '058', accountNumber: '0123456789' })
      return route.fulfill({ json: bank })
    })
    await page.route('**/referrals/payouts', (route) => {
      me = { ...refer, bank, balance: { ...refer.balance, availableKobo: 0 }, payouts: [{ id: 'p1', amountKobo: 135000, status: 'REQUESTED', note: null, bankName: bank.bankName, account: 'Guaranty Trust Bank ••6789', createdAt: '2026-12-28T00:00:00Z', paidAt: null }] }
      return route.fulfill({ status: 201, json: { amountKobo: 135000 } })
    })
    await page.goto('/refer')
    await expect(page.getByText('Get 20% of what a friend pays')).toBeVisible()
    await expect(page.getByText('you earn about ₦270')).toBeVisible()
    await page.screenshot({ path: `test-results/refer-before-${view}-${info.project.name}.png`, fullPage: true })
    await page.getByRole('combobox', { name: /^Bank/ }).selectOption('058')
    await page.getByLabel('Account number').fill('0123456789')
    await page.getByRole('button', { name: 'Save account' }).click()
    await expect(page.getByText('Withdrawals go to ADA OBI')).toBeVisible()
    await page.getByRole('button', { name: 'Withdraw ₦1,350' }).click()
    await expect(page.getByRole('main').getByText('We have your request for ₦1,350')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Withdraw', exact: true })).toBeDisabled()
    await expect(page.getByText('Being checked')).toBeVisible()
    expect(await fits(page)).toBe(true)
    await page.screenshot({ path: `test-results/refer-after-${view}-${info.project.name}.png`, fullPage: true })
  })

test('a new learner sees only the link and how it works', async ({ page }) => {
  await signedIn(page, empty)
  await page.goto('/refer')
  await expect(page.getByText('Nobody yet.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Your money' })).toHaveCount(0)
  const share = page.getByRole('link', { name: 'Share on WhatsApp' })
  expect(decodeURIComponent((await share.getAttribute('href'))!)).toContain('get 10% off your first Premium pass: https://nightklass.com/register?ref=ADA7K2')
  await page.screenshot({ path: 'test-results/refer-empty.png', fullPage: true })
})

test('the menu shows Refer & earn only when it is open', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await signedIn(page, empty)
  await page.goto('/refer')
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Refer & earn' })).toBeVisible()
  await page.route('**/referrals/open', (route) => route.fulfill({ json: { open: false } }))
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Refer & earn' })).toBeVisible()
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Refer & earn' })).toHaveCount(0)
})

test('phones reach it from Home, which has no side menu there', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 })
  await signedIn(page, empty)
  await page.route(/api\/v1\/(study|curriculum|courses)\b/, (route) => route.fulfill({ status: 503, json: { message: 'Not in this test' } }))
  await page.goto('/dashboard')
  const more = page.getByRole('navigation', { name: 'More pages' })
  await expect(more.getByRole('link')).toHaveText(['Study Plan', 'Premium', 'Refer & earn', 'Account & privacy'])
  await more.scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'test-results/refer-home.png' })
  await more.getByRole('link', { name: 'Refer & earn' }).click()
  await expect(page.getByRole('heading', { name: 'Your invite link' })).toBeVisible()
})

test('a closed programme still lets earnings out, with no invite link', async ({ page }) => {
  await signedIn(page, { ...refer, enabled: false, code: null, link: null, bank })
  await page.goto('/refer')
  await expect(page.getByText('closed to new invites')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Your invite link' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Withdraw ₦1,350' })).toBeEnabled()
})

test('an invite is remembered from the link until sign-up', async ({ page }) => {
  let sent: any
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/referrals/invite/ADA7K2')) return route.fulfill({ json: { valid: true, name: 'Ada', friendPercent: 10 } })
    if (path.endsWith('/auth/register-student')) {
      sent = route.request().postDataJSON()
      return route.fulfill({ status: 400, json: { message: 'Stopped by the test' } })
    }
    return route.fulfill({ json: {} })
  })
  await page.goto('/register?ref=ADA7K2')
  await expect(page.getByText('Ada invited you. Sign up and get 10% off your first Premium pass.')).toBeVisible()
  await page.screenshot({ path: 'test-results/refer-register.png', fullPage: true })
  await page.goto('/')
  await page.goto('/register')
  await expect(page.getByText('Ada invited you.')).toBeVisible()
  await page.getByLabel(/name/i).first().fill('Bola Ade')
  await page.getByLabel(/email/i).first().fill('bola@example.test')
  for (const field of await page.locator('input[type=password]').all()) await field.fill('Strong-pass-123!')
  await page.locator('input[name=privacy]').last().check()
  await page.locator('form').getByRole('button', { name: /create/i }).click()
  await expect.poll(() => sent?.referralCode).toBe('ADA7K2')
})

test('a friend sees the discount before and at checkout', async ({ page }) => {
  await signedIn(page, empty)
  const benefits = { courses: null }
  await page.route('**/billing/plans', (r) => r.fulfill({ json: { paymentsEnabled: true, salesPaused: false, benefits, freeBenefits: { courses: 3 }, aiMultiplier: 4, plans: [{ id: 'MONTH', name: 'Monthly pass', priceNgn: 1500, days: 30 }] } }))
  await page.route('**/billing/me', (r) => r.fulfill({ json: { premium: false, premiumUntil: null, payments: [], friendDiscountPercent: 10 } }))
  await page.route('**/billing/access', (r) => r.fulfill({ json: { tier: 'FREE', catalogue: {}, limits: { courses: 3 }, used: {} } }))
  await page.route('**/billing/quote', (r) => r.fulfill({ json: { reference: 'nk_q', plan: 'MONTH', amountKobo: 135000, baseAmountKobo: 150000, discountKobo: 15000, friendDiscount: true, days: 30, benefits, expiresAt: '2099-01-01T00:00:00Z' } }))
  await page.goto('/premium')
  await expect(page.getByText('gives you 10% off your first pass')).toBeVisible()
  await page.getByRole('button', { name: 'Get the monthly pass' }).click()
  const review = page.getByRole('region', { name: 'Review purchase' })
  await expect(review).toContainText('Friend invite discount')
  await expect(review.getByRole('button', { name: 'Confirm and pay ₦1,350' })).toBeVisible()
})

const sale = { id: 's1', amountKobo: 135000, saleKobo: 675000, reversedAt: null, createdAt: '2026-12-01T00:00:00Z', friend: { name: 'Tunde Bello', email: 'tunde@example.test', createdAt: '2026-11-30T00:00:00Z' } }
const payout = {
  id: 'pay1', amountKobo: 135000, status: 'REQUESTED', reference: 'nkp_1', bankName: 'Guaranty Trust Bank', accountNumber: '0123456789', accountName: 'ADA OBI',
  needsOtp: false, note: null as string | null, createdAt: '2026-12-28T00:00:00Z', paidAt: null, user: { ...user, createdAt: '2026-10-01T00:00:00Z' }, friendsJoined: 3, sameBank: 1, sales: [sale],
}
async function admin(page: Page, role: string, open: () => unknown[], change: (path: string, body: any) => unknown) {
  await page.context().addCookies([{ name: 'nightklass_admin_access', value: 'browser-test-only', domain: '127.0.0.1', path: '/' }])
  await page.route('**/api/admin/**', (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/admin/', '')
    if (route.request().method() !== 'GET') return route.fulfill({ json: change(path, route.request().postDataJSON()) })
    const s = (key: string, value: unknown) => ({ key, value, default: value, overridden: false })
    return route.fulfill({
      json: path === 'auth' ? { role, user }
        : path === 'operations/summary' ? { settings: [s('referrals.enabled', false), s('referrals.percent', 20), s('referrals.friendPercent', 10), s('referrals.purchasesPerFriend', 1), s('referrals.holdDays', 14), s('referrals.minimumPayoutNgn', 1000)] }
        : path === 'referrals' ? { paystackKobo: 5000000, totals: { friendsJoined: 3, sales: 1, salesKobo: 675000, earnedKobo: 135000, requestedKobo: 135000, paidKobo: 0 }, open: open(), recent: [] }
        : [],
    })
  })
  await page.goto('/admin/referrals')
}

test('the owner changes rates, turns it on, and pays with a Paystack code', async ({ page }) => {
  const changes: any[] = []
  let current: any = payout
  await admin(page, 'OWNER', () => (current ? [current] : []), (path, body) => {
    changes.push({ path, body })
    if (path.endsWith('/approve')) return (current = { ...payout, status: 'SENDING', needsOtp: true })
    if (path.endsWith('/otp')) { current = null; return { status: 'PAID', note: null, needsOtp: false } }
    return {}
  })
  page.on('dialog', (d) => void d.accept())
  await expect(page.getByText('1 other account uses this same bank account')).toBeVisible()
  await page.screenshot({ path: 'test-results/refer-admin.png', fullPage: true })
  await page.getByLabel(/^Student earns/).fill('25')
  await page.getByLabel(/^Student earns/).locator('..').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved. New purchases use it from now on')).toBeVisible()
  await page.getByRole('button', { name: 'Turn on' }).click()
  await expect.poll(() => changes.length).toBe(2)
  await page.getByRole('button', { name: 'Approve and pay' }).click()
  await page.getByLabel('Code from Paystack').fill('123456')
  await page.getByRole('button', { name: 'Finish payment' }).click()
  await expect(page.getByText('Paid.', { exact: true })).toBeVisible()
  expect(changes).toEqual([
    { path: 'operations/settings', body: { key: 'referrals.percent', value: 25 } },
    { path: 'operations/settings', body: { key: 'referrals.enabled', value: true } },
    { path: 'referrals/payouts/pay1/approve', body: {} },
    { path: 'referrals/payouts/pay1/otp', body: { otp: '123456' } },
  ])
})

test('only the owner can pay or change rates', async ({ page }) => {
  await admin(page, 'SUPPORT', () => [payout], () => ({}))
  await expect(page.getByText('Withdrawals to check')).toBeVisible()
  await expect(page.getByRole('button', { name: /Approve|Reject|Save|Turn/ })).toHaveCount(0)
})

test('the admin proxy knows the referral paths', async ({ request }) => {
  const headers = { origin: 'http://127.0.0.1:3102' }
  for (const path of ['referrals/payouts/pay1/approve', 'referrals/payouts/pay1/reject', 'referrals/payouts/pay1/otp'])
    expect((await request.post(`/api/admin/${path}`, { headers, data: {} })).status()).toBe(401)
  expect((await request.post('/api/admin/referrals/payouts/pay1/other', { headers, data: {} })).status()).toBe(404)
})
