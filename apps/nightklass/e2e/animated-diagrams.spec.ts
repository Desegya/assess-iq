import { test, expect, type Page } from '@playwright/test'

const user = { id: 'diagram-learner', name: 'Diagram Learner', email: 'diagram@example.test', role: 'STUDENT', organizationId: null }
const base = { sectionIndex: 0, caption: 'Notice how each part leads to the next.', alt: 'Diagram description.' }
const water = {
  ...base,
  kind: 'cycle',
  title: 'The water cycle',
  speechId: 'visual-0',
  steps: [
    { label: 'Evaporation', detail: 'The sun turns surface water into vapour.' },
    { label: 'Condensation', detail: 'Rising vapour cools and forms clouds.' },
    { label: 'Precipitation', detail: 'Drops grow heavy and fall as rain.' },
    { label: 'Collection', detail: 'Water gathers in rivers and the sea.' },
  ],
}
const demand = {
  ...base,
  kind: 'graph',
  title: 'When demand rises',
  speechId: 'visual-1',
  steps: [
    { label: 'Start at equilibrium', detail: 'Supply meets demand at $P_1$.' },
    { label: 'Demand shifts right', detail: 'More is wanted at every price.' },
    { label: 'New equilibrium', detail: 'Price and quantity both rise.' },
  ],
  graph: {
    xLabel: 'Quantity',
    yLabel: 'Price',
    lines: [
      { label: 'Supply', fromStep: 0, points: [{ x: 10, y: 10 }, { x: 90, y: 90 }] },
      { label: 'Demand 1', fromStep: 0, points: [{ x: 10, y: 80 }, { x: 80, y: 10 }] },
      { label: 'Demand 2', fromStep: 1, points: [{ x: 30, y: 95 }, { x: 95, y: 30 }] },
    ],
    markers: [
      { label: 'E1', fromStep: 0, x: 45, y: 45 },
      { label: 'E2', fromStep: 2, x: 62.5, y: 62.5 },
    ],
  },
}
const worked = {
  ...base,
  kind: 'worked',
  title: 'Solving for x',
  speechId: 'visual-2',
  steps: [
    { label: '$2x + 6 = 14$', detail: 'Start with the equation.' },
    { label: '$2x = 8$', detail: 'Take 6 from both sides.' },
    { label: '$x = 4$', detail: 'Halve both sides.' },
  ],
}
const six = {
  ...water,
  title: 'Six stages',
  speechId: 'visual-3',
  steps: ['Glucose is split', 'Pyruvate is oxidised', 'Citrate is formed', 'Carbon dioxide released', 'Electrons are carried', 'Oxaloacetate is remade'].map(
    (label) => ({ label, detail: `${label} at this stage.` }),
  ),
}

async function openLesson(page: Page, visuals: unknown[], explainers: unknown[] = []) {
  const lesson = {
    id: 'lesson',
    version: 1,
    mode: 'AI',
    sources: [],
    createdAt: '2026-12-23T08:00:00Z',
    explainers,
    content: {
      objectives: ['Explain it'],
      introduction: 'An introduction.',
      sections: [{ heading: 'Main idea', body: 'The body of the section.' }],
      keyTerms: [], workedExamples: [], applications: [], diagramIdeas: [], summary: ['Done.'], examQuestions: [],
      visuals,
    },
  }
  await page.route('**/learning/topics/topic/lesson', (route) =>
    route.fulfill({
      json: {
        topic: { id: 'topic', name: 'Topic', courseId: 'course', courseTitle: 'Course', subtopics: [] },
        hasMaterial: false,
        versions: [{ id: 'lesson', version: 1, mode: 'AI', createdAt: lesson.createdAt }],
        lesson,
      },
    }),
  )
  await page.goto('/topics/topic/learn')
}
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

test.beforeEach(async ({ page, context }) => {
  await context.addCookies([{ name: 'nk_session', value: '1', url: 'http://127.0.0.1:3102' }])
  await page.addInitScript((user) => {
    localStorage.setItem('nightklass:user', JSON.stringify(user))
    localStorage.setItem('nightklass:refreshToken', 'fixture-refresh')
    // A phone voice that says each sentence quickly and remembers it
    const said: string[] = []
    let timer: ReturnType<typeof setTimeout>
    Object.assign(window, { said })
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        getVoices: () => [], resume() {}, addEventListener() {}, speaking: false, pending: false,
        cancel: () => clearTimeout(timer),
        speak(u: SpeechSynthesisUtterance) {
          said.push(u.text)
          u.onstart?.({} as never)
          timer = setTimeout(() => u.onend?.({} as never), 250)
        },
      },
    })
  }, user)
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname
    return route.fulfill({
      json: path.endsWith('/auth/refresh')
        ? { accessToken: 'a', refreshToken: 'b', expiresIn: 3600 }
        : path.endsWith('/auth/me')
          ? user
          : path.endsWith('/users/me/profile')
            ? { studyPathway: 'TERTIARY' }
            : path.endsWith('/resources')
              ? { videos: [], searches: [], videosConfigured: false }
              : path.includes('/questions')
                ? []
                : path.endsWith('/narration')
                  ? {
                      blocks: water.steps.map((s, i) => ({ id: `visual-0-${i}`, sentences: [`${s.label}.`, s.detail] })),
                      voice: { available: false, premium: false, remainingChars: 0, readyBlocks: [] },
                    }
                  : {},
    })
  })
})

