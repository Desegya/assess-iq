import { expect, test, type Page } from '@playwright/test'

// Read-aloud on the page. Recording itself is covered by apps/api/test/nightklass-voice.integration.cjs
const user = { id: 'u1', name: 'Ada Obi', email: 'ada@example.test', role: 'STUDENT', organizationId: null }
const blocks = [
  { id: 'intro', title: 'What you’ll learn', sentences: ['An introduction.'] },
  { id: 'section-0', title: '1. Main idea (1 of 2)', sentences: ['The body.'], onPage: 'section-0' },
  { id: 'section-0-p2', title: '1. Main idea (2 of 2)', sentences: ['More of it.'], onPage: 'section-0' },
]
type Voice = { available: boolean; reason: string | null; message: string | null; premium: boolean; lessonsLimit: number | null; lessonsLeft: number | null; readyBlocks: string[] }
const canRecord: Voice = { available: true, reason: null, message: null, premium: true, lessonsLimit: 4, lessonsLeft: 3, readyBlocks: [] }

/** Half a second of a quiet tone, so the real player has something to play. */
function wav() {
  const n = 4000
  const b = Buffer.alloc(44 + n, 128)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28)
  b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40)
  return b
}

async function open(page: Page, voice: Voice, audio: (part: string, method: string) => object) {
  const asked: string[] = []
  await page.context().addCookies([{ name: 'nk_session', value: '1', url: 'http://127.0.0.1:3102' }])
  await page.addInitScript((u) => {
    localStorage.setItem('nightklass:user', JSON.stringify(u))
    localStorage.setItem('nightklass:refreshToken', 'fixture-refresh')
    const said: string[] = []
    Object.assign(window, { said })
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        getVoices: () => [], resume() {}, addEventListener() {}, cancel() {}, speaking: false, pending: false,
        speak(s: SpeechSynthesisUtterance) {
          if (!s.text.trim()) return
          said.push(s.text)
          s.onstart?.({} as never)
          setTimeout(() => s.onend?.({} as never), 200)
        },
      },
    })
  }, user)
  const lesson = {
    id: 'lesson', version: 1, mode: 'AI', sources: [], createdAt: '2026-12-23T08:00:00Z', explainers: [],
    content: { objectives: ['Explain it'], introduction: 'An introduction.', sections: [{ heading: 'Main idea', body: 'The body.' }], keyTerms: [], workedExamples: [], applications: [], diagramIdeas: [], summary: [], examQuestions: [], visuals: [] },
  }
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname
    const part = /\/speech\/(.+)\/audio$/.exec(path)?.[1]
    if (part) {
      asked.push(`${route.request().method()} ${part}`)
      return route.fulfill({ json: audio(part, route.request().method()) })
    }
    if (path.endsWith('.wav')) return route.fulfill({ contentType: 'audio/wav', body: wav() })
    return route.fulfill({
      json: path.endsWith('/auth/refresh') ? { accessToken: 'a', refreshToken: 'b', expiresIn: 3600 }
        : path.endsWith('/auth/me') ? user
        : path.endsWith('/users/me/profile') ? { studyPathway: 'TERTIARY' }
        : path.endsWith('/resources') ? { videos: [], searches: [], videosConfigured: false }
        : path.endsWith('/lessons/lesson/speech') ? { version: '1', blocks, voice }
        : path.endsWith('/topic/lesson') ? { topic: { id: 'topic', name: 'Topic', courseId: 'c', courseTitle: 'Course', subtopics: [] }, hasMaterial: false, versions: [{ id: 'lesson', version: 1, mode: 'AI', createdAt: lesson.createdAt }], lesson }
        : path.includes('/questions') ? [] : {},
    })
  })
  await page.goto('/topics/topic/learn')
  await page.getByRole('button', { name: /Listen to this lesson/ }).click()
  return { asked, said: () => page.evaluate(() => (window as unknown as { said: string[] }).said) }
}
const ready = (part: string) => ({ status: 'ready', url: `http://127.0.0.1:3101/api/v1/${part}.wav` })

test('recording starts when the player opens, and the parts play one after another', async ({ page }) => {
  let asks = 0
  const { asked, said } = await open(page, canRecord, (part) => (part === 'intro' && ++asks < 3 ? { status: 'pending' } : ready(part)))
  await expect.poll(() => asked).toEqual(['POST intro'])
  await expect(page.getByText('3 of 4 new Nigerian voice lessons left this month')).toBeVisible()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.getByText('Preparing the Nigerian voice…')).toBeVisible()
  await expect(page.getByText('Part 3 of 3')).toBeVisible()
  // The second half of a long section still points at that section on the page
  await expect(page.locator('[data-speech-block="section-0"].is-speaking')).toBeVisible()
  await expect(page.getByText('You have listened to the whole lesson.')).toBeVisible()
  expect(await said()).toEqual([])
  // The next part is asked for once, ahead of time
  expect(asked.filter((a) => a.endsWith('section-0-p2'))).toHaveLength(1)
})

test('the phone reads a part that is late, then the Nigerian voice joins in', async ({ page }) => {
  test.setTimeout(60_000)
  const { said } = await open(page, canRecord, (part) => (part === 'intro' ? { status: 'pending' } : ready(part)))
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.getByText(/still being recorded/)).toBeVisible({ timeout: 26_000 })
  await expect(page.getByText('You have listened to the whole lesson.')).toBeVisible()
  expect(await said()).toEqual(['An introduction.'])
})

test('without the Nigerian voice, the phone reads and Premium is offered', async ({ page }) => {
  const none: Voice = { ...canRecord, available: false, reason: 'allowance', message: 'New lessons in the Nigerian voice come with Premium.', premium: false, lessonsLimit: 0, lessonsLeft: 0 }
  const { asked, said } = await open(page, none, () => ({ status: 'missing' }))
  await expect(page.getByText('come with Premium')).toBeVisible()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.getByText('You have listened to the whole lesson.')).toBeVisible()
  expect(asked).toEqual([])
  expect(await said()).toEqual(['An introduction.', 'The body.', 'More of it.'])
})
