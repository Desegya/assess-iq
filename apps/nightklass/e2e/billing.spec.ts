import { test, expect, type Page } from '@playwright/test'
const user = {
  id: 'billing-learner',
  name: 'Billing Learner',
  email: 'billing@example.test',
  role: 'STUDENT',
  organizationId: null,
}
const catalogue = {
  courses: { label: 'Personal courses', unit: 'courses', period: 'capacity' },
  diagramsPerLesson: { label: 'Animated diagrams in a new lesson', unit: 'diagrams', period: 'capacity' },
  explainers: { label: 'Explain visually', unit: 'explanations', period: 'day' },
  chat: { label: 'Tutor messages', unit: 'messages', period: 'day' },
  uploadBytes: { label: 'Maximum file size', unit: 'bytes', period: 'capacity' },
}
const limits = { courses: 5, chat: 100, uploadBytes: 20971520 }
test.beforeEach(async ({ page, context }) => {
  await context.addCookies([{ name: 'nk_session', value: '1', domain: '127.0.0.1', path: '/' }])
  await page.addInitScript((user) => {
    localStorage.setItem('nightklass:user', JSON.stringify(user))
    localStorage.setItem('nightklass:refreshToken', 'billing-refresh')
  }, user)
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname
    const json = path.endsWith('/auth/refresh')
      ? { accessToken: 'billing-access', refreshToken: 'billing-refresh', expiresIn: 900 }
      : path.endsWith('/auth/me')
        ? user
        : path.endsWith('/users/me/profile')
          ? { studyPathway: 'TERTIARY' }
          : path.endsWith('/billing/plans')
            ? {
                paymentsEnabled: true,
                salesPaused: false,
                plans: [{ id: 'MONTH', name: 'Monthly pass', priceNgn: 1500, days: 30 }],
              }
            : path.endsWith('/billing/me')
              ? { premium: false, premiumUntil: null, payments: [] }
              : path.endsWith('/billing/access')
                ? { catalogue, limits, used: { courses: 1 } }
                : []
    return route.fulfill({ json })
  })
})

test('admin Premium proxy routes to authentication and rejects missing origin', async ({
  request,
}) => {
  const path = '/api/admin/users/billing-user/premium'
  expect((await request.patch(path, { data: { days: 30, reason: 'Test grant' } })).status()).toBe(
    403,
  )
  expect(
    (
      await request.patch(path, {
        headers: { origin: 'http://127.0.0.1:3102' },
        data: { days: 30, reason: 'Test grant' },
      })
    ).status(),
  ).toBe(401)
})

test('uncertain charges direct the learner to support without saying they were not charged', async ({
  page,
}) => {
  await page.route('**/billing/payments/nk_review', (route) =>
    route.fulfill({
      json: {
        payment: {
          status: 'REVIEW',
          failureReason: 'Amount or currency did not match the checkout',
        },
        premium: false,
        premiumUntil: null,
      },
    }),
  )
  await page.goto('/premium/return?reference=nk_review')
  await expect(page.getByRole('main').getByRole('alert')).toContainText('contact support')
  await expect(page.getByRole('main').getByRole('alert')).not.toContainText(
    'You have not been charged',
  )
})

test('historical paid purchases do not claim currently active Premium', async ({ page }) => {
  await page.route('**/billing/payments/nk_old', (route) =>
    route.fulfill({
      json: {
        payment: { status: 'SUCCESS', failureReason: null },
        premium: false,
        premiumUntil: null,
      },
    }),
  )
  await page.goto('/premium/return?reference=nk_old')
  await expect(page.getByRole('status')).toContainText('Premium is not currently active')
})

