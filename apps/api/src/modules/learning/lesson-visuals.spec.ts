import 'reflect-metadata'
import { describe, expect, it, vi } from 'vitest'
import type { LessonVisualPlan } from '@assessiq/types'
import { sanitizeVisualPlans, canGenerateLessonVisuals } from './lesson-visuals'
import { LessonVisualsService } from './lesson-visuals.service'
import { illustrationCost } from './lesson-illustrations.service'
import { LessonsService } from './lessons.service'

const process: LessonVisualPlan = {
  kind: 'process',
  sectionIndex: 0,
  title: 'Find the frequency',
  caption: 'Use $f=1/T$.',
  alt: 'Convert the period into frequency.',
  imagePrompt: '',
  steps: [
    { label: 'Period', detail: 'Measure $T$.' },
    { label: 'Frequency', detail: 'Calculate $f=1/T$.' },
  ],
}
const illustration: LessonVisualPlan = {
  ...process,
  kind: 'illustration',
  title: 'A vibrating string',
  steps: [],
  imagePrompt: 'A string vibrating between two fixed ends.',
}
const content = {
  objectives: [],
  introduction: 'Waves',
  sections: [{ heading: 'Frequency', body: 'Frequency is the reciprocal of period.' }],
  keyTerms: [],
  workedExamples: [],
  applications: [],
  diagramIdeas: [],
  summary: [],
  examQuestions: [],
  visualPlans: [process, illustration],
}
const context = { userId: 'learner', relatedEntityId: 'topic' }

function setup(access = 'all') {
  const config = {
    get: vi.fn((key: string, fallback?: string) =>
      key === 'LESSON_VISUALS_ACCESS' ? access : fallback,
    ),
  }
  const images = {
    isConfigured: vi.fn(() => true),
    generate: vi.fn(async () => Buffer.from('image')),
  }
  const ai = {
    reviewLessonIllustration: vi.fn(async () => true),
    reviewDrawnVisuals: vi.fn(async (_: unknown, plans: unknown[]) => plans.map((_p, i) => i)),
    explainVisually: vi.fn(async (): Promise<unknown> => process),
  }
  const storage = {
    uploadBuffer: vi.fn(async () => {}),
    getSignedDownloadUrl: vi.fn(async () => 'https://storage.test/signed'),
    delete: vi.fn(async () => {}),
  }
  const service = new LessonVisualsService(
    config as never,
    images as never,
    ai as never,
    storage as never,
  )
  return { service, images, ai, storage }
}

