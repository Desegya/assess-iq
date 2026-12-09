import { describe, expect, it, beforeEach } from 'vitest'
import { LessonAudioService } from './lesson-audio.service'
import { YarnGptError } from './yarngpt.client'

type Clip = {
  id: string
  lessonId: string
  blockId: string
  textHash: string
  voice: string
  provider: string
  status: 'PENDING' | 'READY' | 'FAILED'
  jobId: string | null
  storageKey: string | null
  chars: number
  error: string | null
  requestedById: string
  createdAt: Date
}

const content = {
  introduction: 'Water boils at 100 degrees.',
  sections: [
    { heading: 'Heat', body: 'Heat moves from hot to cold.' },
    { heading: 'Energy', body: 'Energy is conserved. '.repeat(20) },
  ],
}

function setup(opts: { premium?: boolean; settings?: Record<string, unknown> } = {}) {
  const clips: Clip[] = []
  let n = 0
  const matches = (c: Clip, where: Record<string, any>) =>
    Object.entries(where).every(([k, v]) => {
      if (k === 'status' && v?.not) return c.status !== v.not
      if (k === 'createdAt') return c.createdAt >= v.gte
      if (k === 'textHash' && v?.in) return v.in.includes(c.textHash)
      return (c as any)[k] === v
    })
  const byKey = (w: any) => {
    const k = w.lessonId_blockId_textHash_voice
    return clips.find((c) => c.lessonId === k.lessonId && c.blockId === k.blockId && c.textHash === k.textHash && c.voice === k.voice) ?? null
  }
  const prisma: any = {
    lessonAudioClip: {
      findUnique: async ({ where }: any) => byKey(where),
      findMany: async ({ where }: any) => clips.filter((c) => matches(c, where)),
      aggregate: async ({ where }: any) => ({ _sum: { chars: clips.filter((c) => matches(c, where)).reduce((a, c) => a + c.chars, 0) || null } }),
      create: async ({ data }: any) => {
        const clip = { id: `clip${++n}`, status: 'PENDING', jobId: null, storageKey: null, error: null, createdAt: new Date(), ...data }
        clips.push(clip)
        return clip
      },
      delete: async ({ where }: any) => clips.splice(clips.findIndex((c) => c.id === where.id), 1)[0],
      update: async ({ where, data }: any) => Object.assign(clips.find((c) => c.id === where.id)!, data),
      updateMany: async ({ where, data }: any) => {
        const hit = clips.filter((c) => matches(c, where))
        hit.forEach((c) => Object.assign(c, data))
        return { count: hit.length }
      },
    },
    premiumPass: { findFirst: async () => (opts.premium ? { id: 'pass' } : null) },
    $executeRaw: async () => 0,
    $transaction: async (fn: any) => fn(prisma),
  }
  const settings = {
    'voice.paused': false,
    'voice.premiumMonthlyChars': 6000,
    'voice.freeMonthlyChars': 1500,
    'voice.globalMonthlyChars': 50000,
    'voice.name': 'idera',
    ...opts.settings,
  }
  const yarn = {
    outageValue: null as string | null,
    jobs: [] as string[],
    state: { state: 'running' } as any,
    createError: null as Error | null,
    outage() {
      return this.outageValue
    },
    async createJob(text: string) {
      if (this.createError) throw this.createError
      this.jobs.push(text)
      return `job${this.jobs.length}`
    },
    async jobState() {
      return this.state
    },
    async download() {
      return Buffer.from('mp3')
    },
  }
  const uploads: string[] = []
  const storage = {
    uploadBuffer: async (key: string) => void uploads.push(key),
    getSignedDownloadUrl: async (key: string) => `https://files/${key}`,
  }
  const lessons = { readableLesson: async (id: string) => ({ id, content }) }
  const service = new LessonAudioService(
    prisma,
    lessons as any,
    { get: async (k: string) => (settings as any)[k] } as any,
    storage as any,
    yarn as any,
  )
  return { service, clips, yarn, uploads }
}

const learner = { id: 'u1' } as any
const other = { id: 'u2' } as any