test('verification can be retried after a provider outage', async ({ page }) => {
  let recovered = false
  await page.route('**/billing/payments/nk_retry', (route) =>
    recovered
      ? route.fulfill({
          json: {
            payment: { status: 'SUCCESS', failureReason: null },
            premium: true,
            premiumUntil: '2099-01-01T00:00:00Z',
          },
        })
      : route.fulfill({ status: 503, json: { message: 'Provider temporarily unavailable' } }),
  )
  await page.goto('/premium/return?reference=nk_retry')
  await expect(page.getByRole('main').getByRole('alert')).toContainText('temporarily unavailable')
  recovered = true
  await page.getByRole('button', { name: 'Check payment again', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('You have Premium')
})

for (const free of [false, true])
  test(`${free ? 'free' : 'discounted'} purchase requires review and uses its quoted reference`, async ({
    page,
  }) => {
    let checkouts = 0
    await page.route('**/billing/quote', (route) => {
      expect(route.request().postDataJSON()).toEqual({ plan: 'MONTH', code: 'STUDY' })
      return route.fulfill({
        json: {
          reference: 'nk_quote',
          plan: 'MONTH',
          amountKobo: free ? 0 : 100000,
          baseAmountKobo: 150000,
          discountKobo: free ? 150000 : 50000,
          days: 30,
          benefits: limits,
          expiresAt: '2099-01-01T00:00:00Z',
        },
      })
    })
    await page.route('**/billing/checkout', (route) => {
      checkouts++
      expect(route.request().postDataJSON()).toEqual({ plan: 'MONTH', reference: 'nk_quote' })
      return route.fulfill({
        json: {
          reference: 'nk_quote',
          authorizationUrl: 'http://127.0.0.1:3102/premium/return?reference=nk_quote',
        },
      })
    })
    await page.route('**/billing/payments/nk_quote', (route) =>
      route.fulfill({
        json: {
          payment: { status: 'SUCCESS', failureReason: null },
          premium: true,
          premiumUntil: '2099-01-01T00:00:00Z',
        },
      }),
    )
    await page.goto('/premium')
    await page.getByText('Have a discount or invite code?', { exact: true }).click()
    await page.getByLabel('Discount or invite code (optional)', { exact: true }).fill('STUDY')
    await page.getByRole('button', { name: 'Get the monthly pass', exact: true }).click()
    const review = page.getByRole('region', { name: 'Review purchase', exact: true })
    await expect(review).toContainText('30 days of Premium')
    await expect(review).toContainText('Discount:')
    expect(checkouts).toBe(0)
    await review
      .getByRole('button', {
        name: free ? 'Activate free Premium' : 'Confirm and pay ₦1,000',
        exact: true,
      })
      .click()
    await expect(page).toHaveURL(/reference=nk_quote/)
    await expect(page.getByRole('status')).toContainText('You have Premium')
    expect(checkouts).toBe(1)
  })

async function admin(page: Page, onMutation: (path: string, body: any) => void) {
  await page.context().addCookies([
    {
      name: 'nightklass_admin_access',
      value: 'browser-test-only',
      domain: '127.0.0.1',
      path: '/',
    },
  ])
  await page.route('**/api/admin/**', (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname.replace('/api/admin/', '')
    if (request.method() !== 'GET') {
      onMutation(path, request.postDataJSON())
      return route.fulfill({
        json: path.endsWith('/verify') ? { status: 'SUCCESS' } : { id: 'grant' },
      })
    }
    const json =
      path === 'auth'
        ? { role: 'OWNER', user }
        : path === 'monetization/plans'
          ? {
              catalogue,
              plans: [
                { tier: 'FREE', version: 2, limits: { ...limits, courses: 1 } },
                { tier: 'PREMIUM', version: 4, limits },
              ],
            }
          : path === 'monetization/payments'
            ? { pending: 0, review: 0, queuedEvents: 0, payments: [], events: [] }
            : path === 'users'
              ? { items: [user] }
              : path.startsWith('monetization/users/')
                ? { tier: 'FREE', limits, used: {}, overrides: [] }
                : []
    return route.fulfill({ json })
  })
  await page.goto('/admin/monetization')
}

test('owner publishes a versioned plan with a reason', async ({ page }) => {
  const mutations: any[] = []
  await admin(page, (path, body) => mutations.push({ path, body }))
  await page.getByLabel('Reason for this change', { exact: true }).fill('Increase course allowance')
  await page.getByLabel('PREMIUM Personal courses', { exact: true }).fill('12')
  await page.getByRole('button', { name: 'Publish Premium benefits', exact: true }).click()
  await expect(page.getByText('PREMIUM benefits published.', { exact: true })).toBeVisible()
  expect(mutations[0]).toEqual({
    path: 'monetization/plans/PREMIUM',
    body: { limits: { ...limits, courses: 12 }, version: 4, reason: 'Increase course allowance' },
  })
})

for (const full of [true, false])
  test(`owner grants ${full ? 'full Premium' : 'one feature'} without checkout`, async ({
    page,
  }) => {
    const mutations: any[] = []
    await admin(page, (path, body) => mutations.push({ path, body }))
    await page
      .getByLabel('Reason for this change', { exact: true })
      .fill('Scholarship award for learner')
    await page.getByLabel('Learner email', { exact: true }).fill(user.email)
    await page.getByRole('button', { name: 'Find learner', exact: true }).click()
    await expect(page.getByText('Learner loaded.', { exact: true })).toBeVisible()
    if (!full) {
      await page.getByLabel('Access to grant', { exact: true }).selectOption('chat')
      await page.getByLabel('Allowed amount', { exact: false }).fill('200')
    }
    await page.getByRole('button', { name: 'Grant access free', exact: true }).click()
    await expect(
      page.getByText('Complimentary access granted. No payment or automatic charge is created.', {
        exact: true,
      }),
    ).toBeVisible()
    expect(mutations[0].path).toBe(
      full ? `users/${user.id}/premium` : `monetization/users/${user.id}/grants`,
    )
    expect(mutations[0].body.reason).toBe('Scholarship award for learner')
    if (full) expect(mutations[0].body.days).toBe(30)
    else {
      expect(mutations[0].body.limit).toBe(200)
      expect(mutations[0].body.feature).toBe('chat')
    }
  })

test('owner creates a scheduled targeted promotion', async ({ page }) => {
  const mutations: any[] = []
  await admin(page, (path, body) => mutations.push({ path, body }))
  const section = page
    .getByRole('heading', { name: 'Discounts & promotions', exact: true })
    .locator('..')
  await section.getByLabel('Discount code', { exact: true }).fill('SCHOLARSHIP')
  await section.getByLabel('Percentage off', { exact: true }).fill('100')
  await section.getByLabel('Ends', { exact: true }).fill('2099-12-31T12:00')
  await section.getByLabel('Selected learner emails', { exact: false }).fill(user.email)
  await section.getByLabel('Reason', { exact: true }).fill('Scholarship promotion campaign')
  await section.getByRole('button', { name: 'Create discount code', exact: true }).click()
  await expect(page.getByText('Discount code created.', { exact: true })).toBeVisible()
  expect(mutations[0].path).toBe('monetization/promotions')
  expect(mutations[0].body).toMatchObject({
    code: 'SCHOLARSHIP',
    kind: 'PERCENT',
    value: 100,
    targetEmails: [user.email],
    maxUses: 100,
    maxPerUser: 1,
  })
})

test('owner re-verifies a payment with an audit reason', async ({ page }) => {
  const mutations: any[] = []
  await admin(page, (path, body) => mutations.push({ path, body }))
  await page.getByLabel('Payment reference', { exact: true }).fill('nk_recover')
  await page
    .getByLabel('Reason for verification', { exact: true })
    .fill('Learner reported a missing pass')
  await page.getByRole('button', { name: 'Verify with provider', exact: true }).click()
  await expect(page.getByText('Provider checked: SUCCESS.', { exact: true })).toBeVisible()
  expect(mutations[0]).toEqual({
    path: 'monetization/payments/nk_recover/verify',
    body: { reason: 'Learner reported a missing pass' },
  })
})

const fullPlans = {
  paymentsEnabled: true,
  salesPaused: false,
  benefits: { courses: null, voiceLessons: 4, visuals: null, diagramsPerLesson: 4, explainers: 20, uploadBytes: 20971520, offlineCourses: null },
  freeBenefits: { courses: 3, voiceLessons: 0, visuals: 0, diagramsPerLesson: 1, explainers: 1, uploadBytes: 20971520, offlineCourses: 1 },
  aiMultiplier: 4,
  plans: [
    { id: 'MONTH', name: 'Monthly pass', priceNgn: 1500, days: 30 },
    { id: 'SEMESTER', name: 'Semester pass', priceNgn: 5000, days: 120 },
  ],
}
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000 - 60_000).toISOString()

async function premiumPage(page: Page, days: number | null, access: Record<string, unknown> = {}) {
  await page.route('**/billing/plans', (route) => route.fulfill({ json: fullPlans }))
  await page.route('**/billing/me', (route) =>
    route.fulfill({
      json: { premium: days !== null, premiumUntil: days === null ? null : inDays(days), payments: [] },
    }),
  )
  await page.route('**/billing/access', (route) =>
    route.fulfill({
      json: {
        tier: days === null ? 'FREE' : 'PREMIUM',
        catalogue,
        limits: days === null ? fullPlans.freeBenefits : fullPlans.benefits,
        used: { courses: 2, voiceLessons: 1 },
        ...access,
      },
    }),
  )
}
const fits = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

for (const view of ['light', 'dark', 'phone'] as const)
  test(`free learners see what Premium adds and both passes (${view})`, async ({ page }, testInfo) => {
    if (view === 'phone') await page.setViewportSize({ width: 375, height: 800 })
    if (view === 'dark') await page.addInitScript(() => localStorage.setItem('nightklass:theme', 'dark'))
    await premiumPage(page, null)
    await page.goto('/premium')
    await expect(page.getByRole('region', { name: 'Semester pass' })).toContainText('save 17%')
    await expect(page.getByRole('region', { name: 'Semester pass' })).toContainText('₦42 a day')
    const row = page.getByRole('row', { name: /Courses you can add/ })
    await expect(row).toContainText('3')
    await expect(row).toContainText('Unlimited')
    await expect(page.getByRole('row', { name: /Nigerian voice/ })).toContainText('4 new lessons a month')
    await expect(page.getByRole('row', { name: /Explain this visually/ })).toContainText('20 a day')
    await expect(page.getByRole('row', { name: /Animated diagrams/ })).toContainText('4')
    // The phone app does not exist yet, so nothing may be sold on it
    await expect(page.getByRole('main')).not.toContainText('saved on the phone')
    expect(await fits(page)).toBe(true)
    await page.screenshot({ path: `test-results/premium-free-${view}-${testInfo.project.name}.png`, fullPage: true })
  })

for (const [days, view] of [[80, 'light'], [5, 'dark'], [5, 'phone']] as const)
  test(`members see what they have with ${days} days left (${view})`, async ({ page }, testInfo) => {
    if (view === 'phone') await page.setViewportSize({ width: 375, height: 800 })
    if (view === 'dark') await page.addInitScript(() => localStorage.setItem('nightklass:theme', 'dark'))
    await premiumPage(page, days)
    await page.goto('/premium')
    await expect(page.getByText(`${days}`, { exact: true })).toBeVisible()
    await expect(page.getByText(/3 of 4 new lessons left this month/)).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Add more days' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Add more days' })).toHaveCount(days <= 14 ? 1 : 0)
    expect(await fits(page)).toBe(true)
    await page.screenshot({ path: `test-results/premium-member-${days}-${view}-${testInfo.project.name}.png`, fullPage: true })
  })