describe('lesson visuals', () => {
  it('bounds model output and rejects invalid references, incomplete processes and extra illustrations', () => {
    const clean = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
    expect(
      sanitizeVisualPlans(
        [
          null,
          { ...process, sectionIndex: 2 },
          { ...process, steps: [] },
          illustration,
          illustration,
          process,
          process,
        ],
        1,
        clean,
      ),
    ).toEqual([illustration, process, process])
    expect(
      sanitizeVisualPlans(
        [
          {
            ...illustration,
            storageKey: 'forged',
            url: 'https://evil.test',
            title: 'x'.repeat(200),
          },
        ],
        1,
        clean,
      )[0],
    ).toEqual({ ...illustration, title: 'x'.repeat(160) })
  })

  it('gates generation on the server and denies unknown access modes', async () => {
    expect(canGenerateLessonVisuals('all', 'user', '')).toBe(true)
    expect(canGenerateLessonVisuals('allowlist', 'user', 'other, user ')).toBe(true)
    expect(canGenerateLessonVisuals('allowlist', 'user', 'other')).toBe(false)
    expect(canGenerateLessonVisuals('premium', 'user', 'user')).toBe(false)
    const { service, images, storage } = setup('off')
    expect(await service.create(content, context)).toEqual([])
    expect(images.generate).not.toHaveBeenCalled()
    expect(storage.uploadBuffer).not.toHaveBeenCalled()
  })

  it('stores approved illustrations privately and never stores a prompt or a temporary URL', async () => {
    const { service, storage, ai } = setup()
    const visuals = await service.create(content, context)
    expect(visuals).toHaveLength(2)
    expect(visuals[0]?.steps[1]?.detail).toBe('Calculate $f=1/T$.')
    expect(visuals[1]?.storageKey).toMatch(/^lesson-visuals\/topic\/.+\.png$/)
    expect(visuals[1]).not.toHaveProperty('imagePrompt')
    expect(visuals[1]).not.toHaveProperty('url')
    expect(ai.reviewLessonIllustration).toHaveBeenCalledOnce()
    expect(storage.uploadBuffer).toHaveBeenCalledWith(
      visuals[1]?.storageKey,
      expect.any(Buffer),
      'image/png',
    )
    const read = await service.forRead({ ...content, visuals })
    expect(read).not.toHaveProperty('visualPlans')
    expect(read.visuals?.[1]).toMatchObject({ url: 'https://storage.test/signed' })
    expect(read.visuals?.[1]).not.toHaveProperty('storageKey')
  })

  it('keeps the process diagram when image generation fails or an image is rejected', async () => {
    const { service, images, ai, storage } = setup()
    images.generate.mockRejectedValueOnce(new Error('provider timeout'))
    expect(await service.create(content, context)).toHaveLength(1)
    ai.reviewLessonIllustration.mockResolvedValueOnce(false)
    expect(await service.create(content, context)).toHaveLength(1)
    expect(storage.uploadBuffer).not.toHaveBeenCalled()
  })

  it('supports old lessons and signing failures without regenerating an image', async () => {
    const { service, images, storage } = setup()
    expect(await service.forRead({ introduction: 'Old notes' })).toEqual({
      introduction: 'Old notes',
    })
    storage.getSignedDownloadUrl.mockRejectedValueOnce(new Error('storage unavailable'))
    const read = await service.forRead({
      visuals: [{ ...illustration, storageKey: 'lesson-visuals/topic/test.png' }],
    })
    expect(read.visuals?.[0]).not.toHaveProperty('url')
    expect(images.generate).not.toHaveBeenCalled()
  })

  it('does not sign stored media until the lesson access check succeeds', async () => {
    const { service, storage } = setup()
    const prisma = {
      topicLesson: {
        findUnique: vi.fn(async () => ({
          topicId: 'private-topic',
          content: {},
          sourceChunkIds: [],
        })),
      },
      topic: { findUnique: vi.fn(async () => ({ courseId: 'private-course' })) },
    }
    const courses = {
      findOne: vi.fn(async () => {
        throw new Error('Forbidden')
      }),
    }
    const lessons = new LessonsService(
      prisma as never,
      {} as never,
      courses as never,
      {} as never,
      service,
    )
    await expect(lessons.getVersion('private-lesson', { id: 'outsider' } as never)).rejects.toThrow(
      'Forbidden',
    )
    expect(storage.getSignedDownloadUrl).not.toHaveBeenCalled()
  })

  const graph: LessonVisualPlan = {
    ...process,
    kind: 'graph',
    title: 'Demand rises',
    graph: {
      xLabel: 'Quantity',
      yLabel: 'Price',
      lines: [{ label: 'Demand', fromStep: 0, points: [{ x: 10, y: 90 }, { x: 90, y: 10 }] }],
      markers: [{ label: 'Equilibrium', fromStep: 1, x: 50, y: 50 }],
    },
  }
  const clean = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

  it('keeps graph drawings inside the grid and drops ones that cannot be drawn', () => {
    const wild = {
      ...graph,
      graph: {
        ...graph.graph,
        lines: [
          { label: 'Demand', fromStep: 99, points: [{ x: -50, y: 900 }, { x: 40, y: 20 }, { x: 'a', y: 1 }] },
          { label: 'Dot', fromStep: 0, points: [{ x: 5, y: 5 }] },
        ],
      },
    }
    const [plan] = sanitizeVisualPlans([wild], 1, clean)
    expect(plan!.graph!.lines).toEqual([
      { label: 'Demand', fromStep: 1, points: [{ x: 0, y: 100 }, { x: 40, y: 20 }] },
    ])
    expect(sanitizeVisualPlans([{ ...graph, graph: { ...graph.graph, lines: [] } }], 1, clean)).toEqual([])
    expect(sanitizeVisualPlans([{ ...process, kind: 'cycle' }], 1, clean)).toEqual([]) // two steps is no cycle
    expect(sanitizeVisualPlans([{ ...process, kind: 'video' }], 1, clean)).toEqual([])
  })

  it('moves a roughly placed point onto the crossing or line it marks', () => {
    const place = (x: number, y: number) =>
      sanitizeVisualPlans(
        [
          {
            ...graph,
            graph: {
              ...graph.graph,
              lines: [
                { label: 'Demand', fromStep: 0, points: [{ x: 10, y: 90 }, { x: 90, y: 10 }] },
                { label: 'Supply', fromStep: 1, points: [{ x: 10, y: 10 }, { x: 90, y: 90 }] },
              ],
              markers: [{ label: 'P', fromStep: 0, x, y }],
            },
          },
        ],
        1,
        clean,
      )[0]!.graph!.markers[0]
    expect(place(46, 53)).toMatchObject({ x: 50, y: 50, fromStep: 1 }) // meant for the crossing, once both lines are there
    expect(place(20, 76)).toMatchObject({ x: 22, y: 78, fromStep: 0 }) // meant for the demand line
    expect(place(50, 10)).toMatchObject({ x: 50, y: 10 }) // a point of its own
  })

  it('shows only diagrams that pass the check, and none when it cannot be made', async () => {
    const { service, ai } = setup()
    const lesson = { ...content, visualPlans: [process, graph] }
    ai.reviewDrawnVisuals.mockResolvedValueOnce([1])
    expect((await service.create(lesson, context)).map((v) => v.title)).toEqual(['Demand rises'])
    ai.reviewDrawnVisuals.mockRejectedValueOnce(new Error('AI unavailable'))
    expect(await service.create(lesson, context)).toEqual([])
  })

  it('gives a free learner one diagram and no picture', async () => {
    const { images, ai, storage } = setup()
    const entitlements = {
      resolve: vi.fn(async () => ({ limits: { visuals: 0, diagramsPerLesson: 1 } })),
      reserve: vi.fn(),
      finish: vi.fn(),
    }
    const settings = { get: vi.fn(async () => 'premium') }
    const service = new LessonVisualsService(
      {} as never, images as never, ai as never, storage as never, undefined, settings as never, entitlements as never,
    )
    expect(await service.allowance('learner')).toEqual({ diagrams: 1, pictures: false })
    const visuals = await service.create({ ...content, visualPlans: [process, graph, illustration] }, context)
    expect(visuals.map((v) => v.kind)).toEqual(['process'])
    expect(images.generate).not.toHaveBeenCalled()
    settings.get.mockResolvedValue('off')
    expect(await service.allowance('learner')).toEqual({ diagrams: 0, pictures: false })
  })

  it('names each diagram for its narration without renaming the pictures', async () => {
    const { service } = setup()
    const read = await service.forRead({ visuals: [illustration, process] })
    expect(read.visuals?.map((v) => (v as { speechId?: string }).speechId)).toEqual([undefined, 'visual-1'])
  })

  it('returns nothing when a requested diagram is unusable or fails its check', async () => {
    const { service, ai } = setup()
    const section = { heading: 'Frequency', body: 'Text' }
    const ask = () => service.explain('Physics', 'Waves', section, [], context)
    expect(await ask()).toMatchObject({ kind: 'process', sectionIndex: 0 })
    ai.explainVisually.mockResolvedValueOnce({ kind: 'graph' })
    expect(await ask()).toBeNull()
    ai.reviewDrawnVisuals.mockResolvedValueOnce([])
    expect(await ask()).toBeNull()
  })

  it('accounts separately for text input, image input and image output tokens', () => {
    expect(
      illustrationCost({
        input_tokens_details: { text_tokens: 1000, image_tokens: 0 },
        output_tokens: 2000,
      }),
    ).toBeCloseTo(0.065)
  })
})
