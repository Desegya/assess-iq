import { test, expect, type Page } from '@playwright/test'

// Stand-ins for Google's and Apple's scripts and for the API. The server's own checks are covered by
// apps/api/test/nightklass-social.integration.cjs
const GOOGLE = `window.google = { accounts: { id: {
  initialize(o) { this.done = o.callback },
  renderButton(el) {
    const b = document.createElement('button')
    b.type = 'button'; b.textContent = 'Continue with Google'
    b.style.cssText = 'height:44px;width:100%;border:1px solid #dadce0;border-radius:22px;background:#fff'
    b.onclick = () => this.done({ credential: 'google-token' })
    el.append(b)
  } } } }`
const APPLE = `window.AppleID = { auth: { init(o) { window.appleOptions = o },
  signIn: async () => ({ authorization: { id_token: 'apple-token', code: 'apple-code' }, user: { name: { firstName: 'Ada', lastName: 'Obi' } } }) } }`
const user = { id: 'u1', name: 'Ada Obi', email: 'ada@gmail.com', role: 'STUDENT', organizationId: null }
const session = { accessToken: 'a', refreshToken: 'r', expiresIn: 900, user }

/** Collects what the page sends to /auth/social and answers with `reply`. */
async function setup(page: Page, reply: (body: Record<string, string>) => [number, object]) {
  const sent: Record<string, string>[] = []
  const blocked: string[] = []
  page.on('console', (m) => {
    if (/Content Security Policy/.test(m.text())) blocked.push(m.text())
  })
  await page.route('https://accounts.google.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: GOOGLE }))
  await page.route('https://appleid.cdn-apple.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: APPLE }))
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (route.request().method() === 'OPTIONS') return route.fallback()
    if (!path.endsWith('/auth/social')) {
      if (path.endsWith('/auth/me') || path.endsWith('/auth/refresh'))
        return route.fulfill({ json: { ...session, ...user, hasPassword: false, signInWith: ['GOOGLE'], emailVerifiedAt: '2026-01-01' } })
      if (path.endsWith('/users/me')) {
        sent.push(route.request().postDataJSON())
        return route.fulfill({ json: { deleted: true } })
      }
      return route.fulfill({ json: [] })
    }
    const body = route.request().postDataJSON()
    sent.push(body)
    const [status, json] = reply(body)
    return route.fulfill({ status, json })
  })
  return { sent, blocked }
}

test('a returning learner signs in with one tap, beside the normal form', async ({ page }) => {
  const { sent, blocked } = await setup(page, () => [200, { ...session, created: false }])
  await page.goto('/login?redirect=/courses')
  await expect(page.getByLabel('Email address', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Continue with Apple' })).toBeEnabled()
  await page.screenshot({ path: test.info().outputPath('login.png') })
  await page.getByRole('button', { name: 'Continue with Google' }).click()
  await expect(page).toHaveURL(/\/courses$/)
  expect(sent).toEqual([{ provider: 'GOOGLE', idToken: 'google-token' }])
  expect(blocked).toEqual([])
})

test('a new learner agrees before an account is made', async ({ page }) => {
  const { sent } = await setup(page, (b) =>
    b.privacyNoticeVersion
      ? [200, { ...session, created: true }]
      : [409, { code: 'NEW_ACCOUNT', email: 'ada@gmail.com', message: 'none yet' }],
  )
  await page.goto('/register')
  await page.getByRole('button', { name: 'Continue with Apple' }).click()
  await expect(page.getByText('You’re new here. Welcome!')).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('new.png') })
  const mine = page.locator('form', { hasText: 'You’re new here' })
  await mine.getByRole('button', { name: 'Create my account' }).click()
  expect(sent).toHaveLength(1) // The box is not ticked yet
  await mine.getByRole('checkbox').check()
  await mine.getByRole('button', { name: 'Create my account' }).click()
  await expect(page).toHaveURL(/\/onboarding$/)
  expect(sent[1]).toMatchObject({ provider: 'APPLE', authorizationCode: 'apple-code', name: 'Ada Obi', privacyNoticeVersion: expect.any(String) })
})

test('an existing account asks for its password once, and off-site redirects are ignored', async ({ page }) => {
  const { sent } = await setup(page, (b) =>
    b.password === 'right-one-9'
      ? [200, { ...session, created: false }]
      : b.password
        ? [401, { message: 'That password is not right.' }]
        : [409, { code: 'PASSWORD_REQUIRED', email: 'ada@gmail.com', message: '' }],
  )
  await page.goto('/login?redirect=//evil.example')
  await page.getByRole('button', { name: 'Continue with Google' }).click()
  await page.getByLabel('NightKlass password').fill('wrong-one-9')
  await page.getByRole('button', { name: 'Connect and sign in' }).click()
  await expect(page.getByText('That password is not right.')).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('link.png') })
  await page.getByLabel('NightKlass password').fill('right-one-9')
  await page.getByRole('button', { name: 'Connect and sign in' }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
  expect(sent).toHaveLength(3)
})

test('someone with no password deletes their account by signing in again', async ({ page }) => {
  const { sent } = await setup(page, () => [200, { ...session, created: false }])
  await page.goto('/login?redirect=/account')
  await page.getByRole('button', { name: 'Continue with Google' }).click()
  await expect(page.getByText('You sign in with Google.')).toBeVisible()
  await expect(page.getByLabel('Password', { exact: true })).toHaveCount(0)
  await page.getByLabel(/DELETE MY ACCOUNT/).fill('DELETE MY ACCOUNT')
  await page.getByRole('button', { name: 'Continue with Google' }).click()
  await expect(page).toHaveURL(/\/login/)
  expect(sent[1]).toEqual({ social: { provider: 'GOOGLE', idToken: 'google-token' }, confirmation: 'DELETE MY ACCOUNT' })
})
