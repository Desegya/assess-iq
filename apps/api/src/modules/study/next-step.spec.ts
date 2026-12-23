import { describe, expect, it, vi } from 'vitest'
import { StudyService } from './study.service'

const user = { id: 'learner', organizationId: null } as never
const session = (topicId: string | null, extra = {}) => ({
  id: `s-${topicId}`,
  topicId,
  status: 'NOT_STARTED',
  startTime: null,
  topic: topicId ? { id: topicId, name: topicId, archivedAt: null } : null,
  course: { id: 'other', title: 'Other course' },
  ...extra,
})

function next(opts: { today?: object[]; studied?: string[]; weak?: string[]; topic?: object; from?: string } = {}) {
  const from = opts.from ?? 'b'
  const db = {
    topic: {
      findUnique: vi.fn().mockResolvedValue({ id: from, courseId: 'physics', parentTopicId: null, ...opts.topic }),
      findMany: vi.fn().mockResolvedValue(['a', 'b', 'c', 'd'].map(id => ({ id, name: id }))),
    },
    studySession: { findMany: vi.fn().mockResolvedValue((opts.studied ?? []).map(topicId => ({ topicId }))) },
    selfQuizAttempt: { findMany: vi.fn().mockResolvedValue([]) },
    topicMastery: { findMany: vi.fn().mockResolvedValue((opts.weak ?? []).map(topicId => ({ topicId }))) },
  }
  const service = new StudyService(
    db as never, {} as never, { findOne: vi.fn().mockResolvedValue({ id: 'physics', title: 'Physics' }) } as never,
    {} as never, {} as never, {} as never,
  )
  vi.spyOn(service, 'getTodaySessions').mockResolvedValue((opts.today ?? []) as never)
  return service.getNextStep(from, user, 'Africa/Lagos')
}

describe('next step after a topic', () => {
  it('follows today’s plan first, earliest session first, and offers to tick off this topic', async () => {
    const step = await next({
      today: [
        session('b'),
        session('late', { startTime: '20:00' }),
        session('early', { startTime: '18:00' }),
        session('done', { startTime: '08:00', status: 'COMPLETED' }),
      ],
    })
    expect(step.session).toEqual({ id: 's-b' })
    expect(step.next).toMatchObject({ reason: 'PLAN', topic: { id: 'early' }, course: { id: 'other' } })
  })

  it('ignores archived and topicless sessions, then continues down the course', async () => {
    const archived = session('old', { topic: { id: 'old', name: 'old', archivedAt: new Date() } })
    const step = await next({ today: [session(null), archived] })
    expect(step).toMatchObject({ session: null, next: { reason: 'NEXT_TOPIC', topic: { id: 'c' } } })
  })

  it('skips studied topics and comes back to ones missed earlier', async () => {
    expect((await next({ studied: ['c', 'd'] })).next).toMatchObject({ topic: { id: 'a' } })
  })

  it('continues after the parent when the quiz was on a subtopic', async () => {
    expect((await next({ from: 'b1', topic: { parentTopicId: 'b' } })).next).toMatchObject({ topic: { id: 'c' } })
  })

  it('returns to a weak topic once everything is studied, then has nothing left', async () => {
    const studied = ['a', 'c', 'd']
    expect((await next({ studied, weak: ['d'] })).next).toMatchObject({ reason: 'WEAK', topic: { id: 'd' } })
    expect((await next({ studied })).next).toBeNull()
  })
})
