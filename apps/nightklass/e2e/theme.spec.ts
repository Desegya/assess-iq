import { test, expect, type Page } from '@playwright/test'

const user = {
  id: 'night-learner',
  name: 'Night Learner',
  email: 'night@example.test',
  role: 'STUDENT',
  organizationId: null,
}
const course = {
  id: 'biology',
  title: 'Biology',
  subject: 'Biology',
  courseCode: 'BIO 101',
  description: null,
  level: 100,
  semester: 'FIRST',
  creditUnits: 3,
  isCarryover: false,
  targetExamDate: null,
  topics: [],
  outlineText: null,
  outlineSource: null,
  _count: { documents: 0, questions: 0, assessments: 0 },
}
const topic = { id: 'cells', name: 'Cell structure' }
const day = new Date().toISOString().slice(0, 10)
const session = (id: string, status: string, kind = 'LEARN') => ({
  id,
  scheduledDate: `${day}T00:00:00.000Z`,
  startTime: null,
  endTime: null,
  estimatedMinutes: 45,
  status,
  kind,
  note: null,
  topic,
  course: { id: 'biology', title: 'Biology' },
})
const sessions = [
  session('a', 'COMPLETED'),
  session('b', 'NOT_STARTED'),
  session('c', 'NOT_STARTED', 'REVIEW'),
]
const lesson = {
  id: 'lesson',
  version: 1,
  mode: 'AI',
  sources: [],
  createdAt: '2026-12-20T08:00:00Z',
  content: {
    objectives: ['Describe a cell'],
    introduction: 'Cells are the unit of life.',
    sections: [{ heading: 'Membrane', body: 'The membrane controls what enters. $f=1/T$' }],
    keyTerms: [{ term: 'Nucleus', definition: 'Holds genetic material.' }],
    workedExamples: [],
    applications: [],
    diagramIdeas: [],
    summary: ['Cells have organelles.'],
    examQuestions: [{ question: 'Name three organelles.', type: 'short' }],
    visuals: [
      {
        kind: 'process',
        sectionIndex: 0,
        title: 'Transport',
        caption: 'Movement into the cell.',
        alt: 'Two steps.',
        steps: [
          { label: 'Bind', detail: 'Attach to a carrier.' },
          { label: 'Release', detail: 'Leave the carrier.' },
        ],
      },
    ],
  },
}

test.beforeEach(async ({ page, context }) => {
  await context.addCookies([{ name: 'nk_session', value: '1', url: 'http://127.0.0.1:3102' }])
  await page.addInitScript((user) => {
    localStorage.setItem('nightklass:user', JSON.stringify(user))
    localStorage.setItem('nightklass:refreshToken', 'fixture-refresh')
  }, user)
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    const responses: Record<string, unknown> = {
      '/auth/refresh': { accessToken: 'a', refreshToken: 'fixture-refresh', expiresIn: 3600 },
      '/auth/me': { ...user, emailVerifiedAt: null },
      '/users/me/profile': { studyPathway: 'TERTIARY', currentLevel: 100, profileCompletedAt: day },
      '/courses': [course],
      '/courses/biology': course,
      '/study/progress': { courses: [], currentStreak: 2, longestStreak: 4, last30Days: [] },
      '/study/sessions/today': sessions,
      '/study/timetables/current': {
        id: 'plan',
        courses: [{ id: 'biology', title: 'Biology', weeklyMinutes: 120 }],
        settings: {
          timeZone: 'UTC',
          autoAdjust: true,
          courses: [{ courseId: 'biology' }],
          studyDays: [1, 2, 3],
        },
        lastChange: 'Combined timetable created.',
        updatedAt: `${day}T08:00:00Z`,
      },
      '/study/plans/current': { sessions },
      '/study/courses/biology/readiness': { score: 0, topics: [] },
      '/learning/topics/cells/lesson': {
        topic: { ...topic, courseId: 'biology', courseTitle: 'Biology', subtopics: [] },
        hasMaterial: false,
        versions: [{ id: 'lesson', version: 1, mode: 'AI', createdAt: lesson.createdAt }],
        lesson,
      },
      '/learning/topics/cells/resources': { videos: [], searches: [], videosConfigured: false },
      '/study/courses/biology/questions': [
        {
          id: 'q',
          question: 'What is a cell?',
          selectedText: 'unit of life',
          answer: 'The smallest living unit.',
          source: 'lesson',
          createdAt: `${day}T08:00:00Z`,
          topic,
        },
      ],
    }
    await route.fulfill({ json: responses[path] ?? [] })
  })
})

test('dark mode is one tap, survives a reload without flashing, and can follow the device', async ({
  page,
}) => {
  const html = page.locator('html')
  await page.goto('/study-plan')
  await expect(html).toHaveAttribute('data-theme', 'light')
  await page.getByRole('button', { name: 'Switch to dark mode' }).click()
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await page.goto('/account', { waitUntil: 'commit' })
  await page.waitForFunction(() => !!document.body)
  // Set by the head script, before React loads
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await expect(page.getByRole('radio', { name: 'Dark', exact: true })).toBeChecked()
  await page.getByRole('radio', { name: 'Match my device' }).check()
  await expect(html).toHaveAttribute('data-theme', 'light')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await expect(page.getByRole('button', { name: 'Switch to light mode' })).toBeVisible()
})

