import { test, expect, type Page } from '@playwright/test'

const user = { id: 'u1', name: 'Ada Obi', email: 'ada@example.test', role: 'STUDENT', organizationId: null }
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

test('the stop link works on opening, with no sign-in, and can be undone', async ({ page }) => {
  let choices = { reminders: true, summaries: true, news: true }
  const sent: any[] = []
  await page.route('**/api/v1/emails/by-link', (route) => {
    const { token, ...change } = route.request().postDataJSON()
    sent.push({ token, ...change })
    choices = { ...choices, ...change }
    return route.fulfill({ json: choices })
  })
  await page.goto('/emails#token=abc123&stop=reminders')
  await expect(page.getByRole('heading', { name: 'Done. That’s stopped' })).toBeVisible()
  await expect(page.getByText('We won’t send you study reminders again.')).toBeVisible()
  await expect(page.getByRole('checkbox', { name: /Study reminders/ })).not.toBeChecked()
  expect(sent).toEqual([{ token: 'abc123', reminders: false }])
  expect(await fits(page)).toBe(true)
  await page.screenshot({ path: 'test-results/emails-stopped.png', fullPage: true })
  await page.getByRole('checkbox', { name: /Study reminders/ }).click()
  await expect(page.getByText('Saved.')).toBeVisible()
  await expect(page.getByRole('checkbox', { name: /Study reminders/ })).toBeChecked()
  await page.getByRole('button', { name: 'Stop all of these' }).click()
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(0)
})

test('the settings link changes nothing by itself, and a bad link says so', async ({ page }) => {
  const sent: any[] = []
  await page.route('**/api/v1/emails/by-link', (route) => {
    sent.push(route.request().postDataJSON())
    return sent.length === 1
      ? route.fulfill({ json: { reminders: true, summaries: false, news: true } })
      : route.fulfill({ status: 404, json: { message: 'This link no longer works. Sign in and open Account to choose your emails.' } })
  })
  await page.goto('/emails#token=abc123')
  await expect(page.getByRole('heading', { name: 'Your emails' })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: /summaries/ })).not.toBeChecked()
  expect(sent).toEqual([{ token: 'abc123' }])
  await page.goto('/')
  await page.goto('/emails#token=old&stop=news')
  await expect(page.getByRole('main').getByRole('alert')).toContainText('no longer works')
})

test('email choices on the account page', async ({ page }) => {
  await page.context().addCookies([{ name: 'nk_session', value: '1', domain: '127.0.0.1', path: '/' }])
  await page.addInitScript((u) => {
    localStorage.setItem('nightklass:user', JSON.stringify(u))
    localStorage.setItem('nightklass:refreshToken', 'refresh')
  }, user)
  let choices = { reminders: true, summaries: true, news: true }
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/emails/choices') && route.request().method() === 'PATCH') choices = { ...choices, ...route.request().postDataJSON() }
    const json = path.endsWith('/auth/refresh') ? { accessToken: 'a', refreshToken: 'refresh', expiresIn: 900 }
      : path.endsWith('/auth/me') ? { ...user, emailVerifiedAt: '2026-01-01', hasPassword: true, signInWith: [] }
      : path.endsWith('/users/me/profile') ? { studyPathway: 'TERTIARY' }
      : path.endsWith('/emails/choices') ? choices : []
    return route.fulfill({ json })
  })
  await page.goto('/account')
  await page.getByRole('checkbox', { name: /Study tips and news/ }).click()
  await expect(page.getByText('Saved.')).toBeVisible()
  expect(choices).toEqual({ reminders: true, summaries: true, news: false })
  await page.screenshot({ path: 'test-results/emails-account.png', fullPage: true })
})

const wording = { id: 'w1', situation: 'today', heading: 'A calm start with {topic}', body: 'Open {topic} and do a little.', approvedAt: null as string | null }
async function admin(page: Page, role: string, change: (method: string, path: string, body: any) => unknown, bulletins: () => unknown[] = () => []) {
  await page.context().addCookies([{ name: 'nightklass_admin_access', value: 'browser-test-only', domain: '127.0.0.1', path: '/' }])
  await page.route('**/api/admin/**', (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/admin/', '')
    if (route.request().method() !== 'GET') return route.fulfill({ json: change(route.request().method(), path, route.request().postDataJSON()) })
    const s = (key: string, value: unknown) => ({ key, value, default: value, overridden: false })
    return route.fulfill({
      json: path === 'auth' ? { role, user }
        : path === 'operations/summary' ? { settings: [s('email.reminders', false), s('email.weekly', true), s('email.monthly', false), s('email.tips', false), s('email.reminderHour', 17), s('email.dailyLimit', 80)] }
        : path === 'emails' ? {
            today: { sent: 12, limit: 80 },
            lastMonth: [{ kind: 'REMINDER', sent: 0, failed: 0 }, { kind: 'WEEKLY', sent: 40, failed: 1 }, { kind: 'MONTHLY', sent: 0, failed: 0 }, { kind: 'TIP', sent: 0, failed: 0 }],
            turnedOff: { reminders: 2, summaries: 1, news: 3 },
            reach: { EVERYONE: 120, FREE: 100, PREMIUM: 20, AWAY: 31 },
            situations: [{ key: 'exam', blanks: ['course'], builtIn: [{ heading: 'Exam', body: 'x' }] }, { key: 'today', blanks: ['topic', 'course'], builtIn: [{ heading: '{topic} is up next', body: 'We’ve lined it up.' }] }],
            wordings: [wording],
            bulletins: bulletins(),
          }
        : [],
    })
  })
  await page.goto('/admin/emails')
}

