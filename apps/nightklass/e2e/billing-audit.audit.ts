import { test, expect } from '@playwright/test'

// Audit reproductions assert current behaviour, including defects.
// All browser API responses are fixtures; no provider calls or charges.
const user = { id: 'billing-learner', name: 'Billing Learner', email: 'billing@example.test', role: 'STUDENT', organizationId: null }
test.beforeEach(async ({ page, context }) => {
  await context.addCookies([{ name: 'nk_session', value: '1', domain: '127.0.0.1', path: '/' }])
  await page.addInitScript(user => {
    localStorage.setItem('nightklass:user', JSON.stringify(user))
    localStorage.setItem('nightklass:refreshToken', 'audit-refresh')
  }, user)
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname
    const json = path.endsWith('/auth/refresh')
      ? { accessToken: 'audit-access', refreshToken: 'audit-refresh', expiresIn: 900 }
      : path.endsWith('/auth/me') ? user
      : path.endsWith('/users/me/profile') ? { programme: 'Biology', currentLevel: 100 }
      : path.endsWith('/billing/plans') ? { paymentsEnabled: true, plans: [{ id: 'MONTH', name: 'Monthly pass', priceNgn: 1500, days: 30 }] }
      : path.endsWith('/billing/me') ? { premium: false, premiumUntil: null, payments: [] } : []
    return route.fulfill({ json })
  })
})

test('AUDIT: admin Premium route returns 404 before authentication while another user action is routed', async ({ request }) => {
  const premium = await request.patch('/api/admin/users/audit-user/premium', { data: { days: 30, reason: 'Audit fixture' } })
  expect(premium.status()).toBe(404)
  const status = await request.patch('/api/admin/users/audit-user/status', {
    headers: { origin: 'http://127.0.0.1:3102' }, data: { status: 'ACTIVE', reason: 'Audit fixture' },
  })
  expect(status.status()).toBe(401)
})

test('AUDIT: amount mismatch tells a charged customer they have not been charged', async ({ page }) => {
  await page.route('**/billing/payments/nk_mismatch', route => route.fulfill({ json: {
    payment: { status: 'FAILED', failureReason: 'Amount or currency did not match the checkout' }, premium: false, premiumUntil: null,
  } }))
  await page.goto('/premium/return?reference=nk_mismatch')
  await expect(page.getByRole('main').getByRole('alert')).toContainText('You have not been charged for Premium.')
  await expect(page.getByRole('link', { name: 'Try again', exact: true })).toBeVisible()
})

test('AUDIT: an old successful payment claims current Premium even after expiry or revocation', async ({ page }) => {
  await page.route('**/billing/payments/nk_expired', route => route.fulfill({ json: {
    payment: { status: 'SUCCESS', failureReason: null }, premium: false, premiumUntil: null,
  } }))
  await page.goto('/premium/return?reference=nk_expired')
  await expect(page.getByRole('status')).toHaveText('Payment received. You have Premium.')
})

test('AUDIT: a transient verification error stops polling without a retry action', async ({ page }) => {
  let requests = 0
  await page.route('**/billing/payments/nk_transient', route => {
    requests++
    return route.fulfill({ status: 503, json: { message: 'Payment provider temporarily unavailable' } })
  })
  await page.goto('/premium/return?reference=nk_transient')
  await expect(page.getByRole('main').getByRole('alert')).toContainText('temporarily unavailable')
  // Development Strict Mode can mount the effect twice; measure retries after mounting settles.
  await page.waitForTimeout(500)
  const initialRequests = requests
  await page.waitForTimeout(3500)
  expect(initialRequests).toBeGreaterThan(0)
  expect(requests).toBe(initialRequests)
  await expect(page.getByRole('button', { name: /retry|check again/i })).toHaveCount(0)
})

test('CONTROL: checkout displays the amount and disables repeat clicks while redirecting', async ({ page }) => {
  let requests = 0
  await page.route('**/billing/checkout', async route => {
    requests++
    expect(route.request().postDataJSON()).toEqual({ plan: 'MONTH' })
    await new Promise(resolve => setTimeout(resolve, 500))
    return route.fulfill({ json: { authorizationUrl: 'http://127.0.0.1:3102/premium?audit=checkout', reference: 'nk_checkout' } })
  })
  await page.goto('/premium')
  await page.getByRole('button', { name: 'Pay ₦1,500', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Opening Paystack…', exact: true })).toBeDisabled()
  await expect(page).toHaveURL(/audit=checkout/)
  expect(requests).toBe(1)
})