test('a diagram plays like a video: one step at a time, read aloud, then shown whole', async ({ page }) => {
  await openLesson(page, [water])
  const figure = page.getByRole('figure', { name: water.title })
  // Everything is readable before anyone presses play
  await expect(figure.getByRole('listitem')).toHaveCount(4)
  await figure.getByRole('button', { name: 'Watch it explained' }).click()
  await expect(figure.getByRole('status')).toHaveText('Step 1 of 4')
  await expect(figure.getByRole('listitem')).toHaveCount(1)
  await expect(figure.getByRole('status')).toHaveText('Step 3 of 4')
  await figure.getByRole('button', { name: 'Pause' }).click()
  await expect(figure.getByRole('button', { name: 'Continue' })).toBeVisible()
  const paused = await page.evaluate(() => (window as any).said.length)
  await page.waitForTimeout(700)
  expect(await page.evaluate(() => (window as any).said.length)).toBe(paused)
  await figure.getByRole('button', { name: 'Continue' }).click()
  await expect(figure.getByRole('button', { name: 'Watch it explained' })).toBeVisible()
  await expect(figure.getByRole('listitem')).toHaveCount(4)
  const said: string[] = await page.evaluate(() => (window as any).said)
  expect(said.slice(0, 2)).toEqual(['Evaporation.', water.steps[0]!.detail])
  expect(said.at(-1)).toBe(water.steps[3]!.detail)
})

test('the Nigerian voice is used when available and the phone takes over if it stops', async ({ page }) => {
  const asked: string[] = []
  await page.route('**/visuals/visual-0/narration', (route) =>
    route.fulfill({
      json: {
        blocks: water.steps.map((s, i) => ({ id: `visual-0-${i}`, sentences: [s.detail] })),
        voice: { available: true, premium: false, remainingChars: 900, readyBlocks: [] },
      },
    }),
  )
  await page.route('**/speech/*/audio', (route) => {
    asked.push(`${route.request().method()} ${new URL(route.request().url()).pathname.split('/').at(-2)}`)
    return route.fulfill({ json: { status: 'unavailable', reason: 'allowance', message: 'Used up.' } })
  })
  await openLesson(page, [water])
  const figure = page.getByRole('figure', { name: water.title })
  await figure.getByRole('button', { name: 'Watch it explained' }).click()
  await expect(figure.getByText('your phone is reading')).toBeVisible()
  await expect(figure.getByRole('link', { name: 'Get more with Premium' })).toHaveAttribute('href', '/premium')
  await expect(figure.getByRole('button', { name: 'Watch it explained' })).toBeVisible()
  expect(asked[0]).toBe('POST visual-0-0')
  expect(await page.evaluate(() => (window as any).said.length)).toBe(4)
})

test('steps can be followed by hand, without sound', async ({ page }) => {
  await openLesson(page, [demand])
  const figure = page.getByRole('figure', { name: demand.title })
  await figure.getByRole('button', { name: 'Go through it step by step' }).click()
  await expect(figure.getByRole('status')).toHaveText('Step 1 of 3')
  await figure.getByRole('button', { name: 'Next step' }).click()
  await expect(figure.getByRole('listitem')).toContainText('Demand shifts right')
  await figure.getByRole('button', { name: 'Previous step' }).click()
  await expect(figure.getByRole('status')).toHaveText('Step 1 of 3')
  expect(await page.evaluate(() => (window as any).said.length)).toBe(0)
})

test('a learner asks for a part to be explained visually', async ({ page }) => {
  let attempts = 0
  await page.route('**/lessons/lesson/sections/0/explain', (route) =>
    ++attempts === 1
      ? route.fulfill({
          status: 403,
          json: { message: 'You’ve used today’s free visual explanations. Get Premium for more, or come back tomorrow.' },
        })
      : route.fulfill({ json: { ...worked, speechId: 'explainer-abc' } }),
  )
  await openLesson(page, [])
  const ask = page.getByRole('button', { name: 'Explain visually: Main idea' })
  await ask.click()
  await expect(page.getByRole('main').getByRole('alert')).toContainText('come back tomorrow')
  await expect(page.getByRole('link', { name: 'See Premium' })).toBeVisible()
  await ask.click()
  await expect(page.getByRole('figure', { name: worked.title })).toBeVisible()
  await expect(ask).toHaveCount(0)
})

for (const theme of ['light', 'dark'])
  test(`every kind of diagram is readable and fits the screen (${theme})`, async ({ page }, testInfo) => {
    await page.addInitScript((theme) => localStorage.setItem('nightklass:theme', theme), theme)
    const process = { ...six, kind: 'process', title: 'A process' }
    const timeline = { ...worked, kind: 'timeline', title: 'To independence', steps: [
      { label: '1914: Amalgamation', detail: 'North and South become one colony.' },
      { label: '1960: Independence', detail: 'Nigeria governs itself.' },
    ] }
    await openLesson(page, [water, six, demand, worked, timeline, process], [{ ...worked, title: 'Saved explainer' }])
    await expect(page.getByRole('figure')).toHaveCount(7)
    expect(await fits(page)).toBe(true)
    for (const name of [water.title, six.title, demand.title, worked.title, timeline.title]) {
      const figure = page.getByRole('figure', { name })
      await figure.scrollIntoViewIfNeeded()
      await figure.screenshot({ path: `test-results/shots/${name.replace(/\W+/g, '-')}-${theme}-${testInfo.project.name}.png` })
    }
  })