test('the owner turns kinds on, asks for a sample, and approves AI wording', async ({ page }) => {
  const changes: any[] = []
  await admin(page, 'OWNER', (method, path, body) => {
    changes.push([method, path, body])
    return path === 'emails/sample' ? { message: 'Sent to ada@example.test.' } : path === 'emails/wordings' ? { added: 5 } : {}
  })
  const reminders = page.getByRole('listitem', { name: 'Study reminders' })
  await reminders.getByRole('button', { name: 'Send me a sample' }).click()
  await expect(page.getByText('Sent to ada@example.test.')).toBeVisible()
  await reminders.getByRole('button', { name: 'Turn on' }).click()
  await expect(page.getByText('Saved.')).toBeVisible()
  await page.getByRole('button', { name: 'Write more with AI' }).click()
  await expect(page.getByText('5 new ones to read below.')).toBeVisible()
  await page.getByLabel('Heading', { exact: true }).fill('A gentle start with {topic}')
  await page.getByRole('button', { name: 'Approve' }).click()
  await expect(page.getByText('Approved. It is now in use.')).toBeVisible()
  expect(changes).toEqual([
    ['POST', 'emails/sample', { kind: 'REMINDER' }],
    ['PUT', 'operations/settings', { key: 'email.reminders', value: true }],
    ['POST', 'emails/wordings', { situation: 'today' }],
    ['PATCH', 'emails/wordings/w1', { heading: 'A gentle start with {topic}', body: wording.body, approved: true }],
  ])
  expect(await fits(page)).toBe(true)
  await page.screenshot({ path: 'test-results/emails-admin.png', fullPage: true })
})

test('the owner writes a bulletin with AI, previews, tests and sends it', async ({ page }) => {
  const changes: any[] = []
  const dialogs: string[] = []
  page.on('dialog', (d) => { dialogs.push(d.message()); void d.accept() })
  await admin(page, 'OWNER', (method, path, body) => {
    changes.push([method, path, body])
    if (path.endsWith('/draft')) return { heading: 'Exams are close', body: 'First.\n\nSecond.' }
    if (path.endsWith('/preview')) return { html: '<h1>Exams are close</h1>' }
    if (path.endsWith('/test')) return { message: 'Sent to ada@example.test.' }
    return { id: 'b1' }
  })
  await page.getByRole('button', { name: 'Write a bulletin' }).click()
  await page.getByLabel(/Let AI write/).fill('Tell them exams are close')
  await page.getByRole('button', { name: 'Write a draft' }).click()
  await expect(page.getByLabel(/^Heading, also/)).toHaveValue('Exams are close')
  await page.getByLabel('Who gets it').selectOption('AWAY')
  await page.getByRole('button', { name: 'Preview' }).click()
  await expect(page.frameLocator('iframe').getByRole('heading')).toHaveText('Exams are close')
  await page.screenshot({ path: 'test-results/emails-bulletin.png', fullPage: true })
  await page.getByRole('button', { name: 'Send me a test' }).click()
  await expect(page.getByText('Sent to ada@example.test.')).toBeVisible()
  await page.getByRole('button', { name: 'Send to 31 students' }).click()
  await expect(page.getByText('Sending now.')).toBeVisible()
  expect(dialogs).toEqual(['Send “Exams are close” to 31 students now?'])
  expect(changes.map(([m, p]) => `${m} ${p}`)).toEqual([
    'POST emails/bulletins/draft', 'POST emails/bulletins/preview', 'POST emails/bulletins', 'POST emails/bulletins/b1/test', 'PATCH emails/bulletins/b1', 'POST emails/bulletins/b1/send',
  ])
  expect(changes[2][2].audience).toBe('AWAY')
})

test('other administrators can look but not send', async ({ page }) => {
  await admin(page, 'SUPPORT', () => ({}), () => [{ id: 'b1', heading: 'Hello', body: 'x', status: 'SENDING', sent: 4, failed: 0, createdAt: '2026-12-28', startedAt: '2026-12-28' }])
  await expect(page.getByText('4 sent')).toBeVisible()
  await expect(page.getByRole('main').getByRole('button')).toHaveCount(0)
})

test('the admin proxy knows the email paths', async ({ request }) => {
  const headers = { origin: 'http://127.0.0.1:3102' }
  for (const path of ['emails/sample', 'emails/wordings', 'emails/wordings/w1', 'emails/bulletins', 'emails/bulletins/draft', 'emails/bulletins/preview', 'emails/bulletins/b1', 'emails/bulletins/b1/send', 'emails/bulletins/b1/stop', 'emails/bulletins/b1/test'])
    expect((await request.post(`/api/admin/${path}`, { headers, data: {} })).status(), path).toBe(401)
  expect((await request.post('/api/admin/emails/other', { headers, data: {} })).status()).toBe(404)
})