describe('LessonAudioService', () => {
  let t: ReturnType<typeof setup>
  beforeEach(() => {
    t = setup()
  })

  it('lists the parts to read and the voice allowance', async () => {
    const o = await t.service.overview('L1', learner)
    expect(o.blocks.map((b) => b.id)).toEqual(['intro', 'section-0', 'section-1'])
    expect(o.voice).toMatchObject({ available: true, premium: false, monthlyChars: 1500, remainingChars: 1500, readyBlocks: [] })
  })

  it('voices a part once, stores it, and replays it for other learners without charging them', async () => {
    expect(await t.service.blockAudio('L1', 'section-0', learner, false)).toEqual({ status: 'missing' })
    expect(await t.service.blockAudio('L1', 'section-0', learner, true)).toEqual({ status: 'pending' })
    expect(t.yarn.jobs).toEqual(['Heat. Heat moves from hot to cold.'])
    expect(await t.service.blockAudio('L1', 'section-0', learner, false)).toEqual({ status: 'pending' })

    t.yarn.state = { state: 'done', audioUrl: 'https://yarn/x.mp3' }
    const ready = await t.service.blockAudio('L1', 'section-0', learner, false)
    expect(ready).toEqual({ status: 'ready', url: 'https://files/lesson-audio/L1/clip1.mp3' })
    expect(t.clips[0]).toMatchObject({ status: 'READY', storageKey: 'lesson-audio/L1/clip1.mp3' })

    expect(await t.service.blockAudio('L1', 'section-0', other, true)).toMatchObject({ status: 'ready' })
    expect(t.yarn.jobs).toHaveLength(1)
    expect((await t.service.overview('L1', other)).voice).toMatchObject({ remainingChars: 1500, readyBlocks: ['section-0'] })
    expect((await t.service.overview('L1', learner)).voice.remainingChars).toBe(1500 - 34)
  })

  it('refuses when the monthly allowance would be exceeded, with a bigger allowance for premium', async () => {
    t = setup({ settings: { 'voice.freeMonthlyChars': 100 } })
    expect(await t.service.blockAudio('L1', 'section-1', learner, true)).toMatchObject({ status: 'unavailable', reason: 'allowance' })
    expect(t.yarn.jobs).toHaveLength(0)

    t = setup({ premium: true, settings: { 'voice.freeMonthlyChars': 100 } })
    expect(await t.service.blockAudio('L1', 'section-1', learner, true)).toEqual({ status: 'pending' })
  })

  it('stops at the global monthly cap', async () => {
    t = setup({ premium: true, settings: { 'voice.globalMonthlyChars': 50 } })
    expect(await t.service.blockAudio('L1', 'section-1', learner, true)).toMatchObject({ reason: 'out_of_credit' })
  })

  it('reports outages and the pause switch so the page falls back to the phone voice', async () => {
    t.yarn.outageValue = 'down'
    expect(await t.service.blockAudio('L1', 'intro', learner, true)).toMatchObject({ status: 'unavailable', reason: 'down' })
    expect((await t.service.overview('L1', learner)).voice).toMatchObject({ available: false, reason: 'down' })

    t = setup({ settings: { 'voice.paused': true } })
    expect(await t.service.blockAudio('L1', 'intro', learner, true)).toMatchObject({ reason: 'paused' })
  })

  it('does not charge for a part the voice service rejected, and lets it be retried', async () => {
    t.yarn.createError = new YarnGptError('QUOTA_EXCEEDED', 'out_of_credit')
    expect(await t.service.blockAudio('L1', 'section-0', learner, true)).toMatchObject({ reason: 'out_of_credit' })
    expect(t.clips[0]!.status).toBe('FAILED')
    expect((await t.service.overview('L1', learner)).voice.remainingChars).toBe(1500)

    t.yarn.createError = null
    expect(await t.service.blockAudio('L1', 'section-0', learner, true)).toEqual({ status: 'pending' })
    expect(t.clips).toHaveLength(1)
  })

  it('fails a job that never finishes', async () => {
    await t.service.blockAudio('L1', 'intro', learner, true)
    t.clips[0]!.createdAt = new Date(Date.now() - 11 * 60_000)
    expect(await t.service.blockAudio('L1', 'intro', learner, false)).toMatchObject({ reason: 'failed' })
  })
})