test('a full free plan explains the course limit before the form is filled in', async ({ page }) => {
  await premiumPage(page, null, { used: { courses: 3 } })
  await page.goto('/courses/new?path=manual')
  const notice = page.getByRole('region', { name: 'Course limit' })
  await expect(notice).toContainText('You’ve used your 3 free courses')
  await expect(notice.getByRole('link', { name: 'See Premium' })).toHaveAttribute('href', '/premium')
  await expect(page.getByRole('button', { name: 'Create course', exact: true })).toBeDisabled()
  await page.screenshot({ path: 'test-results/course-limit.png', fullPage: true })
})

test('suggested courses are ticked only up to the free limit', async ({ page }) => {
  await premiumPage(page, null)
  await page.route('**/users/me/profile', (route) =>
    route.fulfill({
      json: { studyPathway: 'TERTIARY', profileCompletedAt: '2026-01-01T00:00:00Z', currentLevel: 100 },
    }),
  )
  await page.route('**/study/course-suggestions', (route) =>
    route.fulfill({ json: { courses: ['Biology', 'Physics', 'Chemistry'].map((title) => ({ title })) } }),
  )
  await page.goto('/courses/new?path=programme')
  await expect(page.getByRole('button', { name: 'Add 1 course', exact: true })).toBeEnabled()
  await page.getByRole('checkbox', { name: 'Physics' }).check()
  await expect(page.getByRole('button', { name: 'Add 2 courses', exact: true })).toBeDisabled()
  await expect(page.getByText('Pick 1 at most')).toBeVisible()
})