const SCREENS: { path: string; ready: (page: Page) => Promise<unknown> }[] = [
  {
    path: '/dashboard',
    ready: (page) => page.getByRole('heading', { name: 'Your courses' }).waitFor(),
  },
  {
    path: '/study-plan',
    ready: async (page) => {
      await page.getByRole('link', { name: 'Start studying' }).waitFor()
      await page.screenshot({ path: test.info().outputPath('plan.png'), fullPage: true })
      await page.getByRole('button', { name: 'Adjust plan' }).click()
      await page.getByText('Courses and more options').click()
    },
  },
  {
    path: '/today',
    ready: (page) => page.getByRole('button', { name: 'Mark complete' }).first().waitFor(),
  },
  { path: '/courses', ready: (page) => page.getByRole('article').waitFor() },
  {
    path: '/courses/biology',
    ready: async (page) => {
      await page.getByRole('heading', { name: 'Biology' }).first().waitFor()
      await page.waitForLoadState('networkidle')
      await expect(page.getByRole('link', { name: 'Ask AI' })).toBeVisible()
    },
  },
  {
    path: '/courses/biology/chat',
    ready: (page) => page.getByText('What is a cell?').click(),
  },
  {
    path: '/topics/cells/learn',
    ready: async (page) => {
      await page.getByRole('button', { name: 'Ask about this topic', exact: true }).click()
      await page.getByText('What is a cell?').click()
    },
  },
  { path: '/onboarding', ready: (page) => page.getByLabel('Current level').waitFor() },
  { path: '/account', ready: (page) => page.getByText('night@example.test').waitFor() },
  { path: '/gpa', ready: (page) => page.getByRole('heading').first().waitFor() },
  { path: '/guide', ready: (page) => page.getByRole('heading').first().waitFor() },
]

for (const { path, ready } of SCREENS)
  test(`${path} is dark and readable at night`, async ({ page }) => {
    const crashes: string[] = []
    page.on('pageerror', (error) => crashes.push(error.message))
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
    await page.goto(path)
    await ready(page)
    await page.screenshot({ path: test.info().outputPath('dark.png'), fullPage: true })
    const { unreadable, bright } = await page.evaluate(inspectColors)
    expect(crashes, 'page errors').toEqual([])
    expect(unreadable, 'text below 4.5:1 contrast').toEqual([])
    expect(bright, 'large light panels').toEqual([])
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
  })

/** Runs in the page: contrast of each visible text node against the solid colours behind it. */
function inspectColors() {
  type Color = [number, number, number, number]
  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
  const parse = (value: string): Color => {
    canvas.clearRect(0, 0, 1, 1)
    canvas.fillStyle = value
    canvas.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data
    return [r!, g!, b!, a! / 255]
  }
  const over = (top: Color, under: Color): Color => [
    ...([0, 1, 2].map((i) => top[i]! * top[3] + under[i]! * (1 - top[3])) as [
      number,
      number,
      number,
    ]),
    1,
  ]
  const luminance = (color: Color) => {
    const [r, g, b] = color.slice(0, 3).map((channel) => {
      const c = channel / 255
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
  }
  // null when a gradient or image is involved, which this check cannot judge
  const backdrop = (element: Element): Color | null => {
    const layers: Color[] = []
    for (let node: Element | null = element; node; node = node.parentElement) {
      const style = getComputedStyle(node)
      if (style.backgroundImage !== 'none' && !(node instanceof HTMLSelectElement)) return null
      const color = parse(style.backgroundColor)
      layers.push(color)
      if (color[3] >= 0.99) break
    }
    return layers.reverse().reduce((under, top) => over(top, under), [255, 255, 255, 1] as Color)
  }
  const unreadable = new Set<string>()
  const bright = new Set<string>()
  for (const element of document.querySelectorAll<HTMLElement>('.nk-product, .nk-product *')) {
    if (element.closest('svg, .sr-only, .katex, nextjs-portal') || !element.checkVisibility())
      continue
    const box = element.getBoundingClientRect()
    const background = backdrop(element)
    if (!background) continue
    if (box.width * box.height > 8000 && luminance(background) > 0.4)
      bright.add(`${element.tagName} ${element.className}`)
    const text = [...element.childNodes]
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent!.trim())
      .join('')
    if (!text || element.closest(':disabled') || getComputedStyle(element).opacity !== '1') continue
    const color = luminance(over(parse(getComputedStyle(element).color), background))
    const behind = luminance(background)
    const ratio = (Math.max(color, behind) + 0.05) / (Math.min(color, behind) + 0.05)
    if (ratio < 4.5)
      unreadable.add(`${ratio.toFixed(2)} "${text.slice(0, 40)}" ${element.className}`)
  }
  return { unreadable: [...unreadable], bright: [...bright] }
}
